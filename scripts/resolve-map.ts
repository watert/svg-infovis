// =====================================================================
// resolve-map · 把本包的 `exports` 白名单翻成**运行时解析映射**(260927)
//
// 为什么有它: `svginfo run / inspect / render` 会 import **仓外**用户写的 `.ts` 场景 ——
// 那个目录往往没有 node_modules, 裸包名 `@watert/svg-infovis` 及其聚合子路径(`/blocks`、`/geometry` …)
// 在用户侧解析不到(旧版只能硬写 dist 绝对路径, 或在项目里先 `bun link`)。
// 本模块从本包 `package.json` 的 `exports` 生成映射, 两条运行时各走各的路:
//   · bun  → 临时 `NODE_PATH` 镜像目录(legacy 布局 symlink; 不动 `--tsconfig-override`,
//            免得把用户自己项目的 tsconfig paths / JSX 配置一起盖掉)
//   · node → `--import` 注册的解析钩子 / `module.registerHooks`(见 `resolve-node.ts`)
//
// 映射**只认 `exports` 里列出的子路径**(白名单)—— 与包对外承诺的公共面同一份, 别在这里开通配。
// 目标一律指向包根下的产物(dist/…), 与 `exports` 一致: 源码态跑 CLI 也要先 `bun run build`。
// =====================================================================

import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';

export type ExportEntry = { specifier: string; target: string };

/**
 * 包根 = 从 `from` 向上找到的第一个 `name === '@watert/svg-infovis'` 的 package.json 所在目录。
 * 校验 name 而不是"第一个 package.json"是刻意的: 产物态 `dist/` 底下若混进别的 package.json
 * (打包/复制出来的), 只认"第一个"会当场指错包根, 而这里的错法全是静默的路径错。
 */
export function findPackageRoot(from: string): string {
  for (let dir = from; ; ) {
    const pkg = join(dir, 'package.json');
    if (existsSync(pkg)) {
      try {
        if ((JSON.parse(readFileSync(pkg, 'utf8')) as { name?: string }).name === '@watert/svg-infovis') return dir;
      } catch { /* 不是合法 JSON 的 package.json 不算锚, 继续往上 */ }
    }
    const up = dirname(dir);
    if (up === dir) {
      throw new Error(`从 ${from} 向上找不到 name 为 @watert/svg-infovis 的 package.json —— `
        + '本 CLI 要用包根下的 templates/ / scripts/ 与 exports 映射, 装到别处就先确认包根还在');
    }
    dir = up;
  }
}

/** 条件对象里取 import / default 那一档(与 `exports` 的三条件映射同序) */
function pickTarget(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    for (const k of ['import', 'default']) {
      const t = pickTarget(o[k]);
      if (t) return t;
    }
  }
  return null;
}

/** `exports` 白名单 → `{ specifier, target(绝对路径) }` 列表 */
export function exportEntries(root: string): ExportEntry[] {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    name?: string;
    exports?: Record<string, unknown>;
  };
  const name = pkg.name ?? '@watert/svg-infovis';
  const out: ExportEntry[] = [];
  for (const [k, v] of Object.entries(pkg.exports ?? {})) {
    const t = pickTarget(v);
    if (!t) continue;
    const specifier = k === '.' ? name : `${name}/${k.replace(/^\.\//, '')}`;
    out.push({ specifier, target: resolve(root, t) });
  }
  return out;
}

/** 裸包名 / 子路径 → 绝对文件路径(给 node 解析钩子用) */
export function buildResolveMap(root: string): Map<string, string> {
  return new Map(exportEntries(root).map((e) => [e.specifier, e.target]));
}

/**
 * 给 bun 子进程造一份临时 `NODE_PATH` 镜像: `<tmp>/@watert/svg-infovis/…` 是指向本包产物的 symlink。
 *
 * 为什么不直接用 `NODE_PATH=<包根父目录>`: 包名带 scope, 仓内/全局 link 的父目录不叫 `@watert`;
 * 为什么不用 `--tsconfig-override`: 它会**整体替换**用户项目的 tsconfig(把用户自己的 paths 抹掉);
 * 为什么不用 Bun 插件: 实测 1.4.4 的 `Bun.plugin` onResolve 不拦运行时 ESM `import`。
 * 镜像里写的是**去掉 exports** 的 package.json(legacy 布局): Bun 经 NODE_PATH 查子路径时
 * 不读 exports, 靠真实 symlink `geometry.js` 命中; 子路径集合仍严格等于 `exports` 白名单。
 *
 * 返回值是临时根目录(调用方负责 `rmSync(..., { recursive: true, force: true })` 清理)。
 */
export function makeBunNodePathMirror(root: string): string {
  const pkgPath = join(root, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as Record<string, unknown>;
  const name = typeof pkg.name === 'string' ? pkg.name : '@watert/svg-infovis';
  const entries = exportEntries(root);
  const rootTarget = entries.find((e) => e.specifier === name)?.target;
  if (!rootTarget) throw new Error(`${pkgPath} 的 exports 里没有 "." 根入口, 无法镜像包名解析`);

  const base = mkdtempSync(join(tmpdir(), 'svginfo-resolve-'));
  const pkgDir = join(base, ...name.split('/'));
  mkdirSync(pkgDir, { recursive: true });

  // legacy 包元数据: 去掉 exports(Bun 的 NODE_PATH 子路径解析不认 exports), main 指向镜像入口
  const meta: Record<string, unknown> = { ...pkg, main: './index.js' };
  delete meta.exports;
  writeFileSync(join(pkgDir, 'package.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  symlinkSync(rootTarget, join(pkgDir, 'index.js'), 'file');

  for (const { specifier, target } of entries) {
    if (specifier === name) continue;
    if (!specifier.startsWith(`${name}/`)) continue;
    const sub = specifier.slice(name.length + 1);
    if (sub === 'package.json') continue;   // 上面的合成 package.json 已经占了这位
    const ext = extname(target) || '.js';
    const rel = sub.endsWith(ext) ? sub : `${sub}${ext}`;
    const dest = join(pkgDir, rel);
    mkdirSync(dirname(dest), { recursive: true });
    symlinkSync(target, dest, 'file');
  }
  return base;
}
