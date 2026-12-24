// =====================================================================
// patterns/trapezoid · M2 梯形叠层(金字塔 / 逻辑漏斗)场景级 Builder
//
// 纯几何无比例尺模式: 层宽只由 `minTopWidth` / `maxBottomWidth` 与 index 线性插值决定,
// 绝不读取任何 value / 百分比字段。index 0 永远是画布最上面那一层:
//   · `pyramid`(缺省): 窄端在顶、宽端在底, `rect.w` 自上而下单调不减
//   · `funnel`: 宽端在顶、窄端在底, `rect.w` 自上而下单调不增
// 相邻层的上下边宽按连续斜率插值(层间留 `layerGap` 竖缝), 每层自身仍是一个平顶/平底梯形。
//
// 渲染与文字净空:
//   · 梯形轮廓经 `embedAsset` + `Scene.embeds` 上屏(纯 `<path>` 零文字, 不改内核 shape 词表)
//   · 层内 label / sub 用 `SceneText` 居中放在最窄截面(min(topW, botW))内缩出的安全槽里;
//     窄端宽度不够时自动把两端基准宽顶到 `最大文字宽 + 2×安全内缩`, 不画放不下字的尖顶假金字塔
//   · callouts 走右侧定宽标注列(`wrapToWidth` 折行 + `textFit` 同源), 引出线是正交 2 点
//     `SceneEdge`(`free: 'both'`, 文字 `owner` 指回自家边), 并默认 `edgeStyles[id].end = 'none'`
//     关掉默认箭头, 让引线保持干净的引线观感
// =====================================================================

import { ShapeInputError, assertFiniteNumber, assertOneOf, resolveKnobs } from '../guard.js';
import { type Pt, type Rect, fmt, round1 } from '../geometry/vec.js';
import { bounds } from '../geometry/box.js';
import { nodeFit, textFit, textNote, wrapToWidth } from '../knives/fit.js';
import { HEADING_LAYOUT } from '../shapes/heading.js';
import { NODE_TEXT_LAYOUT } from '../shapes/node.js';
import { BORDER_CLEARANCE } from '../knives/cluster.js';
import { TONES, toneStyle, type Tone, type Variant } from '../theme.js';
import { embedAsset } from '../embed/svg-asset.js';
import type { ExportOptions } from '../export.js';
import type { Scene, SceneEdge, SceneText } from '../knives/audit.js';
import type { SceneEmbed } from '../shapes/embed.js';
import {
  PATTERNS_DEFAULTS, readDiagramChrome, resolvePatternBase,
  type BuiltDiagram, type DiagramChrome,
} from './contract.js';

export type TrapezoidMode = 'pyramid' | 'funnel';

export type TrapezoidLayerSpec = {
  id: string;
  label: string;
  sub?: string;
  tone?: Tone;
  variant?: Variant;
};

export type TrapezoidSceneSpec = DiagramChrome & {
  mode?: TrapezoidMode;
  /** 层数组: index 0 = 画布最顶层 */
  layers: readonly TrapezoidLayerSpec[];
  /** layerId → 右侧标注文案(按 `calloutWidth` 自动折行); 键必须是已声明 layer id */
  callouts?: Readonly<Record<string, string>>;
  /** 窄端基准宽(px, 缺省 200); 文字装不下会自动加宽 */
  minTopWidth?: number;
  /** 宽端基准宽(px, 缺省 460, 须 ≥ minTopWidth) */
  maxBottomWidth?: number;
  /** 单层最小高(px, 缺省 68); 层文字或标注装不下会自动加高 */
  layerH?: number;
  /** 相邻层竖向细缝(px, 缺省 8) */
  layerGap?: number;
  /** 右侧标注列文字折行宽度预算(px, 缺省 210) */
  calloutWidth?: number;
  /** 叠层最宽处右缘到标注文字左缘的水平距离(px, 缺省 56, 须 ≥ 24 给引线留可见长度) */
  calloutGap?: number;
  margin?: number;
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
  fit?: ExportOptions['fit'];
};

export const TRAPEZOID_DEFAULTS = {
  minTopWidth: 200,
  maxBottomWidth: 460,
  layerH: 68,
  layerGap: 8,
  calloutWidth: 210,
  calloutGap: 56,
  margin: PATTERNS_DEFAULTS.margin,
} as const;

const SHAPE = 'buildTrapezoidScene';
const VARIANTS: readonly Variant[] = ['outline', 'tint', 'solid'];
/** 文字槽相对窄端截面的单侧内缩(px): 保证斜边与文字间始终有可见呼吸带 */
const TEXT_INSET_X = 18;
const TEXT_PAD_Y = 10;
const CALLOUT_FONT_SIZE = 12;
const LEADER_TEXT_GAP = 14;

