// =====================================================================
// embed/illustration-kits · puzzle-2x2 与 butterfly-compare 种子资产验收
//   守三件套齐全、无字守卫、viewBox/槽位/锚点契约、palette 确定性替换、
//   buildIllustrationScene + exportScene 在 showcase 档 pass 且 draft=false。
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { embedAsset } from './svg-asset.js';
import {
  buildIllustrationScene, embedIllustration,
  type IllustrationMeta, type IllustrationSceneSpec,
} from './illustration.js';
import { exportScene } from '../export.js';
import {
  built as puzzleBuilt, meta as puzzleExampleMeta, options as puzzleOptions,
  scene as puzzleScene, svgText as puzzleSvgText,
} from '../../examples/gallery/illustration-puzzle.js';
import {
  built as butterflyBuilt, meta as butterflyExampleMeta, options as butterflyOptions,
  scene as butterflyScene, svgText as butterflySvgText,
} from '../../examples/gallery/illustration-butterfly.js';

const NAMES = ['puzzle-2x2', 'butterfly-compare'] as const;
type AssetName = (typeof NAMES)[number];

const assetPath = (name: AssetName, suffix: string): string =>
  fileURLToPath(new URL(`../../assets/illustrations/${name}/${name}.${suffix}`, import.meta.url));

type Bundle = { svg: string; meta: IllustrationMeta; guide: string };
const loadBundle = (name: AssetName): Bundle => ({
  svg: readFileSync(assetPath(name, 'svg'), 'utf8'),
  meta: JSON.parse(readFileSync(assetPath(name, 'meta.json'), 'utf8')) as IllustrationMeta,
  guide: readFileSync(assetPath(name, 'guide.md'), 'utf8'),
});
const BUNDLES: Record<AssetName, Bundle> = {
  'puzzle-2x2': loadBundle('puzzle-2x2'),
  'butterfly-compare': loadBundle('butterfly-compare'),
};

const SIDES = new Set(['left', 'right', 'top', 'bottom']);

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
  return out.sort();
}

function rectsOverlap(a: number[], b: number[]): boolean {
  return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
}

function expectShowcaseClean(scene: Parameters<typeof exportScene>[0], options: Parameters<typeof exportScene>[1]) {
  const out = exportScene(scene, options);
  expect(out.report.pass).toBe(true);
  expect(out.draft).toBe(false);
  expect(out.report.metrics.errors).toBe(0);
  expect(out.report.metrics.warnings).toBe(0);
  return out;
}

