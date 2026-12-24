// =====================================================================
// patterns/staircase · M4 阶梯演进(成熟度递增 L1 → Ln)场景级 Builder
//
// 语义与几何:
//   · 逻辑第 i 级(index 0 = L1): 台阶顶面 y 逐级向上抬(画布 y 递减), 所有台阶底边对齐同一条
//     水平基线 `baseline.y`; 相邻台阶方块水平方向**无缝相接**(x 节距 = 台阶宽 colW), 拼出连续
//     阶梯轮廓而不是柱间漏空的柱状图
//   · `direction: 'up-right'`(缺省): L1 在最左、Ln 在最右; `'up-left'`: L1 在最右、Ln 在最左
//   · 台阶面内放 badge(可选 kicker 小标) + label + sub, 走 `SceneText` 居中排进同一段文字组,
//     台阶宽 colW 由 `stepW` 与文字宽 nodeFit/textFit 反算顶开; 首级高由各级高度反解取 max
//     (`firstStepH ≥ max_i(needH_i − i×riser)`), 保证每一级台阶面文字都装得下
//   · `card` 可选上方说明卡: 收窄为 `colW − treadGap` 宽的 `SceneNode`(居中 12px 正文),
//     按卡宽 `wrapToWidth` 显式折行 + `nodeFit` 同档反算, 两遍预算收敛后 `label_fit` 必过;
//     相邻卡横向净距 ≥ treadGap(守卫要求 ≥ nodeGap)
//   · 可选顶部斜向上升引导箭头(`showArrow`, 缺省 true): 画在最高卡片/台阶之上独立留白走廊的
//     `<path>` 素材里(不进 SceneEdge, 天然不触发 orthogonal / loose_end / edge_overlap 门禁),
//     底部水平基线同样走纯几何 `<path>` 素材
// =====================================================================

import { ShapeInputError, assertOneOf, resolveKnobs } from '../guard.js';
import { type Pt, type Rect, fmt, round1 } from '../geometry/vec.js';
import { bounds } from '../geometry/box.js';
import { nodeFit, textFit, textNote, wrapToWidth } from '../knives/fit.js';
import { HEADING_LAYOUT } from '../shapes/heading.js';
import { NODE_TEXT_LAYOUT } from '../shapes/node.js';
import { THRESHOLDS } from '../knives/thresholds.js';
import { BORDER_CLEARANCE } from '../knives/cluster.js';
import { TONES, toneStyle, type Tone, type Variant } from '../theme.js';
import { embedAsset } from '../embed/svg-asset.js';
import type { ExportOptions } from '../export.js';
import type { Scene, SceneNode, SceneText } from '../knives/audit.js';
import type { SceneEmbed } from '../shapes/embed.js';
import {
  PATTERNS_DEFAULTS, readDiagramChrome, resolvePatternBase,
  type BuiltDiagram, type DiagramChrome,
} from './contract.js';

export type StaircaseDirection = 'up-right' | 'up-left';

export type StaircaseStepSpec = {
  id: string;
  label: string;
  sub?: string;
  /** 台阶面内顶部的阶段小标(如 'L1') */
  badge?: string;
  /** 台阶上方说明卡文案(可含 `\n`; 按卡宽自动折行) */
  card?: string;
  tone?: Tone;
  variant?: Variant;
};

export type StaircaseSceneSpec = DiagramChrome & {
  steps: readonly StaircaseStepSpec[];
  direction?: StaircaseDirection;
  /** 单级台阶最小宽(px, 缺省 152); 文字与上方卡装不下会自动加宽整列 */
  stepW?: number;
  /** 首级台阶最小高(px, 缺省 96); 后续每级按 riser 累加 */
  stepH?: number;
  /** 相邻两级顶面抬升量(px, 缺省 42, 须 > 0) */
  riser?: number;
  /** 上方相邻说明卡之间的水平缝(px, 缺省 20, 须 ≥ 当前档位 nodeGap) */
  treadGap?: number;
  /** 说明卡底边到台阶顶面的竖缝(px, 缺省 16) */
  cardGap?: number;
  /** 是否画顶部上升引导箭头(缺省 true) */
  showArrow?: boolean;
  /** 顶部箭头留白走廊高度(px, 缺省 64, 开箭头时须 ≥ 48) */
  arrowSpace?: number;
  margin?: number;
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
  fit?: ExportOptions['fit'];
};

