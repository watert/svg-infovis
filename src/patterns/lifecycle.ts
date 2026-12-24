// =====================================================================
// patterns/lifecycle · buildLifecycleScene(存量生命周期 / 阶段带骨架的 `./patterns` 收口)
//
// 形态: 自上而下若干**阶段带**(`bands`, 数组序 = 行序) + 共享列空间的状态盒(`states`,
// `band` + `col` + 带内 `row`) + 迁移边(`transitions`, 折点按拓扑族解算, 显式 `via` 永远赢)。
// 输出统一 `{ scene, options, plan }`(`BuiltDiagram`), 供二次叠加或直传 `exportScene` / `runScene`。
//
// 为什么不从 `templates/lifecycle.ts` import: `src/` 不反向依赖仓根 `templates/`(模板还带 `node:fs`
// 与 runner 出口)。本文件把同一套 `solveAxis` 横纵账本 / 走廊族 / 分隔线与左侧标签槽 / 回流竖走廊
// 原生于 `src/` 内部实现, 无 chrome 文案时与模板 `buildLifecycle` 的 `scene` 逐字段一致;
// `level` 缺省 `showcase`、`options.fit` 缺省 `true` 与模板一致。
//
// 已知口径(与模板同):
//   · 段带分隔线是版式基准线(`SceneEdge.noCheck` 豁免版式审读, 但密度 `long_edge` 仍可能给
//     横幅分隔线发 warning —— 这是设计使然的白名单, 不是版式事故); 段带不画成 ownership 组框。
//   · 图例是调用方义务: Builder 只给 `plan.legendAnchor`, 可用返回的 `scene` 继续叠加图例节点。
// =====================================================================

import { ShapeInputError, assertOneOf, resolveKnobs } from '../guard.js';
import { TONES, type Theme, type Tone, type Variant } from '../theme.js';
import { type Pt, type Rect, mid, round1 } from '../geometry/vec.js';
import { bounds, rectFace } from '../geometry/box.js';
import { nodeFit, textFit, textNote } from '../knives/fit.js';
import { solveAxis, type AxisConstraint } from '../knives/constraints.js';
import { BORDER_CLEARANCE } from '../knives/cluster.js';
import { HEADING_LAYOUT } from '../shapes/heading.js';
import { edgeLabel, labelBoxSize, type EdgeProps } from '../shapes/edge.js';
import type { Side } from '../geometry/port.js';
import type { ExportOptions } from '../export.js';
import type { Scene, SceneEdge, SceneLabel, SceneNode, SceneText } from '../knives/audit.js';
import {
  readDiagramChrome, resolvePatternBase,
  type BuiltDiagram, type DiagramChrome,
} from './contract.js';

// --- 契约类型 -------------------------------------------------------------

export type LifecycleSide = Side;

export type LifecycleBandSpec = {
  id: string;
  label: string;
  /** 可见跨度左端列号(含); 缺省 = 该带成员最小列号 */
  from?: number;
  /** 可见跨度右端列号(含); 缺省 = 该带成员最大列号 */
  to?: number;
  /** 可见跨度下限(px): 转成一条跨格约束喂列距账本, 沿途列距按累积被顶开 */
  spanMin?: number;
  tone?: Tone;
};

export type LifecycleStateSpec = {
  id: string;
  label: string;
  sub?: string;
  /** 所属段带 id */
  band: string;
  /** 共享列空间列号(全图同一列号 = 同一列心) */
  col: number;
  /** 带内子行号(缺省 0); 同一 (band, col, row) 只能有一个状态 */
  row?: number;
  tone?: Tone;
  variant?: Variant;
  radius?: number;
  /** 视觉主角: 缺省色块给 `tint`, 只有 `focus: true` 且未给 `variant` 时给 `solid` */
  focus?: boolean;
};

export type LifecycleTransitionSpec = {
  id?: string;
  from: string;
  to: string;
  label?: string;
  tone?: Tone;
  /** 显式折点(绝对坐标): 给了折点串就按声明走, 不静默改写 */
  via?: readonly Pt[];
  fromSide?: Side;
  toSide?: Side;
};

export type LifecycleSceneSpec = DiagramChrome & {
  bands: readonly LifecycleBandSpec[];
  states: readonly LifecycleStateSpec[];
  transitions: readonly LifecycleTransitionSpec[];
  colGapMin?: number;
  boxGap?: number;
  rowGap?: number;
  bandGap?: number;
  bandPad?: number;
  bandLabelGap?: number;
  ruleRaise?: number;
  bandLabelRaise?: number;
  labelGap?: number;
  laneStep?: number;
  railClear?: number;
  corridorClear?: number;
  legendLead?: number;
  legendReserve?: number;
  margin?: number;
  /** 出口 `fit`(缺省 `true`, 与模板一致; 传 `false` 关闭) */
  fit?: ExportOptions['fit'];
  fontFamily?: string;
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
};

