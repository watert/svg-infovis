#!/usr/bin/env node
// =====================================================================
// cli · `svginfo` —— 本仓能力的**唯一命令行面**(260923; 260926 跨运行时化)
//
// 一条原则: **薄壳**。每个命令都不把底下那件事重写一遍, 而是把参数整理好, 交给**已经存在的那一处
// 出口**(它自己带着纪律与判据), 自己只管两件事 —— 产物落到哪儿、判决怎么变成 exit code:
//
//   run      → **文件自己的出口优先**: 原样跑它自己(在可用运行时下, 它的门禁档 / 读数 / 退出码说了算)
//              它没吐图 ⇒ 当成纯场景模块, 交 `runner.ts` 的 `runScene`(门禁 / 诊断 / 草稿 / 退出码都在那里)
//   inspect  → `inspect.ts` 的 `main`(读数表; 不给路径就跑它的内置演示场景)
//   render   → 上面那条链 + `svg2png.sh` 栅格化(单张出 PNG)
//   new      → 拷 `templates/sequence.ts`
//   icons    → `src/icons/lucide.ts` 的 `findIcon`(按概念找名字)
//
// ⚠ 曾经的 `render --all`(按清单批量出 PNG 到 `examples/images/`)随 `scripts/build-example-pngs.sh`
// 与 PNG 快照一起于 260926 退役 —— 一次删干净, 不留半兼容的过渡档(过渡层 = 第二权威)。
// 全量出图现在归网站管线(`website/scripts/prerender.ts`, 产物 `website/public/svg/`, 不上 git)。
//
// 两处**跨运行时**的机关(260926 起本文件不再绑 bun):
//   · 包根 ROOT 从本文件所在目录**逐级向上**找 `name: '@watert/svg-infovis'` 的 `package.json` ——
//     源码态(`scripts/cli.ts`)与 `tsc` 产物态(`dist/scripts/cli.js`)都落在包根底下, 于是
//     `templates/` 与 `scripts/svg2png.sh` 这两份**住包根的资源**在两种形态下算出同一个路径
//     (只按 `..` 猜层级的话, 产物态会指到 `dist/` 里那个不存在的 templates/)
//   · 跑用户的 `.ts` 场景文件按**可用性探测**, 见 `spawnTs`
//   · 仓外场景里的裸包名 `@watert/svg-infovis`(及其 exports 子路径)也要解析得到 —— 用户目录
//     往往没有 node_modules。两条运行时各走各的: bun 靠临时 `NODE_PATH` 镜像目录(`resolve-map.ts`),
//     node 靠 `--import` 注册的解析钩子(`resolve-node.ts`); 宿主进程内的 `svginfo inspect` 同理
//
// 出口纪律(与仓内其余出口同一条):
//   · 图走 stdout / 文件, 工具自己的话**只走 stderr** —— 别 `2>&1`(混进来会烂在 SVG 头部)
//   · `-o` / `--png` 一律**由本进程落盘**, 不指望调用方重定向
//   · 退出码三段: **0** 过 / **1** 图有病或跑失败 / **2** 命令写错或环境不成立(与 `inspect.ts` 同一约定)
// =====================================================================

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ShapeInputError } from '../src/guard.js';
import { findIcon, iconNames } from '../src/icons/lucide.js';
import { isMainModule } from '../src/runtime.js';
import { main as inspectMain } from './inspect.js';
import { exportEntries, findPackageRoot, makeBunNodePathMirror } from './resolve-map.js';

const ROOT = findPackageRoot(dirname(fileURLToPath(import.meta.url)));
const SVG2PNG = join(ROOT, 'scripts/svg2png.sh');

