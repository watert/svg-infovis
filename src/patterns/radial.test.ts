// =====================================================================
// patterns/radial · annulusPath / arcSegmentPath + buildConcentricScene + buildFlywheelScene 判据
// 单 describe: ① 纯几何原语 ② 同心圆 3/4/6 环与几何锚点/引线谓词 ③ 飞轮 orbit 3/4/5/6/8/10 段周圈方位/引线谓词
// ④ 主题取色 / callouts 合并 ⑤ 异常守卫 / maxWidth 预算 ⑥ 确定性(逐字节相等) ⑦ columns 旧档兼容
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { ShapeInputError } from '../guard.js';
import { exportScene } from '../export.js';
import { audit } from '../knives/audit.js';
import {
  rectsOverlap, segmentIntersectsRect, segmentRectIntersectionLength, segmentsIntersect,
} from '../geometry/predicates.js';
import { THEMES, toneStyle } from '../theme.js';
import type { Pt, Rect } from '../geometry/vec.js';
import {
  FLYWHEEL_DEFAULTS, annulusPath, arcSegmentPath, buildConcentricScene, buildFlywheelScene, polarPoint,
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

/** 从 origin 沿 angleDeg 的射线是否与矩形相交(含边界) */
const rayHitsRect = (origin: Pt, angleDeg: number, r: Rect): boolean => {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  let t0 = -Infinity;
  let t1 = Infinity;
  const slabs: readonly (readonly [number, number, number, number])[] = [
    [origin.x, dx, r.x, r.x + r.w],
    [origin.y, dy, r.y, r.y + r.h],
  ];
  for (const [o, d, lo, hi] of slabs) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return false;
      continue;
    }
    const a = (lo - o) / d;
    const b = (hi - o) / d;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t1 >= Math.max(t0, 0) && t1 > 0;
};

const distPointToRect = (p: Pt, r: Rect): number => {
  const nx = Math.max(r.x, Math.min(p.x, r.x + r.w));
  const ny = Math.max(r.y, Math.min(p.y, r.y + r.h));
  return Math.hypot(nx - p.x, ny - p.y);
};