export const LIFECYCLE_DEFAULTS = {
  colGapMin: 200,
  boxGap: 24,
  rowGap: 28,
  bandGap: 104,
  bandPad: 16,
  bandLabelGap: 12,
  ruleRaise: 40,
  bandLabelRaise: 22,
  labelGap: 12,
  laneStep: 14,
  railClear: 16,
  corridorClear: 40,
  legendLead: 48,
  legendReserve: 0,
  margin: 40,
} as const;

/** 迁移走的走廊族 */
export type LifecycleRouteFamily = 'same-col' | 'chain' | 'down' | 'back' | 'via';

export type LifecycleChromePlan = {
  texts: SceneText[];
  headerRect: Rect | null;
  footerRect: Rect | null;
};

export type LifecyclePlan = {
  /** 共享列空间的列心 x(下标 = 列号) */
  columns: number[];
  gaps: number[];
  needs: Array<{ index: number; box: number; used: number; by: string[] }>;
  yNeeds: Array<{ index: number; content: number; used: number; by: string[] }>;
  /** 状态盒矩形(键 = state id) */
  boxes: Record<string, Rect>;
  bands: Array<{
    id: string; from: number; to: number; declared: number; span: number;
    rule: { x: number; y: number; w: number };
    label: Rect;
  }>;
  routes: Array<{
    id: string; from: string; to: string; family: LifecycleRouteFamily;
    corridor: string; points: Pt[];
    declarative: boolean;
  }>;
  /** 调用方自绘图例的起点(图例由调用方叠加) */
  legendAnchor: { x: number; y: number };
  width: number;
  height: number;
  chrome?: LifecycleChromePlan;
};

// --- 内部守卫与缺省样式 ----------------------------------------------------

const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];
const VARIANTS: readonly Variant[] = ['outline', 'tint', 'solid'];

/** 段带标签字号(量尺寸与上屏共用) */
const BAND_LABEL_SIZE = 11;

const readTone = (v: unknown, field: string): Tone | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(TONES as readonly string[]).includes(v)) {
    throw new ShapeInputError('buildLifecycleScene', field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `tone 只认 ${TONES.join(' / ')}`);
  }
  return v as Tone;
};

const readVariant = (v: unknown, field: string): Variant | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(VARIANTS as readonly string[]).includes(v)) {
    throw new ShapeInputError('buildLifecycleScene', field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `variant 只认 ${VARIANTS.join(' / ')}`);
  }
  return v as Variant;
};

const readSide = (v: unknown, field: string): Side | undefined => {
  if (v === undefined) return undefined;
  assertOneOf('buildLifecycleScene', field, v, SIDES);
  return v as Side;
};

/** 段带分隔线缺省样式(进 `edgeStyles`, 调用方覆盖优先) */
export const lifecycleBandRuleStyle = (theme: Theme): Omit<EdgeProps, 'points'> =>
  ({ dash: '2 6', width: 1, color: theme.groupStroke, start: 'none', end: 'none' });

type ChromeEntry = { part: 'title' | 'sub' | 'footer'; index: number | null; content: string; fontSize?: number; weight?: number };

const chromeEntriesOf = (chrome: ReturnType<typeof readDiagramChrome>): ChromeEntry[] => {
  if (!chrome) return [];
  const out: ChromeEntry[] = [{
    part: 'title', index: null, content: chrome.title,
    fontSize: HEADING_LAYOUT.title.fontSize, weight: HEADING_LAYOUT.title.weight,
  }];
  if (chrome.sub !== null) {
    out.push({
      part: 'sub', index: null, content: chrome.sub,
      fontSize: HEADING_LAYOUT.sub.fontSize, weight: HEADING_LAYOUT.sub.weight,
    });
  }
  chrome.footers.forEach((content, i) => {
    out.push({ part: 'footer', index: i, content });
  });
  return out;
};

const boundsOfRects = (rects: readonly Rect[]): Rect => ({
  x: round1(Math.min(...rects.map((r) => r.x))),
  y: round1(Math.min(...rects.map((r) => r.y))),
  w: round1(Math.max(...rects.map((r) => r.x + r.w)) - Math.min(...rects.map((r) => r.x))),
  h: round1(Math.max(...rects.map((r) => r.y + r.h)) - Math.min(...rects.map((r) => r.y))),
});

// --- 主入口 ---------------------------------------------------------------

