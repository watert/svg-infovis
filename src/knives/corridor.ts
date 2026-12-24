// =====================================================================
// knives/corridor · 多栏卡片墙的确定性跨栏走廊路由助手(issue 3 · 第 1 项)
//
// 由来: `layoutPanels` 把盒 / 框 / 走廊坐标算完之后, 多条跨栏边仍要作者手算
// `laneX(frac)` 与防横段共线 —— 这是实测里最后一个 `edge_overlap` 报错源, 也是
// 加中文边标签后最容易压断面板竖框线的地方。本刀把这段**确定性几何样板**下沉到 core,
// 但**不替作者做拓扑决策**(纪律 13: core 不猜意图):
//   · 作者仍显式声明每条跨栏边 `{ id, from, to, label?, tone?, dash? }` 与目标 corridor
//     (来自 `layoutPanels` 的 `plan.corridors`); 函数**绝不自动选走廊 / 猜谁连谁**
//   · 只处理竖向走廊(`scope: 'panel' | 'column'`): 跨栏边从走廊一侧的卡片面出, 进另一侧卡片面
//   · 同行(两端端口 y 对齐)自动走 0 折弯直线; 跨行边按 `LANE_STEP_MIN` 在 `corridor.rect`
//     内分配独立竖向 lane(按起终点位置有序排布, 减少交叉)
//   · 多条边共享同一端行 y 时自动错开端口比例 `t`(按行分组居中摊开), 避开横段共线重叠
//   · 只用于**紧邻走廊的内侧列卡片互联**: 外侧列卡片出线会穿透内侧列卡片(留到 audit 才炸
//     5 条穿盒 error, issue 6 实测) —— 路由前按"卡面 → 走廊边"的水平带做确定性校验, 命中直接
//     返回 `corridor_edge_blocked`(点名边 / 卡 / 挡住的卡), 不吐半成品 plan
//   · 带标签时按 `edgeLabel` / `labelBoxSize` 同一份口径落位: 竖线段上的标签**显式旋转**
//     (`labelAngle` = -90), 让遮罩的横向占位从"文案宽"缩成"遮罩高"(≈14.8px), 不压面板竖框线;
//     直线边标签落在走廊中轴。竖段标签默认落中点; 与其它标签(直线标签 / 其它竖段标签)净空
//     冲突时, 在竖段内按解析区间选不冲突的确定位置(不启发式搜索), 整段放不下返回
//     `corridor_label_blocked`。走廊宽 / 标签余量不够时返回结构化诊断(提示调大 panelGap),
//     绝不静默硬塞
//
// 与 `routeOrthogonal` / `assignLanes` 的关系:
//   · 单边路由行为一字不改 —— 本刀只是把"端口 t + 显式 via 折点"喂给 `routeOrthogonal`
//   · 不做自动避障 / 不换序 / 不改端口面; 走廊空间不足时 fail-closed 返回诊断
//   · 诊断码(`corridor_*`)是**本刀的旋钮诊断**, 不进 `DIAGNOSTIC_CODES`(与 `PANELS_DEFAULTS`
//     的超预算诊断同族: 布局期就拦下, 不流到 audit)
// =====================================================================

import { ShapeInputError, assertFiniteNumber } from '../guard.js';
import { type Pt, type Rect, round1 } from '../geometry/vec.js';
import { type Side, portPoint } from '../geometry/port.js';
import { type Tone } from '../theme.js';
import { edgeLabel, labelAngle, labelBoxSize } from '../shapes/edge.js';
import { type SceneLabel, labelRect } from './audit.js';
import { LANE_STEP_MIN } from './lanes.js';
import { type PanelCorridor } from './panels.js';
import { routeOrthogonal } from './route.js';
import { type AuditLevel, THRESHOLDS } from './thresholds.js';

// --- 契约(类型进 barrel 与子路径, 见 public-api.md) ----------------------

/** 作者显式声明的一条跨栏边: 拓扑(谁连谁)与语义槽全在这里, 函数不猜 */
export type CorridorEdgeSpec = {
  id: string;
  /** 起点卡片 id(必须在 `cards` 里, 且落在走廊一侧) */
  from: string;
  /** 终点卡片 id(必须在 `cards` 里, 且落在走廊另一侧) */
  to: string;
  /** 边标签(可选; 走 `edgeLabel` / `labelBoxSize` 同一份口径落位) */
  label?: string;
  /** 语义槽(线色与标签字色同源) */
  tone?: Tone;
  /** 虚线样式(原样回吐给调用方, 供 `edgeStyles` 使用; 本刀不画线) */
  dash?: string;
};

/** 路由入参: 目标走廊 + 卡片矩形表 + 作者声明的跨栏边 */
export type CorridorRouteSpec = {
  /** 目标走廊(来自 `layoutPanels` 的 `plan.corridors`; 只接受竖向 `panel` / `column`) */
  corridor: PanelCorridor;
  /** 卡片矩形表(来自 `plan.cards`) */
  cards: Record<string, Rect>;
  /** 作者显式声明的跨栏边(顺序即返回 `routes` 的顺序) */
  edges: readonly CorridorEdgeSpec[];
  /** 审计档位(决定标签净空口径; 缺省 `'showcase'`) */
  level?: AuditLevel;
};

/** 本刀的结构化诊断码(布局期旋钮诊断, 不进 `DIAGNOSTIC_CODES`) */
export type CorridorDiagnosticCode =
  | 'corridor_lane_overflow'
  | 'corridor_label_overflow'
  | 'corridor_port_overflow'
  | 'corridor_route_infeasible'
  | 'corridor_edge_blocked'
  | 'corridor_label_blocked';