export const STAIRCASE_DEFAULTS = {
  stepW: 152,
  stepH: 96,
  riser: 42,
  treadGap: 20,
  cardGap: 16,
  arrowSpace: 64,
  margin: PATTERNS_DEFAULTS.margin,
} as const;

const SHAPE = 'buildStaircaseScene';
const VARIANTS: readonly Variant[] = ['outline', 'tint', 'solid'];
const DIRECTIONS: readonly StaircaseDirection[] = ['up-right', 'up-left'];
const FACE_PAD_X = 14;
const FACE_TOP_PAD = 14;
const FACE_BOTTOM_PAD = 18;
const CARD_FONT_SIZE = 12;
const CARD_MIN_H = 40;

export type StaircaseStepPlan = {
  id: string;
  index: number;
  /** 台阶方块外接矩形(底边全部落在 plan.baseline.y 上) */
  rect: Rect;
  points: Pt[];
  topY: number;
  height: number;
  /** 台阶面内全部文字(badge / label / sub)的并集矩形 */
  labelRect: Rect;
  badgeRect?: Rect;
  card?: { id: string; rect: Rect; text: string };
  tone: Tone;
  variant: Variant;
};

export type StaircaseChromePlan = {
  texts: SceneText[];
  headerRect: Rect | null;
  footerRect: Rect | null;
};

export type StaircasePlan = {
  direction: StaircaseDirection;
  steps: StaircaseStepPlan[];
  baseline: { y: number; x0: number; x1: number };
  arrow?: { embedId: string; rect: Rect; start: Pt; end: Pt };
  /** 全部台阶方块的外接矩形(不含上方卡片与箭头走廊) */
  row: Rect;
  width: number;
  height: number;
  maxWidth: number;
  chrome?: StaircaseChromePlan;
};

const readTone = (v: unknown, field: string): Tone | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(TONES as readonly string[]).includes(v)) {
    throw new ShapeInputError(SHAPE, field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `tone 只认 ${TONES.join(' / ')}`);
  }
  return v as Tone;
};

const readVariant = (v: unknown, field: string): Variant | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(VARIANTS as readonly string[]).includes(v)) {
    throw new ShapeInputError(SHAPE, field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `variant 只认 ${VARIANTS.join(' / ')}`);
  }
  return v as Variant;
};

type ChromeEntry = {
  part: 'title' | 'sub' | 'footer';
  index: number | null;
  content: string;
  fontSize?: number;
  weight?: number;
};

const chromeEntriesOf = (chrome: ReturnType<typeof readDiagramChrome>): ChromeEntry[] => {
  if (!chrome) return [];
  const out: ChromeEntry[] = [{
    part: 'title', index: null, content: chrome.title,
    fontSize: HEADING_LAYOUT.title.fontSize, weight: HEADING_LAYOUT.title.weight,
  }];
  if (chrome.sub !== null) {
    out.push({ part: 'sub', index: null, content: chrome.sub, fontSize: HEADING_LAYOUT.sub.fontSize, weight: HEADING_LAYOUT.sub.weight });
  }
  chrome.footers.forEach((content, i) => {
    out.push({ part: 'footer', index: i, content });
  });
  return out;
};

const noteAt = (entry: ChromeEntry, id: string, x: number, top: number, fitH: number): SceneText => textNote({
  id,
  content: entry.content,
  anchor: 'start',
  ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}),
  ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
  at: { x, y: round1(top + fitH / 2) },
});

