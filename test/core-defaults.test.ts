// =====================================================================
// core-defaults · issue 4 内核默认值(组框层次 / 线专用槽 / dark 卡片体 / fit 留白 / 图标尺寸)
//
// 守的是"默认观感"这一层(L1 改字节), 每条都钉死数值与取色口径:
//   · 组框无 tone 读 `theme.groupStroke` / `text`; 显式 tone 仍走 `tones[tone]`
//   · 组框缺省 dash `2 4` / 线宽 1 / 标题 11 号 600(与 `groupLabelRect` 同源)
//   · 边 / 分隔线 / 分区线的 tone 线色走 `tones[tone].edge`(缺 edge 回退 border; 显式 color 最高)
//   · light `border` 300 → 400 档; dark surface → `#162032`
//   · `fit: true` 缺省 padding 24; `ICON_DEFAULTS.size` 32
// =====================================================================

import { describe, expect, it } from 'bun:test';
import {
  GROUP_DEFAULTS,
  ICON_DEFAULTS,
  THEMES,
  TONES,
  dividerShape,
  edgeShape,
  exportScene,
  fitScene,
  groupLabelRect,
  groupShape,
  groupToneStyle,
  iconRect,
  quadrantShape,
  type Theme,
  type TonePalette,
} from '../src/index';

const L = THEMES.light;
const T = L.tones;

/** 取 group / edge descriptor 的首个 path attrs */
const firstPath = (d: ReturnType<typeof groupShape> | ReturnType<typeof edgeShape>) => {
  if (d.kind !== 'group') throw new Error('期望 group descriptor');
  const p = d.children.find((c) => c.kind === 'path');
  if (!p || p.kind !== 'path') throw new Error('第一个 child 应当是 path');
  return p.attrs ?? {};
};

const firstText = (d: ReturnType<typeof groupShape>) => {
  if (d.kind !== 'group') throw new Error('期望 group descriptor');
  const t = d.children.find((c) => c.kind === 'text');
  if (!t || t.kind !== 'text') throw new Error('没找到组框标题 text');
  return t.attrs ?? {};
};

describe('core-defaults · 组框层次与默认样式(issue 4 P0-1)', () => {
  it('无 tone 的组框读主题槽 groupStroke / groupText(不走 slate 族)', () => {
    const theme: Theme = { ...L, groupStroke: '#123456', groupText: '#654321' };
    const g = groupShape({ x: 0, y: 0, w: 200, h: 80, label: '组', theme });
    const p = firstPath(g);
    expect(p.stroke).toBe('#123456');
    expect(p.stroke).not.toBe(T.slate.border);
    expect(firstText(g).fill).toBe('#654321');
    // 缺省主题下同样走主题槽(light 的 groupStroke #cbd5e1 / groupText #475569)
    const d = groupShape({ x: 0, y: 0, w: 200, h: 80, label: '组' });
    expect(firstPath(d).stroke).toBe(L.groupStroke);
    expect(firstText(d).fill).toBe(L.groupText);
  });

  it('显式给 tone 仍走 groupToneStyle 语义(tones[tone].border / .text)', () => {
    const g = groupShape({ x: 0, y: 0, w: 200, h: 80, label: '组', tone: 'blue' });
    expect(firstPath(g).stroke).toBe(T.blue.border);
    expect(firstText(g).fill).toBe(T.blue.text);
    expect(firstPath(g).stroke).not.toBe(L.groupStroke);
    // groupToneStyle 原语义不动(缺省 slate; 其它消费方仍可照旧用)
    expect(groupToneStyle(L)).toEqual({ stroke: T.slate.border, text: T.slate.text, tint: T.slate.tint });
    expect(groupToneStyle(L, 'blue')).toEqual({ stroke: T.blue.border, text: T.blue.text, tint: T.blue.tint });
  });

  it('组框缺省 dash 2 4 / 线宽 1 / 标题 11 号 600; labelAnchor 与 groupLabelRect 同源', () => {
    expect([GROUP_DEFAULTS.dash, GROUP_DEFAULTS.strokeWidth, GROUP_DEFAULTS.fontSize, GROUP_DEFAULTS.labelWeight, GROUP_DEFAULTS.radius])
      .toEqual(['2 4', 1, 11, 600, 14]);
    const g = groupShape({ x: 0, y: 0, w: 200, h: 80, label: '组' });
    const p = firstPath(g);
    expect(p['stroke-dasharray']).toBe('2 4');
    expect(p['stroke-width']).toBe(1);
    const t = firstText(g);
    expect(t['font-size']).toBe(11);
    expect(t['font-weight']).toBe(600);
    // groupLabelRect 的盒高 = fontSize × 1.25 —— 默认字号必须与渲染同源
    const box = groupLabelRect({ x: 0, y: 0, w: 200, h: 80, label: '组' })!;
    expect(box.h).toBeCloseTo(11 * 1.25, 5);
    expect(groupLabelRect({ x: 0, y: 0, w: 200, h: 80, label: '组', fontSize: 11 })).toEqual(box);
  });
});

