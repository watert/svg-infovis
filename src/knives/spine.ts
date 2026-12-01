// =====================================================================
// knives/spine · 分叉 / 汇合: 一束**各自带圆角**的折线, 靠共干段重叠成一条主干
//
// 为什么要有它: `routeOrthogonal` 是**边级**的(Rect→Rect), 分叉是**组级**的 —— 一束边共享同一段
// 走廊时, 每条边各算各的圆角半径, 于是同一个拐点上的弧**半径不一致**(实测 9 / 10 / 10):
// 两道半径差 1px 的同向弧嵌套在一起, 放大就是一朵"花瓣"。这不是"三条线画重了", 而是
// **同一个圆角被算了三个不同的半径**。
//
// 本刀的产物就是**用户画的那种图**: 每条支线是一条完整折线(源端口 → 主干 → 目标端口),
// 共干段在数据上重复、在屏幕上完全重合。它保证的只有一件事, 而这件事是 route 给不了的:
//   **所有拐点吃同一个半径 `radius`(全局最小值)** —— 同向弧因此逐像素重合, 反向弧拼成干净的 Y。
// 三条硬规则:
//   ① 半径全局取最小可行值 —— `cornerAt` 的 `tDist = min(r, lenPrev/2, lenNext/2)`, 一束边里
//      只要有一条的邻边短, 它的弧就比同伴小; 统一到最小值, 重叠才是真重叠
//   ② 主干中心线(`trunk`)是从各支线竖直段的并集抽出来的**可选**结构线 —— 想给主干单独上色 /
//      加标签 / 换虚线时才画它; 不画的话它已经被 N 条支线各画过一遍(同色即隐形)
//   ③ 与颈线同高的那条走**直通**(两点直线): 它本来就该是一条穿过去的线, 硬编拐点只会多两个弧
//
// 边界(明确不做, 与 route 同一套"不猜意图"纪律):
//   · 不做避障 / 不做端口自动摊开 —— 主干位置由 `at` 给, 缺省取主锚点与端点侧的中线
//   · **不生成 `SceneEdge`** —— 输出是纯折点列, 组装 scene 是作者的事(与 `route` 同层同口径)
//   · 结构线(trunk)要关箭头得自己在 `edgeStyles` 里给 `end: 'none'`(`SceneEdge` 至今没有
//     marker 槽, 见 `ROADMAP.md`)
//
// 出口 `SpinePlan` 的四段: 支线(完整折线, 直接用) / 主干(可选结构线) / 颈线(可选) / 接头点。
// `order` 把"排序后的接头"对回调用方给的数组下标 —— 少了它, 谁接在哪个 y 上只能靠自己再排一遍。
// `radius` 是建议值: 上屏时把它传给 `edgeShape`, 别用那个更大的期望值。
// =====================================================================

import { type Pt, type Rect } from '../geometry/vec.js';
import { type PortRef, type Side, portPoint } from '../geometry/port.js';
import { type NodeShapeKind, nodePortPoint } from '../shapes/node.js';
import { type Diagnostic } from './audit.js';
import { SPINE_CODES } from './codes.js';
import { ShapeInputError, assertFiniteNumber } from '../guard.js';

/** 脊柱的一个端点: 盒子 + 端口(可选形状感知, 与 `route` 同口径) */
export type SpineAnchor = {
  rect: Rect;
  port: PortRef;
  /** `'diamond'` 时端点回缩到圆角后的可见尖端(数学顶点内缩 `r·(1/sin(half)−1)`) */
  shape?: NodeShapeKind;
  /** 供 diamond 回缩用的节点圆角半径(与 `NodeProps.radius` 同义, 缺省 10) */
  radius?: number;
};

export type SpineOptions = {
  /**
   * 主干位置(主轴竖直时是 x, 水平时是 y)。缺省取主锚点与端点侧的**中线** ——
   * 这是唯一一个引擎替作者做的决策, 与 `routeOrthogonal` 的自动腰线同一条口径。
   */
  at?: number;
  /** 圆角半径**上限**, 缺省 10。实际用哪一档看返回的 `radius`(全局最小可行值, 见规则①) */
  radius?: number;
  /** 主干在首/末接头之外再伸出的长度, 缺省 0(用接头自己的弧收口, 不留天线) */
  overshoot?: number;
};

