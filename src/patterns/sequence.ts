// =====================================================================
// patterns/sequence · buildSequenceScene(存量序列图骨架的 `./patterns` 收口)
//
// 形态: 泳道盒(actors, 列序 = 数组序) + 泳道线(lifeline) + 有序消息(messages, 行序 = 数组序)
// + 可选激活条(activations, 消息下标闭区间) + 可选页眉 / 页脚(chrome)。
// 输出统一 `{ scene, options, plan }`(`BuiltDiagram`), 供二次叠加或直传 `exportScene` / `runScene`。
//
// 为什么不从 `templates/sequence.ts` import 骨架: 模板顶层引 `node:fs`(写 `out`)且由
// `scripts/cli.ts` 的 `new` 原样拷贝(只改写 `'../src/index'` 与 `'../src/runtime'`), `src/` 不能
// 反向依赖仓根 `templates/`。本文件把同一套列距账本 / 端口内缩 / 标签抬升 / 激活条推导原生落在
// `src/` 内部, 无 chrome 文案时与模板 `buildSequence` 的 `scene` 逐字段一致, `options.fit` 缺省
// `true` 与模板相同; `level` 缺省 `showcase` 与模板及 `PATTERNS_DEFAULTS` 相同。
//
// 二次叠加纪律(沿用模板的实测教训):
//   · 消息边刻意不写 `from`/`to` 并标 `free: 'both'`(端点距泳道线 msgInset, 避免 port_crowding 误报);
//   · 有激活条的泳道线标 `noCheck`(基准线豁免加在边上, 不豁免激活条本身);
//   · 消息标签贴源侧那一格并抬到线上方, 不跨列居中;
//   · 泳道线样式走 `edgeStyles` 覆盖表, 调用方 `edgeStyles` 永远赢。
// =====================================================================

import { ShapeInputError, resolveKnobs } from '../guard.js';
import { TONES, type Theme, type Tone, type Variant } from '../theme.js';
import { type Pt, type Rect, mid, round1 } from '../geometry/vec.js';
import { nodeFit, textFit, textNote } from '../knives/fit.js';
import { solveAxis, type AxisConstraint } from '../knives/constraints.js';
import { BORDER_CLEARANCE } from '../knives/cluster.js';
import { HEADING_LAYOUT } from '../shapes/heading.js';
import { edgeLabel, labelBoxSize, type EdgeProps, type LabelBoxSize } from '../shapes/edge.js';
import type { ExportOptions } from '../export.js';
import type { Scene, SceneEdge, SceneLabel, SceneNode, SceneText } from '../knives/audit.js';
import {
  readDiagramChrome, resolvePatternBase,
  type BuiltDiagram, type DiagramChrome,
} from './contract.js';

// --- 契约类型 -------------------------------------------------------------

export type SequenceActorSpec = {
  id: string;
  label: string;
  sub?: string;
  tone?: Tone;
  variant?: Variant;
};

export type SequenceMessageSpec = {
  from: string;
  to: string;
  label?: string;
  tone?: Tone;
};

export type SequenceActivationSpec = {
  /** 泳道 id(已知 actors 之一) */
  actor: string;
  /** 起始消息下标(含, 0-based) */
  from: number;
  /** 结束消息下标(含, `from === to` 时高度落到 `barMinH`) */
  to: number;
  /** 缺省取该泳道的 `tone` */
  tone?: Tone;
  /** 缺省 `'tint'` */
  variant?: Variant;
};

export type SequenceSceneSpec = DiagramChrome & {
  actors: readonly SequenceActorSpec[];
  messages: readonly SequenceMessageSpec[];
  activations?: readonly SequenceActivationSpec[];
  colGapMin?: number;
  boxGap?: number;
  labelGap?: number;
  labelLift?: number;
  rowGap?: number;
  headGap?: number;
  tail?: number;
  loopW?: number;
  loopH?: number;
  msgInset?: number;
  /** 必须 < 2 × msgInset(有激活条时联立守卫) */
  barW?: number;
  barMinH?: number;
  margin?: number;
  /** 出口 `fit`(缺省 `true`, 与模板一致; 传 `false` 关闭) */
  fit?: ExportOptions['fit'];
  fontFamily?: string;
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
};

