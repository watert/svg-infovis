// =====================================================================
// patterns/layered · buildLayeredScene: 分层架构(层框带)声明式 Spec → BuiltDiagram<LayeredPlan>
//
// 由来(docs/visual-patterns-roadmap.md §3.2 / Phase 4): `templates/layered.ts` 把分层骨架
// (盒宽反算 / 行内居中铺开 / 层距一维账本 / 层框派生或铺满 / 端口三护栏 / 走廊腰线分配)
// 收在模板层, 且不在包 `exports` 白名单里, 仓外只能手动拷模板改。本 Builder 把核心骨架落在
// `src/patterns/`(只引 `src/` 内部模块, 不反向 import 仓根 `templates/`), 统一吐
// `{ scene, options, plan }` —— 作者可拿 `plan` 的框 / 盒 / 端口面 / 腰线坐标二次叠加。
//
// 与 `templates/layered.ts` 的几何口径保持一致:
//   · 层序 = `layers` 数组序; 层内行序 = `rows` 数组序; 行内次序 = 行数组序(模板不猜层序)
//   · 端口选面三护栏不变: 仅相邻层竖直通道(上端在上层末行 ∧ 下端在下层首行/层框)自动选面;
//     同层 / 自环 / 跳层 / 非首末行边必须显式 `fromSide` / `toSide`; 显式永远赢
//   · `level` / `theme` 缺省 `'showcase'` / `THEMES.light`, `fit` 缺省 `true`(与原模板一致)
// 新增的 Builder 契约面:
//   · 共享 `DiagramChrome`: `title` / `sub` / `footer` 落为页眉页脚 `SceneText`(与 value-chain
//     同一套落位口径: 左对齐 margin, 与内容各留 BORDER_CLEARANCE), `maxWidth` 守自然导出宽预算
//   · 边支持可选 `via` 中间折点与 `fit` 覆盖; `options.title` 仍作 `aria-label`(与原模板一致)
// =====================================================================

import { ShapeInputError, assertFiniteNumber, assertOneOf, resolveKnobs } from '../guard.js';
import { TONES, type Tone, type Variant } from '../theme.js';
import { expandRect, rectBottom, round1, type Pt, type Rect } from '../geometry/vec.js';
import { bounds } from '../geometry/box.js';
import { packRow } from '../geometry/pack.js';
import { nodeFit, textFit, textNote, type NodeFitResult } from '../knives/fit.js';
import { solveAxis, type AxisConstraint } from '../knives/constraints.js';
import { LANE_STEP_MIN, assignLanes, type LanePlan } from '../knives/lanes.js';
import { laneSlot, routeOrthogonal, type RouteRequest } from '../knives/route.js';
import { BORDER_CLEARANCE } from '../knives/cluster.js';
import type { Scene, SceneEdge, SceneGroup, SceneLabel, SceneNode, SceneText } from '../knives/audit.js';
import type { ExportOptions } from '../export.js';
import { contentBounds, fitScene } from '../export.js';
import { fitGroupFrames } from '../scene.js';
import { groupLabelRect } from '../shapes/group.js';
import { edgeLabel } from '../shapes/edge.js';
import { HEADING_LAYOUT } from '../shapes/heading.js';
import { NODE_SHAPE_KINDS, type NodeShapeKind } from '../shapes/node.js';
import type { Side } from '../geometry/port.js';
import {
  readDiagramChrome, resolvePatternBase,
  type BuiltDiagram, type DiagramChrome,
} from './contract.js';

const SHAPE = 'buildLayeredScene';
/** 保留元素类型不丢成 any[] 的 Array.isArray 守卫(TS 内建守卫会把 readonly 数组收成 any[]) */
const isArr = (v: unknown): v is readonly unknown[] => Array.isArray(v);
const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];
const VARIANTS: readonly Variant[] = ['outline', 'tint', 'solid'];

/** 层框形态: `derived` = 成员并集 + pad(缺省) / `band` = 显式铺满全宽横带 */
export type LayeredFrameMode = 'derived' | 'band';

/** 选面依据(写进 `plan.edges`, 供二次叠加对账) */
export type LayeredSideBasis = 'explicit' | 'auto:adjacent-layer';