/**
 * 生命周期 / 阶段带场景 Builder: `{ bands, states, transitions, ...chrome }` → `{ scene, options, plan }`。
 * `level` 缺省 `showcase`、`fit` 缺省 `true`; `maxWidth` 传了才卡自然画布宽预算。
 */
export function buildLifecycleScene(spec: LifecycleSceneSpec): BuiltDiagram<LifecyclePlan> {
  const SHAPE = 'buildLifecycleScene';
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError(SHAPE, 'spec', '不是对象', '入参是 { bands, states, transitions, ...chrome }');
  }
  const { level, theme } = resolvePatternBase(spec, SHAPE);
  const chrome = readDiagramChrome(spec, SHAPE);
  const {
    colGapMin, boxGap, rowGap, bandGap, bandPad, bandLabelGap, ruleRaise, bandLabelRaise,
    labelGap, laneStep, railClear, corridorClear, legendLead, legendReserve, margin,
  } = resolveKnobs(SHAPE, LIFECYCLE_DEFAULTS, spec);

  const bands = spec.bands;
  if (!Array.isArray(bands) || bands.length === 0) {
    throw new ShapeInputError(SHAPE, 'bands', '是空数组或不是数组', '至少一段; 段序 = 数组序');
  }
  const bandIdx = new Map<string, number>();
  bands.forEach((b, i) => {
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || b.id.length === 0) {
      throw new ShapeInputError(SHAPE, `bands[${i}].id`, '缺失或空串', 'id 是状态引用段带的唯一键');
    }
    if (typeof b.label !== 'string' || b.label.length === 0) throw new ShapeInputError(SHAPE, `bands[${i}].label`, '缺失或空串', '段带要有一行可读标签');
    if (bandIdx.has(b.id)) throw new ShapeInputError(SHAPE, `bands[${i}].id`, `与前面的段带重名(${b.id})`, '段带 id 必须唯一');
    if (b.spanMin !== undefined && (!Number.isFinite(b.spanMin) || b.spanMin < 0)) {
      throw new ShapeInputError(SHAPE, `bands[${i}].spanMin`, `不是 ≥0 的有限数(${String(b.spanMin)})`, 'spanMin 是这段声明至少多宽(px); 不想要就删掉');
    }
    readTone(b.tone, `bands[${i}].tone`);
    bandIdx.set(b.id, i);
  });

  const states = spec.states;
  if (!Array.isArray(states) || states.length === 0) {
    throw new ShapeInputError(SHAPE, 'states', '是空数组或不是数组', '至少一个状态; 成员是作者决策');
  }
  const stateById = new Map<string, LifecycleStateSpec>();
  states.forEach((s, i) => {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || s.id.length === 0) {
      throw new ShapeInputError(SHAPE, `states[${i}].id`, '缺失或空串', 'id 是迁移引用状态的唯一键');
    }
    if (typeof s.label !== 'string' || s.label.length === 0) throw new ShapeInputError(SHAPE, `states[${i}].label`, '缺失或空串', '状态盒要有可读标签');
    if (s.sub !== undefined && (typeof s.sub !== 'string' || s.sub.length === 0)) {
      throw new ShapeInputError(SHAPE, `states[${i}].sub`, '是空串或不是字符串', '次标签可选; 不要就别给, 给了就得是非空文案');
    }
    if (stateById.has(s.id)) throw new ShapeInputError(SHAPE, `states[${i}].id`, `与前面的状态重名(${s.id})`, '状态 id 必须唯一');
    if (!bandIdx.has(s.band)) {
      throw new ShapeInputError(SHAPE, `states[${i}].band`, `不是任何段带 id(${String(s.band)})`, `已知段带: ${bands.map((b) => b.id).join(' / ')}`);
    }
    if (!Number.isInteger(s.col) || s.col < 0) {
      throw new ShapeInputError(SHAPE, `states[${i}].col`, `不是 ≥0 的整数(${String(s.col)})`, '列号是共享列空间的下标');
    }
    if (s.row !== undefined && (!Number.isInteger(s.row) || s.row < 0)) {
      throw new ShapeInputError(SHAPE, `states[${i}].row`, `不是 ≥0 的整数(${String(s.row)})`, '带内第几行; 缺省 0');
    }
    if (s.radius !== undefined && (!Number.isFinite(s.radius) || s.radius < 0)) {
      throw new ShapeInputError(SHAPE, `states[${i}].radius`, `不是 ≥0 的有限数(${String(s.radius)})`, 'radius 是圆角半径(px), 非负');
    }
    readTone(s.tone, `states[${i}].tone`);
    readVariant(s.variant, `states[${i}].variant`);
    stateById.set(s.id, s);
  });

  const cell = new Map<string, string>();
  states.forEach((s, i) => {
    const key = `${s.band}#${s.col}#${s.row ?? 0}`;
    const prev = cell.get(key);
    if (prev) {
      throw new ShapeInputError(SHAPE, `states[${i}].id`, `${s.id} 与 ${prev} 挤在同一格(带 ${s.band} / 列 ${s.col} / 行 ${s.row ?? 0})`, '一格只放一个盒; 想并排换列, 想上下换行');
    }
    cell.set(key, s.id);
  });

  const nCols = Math.max(...states.map((s) => s.col)) + 1;
  const bandSpan = bands.map((b, k) => {
    const members = states.filter((s) => s.band === b.id);
    if (!members.length && (b.from === undefined || b.to === undefined)) {
      throw new ShapeInputError(SHAPE, `bands[${k}].from`, '本带没有任何成员, 又没声明跨列区间', `要么放状态进 ${b.id}, 要么把 from/to 写全`);
    }
    const lo = members.length ? Math.min(...members.map((s) => s.col)) : (b.from as number);
    const hi = members.length ? Math.max(...members.map((s) => s.col)) : (b.to as number);
    const from = b.from ?? lo;
    const to = b.to ?? hi;
    for (const [key, v] of [['from', from], ['to', to]] as const) {
      if (!Number.isInteger(v) || v < 0) {
        throw new ShapeInputError(SHAPE, `bands[${k}].${key}`, `不是 ≥0 的整数(${String(v)})`, '跨列声明是列号区间(含两端)');
      }
    }
    if (to < from) {
      throw new ShapeInputError(SHAPE, `bands[${k}].to`, `小于 from(${from} > ${to})`, '区间按列号给(左小右大); Builder 不替你交换');
    }
    const outside = members.filter((s) => s.col < from || s.col > to).map((s) => s.id);
    if (outside.length) {
      throw new ShapeInputError(SHAPE, `bands[${k}].from`, `声明的跨度 [${from}, ${to}] 装不下成员 ${outside.join(' / ')}`, `${b.id} 成员实际落在列 [${lo}, ${hi}]`);
    }
    return { id: b.id, from, to };
  });

  const transitions = spec.transitions;
  if (!Array.isArray(transitions)) {
    throw new ShapeInputError(SHAPE, 'transitions', '不是数组', 'transitions 是迁移数组(可为空数组)');
  }
  const edgeIdSet = new Set<string>();
  const transitionIds = transitions.map((t, i) => {
    if (!t || typeof t !== 'object') throw new ShapeInputError(SHAPE, `transitions[${i}]`, '不是对象', '迁移写 { from, to, id?, label?, tone?, via?, fromSide?, toSide? }');
    for (const k of ['from', 'to'] as const) {
      if (typeof t[k] !== 'string' || !stateById.has(t[k])) {
        throw new ShapeInputError(SHAPE, `transitions[${i}].${k}`, `不是任何状态 id(${String(t[k])})`, `已知状态: ${states.map((s) => s.id).join(' / ')}`);
      }
    }
    if (t.id !== undefined && (typeof t.id !== 'string' || t.id.length === 0)) {
      throw new ShapeInputError(SHAPE, `transitions[${i}].id`, '是空串或不是字符串', '迁移 id 要么别给(自动 t<下标>), 要么非空且唯一');
    }
    const id = t.id ?? `t${i}`;
    if (edgeIdSet.has(id)) throw new ShapeInputError(SHAPE, `transitions[${i}].id`, `边 id 重复(${id})`, '迁移 id 与自动边 id 都不能与已有边重名');
    edgeIdSet.add(id);
    if (t.label !== undefined && (typeof t.label !== 'string' || t.label.length === 0)) {
      throw new ShapeInputError(SHAPE, `transitions[${i}].label`, '是空串或不是字符串', '迁移标签要么别给, 要么给非空文案');
    }
    readTone(t.tone, `transitions[${i}].tone`);
    readSide(t.fromSide, `transitions[${i}].fromSide`);
    readSide(t.toSide, `transitions[${i}].toSide`);
    if (t.via !== undefined && !Array.isArray(t.via)) {
      throw new ShapeInputError(SHAPE, `transitions[${i}].via`, '不是折点数组', 'via 是绝对坐标 Pt[]');
    }
    const viaPts: readonly Pt[] = t.via ?? [];
    viaPts.forEach((p, j) => {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        throw new ShapeInputError(SHAPE, `transitions[${i}].via[${j}]`, `不是有限坐标(${JSON.stringify(p)})`, 'via 是绝对坐标折点, x / y 必须是有限数');
      }
    });
    return id;
  });
  bands.forEach((b) => {
    const ruleId = `band-${b.id}`;
    if (edgeIdSet.has(ruleId)) {
      throw new ShapeInputError(SHAPE, 'transitions.id', `迁移边 id 与段带分隔线 id 撞名(${ruleId})`, '避开 `band-<id>` 段带分隔线命名空间');
    }
    edgeIdSet.add(ruleId);
  });

  // ① chrome 量宽落位
  const entries = chromeEntriesOf(chrome);
  const measured = entries.map((entry) => ({
    entry,
    fit: textFit({ content: entry.content, ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}), ...(entry.weight !== undefined ? { weight: entry.weight } : {}), anchor: 'start' }),
  }));
  const headerNotes: SceneText[] = [];
  const footerNotes: SceneText[] = [];
  let headerRect: Rect | null = null;
  let footerRect: Rect | null = null;
  let originY = margin;
  if (measured.some((m) => m.entry.part !== 'footer')) {
    const rects: Rect[] = [];
    let cursorY = margin;
    for (const { entry, fit } of measured.filter((m) => m.entry.part !== 'footer')) {
      const note = textNote({
        id: `life-chrome-${entry.part}`, content: entry.content, anchor: 'start',
        ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}),
        ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
        at: { x: round1(margin), y: round1(cursorY + fit.h / 2) },
      });
      headerNotes.push(note);
      rects.push(note.rect);
      cursorY += fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = boundsOfRects(rects);
    originY = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }

  // ② 尺寸: 盒高全图一个, 盒宽逐列取该列成员 max
  const fitOf = new Map(states.map((s) => [s.id, nodeFit({ label: s.label, sub: s.sub, level })]));
  const boxH = Math.max(...states.map((s) => (fitOf.get(s.id) as { h: number }).h));
  const colW = Array.from({ length: nCols }, (_, i) => {
    const w = states.filter((s) => s.col === i).map((s) => (fitOf.get(s.id) as { w: number }).w);
    return w.length ? Math.max(...w) : 0;
  });

  // ③ 走廊族 / 通道序 / 标签尺寸
  const famOf = (t: LifecycleTransitionSpec): LifecycleRouteFamily => {
    if (t.via?.length) return 'via';
    const a = stateById.get(t.from) as LifecycleStateSpec;
    const b = stateById.get(t.to) as LifecycleStateSpec;
    if (a.col === b.col) return 'same-col';
    const ka = bandIdx.get(a.band) as number;
    const kb = bandIdx.get(b.band) as number;
    if (ka === kb) return b.col > a.col ? 'chain' : 'back';
    return kb > ka ? 'down' : 'back';
  };

  type Slot = {
    t: LifecycleTransitionSpec; i: number; id: string; family: LifecycleRouteFamily;
    corridorBand: number; lane: number; corridor: string; gapIdx: number;
    size: { width: number; height: number } | null;
  };
  const laneCursor = new Map<number, number>();
  const laneCount = new Map<number, number>();
  const corridorLabel = new Map<number, number>();
  const slots: Slot[] = transitions.map((t, i) => {
    const family = famOf(t);
    const a = stateById.get(t.from) as LifecycleStateSpec;
    const b = stateById.get(t.to) as LifecycleStateSpec;
    const kb = bandIdx.get(b.band) as number;
    const needsLane = family === 'down' || family === 'back';
    const lane = needsLane ? laneCursor.get(kb) ?? 0 : -1;
    if (needsLane) laneCursor.set(kb, lane + 1);
    const gapIdx = family === 'back' ? Math.min(a.col, b.col) : -1;
    const size = t.label ? labelBoxSize(t.label) : null;
    if (needsLane && size) corridorLabel.set(kb, Math.max(corridorLabel.get(kb) ?? 0, size.height));
    return {
      t, i, id: transitionIds[i], family, corridorBand: kb, lane, gapIdx,
      corridor: needsLane ? `above:${bands[kb].id}${gapIdx >= 0 ? `/gap:col${gapIdx}|col${gapIdx + 1}` : ''}` : family,
      size,
    };
  });
  laneCursor.forEach((n, k) => laneCount.set(k, n));

  // ④ 列距账本 + 列心累加
  const axisConstraints: AxisConstraint[] = [];
  const boxNeeds: number[] = [];
  for (let i = 0; i < nCols - 1; i++) {
    const box = Math.ceil((colW[i] + colW[i + 1]) / 2 + boxGap);
    boxNeeds.push(box);
    axisConstraints.push({ from: i, to: i + 1, minimum: colGapMin, contributor: 'colGapMin' });
    axisConstraints.push({ from: i, to: i + 1, minimum: box, contributor: `box:col${i}→col${i + 1}` });
  }
  let rightTail = 0;
  for (const s of slots) {
    if (!s.size) continue;
    const a = stateById.get(s.t.from) as LifecycleStateSpec;
    const b = stateById.get(s.t.to) as LifecycleStateSpec;
    if (s.family === 'chain' && b.col === a.col + 1) {
      axisConstraints.push({ from: a.col, to: b.col, minimum: Math.ceil(s.size.width + 2 * labelGap), contributor: `label:${s.id}` });
    } else if (s.family === 'same-col' && a.col + 1 < nCols) {
      axisConstraints.push({
        from: a.col, to: a.col + 1,
        minimum: Math.ceil(labelGap + s.size.width + colW[a.col + 1] / 2), contributor: `label:${s.id}`,
      });
    } else if (s.family === 'same-col') {
      rightTail = Math.max(rightTail, labelGap + s.size.width);
    }
  }
  for (const sp of bandSpan) {
    const b = bands[bandIdx.get(sp.id) as number];
    if (sp.to === sp.from) continue;
    const min = Math.ceil((b.spanMin ?? 0) - (colW[sp.from] + colW[sp.to]) / 2);
    if (min <= 0) continue;
    axisConstraints.push({ from: sp.from, to: sp.to, minimum: min, contributor: `band:${sp.id}` });
  }
  for (const s of slots) {
    if (s.family !== 'back') continue;
    axisConstraints.push({
      from: s.gapIdx, to: s.gapIdx + 1,
      minimum: Math.ceil((colW[s.gapIdx] + colW[s.gapIdx + 1]) / 2 + 2 * railClear),
      contributor: `rail:${s.id}`,
    });
  }
  const axis = solveAxis({ count: nCols, constraints: axisConstraints });
  const gaps = axis.gaps;

  const labelSizes = new Map(bands.map((b) => [b.id, labelBoxSize(b.label, { fontSize: BAND_LABEL_SIZE })]));
  const labelSlotW = Math.max(...bands.map((b) => (labelSizes.get(b.id) as { width: number }).width));
  const x0 = margin + labelSlotW + bandLabelGap + bandPad;
  const columns: number[] = [x0 + colW[0] / 2];
  for (let i = 1; i < nCols; i++) columns.push(columns[i - 1] + gaps[i - 1]);

  // ⑤ 纵轴账本(带顶间距)
  const maxLabelH = Math.max(0, ...bands.map((b) => (labelSizes.get(b.id) as { height: number }).height));
  const headroom = (k: number): number => {
    const n = laneCount.get(k) ?? 0;
    const laneZone = n ? corridorClear + (n - 1) * laneStep + (corridorLabel.get(k) ?? 0) + labelGap + laneStep : 0;
    return ruleRaise + Math.max(bandLabelRaise + maxLabelH / 2, laneZone);
  };
  const subRows = bands.map((b) => Math.max(1, ...states.filter((s) => s.band === b.id).map((s) => (s.row ?? 0) + 1)));
  const bandContentH = (k: number): number => subRows[k] * boxH + (subRows[k] - 1) * rowGap;
  const yConstraints: AxisConstraint[] = [];
  for (let k = 0; k + 1 < bands.length; k++) {
    const h = bandContentH(k);
    yConstraints.push({ from: k, to: k + 1, minimum: h + bandGap, contributor: 'bandGap' });
    yConstraints.push({ from: k, to: k + 1, minimum: h + headroom(k + 1) + laneStep, contributor: `corridor:${bands[k + 1].id}` });
  }
  const yAxis = solveAxis({ count: bands.length, constraints: yConstraints });
  const bandTop: number[] = [round1(originY + headroom(0))];
  for (let k = 1; k < bands.length; k++) bandTop.push(round1(bandTop[k - 1] + yAxis.gaps[k - 1]));
  const bandBottom = (k: number): number => round1(bandTop[k] + bandContentH(k));
  const ruleY = (k: number): number => round1(bandTop[k] - ruleRaise);
  const laneY = (k: number, i: number): number => round1(ruleY(k) - corridorClear - i * laneStep);
  const rowY = (s: LifecycleStateSpec): number => round1(bandTop[bandIdx.get(s.band) as number] + (s.row ?? 0) * (boxH + rowGap));

  // ⑥ 盒 / 迁移边 / 标签装配
  const boxOf = (s: LifecycleStateSpec): Rect => ({
    x: Math.round(columns[s.col] - colW[s.col] / 2), y: rowY(s), w: colW[s.col], h: boxH,
  });
  const boxes: Record<string, Rect> = {};
  const nodes: SceneNode[] = states.map((s) => {
    const rect = boxOf(s);
    boxes[s.id] = rect;
    return {
      id: s.id, rect, label: s.label, sub: s.sub,
      tone: s.tone,
      variant: s.variant ?? (s.focus ? 'solid' : 'tint'),
      radius: s.radius ?? 8,
    };
  });

  const face = (r: Rect, side: Side): Pt => rectFace(r, side, { offset: 0 });
  const cxOf = (r: Rect): number => r.x + r.w / 2;
  const boxLeftOf = (col: number): number => Math.round(columns[col] - colW[col] / 2);
  const railXOf = (g: number): number => mid({ x: boxLeftOf(g) + colW[g], y: 0 }, { x: boxLeftOf(g + 1), y: 0 }).x;

  const squash = (pts: Pt[]): Pt[] => {
    const out: Pt[] = [];
    for (const p of pts) {
      const last = out[out.length - 1];
      if (last && last.x === p.x && last.y === p.y) continue;
      out.push(p);
    }
    let changed = true;
    while (changed && out.length > 2) {
      changed = false;
      for (let i = 1; i < out.length - 1; i++) {
        const a = out[i - 1], b = out[i], c = out[i + 1];
        if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) {
          out.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    return out;
  };

  const edges: SceneEdge[] = [];
  const labels: SceneLabel[] = [];
  const routes: LifecyclePlan['routes'] = [];
  let railSeq = 0;

  for (const s of slots) {
    const a = stateById.get(s.t.from) as LifecycleStateSpec;
    const b = stateById.get(s.t.to) as LifecycleStateSpec;
    const ra = boxes[a.id], rb = boxes[b.id];
    const ka = bandIdx.get(a.band) as number, kb = bandIdx.get(b.band) as number;
    const ca = cxOf(ra), cb = cxOf(rb);
    let pts: Pt[];
    if (s.family === 'via') {
      pts = [face(ra, s.t.fromSide ?? 'left'), ...s.t.via!.map((p) => ({ x: p.x, y: p.y })), face(rb, s.t.toSide ?? 'top')];
    } else if (s.family === 'same-col') {
      pts = ka === kb
        ? (a.row ?? 0) < (b.row ?? 0) ? [face(ra, 'bottom'), face(rb, 'top')] : [face(ra, 'top'), face(rb, 'bottom')]
        : (ka < kb ? [face(ra, 'bottom'), face(rb, 'top')] : [face(ra, 'top'), face(rb, 'bottom')]);
    } else if (s.family === 'chain') {
      pts = [face(ra, 'right'), face(rb, 'left')];
    } else {
      const ly = laneY(kb, s.lane);
      if (s.family === 'down') {
        pts = [face(ra, 'bottom'), { x: ca, y: ly }, { x: cb, y: ly }, face(rb, 'top')];
      } else if (ka === kb) {
        pts = [face(ra, 'top'), { x: ca, y: ly }, { x: cb, y: ly }, face(rb, 'top')];
      } else {
        const from = face(ra, a.col <= s.gapIdx ? 'right' : 'left');
        const railX = round1(railXOf(s.gapIdx) - railSeq * laneStep);
        railSeq += 1;
        pts = [from, { x: railX, y: from.y }, { x: railX, y: ly }, { x: cb, y: ly }, face(rb, 'top')];
      }
    }
    const points = squash(pts).map((p) => ({ x: round1(p.x), y: round1(p.y) }));
    edges.push({ id: s.id, from: s.t.from, to: s.t.to, points, tone: s.t.tone });
    routes.push({
      id: s.id, from: s.t.from, to: s.t.to, family: s.family,
      corridor: s.family === 'via' ? 'declared' : s.corridor,
      points, declarative: s.family === 'via',
    });

    if (!s.size || !s.t.label) continue;
    const h = s.size.height / 2 + labelGap;
    let at: Pt;
    if (s.family === 'chain') {
      at = { x: (ca + cb) / 2, y: face(ra, 'right').y - h };
    } else if (s.family === 'same-col') {
      at = { x: ca + labelGap + s.size.width / 2, y: mid({ x: 0, y: ra.y + ra.h }, { x: 0, y: rb.y }).y };
    } else if (s.family === 'via') {
      const k = Math.floor((points.length - 1) / 2);
      const on = mid(points[k], points[k + 1]);
      at = { x: on.x, y: on.y - h };
    } else {
      at = { x: (ca + cb) / 2, y: laneY(kb, s.lane) - h };
    }
    labels.push(edgeLabel({ id: s.id, points, tone: s.t.tone }, s.t.label, { at: { x: round1(at.x), y: round1(at.y) } }));
  }

  const ruleStyles: Record<string, Omit<EdgeProps, 'points'>> = {};
  const bandTexts: SceneText[] = [];
  const bandPlans: LifecyclePlan['bands'] = [];
  bands.forEach((b, k) => {
    const sp = bandSpan[k];
    const left = Math.round(columns[sp.from] - colW[sp.from] / 2 - bandPad);
    const right = Math.round(columns[sp.to] + colW[sp.to] / 2 + bandPad);
    const y = ruleY(k);
    edges.push({ id: `band-${b.id}`, points: [{ x: left, y }, { x: right, y }], noCheck: true, tone: b.tone });
    ruleStyles[`band-${b.id}`] = lifecycleBandRuleStyle(theme);
    const slot = labelSizes.get(b.id) as { width: number; height: number };
    const note = textNote({
      id: `band-label-${b.id}`,
      content: b.label,
      at: {
        x: Math.round(left - bandLabelGap - slot.width),
        y: round1(Math.round(y - bandLabelRaise - slot.height / 2) + slot.height / 2),
      },
      fontSize: BAND_LABEL_SIZE,
      anchor: 'start',
      color: theme.groupText,
    });
    bandTexts.push(note);
    bandPlans.push({
      id: b.id, from: sp.from, to: sp.to, declared: b.spanMin ?? 0,
      span: round1(columns[sp.to] - columns[sp.from] + colW[sp.from] / 2 + colW[sp.to] / 2),
      rule: { x: left, y, w: right - left }, label: note.rect,
    });
  });

  const contentBottom = bandBottom(bands.length - 1);
  const legendAnchor = { x: round1(x0), y: round1(contentBottom + legendLead) };

  // ⑦ 画布与页脚
  const extent = bounds([
    ...Object.values(boxes),
    ...bandTexts.map((t) => t.rect),
    ...edges.flatMap((e) => e.points.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 }))),
  ], { pad: margin }) as Rect;
  if (measured.some((m) => m.entry.part === 'footer')) {
    // 页脚让开 legendAnchor + legendReserve 区间(给调用方在 legendAnchor 自绘图例留位)
    const fy0 = round1(Math.max(contentBottom + BORDER_CLEARANCE, legendAnchor.y + legendReserve + 16));
    let fy = fy0;
    const rects: Rect[] = [];
    for (const { entry, fit } of measured.filter((m) => m.entry.part === 'footer')) {
      const note = textNote({
        id: `life-chrome-footer-${entry.index ?? 0}`, content: entry.content, anchor: 'start',
        at: { x: round1(margin), y: round1(fy + fit.h / 2) },
      });
      footerNotes.push(note);
      rects.push(note.rect);
      fy += fit.h + HEADING_LAYOUT.rowGap;
    }
    footerRect = boundsOfRects(rects);
  }
  const texts = [...headerNotes, ...bandTexts, ...footerNotes];

  const width = chrome
    ? round1(Math.max(extent.x + extent.w, headerRect ? headerRect.x + headerRect.w + margin : 0, footerRect ? footerRect.x + footerRect.w + margin : 0) + rightTail)
    : Math.round(extent.w + rightTail);
  const height = footerRect
    ? round1(footerRect.y + footerRect.h + margin)
    : Math.round(extent.h + legendReserve);

  if (spec.maxWidth !== undefined && width > spec.maxWidth + 1e-9) {
    throw new ShapeInputError(
      SHAPE, 'maxWidth',
      `自然宽 ${width}px 超出预算 ${spec.maxWidth}px 共 ${round1(width - spec.maxWidth)}px`,
      `缩短状态 / 段带标签 / 页眉页脚文案, 调小 spanMin 或调大 maxWidth 到至少 ${width}px`,
    );
  }

  const scene: Scene = { width, height, nodes, edges, labels, texts };
  const options: ExportOptions = {
    level,
    theme,
    fit: spec.fit === undefined ? true : spec.fit,
    ...(spec.title !== undefined ? { title: spec.title } : {}),
    ...(spec.fontFamily !== undefined ? { fontFamily: spec.fontFamily } : {}),
    ...(spec.nodeStyles !== undefined ? { nodeStyles: spec.nodeStyles } : {}),
    ...(spec.groupStyles !== undefined ? { groupStyles: spec.groupStyles } : {}),
    edgeStyles: { ...ruleStyles, ...spec.edgeStyles },
  };
  const plan: LifecyclePlan = {
    columns: columns.map(round1), gaps,
    needs: axis.attribution.map((at, i) => ({ index: i, box: boxNeeds[i], used: gaps[i], by: at.by })),
    yNeeds: yAxis.attribution.map((at, i) => ({ index: i, content: bandContentH(i), used: yAxis.gaps[i], by: at.by })),
    boxes, bands: bandPlans, routes, legendAnchor, width, height,
  };
  if (chrome) plan.chrome = { texts: [...headerNotes, ...footerNotes], headerRect, footerRect };
  return { scene, options, plan };
}
