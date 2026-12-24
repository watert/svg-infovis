// =====================================================================
// cli-outside-repo · `svginfo` 加载**仓外无 node_modules** 的 `.ts` 场景(260927)
//
// 钉住的是 issue 2 的 P0-2: 场景文件放在任意临时目录里, 只写裸包名
// `@watert/svg-infovis` 及其聚合子路径(`/geometry`、`/blocks`、`/icons/lucide`),
// 不装依赖 / 不 bun link 也要能 `svginfo inspect / run / render`:
//   · bun 路径  → 临时 NODE_PATH 镜像目录(`resolve-map.ts`), 且**真的解析到本仓产物**
//                 (本机有全局 link / bun 缓存, 只断言"跑通"会被缓存版本蒙混过关 → 看 mark 里的 resolve URL)
//   · node 路径 → `--import resolve-node.js` / 宿主进程内 registerHooks(无 bun 的 PATH 下实测)
//   · 场景托管出口: `export const scene` + 可选 `export const options`(ExportOptions) 由 runner.runScene 应用
//   · 向后兼容: 只导出 scene / `export default scene` 的旧写法照旧
//
// ⚠ 依赖 build 产物(dist 是 exports 的映射目标); `verify` 先 build 再 test, 单跑测试没 build 时 skip。
// =====================================================================

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = realpathSync(join(import.meta.dir, '..'));
const CLI_SRC = join(ROOT, 'scripts', 'cli.ts');
const CLI_BIN = join(ROOT, 'dist', 'scripts', 'cli.js');
const BUILT = existsSync(join(ROOT, 'dist', 'src', 'index.js'));

const NODE_PROBE = spawnSync('node', ['--version'], { encoding: 'utf8' });
const NODE_OK = NODE_PROBE.status === 0;
const WHICH_NODE = NODE_OK ? spawnSync('which', ['node'], { encoding: 'utf8' }) : null;
const NODE_BIN = WHICH_NODE?.status === 0 ? WHICH_NODE.stdout.trim() : '';
const nodeVer = NODE_OK ? NODE_PROBE.stdout.trim().replace(/^v/, '').split('.').map(Number) : [0, 0];
const NODE_STRIP_OK = NODE_OK && (nodeVer[0] > 22 || (nodeVer[0] === 22 && nodeVer[1] >= 6));

/** 不含 bun 的 PATH —— 迫使 CLI 走 node 类型剥离路径(`spawnSync('bun', …)` 得 ENOENT) */
const NO_BUN_PATH = '/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const HAS_RASTERIZER = spawnSync('bash', ['-c', 'command -v rsvg-convert >/dev/null 2>&1 || command -v qlmanage >/dev/null 2>&1'])
  .status === 0;

/**
 * 只导出 scene + options(0×0 画布 + options.fit → 只有 options 被 runner 应用到才会 exit 0)
 * 0.4.0 公共面收口后场景只走根入口 `.`; 另记其余聚合入口的 resolve 结果, 证明映射没有漏条。
 */
const SCENE_SRC = `
import { writeFileSync } from 'node:fs';
import { NODE_TEXT_LAYOUT, THEMES, nodeFit, routeOrthogonal } from '@watert/svg-infovis';

const mark = process.env.SVGINFO_RESOLVE_MARK;
if (mark) {
  writeFileSync(mark, JSON.stringify({
    root: import.meta.resolve('@watert/svg-infovis'),
    geometry: import.meta.resolve('@watert/svg-infovis/geometry'),
    blocks: import.meta.resolve('@watert/svg-infovis/blocks'),
    lucide: import.meta.resolve('@watert/svg-infovis/icons/lucide'),
  }));
}
if (!(NODE_TEXT_LAYOUT.fontSize > 0)) throw new Error('根入口导出没拿到真值');
const f = nodeFit({ label: 'A', sub: 'note', level: 'showcase' });
const a = { x: 40, y: 40, w: f.w, h: f.h };
const b = { x: 40, y: 200, w: f.w, h: f.h };
const r = routeOrthogonal({ from: a, fromPort: { side: 'bottom' }, to: b, toPort: { side: 'top' } });

export const scene = {
  width: 0, height: 0,
  nodes: [{ id: 'a', rect: a, label: 'A', sub: 'note' }, { id: 'b', rect: b, label: 'B' }],
  edges: [{ id: 'e', from: 'a', to: 'b', points: r.points }],
};
export const options = { level: 'showcase', theme: THEMES.light, fit: true };
`;

/** 旧写法: 只导出 scene(显式画布, 不带 options) */
const LEGACY_SRC = `
import { nodeFit } from '@watert/svg-infovis';
const f = nodeFit({ label: 'A' });
export default {
  width: 300, height: 300,
  nodes: [{ id: 'a', rect: { x: 40, y: 40, w: f.w, h: f.h }, label: 'A' }],
  edges: [],
};
`;

let dir = '';
const fixtures: Record<string, string> = {};

const put = (name: string, body: string): string => {
  const p = join(dir, name);
  writeFileSync(p, body, 'utf8');
  return p;
};

type Run = { code: number; out: string; err: string };

const exec = (cmd: string, args: string[], env: Record<string, string | undefined> = {}, cwd = dir): Run => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
  return { code: r.status ?? -1, out: r.stdout ?? '', err: r.stderr ?? '' };
};

/** bun 跑源码态 CLI(verify 里 build 已就绪; 映射目标是 dist) */
const bunCli = (args: string[], env: Record<string, string | undefined> = {}): Run =>
  exec(process.execPath, ['run', CLI_SRC, ...args], env);