/** orbit 专属几何判据: 方位中角射线穿盒 / 盒不交不压轮 / 引线两两不交不穿任何文字盒 / 外径锚点在本段本体上 */
const expectOrbitGeometry = (built: ReturnType<typeof buildFlywheelScene>, headAngleDeg = FLYWHEEL_DEFAULTS.headAngleDeg): void => {
  const { center: c, steps } = built.plan;
  const { outerRadius } = built.plan;
  for (let i = 0; i < steps.length; i++) {
    for (let j = i + 1; j < steps.length; j++) {
      expect(rectsOverlap(steps[i].calloutRect, steps[j].calloutRect)).toBe(false);
      for (let s = 0; s < steps[i].points.length - 1; s++) {
        for (let t = 0; t < steps[j].points.length - 1; t++) {
          const a0 = steps[i].points[s], a1 = steps[i].points[s + 1];
          const b0 = steps[j].points[t], b1 = steps[j].points[t + 1];
          expect(segmentsIntersect(a0, a1, b0, b1)).toBe(false);
        }
      }
    }
  }

  const midR = (built.plan.innerRadius + outerRadius) / 2;
  for (const sp of steps) {
    expect(sp.points).toHaveLength(2);
    expect(sp.points[0]).toEqual(sp.anchor);
    expect(sp.labelAlign).toBeDefined();
    expect(distPointToRect(c, sp.calloutRect)).toBeGreaterThan(outerRadius + FLYWHEEL_DEFAULTS.headFlare);
    expect(rayHitsRect(c, sp.midAngleDeg, sp.calloutRect)).toBe(true);

    const rad = (sp.midAngleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const r = sp.calloutRect;
    if (cos >= FLYWHEEL_DEFAULTS.orbitAlignCos) {
      expect(sp.labelAlign).toBe('start');
      expect(sp.side).toBe('right');
      expect(r.x).toBeGreaterThan(c.x);
    } else if (cos <= -FLYWHEEL_DEFAULTS.orbitAlignCos) {
      expect(sp.labelAlign).toBe('end');
      expect(sp.side).toBe('left');
      expect(r.x + r.w).toBeLessThan(c.x);
    } else {
      expect(sp.labelAlign).toBe('middle');
      if (sin < -0.5) expect(r.y + r.h).toBeLessThan(c.y);
      if (sin > 0.5) expect(r.y).toBeGreaterThan(c.y);
    }

    const stepNotes = built.scene.texts!.filter((t) => sp.textIds.includes(t.id));
    expect(stepNotes.length).toBe(sp.textIds.length);
    for (const n of stepNotes) {
      expect(n.rect.x).toBeGreaterThanOrEqual(r.x - 0.05);
      expect(n.rect.y).toBeGreaterThanOrEqual(r.y - 0.05);
      expect(n.rect.x + n.rect.w).toBeLessThanOrEqual(r.x + r.w + 0.05);
      expect(n.rect.y + n.rect.h).toBeLessThanOrEqual(r.y + r.h + 0.05);
    }

    // 外径锚点: 距离 ≈ outerRadius, 角度落在本段本体弧 [startA, endA-headAngle] 内
    const d = Math.hypot(sp.anchor.x - c.x, sp.anchor.y - c.y);
    expect(Math.abs(d - outerRadius)).toBeLessThan(0.2);
    const bodySpan = sp.endAngleDeg - sp.startAngleDeg - headAngleDeg;
    const ang = (Math.atan2(sp.anchor.y - c.y, sp.anchor.x - c.x) * 180) / Math.PI;
    const rel = (((ang - sp.startAngleDeg) % 360) + 360) % 360;
    expect(rel).toBeGreaterThan(0.2);
    expect(rel).toBeLessThan(bodySpan - 0.2);
    expect(d).toBeGreaterThan(midR);

    // 引线每段与任何文字盒(含自己的盒)零相交、零接触, 采样点不收回外径圆内(故不穿其它弧段/hub)
    const end = sp.points[sp.points.length - 1];
    for (const target of steps) {
      expect(segmentIntersectsRect(sp.points[0], end, target.calloutRect)).toBe(false);
      expect(segmentRectIntersectionLength(sp.points[0], end, target.calloutRect)).toBe(0);
    }
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const px = sp.points[0].x + (end.x - sp.points[0].x) * t;
      const py = sp.points[0].y + (end.y - sp.points[0].y) * t;
      expect(Math.hypot(px - c.x, py - c.y)).toBeGreaterThanOrEqual(outerRadius - 0.3);
    }
  }

  if (built.plan.hubRadius !== null && built.plan.hubTextBox !== null) {
    const hb = built.plan.hubTextBox;
    for (const [px, py] of [[hb.x, hb.y], [hb.x + hb.w, hb.y], [hb.x, hb.y + hb.h], [hb.x + hb.w, hb.y + hb.h]]) {
      expect(Math.hypot(px - c.x, py - c.y)).toBeLessThan(built.plan.hubRadius);
    }
  } else {
    expect(built.plan.hubRadius).toBeNull();
    expect(built.plan.hubTextBox).toBeNull();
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

  it('③ 飞轮缺省 orbit 3/4/5/6/8/10 段: showcase 全绿, 中角周圈方位 / 盒不交 / 引线不交不穿字 / 外径锚点', () => {
    expect(FLYWHEEL_DEFAULTS.labelLayout).toBe('orbit');
    for (const n of [3, 4, 5, 6, 8, 10]) {
      const spec = flySpec(n, {
        center: '飞轮\n核心', title: `${n} 步飞轮`, footer: '周圈 orbit 标注',
        steps: Array.from({ length: n }, (_, i) => ({
          id: `step-${i}`, label: `第${i + 1}步口碑环节`, sub: `环节 ${i} 的说明文案`,
        })),
      });
      const built = buildFlywheelScene(spec);
      expect(built.options.level).toBe(LEVEL);
      expect(built.plan.steps).toHaveLength(n);
      expect(built.plan.hubRadius).not.toBeNull();
      expect(built.plan.width).toBeLessThanOrEqual(900);
      expectShowcaseClean(built.scene, built.options);
      expectOrbitGeometry(built);

      // 显式 'orbit' 与缺省逐字节一致, 同输入两次导出逐字节一致
      const explicit = buildFlywheelScene({ ...spec, labelLayout: 'orbit' });
      const again = buildFlywheelScene(spec);
      expect(exportScene(explicit.scene, explicit.options).svg).toBe(exportScene(built.scene, built.options).svg);
      expect(JSON.stringify(again.plan)).toBe(JSON.stringify(built.plan));
      expect(exportScene(again.scene, again.options).svg).toBe(exportScene(built.scene, built.options).svg);

      const markup = built.scene.embeds![0].asset.markup;
      for (let i = 0; i < n; i++) expect(markup).toContain(`data-step-index="${i}"`);
    }
  });

  it('③b 飞轮 orbit 顶底 middle 死区(自定义起始角) / 无 hub / 宽文案折行仍绕圈中角', () => {
    const topBottom = buildFlywheelScene(flySpec(6, {
      startAngleDeg: -120, center: '核心',
      steps: makeSteps(6).map((s, i) => ({ ...s, label: `环节 ${i} 的较长名称` })),
    }));
    expect(topBottom.plan.steps[0].labelAlign).toBe('middle');
    expect(topBottom.plan.steps[3].labelAlign).toBe('middle');
    expect(topBottom.plan.steps[0].calloutRect.y + topBottom.plan.steps[0].calloutRect.h).toBeLessThan(topBottom.plan.center.y);
    expect(topBottom.plan.steps[3].calloutRect.y).toBeGreaterThan(topBottom.plan.center.y);
    expectShowcaseClean(topBottom.scene, topBottom.options);
    expectOrbitGeometry(topBottom);

    const noHub = buildFlywheelScene(flySpec(5, {
      calloutWidth: 120, startAngleDeg: -62,
      steps: Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, label: `第 ${i} 段需要折行的长步骤名称说明` })),
    }));
    expectShowcaseClean(noHub.scene, noHub.options);
    expectOrbitGeometry(noHub);
  });

  it('⑦ 飞轮 labelLayout: columns 旧档可显式选用, showcase 全绿且确定, 锚点中径 + 左右走廊语义保留', () => {
    for (const n of [3, 4, 6]) {
      const spec = flySpec(n, { labelLayout: 'columns', center: '飞轮\n核心', title: `${n} 步旧档飞轮` });
      const built = buildFlywheelScene(spec);
      expectShowcaseClean(built.scene, built.options);
      expectLeadersDisjoint(built.plan.steps.map((s) => s.points));
      const c = built.plan.center;
      const rMid = (built.plan.innerRadius + built.plan.outerRadius) / 2;
      for (const sp of built.plan.steps) {
        expect(sp.points).toHaveLength(3);
        expect(sp.labelAlign).toBe(sp.side === 'left' ? 'end' : 'start');
        const d = Math.hypot(sp.anchor.x - c.x, sp.anchor.y - c.y);
        expect(Math.abs(d - rMid)).toBeLessThan(0.2);
        const ang = (Math.atan2(sp.anchor.y - c.y, sp.anchor.x - c.x) * 180) / Math.PI;
        expect(Math.abs((((ang - sp.midAngleDeg) % 360) + 540) % 360 - 180)).toBeLessThan(0.3);
      }
      const again = buildFlywheelScene(spec);
      expect(JSON.stringify(again.plan)).toBe(JSON.stringify(built.plan));
      expect(exportScene(again.scene, again.options).svg).toBe(exportScene(built.scene, built.options).svg);
    }
    const orbit = buildFlywheelScene(flySpec(4));
    const cols = buildFlywheelScene(flySpec(4, { labelLayout: 'columns' }));
    expect(exportScene(orbit.scene, orbit.options).svg).not.toBe(exportScene(cols.scene, cols.options).svg);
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
      { labelLayout: 'spiral' as never }, { labelLayout: '' as never },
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

    for (const labelLayout of ['orbit', 'columns'] as const) {
      const fs: FlywheelSceneSpec = flySpec(7, { labelLayout, center: '核心', title: '飞轮确定性' });
      const f1 = buildFlywheelScene(fs);
      const f2 = buildFlywheelScene(fs);
      expect(JSON.stringify(f1.plan)).toBe(JSON.stringify(f2.plan));
      expect(exportScene(f1.scene, f1.options).svg).toBe(exportScene(f2.scene, f2.options).svg);
      expectShowcaseClean(f1.scene, f1.options);
    }
  });
});