export type SpinePlan = {
  /**
   * 每条支线一条**完整折线**(源端口 → 主干 → 目标端口), 顺序与 `order` 同序。
   * 直接当 `SceneEdge.points` 用 —— 两端都落在真节点上, 所以三条边的重叠仍走 audit 现成的
   * 「恰好共享一个节点」豁免, 不需要额外判据。
   *
   * 与颈线同高的那条是两点直线(直通), 其余是四点(两个拐点各吃一个 `radius`)。
   */
  branches: Pt[][];
  /**
   * 主干中心线 —— **可选的结构线**, 内容 = 各支线竖直段的并集。
   *
   * 不画它也不缺东西(每条支线已经把它那一段画过), 只有这三种情况才需要单独画:
   * 给主干换线型/粗细/肤色、在主干上落一个标签、让主干能单独被点选。
   */
  trunk: Pt[];
  /** 主锚点 → 主干 的颈线; 主锚点已经落在主干轴上时为 `null` */
  neck: Pt[] | null;
  /** 接头点(落在主干中心线上), 顺序与 `order` 同序 */
  taps: Pt[];
  /** `branches[i]` 接的是**入参**里的哪一个端点 —— 排序把几何序与入参序分开, 必须交回去 */
  order: number[];
  /** 支线从主干的哪一侧出: `+1` = 右/下, `-1` = 左/上 */
  side: 1 | -1;
  /**
   * **建议圆角半径**(规则①): 一束边里最小的可行值。
   * 上屏时把它传给 `edgeShape` 的 `radius` —— 传更大的期望值会让邻边短的那条被单独钳小,
   * 同向弧不再重合, 花瓣就回来了。
   */
  radius: number;
  diagnostics: Diagnostic[];
};

/** 主轴: 主锚点从 left/right 出 ⇒ 主干竖直(`'v'`, 接头沿 y 排); 从 top/bottom 出 ⇒ 水平 */
type Axis = 'v' | 'h';

const axisOf = (side: Side): Axis => (side === 'left' || side === 'right' ? 'v' : 'h');

// 屏幕坐标 ↔ (u = 沿主轴, v = 垂直主轴)。一份实现覆盖两个轴向, 免得两条分支各写一遍再漂开
const toUV = (p: Pt, a: Axis): { u: number; v: number } => (a === 'v' ? { u: p.y, v: p.x } : { u: p.x, v: p.y });
const toPt = (u: number, v: number, a: Axis): Pt => (a === 'v' ? { x: v, y: u } : { x: u, y: v });

/** 端点取点: 形状感知的一层薄分发, 与 `route` 的 `endPoint` 同口径(菱形只认面中点) */
function anchorAt(a: SpineAnchor): Pt {
  return a.shape
    ? nodePortPoint(a.shape, a.rect, a.port.side, { radius: a.radius })
    : portPoint(a.rect, a.port);
}

/**
 * 核心计划: `main` 是接在主干上的那一端(一源 N 目标分叉 / N 源一目标汇合的**单侧**),
 * `ends` 是我们的 N 个端点。fan-in 由 `spineFanin` 对调两端再把点列反向得到 —— 几何是同构的,
 * 不另写一份(两条分支必然漂开, 那是本仓最贵的事故)。
 */