const USAGE = `svginfo · svg-infovis 命令行入口

用法: svginfo <命令> [参数]

  run <scene.ts> [-o out.svg] [--golden] [转发参数…]
        出一张图。两种入口都认: ① 出图脚本(顶层在 \`isMainModule(import.meta.url)\` 里调 runScene)
        ② 场景模块(export default scene / export const scene ← 这种走门禁出口)
        场景模块可再 \`export const options\`(ExportOptions: level/theme/fit…), 由 runner.runScene 应用
        -o 不给则图走 stdout; 诊断一律走 stderr(别 2>&1)
        场景文件放仓外、目录里没有 node_modules 也行: 裸包名 @watert/svg-infovis 及 exports 子路径
        由 CLI 自动映射到本包(dist/…), 不用手写 isMainModule / 捕获 ExportBlockedError
        跑 .ts 要一个能跑 TS 的运行时: 有 bun 用 bun, 否则 node ≥22.18(22.6–22.17 要给**本 CLI** 也带
        --experimental-strip-types, 否则「场景模块」那条回退路加载不了 .ts)

  inspect <scene.ts> [--fit] [--metrics] [--showcase] [--rows=N] [--notes=N]
        不出图, 只 dump 一张读数表(与 \`bun run scripts/inspect.ts\` 同一个实现)
        场景模块写 \`export default scene\` 或 \`export const scene\`; 仓外无 node_modules 同样认包名
        --fit: 先按内容定画布再审(与出口 exportScene 同一次序) —— 抹平 \`0×0 + fit\` 场景在读数里
        的"内容越出画布"(single_svg)误红; 缺省关, 因为"不 fit 会不会越界"只有关着才回答得了
        (fit 参数取模块导出的 \`FIT\`, 没有则走 export 缺省)

  render <scene.ts> [--png out.png] [--max 1400] [转发参数…]
        SVG + 本地栅格化成 PNG(走 scripts/svg2png.sh)
        ⚠ 中间 SVG 落系统临时目录、跑完即删(只留 --png 那张; 不给 --png 时写 ./<scene 基名>.png)
        要保留中间 SVG: 先 \`svginfo run <scene.ts> -o out.svg\`, 再 \`scripts/svg2png.sh out.svg out.png\`
        批量出图不在这里 —— 那归网站管线: bun run --cwd website prerender

  new <name> [--force]
        脚手架: 拷 templates/sequence.ts 起手, 写成 ./<name>.ts

  icons list [关键词] [--limit=N]
        按概念找 lucide 图标名(名字命中在前, 再是上游 tags 命中)

  -h / --help · -v / --version
        --version 一行诊断指纹: 版本 · 包根真身路径(root=) · 生效运行时(runtime=) · 仓外解析状态(resolve=ok|fail)`;

/** 用法错: 与 `inspect.ts` 同一条约定 —— 2 = 命令写错, 与 1(图有病)在 shell 里分得开 */
function fail(msg: string, code = 2): never {
  console.error(`✗ ${msg}`);
  console.error(USAGE);
  process.exit(code);
}

/** `-o x` 与 `--out=x` 两种写法都收; 返回取值 + 被剩下的参数(**顺序原样**, 转发给目标脚本) */
function takeFlag(args: string[], ...names: string[]): { value?: string; rest: string[] } {
  const rest: string[] = [];
  let value: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    const hit = names.find((n) => a === n || a.startsWith(`${n}=`));
    if (!hit) { rest.push(a); continue; }
    if (a.startsWith(`${hit}=`)) value = a.slice(hit.length + 1);
    else { value = args[i + 1]; i += 1; }
    if (!value) fail(`${hit} 后面要给一个值`);
  }
  return { value, rest };
}

const positive = (flag: string, raw: string | undefined): number => {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) fail(`${flag} 要给正数, 收到 ${raw}`);
  return n;
};

/** 第一个非选项参数 = 目标文件(其余位置参数一律转发, 如 style-lab 的 `light`) */
const targetOf = (rest: string[], cmd: string): string =>
  rest.find((a) => !a.startsWith('-')) ?? fail(`${cmd} 要给一个文件路径`);

/** 产物落盘: 文件路径写死由**本进程**做(不指望调用方重定向), stdout 才走管道 */
function emit(bytes: Uint8Array, to: 'stdout' | string): void {
  if (to === 'stdout') { process.stdout.write(bytes); return; }
  try {
    writeFileSync(to, bytes);
  } catch (e) {
    fail(`写不进 ${to}(${(e as Error).message})`, 1);
  }
}

/**
 * 这份字节是不是**一份完整 SVG** —— 与 `scripts/svg2png.sh` 同一口径(头 `<svg` / `<?xml`, 尾 `</svg>`)。
 * 过 = `null`; 不过 = 一句"哪里不对", 由调用方决定怎么喊。
 *
 * ⚠ 为什么拦在这一层: 出图脚本里一句 `console.log` 就让 JSON / 进度条变成"图" —— 退出码照样 0,
 * `-o out.svg` 也照样写出一份十几 KB、打不开、但**看起来成功了**的产物。`svg2png.sh` 那次是
 * 把诊断写进产物头部(头部不是 `<`)所以拦得住; 这里要拦的是同一个病的另一个入口。
 *
 * 只认 ASCII 那几个字节, 不做 trim 之外的解释: 头部允许前导空白(`trimStart`), 尾部允许换行。
 */