/** 节点声明: 盒宽由 `nodeFit` 反算, 盒高取全图统一值 `max(nodeH, 各节点 fit.h)` */
export type LayeredNodeSpec = {
  id: string;
  label: string;
  sub?: string;
  tone?: Tone;
  variant?: Variant;
  shape?: NodeShapeKind;
};

/** 一层(带): 层序 = 数组序, 层内行序 = `rows` 数组序, 行内列序 = 数组序 */
export type LayeredLayerSpec = {
  id: string;
  label: string;
  tone?: Tone;
  rows: readonly (readonly LayeredNodeSpec[])[];
};

/**
 * 跨层 / 层内边声明。`from` / `to` 可指**节点 id 或层 id**(指层 = 端口落在层框上, 且天然豁免
 * 该层框的横穿判据)。端口面不给时仅对相邻层竖直通道自动选面, 其余情形当场抛 `ShapeInputError`。
 */
export type LayeredEdgeSpec = {
  id?: string;
  from: string;
  to: string;
  label?: string;
  tone?: Tone;
  fromSide?: Side;
  toSide?: Side;
  fromT?: number;
  toT?: number;
  labelDy?: number;
  /** 作者给定的中间折点(交给 routeOrthogonal, 引擎不自动避障) */
  via?: readonly Pt[];
};

/** `buildLayeredScene` 入参: 分层带 + 边 + 版式旋钮 + 共享 chrome + 出口样式槽 */
export type LayeredSceneSpec = DiagramChrome & {
  layers: readonly LayeredLayerSpec[];
  edges?: readonly LayeredEdgeSpec[];
  frame?: LayeredFrameMode;
  nodeGapX?: number;
  nodeH?: number;
  rowGap?: number;
  layerPad?: number;
  layerGap?: number;
  laneGutter?: number;
  edgeStub?: number;
  margin?: number;
  /** 出口字体覆盖(与原模板一致进 `options.fontFamily`) */
  fontFamily?: string;
  /** 出口 `fit`(缺省 `true`, 与原模板一致; 可传 FitOptions 或 `false` 关闭) */
  fit?: ExportOptions['fit'];
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
};

export type LayeredLayerPlan = {
  id: string; label: string; top: number; frame: Rect; rows: number[]; members: string[];
};

export type LayeredGapPlan = {
  from: string; to: string; content: number; lanes: number; used: number; by: string[];
};

export type LayeredEdgePlan = {
  id: string;
  from: string;
  to: string;
  fromSide: Side;
  toSide: Side;
  fromBasis: LayeredSideBasis;
  toBasis: LayeredSideBasis;
  lane: number | null;
  points: Pt[];
  flags: string[];
};

export type LayeredChromePlan = {
  texts: SceneText[];
  headerRect: Rect | null;
  footerRect: Rect | null;
};

/** 分层骨架的全部几何读数(坐标与返回的 `scene` 同一坐标系, 供二次叠加) */
export type LayeredPlan = {
  layers: LayeredLayerPlan[];
  gaps: LayeredGapPlan[];
  corridors: number[];
  boxes: Record<string, Rect>;
  edges: LayeredEdgePlan[];
  lanes: LanePlan;
  boxH: number;
  contentWidth: number;
  width: number;
  height: number;
  maxWidth: number;
  chrome?: LayeredChromePlan;
};

/** 版式旋钮缺省表(与原 `LAYERED_DEFAULTS` 逐值同源; 键集即 `resolveKnobs` 可覆盖键集) */
export const LAYERED_SCENE_DEFAULTS = {
  nodeGapX: 56,
  nodeH: 0,
  rowGap: 56,
  layerPad: 40,
  layerGap: 96,
  laneGutter: 16,
  edgeStub: 18,
  margin: 40,
} as const;

// --- 主入口 -------------------------------------------------------------

/**
 * 分层架构场景 Builder: `{ layers, edges?, ...chrome }` → `{ scene, options, plan }`。
 * 坏 Spec(空层 / 空行 / 重名 id / 悬空引用 / 非正预算 / 超 maxWidth / 端口面不可自动)一律
 * 当场抛 `ShapeInputError`; 所有几何读数原样进 `plan` 供二次叠加。
 */