describe('embed/illustration-kits · puzzle-2x2 与 butterfly-compare 资产包', () => {
  for (const name of NAMES) {
    it(`${name}: 三件套齐全, guide 20–40 行且示例 ≤15 行、锚点与槽位和 meta 双向对齐`, () => {
      for (const suffix of ['svg', 'meta.json', 'guide.md']) {
        expect(existsSync(assetPath(name, suffix))).toBe(true);
      }
      const { meta, guide } = BUNDLES[name];
      expect(meta.name).toBe(name);
      expect(meta.version).toBe(1);
      const lines = guide.replace(/\n$/, '').split('\n');
      expect(lines.length).toBeGreaterThanOrEqual(20);
      expect(lines.length).toBeLessThanOrEqual(40);
      const code = /```ts\n([\s\S]*?)\n```/.exec(guide);
      expect(code).not.toBeNull();
      expect(code![1].split('\n').length).toBeLessThanOrEqual(15);
      expect(guideNames(guide, 'anchors')).toEqual(Object.keys(meta.anchors).sort());
      expect(guideNames(guide, 'slots')).toEqual(Object.keys(meta.slots).sort());
    });

    it(`${name}: SVG 过 embedAsset 守卫、无字无 var()、viewBox 一致且 ≤15KB`, () => {
      const { svg, meta } = BUNDLES[name];
      expect(new TextEncoder().encode(svg).length).toBeLessThanOrEqual(15 * 1024);
      expect(svg).not.toMatch(/<\s*\/?\s*(?:text|tspan|textpath)\b/i);
      expect(svg).not.toMatch(/\bvar\s*\(/i);
      expect(svg).not.toMatch(/<\s*(?:script|image|use|foreignObject)\b|\son[a-z]+\s*=/i);
      const raw = embedAsset(svg, { name });
      expect(raw.viewBox).toEqual({ x: meta.viewBox[0], y: meta.viewBox[1], w: meta.viewBox[2], h: meta.viewBox[3] });
      expect(meta.viewBox).toEqual([0, 0, 800, 460]);
      expect(raw.dropped).toEqual([]);
      const slots = meta.paletteSlots ?? {};
      const slotKeys = Object.keys(slots);
      expect(slotKeys.length).toBeGreaterThanOrEqual(3);
      expect(slotKeys.length).toBeLessThanOrEqual(5);
      for (const hex of Object.values(slots)) {
        expect(svg.toLowerCase()).toContain(hex.toLowerCase());
      }
    });

    it(`${name}: 锚点在 viewBox 内且 side 合法, 槽位在 viewBox 内且两两不重叠`, () => {
      const { meta } = BUNDLES[name];
      const [vx, vy, vw, vh] = meta.viewBox;
      expect(Object.keys(meta.anchors).length).toBeGreaterThanOrEqual(5);
      expect(Object.keys(meta.anchors).length).toBeLessThanOrEqual(8);
      for (const a of Object.values(meta.anchors)) {
        expect(a.x).toBeGreaterThanOrEqual(vx);
        expect(a.x).toBeLessThanOrEqual(vx + vw);
        expect(a.y).toBeGreaterThanOrEqual(vy);
        expect(a.y).toBeLessThanOrEqual(vy + vh);
        if (a.side !== undefined) expect(SIDES.has(a.side)).toBe(true);
      }
      const rects = Object.values(meta.slots).map((s) => s.rect);
      for (const r of rects) {
        expect(r[2]).toBeGreaterThan(0);
        expect(r[3]).toBeGreaterThan(0);
        expect(r[0]).toBeGreaterThanOrEqual(vx);
        expect(r[1]).toBeGreaterThanOrEqual(vy);
        expect(r[0] + r[2]).toBeLessThanOrEqual(vx + vw);
        expect(r[1] + r[3]).toBeLessThanOrEqual(vy + vh);
      }
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          expect(rectsOverlap(rects[i], rects[j])).toBe(false);
        }
      }
    });

    it(`${name}: 默认 palette 与 embedAsset 字节一致, 覆盖 palette 替换精确且字节确定`, () => {
      const { svg, meta } = BUNDLES[name];
      const rect = { x: 0, y: 0, w: 800, h: 460 };
      const plain = embedIllustration(svg, meta, { rect });
      const raw = embedAsset(svg, { name: meta.name });
      expect(plain.embed.asset.markup).toBe(raw.markup);
      expect(plain.embed.asset.markup).toBe(embedIllustration(svg, meta, { rect }).embed.asset.markup);

      const keys = Object.keys(meta.paletteSlots!).sort();
      const targets = ['#112233', '#445566', '#778899', '#aabbcc'];
      const palette = Object.fromEntries(keys.map((k, i) => [k, targets[i]]));
      const reversed = Object.fromEntries([...keys].reverse().map((k) => [k, palette[k]]));
      const a = embedIllustration(svg, meta, { rect, palette });
      const b = embedIllustration(svg, meta, { rect, palette: reversed });
      expect(a.embed.asset.markup).toBe(b.embed.asset.markup);
      for (const k of keys) {
        expect(a.embed.asset.markup.toLowerCase()).not.toContain(meta.paletteSlots![k].toLowerCase());
        expect(a.embed.asset.markup.toLowerCase()).toContain(palette[k].toLowerCase());
      }
      // 单槽覆盖不动其它占位色
      const onlyFirst = embedIllustration(svg, meta, { rect, palette: { [keys[0]]: targets[0] } });
      expect(onlyFirst.embed.asset.markup.toLowerCase()).toContain(targets[0].toLowerCase());
      for (const k of keys.slice(1)) {
        expect(onlyFirst.embed.asset.markup.toLowerCase()).toContain(meta.paletteSlots![k].toLowerCase());
      }
    });
  }

  it('puzzle-2x2: 四个槽位各归其位过 showcase, 全锚点与混合标注场景也过 showcase', () => {
    const { svg, meta } = BUNDLES['puzzle-2x2'];
    expect(puzzleExampleMeta).toEqual(meta);
    expect(puzzleSvgText).toBe(svg);
    const fourPieces = [
      '用户洞察\n找准真痛点\n不做伪需求',
      '技术可行\n工程能落地\n架构可演进',
      '商业闭环\n价值能定价\n增长可持续',
      '体验细节\n上手零门槛\n留存有口碑',
    ];
    for (const text of fourPieces) {
      expect((puzzleScene.texts ?? []).some((t) => t.text === text)).toBe(true);
    }
    expectShowcaseClean(puzzleScene, puzzleOptions);
    expect(puzzleBuilt.plan.textIds).toHaveLength(6);

    const anchorSpec: IllustrationSceneSpec = {
      title: '拼图六锚点演示',
      callouts: Object.keys(meta.anchors).map((anchor) => ({ anchor, text: '组件标注' })),
    };
    const anchorsOnly = buildIllustrationScene(svg, meta, anchorSpec);
    expectShowcaseClean(anchorsOnly.scene, anchorsOnly.options);

    const mixed = buildIllustrationScene(svg, meta, {
      title: '槽位与锚点混排',
      callouts: [
        { slot: 'left_top', text: '用户洞察\n找准真痛点' },
        { slot: 'right_bottom', text: '体验细节\n留存有口碑' },
        { anchor: 'top_seam', text: '顶边咬合' },
        { anchor: 'bottom_seam', text: '底边咬合' },
      ],
    });
    expectShowcaseClean(mixed.scene, mixed.options);
  });

  it('butterfly-compare: 左右槽 + 中轴锚点(含 palette)与全锚点场景均过 showcase', () => {
    const { svg, meta } = BUNDLES['butterfly-compare'];
    expect(butterflyExampleMeta).toEqual(meta);
    expect(butterflySvgText).toBe(svg);
    const butterflyTexts = butterflyScene.texts ?? [];
    expect(butterflyTexts.some((t) => t.text === '深度\n钻透底层原理\n建立技术壁垒')).toBe(true);
    expect(butterflyTexts.some((t) => t.text === '广度\n理解业务全局\n跨界协同落地')).toBe(true);
    expect(butterflyTexts.some((t) => t.text === '共同的问题解决力')).toBe(true);
    expect(butterflyBuilt.plan.textIds).toHaveLength(6);
    expectShowcaseClean(butterflyScene, butterflyOptions);

    const custom = buildIllustrationScene(svg, meta, {
      title: '一体两面: 自定义主题色',
      palette: { primary: '#7c3aed', accent: '#059669' },
      callouts: [
        { slot: 'left_caption', text: 'A 面\n理想与长期' },
        { slot: 'right_caption', text: 'B 面\n现实与短期' },
        { anchor: 'axis_top', text: '同一根中轴' },
      ],
    });
    expectShowcaseClean(custom.scene, custom.options);
    expect(custom.scene.embeds![0].asset.markup).toContain('fill="#7c3aed"');
    expect(custom.scene.embeds![0].asset.markup).toContain('fill="#059669"');

    const anchorSpec: IllustrationSceneSpec = {
      title: '双翼六锚点演示',
      callouts: [
        { anchor: 'axis_top', text: '共同基准' },
        { anchor: 'axis_bottom', text: '底层共识' },
        { anchor: 'left_fore_outer', text: '左前翅' },
        { anchor: 'left_hind_outer', text: '左后翅' },
        { anchor: 'right_fore_outer', text: '右前翅' },
        { anchor: 'right_hind_outer', text: '右后翅' },
      ],
    };
    const anchorOnly = buildIllustrationScene(svg, meta, anchorSpec);
    expectShowcaseClean(anchorOnly.scene, anchorOnly.options);
    expect(JSON.stringify(buildIllustrationScene(svg, meta, anchorSpec))).toBe(JSON.stringify(anchorOnly));
  });
});