function svgGuard(bytes: Uint8Array): string | null {
  const buf = Buffer.from(bytes.subarray(0, bytes.length));
  const len = buf.length;
  const head = buf.toString('utf8', 0, Math.min(len, 16)).trimStart();
  if (!head.startsWith('<svg') && !head.startsWith('<?xml')) {
    return `头部 16 字节里没有 <svg / <?xml(实到 = ${JSON.stringify(head.slice(0, 16))})`;
  }
  const tail = buf.toString('utf8', Math.max(0, len - 64)).trimEnd();
  if (!tail.endsWith('</svg>')) return `尾部 64 字节里没有 </svg>(${len} 字节, 像是写到一半炸了)`;
  return null;
}

/**
 * 画布读数(一行): `canvas 1200×680  aspect=1.76`。
 *
 * 它只为一件事存在: 「交付尺寸」那条纪律要求作者**看一眼根元素的 `width`**(一张 `844` 的图放进
 * 700px 的栏里, 13px 正文实际渲染成 ~10.8px), 而这句话原来只能靠 `head -c 120 out.svg` 手抠 ——
 * 手上没有现成读数, 纪律就停在文档里。数字从**产物字节**里读, 不信任何自报; 读不出来就静默不吭声
 * (那不是错, `width` 允许写成 `100%` / 省略)。
 *
 * ⚠ **只是读数**: 不进 `audit`、不加门禁码、不影响退出码 —— 纵横比是构图提示, 不是几何真理。
 */
function canvasLine(bytes: Uint8Array): string | null {
  const head = Buffer.from(bytes.subarray(0, 512)).toString('utf8');
  const m = /<svg\b[^>]*\swidth="([0-9.]+)"[^>]*\sheight="([0-9.]+)"/.exec(head);
  if (!m) return null;
  const [w, h] = [Number(m[1]), Number(m[2])];
  // 归一化数字: 内核写 `687.20`, 人读 `687.2`(整数不挂 `.0`)
  const n = (v: number): string => String(v);
  return `canvas ${n(w)}×${n(h)}  aspect=${h > 0 ? (w / h).toFixed(2) : 'n/a'}`;
}

/**
 * 校验 + 转发。**不是完整 SVG 就不转发** —— 不落盘、不进管道、也不回退场景探针
 * (它确实吐了东西, 只是吐的不是图; 回退会把这个事实盖成"它没吐")。返回 `false` 由调用方给退出码。
 */
function emitIfSvg(bytes: Uint8Array, to: 'stdout' | string, who: string): boolean {
  const bad = svgGuard(bytes);
  if (!bad) {
    emit(bytes, to);
    // 读数走 stderr(出口纪律: stdout 只许有图); 读不出来就不吭声
    const canvas = canvasLine(bytes);
    if (canvas) console.error(`# ${canvas}`);
    return true;
  }
  console.error(`✗ ${who} 的 stdout 不是一份完整的 SVG: ${bad}`);
  console.error('  出图脚本只许把**图**写 stdout; 日志 / 读数 / JSON 一律走 stderr(console.log 就是脏图)');
  console.error(`  它吐出来的前 200 字节(改道到这里给你看, 没有写进${to === 'stdout' ? '管道' : ` ${to}`}):`);
  for (const line of Buffer.from(bytes.subarray(0, 200)).toString('utf8').split('\n')) {
    console.error(`      | ${line}`);
  }
  return false;
}

/** node 那一档的门槛(见 `nodeCanRunTs`) */
const NODE_STRIP_MIN = [22, 6] as const;      // `--experimental-strip-types` 自 22.6 起有
const NODE_STRIP_ALWAYS = [22, 18] as const;  // 22.18 起类型剥离默认开, 不给 flag 也带得动

/** node 这一档能不能给用户的 `.ts` 当宿主 —— 门槛就一条: 它得带得动类型剥离 */
function nodeCanRunTs(): boolean {
  const [maj, min] = process.versions.node.split('.').map(Number);
  if (maj > NODE_STRIP_ALWAYS[0] || (maj === NODE_STRIP_ALWAYS[0] && min >= NODE_STRIP_ALWAYS[1])) return true;
  return maj === NODE_STRIP_MIN[0] && min >= NODE_STRIP_MIN[1]
    && process.execArgv.includes('--experimental-strip-types');
}

