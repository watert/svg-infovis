// =====================================================================
// patterns/staircase · buildStaircaseScene 单测(单 describe)
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { ShapeInputError, audit, exportScene } from '../../src/index.js';
import {
  STAIRCASE_DEFAULTS,
  buildStaircaseScene,
  type StaircaseSceneSpec,
  type StaircaseStepSpec,
} from './staircase.js';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

const STEPS: readonly StaircaseStepSpec[] = [
  { id: 'l1', label: '手工拼坐标', sub: '逐框手调', badge: 'L1', card: '每个像素都手写, 改一行字就错位', tone: 'slate' },
  { id: 'l2', label: '度量反算', sub: 'nodeFit 定盒', badge: 'L2', card: '文字宽先量再摆, 标签不再溢出盒外', tone: 'blue' },
  { id: 'l3', label: '模式封装', sub: 'Builder 声明', badge: 'L3', card: '只写业务层与关系, 几何一次算清', tone: 'teal' },
  { id: 'l4', label: '门禁出厂', sub: 'showcase 零告警', badge: 'L4', card: '产物自带 plan, 每次交付都过全门禁', tone: 'emerald', variant: 'solid' },
  { id: 'l5', label: '资产复用', sub: '团队模板', badge: 'L5', card: '把成熟模式沉淀成团队共享模板', tone: 'amber' },
  { id: 'l6', label: '自动巡检', sub: '周期体检', badge: 'L6', card: '历史产物定期重跑门禁防漂移', tone: 'violet' },
];

const specOf = (extra: Partial<StaircaseSceneSpec> = {}): StaircaseSceneSpec => ({
  steps: STEPS.slice(0, 4),
  ...extra,
});

