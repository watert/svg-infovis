// =====================================================================
// patterns/house · buildHouseScene 单测(单 describe)
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { ShapeInputError, audit, exportScene, nodeFit } from '../../src/index.js';
import {
  HOUSE_DEFAULTS,
  buildHouseScene,
  type HousePillarSpec,
  type HouseSceneSpec,
} from './house.js';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

const PILLARS: readonly HousePillarSpec[] = [
  { id: 'geom', label: '几何精度', sub: '一处事实', items: ['round1 取整', '公式同源', '零非数'], tone: 'blue' },
  { id: 'audit', label: '门禁审计', items: ['文字不出框', '线不穿盒', '引线有归属'], tone: 'emerald' },
  { id: 'theme', label: '语义配色', items: ['tone 色族', 'variant 三档', '明暗双底'], tone: 'violet' },
  { id: 'export', label: '字节确定', items: ['无时间源', '无随机数', '摘要可比'], tone: 'teal' },
  { id: 'contract', label: '契约稳定', items: ['类型导出', '参数守卫', '文档同源'], tone: 'amber' },
];

const specOf = (extra: Partial<HouseSceneSpec> = {}): HouseSceneSpec => ({
  roof: { label: '质量神庙屋顶', sub: '可信赖的几何内核' },
  pillars: PILLARS.slice(0, 4),
  ...extra,
});

const chordAt = (points: readonly { x: number; y: number }[], y: number): [number, number] => {
  const xs: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if ((y >= a.y && y <= b.y) || (y >= b.y && y <= a.y)) {
      if (Math.abs(b.y - a.y) > 1e-9) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
      else { xs.push(a.x, b.x); }
    }
  }
  return [Math.min(...xs), Math.max(...xs)];
};

const expectRoofLabelInside = (built: ReturnType<typeof buildHouseScene>): void => {
  const box = built.plan.roof.labelBox;
  for (const y of [box.y, box.y + box.h / 2, box.y + box.h]) {
    const [l, r] = chordAt(built.plan.roof.points, y);
    expect(l).toBeDefined();
    expect(r).toBeDefined();
    expect(box.x - l).toBeGreaterThan(6);
    expect(r - (box.x + box.w)).toBeGreaterThan(6);
  }
};

