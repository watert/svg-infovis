// =====================================================================
// patterns/radial · annulusPath / arcSegmentPath + buildConcentricScene + buildFlywheelScene 判据
// 单 describe: ① 纯几何原语 ② 同心圆 3/4/6 环与几何锚点/引线谓词 ③ 飞轮 3/4/6 段与弧内锚点谓词
// ④ 主题取色 / callouts 合并 ⑤ 异常守卫 / maxWidth 预算 ⑥ 确定性(逐字节相等) + showcase 门禁全绿
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { ShapeInputError } from '../guard.js';
import { exportScene } from '../export.js';
import { audit } from '../knives/audit.js';
import { THEMES, toneStyle } from '../theme.js';
import type { Pt } from '../geometry/vec.js';
import {
  annulusPath, arcSegmentPath, buildConcentricScene, buildFlywheelScene, polarPoint,
  type ConcentricRingSpec, type ConcentricSceneSpec, type FlywheelSceneSpec, type FlywheelStepSpec,
} from './radial.js';

const LEVEL = 'showcase' as const;

const makeRings = (n: number): ConcentricRingSpec[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `ring-${i}`, label: `第 ${i} 层`, ...(i === 0 ? { sub: '核心' } : {}),
  }));

const conSpec = (n: number, extra: Partial<ConcentricSceneSpec> = {}): ConcentricSceneSpec => ({
  rings: makeRings(n),
  ...extra,
});

const makeSteps = (n: number): FlywheelStepSpec[] =>
  Array.from({ length: n }, (_, i) => ({ id: `step-${i}`, label: `环节 ${i}`, sub: `说明 ${i}` }));

const flySpec = (n: number, extra: Partial<FlywheelSceneSpec> = {}): FlywheelSceneSpec => ({
  steps: makeSteps(n),
  ...extra,
});

const expectShowcaseClean = (scene: Parameters<typeof exportScene>[0], options: Parameters<typeof exportScene>[1]) => {
  const res = exportScene(scene, options);
  expect(res.report.pass).toBe(true);
  expect(res.draft).toBe(false);
  expect(res.report.metrics.errors).toBe(0);
  expect(res.report.metrics.warnings).toBe(0);
  expect(res.svg).not.toContain('NaN');
  return res;
};

/** 线段严格相交判据(不含共享端点; 用于引线两两不交叉断言) */
const cross = (o: Pt, a: Pt, b: Pt): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const segsCross = (p1: Pt, p2: Pt, q1: Pt, q2: Pt): boolean =>
  cross(p1, p2, q1) * cross(p1, p2, q2) < -1e-6 && cross(q1, q2, p1) * cross(q1, q2, p2) < -1e-6;

const expectLeadersDisjoint = (polylines: Pt[][]): void => {
  for (let i = 0; i < polylines.length; i++) {
    for (let j = i + 1; j < polylines.length; j++) {
      const a = polylines[i];
      const b = polylines[j];
      for (let s = 0; s < a.length - 1; s++) {
        for (let t = 0; t < b.length - 1; t++) {
          expect(segsCross(a[s], a[s + 1], b[t], b[t + 1])).toBe(false);
        }
      }
    }
  }
};