type PreparedStep = {
  spec: StaircaseStepSpec;
  tone: Tone;
  variant: Variant;
  badge?: { text: string; fit: ReturnType<typeof textFit> };
  labelFit: ReturnType<typeof textFit>;
  subFit?: { text: string; fit: ReturnType<typeof textFit> };
  faceW: number;
  groupH: number;
  needH: number;
};

/** 给定统一列宽 colW, 为带 card 的台阶折行并算卡盒; 返回按 steps 下标对齐的表 */
const wrapCards = (
  prepared: readonly PreparedStep[], colW: number, treadGap: number, level: 'standard' | 'showcase',
): Array<{ text: string; w: number; h: number } | null> => {
  const inset = THRESHOLDS[level].labelInset;
  const cardW = colW - treadGap;
  const budget = cardW - 2 * inset;
  return prepared.map((p) => {
    if (p.spec.card === undefined) return null;
    const wrap = wrapToWidth({ text: p.spec.card, maxWidth: budget, fontSize: CARD_FONT_SIZE, weight: 400 });
    const text = wrap.lines.join('\n');
    const fit = nodeFit({ label: text, fontSize: CARD_FONT_SIZE, weight: 400, level });
    return { text, w: fit.w, h: fit.h };
  });
};

/**
 * 阶梯演进 Scene Builder: `{ steps, direction?, stepW?, ...chrome }` → `{ scene, options, plan }`。
 * 宽度只由版式旋钮与文字反算决定; 台阶方块相连、基线对齐, 说明卡与箭头在上方留白区。
 */