function plan(main: SpineAnchor, ends: SpineAnchor[], o: SpineOptions): SpinePlan {
  if (!Array.isArray(ends) || ends.length < 2) {
    throw new ShapeInputError('spine', 'ends',
      `至少要两个端点(拿到 ${Array.isArray(ends) ? ends.length : typeof ends})`,
      '单目标的连线没有"分叉"可言, 用 `routeOrthogonal` —— spine 买的是"一条干 + N 个接头"');
  }
  const r = o.radius ?? 10;
  assertFiniteNumber('spine', 'radius', r);
  if (!(r > 0)) throw new ShapeInputError('spine', 'radius', `必须为正数(拿到 ${r})`, '圆角半径 ≤0 时折线就是直角, 用 route');
  const overshoot = o.overshoot ?? 0;
  assertFiniteNumber('spine', 'overshoot', overshoot);

  const axis = axisOf(main.port.side);
  const mainPt = anchorAt(main);
  const m = toUV(mainPt, axis);
  const uv = ends.map((e) => toUV(anchorAt(e), axis));

  // 几何序: 沿主轴排序。支线交叉与否全看这一步 —— 顺序错了, 扇形就成麻花
  const order = uv.map((_, i) => i).sort((i, j) => uv[i].u - uv[j].u);
  const su = order.map((i) => uv[i].u);
  const sv = order.map((i) => uv[i].v);

  // 所有端点必须落在主干的**同一侧**, 否则"一条干"讲不通(两侧各挂一排是另一种图, 不在本刀射程)
  const trunkV = o.at ?? (m.v + sv[0]) / 2;
  assertFiniteNumber('spine', 'at', trunkV);
  const side: 1 | -1 = (sv[0] - trunkV >= 0 ? 1 : -1);
  sv.forEach((v, i) => {
    if ((v - trunkV) * side <= 0) {
      throw new ShapeInputError('spine', `ends[${order[i]}]`,
        `端点与主锚点不在主干的两侧(v=${v}, 主干=${trunkV}, 主锚点=${m.v})`,
        '这是一条主干分流/汇合, 所有端点必须在同一侧; 两侧都要挂请分两次调用, 各给一条主干');
    }
  });

  // 每条支线的两个拐点: J = (trunkV, m.u)(颈线与主干相交处) 与 K_i = (trunkV, u_i)。
  // 与 J 同高的那条没有拐点 —— 它是穿过去的一条直线。
  // 规则①: 半径全局取**最小可行值** —— 同一拐点上的弧只要半径一致且同向, 就逐像素重合
  const lenV = Math.abs(m.v - trunkV);          // 颈线长度(拐点 J 的水平邻边)
  let rEff = r;
  for (let i = 0; i < su.length; i++) {
    const run = Math.abs(su[i] - m.u);          // J 到 K_i 的竖直段
    const reach = Math.abs(sv[i] - trunkV);     // K_i 到端点的水平段
    if (Math.abs(su[i] - m.u) < 1e-9) continue; // 直通: 没有拐点
    rEff = Math.min(rEff, run / 2, lenV / 2, reach / 2);
  }
  rEff = Math.max(0, rEff);

  const diagnostics: Diagnostic[] = [];
  // 规则①的反面: 被钳了就报一声, 说清是哪条支线把半径拖下来的
  if (rEff < r) {
    const culprit = su
      .map((u, i) => ({ i, run: Math.abs(u - m.u), reach: Math.abs(sv[i] - trunkV) }))
      .filter((x) => x.run > 1e-9)
      .sort((a, b) => Math.min(a.run, a.reach) - Math.min(b.run, b.reach))[0];
    diagnostics.push({
      code: SPINE_CODES.spine_tap_tight,
      severity: 'warning',
      message: `支线 ${culprit?.i ?? 0} 的邻边只有 ${Math.round(Math.min(culprit?.run ?? 0, culprit?.reach ?? 0))}px, 装不下半径 ${r} 的圆角 —— 全线统一降到 ${Math.round(rEff * 100) / 100}px 才能让同向弧真的重合`,
      subject: { kind: 'edge', id: `spine.branch[${culprit?.i ?? 0}]` },
      evidence: { radius: r, effective: Math.round(rEff * 100) / 100, run: Math.round(culprit?.run ?? 0), reach: Math.round(culprit?.reach ?? 0), index: culprit?.i ?? 0 },
      supportedFixes: [
        { kind: 'separate-taps', hint: `把这条支线沿主轴再拉开 ${Math.round(Math.max(0, 2 * r - (culprit?.run ?? 0)))}px —— 邻边够了半径才不会被钳` },
        { kind: 'shrink-radius', hint: `布局确实挤不开: 就用返回的 radius(${Math.round(rEff * 100) / 100}px), 全线统一变小反而整齐` },
        { kind: 'merge-tap', hint: '这条支线与颈线几乎同高: 把它对齐到颈线上走直通(两点直线, 不需要圆角)' },
      ],
    });
  }

  // 支线 = 完整折线: 主锚点 → J → K_i → 端点。J 与 K_i 都是内部顶点, 各吃一个 rEff 的弧
  const branches = su.map((u, i) => {
    const endPt = toPt(u, sv[i], axis);
    if (Math.abs(u - m.u) < 1e-9) return [mainPt, endPt];              // 直通
    return [mainPt, toPt(m.u, trunkV, axis), toPt(u, trunkV, axis), endPt];
  });

  // 规则②: 主干 = 各支线竖直段的并集, 两端落在最外侧那条的**弧切点**上(不留天线)
  const uTop = Math.min(...su), uBot = Math.max(...su);
  let u0 = Math.min(uTop + rEff, m.u) - overshoot;
  let u1 = Math.max(uBot - rEff, m.u) + overshoot;
  if (Math.abs(uBot - uTop) < 1e-9) { u0 = m.u - overshoot; u1 = m.u + overshoot; }

  const trunk: Pt[] = [toPt(u0, trunkV, axis), toPt(u1, trunkV, axis)];
  // 颈线: 主锚点沿法线到主干上 —— 主锚点已经落在主干轴上时没有可画的段(不是零长边)
  const neck: Pt[] | null = Math.abs(m.v - trunkV) < 1e-9 ? null : [mainPt, toPt(m.u, trunkV, axis)];

  const taps = su.map((u) => toPt(u, trunkV, axis));
  return { branches, trunk, neck, taps, order, side, radius: rEff, diagnostics };
}

/**
 * 一源 N 目标: 主干竖直/水平视 `from.port.side` 而定, 支线依次分出去, 每条都是完整折线。
 * 主干已经由支线的共干段表达(屏幕上是同一个位置); 想给它单独上色/虚线/标签时, 再把 `trunk`
 * 当额外一条边画出来 —— 那是**结构线**, 记得关掉它的端点 marker。
 */
export function spineFanout(from: SpineAnchor, to: SpineAnchor[], o: SpineOptions = {}): SpinePlan {
  return plan(from, to, o);
}

/**
 * N 源一目标: `spineFanout` 的镜像 —— 对调两端, 再把颈线与每条支线的点列反向。
 * `order` 仍指**入参 `from` 的下标**(镜像不改变"哪条支线接哪个源")。
 * 支线仍是完整的四点折线(源 → 主干 → 出口), 两端都在真节点上 —— 汇合侧的重叠同样吃
 * audit 现成的「恰好共享一个节点」豁免。
 */
export function spineFanin(from: SpineAnchor[], to: SpineAnchor, o: SpineOptions = {}): SpinePlan {
  const p = plan(to, from, o);
  return {
    ...p,
    neck: p.neck ? [...p.neck].reverse() : null,
    branches: p.branches.map((b) => [...b].reverse()),
  };
}
