// =====================================================================
// 脊柱几何 · 判据(分叉 / 汇合的共干走线)
//
// 钉住四件事:
//   ① 弧半径**吃满** r —— 支线首段回收 2r 的理由就在这里; 给 r 只能拿到 r/2(那正是"手抖"的来源)
//   ② 主干端点是首/末接头的**切点**, 不是回收段起点 —— 差一步就留一截天线
//   ③ 接头挤不下时**报一声**(spine_tap_tight), 不静默把弧压扁
//   ④ fan-in 是 fan-out 的镜像, `order` 指回入参下标(排序把几何序与入参序分开, 交回去才算完)
//
// 另有一条 e2e 对账: 组装成 scene 后 `audit` **只报 edge_overlap**(支线回收段搭在主干上)。
// 那条重叠是设计意图(弧的切线), 但现有豁免只认"两条边共享一个节点", 不认线接线 ——
// 断言写成"只剩这一条"而不是"零诊断", 是为了让这个**已知契约缺口**在门禁上加码时当场变红,
// 而不是被永久忘掉(补判据的路径见 ROADMAP)。
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { spineFanin, spineFanout, type SpineAnchor } from '../src/knives/spine';
import { radiusPolylinePath } from '../src/geometry/rounded-path';
import { normalizeRoutePoints } from '../src/geometry/predicates';
import { audit, type Scene } from '../src/knives/audit';
import { SPINE_CODES } from '../src/knives/codes';
import { ShapeInputError } from '../src/guard';

const SRC = { x: 60, y: 200, w: 110, h: 60 };
const OUT = { x: 720, y: 200, w: 140, h: 60 };
const MIDS = [110, 220, 330].map((y) => ({ x: 330, y, w: 130, h: 56 }));

const anchor = (rect: { x: number; y: number; w: number; h: number }, side: 'left' | 'right'): SpineAnchor =>
  ({ rect, port: { side } });

const FANOUT = spineFanout(anchor(SRC, 'right'), MIDS.map((m) => anchor(m, 'left')), { radius: 10 });
const FANIN = spineFanin(MIDS.map((m) => anchor(m, 'right')), anchor(OUT, 'left'), { radius: 10 });

const NODES: Scene['nodes'] = [
  { id: 'src', rect: SRC, label: '输入' },
  ...MIDS.map((m, i) => ({ id: `m${i}`, rect: m, label: `Label ${'ABC'[i]}` })),
  { id: 'out', rect: OUT, label: '确定' },
];