export function buildLayeredScene(spec: LayeredSceneSpec): BuiltDiagram<LayeredPlan> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError(SHAPE, 'spec', '不是对象', '入参是 { layers, edges?, ...chrome }');
  }
  const { level, theme, maxWidth } = resolvePatternBase(spec, SHAPE);
  const chrome = readDiagramChrome(spec, SHAPE);
  const { nodeGapX, nodeH, rowGap, layerPad, layerGap, laneGutter, edgeStub, margin } =
    resolveKnobs(SHAPE, LAYERED_SCENE_DEFAULTS, spec);

  const frameMode: LayeredFrameMode = spec.frame ?? 'derived';
  assertOneOf(SHAPE, 'frame', frameMode, ['derived', 'band'], '层框形态');
  if (spec.fontFamily !== undefined && typeof spec.fontFamily !== 'string') {
    throw new ShapeInputError(SHAPE, 'fontFamily', '不是字符串', 'fontFamily 给 CSS 字体族字符串; 不要就别传');
  }

  // ① 层 / 行 / 节点守卫: 层 id 与节点 id 共用一套命名空间(边两端都可能指它们)
  const layers = spec.layers;
  if (!isArr(layers) || layers.length === 0) {
    throw new ShapeInputError(SHAPE, 'layers', '不是非空数组', '至少一层; 层序是作者决策, Builder 不替你定');
  }
  const layerAt = new Map<string, number>();
  const nodeAt = new Map<string, { layer: number; row: number }>();
  const fitOf = new Map<string, NodeFitResult>();

  layers.forEach((l, i) => {
    const lw = `layers[${i}]`;
    if (!l || typeof l !== 'object' || Array.isArray(l)) {
      throw new ShapeInputError(SHAPE, lw, '不是对象', '每层给 { id, label, rows, tone? }');
    }
    if (typeof l.id !== 'string' || l.id.length === 0) {
      throw new ShapeInputError(SHAPE, `${lw}.id`, '缺失或不是非空字符串', 'id 是边引用这一层的唯一键');
    }
    if (layerAt.has(l.id) || nodeAt.has(l.id)) {
      throw new ShapeInputError(SHAPE, `${lw}.id`, `与前面的层 / 节点重名(${l.id})`, '层 id 与节点 id 共用一套命名空间, 必须唯一');
    }
    if (typeof l.label !== 'string' || l.label.length === 0) {
      throw new ShapeInputError(SHAPE, `${lw}.label`, '缺失或为空串', '层框要有可读的非空标题; 没有它这一带读不出是什么层');
    }
    assertOneOf(SHAPE, `${lw}.tone`, l.tone, TONES, '层框色调');
    if (!isArr(l.rows) || l.rows.length === 0) {
      throw new ShapeInputError(SHAPE, `${lw}.rows`, '不是非空数组(一行都没有)', '层里至少一行节点; 空的层框只剩一块区域与一个标题');
    }
    layerAt.set(l.id, i);
    l.rows.forEach((row, r) => {
      const rw = `${lw}.rows[${r}]`;
      if (!isArr(row) || row.length === 0) {
        throw new ShapeInputError(SHAPE, rw, '这一行没有节点(或不是数组)', '空行会让行序与 y 对不上; 不想要这一行就删掉它');
      }
      row.forEach((n, c) => {
        const nw = `${rw}[${c}]`;
        if (!n || typeof n !== 'object' || Array.isArray(n)) {
          throw new ShapeInputError(SHAPE, nw, '不是对象', '每个节点给 { id, label, sub?, tone?, variant?, shape? }');
        }
        if (typeof n.id !== 'string' || n.id.length === 0) {
          throw new ShapeInputError(SHAPE, `${nw}.id`, '缺失或不是非空字符串', 'id 是边引用节点的唯一键');
        }
        if (layerAt.has(n.id) || nodeAt.has(n.id)) {
          throw new ShapeInputError(SHAPE, `${nw}.id`, `与前面的节点 / 层重名(${n.id})`, '节点 id 必须唯一(且不与层 id 撞名)');
        }
        if (typeof n.label !== 'string' || n.label.length === 0) {
          throw new ShapeInputError(SHAPE, `${nw}.label`, '缺失或为空串', '盒里要有可读的非空标签; 空标签会上屏一块空白');
        }
        if (n.sub !== undefined && typeof n.sub !== 'string') {
          throw new ShapeInputError(SHAPE, `${nw}.sub`, '不是字符串', 'sub 是可选次标签文案');
        }
        assertOneOf(SHAPE, `${nw}.tone`, n.tone, TONES, '节点色调');
        assertOneOf(SHAPE, `${nw}.variant`, n.variant, VARIANTS, '节点变体');
        assertOneOf(SHAPE, `${nw}.shape`, n.shape, NODE_SHAPE_KINDS, '节点形状');
        nodeAt.set(n.id, { layer: i, row: r });
        fitOf.set(n.id, nodeFit({ label: n.label, sub: n.sub, level, shape: n.shape }));
      });
    });
  });

  const layerOf = (id: string): number | undefined => layerAt.get(id) ?? nodeAt.get(id)?.layer;
  const isLayerId = (id: string): boolean => layerAt.has(id);

  const edgesIn = spec.edges ?? [];
  if (!isArr(edgesIn)) {
    throw new ShapeInputError(SHAPE, 'edges', '不是数组', 'edges 是边声明数组; 不要跨层连线就省略或给 []');
  }
  edgesIn.forEach((e, i) => {
    const ew = `edges[${i}]`;
    if (!e || typeof e !== 'object' || Array.isArray(e)) {
      throw new ShapeInputError(SHAPE, ew, '不是对象', '每条边给 { from, to, fromSide?, toSide?, label?, tone?, ... }');
    }
    for (const k of ['from', 'to'] as const) {
      const id = e[k];
      if (typeof id !== 'string' || layerOf(id) === undefined) {
        throw new ShapeInputError(
          SHAPE, `${ew}.${k}`, `不是任何节点 / 层的 id(${String(id)})`,
          `已知层: ${layers.map((l) => l.id).join(' / ')}; 已知节点: ${[...nodeAt.keys()].join(' / ')}`,
        );
      }
    }
    for (const k of ['fromSide', 'toSide'] as const) assertOneOf(SHAPE, `${ew}.${k}`, e[k], SIDES, '端口面');
    for (const k of ['fromT', 'toT'] as const) {
      const v = e[k];
      if (v === undefined) continue;
      assertFiniteNumber(SHAPE, `${ew}.${k}`, v, '面上的位置是 0~1 的比例');
      if (v < 0 || v > 1) {
        throw new ShapeInputError(SHAPE, `${ew}.${k}`, `不在 [0, 1] 里(${v})`, '面上的位置是 0~1 的比例(0 = 面的起点侧, 1 = 终点侧)');
      }
    }
    if (e.labelDy !== undefined) assertFiniteNumber(SHAPE, `${ew}.labelDy`, e.labelDy, '边标签法向偏移(px)');
    assertOneOf(SHAPE, `${ew}.tone`, e.tone, TONES, '边色调');
    if (e.id !== undefined && (typeof e.id !== 'string' || e.id.length === 0)) {
      throw new ShapeInputError(SHAPE, `${ew}.id`, '是空串或非字符串', '边 id 要么不给(自动 e0/e1…), 要么给全图唯一非空串');
    }
    if (e.label !== undefined && typeof e.label !== 'string') {
      throw new ShapeInputError(SHAPE, `${ew}.label`, '不是字符串', '边标签给非空文案');
    }
    if (e.via !== undefined && !isArr(e.via)) {
      throw new ShapeInputError(SHAPE, `${ew}.via`, '不是折点数组', 'via 是中间折点 { x, y }[]');
    }
  });

  // 端口选面三护栏: 只有相邻层之间的竖直通道(上端末行 ∧ 下端首行/层框)才自动选面, 显式永远赢
  const whyCannotAuto = (e: LayeredEdgeSpec): string => {
    const li = layerOf(e.from) as number;
    const lj = layerOf(e.to) as number;
    if (li === lj) return e.from === e.to ? '是自环(两端同一个节点): 环的走法完全由你定' : '两端在同一层: 同层边的路线是决策';
    if (Math.abs(li - lj) > 1) return `隔着 ${Math.abs(li - lj) - 1} 层(不是相邻层): 绕开中间那层的走法是决策`;
    const upper = Math.min(li, lj);
    const upId = li < lj ? e.from : e.to;
    const downId = li < lj ? e.to : e.from;
    if (!isLayerId(upId) && nodeAt.get(upId)?.row !== layers[upper].rows.length - 1) {
      return `的上端 ${upId} 不在上层末行(它下面还有别的行, 竖直下去会穿过它们)`;
    }
    if (!isLayerId(downId) && nodeAt.get(downId)?.row !== 0) {
      return `的下端 ${downId} 不在下层首行(竖直下来会先穿过它上面那几行)`;
    }
    return '';
  };
  const basisOf = (e: LayeredEdgeSpec, i: number, end: 'from' | 'to'): { side: Side; basis: LayeredSideBasis } => {
    const explicit = end === 'from' ? e.fromSide : e.toSide;
    if (explicit) return { side: explicit, basis: 'explicit' };
    const why = whyCannotAuto(e);
    if (why) {
      throw new ShapeInputError(
        SHAPE, `edges[${i}].${end}Side`, `没给, 而这条边(${e.from} → ${e.to})${why}`,
        '自动选面只对**相邻层之间的竖直边**成立(上端在上层末行 ∧ 下端在下层首行 / 或那一端就是层框): '
        + `其余情形请显式写 ${end}Side(${SIDES.join(' / ')}), 需要时连同 ${end}T 或 via 一起给`,
      );
    }
    const fromUpper = (layerOf(e.from) as number) < (layerOf(e.to) as number);
    return { side: end === 'from' ? (fromUpper ? 'bottom' : 'top') : (fromUpper ? 'top' : 'bottom'), basis: 'auto:adjacent-layer' };
  };

  // ② chrome 文案量宽(textFit 与 textNote 同源): 决定页眉顶起的内容起点与自然宽预算
  type ChromeEntry = { part: 'title' | 'sub' | 'footer'; index: number | null; content: string; fontSize?: number; weight?: number };
  const entries: ChromeEntry[] = [];
  if (chrome) {
    entries.push({ part: 'title', index: null, content: chrome.title, fontSize: HEADING_LAYOUT.title.fontSize, weight: HEADING_LAYOUT.title.weight });
    if (chrome.sub !== null) entries.push({ part: 'sub', index: null, content: chrome.sub, fontSize: HEADING_LAYOUT.sub.fontSize, weight: HEADING_LAYOUT.sub.weight });
    chrome.footers.forEach((content, i) => entries.push({ part: 'footer', index: i, content }));
  }
  const measured = entries.map((entry) => ({
    entry,
    fit: textFit({
      content: entry.content, anchor: 'start',
      ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}),
      ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
    }),
  }));
  const noteAt = (m: (typeof measured)[number], id: string, top: number): SceneText => textNote({
    id, content: m.entry.content, anchor: 'start',
    ...(m.entry.fontSize !== undefined ? { fontSize: m.entry.fontSize } : {}),
    ...(m.entry.weight !== undefined ? { weight: m.entry.weight } : {}),
    at: { x: margin, y: round1(top + m.fit.h / 2) },
  });

  const headerMeasured = measured.filter((m) => m.entry.part !== 'footer');
  const footerMeasured = measured.filter((m) => m.entry.part === 'footer');
  const headerNotes: SceneText[] = [];
  let headerRect: Rect | null = null;
  let contentTop = margin;
  if (headerMeasured.length) {
    const rects: Rect[] = [];
    let cursorY = margin;
    for (const m of headerMeasured) {
      const note = noteAt(m, `layered-chrome-${m.entry.part}`, cursorY);
      headerNotes.push(note);
      rects.push(note.rect);
      cursorY += m.fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = bounds(rects);
    if (headerRect) contentTop = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }

  // ③ 盒尺寸 + 横轴居中铺开: 行自然宽最宽者定内容宽, 所有行骑同一中轴
  const boxH = Math.max(nodeH, ...[...fitOf.values()].map((f) => f.h));
  const boxOf = (id: string): NodeFitResult => fitOf.get(id) as NodeFitResult;
  const rowWidth = (row: readonly LayeredNodeSpec[]): number =>
    (packRow({ items: row.map((n) => ({ w: boxOf(n.id).w, h: boxH })), gap: nodeGapX, x0: 0, y: 0 }).bounds as Rect).w;
  const layerRowW = layers.map((l) => l.rows.map(rowWidth));
  const contentW = Math.max(...layerRowW.flat());
  const maxChromeW = measured.length ? Math.max(...measured.map((m) => m.fit.w)) : 0;
  const spanW = Math.max(contentW, maxChromeW);
  const centerX = margin + spanW / 2;

  // ④ 层距: 内容高(含双侧 pad + layerGap)与走廊腰线条数两条需求竞争, 交给 solveAxis 解
  const contentH = layers.map((l) => l.rows.length * boxH + (l.rows.length - 1) * rowGap);
  const crossings = layers.map(() => 0);
  for (const e of edgesIn) {
    const li = layerOf(e.from) as number;
    const lj = layerOf(e.to) as number;
    if (Math.abs(li - lj) === 1) crossings[Math.min(li, lj)] += 1;
  }
  const constraints: AxisConstraint[] = [];
  const gaps: LayeredPlan['gaps'] = [];
  for (let i = 0; i < layers.length - 1; i++) {
    const base = contentH[i] + 2 * layerPad;
    const k = crossings[i];
    const content = Math.ceil(base + layerGap);
    const lanes = Math.ceil(base + (k === 0 ? 0 : (k - 1) * LANE_STEP_MIN + 2 * laneGutter));
    constraints.push({ from: i, to: i + 1, minimum: content, contributor: `content:${layers[i].id}` });
    if (lanes > content) constraints.push({ from: i, to: i + 1, minimum: lanes, contributor: `lanes:${layers[i].id}→${layers[i + 1].id}` });
    gaps.push({ from: layers[i].id, to: layers[i + 1].id, content, lanes, used: 0, by: [] });
  }
  const axis = solveAxis({ count: layers.length, origin: round1(contentTop + layerPad), constraints });
  const tops = axis.positions;
  gaps.forEach((g, i) => { g.used = axis.gaps[i]; g.by = axis.attribution[i]?.by ?? []; });

  // ⑤ 行位 + 节点盒
  const nodes: SceneNode[] = [];
  const rowYs: number[][] = [];
  const boxes = new Map<string, Rect>();
  layers.forEach((l, i) => {
    const ys = l.rows.map((_, r) => round1(tops[i] + r * (boxH + rowGap)));
    rowYs.push(ys);
    l.rows.forEach((row, r) => {
      const packed = packRow({
        items: row.map((n) => ({ w: boxOf(n.id).w, h: boxH })),
        gap: nodeGapX,
        x0: round1(centerX - layerRowW[i][r] / 2),
        y: ys[r],
        align: 'start',
      });
      row.forEach((n, c) => {
        const rect = packed.rects[c];
        boxes.set(n.id, rect);
        nodes.push({ id: n.id, rect, label: n.label, sub: n.sub, tone: n.tone, variant: n.variant, shape: n.shape });
      });
    });
  });

  // ⑥ 层框: derived 派生 / band 显式铺满 + 框内标题尺寸守卫
  const groups: SceneGroup[] = layers.map((l, i) => ({
    id: l.id,
    label: l.label,
    tone: l.tone,
    contains: l.rows.flatMap((row) => row.map((n) => n.id)),
    labelPlacement: 'inner',
    rect: frameMode === 'derived'
      ? { x: 0, y: 0, w: 0, h: 0 }
      : expandRect({ x: centerX - spanW / 2, y: tops[i], w: spanW, h: contentH[i] }, layerPad),
    ...(frameMode === 'band' ? { frame: 'declared' as const } : {}),
  }));
  const scaffold: Scene = { width: 0, height: 0, nodes, edges: [], groups };
  const framed = frameMode === 'derived' ? fitGroupFrames(scaffold, { pad: layerPad }).scene : scaffold;
  const frames = new Map<string, Rect>();
  for (const g of framed.groups ?? []) {
    if (g.rect.w <= 0 || g.rect.h <= 0) {
      throw new ShapeInputError(SHAPE, `layers.${g.id}`, '派生不出层框(宽或高 ≤ 0)', '成员盒缺失才会这样; 请检查节点声明');
    }
    frames.set(g.id, g.rect);
  }
  layers.forEach((l, li) => {
    const rect = frames.get(l.id) as Rect;
    const box = groupLabelRect({ ...rect, label: l.label, labelPlacement: 'inner' });
    if (!box) return;
    const padNeed = Math.ceil(box.y + box.h) - rect.y;
    if (layerPad < padNeed) {
      throw new ShapeInputError(
        SHAPE, 'layerPad', `${layerPad} 装不下框内标题(${l.id} 的标题盒底边在框顶 + ${padNeed}px)`,
        `把 layerPad 调到 ≥ ${padNeed}px(缺省 ${LAYERED_SCENE_DEFAULTS.layerPad} 另留了节点净空); 或把层框标题改短`,
      );
    }
    if (box.x + box.w > rect.x + rect.w) {
      throw new ShapeInputError(
        SHAPE, `layers[${li}].label`, `比这一层的框还宽(${round1(box.x + box.w - rect.x - rect.w)}px 溢出)`,
        '层框宽度由成员盒反算 —— 标题比内容还长就装不下: 把标题改短, 或给这一层更多 / 更宽的成员',
      );
    }
  });

  // ⑦ 边: 端口 → routeOrthogonal → 走廊腰线(assignLanes)
  const requests: RouteRequest[] = [];
  const chosen = edgesIn.map((e, i) => {
    const from = basisOf(e, i, 'from');
    const to = basisOf(e, i, 'to');
    return { id: e.id ?? `e${i}`, fromSide: from.side, toSide: to.side, fromBasis: from.basis, toBasis: to.basis, edge: e };
  });
  const edgeIds = new Set<string>();
  chosen.forEach((c, i) => {
    if (edgeIds.has(c.id)) {
      throw new ShapeInputError(SHAPE, `edges[${i}].id`, `边 id 重名(${c.id})`, '边 id 全图唯一(缺省自动给 e0/e1…, 显式给 id 时也别与缺省撞名)');
    }
    edgeIds.add(c.id);
    const fromRect = boxes.get(c.edge.from) ?? frames.get(c.edge.from) as Rect;
    const toRect = boxes.get(c.edge.to) ?? frames.get(c.edge.to) as Rect;
    requests.push({
      from: fromRect, fromPort: { side: c.fromSide, t: c.edge.fromT },
      to: toRect, toPort: { side: c.toSide, t: c.edge.toT },
      stub: edgeStub,
      ...(c.edge.via?.length ? { via: [...c.edge.via] } : {}),
    });
  });
  const laneReady = requests.map((r) => {
    const s = laneSlot(r);
    return s !== null && s.span[0] !== s.span[1] && Number.isFinite(s.hi - s.lo) && s.hi - s.lo >= LANE_STEP_MIN;
  });
  const laneTargets = laneReady.map((ok, i) => (ok ? i : -1)).filter((i) => i >= 0);
  const assigned = assignLanes(laneTargets.map((i) => requests[i]));
  const laneAt = new Map<number, number>();
  laneTargets.forEach((gi, k) => {
    laneAt.set(gi, k);
    const v = assigned.plan.lanes[k];
    if (v !== null) requests[gi] = { ...requests[gi], lane: v };
  });

  const sceneEdges: SceneEdge[] = [];
  const sceneLabels: SceneLabel[] = [];
  const edgePlan: LayeredEdgePlan[] = chosen.map((c, i) => {
    const r = routeOrthogonal(requests[i]);
    sceneEdges.push({ id: c.id, from: c.edge.from, to: c.edge.to, points: r.points, label: c.edge.label, tone: c.edge.tone });
    if (c.edge.label) sceneLabels.push(edgeLabel({ id: c.id, points: r.points, tone: c.edge.tone }, c.edge.label, { dy: c.edge.labelDy ?? 0 }));
    const flags: string[] = [];
    if (r.laneProjected) flags.push('laneProjected');
    if (r.laneInfeasible) flags.push('laneInfeasible');
    if (r.laneIgnored) flags.push('laneIgnored');
    if (r.viaInfeasible) flags.push('viaInfeasible');
    return {
      id: c.id, from: c.edge.from, to: c.edge.to,
      fromSide: c.fromSide, toSide: c.toSide, fromBasis: c.fromBasis, toBasis: c.toBasis,
      lane: laneAt.has(i) ? assigned.plan.lanes[laneAt.get(i) as number] : null,
      points: r.points, flags,
    };
  });

  // ⑧ 页脚 + 画布: 页脚放在主体内容并集下方 BORDER_CLEARANCE 处, 画布读数走 contentBounds
  const preFooter: Scene = { width: 0, height: 0, nodes, edges: sceneEdges, labels: sceneLabels, groups: framed.groups };
  const footerNotes: SceneText[] = [];
  let footerRect: Rect | null = null;
  if (footerMeasured.length) {
    const bodyCb = contentBounds(preFooter);
    const bodyBottom = bodyCb ? bodyCb.y + bodyCb.h : contentTop;
    const rects: Rect[] = [];
    let fy = round1(bodyBottom + BORDER_CLEARANCE);
    footerMeasured.forEach((m) => {
      const note = noteAt(m, `layered-chrome-footer-${m.entry.index ?? 0}`, fy);
      footerNotes.push(note);
      rects.push(note.rect);
      fy += m.fit.h + HEADING_LAYOUT.rowGap;
    });
    footerRect = bounds(rects);
  }
  const texts: SceneText[] = [...headerNotes, ...footerNotes];
  const baseScene: Scene = {
    ...preFooter,
    ...(texts.length ? { texts } : {}),
  };
  const cb = contentBounds(baseScene);
  const width = cb ? Math.round(cb.x + cb.w + margin) : Math.round(margin * 2);
  const height = cb ? Math.round(cb.y + cb.h + margin) : Math.round(margin * 2);
  const scene: Scene = { ...baseScene, width, height };

  // 自然导出宽预算守卫: fit 开启时即 fitScene 后的真实画布宽(与导出 SVG width 一致)
  const fitOpt = spec.fit ?? true;
  const naturalW = fitOpt ? fitScene(scene, typeof fitOpt === 'object' ? fitOpt : {}).width : scene.width;
  if (naturalW > maxWidth + 1e-9) {
    throw new ShapeInputError(
      SHAPE, 'maxWidth',
      `自然画布宽 ${round1(naturalW)}px(内容宽 ${round1(contentW)} + 两侧留白)超出 maxWidth 预算 ${maxWidth}px 共 ${round1(naturalW - maxWidth)}px`,
      `缩短节点 / 页眉页脚文案, 减小 nodeGapX, 或减少单行节点数; 或把 maxWidth 提到至少 ${Math.ceil(naturalW)}px`,
    );
  }

  const plan: LayeredPlan = {
    layers: layers.map((l, i) => ({
      id: l.id, label: l.label, top: tops[i], frame: frames.get(l.id) as Rect,
      rows: rowYs[i], members: l.rows.flatMap((row) => row.map((n) => n.id)),
    })),
    gaps,
    corridors: layers.slice(0, -1).map((l, i) =>
      round1((frames.get(layers[i + 1].id) as Rect).y - rectBottom(frames.get(l.id) as Rect))),
    boxes: Object.fromEntries(boxes),
    edges: edgePlan,
    lanes: assigned.plan,
    boxH,
    contentWidth: contentW,
    width,
    height,
    maxWidth,
    ...(chrome ? { chrome: { texts: texts.slice(), headerRect, footerRect } } : {}),
  };
  const options: ExportOptions = {
    level,
    theme,
    fit: fitOpt,
    title: spec.title,
    fontFamily: spec.fontFamily,
    nodeStyles: spec.nodeStyles,
    groupStyles: spec.groupStyles,
    edgeStyles: spec.edgeStyles,
  };
  return { scene, options, plan };
}