/** node(无 bun 的 PATH)跑产物态 CLI —— 显式带 --experimental-strip-types 覆盖 22.6–22.17 */
const nodeCli = (args: string[], env: Record<string, string | undefined> = {}): Run =>
  exec(NODE_BIN, ['--experimental-strip-types', CLI_BIN, ...args], { PATH: NO_BUN_PATH, ...env });

const distUrl = (rel: string): string => pathToFileURL(join(ROOT, rel)).href;

/** resolve 四个入口必须都指向**本仓** dist(不是全局 link / bun 缓存里的旧包) */
function expectResolved(markPath: string): void {
  expect(existsSync(markPath), `场景没写 resolve 标记文件: ${markPath}`).toBe(true);
  const got = JSON.parse(readFileSync(markPath, 'utf8')) as { root: string; geometry: string; blocks: string; lucide: string };
  expect(got.root, '裸包名没有解析到本仓 dist').toBe(distUrl('dist/src/index.js'));
  expect(got.geometry, '子路径 /geometry 没有解析到本仓 dist').toBe(distUrl('dist/src/geometry/index.js'));
  expect(got.blocks, '子路径 /blocks 没有解析到本仓 dist').toBe(distUrl('dist/blocks/index.js'));
  expect(got.lucide, '子路径 /icons/lucide 没有解析到本仓 dist').toBe(distUrl('dist/src/icons/lucide.js'));
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'svginfo-outside-'));
  fixtures.scene = put('scene.ts', SCENE_SRC);
  fixtures.bare = put('bare.ts', SCENE_SRC.replace(/^export const options = .*$/m, ''));
  fixtures.legacy = put('legacy.ts', LEGACY_SRC);
});
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

describe('svginfo · 仓外无 node_modules 场景(bun 路径)', () => {
  it.skipIf(!BUILT)('inspect: 认包名与子路径, --fit 后门禁通过', () => {
    const mark = join(dir, 'mark-bun-inspect.json');
    const r = bunCli(['inspect', fixtures.scene, '--showcase', '--fit', '--metrics'], { SVGINFO_RESOLVE_MARK: mark });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('# svg-infovis 场景读数');
    expect(r.err).toContain('✓ 门禁通过(showcase)');
    expectResolved(mark);
  });

  it.skipIf(!BUILT)('run: scene + options(ExportOptions.fit) 由 runner 应用, 出图成功', () => {
    const out = join(dir, 'bun-run.svg');
    const mark = join(dir, 'mark-bun-run.json');
    const r = bunCli(['run', fixtures.scene, '-o', out], { SVGINFO_RESOLVE_MARK: mark });
    expect(r.code, r.err).toBe(0);
    const svg = readFileSync(out, 'utf8');
    expect(svg).toContain('<svg');
    expect(svg).not.toContain('data-draft="1"');
    expectResolved(mark);
  });

  it.skipIf(!BUILT || !HAS_RASTERIZER)('render: 仓外场景出 SVG 并栅格化成 PNG', () => {
    const png = join(dir, 'bun-render.png');
    const r = bunCli(['render', fixtures.scene, '--png', png]);
    expect(r.code, r.err).toBe(0);
    expect(statSync(png).size).toBeGreaterThan(100);
  });

  it.skipIf(!BUILT)('options 缺省不改变门禁: 同一个 0×0 场景没有 options 仍 exit 1 + 草稿', () => {
    const out = join(dir, 'bare.svg');
    const r = bunCli(['run', fixtures.bare, '-o', out]);
    expect(r.code).toBe(1);
    expect(r.err).toContain('门禁没过');
    expect(readFileSync(out, 'utf8')).toContain('data-draft="1"');
  });

  it.skipIf(!BUILT)('向后兼容: 只导出 scene 的旧脚本照旧出图(stderr 不出现场景探针的差集提示)', () => {
    const out = join(dir, 'legacy.svg');
    const r = bunCli(['run', fixtures.legacy, '-o', out]);
    expect(r.code, r.err).toBe(0);
    expect(r.err).not.toContain('既没吐出图');
    expect(readFileSync(out, 'utf8')).toContain('<svg');
  });
});

describe('svginfo · 仓外无 node_modules 场景(node 路径, 无 bun 的 PATH)', () => {
  it.skipIf(!BUILT || !NODE_STRIP_OK || !NODE_BIN)('run: node 类型剥离 + 解析钩子, 出图成功', () => {
    const out = join(dir, 'node-run.svg');
    const mark = join(dir, 'mark-node-run.json');
    const r = nodeCli(['run', fixtures.scene, '-o', out], { SVGINFO_RESOLVE_MARK: mark });
    expect(r.code, r.err).toBe(0);
    expect(r.err).toContain('PATH 里没有 bun');      // 确认真的走了 node 那条路
    expect(readFileSync(out, 'utf8')).toContain('<svg');
    expectResolved(mark);
  });

  it.skipIf(!BUILT || !NODE_STRIP_OK || !NODE_BIN)('inspect: node 宿主进程内 import 也认包名子路径', () => {
    const mark = join(dir, 'mark-node-inspect.json');
    const r = nodeCli(['inspect', fixtures.scene, '--showcase', '--fit', '--metrics'], { SVGINFO_RESOLVE_MARK: mark });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('# svg-infovis 场景读数');
    expect(r.err).toContain('✓ 门禁通过(showcase)');
    expectResolved(mark);
  });

  it.skipIf(!BUILT || !NODE_STRIP_OK || !NODE_BIN || !HAS_RASTERIZER)('render: node 路径也出 PNG', () => {
    const png = join(dir, 'node-render.png');
    const r = nodeCli(['render', fixtures.scene, '--png', png]);
    expect(r.code, r.err).toBe(0);
    expect(statSync(png).size).toBeGreaterThan(100);
  });
});