/** 结构化诊断: 点名走廊 / 边 / 卡片 + 需要多少 px / 现在多少 px + 可动的旋钮 */
export type CorridorDiagnostic = {
  code: CorridorDiagnosticCode;
  message: string;
  /** 走廊标识(scope + 两侧 id) */
  corridor: { scope: PanelCorridor['scope']; from: string; to: string };
  /** 相关边 id(若适用) */
  edge?: string;
  /** 相关卡片 id(端口溢出时为端点卡; 出线被挡时为不在内侧列的那张端点卡) */
  card?: string;
  /** 挡在水平出线带上的卡片 id(按距离升序 + id 码点序; 仅 `corridor_edge_blocked`) */
  blockers?: string[];
  /** 需要的最小尺寸(px) */
  needed: number;
  /** 当前可用尺寸(px) */
  available: number;
  /** 建议的走廊宽下限(px; 面板走廊对应 `panelGap`, 栏间走廊对应 `colGap`) */
  suggestedGap?: number;
  /** 作者能动的修法(同 core 诊断口径: 报错必须带旋钮) */
  supportedFixes: string[];
};

/** 一条跨栏边的路由结果 */
export type CorridorRoute = {
  id: string;
  from: string;
  to: string;
  /** 完整折点列(含两端端口点, 已 round1) */
  points: Pt[];
  /** 转折数(不含端点) */
  bends: number;
  /** 是否同行 0 折弯直线 */
  straight: boolean;
  /** 分配的竖向 lane x; `null` = 直线边不占 lane */
  lane: number | null;
  /** 起点端口比例 t(共享端行时已错开) */
  fromT: number;
  /** 终点端口比例 t(共享端行时已错开) */
  toT: number;
  /** 起点端口所在面 */
  fromSide: Side;
  /** 终点端口所在面 */
  toSide: Side;
  /** 边标签(若声明): 已按 `edgeLabel` / `labelBoxSize` 口径落位, 可直接进 `scene.labels` */
  label?: SceneLabel;
  tone?: Tone;
  dash?: string;
};

/** 路由读数(全部可复算) */
export type CorridorPlan = {
  corridor: PanelCorridor;
  /** 每条边的路由结果(与入参 `edges` 同序) */
  routes: CorridorRoute[];
  /** 可直接进 `scene.labels` 的边标签(与带 `label` 的边同序) */
  labels: SceneLabel[];
  /** 分配到的竖向 lane x(升序; 只含跨行边) */
  lanes: number[];
  /** 两侧安全边距(px) */
  inset: number;
  /** 相邻 lane 的最小间距(px; 跨行边 < 2 条时为 0) */
  laneSpacing: number;
  /** lane 最小间距常量(从 `lanes.ts` 引用, 不抄数字) */
  laneStep: number;
};

/** 路由结果: `plan` 只在 `ok:true` 时给(空间不足不给半成品) */
export type CorridorRouteResult =
  | { ok: true; plan: CorridorPlan; diagnostics: [] }
  | { ok: false; plan: null; diagnostics: CorridorDiagnostic[] };

// --- 内部工具 -----------------------------------------------------------

const EPS = 1e-6;
/** `routeOrthogonal` 的缺省 stub(与 route.ts 的 `req.stub ?? 18` 同值; 这里只用来避免 via 越过 lane) */
const ROUTE_STUB = 18;

const corridorTag = (c: PanelCorridor): CorridorDiagnostic['corridor'] => ({
  scope: c.scope, from: c.from, to: c.to,
});

const gapName = (c: PanelCorridor): string => (c.scope === 'panel' ? 'panelGap' : 'colGap');

/** 卡片在走廊哪一侧: 左 → 出右面 / 进右面; 右 → 出左面 / 进左面; 压进走廊 → 当场抛 */
function sideOf(card: Rect, corridor: PanelCorridor, where: string): Side {
  const x0 = corridor.rect.x;
  const x1 = corridor.rect.x + corridor.rect.w;
  if (card.x + card.w <= x0 + EPS) return 'right';
  if (card.x >= x1 - EPS) return 'left';
  throw new ShapeInputError(
    'routeCorridor', where, `卡片压进了走廊或不在走廊两侧(卡片 x=${round1(card.x)}..${round1(card.x + card.w)}, 走廊 x=${round1(x0)}..${round1(x1)})`,
    '跨栏边的 from / to 必须是走廊两侧的卡片(卡片盒不能与走廊重叠); 走廊从 plan.corridors 里按 scope 选',
  );
}

/** 一条边在某一端的端口描述(排序 / 错开 t 用) */
type EndRef = {
  edgeIndex: number;
  edgeId: string;
  end: 'from' | 'to';
  cardId: string;
  rect: Rect;
  side: Side;
  /** 卡片行心 y(端口缺省落点) */
  cy: number;
  /** 分配到的端口偏移(px, 相对行心; 0 = 面中点) */
  offset: number;
};

/**
 * 端口错开: 按"端行 y"分组, 组内每条边(同一条边的两端若在同一行只算一项)居中摊开。
 *
 * 为什么按行 y 而不是按卡片面分组: 两条边从**不同卡片**的同一行出发/进入时, 横段仍落在
 * 同一条 y 上 —— 只要 x 区间重叠就是共线 `edge_overlap`(实测 X 交叉的两条边必有一行重叠)。
 * 按行分组把同一行的所有端一起错开, 横段 y 两两相差 ≥ `LANE_STEP_MIN`, 共线 / 近平行一起消失。
 * 同一条边两端在同一行时给同一个偏移, 保持"同行 0 折弯直线"。
 */