export function buildStaircaseScene(spec: StaircaseSceneSpec): BuiltDiagram<StaircasePlan> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError(SHAPE, 'spec', '不是对象', '入参是 { steps, direction?, ...chrome }');
  }
  const { level, theme, maxWidth } = resolvePatternBase(spec, SHAPE);
  const chrome = readDiagramChrome(spec, SHAPE);
  const knobs = resolveKnobs(SHAPE, STAIRCASE_DEFAULTS, spec);
  const direction = spec.direction ?? 'up-right';
  assertOneOf(SHAPE, 'direction', direction, DIRECTIONS);
  if (spec.showArrow !== undefined && typeof spec.showArrow !== 'boolean') {
    throw new ShapeInputError(SHAPE, 'showArrow', `不是布尔值(拿到 ${typeof spec.showArrow})`, 'showArrow 只认 true / false');
  }
  const showArrow = spec.showArrow ?? true;
  for (const key of ['stepW', 'stepH', 'riser'] as const) {
    if (!(knobs[key] > 0)) {
      throw new ShapeInputError(SHAPE, key, `须为正数(拿到 ${knobs[key]})`, '台阶宽高与抬升量都必须 > 0');
    }
  }
  const nodeGap = THRESHOLDS[level].nodeGap;
  if (knobs.treadGap < nodeGap) {
    throw new ShapeInputError(SHAPE, 'treadGap', `${knobs.treadGap}px 小于 ${level} 档 nodeGap ${nodeGap}px`, `调大 treadGap 到至少 ${nodeGap}px`);
  }
  if (showArrow && knobs.arrowSpace < 48) {
    throw new ShapeInputError(SHAPE, 'arrowSpace', `太小(${knobs.arrowSpace} < 48px)`, '顶部箭头走廊至少 48px 高才容得下斜线与箭头头部');
  }

  const steps = spec.steps;
  if (!Array.isArray(steps) || steps.length === 0) {
    throw new ShapeInputError(SHAPE, 'steps', '是空数组', '至少一级台阶; 数组顺序即 L1 → Ln 逻辑顺序');
  }
  const seenIds = new Set<string>();
  const labelSize = NODE_TEXT_LAYOUT.fontSize;
  const subSize = labelSize - NODE_TEXT_LAYOUT.subSizeDelta;
  const prepared: PreparedStep[] = steps.map((s, i) => {
    if (!s || typeof s !== 'object') {
      throw new ShapeInputError(SHAPE, `steps[${i}]`, '不是对象', '每级台阶给 { id, label, sub?, badge?, card?, tone?, variant? }');
    }
    if (typeof s.id !== 'string' || s.id.length === 0) {
      throw new ShapeInputError(SHAPE, `steps[${i}].id`, '缺失或空串', '台阶 id 唯一非空, 用于 plan 与说明卡 SceneNode id');
    }
    if (seenIds.has(s.id)) {
      throw new ShapeInputError(SHAPE, `steps[${i}].id`, `与前面的台阶重名(${s.id})`, '台阶 id 必须唯一');
    }
    seenIds.add(s.id);
    if (typeof s.label !== 'string' || s.label.length === 0) {
      throw new ShapeInputError(SHAPE, `steps[${i}].label`, '缺失或空串', '每级台阶要有非空主标签');
    }
    for (const key of ['sub', 'badge', 'card'] as const) {
      if (s[key] !== undefined && (typeof s[key] !== 'string' || s[key]!.length === 0)) {
        throw new ShapeInputError(SHAPE, `steps[${i}].${key}`, s[key] === '' ? '是空串' : '不是字符串', `${key} 可选; 给了就得是非空文案`);
      }
    }
    readTone(s.tone, `steps[${i}].tone`);
    readVariant(s.variant, `steps[${i}].variant`);

    const badge = s.badge !== undefined ? { text: s.badge, fit: textFit({ content: s.badge, fontSize: 11, weight: 600 }) } : undefined;
    const labelFit = textFit({ content: s.label, fontSize: labelSize, weight: NODE_TEXT_LAYOUT.weight });
    const subFit = s.sub !== undefined
      ? { text: s.sub, fit: textFit({ content: s.sub, fontSize: subSize, weight: 400 }) }
      : undefined;
    const faceW = Math.max(badge?.fit.w ?? 0, labelFit.w, subFit?.fit.w ?? 0);
    const heights = [badge?.fit.h, labelFit.h, subFit?.fit.h].filter((h): h is number => h !== undefined);
    const groupH = heights.reduce((a, b) => a + b, 0) + 2 * (heights.length - 1);
    const needH = FACE_TOP_PAD + groupH + FACE_BOTTOM_PAD;
    return {
      spec: s, tone: readTone(s.tone, 'tone') ?? 'slate', variant: readVariant(s.variant, 'variant') ?? 'tint',
      ...(badge ? { badge } : {}), labelFit, ...(subFit ? { subFit } : {}), faceW, groupH, needH,
    };
  });

  // ① 两遍列宽预算: 先按初始 colW 折行, 若有超长不可断词撑宽 nodeFit 就把 colW 顶开再折一次
  const colW0 = Math.ceil(Math.max(
    knobs.stepW, knobs.treadGap + 48,
    ...prepared.map((p) => p.faceW + 2 * FACE_PAD_X),
  ));
  const cardsPass1 = wrapCards(prepared, colW0, knobs.treadGap, level);
  const maxCardW1 = cardsPass1.reduce((m, c) => (c ? Math.max(m, c.w) : m), 0);
  const colW = Math.ceil(Math.max(colW0, maxCardW1 + knobs.treadGap));
  const cardW = round1(colW - knobs.treadGap);
  const cards = wrapCards(prepared, colW, knobs.treadGap, level);
  const hasCards = cards.some((c) => c !== null);
  const cardH = hasCards ? Math.ceil(Math.max(CARD_MIN_H, ...cards.map((c) => (c ? c.h : 0)))) : 0;

  // ② 台阶高度反解: H_i = firstStepH + i×riser 且 H_i ≥ needH_i → firstStepH ≥ max_i(needH_i − i×riser)
  const n = steps.length;
  const firstStepH = Math.ceil(Math.max(
    knobs.stepH,
    ...prepared.map((p, i) => p.needH - i * knobs.riser),
  ));
  const maxBlockH = round1(firstStepH + (n - 1) * knobs.riser);
  const maxAbove = round1(Math.max(...prepared.map((_p, i) => {
    const h = round1(firstStepH + i * knobs.riser);
    return h + (cards[i] ? knobs.cardGap + cardH : 0);
  }), maxBlockH));

  const contentW = round1(n * colW);
  const entries = chromeEntriesOf(chrome);
  const measured = entries.map((entry) => ({
    entry,
    fit: textFit({
      content: entry.content,
      ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}),
      ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
      anchor: 'start',
    }),
  }));
  const maxChromeW = measured.length ? Math.max(...measured.map((m) => m.fit.w)) : 0;
  const spanW = Math.max(contentW, maxChromeW);
  const canvasW = round1(spanW + 2 * knobs.margin);
  if (canvasW > maxWidth + 1e-9) {
    const over = round1(canvasW - maxWidth);
    throw new ShapeInputError(
      SHAPE, 'maxWidth',
      `自然宽 ${canvasW}px(内容 ${round1(contentW)} + 留白 ${round1(2 * knobs.margin)}${maxChromeW > contentW ? `, 页眉 / 页脚最宽文案 ${round1(maxChromeW)}` : ''}) 超出预算 ${maxWidth}px 共 ${over}px`,
      `缩短台阶 / 卡片 / 页眉页脚文案, 减小 stepW 或 treadGap, 或把 maxWidth 提到至少 ${canvasW}px`,
    );
  }

  const headerEntries = measured.filter((m) => m.entry.part !== 'footer');
  const footerEntries = measured.filter((m) => m.entry.part === 'footer');
  const headerNotes: SceneText[] = [];
  const footerNotes: SceneText[] = [];
  let headerRect: Rect | null = null;
  let footerRect: Rect | null = null;
  let contentTop = knobs.margin;
  if (headerEntries.length) {
    const rects: Rect[] = [];
    let cursorY = knobs.margin;
    for (const { entry, fit } of headerEntries) {
      const note = noteAt(entry, `st-chrome-${entry.part}`, knobs.margin, cursorY, fit.h);
      headerNotes.push(note);
      rects.push(note.rect);
      cursorY += fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = bounds(rects)!;
    contentTop = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }
  const originX = round1(knobs.margin + (spanW - contentW) / 2);
  const arrowBandH = showArrow ? knobs.arrowSpace : 0;
  const baselineY = round1(contentTop + arrowBandH + maxAbove);

  // ③ 逐台阶: 无缝相接的矩形台阶身(embed) + 面内文字组(SceneText) + 上方说明卡(SceneNode)
  const stepEmbeds: SceneEmbed[] = [];
  const faceTexts: SceneText[] = [];
  const cardNodes: SceneNode[] = [];
  const stepPlans: StaircaseStepPlan[] = [];
  const highestBlockY = round1(baselineY - maxBlockH);

  prepared.forEach((p, i) => {
    const slot = direction === 'up-right' ? i : n - 1 - i;
    const x = round1(originX + slot * colW);
    const h = round1(firstStepH + i * knobs.riser);
    const topY = round1(baselineY - h);
    const rect: Rect = { x, y: topY, w: colW, h };
    const points: Pt[] = [
      { x, y: topY },
      { x: round1(x + colW), y: topY },
      { x: round1(x + colW), y: round1(topY + h) },
      { x, y: round1(topY + h) },
    ];
    const st = toneStyle(theme, p.tone, p.variant);
    const embedId = `st-step-${p.spec.id}`;
    const localD = points.map((q, k) => `${k === 0 ? 'M' : 'L'} ${fmt(round1(q.x - x))} ${fmt(round1(q.y - topY))}`).join(' ') + ' Z';
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${colW} ${h}" width="${colW}" height="${h}">`
      + `<path d="${localD}" fill="${st.fill}" stroke="${st.stroke}" stroke-width="${st.strokeWidth}" stroke-linejoin="round" data-shape="stair-step"/>`
      + '</svg>';
    stepEmbeds.push({ id: embedId, rect, asset: embedAsset(markup, { name: embedId }) });

    const cx = round1(x + colW / 2);
    let cursor = round1(topY + FACE_TOP_PAD);
    const notes: SceneText[] = [];
    let badgeNote: SceneText | undefined;
    if (p.badge) {
      badgeNote = textNote({
        id: `st-step-${p.spec.id}-badge`, content: p.badge.text, anchor: 'middle',
        fontSize: 11, weight: 600, color: st.text,
        at: { x: cx, y: round1(cursor + p.badge.fit.h / 2) },
      });
      notes.push(badgeNote);
      cursor = round1(cursor + p.badge.fit.h + 2);
    }
    notes.push(textNote({
      id: `st-step-${p.spec.id}-label`, content: p.spec.label, anchor: 'middle',
      fontSize: labelSize, weight: NODE_TEXT_LAYOUT.weight, color: st.text,
      at: { x: cx, y: round1(cursor + p.labelFit.h / 2) },
    }));
    cursor = round1(cursor + p.labelFit.h + 2);
    if (p.subFit) {
      notes.push(textNote({
        id: `st-step-${p.spec.id}-sub`, content: p.subFit.text, anchor: 'middle',
        fontSize: subSize, weight: 400, color: st.text,
        at: { x: cx, y: round1(cursor + p.subFit.fit.h / 2) },
      }));
    }
    faceTexts.push(...notes);

    const stepPlan: StaircaseStepPlan = {
      id: p.spec.id, index: i, rect, points, topY, height: h,
      labelRect: bounds(notes.map((t) => t.rect))!, tone: p.tone, variant: p.variant,
      ...(badgeNote ? { badgeRect: badgeNote.rect } : {}),
    };
    const cardData = cards[i];
    if (cardData && p.spec.card !== undefined) {
      const cardX = round1(x + (colW - cardW) / 2);
      const cardTop = round1(topY - knobs.cardGap - cardH);
      const cardRect: Rect = { x: cardX, y: cardTop, w: cardW, h: cardH };
      cardNodes.push({
        id: p.spec.id,
        rect: cardRect,
        label: cardData.text,
        fontSize: CARD_FONT_SIZE,
        weight: 400,
        align: 'center',
        tone: p.tone,
        variant: 'outline',
      });
      stepPlan.card = { id: p.spec.id, rect: cardRect, text: cardData.text };
    }
    stepPlans.push(stepPlan);
  });

  // ④ 水平基线素材(画在台阶身之后, 连续压住各台阶底缘) + 顶部留白走廊里的斜向引导箭头
  const baselineId = 'st-baseline';
  const baselineRect: Rect = { x: originX, y: round1(baselineY - 1), w: contentW, h: 2 };
  const baselineMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${contentW} 2" width="${contentW}" height="2">`
    + `<path d="M 0 1 L ${contentW} 1" fill="none" stroke="${theme.edge}" stroke-width="1.5" data-shape="stair-baseline"/>`
    + '</svg>';
  const baselineEmbed: SceneEmbed = {
    id: baselineId, rect: baselineRect, asset: embedAsset(baselineMarkup, { name: baselineId }),
  };
  const embeds: SceneEmbed[] = [...stepEmbeds, baselineEmbed];

  let arrowPlan: StaircasePlan['arrow'];
  if (showArrow) {
    const firstSlot = direction === 'up-right' ? 0 : n - 1;
    const lastSlot = direction === 'up-right' ? n - 1 : 0;
    const arrowRect: Rect = { x: originX, y: contentTop, w: contentW, h: knobs.arrowSpace };
    const sLocal: Pt = { x: round1(firstSlot * colW + colW / 2), y: round1(knobs.arrowSpace - 16) };
    const tipLocal: Pt = { x: round1(lastSlot * colW + colW / 2), y: 22 };
    const dx = tipLocal.x - sLocal.x;
    const dy = tipLocal.y - sLocal.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const shaftEndX = tipLocal.x - ux * 9;
    const shaftEndY = tipLocal.y - uy * 9;
    const baseX = tipLocal.x - ux * 11;
    const baseY = tipLocal.y - uy * 11;
    const w1x = round1(baseX + nx * 6);
    const w1y = round1(baseY + ny * 6);
    const w2x = round1(baseX - nx * 6);
    const w2y = round1(baseY - ny * 6);
    const dShaft = `M ${fmt(sLocal.x)} ${fmt(sLocal.y)} L ${fmt(round1(shaftEndX))} ${fmt(round1(shaftEndY))}`;
    const dHead = `M ${fmt(tipLocal.x)} ${fmt(tipLocal.y)} L ${fmt(w1x)} ${fmt(w1y)} L ${fmt(w2x)} ${fmt(w2y)} Z`;
    const arrowId = 'st-guide-arrow';
    const arrowMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${arrowRect.w} ${arrowRect.h}" width="${arrowRect.w}" height="${arrowRect.h}">`
      + `<path d="${dShaft}" fill="none" stroke="${theme.edge}" stroke-width="2" stroke-linecap="round" data-shape="stair-guide-shaft"/>`
      + `<path d="${dHead}" fill="${theme.edge}" stroke="none" data-shape="stair-guide-head"/>`
      + '</svg>';
    embeds.push({ id: arrowId, rect: arrowRect, asset: embedAsset(arrowMarkup, { name: arrowId }) });
    arrowPlan = {
      embedId: arrowId,
      rect: arrowRect,
      start: { x: round1(arrowRect.x + sLocal.x), y: round1(arrowRect.y + sLocal.y) },
      end: { x: round1(arrowRect.x + tipLocal.x), y: round1(arrowRect.y + tipLocal.y) },
    };
  }

  // ⑤ 页脚 + 画布高 + 组装返回
  const contentBottom = round1(baselineY + 1);
  let canvasH: number;
  if (footerEntries.length) {
    const rects: Rect[] = [];
    let fy = round1(contentBottom + BORDER_CLEARANCE);
    for (const { entry, fit } of footerEntries) {
      const note = noteAt(entry, `st-chrome-footer-${entry.index ?? 0}`, knobs.margin, fy, fit.h);
      footerNotes.push(note);
      rects.push(note.rect);
      fy += fit.h + HEADING_LAYOUT.rowGap;
    }
    footerRect = bounds(rects)!;
    canvasH = round1(footerRect.y + footerRect.h + knobs.margin);
  } else {
    canvasH = round1(contentBottom + knobs.margin);
  }

  const scene: Scene = {
    width: canvasW,
    height: canvasH,
    nodes: cardNodes,
    edges: [],
    labels: [],
    texts: [...headerNotes, ...faceTexts, ...footerNotes],
    groups: [],
    embeds,
  };

  const plan: StaircasePlan = {
    direction,
    steps: stepPlans,
    baseline: { y: baselineY, x0: originX, x1: round1(originX + contentW) },
    ...(arrowPlan ? { arrow: arrowPlan } : {}),
    row: { x: originX, y: highestBlockY, w: contentW, h: maxBlockH },
    width: canvasW,
    height: canvasH,
    maxWidth,
  };
  if (entries.length > 0) {
    plan.chrome = { texts: [...headerNotes, ...footerNotes], headerRect, footerRect };
  }

  const options: ExportOptions = {
    level,
    theme,
    fit: spec.fit === undefined ? { ...PATTERNS_DEFAULTS.fit } : spec.fit,
    ...(spec.title !== undefined ? { title: spec.title } : {}),
    ...(spec.nodeStyles !== undefined ? { nodeStyles: spec.nodeStyles } : {}),
    ...(spec.groupStyles !== undefined ? { groupStyles: spec.groupStyles } : {}),
    ...(spec.edgeStyles !== undefined ? { edgeStyles: spec.edgeStyles } : {}),
  };
  return { scene, options, plan };
}