const expectShowcaseClean = (built: ReturnType<typeof buildStaircaseScene>): void => {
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

describe('patterns/staircase · M4 阶梯演进', () => {
  it('3 / 4 / 6 级: 底边共基线、顶面逐级抬升、台阶无缝相接、文字在台阶面内、showcase 0 error / 0 warning', () => {
    for (const count of [3, 4, 6]) {
      const built = buildStaircaseScene(specOf({
        steps: STEPS.slice(0, count),
        ...(count === 6 ? { maxWidth: 1400 } : {}),
      }));
      expect(built.options.level).toBe('showcase');
      expect(built.plan.direction).toBe('up-right');
      expect(built.plan.steps).toHaveLength(count);
      expect(built.plan.baseline.y).toBeGreaterThan(0);
      // 台阶身 n + 基线 1 + 箭头 1; 上方有 card 的台阶各 1 个 SceneNode
      expect(built.scene.embeds).toHaveLength(count + 2);
      expect(built.plan.arrow).toBeDefined();
      expect(built.scene.nodes).toHaveLength(count);

      for (let i = 0; i < count; i++) {
        const s = built.plan.steps[i];
        expect(s.rect.y + s.rect.h).toBeCloseTo(built.plan.baseline.y, 5);
        expect(s.topY).toBe(s.rect.y);
        expect(s.labelRect.x).toBeGreaterThanOrEqual(s.rect.x + 8);
        expect(s.labelRect.x + s.labelRect.w).toBeLessThanOrEqual(s.rect.x + s.rect.w - 8);
        expect(s.labelRect.y).toBeGreaterThan(s.rect.y);
        expect(s.labelRect.y + s.labelRect.h).toBeLessThan(built.plan.baseline.y - 8);
        if (s.badgeRect) {
          expect(s.badgeRect.y).toBeGreaterThanOrEqual(s.rect.y);
          expect(s.badgeRect.y).toBeCloseTo(s.labelRect.y, 1);
          expect(s.badgeRect.y + s.badgeRect.h).toBeLessThan(s.labelRect.y + s.labelRect.h);
        }
        if (i > 0) {
          const prev = built.plan.steps[i - 1].rect;
          expect(s.topY).toBeLessThan(built.plan.steps[i - 1].topY);
          expect(s.height).toBeGreaterThan(prev.h);
          expect(s.rect.x).toBeCloseTo(prev.x + prev.w, 5);
          // 上方卡片之间横向净距 = treadGap
          expect(s.card!.rect.x - (built.plan.steps[i - 1].card!.rect.x + built.plan.steps[i - 1].card!.rect.w))
            .toBeCloseTo(STAIRCASE_DEFAULTS.treadGap, 1);
        }
        // 说明卡底在台阶顶上方, 不压台阶面文字
        expect(s.card!.rect.y + s.card!.rect.h).toBeLessThan(s.rect.y);
      }
      expectShowcaseClean(built);
    }
  });

  it('左右两向 direction 与 showArrow 开关: up-left 物理 x 递减、箭头指向成熟方向', () => {
    const left = buildStaircaseScene(specOf({ direction: 'up-left', showArrow: true }));
    for (let i = 1; i < left.plan.steps.length; i++) {
      expect(left.plan.steps[i].rect.x).toBeLessThan(left.plan.steps[i - 1].rect.x);
      expect(left.plan.steps[i].topY).toBeLessThan(left.plan.steps[i - 1].topY);
      expect(left.plan.steps[i].rect.y + left.plan.steps[i].rect.h).toBeCloseTo(left.plan.baseline.y, 5);
    }
    expect(left.plan.arrow!.end.x).toBeLessThan(left.plan.arrow!.start.x);
    expect(left.plan.arrow!.end.y).toBeLessThan(left.plan.arrow!.start.y);
    expectShowcaseClean(left);

    const noArrow = buildStaircaseScene(specOf({ showArrow: false }));
    expect(noArrow.plan.arrow).toBeUndefined();
    expect(noArrow.scene.embeds).toHaveLength(4 + 1);
    expect((noArrow.scene.embeds ?? []).some((e) => e.id === 'st-guide-arrow')).toBe(false);
    expectShowcaseClean(noArrow);
  });

  it('长文字反算加宽: 长中文标签与超长不可断英文词说明卡都顶开 colW 且 label_fit 全绿', () => {
    const built = buildStaircaseScene(specOf({
      maxWidth: 2000,
      steps: [
        { id: 'a', label: '第一阶段带有特别长的中文阶段名称用来加宽整列', card: 'SupercalifragilisticexpialidociousPipelineArchitecture', badge: 'L1' },
        { id: 'b', label: '第二阶段', sub: '次标签同样是一段很长的副标题用来参与宽度反算' },
        { id: 'c', label: '第三阶段' },
        { id: 'd', label: '第四阶段' },
      ],
    }));
    const w = built.plan.steps[0].rect.w;
    expect(w).toBeGreaterThan(STAIRCASE_DEFAULTS.stepW);
    expect(built.plan.steps.every((s) => s.rect.w === w)).toBe(true);
    expect(built.plan.steps[1].rect.w).toBeGreaterThan(STAIRCASE_DEFAULTS.stepW);
    expectShowcaseClean(built);
  });

  it('可选字段与 chrome: 不带 card / badge 时也过门禁; 确定性与字节稳定', () => {
    const plain = buildStaircaseScene(specOf({
      steps: [
        { id: 'a', label: '起步' },
        { id: 'b', label: '进阶', sub: '有 sub 无 badge/card' },
        { id: 'c', label: '高阶' },
      ],
    }));
    expect(plain.scene.nodes).toEqual([]);
    expect(plain.scene.edges).toEqual([]);
    expect(plain.plan.steps.every((s) => s.card === undefined && s.badgeRect === undefined)).toBe(true);
    expectShowcaseClean(plain);

    const spec = specOf({ title: 'Agent 画图能力成熟度', sub: 'L1 → L4 逐级抬升', footer: ['纯几何阶梯, 无比例尺'] });
    const a = buildStaircaseScene(spec);
    const b = buildStaircaseScene(spec);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(sha256(exportScene(a.scene, a.options).svg)).toBe(sha256(exportScene(b.scene, b.options).svg));
    expect(a.plan.chrome).toBeDefined();
    expectShowcaseClean(a);
  });

  it('坏输入当场抛 ShapeInputError; 超 maxWidth 点名预算', () => {
    expect(() => buildStaircaseScene(null as unknown as StaircaseSceneSpec)).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ steps: [] }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ steps: [{ id: 'a', label: 'x' }, { id: 'a', label: 'y' }] }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ steps: [{ id: 'a', label: '' }] }))).toThrow(ShapeInputError);
    for (const key of ['sub', 'badge', 'card'] as const) {
      expect(() => buildStaircaseScene(specOf({ steps: [{ id: 'a', label: 'x', [key]: '' }] }))).toThrow(ShapeInputError);
    }
    expect(() => buildStaircaseScene(specOf({ direction: 'sideways' as never }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ stepW: 0 }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ stepH: -2 }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ riser: 0 }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ treadGap: 6 }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ cardGap: -1 }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ showArrow: 'yes' as never }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ showArrow: true, arrowSpace: 30 }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ steps: [{ id: 'a', label: 'x', tone: 'cyan' as never }] }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ steps: [{ id: 'a', label: 'x', variant: 'neon' as never }] }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ sub: '没有 title' }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ title: '标题', footer: [] }))).toThrow(ShapeInputError);
    expect(() => buildStaircaseScene(specOf({ maxWidth: 240 }))).toThrow(/maxWidth/);
  });
});