function staggerPorts(ends: EndRef[], corridor: PanelCorridor): CorridorDiagnostic[] {
  const diags: CorridorDiagnostic[] = [];
  const groups = new Map<string, EndRef[]>();
  for (const e of ends) {
    const key = round1(e.cy).toFixed(1);
    const list = groups.get(key);
    if (list) list.push(e); else groups.set(key, [e]);
  }
  // 组按 y 升序处理(确定性; 组间互不影响, 排序只为报告顺序稳定)
  const keys = [...groups.keys()].sort((a, b) => Number(a) - Number(b));
  for (const key of keys) {
    const group = groups.get(key)!;
    // 同一条边在同一行可能贡献两端(from + to): 合并成一项, 两端共用同一个偏移
    const byEdge = new Map<number, EndRef[]>();
    for (const e of group) {
      const list = byEdge.get(e.edgeIndex);
      if (list) list.push(e); else byEdge.set(e.edgeIndex, [e]);
    }
    const items = [...byEdge.entries()].sort((a, b) => {
      const ia = a[1][0], ib = b[1][0];
      return ia.edgeId < ib.edgeId ? -1 : ia.edgeId > ib.edgeId ? 1 : a[0] - b[0];
    });
    const k = items.length;
    items.forEach(([, refs], idx) => {
      const offset = (idx - (k - 1) / 2) * LANE_STEP_MIN;
      for (const ref of refs) {
        ref.offset = offset;
        const faceLen = ref.rect.h;
        const needed = 2 * Math.abs(offset) + LANE_STEP_MIN;
        if (needed > faceLen + EPS) {
          diags.push({
            code: 'corridor_port_overflow',
            message: `卡片 ${ref.cardId} 的${ref.end === 'from' ? '出' : '入'}面要错开 ${k} 个同端行端口(偏移 ${round1(offset)}px), 需要面长 ${round1(needed)}px, 但卡片高只有 ${round1(faceLen)}px —— 端口会贴到圆角上`,
            corridor: corridorTag(corridor),
            edge: ref.edgeId,
            card: ref.cardId,
            needed: round1(needed),
            available: round1(faceLen),
            supportedFixes: [
              `把卡片 ${ref.cardId} 的 minH 调大(至少 ${Math.ceil(needed)}px), 或减少同一端行的跨栏边`,
              '把一部分边改从别的行 / 别的面出(拓扑决策, 不是坐标问题)',
            ],
          });
        }
      }
    });
  }
  return diags;
}

// --- 前置校验: 端点卡片必须紧邻走廊(水平出线带不穿同侧其它卡) --------
//
// 为什么做成几何判定而不是"信作者": 实测(issue 6)把外侧列(col 0)卡片直接传给 routeCorridor,
// 水平出线穿透内侧列(col 1)卡片, 本函数静默吐折点直到 audit 一次性炸 5 条穿盒 error。
// 判据只看**实际端口 y**(共享端行已按 t 错开, 不能拿行中心误报):
//   · 端点卡片面朝走廊的一侧 → corridor.rect 对应边 形成水平带
//   · 与这条带横向正重叠、且纵向包住实际端口 y 的其它卡片(排除该边自身 from/to)= 阻挡卡
type EndBlockCheck = {
  edgeId: string;
  end: 'from' | 'to';
  cardId: string;
  from: string;
  to: string;
  rect: Rect;
  side: Side;
  /** 实际端口点(已含共享端行偏移) */
  port: Pt;
};

const cmpId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function edgeBlockDiags(
  checks: readonly EndBlockCheck[],
  corridor: PanelCorridor,
  cards: Record<string, Rect>,
): CorridorDiagnostic[] {
  const diags: CorridorDiagnostic[] = [];
  const c = corridor.rect;
  const ids = Object.keys(cards).sort(cmpId);
  for (const k of checks) {
    const faceX = k.side === 'right' ? k.rect.x + k.rect.w : k.rect.x;
    const corridorX = k.side === 'right' ? c.x : c.x + c.w;
    const bandLo = Math.min(faceX, corridorX);
    const bandHi = Math.max(faceX, corridorX);
    const run = bandHi - bandLo;
    if (run <= EPS) continue;
    const blockers: Array<{ id: string; dist: number }> = [];
    for (const id of ids) {
      if (id === k.from || id === k.to) continue;
      const r = cards[id];
      // 纵向: 实际端口 y 落在这张卡内部才算挡住水平段(擦边不算)
      if (!(k.port.y > r.y + EPS && k.port.y < r.y + r.h - EPS)) continue;
      // 横向: 卡片与"卡面 → 走廊边"的水平带正重叠
      if (Math.min(r.x + r.w, bandHi) - Math.max(r.x, bandLo) <= EPS) continue;
      const near = k.side === 'right' ? r.x : r.x + r.w;
      blockers.push({ id, dist: Math.abs(near - faceX) });
    }
    if (!blockers.length) continue;
    blockers.sort((a, b) => a.dist - b.dist || cmpId(a.id, b.id));
    const blockerIds = blockers.map((b) => b.id);
    const endName = k.end === 'from' ? '起点' : '终点';
    const faceName = k.side === 'right' ? '右面' : '左面';
    const direction = k.end === 'from' ? '出线' : '入线';
    diags.push({
      code: 'corridor_edge_blocked',
      message: `边 ${k.edgeId} 的${endName}卡片 ${k.cardId} 不在紧邻走廊的内侧列: 其${faceName}水平${direction}要到走廊会被卡片 ${blockerIds.join(' / ')} 挡住(端口 y=${round1(k.port.y)} 落在该卡纵向范围内) —— routeCorridor 只接受紧邻走廊的内侧列卡片互联; 改从内侧列卡片出/入、调整卡片列位, 或用 routeOrthogonal 显式 via 走顶部/底部外绕`,
      corridor: corridorTag(corridor),
      edge: k.edgeId,
      card: k.cardId,
      blockers: blockerIds,
      needed: round1(run),
      available: round1(Math.min(run, blockers[0].dist)),
      supportedFixes: [
        `把边 ${k.edgeId} 的${endName}换成紧邻走廊的内侧列卡片(改 from / to)`,
        `把卡片 ${k.cardId} 挪到内侧列(改 layoutPanels 的 columns / card.col 后重排)`,
        '若这条边必须从外侧列出发: 不要喂 routeCorridor, 用 routeOrthogonal 的显式 via 走顶部/底部外绕',
      ],
    });
  }
  return diags;
}