describe('脊柱几何 · 分叉 / 汇合', () => {
  it('支线是**完整折线**(源 → 主干 → 目标), 两端都落在真节点上', () => {
    expect(FANOUT.branches[0]).toEqual([{ x: 170, y: 230 }, { x: 250, y: 230 }, { x: 250, y: 138 }, { x: 330, y: 138 }]);
    expect(FANOUT.branches[1]).toEqual([{ x: 170, y: 230 }, { x: 250, y: 230 }, { x: 250, y: 248 }, { x: 330, y: 248 }]);
    expect(FANOUT.branches[2][3]).toEqual({ x: 330, y: 358 });   // mid2.left 面中点
  });

  it('主干中心线 = 各支线竖直段的并集, 两端落在最外侧那两条的**弧切点**(不留天线)', () => {
    expect(FANOUT.trunk).toEqual([{ x: 250, y: 147 }, { x: 250, y: 349 }]);
    expect(FANOUT.trunk[0].y).toBe(138 + FANOUT.radius);
    expect(FANOUT.trunk[1].y).toBe(358 - FANOUT.radius);
    expect(FANOUT.neck).toEqual([{ x: 170, y: 230 }, { x: 250, y: 230 }]);   // 可选结构线
  });

  it('① 半径全局取最小可行值: 18px 那条把全线拖到 9, 三条支线的**每一个**弧都等于 9', () => {
    expect(FANOUT.radius).toBe(9);   // min(r=10, 18/2) —— 直通那条以外最窄的邻边
    for (const b of FANOUT.branches) {
      for (const t of radiusPolylinePath(normalizeRoutePoints(b), FANOUT.radius).tangents) {
        expect(t.actualRadius).toBeCloseTo(9, 6);
      }
    }
  });

  it('① 同向弧**逐像素重合**: J 处的切点/圆心/半径在 B、C 上完全一致(花瓣的根因就在这里)', () => {
    const at = (b: typeof FANOUT.branches[number], i: number) =>
      radiusPolylinePath(normalizeRoutePoints(b), FANOUT.radius).tangents[i];
    const jB = at(FANOUT.branches[1], 0);   // B 在 J 处(向下)
    const jC = at(FANOUT.branches[2], 0);   // C 在 J 处(向下)
    expect(jB.sweep).toBe(jC.sweep);
    expect(jB.center.x).toBeCloseTo(jC.center.x, 6);
    expect(jB.center.y).toBeCloseTo(jC.center.y, 6);
    expect(jB.actualRadius).toBeCloseTo(jC.actualRadius, 6);
    // A 在 J 处是**反向**的弧(向上) —— 与 B/C 拼成一个 Y, 不是第三个同向弧
    expect(at(FANOUT.branches[0], 0).sweep).not.toBe(jB.sweep);
  });

  it('① 半径被钳就报 spine_tap_tight, 并说清是哪条支线拖下来的 + 建议值', () => {
    expect(FANOUT.diagnostics).toHaveLength(1);
    const d = FANOUT.diagnostics[0];
    expect(d.code).toBe(SPINE_CODES.spine_tap_tight);
    expect(d.severity).toBe('warning');
    expect(d.evidence.effective).toBe(9);
    expect(d.evidence.index).toBe(1);          // 18px 的那条(Label B)
    expect(d.supportedFixes.length).toBeGreaterThan(0);
    // 半径本来就够时一声不吭
    const loose = [0, 160, 320].map((dy) => ({ x: 330, y: 70 + dy, w: 130, h: 40 }));
    const p = spineFanout(anchor(SRC, 'right'), loose.map((m) => anchor(m, 'left')), { radius: 10 });
    expect(p.radius).toBe(10);
    expect(p.diagnostics).toEqual([]);
  });

  it('③ 与颈线同高的那条走**直通**(两点直线, 不编拐点)', () => {
    const aligned = { x: 60, y: 220, w: 110, h: 56 };   // 源中心 = 中盒中心 = 248
    const p = spineFanout({ rect: aligned, port: { side: 'right' } }, MIDS.map((m) => anchor(m, 'left')), { radius: 10 });
    expect(p.branches[1]).toEqual([{ x: 170, y: 248 }, { x: 330, y: 248 }]);
    expect(radiusPolylinePath(normalizeRoutePoints(p.branches[1]), 10).tangents).toHaveLength(0);
    expect(p.branches[0]).toHaveLength(4);
    expect(p.radius).toBe(10);   // 直通那条不参与钳制了 ⇒ 全线恢复满半径
  });

  it('入参乱序也按主轴排: order 把几何序交回入参下标, 且支线单调不交叉', () => {
    const shuffled = [MIDS[2], MIDS[0], MIDS[1]].map((m) => anchor(m, 'left'));
    const p = spineFanout(anchor(SRC, 'right'), shuffled, { radius: 10 });
    expect(p.order).toEqual([1, 2, 0]);
    expect(p.branches[0][3]).toEqual({ x: 330, y: 138 });   // 第一条接的是入参[1]
    const us = p.taps.map((t) => t.y);
    expect(us).toEqual([...us].sort((a, b) => a - b));
  });

  it('② fan-in 是 fan-out 的镜像: 支线反向, order 仍指回入参下标, 半径同样统一', () => {
    expect(FANIN.branches[0]).toEqual([{ x: 460, y: 138 }, { x: 590, y: 138 }, { x: 590, y: 230 }, { x: 720, y: 230 }]);
    expect(FANIN.neck).toEqual([{ x: 590, y: 230 }, { x: 720, y: 230 }]);
    expect(FANIN.order).toEqual([0, 1, 2]);
    expect(FANIN.radius).toBe(9);
    for (const b of FANIN.branches) {
      for (const t of radiusPolylinePath(normalizeRoutePoints(b), FANIN.radius).tangents) {
        expect(t.actualRadius).toBeCloseTo(9, 6);
      }
    }
    // 出口处的弧: A 从上方下来、C 从下方上来 ⇒ 两撇反向(Y 的两撇);
    // B 与 C 同向 ⇒ 逐像素重合。半径一致是前提, 方向由几何决定
    const last = (b: typeof FANIN.branches[number]) => radiusPolylinePath(normalizeRoutePoints(b), 9).tangents[1];
    expect(last(FANIN.branches[1]).sweep).toBe(last(FANIN.branches[2]).sweep);
    expect(last(FANIN.branches[0]).sweep).not.toBe(last(FANIN.branches[2]).sweep);
    expect(last(FANIN.branches[1]).center.y).toBeCloseTo(last(FANIN.branches[2]).center.y, 6);
  });

  it('④ 跨界校验: 端点必须在主干同一侧, 否则一条干讲不通', () => {
    const straddle = [{ x: 330, y: 110, w: 130, h: 40 }, { x: 40, y: 300, w: 60, h: 40 }];
    expect(() => spineFanout(anchor(SRC, 'right'), straddle.map((m) => anchor(m, 'left'))))
      .toThrow(ShapeInputError);
    expect(() => spineFanout(anchor(SRC, 'right'), [anchor(MIDS[0], 'left')])).toThrow(/至少要两个端点/);
    expect(() => spineFanout(anchor(SRC, 'right'), MIDS.map((m) => anchor(m, 'left')), { radius: 0 }))
      .toThrow(/必须为正数/);
  });

  it('e2e: 只画支线(推荐用法)时 audit **零诊断** —— 分叉豁免认得"恰好共享一个节点"', () => {
    const scene: Scene = {
      width: 920, height: 460, nodes: NODES,
      edges: FANOUT.branches.map((b, i) => ({ id: `b${i}`, from: 'src', to: `m${FANOUT.order[i]}`, points: b })),
    };
    const rep = audit(scene, { level: 'standard' });
    expect(rep.pass).toBe(true);
    expect(rep.diagnostics).toEqual([]);
  });

  it('e2e: 画上主干结构线会报 edge_overlap —— 那是已知契约缺口, 不是几何错', () => {
    const scene: Scene = {
      width: 920, height: 460, nodes: NODES,
      edges: [
        ...FANOUT.branches.map((b, i) => ({ id: `b${i}`, from: 'src', to: `m${FANOUT.order[i]}`, points: b })),
        { id: 'trunk', points: FANOUT.trunk },   // 无 from/to ⇒ 分叉豁免不认它
      ],
    };
    const codes = [...new Set(audit(scene, { level: 'standard' }).diagnostics.map((d) => d.code))];
    expect(codes).toEqual(['edge_overlap']);
  });
});
