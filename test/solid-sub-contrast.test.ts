// =====================================================================
// solid-sub-contrast · `variant: 'solid'` 节点 `sub` 副标题的对比度口径(issue 6)
//
// 由来: `nodeShape` 原先对所有 `dim` 行(次标签)统一叠 `opacity: 0.72`。outline/tint 没问题,
// 但 solid 档的 `solidText` 是深底白字(blue 等)/ amber 浅底深字, 再叠 0.72 会把对比度压到
// 3.4:1 甚至 2.67:1(emerald) —— 实测视觉验收时蓝底 solid 主角卡的副标题发灰、触发返工。
//
// 口径修正: **solid 档的次标签不再降透明度**(与主标签同用 `solidText`; 层级靠字号 −2 与字重 400),
// outline / tint 保持 0.72 淡化(老产物字节不变)。本文件按 WCAG 相对亮度逐主题 × tone 钉住:
//   · solid 三主题 × 7 tone 的 sub 对比度 = 该 tone `solidText`/`solidBg` 的主标签对比度
//   · 深底白字档 + amber 浅底深字 ≥ 4.5:1(WCAG AA 正文); emerald / teal 的实底色本身只有
//     ~3.77 / 3.74:1(调色板极限), 断言它们不劣化且与主标签同色(≥ 3.7:1)
//   · outline / tint 的 sub 仍是 opacity 0.72
//   · 同输入同字节(纯属性断言 + serialize 字节)
// =====================================================================

import { describe, expect, it } from 'bun:test';
import type { Descriptor } from '../src/descriptor';
import { serialize } from '../src/serialize';
import { nodeShape } from '../src/shapes/node';
import { THEMES, TONES, type Mode, type Tone, type Variant } from '../src/theme';

type TextDesc = Extract<Descriptor, { kind: 'text' }>;

const textsOf = (d: Descriptor[]): TextDesc[] =>
  d.filter((c): c is TextDesc => c.kind === 'text');

const hexToRgb = (hex: string): [number, number, number] => {
  const s = hex.replace('#', '');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};

/** WCAG 2.x 相对亮度 */
const luminance = (rgb: [number, number, number]): number => {
  const lin = (c: number): number => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
};

const contrast = (a: [number, number, number], b: [number, number, number]): number => {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** 半透明文字叠在实底上的合成色(与 SVG opacity 合成同一口径: sRGB 通道线性插值) */
const composite = (fg: [number, number, number], bg: [number, number, number], alpha: number): [number, number, number] => [
  Math.round(fg[0] * alpha + bg[0] * (1 - alpha)),
  Math.round(fg[1] * alpha + bg[1] * (1 - alpha)),
  Math.round(fg[2] * alpha + bg[2] * (1 - alpha)),
];

const solidNode = (mode: Mode, tone: Tone) => nodeShape({
  x: 0, y: 0, w: 160, h: 60, label: '主标题', sub: '副标签', tone, variant: 'solid', theme: THEMES[mode],
});

describe('solid 档 sub 副标题对比度(issue 6)', () => {
  const MODES: Mode[] = ['light', 'dark', 'paper'];

  it('三主题 × 7 tone: solid 的 sub 与主标签同色、不叠 opacity, 对比度不低于 AA / 不劣化', () => {
    const AA = 4.5;
    const HIGH: Tone[] = ['slate', 'blue', 'amber', 'rose', 'violet'];
    for (const mode of MODES) {
      const palette = THEMES[mode].tones;
      for (const tone of TONES) {
        const p = palette[tone];
        const rows = textsOf(solidNode(mode, tone).children);
        expect(rows).toHaveLength(2);
        const [main, sub] = rows;
        // 颜色与主标签同源 solidText; sub 不降透明度
        expect(main!.attrs!.fill, `${mode}.${tone} 主标签`) .toBe(p.solidText);
        expect(sub!.attrs!.fill, `${mode}.${tone} 副标签`).toBe(p.solidText);
        expect(main!.attrs!.opacity).toBeUndefined();
        expect(sub!.attrs!.opacity).toBeUndefined();
        // 层级仍靠字号 −2 与字重 400(不是靠透明度; 400 是缺省字重, 序列化时省略属性)
        expect(sub!.attrs!['font-size']).toBe(11);
        expect(sub!.attrs!['font-weight'] ?? 400).toBe(400);

        const fg = hexToRgb(p.solidText);
        const bg = hexToRgb(p.solidBg);
        const c = contrast(fg, bg);
        // 修正前(0.72 淡化)的对比度: 修正必须严格更高
        const before = contrast(composite(fg, bg, 0.72), bg);
        expect(c, `${mode}.${tone} sub 对比度应高于旧 0.72 淡化`).toBeGreaterThan(before);
        if (HIGH.includes(tone)) {
          expect(c, `${mode}.${tone} solid sub 应 ≥ ${AA}:1`).toBeGreaterThanOrEqual(AA);
        } else {
          // emerald / teal 实底色对白字本身约 3.77 / 3.74: 与主标签同对比度即已达调色板极限
          expect(c, `${mode}.${tone} solid sub 不得劣化`).toBeGreaterThanOrEqual(3.7);
        }
      }
    }
  });

  it('amber 浅底深字例外: solidText 是深字(#451a03), solid sub 对比度 ≥ 4.5:1 且不发白', () => {
    for (const mode of MODES) {
      const p = THEMES[mode].tones.amber;
      expect(p.solidText).toBe('#451a03');
      expect(luminance(hexToRgb(p.solidText))).toBeLessThan(luminance(hexToRgb(p.solidBg)));
      const rows = textsOf(solidNode(mode, 'amber').children);
      expect(rows[1]!.attrs!.fill).toBe(p.solidText);
      expect(rows[1]!.attrs!.opacity).toBeUndefined();
      expect(contrast(hexToRgb(p.solidText), hexToRgb(p.solidBg))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('outline / tint 仍保持 sub opacity 0.72(只动 solid 档)', () => {
    for (const mode of MODES) {
      for (const tone of TONES) {
        for (const variant of ['outline', 'tint'] as Variant[]) {
          const rows = textsOf(nodeShape({
            x: 0, y: 0, w: 160, h: 60, label: '主', sub: '副', tone, variant, theme: THEMES[mode],
          }).children);
          expect(rows).toHaveLength(2);
          expect(rows[0]!.attrs!.opacity).toBeUndefined();
          expect(rows[1]!.attrs!.opacity, `${mode}.${tone}.${variant}`).toBe(0.72);
        }
      }
    }
  });

  it('确定性: 同输入同属性同字节; solid 产物不含淡化 opacity, outline 仍有 0.7(0.72 序列化 1 位小数)', () => {
    const a = serialize(solidNode('dark', 'blue'));
    const b = serialize(solidNode('dark', 'blue'));
    expect(a).toBe(b);
    expect(a).not.toContain('opacity=');
    const outline = serialize(nodeShape({
      x: 0, y: 0, w: 160, h: 60, label: '主', sub: '副', tone: 'slate', theme: THEMES.light,
    }));
    expect(outline).toContain('opacity="0.7"');
  });
});