export type TrapezoidCalloutPlan = {
  /** 折行后的实际上屏文案 */
  text: string;
  textId: string;
  rect: Rect;
  edgeId: string;
  edgePoints: Pt[];
  /** 梯形右侧边中点(引出线起点) */
  anchor: Pt;
};

export type TrapezoidLayerPlan = {
  id: string;
  index: number;
  /** 梯形外接矩形(与 embed.rect 完全一致) */
  rect: Rect;
  inkRect: Rect;
  /** 4 顶点顺时针(左上 → 右上 → 右下 → 左下) */
  points: Pt[];
  topW: number;
  botW: number;
  /** min(topW, botW) —— 文字槽宽度的几何上限来源 */
  minCrossW: number;
  /** 层内 label/sub 实际文字块的并集矩形 */
  labelRect: Rect;
  tone: Tone;
  variant: Variant;
  callout?: TrapezoidCalloutPlan;
};

export type TrapezoidChromePlan = {
  texts: SceneText[];
  headerRect: Rect | null;
  footerRect: Rect | null;
};

export type TrapezoidPlan = {
  mode: TrapezoidMode;
  layers: TrapezoidLayerPlan[];
  /** 叠层整体外接矩形(最宽层决定左右边界) */
  stack: Rect;
  width: number;
  height: number;
  maxWidth: number;
  chrome?: TrapezoidChromePlan;
};

/**
 * 等腰梯形 4 顶点(全 y-down, 顺时针): 上边宽 topW、下边宽 botW、高 h, 水平中心 cx、顶 y。
 * 纯函数, 坐标 `round1`; 非有限值或宽高 ≤ 0 当场抛 `ShapeInputError`。
 */
export function trapezoidPoints(cx: number, y: number, topW: number, botW: number, h: number): Pt[] {
  assertFiniteNumber('trapezoidPoints', 'cx', cx, '梯形中心 x 必须是有限数');
  assertFiniteNumber('trapezoidPoints', 'y', y, '梯形顶边 y 必须是有限数');
  for (const [name, v] of [['topW', topW], ['botW', botW], ['h', h]] as const) {
    assertFiniteNumber('trapezoidPoints', name, v, '梯形宽度与高度是尺寸, 必须有限且 > 0');
    if (!(v > 0)) {
      throw new ShapeInputError('trapezoidPoints', name, `须为正数(拿到 ${v})`, '梯形上下底宽与高都必须 > 0');
    }
  }
  return [
    { x: round1(cx - topW / 2), y: round1(y) },
    { x: round1(cx + topW / 2), y: round1(y) },
    { x: round1(cx + botW / 2), y: round1(y + h) },
    { x: round1(cx - botW / 2), y: round1(y + h) },
  ];
}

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

const polygonMarkup = (rect: Rect, points: readonly Pt[], fill: string, stroke: string, strokeWidth: number): string => {
  const d = points.map((p, k) => `${k === 0 ? 'M' : 'L'} ${fmt(round1(p.x - rect.x))} ${fmt(round1(p.y - rect.y))}`).join(' ') + ' Z';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${rect.w} ${rect.h}" width="${rect.w}" height="${rect.h}">`
    + `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" data-shape="trapezoid"/>`
    + '</svg>';
};

/**
 * M2 梯形叠层 Scene Builder: `{ layers, mode?, callouts?, ...chrome }` → `{ scene, options, plan }`。
 * 层宽是版式均分旋钮而非数据比例尺; 文字槽按最窄截面内缩, 右侧标注自动折行并配正交引线。
 */