type TsRuntime = { cmd: string; pre: string[]; kind: 'bun' | 'node'; note?: string };
let tsRuntimeCache: TsRuntime[] | null = null;

/**
 * 仓外场景的裸包名解析 —— bun 侧靠临时 `NODE_PATH` 镜像目录(见 `resolve-map.ts`):
 * `<tmp>/@watert/svg-infovis/…` 全部 symlink 回本包产物, 用户目录一个字节都不动;
 * 镜像只建一次, 进程退出时同步清掉(`process.on('exit')` 里 `rmSync` 可用)。
 */
let bunNodePath: string | null = null;
function bunEnv(): Record<string, string | undefined> {
  if (!bunNodePath) {
    bunNodePath = makeBunNodePathMirror(ROOT);
    const dir = bunNodePath;
    process.on('exit', () => { rmSync(dir, { recursive: true, force: true }); });
  }
  const prev = process.env.NODE_PATH;
  return { ...process.env, NODE_PATH: prev ? `${bunNodePath}${delimiter}${prev}` : bunNodePath };
}

/** node 侧: `--import` 指向包内同一份解析钩子(源码态/产物态由 `sibling` 挑真实文件) */
const nodeHookUrl = (): string => sibling('resolve-node');

/** 宿主进程内安装 node 解析钩子(`svginfo inspect` 走进程内 import 时用; 与子进程同一文件) */
let hostNodeHook: Promise<unknown> | null = null;
function installHostNodeHook(): Promise<unknown> {
  if (!hostNodeHook) hostNodeHook = import(sibling('resolve-node'));
  return hostNodeHook;
}

function tsArgv(rt: TsRuntime, file: string, passthrough: string[]): string[] {
  const pre = [...rt.pre];
  if (rt.kind === 'node') pre.push('--import', nodeHookUrl());
  return [...pre, file, ...passthrough];
}

function tsEnv(rt: TsRuntime): Record<string, string | undefined> {
  return rt.kind === 'bun' ? bunEnv() : process.env;
}

/**
 * 能给用户 `.ts` 当宿主的运行时, **探测一次、全程复用**, 顺序不许反:
 *
 *   ① `bun` —— 本仓主运行时, 快路径。探测靠真起一次 `bun --version`: 它的 `ENOENT` 就是
 *      "PATH 里没有 bun", 比自己拆 PATH 可靠(Windows 的 `.cmd` 垫片 / 版本管理器都不用特判)
 *   ② 没有 bun ⇒ node 的 `process.execPath` + `--experimental-strip-types`(`nodeCanRunTs` 判门槛)。
 *      用户的场景文件不在 `node_modules` 里, 类型剥离这一档可用; 22.18 起默认开, 带 flag 不变行为
 *      (实测 22.18 也不打 ExperimentalWarning), 图仍只走 stdout(出口纪律没松)
 *   ③ 两样都不可用 ⇒ 空表, 由 `spawnTs` 退 2 并把三条出路写清
 */
function tsRuntimes(): TsRuntime[] {
  if (tsRuntimeCache) return tsRuntimeCache;
  const out: TsRuntime[] = [];
  const noBun = (spawnSync('bun', ['--version'], { stdio: 'ignore' }).error as { code?: string } | undefined)?.code === 'ENOENT';
  if (!noBun) out.push({ cmd: 'bun', pre: ['run'], kind: 'bun' });
  if (nodeCanRunTs()) {
    out.push({
      cmd: process.execPath,
      pre: ['--experimental-strip-types'],
      kind: 'node',
      note: `# PATH 里没有 bun, 改用 node ${process.versions.node} 的类型剥离档跑它(工具自己的话只走 stderr)`,
    });
  }
  tsRuntimeCache = out;
  return out;
}

/**
 * 用探得的运行时跑一个文件。**用户文件本身跑失败不算探测失败**(那时退出码是它的判决)——
 * 只有"运行时根本不在"(ENOENT)才落到下一个候选; 一个都不剩 ⇒ 退 2 + 三条出路, 不静默。
 */
