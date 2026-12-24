// =====================================================================
// patterns/trapezoid · buildTrapezoidScene + trapezoidPoints 单测(单 describe)
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { ShapeInputError, audit, exportScene } from '../../src/index.js';
import { THEMES } from '../../src/theme.js';
import {
  TRAPEZOID_DEFAULTS,
  buildTrapezoidScene,
  trapezoidPoints,
  type TrapezoidLayerSpec,
  type TrapezoidSceneSpec,
} from './trapezoid.js';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

const LAYERS: readonly TrapezoidLayerSpec[] = [
  { id: 'top', label: '方向共识', sub: '目标与边界', tone: 'violet' },
  { id: 'mid', label: '系统设计', sub: '契约先行', tone: 'blue' },
  { id: 'exec', label: '工程执行', sub: '小步交付', tone: 'teal' },
  { id: 'base', label: '质量地基', sub: '测试与评审', tone: 'amber' },
];

const specOf = (extra: Partial<TrapezoidSceneSpec> = {}): TrapezoidSceneSpec => ({
  layers: LAYERS,
  ...extra,
});

/** 等腰梯形在任意 y 处的左右斜边 x 坐标(用于核对文字槽在内接区内) */
const chordAt = (points: readonly { x: number; y: number }[], y: number): [number, number] => {
  const t = (y - points[0].y) / (points[3].y - points[0].y);
  return [
    points[0].x + (points[3].x - points[0].x) * t,
    points[1].x + (points[2].x - points[1].x) * t,
  ];
};

const expectLayerTextInside = (built: ReturnType<typeof buildTrapezoidScene>): void => {
  for (const layer of built.plan.layers) {
    const [lTop, rTop] = chordAt(layer.points, layer.labelRect.y);
    const [lBot, rBot] = chordAt(layer.points, layer.labelRect.y + layer.labelRect.h);
    expect(layer.labelRect.x - lTop).toBeGreaterThan(6);
    expect(rTop - (layer.labelRect.x + layer.labelRect.w)).toBeGreaterThan(6);
    expect(layer.labelRect.x - lBot).toBeGreaterThan(6);
    expect(rBot - (layer.labelRect.x + layer.labelRect.w)).toBeGreaterThan(6);
  }
};

const expectShowcaseClean = (built: ReturnType<typeof buildTrapezoidScene>): void => {
  const pre = audit(built.scene, { level: 'showcase' });
  expect(pre.pass).toBe(true);
  expect(pre.metrics.errors).toBe(0);
  expect(pre.metrics.warnings).toBe(0);
  const out = exportScene(built.scene, built.options);
  expect(out.draft).toBe(false);
  expect(out.report.pass).toBe(true);
  expect(out.report.metrics.errors).toBe(0);
  expect(out.report.metrics.warnings).toBe(0);
  expect(out.svg).not.toContain('NaN');
};