export function buildTrapezoidScene(spec: TrapezoidSceneSpec): BuiltDiagram<TrapezoidPlan> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError(SHAPE, 'spec', '不是对象', '入参是 { layers, mode?, callouts?, ...chrome }');
  }
  const { level, theme, maxWidth } = resolvePatternBase(spec, SHAPE);
  const chrome = readDiagramChrome(spec, SHAPE);
  const mode = spec.mode ?? 'pyramid';
  assertOneOf(SHAPE, 'mode', mode, ['pyramid', 'funnel']);
  const knobs = resolveKnobs(SHAPE, TRAPEZOID_DEFAULTS, spec);
  for (const key of ['minTopWidth', 'maxBottomWidth', 'layerH', 'calloutWidth'] as const) {
    if (!(knobs[key] > 0)) {
      throw new ShapeInputError(SHAPE, key, `须为正数(拿到 ${knobs[key]})`, '宽度与层高尺寸必须 > 0');
    }
  }
  if (knobs.maxBottomWidth < knobs.minTopWidth) {
    throw new ShapeInputError(
      SHAPE, 'maxBottomWidth', `小于窄端基准宽 minTopWidth(${knobs.maxBottomWidth} < ${knobs.minTopWidth})`,
      'maxBottomWidth 是宽端基准宽, 必须 ≥ minTopWidth(窄端基准宽)',
    );
  }
  if (knobs.calloutGap < 24) {
    throw new ShapeInputError(SHAPE, 'calloutGap', `太小(${knobs.calloutGap} < 24px)`, '标注列与叠层间至少留 24px, 引线才画得出来');
  }

  const layers = spec.layers;
  if (!Array.isArray(layers) || layers.length === 0) {
    throw new ShapeInputError(SHAPE, 'layers', '是空数组', '至少一层; index 0 是画布最顶层');
  }
  const layerIds = new Set<string>();
  const preparedLayers = layers.map((layer, i) => {
    if (!layer || typeof layer !== 'object') {
      throw new ShapeInputError(SHAPE, `layers[${i}]`, '不是对象', '每层给 { id, label, sub?, tone?, variant? }');
    }
    if (typeof layer.id !== 'string' || layer.id.length === 0) {
      throw new ShapeInputError(SHAPE, `layers[${i}].id`, '缺失或空串', '层 id 必须唯一非空, 供 callouts 键与 plan 对账');
    }
    if (layerIds.has(layer.id)) {
      throw new ShapeInputError(SHAPE, `layers[${i}].id`, `与前面的层重名(${layer.id})`, '层 id 必须唯一');
    }
    layerIds.add(layer.id);
    if (typeof layer.label !== 'string' || layer.label.length === 0) {
      throw new ShapeInputError(SHAPE, `layers[${i}].label`, '缺失或空串', '层要有非空主标签, 别画一块空白梯形');
    }
    if (layer.sub !== undefined && (typeof layer.sub !== 'string' || layer.sub.length === 0)) {
      throw new ShapeInputError(SHAPE, `layers[${i}].sub`, layer.sub === '' ? '是空串' : `不是字符串(${typeof layer.sub})`, 'sub 可选; 给了就得是非空文案');
    }
    readTone(layer.tone, `layers[${i}].tone`);
    readVariant(layer.variant, `layers[${i}].variant`);
    return { layer, fit: nodeFit({ label: layer.label, sub: layer.sub, level }) };
  });

  // ② callouts 映射与文案守卫: 键必须是已声明层 id, 值非空; 折行后用 textFit 同源算盒
  const rawCallouts = spec.callouts;
  if (rawCallouts !== undefined && (rawCallouts === null || typeof rawCallouts !== 'object' || Array.isArray(rawCallouts))) {
    throw new ShapeInputError(SHAPE, 'callouts', '不是对象', 'callouts 是 { [layerId]: 文案 } 的映射');
  }
  if (rawCallouts) {
    for (const key of Object.keys(rawCallouts)) {
      if (!layerIds.has(key)) {
        throw new ShapeInputError(SHAPE, `callouts.${key}`, '不是已声明的层 id', `已知层: ${[...layerIds].join(' / ')}`);
      }
      const v: unknown = rawCallouts[key];
      if (typeof v !== 'string' || v.length === 0) {
        throw new ShapeInputError(SHAPE, `callouts.${key}`, typeof v === 'string' ? '是空串' : '不是字符串', '标注文案给了就得是非空字符串');
      }
    }
  }
  const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);
  const preparedCallouts = new Map<string, { content: string; fitW: number; fitH: number }>();
  layers.forEach((layer) => {
    if (!rawCallouts || !hasOwn(rawCallouts, layer.id)) return;
    const wrap = wrapToWidth({ text: rawCallouts[layer.id], maxWidth: knobs.calloutWidth, fontSize: CALLOUT_FONT_SIZE, weight: 400 });
    const content = wrap.lines.join('\n');
    const fit = textFit({ content, fontSize: CALLOUT_FONT_SIZE, weight: 400, anchor: 'start' });
    preparedCallouts.set(layer.id, { content, fitW: fit.w, fitH: fit.h });
  });

  // ③ 文字反算版式下限: 窄端自动顶宽(保证每层最窄截面都装得下 label/sub + 两侧内缩), 层高同理
  const maxNeedCrossW = Math.max(...preparedLayers.map((p) => p.fit.w + 2 * TEXT_INSET_X));
  const effNarrowW = Math.max(knobs.minTopWidth, maxNeedCrossW);
  const effWideW = Math.max(knobs.maxBottomWidth, maxNeedCrossW);
  const maxCalloutFitH = preparedCallouts.size ? Math.max(...[...preparedCallouts.values()].map((c) => c.fitH)) : 0;
  const layerH = Math.ceil(Math.max(knobs.layerH, ...preparedLayers.map((p) => p.fit.h + 2 * TEXT_PAD_Y), maxCalloutFitH + 8));
  const pitch = layerH + knobs.layerGap;
  const n = layers.length;
  const stackSpanH = n * layerH + (n - 1) * knobs.layerGap;
  const topStackW = mode === 'pyramid' ? effNarrowW : effWideW;
  const botStackW = mode === 'pyramid' ? effWideW : effNarrowW;
  const widthAtLocalY = (ly: number): number => topStackW + (botStackW - topStackW) * (ly / stackSpanH);

  const localBands = preparedLayers.map((p, i) => {
    const yLocal = i * pitch;
    const topW = widthAtLocalY(yLocal);
    const botW = widthAtLocalY(yLocal + layerH);
    return { ...p, yLocal, topW, botW, outerW: Math.max(topW, botW) };
  });
  const stackW = round1(Math.max(...localBands.map((b) => b.outerW)));
  const calloutColW = preparedCallouts.size ? Math.max(...[...preparedCallouts.values()].map((c) => c.fitW)) : 0;
  const hasCallouts = preparedCallouts.size > 0;
  const contentW = round1(stackW + (hasCallouts ? knobs.calloutGap + calloutColW : 0));

  // ④ chrome 与画布预算(同 value-chain 口径, 内容块在 spanW 内水平居中)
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
      `缩短层文字 / callout / 页眉页脚文案, 调小 maxBottomWidth 或 calloutWidth, 或把 maxWidth 提到至少 ${canvasW}px`,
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
      const note = noteAt(entry, `tz-chrome-${entry.part}`, knobs.margin, cursorY, fit.h);
      headerNotes.push(note);
      rects.push(note.rect);
      cursorY += fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = bounds(rects)!;
    contentTop = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }
  const originX = round1(knobs.margin + (spanW - contentW) / 2);
  const originY = contentTop;
  const stackCx = round1(originX + stackW / 2);

  // ⑤ 逐层多边形 / 层内文字 / 右侧 callout 与引线
  const embeds: SceneEmbed[] = [];
  const edges: SceneEdge[] = [];
  const calloutTexts: SceneText[] = [];
  const layerTexts: SceneText[] = [];
  const layerPlans: TrapezoidLayerPlan[] = [];
  const calloutLeftX = round1(originX + stackW + knobs.calloutGap);

  localBands.forEach((band, i) => {
    const layer = band.layer;
    const y = round1(originY + band.yLocal);
    const cx = stackCx;
    const points = trapezoidPoints(cx, y, round1(band.topW), round1(band.botW), layerH);
    const xs = points.map((p) => p.x);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const rect: Rect = { x: round1(minX), y: round1(y), w: round1(maxX - minX), h: round1(layerH) };
    const topW = round1(points[1].x - points[0].x);
    const botW = round1(points[2].x - points[3].x);
    const minCrossW = round1(Math.min(topW, botW));

    const tone = readTone(layer.tone, 'layer.tone') ?? 'slate';
    const variant = readVariant(layer.variant, 'layer.variant') ?? 'tint';
    const st = toneStyle(theme, tone, variant);
    const embedId = `tz-layer-${layer.id}`;
    embeds.push({
      id: embedId,
      rect,
      asset: embedAsset(polygonMarkup(rect, points, st.fill, st.stroke, st.strokeWidth), { name: embedId }),
    });

    const size = NODE_TEXT_LAYOUT.fontSize;
    const labelFit = textFit({ content: layer.label, fontSize: size, weight: NODE_TEXT_LAYOUT.weight, anchor: 'middle' });
    const subFit = layer.sub !== undefined
      ? textFit({ content: layer.sub, fontSize: size - NODE_TEXT_LAYOUT.subSizeDelta, weight: 400, anchor: 'middle' })
      : null;
    const lineGap = 2;
    const totalH = labelFit.h + (subFit ? lineGap + subFit.h : 0);
    let ty = round1(rect.y + rect.h / 2 - totalH / 2);
    const labelNotes: SceneText[] = [];
    const labelNote = textNote({
      id: `tz-layer-${layer.id}-label`, content: layer.label, anchor: 'middle',
      fontSize: size, weight: NODE_TEXT_LAYOUT.weight, color: st.text,
      at: { x: cx, y: round1(ty + labelFit.h / 2) },
    });
    labelNotes.push(labelNote);
    ty = round1(ty + labelFit.h + lineGap);
    if (subFit && layer.sub !== undefined) {
      labelNotes.push(textNote({
        id: `tz-layer-${layer.id}-sub`, content: layer.sub, anchor: 'middle',
        fontSize: size - NODE_TEXT_LAYOUT.subSizeDelta, weight: 400, color: st.text,
        at: { x: cx, y: round1(ty + subFit.h / 2) },
      }));
    }
    const labelRect = bounds(labelNotes.map((t) => t.rect))!;
    layerTexts.push(...labelNotes);

    const planItem: TrapezoidLayerPlan = {
      id: layer.id, index: i, rect, inkRect: { ...rect }, points,
      topW, botW, minCrossW, labelRect, tone, variant,
    };

    const co = preparedCallouts.get(layer.id);
    if (co) {
      const midY = round1(rect.y + rect.h / 2);
      const anchorPt: Pt = {
        x: round1((points[1].x + points[2].x) / 2),
        y: midY,
      };
      const edgeId = `tz-callout-${layer.id}-leader`;
      const endPt: Pt = { x: round1(calloutLeftX - LEADER_TEXT_GAP), y: midY };
      const edgePoints: Pt[] = [anchorPt, endPt];
      edges.push({ id: edgeId, points: edgePoints, free: 'both', tone });
      const note = textNote({
        id: `tz-callout-${layer.id}`,
        content: co.content,
        anchor: 'start',
        fontSize: CALLOUT_FONT_SIZE,
        weight: 400,
        color: theme.label,
        at: { x: calloutLeftX, y: midY },
        owner: { kind: 'edge', id: edgeId },
      });
      calloutTexts.push(note);
      planItem.callout = {
        text: co.content, textId: note.id, rect: note.rect, edgeId, edgePoints, anchor: anchorPt,
      };
    }
    layerPlans.push(planItem);
  });

  // ⑥ 页脚 + 画布高 + 组装返回
  const contentBottom = round1(layerPlans[layerPlans.length - 1].rect.y + layerPlans[layerPlans.length - 1].rect.h);
  let canvasH: number;
  if (footerEntries.length) {
    const rects: Rect[] = [];
    let fy = round1(contentBottom + BORDER_CLEARANCE);
    for (const { entry, fit } of footerEntries) {
      const note = noteAt(entry, `tz-chrome-footer-${entry.index ?? 0}`, knobs.margin, fy, fit.h);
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
    nodes: [],
    edges,
    labels: [],
    texts: [...headerNotes, ...layerTexts, ...calloutTexts, ...footerNotes],
    groups: [],
    embeds,
  };

  const plan: TrapezoidPlan = {
    mode,
    layers: layerPlans,
    stack: {
      x: round1(Math.min(...layerPlans.map((l) => l.rect.x))),
      y: round1(originY),
      w: round1(Math.max(...layerPlans.map((l) => l.rect.x + l.rect.w)) - Math.min(...layerPlans.map((l) => l.rect.x))),
      h: round1(contentBottom - originY),
    },
    width: canvasW,
    height: canvasH,
    maxWidth,
  };
  if (entries.length > 0) {
    plan.chrome = { texts: [...headerNotes, ...footerNotes], headerRect, footerRect };
  }

  const mergedEdgeStyles: NonNullable<ExportOptions['edgeStyles']> = {};
  for (const e of edges) mergedEdgeStyles[e.id] = { end: 'none' };
  if (spec.edgeStyles) {
    for (const [id, st] of Object.entries(spec.edgeStyles)) {
      mergedEdgeStyles[id] = { ...mergedEdgeStyles[id], ...st };
    }
  }
  const options: ExportOptions = {
    level,
    theme,
    fit: spec.fit === undefined ? { ...PATTERNS_DEFAULTS.fit } : spec.fit,
    ...(spec.title !== undefined ? { title: spec.title } : {}),
    ...(spec.nodeStyles !== undefined ? { nodeStyles: spec.nodeStyles } : {}),
    ...(spec.groupStyles !== undefined ? { groupStyles: spec.groupStyles } : {}),
    ...(Object.keys(mergedEdgeStyles).length > 0 ? { edgeStyles: mergedEdgeStyles } : {}),
  };
  return { scene, options, plan };
}
