// =====================================================================
// embed/illustration · 插画资产包协议(issue 8)的判据
//
// 守五件事:
//   ① `xMidYMid meet` 投影数学: 宽留白 / 高留白 / 留白偏移 / anchor / slot / inkRect
//   ② 硬禁 `<text>` / `<tspan>` / CSS `var()`, 且 `meta.viewBox` 与根 `<svg viewBox>` 对账
//   ③ 调色板确定性替换: 只动颜色属性值里的精确 hex, 不碰 id/url; 未给 palette 时字节不变
//   ④ 2 张种子资产: ≤15KB、无字、meta 与 SVG viewBox 一致、guide 的 anchors/slots 与 meta 对齐
//   ⑤ `buildIllustrationScene` 与验收示例: showcase 门禁 0 error + 字节确定
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ShapeInputError } from '../guard.js';
import { embedAsset } from './svg-asset.js';
import {
  buildIllustrationScene, embedIllustration, type IllustrationMeta,
} from './illustration.js';
import { audit } from '../knives/audit.js';
import { exportScene } from '../export.js';
import { built as exampleBuilt, options as exampleOptions, scene as exampleScene } from '../../examples/gallery/illustration-kit.js';

const ASSETS = new URL('../../assets/illustrations/', import.meta.url);
const ASSET_NAMES = ['iceberg', 'balance-scale'] as const;

type AssetBundle = { svg: string; meta: IllustrationMeta; guide: string };
const loadAsset = (name: string): AssetBundle => ({
  svg: readFileSync(fileURLToPath(new URL(`${name}/${name}.svg`, ASSETS)), 'utf8'),
  meta: JSON.parse(readFileSync(fileURLToPath(new URL(`${name}/${name}.meta.json`, ASSETS)), 'utf8')) as IllustrationMeta,
  guide: readFileSync(fileURLToPath(new URL(`${name}/${name}.guide.md`, ASSETS)), 'utf8'),
});
const ASSET_MAP: Record<string, AssetBundle> = Object.fromEntries(ASSET_NAMES.map((n) => [n, loadAsset(n)]));

const PROBE_META: IllustrationMeta = {
  name: 'probe',
  version: 1,
  viewBox: [0, 0, 100, 50],
  anchors: {
    center: { x: 50, y: 25 },
    corner: { x: 0, y: 0, side: 'left' },
  },
  slots: {
    box: { rect: [10, 10, 30, 20], maxLines: 2, align: 'start' },
  },
  paletteSlots: { primary: '#3b82f6', accent: '#0ea5e9' },
};