describe('patterns/trapezoid · M2 梯形叠层(金字塔 / 逻辑漏斗)', () => {
  it('trapezoidPoints: 四点顺时针对称落位、round1 精度与坏尺寸抛错', () => {
    const pts = trapezoidPoints(100, 20, 40, 80, 30);
    expect(pts).toEqual([
      { x: 80, y: 20 }, { x: 120, y: 20 }, { x: 140, y: 50 }, { x: 60, y: 50 },
    ]);
    const half = trapezoidPoints(10.25, 0.13, 33.3, 51.7, 21.2);
    expect(half[0].x).toBeCloseTo(-6.4, 5);
    for (const bad of [
      () => trapezoidPoints(0, 0, 0, 50, 20),
      () => trapezoidPoints(0, 0, 50, -1, 20),
      () => trapezoidPoints(0, 0, 50, 50, 0),
      () => trapezoidPoints(Number.NaN, 0, 50, 50, 20),
    ]) expect(bad).toThrow(ShapeInputError);
  });

  it('pyramid 与 funnel 宽度序列反向单调; 层数 1 / 3 / 5; 文字槽始终在斜边内接区', () => {
    for (const count of [1, 3, 5]) {
      const layers = LAYERS.concat([
        { id: 'l5', label: '第五层' }, { id: 'l6', label: '第六层' },
      ]).slice(0, count);
      const pyr = buildTrapezoidScene(specOf({ layers, mode: 'pyramid' }));
      const fun = buildTrapezoidScene(specOf({ layers, mode: 'funnel' }));
      expect(pyr.plan.mode).toBe('pyramid');
      expect(pyr.options.level).toBe('showcase');
      expect(pyr.plan.layers).toHaveLength(count);
      expect(pyr.scene.embeds).toHaveLength(count);
      expect(pyr.scene.nodes).toEqual([]);
      expect(pyr.scene.edges).toEqual([]);
      expectLayerTextInside(pyr);
      expectLayerTextInside(fun);
      for (let i = 1; i < count; i++) {
        expect(pyr.plan.layers[i].rect.w).toBeGreaterThan(pyr.plan.layers[i - 1].rect.w);
        expect(fun.plan.layers[i].rect.w).toBeLessThan(fun.plan.layers[i - 1].rect.w);
        // 竖向留缝 layerGap, 相邻层文字块不重叠
        const prev = pyr.plan.layers[i - 1].rect;
        const cur = pyr.plan.layers[i].rect;
        expect(cur.y - (prev.y + prev.h)).toBeCloseTo(TRAPEZOID_DEFAULTS.layerGap, 5);
      }
      expectLayerTextInside(fun);
      expectShowcaseClean(pyr);
      expectShowcaseClean(fun);
    }
  });

  it('窄端文字反算顶宽: minTopWidth 故意给窄也不画放不下字的尖顶梯形', () => {
    const built = buildTrapezoidScene(specOf({
      minTopWidth: 80,
      layers: [
        { id: 'a', label: '这是一条刻意写得很长的顶层标签用来顶开窄端' },
        { id: 'b', label: '中层' },
        { id: 'c', label: '底层' },
      ],
    }));
    expect(built.plan.layers[0].minCrossW).toBeGreaterThan(180);
    expectLayerTextInside(built);
    expectShowcaseClean(built);
  });

  it('部分层声明 callouts: 折行、右列对齐、正交引线与 owner 归属、showcase 0 error / 0 warning', () => {
    const built = buildTrapezoidScene(specOf({
      title: '内容选题筛选漏斗',
      sub: '无比例尺逻辑筛选, 层宽不代表转化率',
      footer: '纯几何梯形叠层 · 右侧标注栈',
      mode: 'funnel',
      callouts: {
        top: '先广撒网收集社区里反复出现的真实问题与一线反馈, 不急着立项',
        exec: '没有一手材料与可信出处的选题降级为备选, 不硬凑篇幅',
      },
    }));
    expect(built.plan.chrome).toBeDefined();
    expect(built.scene.edges).toHaveLength(2);
    const withCallouts = built.plan.layers.filter((l) => l.callout !== undefined);
    expect(withCallouts.map((l) => l.id)).toEqual(['top', 'exec']);
    const lefts = new Set(withCallouts.map((l) => l.callout!.rect.x));
    expect(lefts.size).toBe(1);
    for (const l of withCallouts) {
      const c = l.callout!;
      expect(c.text).toContain('\n');
      expect(c.edgePoints).toHaveLength(2);
      expect(c.edgePoints[0].y).toBe(c.edgePoints[1].y);
      const edge = built.scene.edges.find((e) => e.id === c.edgeId)!;
      expect(edge.free).toBe('both');
      expect(built.options.edgeStyles?.[c.edgeId]?.end).toBe('none');
      const text = built.scene.texts!.find((t) => t.id === c.textId)!;
      expect(text.owner).toEqual({ kind: 'edge', id: c.edgeId });
    }
    expect(built.scene.width).toBeLessThanOrEqual(900);
    expectShowcaseClean(built);

    const dark = buildTrapezoidScene(specOf({ theme: THEMES.dark, mode: 'funnel', callouts: { mid: '深色主题下引线与文字同样过门禁' } }));
    expectShowcaseClean(dark);
  });

  it('确定性(两次逐字节相同)与 chrome 缺省行为', () => {
    const spec = specOf({ callouts: { top: '顶层标注' } });
    const a = buildTrapezoidScene(spec);
    const b = buildTrapezoidScene(spec);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(sha256(exportScene(a.scene, a.options).svg)).toBe(sha256(exportScene(b.scene, b.options).svg));
    expect(a.plan.chrome).toBeUndefined();
    expect(a.options.title).toBeUndefined();
  });

  it('坏输入当场抛 ShapeInputError; 超 maxWidth 点名预算', () => {
    expect(() => buildTrapezoidScene(null as unknown as TrapezoidSceneSpec)).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ layers: [] }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ layers: [{ id: 'a', label: 'x' }, { id: 'a', label: 'y' }] }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ layers: [{ id: 'a', label: '' }] }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ layers: [{ id: 'a', label: 'x', sub: '' }] }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ callouts: { nope: '未知层' } }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ callouts: { top: '' } }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ callouts: [] as never }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ mode: 'cone' as never }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ layerH: 0 }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ minTopWidth: -5 }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ minTopWidth: 300, maxBottomWidth: 200 }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ calloutWidth: 0 }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ calloutGap: 10 }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ layerGap: -1 }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ layers: [{ id: 'a', label: 'x', tone: 'nope' as never }] }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ layers: [{ id: 'a', label: 'x', variant: 'glow' as never }] }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ sub: '没有 title 的 sub' }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ title: '标题', footer: [] }))).toThrow(ShapeInputError);
    expect(() => buildTrapezoidScene(specOf({ maxWidth: 200, callouts: { top: '右侧标注文字' } }))).toThrow(/maxWidth/);
    expect(() => buildTrapezoidScene(specOf({ maxWidth: 200 }))).toThrow(/maxWidth/);
  });
});