const expectShowcaseClean = (built: ReturnType<typeof buildHouseScene>): void => {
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

describe('patterns/house · M2 神庙支柱(屋顶 + 柱列 + 底座)', () => {
  it('2 / 3 / 5 柱无底座(三角屋顶): 柱等宽等高对齐、缝距一致、屋顶内接文字槽安全、showcase 全绿', () => {
    for (const count of [2, 3, 5]) {
      const pillars = PILLARS.slice(0, count);
      const built = buildHouseScene(specOf({ pillars }));
      expect(built.options.level).toBe('showcase');
      expect(built.plan.base).toBeUndefined();
      expect(built.scene.embeds).toHaveLength(1);
      expect(built.scene.nodes).toHaveLength(count);
      expect(built.scene.edges).toEqual([]);
      expect(built.plan.roof.points).toHaveLength(3);
      expect(built.plan.roof.shape).toBe('triangle');
      expect(built.plan.roof.rect.y + built.plan.roof.rect.h).toBeCloseTo(built.plan.row.y, 5);
      expectRoofLabelInside(built);

      for (let i = 0; i < count; i++) {
        const r = built.plan.pillars[i].rect;
        expect(r).toEqual(built.scene.nodes[i].rect);
        expect(r.w).toBe(built.plan.pillars[0].rect.w);
        expect(r.h).toBe(built.plan.pillars[0].rect.h);
        expect(r.y).toBe(built.plan.row.y);
        if (i > 0) {
          const prev = built.plan.pillars[i - 1].rect;
          expect(r.x - (prev.x + prev.w)).toBeCloseTo(HOUSE_DEFAULTS.pillarGap, 5);
        }
      }
      expect(built.plan.row.w).toBeCloseTo(count * built.plan.pillars[0].rect.w + (count - 1) * HOUSE_DEFAULTS.pillarGap, 5);
      expectShowcaseClean(built);
    }
  });

  it('带/不带 base 与 roofShape 两态; items + sub 合并进柱身次标签; 长底座文案顶宽柱列', () => {
    const trapezoid = buildHouseScene(specOf({
      roofShape: 'trapezoid',
      roof: { label: '屋顶梯形横梁标题', sub: '梯形顶边宽同样自动顶宽', tone: 'violet', variant: 'solid' },
      pillars: PILLARS.slice(0, 3),
      base: { label: '地基横条', sub: '贯穿柱列全宽', tone: 'slate', variant: 'solid' },
    }));
    expect(trapezoid.plan.roof.points).toHaveLength(4);
    expect(trapezoid.plan.base).toBeDefined();
    expect(trapezoid.scene.nodes).toHaveLength(4);
    const baseNode = trapezoid.scene.nodes.find((n) => n.id === trapezoid.plan.base!.id)!;
    expect(baseNode.rect).toEqual(trapezoid.plan.base!.rect);
    expect(baseNode.rect.w).toBeCloseTo(trapezoid.plan.row.w, 5);
    expect(baseNode.rect.x).toBeCloseTo(trapezoid.plan.row.x, 5);
    expect(baseNode.rect.y - (trapezoid.plan.row.y + trapezoid.plan.row.h)).toBeCloseTo(HOUSE_DEFAULTS.baseGap, 5);
    expect(baseNode.label).toBe('地基横条');
    expect(trapezoid.plan.pillars[0].nodeSub).toBe('一处事实\nround1 取整\n公式同源\n零非数');
    expect(trapezoid.scene.nodes[0].sub).toBe(trapezoid.plan.pillars[0].nodeSub);
    expectRoofLabelInside(trapezoid);
    expectShowcaseClean(trapezoid);

    const wideBaseLabel = '这是一条刻意写得很宽用来顶开柱列总宽的底座主标签文字';
    const wideBase = buildHouseScene(specOf({
      pillars: PILLARS.slice(0, 2).map((p) => ({ id: p.id, label: p.label })),
      base: { label: wideBaseLabel },
      title: '神庙测试',
      footer: ['页脚一', '页脚二'],
    }));
    const baseFit = nodeFit({ label: wideBaseLabel, level: 'showcase' });
    expect(wideBase.plan.row.w).toBeGreaterThanOrEqual(baseFit.w);
    expect(wideBase.plan.chrome).toBeDefined();
    expect(wideBase.plan.chrome!.footerRect).not.toBeNull();
    expect(wideBase.options.title).toBe('神庙测试');
    expect(wideBase.plan.chrome!.footerRect!.y).toBeGreaterThanOrEqual(wideBase.plan.base!.rect.y + wideBase.plan.base!.rect.h);
    expect(wideBase.scene.width).toBeLessThanOrEqual(900);
    expectShowcaseClean(wideBase);
  });

  it('柱身长列表行 nodeFit 顶开统一列宽与柱高', () => {
    const longItem = '一条非常非常长的柱身检查条目用来顶开整列柱宽';
    const built = buildHouseScene(specOf({
      pillars: [
        { id: 'p1', label: '柱一', items: [longItem] },
        { id: 'p2', label: '柱二' },
      ],
    }));
    expect(built.plan.pillars[0].rect.w).toBeGreaterThan(HOUSE_DEFAULTS.pillarMinW);
    expect(built.plan.pillars[1].rect.w).toBe(built.plan.pillars[0].rect.w);
    expectShowcaseClean(built);
  });

  it('确定性与 chrome 缺省 / 声明两档', () => {
    const bare = buildHouseScene(specOf());
    expect(bare.plan.chrome).toBeUndefined();
    expect(bare.options.title).toBeUndefined();
    const withChrome = specOf({ title: '神庙', sub: '副标题', footer: '注记', roofShape: 'trapezoid' });
    const a = buildHouseScene(withChrome);
    const b = buildHouseScene(withChrome);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(sha256(exportScene(a.scene, a.options).svg)).toBe(sha256(exportScene(b.scene, b.options).svg));
    expectShowcaseClean(a);
  });

  it('坏输入当场抛 ShapeInputError; 超 maxWidth 点名预算', () => {
    expect(() => buildHouseScene(null as unknown as HouseSceneSpec)).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ pillars: [] }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ pillars: [{ id: 'a', label: 'x' }, { id: 'a', label: 'y' }] }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ pillars: [{ id: 'a', label: '' }] }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ roof: { label: '' } }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ base: { label: '' } }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ pillars: [{ id: 'a', label: 'x', items: ['ok', ''] }] }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ pillars: [{ id: 'a', label: 'x', items: 'bad' as never }] }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ roofShape: 'dome' as never }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ roofH: 0 }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ pillarMinW: -1 }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ roofTopRatio: 0 }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ roofTopRatio: 1.2 }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ pillarGap: 8 }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ baseGap: 4 }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ roof: { label: 'r', tone: 'pink' as never } }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ pillars: [{ id: 'a', label: 'x', variant: 'neon' as never }] }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ sub: '缺 title' }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ title: '标题', footer: [] }))).toThrow(ShapeInputError);
    expect(() => buildHouseScene(specOf({ maxWidth: 240 }))).toThrow(/maxWidth/);
  });
});