describe('patterns/radial · 极坐标纯几何 + buildConcentricScene + buildFlywheelScene', () => {
  it('① 纯几何原语: polarPoint / annulusPath / arcSegmentPath 数值与守卫, 同输入同字节', () => {
    expect(polarPoint(100, 100, 50, 0)).toEqual({ x: 150, y: 100 });
    expect(polarPoint(100, 100, 50, 90)).toEqual({ x: 100, y: 150 });
    const ann = annulusPath(0, 0, 40, 60);
    expect(ann).toContain('A 60.00 60.00');
    expect(ann).toContain('A 40.00 40.00');
    expect(ann.endsWith('Z')).toBe(true);
    const sec = arcSegmentPath(0, 0, 50, 100, -90, -10, 12, 6);
    expect(sec).toContain('A 100.00 100.00');
    expect(sec).toContain('A 50.00 50.00');
    expect(sec.startsWith('M')).toBe(true);
    expect(sec.endsWith('Z')).toBe(true);
    expect(arcSegmentPath(0, 0, 50, 100, -90, -10, 12, 6)).toBe(sec);
    expect(() => annulusPath(0, 0, 60, 50)).toThrow(ShapeInputError);
    expect(() => arcSegmentPath(0, 0, 0, 50, 0, 90)).toThrow(ShapeInputError);
    expect(() => arcSegmentPath(0, 0, 50, 100, 0, 10, 12)).toThrow(ShapeInputError);
  });

  it('② 同心圆 3/4/6 环: showcase 0 error / 0 warning / draft=false, 中径锚点与无交叉不穿字谓词', () => {
    for (const n of [3, 4, 6]) {
      const built = buildConcentricScene(conSpec(n, {
        title: `第 ${n} 层同心测试`, footer: '注记', maxWidth: 960,
        callouts: Object.fromEntries(makeRings(n).slice(1).map((r) => [r.id, `补充 ${r.label}`])),
      }));
      expect(built.options.level).toBe(LEVEL);
      expect(built.plan.rings).toHaveLength(n);
      expect(built.plan.callouts).toHaveLength(n - 1);
      expectShowcaseClean(built.scene, built.options);
      expect(audit(built.scene, { level: LEVEL }).pass).toBe(true);

      const c = built.plan.center;
      built.plan.rings.forEach((rp, i) => {
        expect(rp.index).toBe(i);
        expect(rp.id).toBe(`ring-${i}`);
        if (i === 0) {
          expect(rp.rIn).toBe(0);
          expect(rp.anchor).toBeNull();
          expect(rp.side).toBeNull();
        } else {
          expect(rp.rIn).toBeGreaterThan(built.plan.rings[i - 1].rOut);
          expect(rp.anchor).not.toBeNull();
        }
      });
      built.plan.callouts.forEach((co) => {
        const rp = built.plan.rings[co.index];
        expect(rp.id).toBe(co.ringId);
        const d = Math.hypot(co.anchor.x - c.x, co.anchor.y - c.y);
        expect(Math.abs(d - rp.midRadius)).toBeLessThan(0.2);
        expect(d).toBeGreaterThanOrEqual(rp.rIn - 0.05);
        expect(d).toBeLessThanOrEqual(rp.rOut + 0.05);
        // 引线全部落在同侧文字走廊里: 同侧任一标注文字块右缘(左列)都不越过该侧引线最小 x
        const sideTextIds = new Set(
          built.plan.callouts.filter((x) => x.side === co.side).flatMap((x) => x.textIds),
        );
        const xs = co.points.map((p) => p.x);
        for (const t of built.scene.texts!) {
          if (!sideTextIds.has(t.id)) continue;
          if (co.side === 'left') expect(t.rect.x + t.rect.w).toBeLessThan(Math.min(...xs));
          else expect(t.rect.x).toBeGreaterThan(Math.max(...xs));
        }
      });
      expectLeadersDisjoint(built.plan.callouts.map((co) => co.points));
    }
  });

  it('③ 飞轮 3/4/6 段: showcase 门禁全绿, 锚点距离=中径且角度落在该段弧角区间内', () => {
    for (const n of [3, 4, 6]) {
      const built = buildFlywheelScene(flySpec(n, { center: '飞轮\n核心', title: `${n} 步飞轮` }));
      expect(built.options.level).toBe(LEVEL);
      expect(built.plan.steps).toHaveLength(n);
      expect(built.plan.hubRadius).not.toBeNull();
      expectShowcaseClean(built.scene, built.options);
      expectLeadersDisjoint(built.plan.steps.map((s) => s.points));
      for (const sp of built.plan.steps) {
        const sideTextIds = new Set(
          built.plan.steps.filter((x) => x.side === sp.side).flatMap((x) => x.textIds),
        );
        const xs = sp.points.map((p) => p.x);
        for (const t of built.scene.texts!) {
          if (!sideTextIds.has(t.id)) continue;
          if (sp.side === 'left') expect(t.rect.x + t.rect.w).toBeLessThan(Math.min(...xs));
          else expect(t.rect.x).toBeGreaterThan(Math.max(...xs));
        }
      }
      const c = built.plan.center;
      for (const sp of built.plan.steps) {
        const d = Math.hypot(sp.anchor.x - c.x, sp.anchor.y - c.y);
        const rMid = (built.plan.innerRadius + built.plan.outerRadius) / 2;
        expect(Math.abs(d - rMid)).toBeLessThan(0.2);
        expect(d).toBeGreaterThan(built.plan.innerRadius);
        expect(d).toBeLessThan(built.plan.outerRadius);
        const ang = (Math.atan2(sp.anchor.y - c.y, sp.anchor.x - c.x) * 180) / Math.PI;
        const diff = Math.abs((((ang - sp.midAngleDeg) % 360) + 540) % 360 - 180);
        expect(diff).toBeLessThan(0.3);
        const rel = (((sp.midAngleDeg - sp.startAngleDeg) % 360) + 360) % 360;
        const span = (((sp.endAngleDeg - sp.startAngleDeg) % 360) + 360) % 360;
        expect(rel).toBeLessThanOrEqual(span);
        // hub 文字盒完全落在 hub 圆内
        const hb = built.plan.hubTextBox!;
        for (const [px, py] of [[hb.x, hb.y], [hb.x + hb.w, hb.y], [hb.x, hb.y + hb.h], [hb.x + hb.w, hb.y + hb.h]]) {
          expect(Math.hypot(px - c.x, py - c.y)).toBeLessThan(built.plan.hubRadius!);
        }
      }
      const markup = built.scene.embeds![0].asset.markup;
      for (let i = 0; i < n; i++) expect(markup).toContain(`data-step-index="${i}"`);
    }
  });

  it('④ 配色来自 theme / toneStyle, callouts 合并位置符合契约, 无 chrome 时无 plan.chrome', () => {
    const theme = THEMES.dark;
    const spec = conSpec(4, {
      theme,
      rings: [
        { id: 'c0', label: '核', tone: 'violet', variant: 'solid' },
        { id: 'c1', label: '甲', tone: 'emerald', variant: 'solid' },
        { id: 'c2', label: '乙', tone: 'amber', variant: 'tint' },
        { id: 'c3', label: '丙', tone: 'rose', variant: 'outline' },
      ],
      callouts: { c0: '核心补充说明', c1: '外圈补充说明' },
    });
    const built = buildConcentricScene(spec);
    const markup = built.scene.embeds![0].asset.markup;
    expect(markup).toContain(`fill="${toneStyle(theme, 'emerald', 'solid').fill}"`);
    expect(markup).toContain(`fill="${toneStyle(theme, 'amber', 'tint').fill}"`);
    expect(markup).toContain(`fill="${toneStyle(theme, 'rose', 'outline').fill}"`);
    // 核心 callouts 进圆内文字, 不生成核心侧边标注
    expect(built.plan.callouts.every((co) => co.ringId !== 'c0')).toBe(true);
    const coreNote = built.scene.texts!.find((t) => t.id === 'rc-core-l1');
    expect(coreNote?.text).toBe('核心补充说明');
    expect(built.scene.texts!.some((t) => t.text === '外圈补充说明')).toBe(true);
    expect(built.plan.chrome).toBeUndefined();
    expectShowcaseClean(built.scene, built.options);

    // 默认(不给 tone)也取自主题语义槽: 外圈 tint 的 fill 是主题 tint 色
    const defB = buildFlywheelScene(flySpec(4, { theme }));
    expect(defB.scene.embeds![0].asset.markup).toContain(`fill="${toneStyle(theme, 'emerald', 'solid').fill}"`);
    expectShowcaseClean(defB.scene, defB.options);

    // labelSide: 'right' 全部放右侧
    const rightOnly = buildConcentricScene(conSpec(5, { labelSide: 'right' }));
    expect(rightOnly.plan.callouts).toHaveLength(4);
    expect(rightOnly.plan.callouts.every((c) => c.side === 'right')).toBe(true);
    expectShowcaseClean(rightOnly.scene, rightOnly.options);
  });

  it('⑤ 坏入参守卫: 数量 / 重名 / 半径 / 词表 / callouts 键 / maxWidth / chrome 当场抛 ShapeInputError', () => {
    expect(() => buildConcentricScene(null as unknown as ConcentricSceneSpec)).toThrow(ShapeInputError);
    expect(() => buildConcentricScene(conSpec(0))).toThrow(ShapeInputError);
    expect(() => buildConcentricScene(conSpec(4, {
      rings: [{ id: 'a', label: '甲' }, { id: 'a', label: '乙' }],
    }))).toThrow(ShapeInputError);
    expect(() => buildConcentricScene(conSpec(4, {
      rings: [{ id: 'a', label: '' }, { id: 'b', label: '乙' }],
    }))).toThrow(ShapeInputError);
    const badCon: Partial<ConcentricSceneSpec>[] = [
      { innerRadius: 0 }, { ringWidth: -2 }, { ringGap: -1 }, { calloutWidth: 0 },
      { labelSide: 'top' as never }, { callouts: { nope: '未知环' } }, { callouts: { 'ring-1': '' } },
      { rings: [{ id: 'a', label: 'x', tone: 'nope' as never }, { id: 'b', label: 'y' }] },
      { maxWidth: 200 },
      { sub: '无标题的副标' },
    ];
    for (const bad of badCon) {
      expect(() => buildConcentricScene(conSpec(4, bad))).toThrow(ShapeInputError);
    }
    expect(() => buildConcentricScene(conSpec(4, { maxWidth: 200 }))).toThrow(/maxWidth/);

    // 飞轮守卫
    expect(() => buildFlywheelScene(null as unknown as FlywheelSceneSpec)).toThrow(ShapeInputError);
    expect(() => buildFlywheelScene(flySpec(2))).toThrow(ShapeInputError);
    expect(() => buildFlywheelScene(flySpec(11))).toThrow(ShapeInputError);
    expect(() => buildFlywheelScene(flySpec(4, { steps: [{ id: 'a', label: '甲' }, { id: 'a', label: '乙' }, { id: 'c', label: '丙' }] }))).toThrow(ShapeInputError);
    const badFly: Partial<FlywheelSceneSpec>[] = [
      { innerRadius: 200, outerRadius: 150 }, { innerRadius: 120, outerRadius: 120 },
      { outerRadius: -10 }, { innerRadius: 0 }, { gapAngleDeg: 150 }, { headAngleDeg: 120 },
      { center: '' }, { innerRadius: 56, center: '一段绝对不可能放进核心圆的长长说明文字' },
      { maxWidth: 240 }, { sub: '缺标题' },
      { steps: [{ id: 's1', label: 'a' }, { id: 's2', label: 'b' }, { id: 's3', label: 'c', variant: 'bad' as never }] },
    ];
    for (const bad of badFly) {
      expect(() => buildFlywheelScene(flySpec(4, bad))).toThrow(ShapeInputError);
    }
    expect(() => buildFlywheelScene(flySpec(4, { maxWidth: 240 }))).toThrow(/maxWidth/);
  });

  it('⑥ 确定性: 同输入两次 plan JSON 与 exportScene SVG 逐字节相等', () => {
    const cs: ConcentricSceneSpec = conSpec(5, { title: '确定性', rings: makeRings(5).reverse() });
    const c1 = buildConcentricScene(cs);
    const c2 = buildConcentricScene(cs);
    expect(JSON.stringify(c1.plan)).toBe(JSON.stringify(c2.plan));
    expect(exportScene(c1.scene, c1.options).svg).toBe(exportScene(c2.scene, c2.options).svg);

    const fs: FlywheelSceneSpec = flySpec(7, { center: '核心', title: '飞轮确定性' });
    const f1 = buildFlywheelScene(fs);
    const f2 = buildFlywheelScene(fs);
    expect(JSON.stringify(f1.plan)).toBe(JSON.stringify(f2.plan));
    expect(exportScene(f1.scene, f1.options).svg).toBe(exportScene(f2.scene, f2.options).svg);
    expectShowcaseClean(f1.scene, f1.options);
  });
});