// --- 竖段标签落位: 默认中点冲突时按净空区间确定避让 -------------------

type LabelSize = { width: number; height: number };

/** 两盒在给定净空下互不相犯(至少一轴间距 ≥ gap) */
function boxesClear(a: Rect, b: Rect, gap: number): boolean {
  return a.x + a.w + gap <= b.x + EPS
    || b.x + b.w + gap <= a.x + EPS
    || a.y + a.h + gap <= b.y + EPS
    || b.y + b.h + gap <= a.y + EPS;
}

/** 旋转后标签的轴对齐检测矩形(复用 audit 的 labelRect —— 审计与路由同一份框) */
const probeLabelRect = (x: number, y: number, size: LabelSize, rotate: number): Rect =>
  labelRect({ id: 'probe', at: { x, y }, width: size.width, height: size.height, rotate });

/**
 * 竖段标签的确定落位: 默认中点 → 与其它标签框净空冲突时在竖段内避让 → 整段放不下返回 null。
 *
 * 不写启发式搜索: 标签 rotate -90° 后, 在固定 lane x 上对任一障碍框的 y 冲突区是一段**开区间**
 * (障碍长 + 2×净空 + 标签沿 y 占位); 把它们与竖段可用中心区间求差得到空段, 按"离默认中点最近 /
 * 平手取上段"排序后取空段中心(即上段 / 下段空段中心)。0.05 的取整余量用来兜 `round1` 抖动,
 * 落点最后仍过一次真实框校验(不跑出竖段、不压走廊两侧面板框线、净空达标)。
 */
function placeVerticalLabel(args: {
  x: number;
  segMinY: number;
  segMaxY: number;
  defaultY: number;
  size: LabelSize;
  rotate: number;
  obstacles: readonly Rect[];
  clearance: number;
  corridorRect: Rect;
}): { y: number } | null {
  const { x, segMinY, segMaxY, defaultY, size, rotate, obstacles, clearance, corridorRect } = args;
  if (segMaxY - segMinY <= EPS) return null;
  const fitsAt = (y: number): boolean => {
    const box = probeLabelRect(x, y, size, rotate);
    if (box.y < segMinY - EPS || box.y + box.h > segMaxY + EPS) return false;
    if (box.x < corridorRect.x - EPS || box.x + box.w > corridorRect.x + corridorRect.w + EPS) return false;
    for (const o of obstacles) if (!boxesClear(box, o, clearance)) return false;
    return true;
  };
  // 默认中点(保旧行为): 不冲突就原样落位
  const defaultCand = round1(defaultY);
  if (fitsAt(defaultCand)) return { y: defaultCand };

  // 竖段里标签沿 y 的占位 = 遮罩宽(rotate -90° 宽高互换); 0.05 覆盖 round1 抖动
  const half = size.width / 2;
  const slack = 0.05;
  const lo = segMinY + half + slack;
  const hi = segMaxY - half - slack;
  if (lo > hi + EPS) return null;
  const probe = probeLabelRect(x, defaultY, size, rotate);
  const gap = clearance + slack;
  const blocked: Array<[number, number]> = [];
  for (const o of obstacles) {
    const sepX = probe.x + probe.w + gap <= o.x + EPS || o.x + o.w + gap <= probe.x + EPS;
    if (sepX) continue;
    // 本标签中心 y 落在 (low, high) 内就与障碍框净空不足
    const low = o.y - gap - half;
    const high = o.y + o.h + gap + half;
    const a = Math.max(low, lo);
    const b = Math.min(high, hi);
    if (b > a + EPS) blocked.push([a, b]);
  }
  // 合并禁带(闭区间表示并集; 区间外即净空达标)
  blocked.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const merged: Array<[number, number]> = [];
  for (const [a, b] of blocked) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  // 可用中心区间 [lo, hi] 扣掉禁带 → 若干空段
  const free: Array<[number, number]> = [];
  let cursor = lo;
  for (const [a, b] of merged) {
    if (a > cursor + EPS) free.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < hi - EPS) free.push([cursor, hi]);
  if (!free.length) return null;
  const ordered = free
    .map(([f0, f1]) => ({ f0, f1, center: (f0 + f1) / 2 }))
    .sort((p, q) => Math.abs(p.center - defaultY) - Math.abs(q.center - defaultY) || p.center - q.center);
  for (const f of ordered) {
    // 候选: 空段中心(取整到 0.1) + 空段内最近的两个十分位边界(至多 3 个, 不扫全段)
    const tMin = Math.ceil(f.f0 * 10 - 1e-6);
    const tMax = Math.floor(f.f1 * 10 + 1e-6);
    if (tMin > tMax) continue;
    const tCenter = Math.min(tMax, Math.max(tMin, Math.round(f.center * 10)));
    const cands = [...new Set([tCenter, tMin, tMax])];
    for (const t of cands) {
      const y = round1(t / 10);
      if (y < f.f0 - EPS || y > f.f1 + EPS) continue;
      if (fitsAt(y)) return { y };
    }
  }
  return null;
}