function spawnTs(file: string, passthrough: string[]): { stdout: Uint8Array; status: number | null; error?: Error } {
  const io = { stdio: ['ignore', 'pipe', 'inherit'] as ('ignore' | 'pipe' | 'inherit')[] };
  for (const rt of tsRuntimes()) {
    const r = spawnSync(rt.cmd, tsArgv(rt, file, passthrough), { ...io, env: tsEnv(rt) });
    if ((r.error as { code?: string } | undefined)?.code === 'ENOENT') continue;
    if (rt.note) console.error(rt.note);
    return r;
  }
  return noTsRuntime(file);
}

/** 一个能跑 TS 的运行时都没有 —— 三条出路写清, 不静默(文案只此一份, 别再抄第二遍) */
function noTsRuntime(file: string): never {
  return fail(`${file} 要一个能跑 TS 的运行时, 但 PATH 里没有 bun, 本机 node ${process.versions.node} 也带不动 TS`
    + ` —— 三条路: 装 bun, 换 node ≥${NODE_STRIP_ALWAYS.join('.')},`
    + ` 或用 node ≥${NODE_STRIP_MIN.join('.')} 并给**本 CLI** 也加上 --experimental-strip-types`, 2);
}

/** 本 CLI 的**宿主自己**能不能 `import` 用户的 `.ts` —— bun 能; node 要够格(见 `nodeCanRunTs`) */
function hostCanRunTs(): boolean {
  return typeof (globalThis as { Bun?: unknown }).Bun !== 'undefined' || nodeCanRunTs();
}

/**
 * 用一个**能跑 TS 的**运行时跑同目录的兄弟模块, stdout / stderr 整张直通。
 * 与 `spawnTs` 的分工: 那条路要把产物**收回本进程**转发(所以 stdout 得是 pipe), 这条只需原样透传。
 */
function spawnTsStreaming(path: string, passthrough: string[]): number {
  for (const rt of tsRuntimes()) {
    const r = spawnSync(rt.cmd, tsArgv(rt, path, passthrough), { stdio: 'inherit', env: tsEnv(rt) });
    if ((r.error as { code?: string } | undefined)?.code === 'ENOENT') continue;
    if (rt.note) console.error(rt.note);
    return r.status ?? 1;
  }
  return noTsRuntime(path);
}

/** 同目录的兄弟模块: 源码态是 `.ts`、产物态是 `.js`(node 的剥离档不做 `.js → .ts` 改写, 得自己挑) */
function sibling(name: string): string {
  const js = new URL(`./${name}.js`, import.meta.url);
  return existsSync(fileURLToPath(js)) ? js.href : new URL(`./${name}.ts`, import.meta.url).href;
}

/**
 * 场景模块探针 —— 在**能跑 TS 的进程**里 import 用户的模块, 拿到 scene 就交给 `runner` 出图。
 *
 * ⚠ 它必须走**子进程**, 这是本 CLI 最贵的一个教训: `export default scene` 那条回退路要在某个进程里
 * `import` 用户的 `.ts`, 而 CLI 的宿主(bin 是 `#!/usr/bin/env node`)可能是**带不动 TS 的 node(<22.6)**。
 * 旧写法在 CLI 进程内 import, 抛出的异常被 `catch {}` 吞掉 —— 于是 node 20 宿主 + 纯场景模块
 * = `exit 0` 却**不产图**, 还给出"golden / 自落盘那一档"的归因。判断权必须交给跑得动 TS 的进程。
 *
 * 退出码: **0 / 1** 是 `runScene` 自己的判决; **3** = 它不是场景模块(交给调用方说那句差集诊断)。
 */
const SCENE_PROBE = [
  'const [url, runnerUrl, out, golden] = process.argv.slice(2);',
  '// 加载期顶层的日志改道 stderr —— 混进产物就是脏图(与 inspect 的 loadRedirecting 同一条纪律)',
  'const sink = (...a) => process.stderr.write(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ") + "\\n");',
  'for (const k of ["log", "info", "warn", "debug"]) console[k] = sink;',
  'const { runScene } = await import(runnerUrl);',
  'const m = await import(url);',
  'const s = m.default ?? m.scene;',
  'if (!s || typeof s !== "object" || !Array.isArray(s.nodes)) process.exit(3);',
  '// 可选 `export const options`: ExportOptions(level/theme/fit…) 交给 runScene; out/golden 仍归 CLI',
  'const opts = m.options && typeof m.options === "object" && !Array.isArray(m.options) ? m.options : {};',
  'runScene(s, { ...opts, out, golden: golden === "1" });',
  'process.exit(typeof process.exitCode === "number" ? process.exitCode : 0);',
  '',
].join('\n');