export const SEQUENCE_DEFAULTS = {
  colGapMin: 132,
  boxGap: 18,
  labelGap: 12,
  labelLift: 4,
  rowGap: 56,
  headGap: 52,
  tail: 56,
  loopW: 36,
  loopH: 30,
  msgInset: 7,
  barW: 8,
  barMinH: 24,
  margin: 40,
} as const;

export type SequenceMessagePlan = {
  id: string;
  from: string;
  to: string;
  index: number;
  y: number;
  self: boolean;
  points: Pt[];
  label?: string;
};

export type SequenceChromePlan = {
  texts: SceneText[];
  headerRect: Rect | null;
  footerRect: Rect | null;
};

export type SequencePlan = {
  /** 各列泳道线中心 x(与 `actors` 同序) */
  columns: number[];
  /** 相邻列中距(长度 = actors.length - 1) */
  gaps: number[];
  /** 各条消息线 y(与 `messages` 同序) */
  rows: number[];
  needs: Array<{ pair: string; index: number; box: number; label: number; used: number }>;
  bars: Array<{ id: string; actor: string; from: number; to: number; rect: Rect; tone?: Tone; variant?: Variant }>;
  /** 每条消息边的折点 / 行 y / 是否自调用(id = `m<下标>`, 供二次叠加) */
  messages: SequenceMessagePlan[];
  /** 泳道盒矩形(键 = actor id) */
  actorRects: Record<string, Rect>;
  lifelineTop: number;
  lifelineBottom: number;
  width: number;
  height: number;
  chrome?: SequenceChromePlan;
};

// --- 内部守卫与缺省样式 ----------------------------------------------------

const VARIANTS: readonly Variant[] = ['outline', 'tint', 'solid'];

const readTone = (v: unknown, field: string): Tone | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(TONES as readonly string[]).includes(v)) {
    throw new ShapeInputError('buildSequenceScene', field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `tone 只认 ${TONES.join(' / ')}`);
  }
  return v as Tone;
};

const readVariant = (v: unknown, field: string): Variant | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(VARIANTS as readonly string[]).includes(v)) {
    throw new ShapeInputError('buildSequenceScene', field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `variant 只认 ${VARIANTS.join(' / ')}`);
  }
  return v as Variant;
};

/** 泳道线缺省样式: 细虚线、无端点(进 `edgeStyles`, 调用方覆盖优先) */
export const sequenceLifelineStyle = (theme: Theme): Omit<EdgeProps, 'points'> =>
  ({ dash: '2 7', width: 1, start: 'none', end: 'none', color: theme.tones.slate.border });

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

// --- 主入口 ---------------------------------------------------------------

/**
 * 序列图场景 Builder: `{ actors, messages, activations?, ...chrome }` → `{ scene, options, plan }`。
 * 几何公式与模板起手骨架同源; `level` 缺省 `showcase`、`fit` 缺省 `true`。
 * `maxWidth` 不传 = 不额外卡根宽; 传了则自然画布宽(含页眉 / 页脚)超出即抛 `ShapeInputError`。
 */