// --- 主入口 -------------------------------------------------------------

/**
 * 多边跨栏走廊路由: 作者声明边 + 目标 corridor → 每条边的折点列 / 端口 t / lane / 标签。
 *
 * 确定性(同输入必得同输出, 无随机):
 *   ① 端口: 按端行 y 分组, 组内按 edge id 码点序居中摊开, 相邻偏移差 `LANE_STEP_MIN`
 *   ② 同行(两端端口 y 相等) → 0 折弯直线, 不占 lane
 *   ③ 跨行边 → 按 (from 端口 y, to 端口 y, id) 升序分配 lane, lane 从左到右铺在
 *      `corridor.rect` 内(两侧留安全边距, 相邻间距 ≥ `LANE_STEP_MIN`)
 *   ④ 标签: 竖线段上的标签显式旋转 -90°(横向占位 = 遮罩高), 直线边标签落走廊中轴
 *   ⑤ 前置校验: 源 / 目标卡片必须紧邻走廊的内侧列(按实际端口 y 判水平带是否被同侧卡片挡住)
 *      → 命中返回 `corridor_edge_blocked`(点名 edge / card / blockers), 不吐半成品 plan
 *   ⑥ 空间不足(装不下 lane / 标签 / 端口) → `ok:false` + 结构化诊断, 不静默硬塞
 *   ⑦ 竖段标签: 默认中点; 与同走廊其它标签框净空冲突时在竖段内解析避让(空段中心),
 *      整段放不下返回 `corridor_label_blocked`
 */