const probeSvg = (body = '<rect x="0" y="0" width="10" height="10" fill="#3b82f6"/>', vb = '0 0 100 50'): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`;

const throws = (fn: () => unknown): ShapeInputError => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ShapeInputError);
    return e as ShapeInputError;
  }
  throw new Error('本该抛 ShapeInputError, 却没有');
};

/** 从 guide 的 `## anchors` / `## slots` 小节抽 `- \`name\`` 列表 */
function guideNames(guide: string, section: 'anchors' | 'slots'): string[] {
  const lines = guide.split('\n');
  const start = lines.findIndex((l) => l.trim() === `## ${section}`);
  expect(start).toBeGreaterThanOrEqual(0);
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break;
    const m = /^-\s+`([^`]+)`\s*:/.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}

describe('embed/illustration · 插画资产包协议与种子资产', () => {
  // --- ① xMidYMid meet 投影数学 ----------------------------------------
  it('宽留白(rect 比 viewBox 更宽): scale=min 取高, 内容水平居中, inkRect 不含留白', () => {
    const ill = embedIllustration(probeSvg(), PROBE_META, { rect: { x: 100, y: 50, w: 400, h: 100 } });
    expect(ill.inkRect).toEqual({ x: 200, y: 50, w: 200, h: 100 });
    expect(ill.anchor('center')).toEqual({ x: 300, y: 100 });
    expect(ill.anchor('corner')).toEqual({ x: 200, y: 50, side: 'left' });
    expect(ill.slot('box')).toEqual({ rect: { x: 220, y: 70, w: 60, h: 40 }, maxLines: 2, align: 'start' });
    expect(ill.embed.id).toBe('probe');
    expect(ill.embed.rect).toEqual({ x: 100, y: 50, w: 400, h: 100 });
  });

  it('高留白(rect 比 viewBox 更高): 内容垂直居中, letterbox 偏移落在 y 上', () => {
    const ill = embedIllustration(probeSvg(), PROBE_META, { rect: { x: 10, y: 20, w: 100, h: 200 } });
    expect(ill.inkRect).toEqual({ x: 10, y: 95, w: 100, h: 50 });
    expect(ill.anchor('center')).toEqual({ x: 60, y: 120 });
    expect(ill.anchor('corner').y).toBe(95);
    expect(ill.slot('box').rect).toEqual({ x: 20, y: 105, w: 30, h: 20 });
  });

  it('viewBox 的 x/y 原点非零时按 (x - vb.x) 平移; 同宽高比时 inkRect 与 rect 重合', () => {
    const meta: IllustrationMeta = { ...PROBE_META, viewBox: [10, 20, 100, 50] };
    const ill = embedIllustration(probeSvg('<rect width="1" height="1"/>', '10 20 100 50'), meta, {
      rect: { x: 0, y: 0, w: 200, h: 100 },
    });
    expect(ill.inkRect).toEqual({ x: 0, y: 0, w: 200, h: 100 });
    expect(ill.anchor('corner')).toEqual({ x: -20, y: -40, side: 'left' });
    expect(ill.anchor('center')).toEqual({ x: 80, y: 10 });
  });

  it('未知 anchor / slot 抛清晰错误(带可用名单)', () => {
    const ill = embedIllustration(probeSvg(), PROBE_META, { rect: { x: 0, y: 0, w: 100, h: 50 } });
    const ae = throws(() => ill.anchor('nope'));
    expect(ae.shape).toBe('embedIllustration');
    expect(ae.field).toBe('anchor.nope');
    expect(ae.message).toContain('center');
    const se = throws(() => ill.slot('nope'));
    expect(se.field).toBe('slot.nope');
    expect(se.message).toContain('box');
  });

  // --- ② 守卫: 无字 / 无 var / viewBox 对账 -----------------------------
  it('硬禁 <text> / <tspan> / <textPath>: 大小写 / 属性 / 自闭合 / 闭合标签都拒', () => {
    const cases = [
      '<text x="1">hi</text>',
      '<TEXT>hi</TEXT>',
      '<text/>',
      '<tspan fill="#3b82f6">x</tspan>',
      '</text>',
      '<textPath href="#p">x</textPath>',
    ];
    for (const body of cases) {
      const e = throws(() => embedIllustration(probeSvg(body), PROBE_META, { rect: { x: 0, y: 0, w: 100, h: 50 } }));
      expect(e.shape).toBe('embedIllustration');
      expect(e.field).toBe('svg.text');
    }
  });

  it('硬禁 CSS var() 上色(rsvg 会静默画成黑块)', () => {
    const e = throws(() => embedIllustration(
      probeSvg('<rect width="10" height="10" fill="var(--primary)"/>'), PROBE_META, { rect: { x: 0, y: 0, w: 100, h: 50 } },
    ));
    expect(e.field).toBe('svg.css-var');
    expect(e.message).toContain('var()');
  });

  it('embedAsset 的 fail-closed 守卫照常生效(script / use / 事件属性 / 外链)', () => {
    const cases: Array<[string, string]> = [
      ['<script>alert(1)</script>', 'script'],
      ['<use href="#x"/>', 'use'],
      ['<rect width="1" height="1" onclick="go()"/>', 'on*'],
    ];
    for (const [body, field] of cases) {
      const e = throws(() => embedIllustration(probeSvg(body), PROBE_META, { rect: { x: 0, y: 0, w: 100, h: 50 } }));
      expect(e.shape).toBe('embedAsset');
      expect(e.field).toBe(field);
    }
  });

  it('meta.viewBox 必须与 SVG 根 viewBox 一致(数值容差内; 顺序 / 数值不一致都拒)', () => {
    const rect = { x: 0, y: 0, w: 100, h: 50 };
    // 浮点写法差异在容差内
    expect(() => embedIllustration(probeSvg(undefined, '0 0 100.0005 50'), PROBE_META, { rect })).not.toThrow();
    const bad = throws(() => embedIllustration(probeSvg(undefined, '0 0 100 51'), PROBE_META, { rect }));
    expect(bad.field).toBe('meta.viewBox');
    expect(bad.message).toContain('不一致');
    // 顺序不同也是不一致(宽高互换是另一个坐标系)
    expect(throws(() => embedIllustration(probeSvg(undefined, '0 0 50 100'), PROBE_META, { rect })).field).toBe('meta.viewBox');
    // 根没有 viewBox(即使 width/height 能兜底)也拒: 协议要求显式 viewBox
    const noVb = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><rect width="1" height="1"/></svg>';
    expect(throws(() => embedIllustration(noVb, PROBE_META, { rect })).field).toBe('svg.viewBox');
  });

  // --- ③ 调色板确定性字面替换 -------------------------------------------
  it('palette 未给时 markup 与 embedAsset 逐字节相同(占位色原样保留)', () => {
    const svg = probeSvg('<rect width="1" height="1" fill="#3b82f6" stroke="#0ea5e9"/>');
    const ill = embedIllustration(svg, PROBE_META, { rect: { x: 0, y: 0, w: 100, h: 50 } });
    expect(ill.embed.asset.markup).toBe(embedAsset(svg, { name: 'probe' }).markup);
    expect(ill.embed.asset.markup).toContain('fill="#3b82f6"');
    expect(ill.embed.asset.markup).toContain('stroke="#0ea5e9"');
  });

  it('palette 按声明槽替换颜色属性值里的精确 hex, 两次一致且与键顺序无关', () => {
    const svg = probeSvg('<rect width="1" height="1" fill="#3b82f6" stroke="#0ea5e9"/><circle r="1" fill="#3b82f6"/>');
    const a = embedIllustration(svg, PROBE_META, { rect: { x: 0, y: 0, w: 100, h: 50 }, palette: { primary: '#111827', accent: '#059669' } });
    const b = embedIllustration(svg, PROBE_META, { rect: { x: 0, y: 0, w: 100, h: 50 }, palette: { accent: '#059669', primary: '#111827' } });
    expect(a.embed.asset.markup).toBe(b.embed.asset.markup);
    expect(a.embed.asset.markup).toContain('fill="#111827"');
    expect(a.embed.asset.markup).toContain('stroke="#059669"');
    expect(a.embed.asset.markup).not.toContain('#3b82f6');
    expect(a.embed.asset.markup).not.toContain('#0ea5e9');
    // 只给一个槽: 另一个占位色原样保留
    const c = embedIllustration(svg, PROBE_META, { rect: { x: 0, y: 0, w: 100, h: 50 }, palette: { primary: '#111827' } });
    expect(c.embed.asset.markup).toContain('stroke="#0ea5e9"');
    expect(c.embed.asset.markup).toContain('fill="#111827"');
    // 同一份输入两次调用逐字节一致
    expect(JSON.stringify(embedIllustration(svg, PROBE_META, { rect: { x: 0, y: 0, w: 100, h: 50 }, palette: { primary: '#111827' } })))
      .toBe(JSON.stringify(c));
  });

  it('palette 不误伤 id / url / href / data-* 属性(只认颜色属性值里的精确 hex)', () => {
    const body = [
      '<defs><rect id="3b82f6" width="2" height="2"/></defs>',
      '<rect width="1" height="1" fill="url(#3b82f6)"/>',
      '<a href="#3b82f6"><rect width="1" height="1" fill="#3b82f6"/></a>',
      '<rect width="1" height="1" data-color="#3b82f6" fill="#3B82F6"/>',
    ].join('');
    const ill = embedIllustration(probeSvg(body), PROBE_META, {
      rect: { x: 0, y: 0, w: 100, h: 50 }, palette: { primary: '#111827' },
    });
    const m = ill.embed.asset.markup;
    expect(m).toContain('id="probe-3b82f6"');
    expect(m).toContain('url(#probe-3b82f6)');
    expect(m).toContain('href="#probe-3b82f6"');
    expect(m).toContain('data-color="#3b82f6"');
    expect(m).toContain('fill="#111827"');
    expect(m).not.toContain('url(#111827)');
  });

  it('非法颜色 / 未声明的 palette 键当场抛(基本颜色守卫)', () => {
    const rect = { x: 0, y: 0, w: 100, h: 50 };
    expect(throws(() => embedIllustration(probeSvg(), PROBE_META, { rect, palette: { primary: 'red' } })).field)
      .toBe('palette.primary');
    expect(throws(() => embedIllustration(probeSvg(), PROBE_META, { rect, palette: { primary: '#12' } })).field)
      .toBe('palette.primary');
    expect(throws(() => embedIllustration(probeSvg(), PROBE_META, { rect, palette: { ghost: '#111827' } })).field)
      .toBe('palette.ghost');
    const badMeta: IllustrationMeta = { ...PROBE_META, paletteSlots: { primary: 'not-a-color' } };
    expect(throws(() => embedIllustration(probeSvg(), badMeta, { rect })).field).toBe('meta.paletteSlots.primary');
  });

  // --- ④ 两张种子资产 ---------------------------------------------------
  for (const name of ASSET_NAMES) {
    it(`种子资产 ${name}: 体积 ≤15KB / 无字无 var / 过 embedAsset 守卫 / meta 与 SVG viewBox 对账`, () => {
      const { svg, meta } = ASSET_MAP[name];
      expect(new TextEncoder().encode(svg).length).toBeLessThanOrEqual(15 * 1024);
      expect(svg).not.toMatch(/<\s*\/?\s*(?:text|tspan|textpath)\b/i);
      expect(svg).not.toMatch(/\bvar\s*\(/i);
      expect(meta.name).toBe(name);
      // embedAsset 全部守卫(会抛即失败)
      const raw = embedAsset(svg, { name });
      expect(raw.viewBox).toEqual({ x: meta.viewBox[0], y: meta.viewBox[1], w: meta.viewBox[2], h: meta.viewBox[3] });
      const ill = embedIllustration(svg, meta, { rect: { x: 0, y: 0, w: 480, h: 360 } });
      expect(ill.embed.asset.dropped.some((d) => d.includes('根 <svg>') || d.includes('空的'))).toBe(false);
      // 至少 3 个锚点与 2 个文字槽
      expect(Object.keys(meta.anchors).length).toBeGreaterThanOrEqual(3);
      expect(Object.keys(meta.slots).length).toBeGreaterThanOrEqual(2);
      // 调色板占位色确实都在底图里出现(否则 paletteSlots 是死数据)
      for (const color of Object.values(meta.paletteSlots ?? {})) {
        expect(svg.toLowerCase()).toContain(color.toLowerCase());
      }
    });

    it(`种子资产 ${name}: guide 20–40 行 / 示例 ≤15 行 / anchors 与 slots 和 meta 双向对齐`, () => {
      const { meta, guide } = ASSET_MAP[name];
      const lines = guide.replace(/\n$/, '').split('\n');
      expect(lines.length).toBeGreaterThanOrEqual(20);
      expect(lines.length).toBeLessThanOrEqual(40);
      const code = /```ts\n([\s\S]*?)\n```/.exec(guide);
      expect(code).not.toBeNull();
      expect(code![1].split('\n').length).toBeLessThanOrEqual(15);
      expect(guideNames(guide, 'anchors').sort()).toEqual(Object.keys(meta.anchors).sort());
      expect(guideNames(guide, 'slots').sort()).toEqual(Object.keys(meta.slots).sort());
    });
  }

  // --- ⑤ buildIllustrationScene 与验收示例 ------------------------------
  it('buildIllustrationScene: slot + anchor 标注、标题/页脚落位, showcase 门禁 0 error, 字节确定', () => {
    const { svg, meta } = ASSET_MAP.iceberg;
    const spec = {
      title: 'AI 能力值被低估的冰山模型',
      callouts: [
        { slot: 'above_label', text: '显性能力\n只占 20%' },
        { slot: 'below_label', text: '隐性成本与阻力\n才是水下主体' },
        { anchor: 'waterline_right', text: '水线' },
      ],
      footer: '水线之上是演示, 水线之下是组织与算力',
    } as const;
    const a = buildIllustrationScene(svg, meta, spec);
    const b = buildIllustrationScene(svg, meta, spec);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(a.options.level).toBe('showcase');
    expect(Object.keys(a.plan.anchors).sort()).toEqual(Object.keys(meta.anchors).sort());
    expect(Object.keys(a.plan.slots).sort()).toEqual(Object.keys(meta.slots).sort());
    expect(a.plan.edgeIds).toEqual(['iceberg:leader-2']);
    expect(a.plan.textIds).toEqual([
      'iceberg:callout-0', 'iceberg:callout-1', 'iceberg:callout-2', 'iceberg:title', 'iceberg:footer',
    ]);
    // inkRect 落在 embedRect 内(等比 contain + 居中留白)
    expect(a.plan.inkRect.x).toBeGreaterThanOrEqual(a.plan.embedRect.x - 0.1);
    expect(a.plan.inkRect.y).toBeGreaterThanOrEqual(a.plan.embedRect.y - 0.1);
    expect(a.plan.inkRect.x + a.plan.inkRect.w).toBeLessThanOrEqual(a.plan.embedRect.x + a.plan.embedRect.w + 0.1);
    expect(a.plan.inkRect.y + a.plan.inkRect.h).toBeLessThanOrEqual(a.plan.embedRect.y + a.plan.embedRect.h + 0.1);

    const report = audit(a.scene, { level: 'showcase' });
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(report.pass).toBe(true);

    const outA = exportScene(a.scene, a.options);
    const outB = exportScene(b.scene, b.options);
    expect(outA.draft).toBe(false);
    expect(outA.svg).toBe(outB.svg);
    expect(outA.svg).toContain('preserveAspectRatio="xMidYMid meet"');
  });

  it('buildIllustrationScene: 第二张资产(balance-scale)的三槽对齐(含 end)也过 showcase 门禁', () => {
    const { svg, meta } = ASSET_MAP['balance-scale'];
    const built = buildIllustrationScene(svg, meta, {
      title: '自建还是采购: 天平上的两笔账',
      callouts: [
        { slot: 'top_caption', text: '一次取舍, 两套代价' },
        { slot: 'left_caption', text: '自建\n可控但慢' },
        { slot: 'right_caption', text: '采购\n快但有锁定' },
      ],
      footer: '横梁水平 = 当下尚未分出轻重',
    });
    const report = audit(built.scene, { level: 'showcase' });
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(report.pass).toBe(true);
    expect(exportScene(built.scene, built.options).draft).toBe(false);
  });

  it('buildIllustrationScene: 标注错误当场抛(slot+anchor 同给 / 未知名 / 槽位行数超限)', () => {
    const { svg, meta } = ASSET_MAP.iceberg;
    expect(throws(() => buildIllustrationScene(svg, meta, {
      callouts: [{ slot: 'above_label', anchor: 'tip', text: 'x' }],
    })).field).toBe('callout[0]');
    expect(throws(() => buildIllustrationScene(svg, meta, {
      callouts: [{ slot: 'no_such_slot', text: 'x' }],
    })).field).toBe('slot.no_such_slot');
    expect(throws(() => buildIllustrationScene(svg, meta, {
      callouts: [{ anchor: 'no_such_anchor', text: 'x' }],
    })).field).toBe('anchor.no_such_anchor');
    expect(throws(() => buildIllustrationScene(svg, meta, {
      callouts: [{ slot: 'above_label', text: '第一行\n第二行\n第三行\n第四行' }],
    })).field).toBe('callout[0].text');
  });

  it('验收示例 examples/gallery/illustration-kit.ts: 导出的 scene + options 过 showcase 且与重算一致', () => {
    expect(exampleOptions.level).toBe('showcase');
    const report = audit(exampleScene, { level: 'showcase' });
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(report.pass).toBe(true);
    const out = exportScene(exampleScene, exampleOptions);
    expect(out.draft).toBe(false);
    const recomputed = buildIllustrationScene(ASSET_MAP.iceberg.svg, ASSET_MAP.iceberg.meta, {
      title: 'AI 能力值被低估的冰山模型',
      callouts: [
        { slot: 'above_label', text: '显性能力\n只占 20%' },
        { slot: 'below_label', text: '隐性成本与阻力\n才是水下主体' },
      ],
      footer: '水线之上是演示, 水线之下是组织与算力',
    });
    expect(JSON.stringify(recomputed.plan)).toBe(JSON.stringify(exampleBuilt.plan));
    expect(JSON.stringify(recomputed.scene)).toBe(JSON.stringify(exampleScene));
  });
});