/**
 * 一份**出图入口** → 图落到 `out`(`'stdout'` 或文件路径)。**文件自己的出口优先**:
 *
 *   ① 原样跑它自己(在探得的运行时下)。出图脚本的门禁档 / 额外读数 / 退出码都是它自己定的 ——
 *      CLI 不替它做第二遍决定(同一份文件跑出两种图, 是比"跑不动"更坏的事)
 *   ② 它一个字节都没吐 ⇒ 再问一次"它是不是**纯场景模块**(`export default scene`)": 是就由 `runner`
 *      出图(门禁 / 诊断 / 草稿 / 退出码全在那一处守着)。这一步为什么必须换进程, 见 `SCENE_PROBE`
 *
 * 图经本进程转发而不是直连 fd: 为了拿到"到底吐没吐"这个信号(空手 = 换一条路), 字节仍是原样的
 * (不重编码); 诊断走 stderr 原样继承, 不掺进产物。两条路都不成立时明说"既没吐图也没导出场景"。
 */
function emitSvg(file: string, passthrough: string[], out: 'stdout' | string): number {
  if (!existsSync(file)) fail(`找不到文件: ${file}`, 1);
  const r = spawnTs(file, passthrough);
  if (r.error) fail(`跑不起来: ${file}(${r.error.message})`, 1);
  if (r.stdout.length) {
    // ⚠ 吐了字节 ≠ 吐了图: 一句 console.log 就能让 JSON 冒充产物(退出码还一直是 0)。过了守卫才转发
    return emitIfSvg(r.stdout, out, file) ? (r.status ?? 1) : 1;
  }

  const tmp = mkdtempSync(join(tmpdir(), 'svginfo-probe-'));
  const probe = join(tmp, 'scene-probe.mjs');
  let probeStatus: number | null;
  try {
    writeFileSync(probe, SCENE_PROBE);
    const p = spawnTs(probe, [
      new URL(file, `file://${process.cwd()}/`).href, sibling('runner'), out,
      passthrough.includes('--golden') ? '1' : '0',
    ]);
    probeStatus = p.status;
    // 场景那条路也把图交回本进程转发 —— 同一道守卫(内核自己吐脏图同样不许出厂)
    if (out === 'stdout' && p.stdout.length && !emitIfSvg(p.stdout, out, `${file}(场景探针)`)) probeStatus = 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  if (probeStatus !== 3) return probeStatus ?? 1;   // 它是场景模块: 判决与产物都由那一路给了

  // 空手退 0: golden 档(只对 sha256)/ 产物由它自己落盘的脚本都长这样 —— 退出码就是判决, 不是错
  if (!r.status) {
    console.error(`# ${file} 退出 0 但 stdout 没有字节 —— golden / 自落盘那一档; 产物在它自己说的位置(判决见上)`);
    return 0;
  }
  console.error(`✗ ${file} 既没吐出图, 也没导出场景对象 —— 出图脚本要在 \`isMainModule(import.meta.url)\` 里调 runScene,`);
  console.error('  场景模块要 `export default <scene>`; 只读坐标不出图请用 `svginfo inspect <file>`(诊断见上)');
  return r.status;
}

async function cmdRun(args: string[]): Promise<number> {
  const { value: out, rest } = takeFlag(args, '-o', '--out');
  const file = targetOf(rest, 'run');
  return emitSvg(file, rest.filter((a) => a !== file), out ?? 'stdout');
}

async function cmdRender(args: string[]): Promise<number> {
  const png = takeFlag(args, '--png');
  const max = takeFlag(png.rest, '--max');
  const size = positive('--max', max.value ?? '1400');
  const rest = max.rest;

  const file = targetOf(rest, 'render');
  const passthrough = rest.filter((a) => a !== file);
  const out = png.value ?? `${basename(file, extname(file))}.png`;
  const tmp = mkdtempSync(join(tmpdir(), 'svginfo-'));
  const svg = join(tmp, 'out.svg');
  try {
    const code = await emitSvg(file, passthrough, svg);           // 门禁没过也照样给草稿图
    const raster = spawnSync('bash', [SVG2PNG, svg, out, String(size)], { stdio: 'inherit' });
    return code !== 0 ? code : (raster.status ?? 1);             // 两条判决都得看得见
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * 读数板。仓外用户给的场景模块多半是 `.ts`, 而**本 CLI 的宿主可能带不动 TS**
 * (bin 是 `#!/usr/bin/env node`, 而 node <22.6 的宿主 import `.ts` 会当场
 * `Unknown file extension ".ts"`, 退出码 2)—— 且**有 bun 也救不了它**: bun 只在子进程里才用得上,
 * 进程内 `import` 走的是宿主的加载器。判断权交给跑得动 TS 的进程, 与 `SCENE_PROBE` 是同一条教训。
 *
 * 只有"参数里那个 `.ts`"才需要换进程: 不给路径时读的是内置演示场景(纯 JS 实现, 宿主直接跑得动)。
 */
async function cmdInspect(args: string[]): Promise<number> {
  const target = args.find((a) => !a.startsWith('-'));
  if (!target || !/\.tsx?$/.test(target)) return inspectMain(args);
  const isBun = typeof (globalThis as { Bun?: unknown }).Bun !== 'undefined';
  // bun 宿主: 进程内 import 没法注入 NODE_PATH(启动后才设不生效), 换子进程让镜像目录在启动期生效;
  // node 宿主: 能跑 TS 时进程内装同步 registerHooks(同一个 resolve-node.ts), 否则同样换子进程
  if (!isBun && hostCanRunTs()) {
    await installHostNodeHook();
    return inspectMain(args);
  }
  return spawnTsStreaming(fileURLToPath(sibling('inspect')), args);
}

function cmdNew(args: string[]): number {
  const force = args.includes('--force');
  const name = targetOf(args.filter((a) => a !== '--force'), 'new');
  const target = name.endsWith('.ts') ? name : `${name}.ts`;
  if (existsSync(target) && !force) fail(`${target} 已存在 —— 要覆盖请加 --force`, 1);

  // 模板在仓内用相对路径 import 内核, 起手文件可能落在仓外 ⇒ 一律改认包名(仓内也解析得到自己)。
  // 两处都要换: `../src/index` → 包出口, `../src/runtime` → 同名的 `./runtime` 子路径
  const body = readFileSync(join(ROOT, 'templates/sequence.ts'), 'utf8')
    .replaceAll("'../src/index'", "'@watert/svg-infovis'")
    .replaceAll("'../src/runtime'", "'@watert/svg-infovis/runtime'");
  try {
    writeFileSync(target, body, 'utf8');
  } catch (e) {
    fail(`写不出 ${target}(${(e as Error).message}) —— 目标目录要先存在`, 1);
  }
  const stem = basename(target, '.ts');
  console.error(`✓ 起手文件: ${target}(拷自 templates/sequence.ts —— 决策表在文件尾部, 照它改)`);
  console.error(`  跑: svginfo run ${target} -o ${stem}.svg   或   svginfo render ${target} --png ${stem}.png`);
  console.error('  ✓ 起手文件 import 的包名 @watert/svg-infovis 由 svginfo 自动映射到本包(仓外无 node_modules 也能跑)');
  console.error('    但直接 `bun run ${target}` 不走 svginfo, 那种跑法仍要在项目里装上本包(或 bun link)');
  return 0;
}

/** 名字逐行吐 stdout; 下游提前关管道(`… | head`)不算错 —— 静默收摊, 别甩一坨 EPIPE 栈 */
function listNames(names: string[]): void {
  try {
    for (const n of names) process.stdout.write(`${n}\n`);
  } catch { /* 下游已经看够了 */ }
}

function cmdIcons(args: string[]): number {
  const [sub, ...rest] = args;
  if (sub !== 'list') fail(`icons 只有 list 一个子命令, 收到 ${sub ?? '(空)'}`);
  const lim = takeFlag(rest, '--limit');
  const hit = positive('--limit', lim.value ?? '12');
  if (!Number.isInteger(hit)) fail(`--limit 要给整数, 收到 ${lim.value}`);
  const query = lim.rest.find((a) => !a.startsWith('-'));
  // 图标素材是 **optional 依赖**, 它缺席是预期状态而不是"异常" —— 与 `run` 的"没有运行时"同一条纪律:
  // 一行出路 + 明确退出码, 不许把栈喷给用户(这条曾经是未捕获异常 + 退出码 1, 看着像 CLI 自己坏了)
  let namesAll: string[];
  try {
    namesAll = iconNames();
  } catch (e) {
    if (e instanceof ShapeInputError) fail(e.message, 2);
    throw e;
  }
  const total = namesAll.length;

  if (!query) {                                   // 不给关键词 = 把名字全集吐出来(交给 grep)
    listNames(namesAll);
    console.error(`# 素材库共 ${total} 个名字; \`svginfo icons list <关键词>\` 按概念找`);
    return 0;
  }
  const names = findIcon(query, hit);
  if (!names.length) {
    console.error(`✗ 没有命中 "${query}" 的名字 —— 换个概念词(素材库共 ${total} 个; 不给关键词可列全集)`);
    return 1;
  }
  listNames(names);
  console.error(`# "${query}" 命中 ${names.length} 个(名字命中在前, 再是上游 tags 命中; --limit=N 可放宽)`);
  return 0;
}

/** 当前跑 CLI 的宿主运行时一句话: bun 版本, 或 node 版本 + TS 类型剥离档 */
function runtimeLabel(): string {
  const bunVer = (process.versions as unknown as Record<string, string | undefined>).bun;
  if (bunVer) return `bun ${bunVer}`;
  const nodeVer = process.versions.node;
  const [maj, min] = nodeVer.split('.').map(Number);
  if (maj > NODE_STRIP_ALWAYS[0] || (maj === NODE_STRIP_ALWAYS[0] && min >= NODE_STRIP_ALWAYS[1])) {
    return `node v${nodeVer} (strip-types 默认)`;
  }
  if (maj === NODE_STRIP_MIN[0] && min >= NODE_STRIP_MIN[1]) {
    return process.execArgv.includes('--experimental-strip-types')
      ? `node v${nodeVer} (strip-types 已带 --experimental-strip-types)`
      : `node v${nodeVer} (strip-types 需 --experimental-strip-types)`;
  }
  return `node v${nodeVer} (strip-types 不可用)`;
}

const PKG_NAME = '@watert/svg-infovis';

/**
 * 仓外裸包名解析的可用性(布尔 + 机制): 映射锚点是 `exports["."]` 指向的产物, 它缺了
 * (没过构建 / exports 被改)两条机制都指空; 机制本身按宿主分 —— bun 走临时 `NODE_PATH`
 * 镜像(`resolve-map.ts`), node 走 `module.registerHooks` / `module.register` 钩子。
 */
function outsideResolve(): { ok: boolean; detail: string } {
  let target: string | undefined;
  try {
    target = exportEntries(ROOT).find((e) => e.specifier === PKG_NAME)?.target;
  } catch { /* 读不到 package.json / exports: 下面统一报不可用 */ }
  if (!target) return { ok: false, detail: 'exports 缺 "." 入口' };
  if (!existsSync(target)) return { ok: false, detail: `产物缺失 ${target.slice(ROOT.length + 1)}` };
  if ((process.versions as unknown as Record<string, string | undefined>).bun) {
    return { ok: true, detail: 'bun NODE_PATH 镜像' };
  }
  const api = nodeModule as unknown as { registerHooks?: unknown; register?: unknown };
  if (typeof api.registerHooks === 'function' || typeof api.register === 'function') {
    return { ok: true, detail: 'node resolve 钩子' };
  }
  return { ok: false, detail: 'node 无 registerHooks/register' };
}

/**
 * `--version` 的一行诊断指纹: 版本 · 包根真身路径 · 生效运行时 · 仓外解析状态。
 * 包根取 realpath —— 全局 bun link / npm 安装都是 symlink, 要看到真正指向哪份包;
 * 字段以 ` · ` 分隔并写成 `key=value`, 既给人读也易 grep。
 */
function version(): string {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };
  const root = (() => { try { return realpathSync(ROOT); } catch { return ROOT; } })();
  const rs = outsideResolve();
  return `${pkg.version} · root=${root} · runtime=${runtimeLabel()} · resolve=${rs.ok ? 'ok' : 'fail'}(${rs.detail})`;
}

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  if (cmd === '-v' || cmd === '--version') { console.log(version()); return 0; }
  if (!cmd || cmd === '-h' || cmd === '--help') { console.log(USAGE); return cmd ? 0 : 2; }

  switch (cmd) {
    case 'run': return cmdRun(rest);
    case 'inspect': return cmdInspect(rest);
    case 'render': return cmdRender(rest);
    case 'new': return cmdNew(rest);
    case 'icons': return cmdIcons(rest);
    default: fail(`不认识的命令: ${cmd}`);
  }
}

if (isMainModule(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