export function buildSequenceScene(spec: SequenceSceneSpec): BuiltDiagram<SequencePlan> {
  const SHAPE = 'buildSequenceScene';
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError(SHAPE, 'spec', '不是对象', '入参是 { actors, messages, activations?, ...chrome }');
  }
  const { level, theme } = resolvePatternBase(spec, SHAPE);
  const chrome = readDiagramChrome(spec, SHAPE);
  const {
    colGapMin, boxGap, labelGap, labelLift, rowGap, headGap, tail,
    loopW, loopH, msgInset, barW, barMinH, margin,
  } = resolveKnobs(SHAPE, SEQUENCE_DEFAULTS, spec);

  const actors = spec.actors;
  if (!Array.isArray(actors) || actors.length === 0) {
    throw new ShapeInputError(SHAPE, 'actors', '是空数组或不是数组', '至少一条泳道; 列序是作者决策, Builder 不替你定');
  }
  const colIndex = new Map<string, number>();
  actors.forEach((a, i) => {
    if (!a || typeof a !== 'object') throw new ShapeInputError(SHAPE, `actors[${i}]`, '不是对象', '泳道写 { id, label, sub?, tone?, variant? }');
    if (typeof a.id !== 'string' || a.id.length === 0) throw new ShapeInputError(SHAPE, `actors[${i}].id`, '缺失或空串', 'id 是消息引用泳道的唯一键');
    if (typeof a.label !== 'string' || a.label.length === 0) throw new ShapeInputError(SHAPE, `actors[${i}].label`, '缺失或空串', '泳道盒要有可读的标签; 空标签会上屏一块空白');
    if (a.sub !== undefined && (typeof a.sub !== 'string' || a.sub.length === 0)) {
      throw new ShapeInputError(SHAPE, `actors[${i}].sub`, '是空串或不是字符串', '次标签可选; 不要就别给, 给了就得是非空文案');
    }
    if (colIndex.has(a.id)) throw new ShapeInputError(SHAPE, `actors[${i}].id`, `与前面的泳道重名(${a.id})`, '泳道 id 必须唯一');
    readTone(a.tone, `actors[${i}].tone`);
    readVariant(a.variant, `actors[${i}].variant`);
    colIndex.set(a.id, i);
  });

  const messages = spec.messages;
  if (!Array.isArray(messages)) {
    throw new ShapeInputError(SHAPE, 'messages', '不是数组', 'messages 是消息数组(可传空数组表示无消息); 行序即数组序');
  }
  messages.forEach((m, i) => {
    if (!m || typeof m !== 'object') throw new ShapeInputError(SHAPE, `messages[${i}]`, '不是对象', '消息写 { from, to, label?, tone? }');
    for (const k of ['from', 'to'] as const) {
      if (typeof m[k] !== 'string' || !colIndex.has(m[k])) {
        throw new ShapeInputError(SHAPE, `messages[${i}].${k}`, `不是任何泳道 id(${String(m[k])})`, `已知泳道: ${actors.map((a) => a.id).join(' / ')}`);
      }
    }
    if (m.label !== undefined && (typeof m.label !== 'string' || m.label.length === 0)) {
      throw new ShapeInputError(SHAPE, `messages[${i}].label`, '是空串或不是字符串', '消息标签要么别给, 要么给非空文案');
    }
    readTone(m.tone, `messages[${i}].tone`);
  });

  const activations = spec.activations ?? [];
  if (!Array.isArray(activations)) {
    throw new ShapeInputError(SHAPE, 'activations', '不是数组', 'activations 是 { actor, from, to, tone?, variant? } 数组');
  }
  activations.forEach((b, i) => {
    if (!b || typeof b !== 'object' || !colIndex.has(b?.actor)) {
      throw new ShapeInputError(SHAPE, `activations[${i}].actor`, `不是任何泳道 id(${String(b?.actor)})`, `已知泳道: ${actors.map((a) => a.id).join(' / ')}`);
    }
    for (const k of ['from', 'to'] as const) {
      const v = b[k];
      if (!Number.isInteger(v) || v < 0 || v >= messages.length) {
        throw new ShapeInputError(SHAPE, `activations[${i}].${k}`, `不是合法的消息下标(${String(v)})`, `区间是 [0, ${messages.length - 1}] 的闭区间; 本图有 ${messages.length} 条消息`);
      }
    }
    if (b.to < b.from) {
      throw new ShapeInputError(SHAPE, `activations[${i}].to`, `小于 from(${b.from} > ${b.to})`, '区间按消息行序给(上小下大); Builder 不替你交换');
    }
    readTone(b.tone, `activations[${i}].tone`);
    readVariant(b.variant, `activations[${i}].variant`);
  });
  if (activations.length && barW / 2 >= msgInset) {
    throw new ShapeInputError(
      SHAPE, 'barW', `${barW}(半宽 ${barW / 2}) ≥ msgInset ${msgInset}`,
      `条会盖住消息端点; 把 barW 调到 < ${2 * msgInset}px, 或把 msgInset 调大`,
    );
  }

  // ① chrome 先量宽落位: 页眉把内容原点往下推, 页脚在内容底之下另起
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
        id: `seq-chrome-${entry.part}`, content: entry.content, anchor: 'start',
        ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}),
        ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
        at: { x: round1(margin), y: round1(cursorY + fit.h / 2) },
      });
      headerNotes.push(note);
      rects.push(note.rect);
      cursorY += fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = {
      x: round1(Math.min(...rects.map((r) => r.x))),
      y: round1(Math.min(...rects.map((r) => r.y))),
      w: round1(Math.max(...rects.map((r) => r.x + r.w)) - Math.min(...rects.map((r) => r.x))),
      h: round1(Math.max(...rects.map((r) => r.y + r.h)) - Math.min(...rects.map((r) => r.y))),
    };
    originY = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }

  // ② 泳道盒: 盒高走 nodeFit 最大高, 宽逐列反算
  const fits = actors.map((a) => nodeFit({ label: a.label, sub: a.sub, level }));
  const boxH = Math.max(...fits.map((f) => f.h));

  type Slot = { i: number; from: number; to: number; self: boolean; dir: 1 | -1; gapIdx: number; label?: string; size: LabelBoxSize | null; tone?: Tone };
  const slots: Slot[] = messages.map((m, i) => {
    const from = colIndex.get(m.from) as number;
    const to = colIndex.get(m.to) as number;
    const self = from === to;
    const dir: 1 | -1 = to >= from ? 1 : -1;
    return {
      i, from, to, self, dir,
      gapIdx: self ? from : dir > 0 ? from : from - 1,
      label: m.label,
      size: m.label ? labelBoxSize(m.label) : null,
      tone: m.tone,
    };
  });

  // ③ 列距账本 + 列心累加(不走账本 positions, 避免 ulp 漂移)
  const axisConstraints: AxisConstraint[] = [];
  const demands: Array<{ pair: string; box: number; label: number }> = [];
  for (let i = 0; i < actors.length - 1; i++) {
    const pair = `${actors[i].id}→${actors[i + 1].id}`;
    const box = Math.ceil((fits[i].w + fits[i + 1].w) / 2 + boxGap);
    let label = 0;
    for (const s of slots) {
      if (s.gapIdx !== i || !s.size) continue;
      const need = Math.ceil(s.self
        ? msgInset + loopW + labelGap + s.size.width + labelGap
        : s.size.width + 2 * labelGap);
      if (need > label) label = need;
    }
    axisConstraints.push({ from: i, to: i + 1, minimum: colGapMin, contributor: 'colGapMin' });
    axisConstraints.push({ from: i, to: i + 1, minimum: box, contributor: `box:${pair}` });
    if (label > 0) axisConstraints.push({ from: i, to: i + 1, minimum: label, contributor: 'label' });
    demands.push({ pair, box, label });
  }
  const gaps = solveAxis({ count: actors.length, constraints: axisConstraints }).gaps;
  const needs: SequencePlan['needs'] = demands.map((d, i) => ({ pair: d.pair, index: i, box: d.box, label: d.label, used: gaps[i] }));

  const columns: number[] = [margin + fits[0].w / 2];
  for (let i = 1; i < actors.length; i++) columns.push(columns[i - 1] + gaps[i - 1]);

  const topY = originY;
  const bodyTop = round1(topY + boxH);
  const rows = slots.map((_, i) => round1(bodyTop + headGap + i * rowGap));

  // ④ 激活条: 消息下标 → 圆头矩形
  const bars: SequencePlan['bars'] = activations.map((b, i) => {
    const col = colIndex.get(b.actor) as number;
    const y0 = rows[b.from];
    const y1 = rows[b.to];
    return {
      id: `bar:${b.actor}#${i}`,
      actor: b.actor,
      from: b.from,
      to: b.to,
      rect: { x: Math.round(columns[col] - barW / 2), y: y0, w: barW, h: Math.max(barMinH, y1 - y0) },
      tone: b.tone ?? actors[col].tone,
      variant: b.variant ?? 'tint',
    };
  });

  // ⑤ 装配节点 / 边 / 标签
  const nodes: SceneNode[] = actors.map((a, i) => ({
    id: a.id,
    rect: { x: Math.round(columns[i] - fits[i].w / 2), y: topY, w: fits[i].w, h: boxH },
    label: a.label,
    sub: a.sub,
    tone: a.tone,
    variant: a.variant,
  }));
  for (const b of bars) nodes.push({ id: b.id, rect: b.rect, radius: barW / 2, tone: b.tone, variant: b.variant });

  const nodeIds = new Set<string>();
  for (const n of nodes) {
    if (nodeIds.has(n.id)) throw new ShapeInputError(SHAPE, 'actors/activations', `节点 id 冲突(${n.id})`, '泳道 id 不要与激活条自动 id(`bar:<actor>#<i>`)撞名');
    nodeIds.add(n.id);
  }
  const actorRects: Record<string, Rect> = {};
  actors.forEach((a, i) => { actorRects[a.id] = nodes[i].rect; });

  const bodyBottom = slots.reduce((acc, s, i) => Math.max(acc, rows[i] + (s.self ? loopH : 0)), bodyTop);
  const lifelineBottom = round1(bodyBottom + tail);
  const edges: SceneEdge[] = [];
  const labels: SceneLabel[] = [];
  const messagePlans: SequenceMessagePlan[] = [];
  const hasBar = new Set(bars.map((b) => b.actor));

  actors.forEach((a, i) => {
    const cx = round1(columns[i]);
    edges.push({
      id: `life:${a.id}`, from: a.id, to: a.id,
      points: [{ x: cx, y: bodyTop }, { x: cx, y: lifelineBottom }],
      ...(hasBar.has(a.id) ? { noCheck: true } : {}),
    });
  });

  slots.forEach((s, i) => {
    const y = rows[i];
    const cxFrom = columns[s.from];
    const cxTo = columns[s.to];
    const id = `m${i}`;
    let points: Pt[];
    if (s.self) {
      const x0 = round1(cxFrom + msgInset);
      points = [{ x: x0, y }, { x: round1(x0 + loopW), y }, { x: round1(x0 + loopW), y: round1(y + loopH) }, { x: x0, y: round1(y + loopH) }];
    } else {
      points = [{ x: round1(cxFrom + s.dir * msgInset), y }, { x: round1(cxTo - s.dir * msgInset), y }];
    }
    edges.push({ id, points, label: s.label, tone: s.tone, free: 'both' });
    messagePlans.push({
      id, from: actors[s.from].id, to: actors[s.to].id, index: i,
      y, self: s.self, points, ...(s.label !== undefined ? { label: s.label } : {}),
    });

    if (!s.label || !s.size) return;
    const at = s.self
      ? { x: round1(cxFrom + msgInset + loopW + labelGap + s.size.width / 2), y: round1(y + loopH / 2) }
      : {
          x: round1(mid({ x: cxFrom, y: 0 }, { x: s.dir > 0 ? columns[s.from + 1] : columns[s.from - 1], y: 0 }).x),
          y: round1(y - (s.size.height / 2 + labelLift)),
        };
    labels.push(edgeLabel({ id, points, tone: s.tone }, s.label, { at }));
  });

  // ⑥ 页脚 / 画布尺寸 / maxWidth 预算
  const contentBottom = Math.max(lifelineBottom, ...nodes.map((n) => n.rect.y + n.rect.h));
  let footerBottom: number | null = null;
  if (measured.some((m) => m.entry.part === 'footer')) {
    const rects: Rect[] = [];
    let fy = round1(contentBottom + BORDER_CLEARANCE);
    for (const { entry, fit } of measured.filter((m) => m.entry.part === 'footer')) {
      const note = textNote({
        id: `seq-chrome-footer-${entry.index ?? 0}`, content: entry.content, anchor: 'start',
        at: { x: round1(margin), y: round1(fy + fit.h / 2) },
      });
      footerNotes.push(note);
      rects.push(note.rect);
      fy += fit.h + HEADING_LAYOUT.rowGap;
    }
    footerRect = {
      x: round1(Math.min(...rects.map((r) => r.x))),
      y: round1(Math.min(...rects.map((r) => r.y))),
      w: round1(Math.max(...rects.map((r) => r.x + r.w)) - Math.min(...rects.map((r) => r.x))),
      h: round1(Math.max(...rects.map((r) => r.y + r.h)) - Math.min(...rects.map((r) => r.y))),
    };
    footerBottom = Math.max(...rects.map((r) => r.y + r.h));
  }

  const tailNeed = slots.reduce(
    (acc, s) => (s.self && s.from === actors.length - 1 && s.size
      ? Math.max(acc, msgInset + loopW + labelGap + s.size.width + labelGap)
      : acc),
    0,
  );
  const rightEdge = Math.max(columns[columns.length - 1] + fits[fits.length - 1].w / 2, columns[columns.length - 1] + tailNeed);
  const chromeRight = Math.max(headerRect ? headerRect.x + headerRect.w : 0, footerRect ? footerRect.x + footerRect.w : 0);
  const width = chrome
    ? round1(Math.max(rightEdge, chromeRight) + margin)
    : Math.round(rightEdge + margin);
  const height = footerBottom !== null ? round1(footerBottom + margin) : round1(lifelineBottom + margin);

  if (spec.maxWidth !== undefined && width > spec.maxWidth + 1e-9) {
    throw new ShapeInputError(
      SHAPE, 'maxWidth',
      `自然宽 ${width}px 超出预算 ${spec.maxWidth}px 共 ${round1(width - spec.maxWidth)}px`,
      `缩短消息 / 页眉 / 页脚文案或调大 maxWidth 到至少 ${width}px(也可减 margin / 调小 colGapMin 下限之外的文案宽)`,
    );
  }

  const edgeStyles: ExportOptions['edgeStyles'] = {
    ...Object.fromEntries(actors.map((a) => [`life:${a.id}`, sequenceLifelineStyle(theme)])),
    ...spec.edgeStyles,
  };

  const scene: Scene = {
    width, height, nodes, edges, labels,
    ...(chrome ? { texts: [...headerNotes, ...footerNotes] } : {}),
  };
  const options: ExportOptions = {
    level,
    theme,
    fit: spec.fit === undefined ? true : spec.fit,
    ...(spec.title !== undefined ? { title: spec.title } : {}),
    ...(spec.fontFamily !== undefined ? { fontFamily: spec.fontFamily } : {}),
    ...(spec.nodeStyles !== undefined ? { nodeStyles: spec.nodeStyles } : {}),
    ...(spec.groupStyles !== undefined ? { groupStyles: spec.groupStyles } : {}),
    edgeStyles,
  };
  const plan: SequencePlan = {
    columns: columns.map(round1), gaps, rows, needs, bars, messages: messagePlans, actorRects,
    lifelineTop: bodyTop, lifelineBottom, width, height,
  };
  if (chrome) plan.chrome = { texts: [...headerNotes, ...footerNotes], headerRect, footerRect };
  return { scene, options, plan };
}