describe('core-defaults · tone 线专用槽 edge(issue 4 P1-4)', () => {
  it('edgeShape 取色序: 显式 color > tones[tone].edge > theme.edge', () => {
    const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    const toned = firstPath(edgeShape({ points: pts, tone: 'violet' }));
    expect(toned.stroke).toBe(T.violet.edge!);
    expect(toned.stroke).not.toBe(T.violet.border);
    const neutral = firstPath(edgeShape({ points: pts }));
    expect(neutral.stroke).toBe(L.edge);
    const forced = firstPath(edgeShape({ points: pts, tone: 'violet', color: '#dc2626' }));
    expect(forced.stroke).toBe('#dc2626');
  });

  it('旧 theme 对象缺 edge 时回退 border(向后兼容)', () => {
    const { edge: _drop, ...violetNoEdge } = T.violet;
    const oldTheme: Theme = {
      ...L,
      tones: { ...L.tones, violet: violetNoEdge as TonePalette },
    };
    const p = firstPath(edgeShape({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], tone: 'violet', theme: oldTheme }));
    expect(p.stroke).toBe(T.violet.border);
  });

  it('分隔线 / 分区线同走线专用槽(缺 edge 同样回退 border)', () => {
    const div = dividerShape({ x: 0, y: 0, w: 100, tone: 'rose' });
    const divPath = div.children.find((c) => c.kind === 'path');
    expect(divPath && divPath.kind === 'path' ? divPath.attrs?.stroke : undefined).toBe(T.rose.edge);
    const quad = quadrantShape({ rect: { x: 0, y: 0, w: 200, h: 200 }, cols: 2, rows: 2, rules: { tone: 'blue' } });
    const qPath = quad.children.find((c) => c.kind === 'path');
    expect(qPath && qPath.kind === 'path' ? qPath.attrs?.stroke : undefined).toBe(T.blue.edge);
  });

  it('light border 提到 400 档(7 色逐值); 三主题 edge 槽配齐', () => {
    expect(TONES.map((tone) => T[tone].border)).toEqual([
      '#94a3b8', '#60a5fa', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#2dd4bf',
    ]);
    for (const mode of ['light', 'dark', 'paper'] as const) {
      for (const tone of TONES) {
        expect(THEMES[mode].tones[tone].edge, `${mode}.${tone}.edge 缺失`).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });
});

describe('core-defaults · dark 卡片体 / fit 留白 / 图标尺寸(issue 4 P1-5 / P2-6 / P2-7)', () => {
  it('dark node surface = #162032(七族一致), 其它暗色槽不动', () => {
    for (const tone of TONES) expect(THEMES.dark.tones[tone].surface).toBe('#162032');
    expect(THEMES.dark.canvas).toBe('#0b1120');
    expect(THEMES.dark.edge).toBe('#64748b');
  });

  it('fit: true 缺省 padding 24(与显式 padding 24 同字节, 与 16 不同)', () => {
    const sc = { width: 100, height: 60, nodes: [{ id: 'a', rect: { x: 0, y: 0, w: 100, h: 60 } }], edges: [] };
    expect(fitScene(sc)).toEqual(fitScene(sc, { padding: 24 }));
    expect(fitScene(sc)).not.toEqual(fitScene(sc, { padding: 16 }));
    // 内容 0,0,100,60 + bleed 1 → 盒 102×62; 加 2×24 = 150×110; 节点右移到 24 + 1 = 25
    const f = fitScene(sc);
    expect({ w: f.width, h: f.height }).toEqual({ w: 150, h: 110 });
    expect(f.nodes[0].rect.x).toBe(25);
    const out = exportScene(sc, { fit: true, skipAudit: true });
    expect(out.svg).toContain('width="150.00" height="110.00"');
    const out16 = exportScene(sc, { fit: { padding: 16 }, skipAudit: true });
    expect(out16.svg).toContain('width="134.00" height="94.00"');
  });

  it('ICON_DEFAULTS.size = 32(iconRect 缺省吃它)', () => {
    expect(ICON_DEFAULTS).toEqual({ size: 32, gap: 12 });
    expect(iconRect({ x: 0, y: 100, w: 10, h: 10 })).toEqual({ x: -11, y: 56, w: 32, h: 32 });
    expect(iconRect({ x: 0, y: 100, w: 100, h: 10 }, { size: 32, gap: 12 })).toEqual(iconRect({ x: 0, y: 100, w: 100, h: 10 }));
  });
});