export function routeCorridor(spec: CorridorRouteSpec): CorridorRouteResult {
  const corridor = spec?.corridor;
  if (!corridor || typeof corridor !== 'object') {
    throw new ShapeInputError('routeCorridor', 'corridor', '缺失', '传 plan.corridors 里的一条竖向走廊(scope panel / column)');
  }
  if (corridor.scope !== 'panel' && corridor.scope !== 'column') {
    throw new ShapeInputError(
      'routeCorridor', 'corridor.scope', `不是竖向走廊(${String(corridor.scope)})`,
      '只处理 panel / column 两条竖向走廊; 横向 row 走廊请直接用 routeOrthogonal',
    );
  }
  const rect = corridor.rect;
  assertFiniteNumber('routeCorridor', 'corridor.rect.x', rect?.x, '走廊矩形来自 layoutPanels 的 plan.corridors');
  assertFiniteNumber('routeCorridor', 'corridor.rect.y', rect?.y, '走廊矩形来自 layoutPanels 的 plan.corridors');
  assertFiniteNumber('routeCorridor', 'corridor.rect.w', rect?.w, '走廊矩形来自 layoutPanels 的 plan.corridors');
  assertFiniteNumber('routeCorridor', 'corridor.rect.h', rect?.h, '走廊矩形来自 layoutPanels 的 plan.corridors');
  if (rect.w <= 0 || rect.h <= 0) {
    throw new ShapeInputError('routeCorridor', 'corridor.rect', `宽高非正(${rect.w}×${rect.h})`, '走廊矩形要有正的宽高');
  }
  const cards = spec.cards;
  if (!cards || typeof cards !== 'object') {
    throw new ShapeInputError('routeCorridor', 'cards', '缺失', '传 layoutPanels 的 plan.cards(id → Rect)');
  }
  const inputEdges = spec.edges as readonly CorridorEdgeSpec[] | undefined;
  if (!inputEdges || !Array.isArray(inputEdges)) {
    throw new ShapeInputError('routeCorridor', 'edges', '不是数组', '传作者显式声明的跨栏边数组(可为空)');
  }
  const level: AuditLevel = spec.level ?? 'showcase';
  if (level !== 'standard' && level !== 'showcase') {
    throw new ShapeInputError('routeCorridor', 'level', `不是合法档位(${String(level)})`, "只支持 'standard' / 'showcase'");
  }
  const clearance = THRESHOLDS[level].labelClearance;

  // --- ① 入参守卫 + 解析两端卡片 / 面 -----------------------------------
  const seenIds = new Set<string>();
  type Prepared = {
    edge: CorridorEdgeSpec;
    fromRect: Rect;
    toRect: Rect;
    fromSide: Side;
    toSide: Side;
    fromCy: number;
    toCy: number;
  };
  const prepared: Prepared[] = inputEdges.map((edge, i) => {
    const where = `edges[${i}]`;
    if (!edge?.id || typeof edge.id !== 'string') {
      throw new ShapeInputError('routeCorridor', `${where}.id`, '缺失', '边 id 是返回 routes 的键, 全图唯一');
    }
    if (seenIds.has(edge.id)) {
      throw new ShapeInputError('routeCorridor', `${where}.id`, `与前面的边重名(${edge.id})`, '边 id 必须唯一');
    }
    seenIds.add(edge.id);
    if (typeof edge.from !== 'string' || !cards[edge.from]) {
      throw new ShapeInputError('routeCorridor', `${where}.from`, `不是 cards 里的卡片(${String(edge.from)})`, `已知卡片: ${Object.keys(cards).join(' / ')}`);
    }
    if (typeof edge.to !== 'string' || !cards[edge.to]) {
      throw new ShapeInputError('routeCorridor', `${where}.to`, `不是 cards 里的卡片(${String(edge.to)})`, `已知卡片: ${Object.keys(cards).join(' / ')}`);
    }
    if (edge.from === edge.to) {
      throw new ShapeInputError('routeCorridor', `${where}.to`, `与 from 是同一张卡(${edge.to})`, '跨栏边两端必须在走廊两侧; 自环不走走廊');
    }
    const fromRect = cards[edge.from];
    const toRect = cards[edge.to];
    const fromSide = sideOf(fromRect, corridor, `${where}.from(${edge.from})`);
    const toSide = sideOf(toRect, corridor, `${where}.to(${edge.to})`);
    if (fromSide === toSide) {
      throw new ShapeInputError(
        'routeCorridor', `${where}.to`, `与 from 落在走廊同一侧(${edge.from} → ${edge.to})`,
        '跨栏边的 from / to 必须在走廊两侧(一侧出、另一侧进); 同侧连线请直接用 routeOrthogonal',
      );
    }
    return {
      edge, fromRect, toRect, fromSide, toSide,
      fromCy: fromRect.y + fromRect.h / 2,
      toCy: toRect.y + toRect.h / 2,
    };
  });

  // --- ② 端口错开(共享端行 y) ------------------------------------------
  const ends: EndRef[] = [];
  prepared.forEach((p, i) => {
    ends.push({
      edgeIndex: i, edgeId: p.edge.id, end: 'from', cardId: p.edge.from, rect: p.fromRect,
      side: p.fromSide, cy: p.fromCy, offset: 0,
    });
    ends.push({
      edgeIndex: i, edgeId: p.edge.id, end: 'to', cardId: p.edge.to, rect: p.toRect,
      side: p.toSide, cy: p.toCy, offset: 0,
    });
  });
  const portDiags = staggerPorts(ends, corridor);
  if (portDiags.length) return { ok: false, plan: null, diagnostics: portDiags };

  // 端口比例 t(左 / 右面沿高; 偏移 px → 比例)
  const tOf = (ref: EndRef): number => 0.5 + ref.offset / ref.rect.h;
  const fromEnds = ends.filter((e) => e.end === 'from');
  const toEnds = ends.filter((e) => e.end === 'to');

  // --- ③ 端口点 + 直线 / 跨行判定 ---------------------------------------
  type Routed = {
    p: Prepared;
    fromT: number;
    toT: number;
    fromPt: Pt;
    toPt: Pt;
    straight: boolean;
  };
  const routed: Routed[] = prepared.map((p, i) => {
    const fromT = tOf(fromEnds[i]);
    const toT = tOf(toEnds[i]);
    const fromPt = portPoint(p.fromRect, { side: p.fromSide, t: fromT });
    const toPt = portPoint(p.toRect, { side: p.toSide, t: toT });
    return { p, fromT, toT, fromPt, toPt, straight: Math.abs(fromPt.y - toPt.y) <= EPS };
  });
  // --- ③.5 前置校验: 端点卡片必须紧邻走廊(水平出线带穿卡 → 当场诊断) ----
  const blockDiags = edgeBlockDiags(
    routed.flatMap((r) => {
      const edge = r.p.edge;
      const shared = { edgeId: edge.id, from: edge.from, to: edge.to };
      return [
        { ...shared, end: 'from' as const, cardId: edge.from, rect: r.p.fromRect, side: r.p.fromSide, port: r.fromPt },
        { ...shared, end: 'to' as const, cardId: edge.to, rect: r.p.toRect, side: r.p.toSide, port: r.toPt },
      ];
    }),
    corridor, cards,
  );
  if (blockDiags.length) return { ok: false, plan: null, diagnostics: blockDiags };

  const cross = routed.filter((r) => !r.straight);
  const straight = routed.filter((r) => r.straight);
  const N = cross.length;

  // --- ④ 标签尺寸(与 edgeLabel / labelBoxSize 同一份口径) ----------------
  const labelSize = new Map<number, { width: number; height: number }>();
  routed.forEach((r, i) => {
    if (r.p.edge.label !== undefined) {
      const s = labelBoxSize(r.p.edge.label);
      labelSize.set(i, { width: s.width, height: s.height });
    }
  });

  // --- ⑤ 走廊宽 / 标签余量诊断(空间不足 → fail-closed) -------------------
  const diags: CorridorDiagnostic[] = [];
  const baseInset = LANE_STEP_MIN / 2;
  const baseRequired = N === 0 ? 0 : 2 * baseInset + (N - 1) * LANE_STEP_MIN;
  let maxLabelH = 0;
  let maxLabelEdge: string | undefined;
  for (const r of cross) {
    const idx = routed.indexOf(r);
    const s = labelSize.get(idx);
    if (s && s.height > maxLabelH) { maxLabelH = s.height; maxLabelEdge = r.p.edge.id; }
  }
  const labelHalf = maxLabelH / 2;
  const inset = Math.max(baseInset, labelHalf);
  const spacingMin = Math.max(LANE_STEP_MIN, labelHalf + clearance);
  const requiredWithLabels = N === 0 ? 0 : 2 * inset + (N - 1) * spacingMin;
  const gap = gapName(corridor);

  if (rect.w + EPS < baseRequired) {
    const needed = round1(baseRequired);
    diags.push({
      code: 'corridor_lane_overflow',
      message: `走廊 ${corridor.from} → ${corridor.to} 宽 ${round1(rect.w)}px, 装不下 ${N} 条跨行边的独立 lane(按 ${LANE_STEP_MIN}px 间距 + 两侧各 ${round1(baseInset)}px 安全边距需要 ${needed}px) —— 把 ${gap} 调到至少 ${Math.ceil(baseRequired)}px, 或减少跨栏边`,
      corridor: corridorTag(corridor),
      needed,
      available: round1(rect.w),
      suggestedGap: Math.ceil(baseRequired),
      supportedFixes: [
        `把 ${gap} 调到至少 ${Math.ceil(baseRequired)}px(走廊宽了才铺得开 ${N} 条 lane)`,
        '减少同一走廊的跨栏边(合并成一条主干再分支是拓扑决策)',
        '把一部分边改走另一条走廊 / 另一侧(改的是布局, 不是坐标)',
      ],
    });
  } else if (rect.w + EPS < requiredWithLabels) {
    const needed = round1(requiredWithLabels);
    diags.push({
      code: 'corridor_label_overflow',
      message: `走廊 ${corridor.from} → ${corridor.to} 宽 ${round1(rect.w)}px, 带标签后需要 ${needed}px(标签遮罩高 ${round1(maxLabelH)}px 决定两侧安全边距 / 相邻 lane 间距) —— 把 ${gap} 调到至少 ${Math.ceil(requiredWithLabels)}px, 或缩短 / 合并标签`,
      corridor: corridorTag(corridor),
      edge: maxLabelEdge,
      needed,
      available: round1(rect.w),
      suggestedGap: Math.ceil(requiredWithLabels),
      supportedFixes: [
        `把 ${gap} 调到至少 ${Math.ceil(requiredWithLabels)}px`,
        '缩短标签文案(竖线段上的标签横向占位是遮罩高, 多行标签会更高)',
        '把标签挪到别的边 / 合并成一条主干边(拓扑决策)',
      ],
    });
  }
  // 直线边标签是横排的: 遮罩宽必须 ≤ 走廊宽, 否则会压断两侧面板竖框线
  for (const r of straight) {
    const idx = routed.indexOf(r);
    const s = labelSize.get(idx);
    if (!s) continue;
    if (s.width > rect.w + EPS) {
      const needed = round1(s.width);
      diags.push({
        code: 'corridor_label_overflow',
        message: `直线边 ${r.p.edge.id} 的标签 "${r.p.edge.label}" 遮罩宽 ${needed}px > 走廊宽 ${round1(rect.w)}px —— 会压断面板竖框线; 把 ${gap} 调到至少 ${Math.ceil(s.width)}px, 或给标签加 \\n 换行(宽取最宽行)`,
        corridor: corridorTag(corridor),
        edge: r.p.edge.id,
        needed,
        available: round1(rect.w),
        suggestedGap: Math.ceil(s.width),
        supportedFixes: [
          `把 ${gap} 调到至少 ${Math.ceil(s.width)}px`,
          '给标签加 \\n 换行(宽取最宽行, 高按行数算)',
          '缩短标签文案',
        ],
      });
    }
  }
  if (diags.length) return { ok: false, plan: null, diagnostics: diags };

  // --- ⑥ lane 分配(按起终点位置有序排布, 减少交叉) ----------------------
  const laneOf = new Map<number, number>();
  const lanes: number[] = [];
  let laneSpacing = 0;
  if (N > 0) {
    const ordered = [...cross].sort((a, b) => (
      a.fromPt.y - b.fromPt.y || a.toPt.y - b.toPt.y || (a.p.edge.id < b.p.edge.id ? -1 : a.p.edge.id > b.p.edge.id ? 1 : 0)
    ));
    if (N === 1) {
      const x = round1(rect.x + rect.w / 2);
      lanes.push(x);
      laneOf.set(routed.indexOf(ordered[0]), x);
    } else {
      const first = rect.x + inset;
      const last = rect.x + rect.w - inset;
      laneSpacing = (last - first) / (N - 1);
      ordered.forEach((r, i) => {
        const x = round1(first + i * laneSpacing);
        lanes.push(x);
        laneOf.set(routed.indexOf(r), x);
      });
    }
  }

  // --- ⑦ 逐条路由(喂 routeOrthogonal 的显式 via, 不改单边行为) -----------
  const routes: CorridorRoute[] = [];
  const routeDiags: CorridorDiagnostic[] = [];
  routed.forEach((r, i) => {
    const edge = r.p.edge;
    const lane = laneOf.get(i) ?? null;
    const fromPort = { side: r.p.fromSide, t: r.fromT };
    const toPort = { side: r.p.toSide, t: r.toT };
    let points: Pt[];
    let bends: number;
    if (r.straight) {
      const res = routeOrthogonal({ from: r.p.fromRect, fromPort, to: r.p.toRect, toPort });
      points = res.points.map((p) => ({ x: round1(p.x), y: round1(p.y) }));
      bends = res.bends;
    } else {
      const laneX = lane as number;
      const distFrom = Math.abs(laneX - r.fromPt.x);
      const distTo = Math.abs(laneX - r.toPt.x);
      // stub 不能越过 lane(否则 via 会先冲过 lane 再折回); 缺省仍取 route 的 18
      const stub = Math.min(ROUTE_STUB, distFrom, distTo);
      const res = routeOrthogonal({
        from: r.p.fromRect, fromPort, to: r.p.toRect, toPort,
        via: [{ x: laneX, y: r.fromPt.y }, { x: laneX, y: r.toPt.y }],
        stub,
      });
      points = res.points.map((p) => ({ x: round1(p.x), y: round1(p.y) }));
      bends = res.bends;
      if (res.viaInfeasible) {
        routeDiags.push({
          code: 'corridor_route_infeasible',
          message: `边 ${edge.id} 的走廊折点列不可行(routeOrthogonal 报 viaInfeasible) —— 检查卡片是否贴住走廊 / 端口是否越界`,
          corridor: corridorTag(corridor),
          edge: edge.id,
          needed: 0,
          available: 0,
          supportedFixes: [
            '检查 corridor 是否来自 layoutPanels 的 plan.corridors(别手改 rect)',
            '检查卡片是否压在走廊上 / 端口 t 是否落在 (0, 1)',
          ],
        });
      }
    }
    routes.push({
      id: edge.id, from: edge.from, to: edge.to,
      points, bends, straight: r.straight, lane,
      fromT: r.fromT, toT: r.toT,
      fromSide: r.p.fromSide, toSide: r.p.toSide,
      ...(edge.tone !== undefined ? { tone: edge.tone } : {}),
      ...(edge.dash !== undefined ? { dash: edge.dash } : {}),
    });
  });
  if (routeDiags.length) return { ok: false, plan: null, diagnostics: routeDiags };

  // --- ⑧ 标签落位(直线落走廊中轴; 竖段默认中点, 与其它标签冲突时在竖段内避让) ---
  const labelByIdx = new Map<number, SceneLabel>();
  const obstacleRects: Rect[] = [];
  // 直线标签位置固定, 先把它们全部落位(竖段标签避让时把直线标签当障碍)
  routed.forEach((r, i) => {
    const edge = r.p.edge;
    if (edge.label === undefined || !r.straight) return;
    const label = edgeLabel(
      { id: edge.id, points: routes[i].points, tone: edge.tone },
      edge.label,
      { at: { x: round1(rect.x + rect.w / 2), y: round1(r.fromPt.y) } },
    );
    labelByIdx.set(i, label);
    obstacleRects.push(labelRect(label));
  });
  // 竖段标签按 lane 从左到右(平手按 edge id 码点序)确定处理顺序, 前一条落位成为后一条的障碍
  const verticalOrder = routed
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !r.straight && r.p.edge.label !== undefined)
    .sort((a, b) => (laneOf.get(a.i) as number) - (laneOf.get(b.i) as number) || cmpId(a.r.p.edge.id, b.r.p.edge.id));
  const labelDiags: CorridorDiagnostic[] = [];
  for (const { r, i } of verticalOrder) {
    const edge = r.p.edge;
    if (edge.label === undefined) continue;
    const size = labelSize.get(i)!;
    const laneX = laneOf.get(i) as number;
    const pts = routes[i].points;
    // 实际竖段(取折点列 y, 已 round1); 跨行边折点列为 [端口, 上折点, 下折点, 端口]
    const segA = pts[1].y;
    const segB = pts[2].y;
    const segMinY = Math.min(segA, segB);
    const segMaxY = Math.max(segA, segB);
    const defaultY = round1((r.fromPt.y + r.toPt.y) / 2);
    const rotate = labelAngle([{ x: laneX, y: r.fromPt.y }, { x: laneX, y: r.toPt.y }]);
    const placed = placeVerticalLabel({
      x: laneX, segMinY, segMaxY, defaultY, size, rotate,
      obstacles: obstacleRects, clearance, corridorRect: rect,
    });
    if (!placed) {
      const segLen = round1(segMaxY - segMinY);
      const needed = round1(size.width + 2 * clearance);
      labelDiags.push({
        code: 'corridor_label_blocked',
        message: `边 ${edge.id} 的竖段标签 "${edge.label}" 在竖段 ${segLen}px 内找不到避开其它标签的落位(标签沿竖段占 ${round1(size.width)}px + 净空 ${clearance}px, 默认中点与直线标签 / 其它竖段标签冲突且上/下空段都放不下) —— 调大 panelGap / rowGap 拉长竖段或拉开 lane, 或精简标签文案`,
        corridor: corridorTag(corridor),
        edge: edge.id,
        needed,
        available: segLen,
        supportedFixes: [
          '把 panelGap / rowGap 调大(竖段更长、lane 间距更开)',
          `精简边 ${edge.id} 的标签文案(竖段上标签沿 y 占位 = 遮罩宽)`,
          '把标签挪到别的边 / 合并成一条主干边(拓扑决策)',
        ],
      });
      continue;
    }
    const label = edgeLabel(
      { id: edge.id, points: pts, tone: edge.tone },
      edge.label,
      { at: { x: laneX, y: placed.y }, rotate },
    );
    labelByIdx.set(i, label);
    obstacleRects.push(labelRect(label));
  }
  if (labelDiags.length) return { ok: false, plan: null, diagnostics: labelDiags };

  // 标签 / route 的 label 字段按入参边顺序组装(plan.labels 与带 label 的边同序)
  const labels: SceneLabel[] = [];
  routes.forEach((route, i) => {
    const label = labelByIdx.get(i);
    if (label) {
      route.label = label;
      labels.push(label);
    }
  });

  const plan: CorridorPlan = {
    corridor,
    routes,
    labels,
    lanes,
    inset: round1(inset),
    laneSpacing: round1(laneSpacing),
    laneStep: LANE_STEP_MIN,
  };
  return { ok: true, plan, diagnostics: [] };
}
