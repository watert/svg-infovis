// =====================================================================
// `svginfo run` 的**产物守卫**(260201)
//
// 钉住一件事: 脚本 stdout **有字节** ≠ **有图**。
//
// 病根是同一个, 入口有两个 —— `svg2png.sh` 拦的是"诊断经 `2>&1` 落进产物头部", 这里拦的是
// "脚本里一句 `console.log` 就把 JSON 当产物转发"。两种坏法的结果一模一样: 写出十几 KB、
// 打不开、**退出码 0**、`&&` 链照过的"成功"。所以判据不是"有没有字节", 而是
// "头是 `<svg` / `<?xml` 且尾是 `</svg>`"(与 svg2png.sh 同一口径)。
//
// 四条路径各钉一次:
//   ① 合法 SVG → 原字节转发(守卫不许重编码 / 不许加尾巴)
//   ② 非 SVG(JSON) → 退出 1、**产物不落盘**、内容回显到 stderr(能看见导进来的是什么)
//   ③ 截断的 SVG(头对尾不对) → 退出 1(写到一半炸掉, 与"根本不是图"分开说)
//   ④ stdout 空 → 原行为不许被这道守卫堵死(场景模块探针照样出图)
//
// 外加一条**读数**(260201): 过了守卫就在 stderr 给一行 `canvas W×H aspect=…` —— 「交付尺寸」
// 那条纪律要作者看一眼根元素的 `width`, 而它原来只能靠 `head -c 120 out.svg` 手抠。读数只走
// stderr(混一个字节进 stdout 就是又一次"图里掺话"), 且读不出来时**静默**, 不编一个数。
// =====================================================================

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const CLI = join(ROOT, 'scripts/cli.ts');
const INDEX = join(ROOT, 'src/index.ts');

/** 一份最小但**完整**的图; 结尾那个换行也留着 —— 转发必须是原字节 */
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect x="1" y="1" width="8" height="8"/></svg>\n';

let dir = '';

const put = (name: string, body: string): string => {
  const p = join(dir, name);
  writeFileSync(p, body);
  return p;
};

/** `bun run <cli> run <file>`: 前面那个 `run` 是 bun 的子命令, 后面那个才是 CLI 的 */
const run = (file: string, ...args: string[]) =>
  Bun.spawnSync({
    cmd: [process.execPath, 'run', CLI, 'run', file, ...args],
    cwd: ROOT, stdout: 'pipe', stderr: 'pipe',
  });

const text = (b: Uint8Array) => Buffer.from(b).toString('utf8');

beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'svginfo-cli-run-')); });
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

describe('svginfo run · 产物守卫', () => {
  it('① 合法 SVG: 原字节转发到 -o, 退出 0', () => {
    const src = put('ok.ts', `process.stdout.write(${JSON.stringify(SVG)});\n`);
    const out = join(dir, 'ok.svg');
    const r = run(src, '-o', out);
    expect(r.exitCode).toBe(0);
    expect(readFileSync(out, 'utf8')).toBe(SVG);   // 逐字节: 不重编码、不补换行
  });

  it('② stdout 是 JSON: 退出 1, 产物**一个字都不落盘**, 内容回显到 stderr', () => {
    const src = put('json.ts', "console.log(JSON.stringify({ ok: true, nodes: 3 }));\n");
    const out = join(dir, 'json.svg');
    const r = run(src, '-o', out);
    expect(r.exitCode).toBe(1);
    expect(existsSync(out)).toBe(false);           // 关键: 不许写出"看起来成功了"的假产物
    const err = text(r.stderr);
    expect(err).toContain('不是一份完整的 SVG');
    expect(err).toContain('ok":true');             // 回显: 让人看见导进来的到底是什么
    expect(err).not.toContain('canvas');           // 不是图就没有读数 —— 别给脏字节编一个画布
  });

  it('③ 头对尾不对(写到一半炸了): 退出 1, 文案说的是"尾部没有 </svg>"', () => {
    const src = put('half.ts', `process.stdout.write('<svg xmlns="http://www.w3.org/2000/svg"><rect x="1"');\n`);
    const out = join(dir, 'half.svg');
    const r = run(src, '-o', out);
    expect(r.exitCode).toBe(1);
    expect(existsSync(out)).toBe(false);
    expect(text(r.stderr)).toContain('尾部 64 字节里没有 </svg>');
  });

  it('④ stdout 空: 守卫不挡道 —— 场景模块照样由探针出图', () => {
    const src = put('scene.ts', [
      `import type { Scene } from ${JSON.stringify(INDEX)};`,
      'const scene: Scene = {',
      '  width: 300, height: 200,',
      "  nodes: [{ id: 'a', rect: { x: 40, y: 60, w: 100, h: 50 }, label: 'A' }],",
      '  edges: [],',
      '};',
      'export default scene;',
      '',
    ].join('\n'));
    const out = join(dir, 'scene.svg');
    const r = run(src, '-o', out);
    expect(r.exitCode).toBe(0);
    const svg = readFileSync(out, 'utf8');
    const head = svg.trimStart();
    // 与 svgGuard / svg2png.sh 同一口径: `<?xml` 声明也算合法开头(内核出口带不带它都行)
    expect(head.startsWith('<svg') || head.startsWith('<?xml')).toBe(true);
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true);
  });
});

describe('svginfo run · 画布读数', () => {
  it('过了守卫: stderr 给一行 canvas W×H aspect, stdout 一个字节都不掺', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="680"><rect x="0" y="0" width="1200" height="680"/></svg>\n';
    const src = put('wide.ts', `process.stdout.write(${JSON.stringify(svg)});\n`);
    const r = run(src);                            // 不给 -o: 图走 stdout, 读数走 stderr
    expect(r.exitCode).toBe(0);
    expect(text(r.stdout)).toBe(svg);              // 关键: 读数不许混进图里(那是 svg2png.sh 那个病)
    expect(text(r.stderr)).toContain('canvas 1200×680  aspect=1.76');
  });

  it('根元素没有数值宽高(百分比 / 省略): 静默, 不瞎编一个数', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100%"><rect x="0" y="0" width="8" height="8"/></svg>\n';
    const src = put('pct.ts', `process.stdout.write(${JSON.stringify(svg)});\n`);
    const r = run(src);
    expect(r.exitCode).toBe(0);
    expect(text(r.stderr)).not.toContain('canvas');
  });
});

describe('svginfo --help · render 的中间 SVG 落点', () => {
  it('说明 --png 时中间 SVG 落临时目录并删除; 要保留就 run -o 再栅格化', () => {
    const r = Bun.spawnSync({ cmd: [process.execPath, 'run', CLI, '--help'], cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
    const out = text(r.stdout);
    expect(r.exitCode).toBe(0);
    expect(out).toContain('中间 SVG 落系统临时目录、跑完即删');
    expect(out).toContain('svginfo run <scene.ts> -o out.svg');
    expect(out).toContain('scripts/svg2png.sh out.svg out.png');
  });
});
