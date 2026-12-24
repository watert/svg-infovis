// =====================================================================
// patterns/house · M2 神庙支柱(屋顶 + N 根柱 + 底座)场景级 Builder
//
// 结构(全部确定性几何, 不猜拓扑边):
//   · 屋顶: 横跨柱列上方的大三角(`triangle`)或梯形(`trapezoid`), 走 `embedAsset` 纯 `<path>`;
//     屋顶 label / sub 走 `SceneText` 放在多边形内接安全矩形里(三角形按顶边弦宽反推最小高度与落点,
//     绝不压斜边); 屋檐可两侧挑出 `roofOverhang`, 文字过宽时自动加宽屋檐与屋顶高
//   · 柱子: 等宽对齐的 `SceneNode` 柱身, 统一列宽 = max(`pillarMinW`, 全部柱 `nodeFit.w`);
//     `sub` 与 `items` 合并进节点次标签行块, 让 `label_fit` 直接审到每一条列表文字;
//     相邻柱横向净距 = `pillarGap`(守卫要求 ≥ 当前档位 nodeGap)
//   · 底座: 柱列下方一根贯穿柱列全宽的 `SceneNode` 横条, 宽不够装 label/sub 时自动顶宽整列柱宽
// 屋顶底缘与柱顶之间可留 `roofGap`(缺省 0, 直接坐在柱列上), 底座与柱底留 `baseGap`(缺省 16)。
// =====================================================================

import { ShapeInputError, assertOneOf, resolveKnobs } from '../guard.js';
import { type Pt, type Rect, fmt, round1 } from '../geometry/vec.js';
import { bounds } from '../geometry/box.js';
import { nodeFit, textFit, textNote } from '../knives/fit.js';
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
import { trapezoidPoints } from './trapezoid.js';

export type HouseSectionSpec = {
  label: string;
  sub?: string;
  tone?: Tone;
  variant?: Variant;
};

export type HousePillarSpec = {
  id: string;
  label: string;
  sub?: string;
  items?: readonly string[];
  tone?: Tone;
  variant?: Variant;
};

export type HouseSceneSpec = DiagramChrome & {
  roof: HouseSectionSpec;
  pillars: readonly HousePillarSpec[];
  base?: HouseSectionSpec;
  roofShape?: 'triangle' | 'trapezoid';
  /** 屋顶最小高(px, 缺省 116); 文字槽装不下时自动加高 */
  roofH?: number;
  /** 梯形屋顶顶宽 / 底宽比(缺省 0.56, 0 < ratio ≤ 1); triangle 模式忽略 */
  roofTopRatio?: number;
  /** 屋檐左右挑出柱列的距离(px, 缺省 18) */
  roofOverhang?: number;
  /** 屋顶底缘到柱顶的缝(px, 缺省 0 = 直接坐在柱列上) */
  roofGap?: number;
  /** 相邻柱横向净距(px, 缺省 24, 须 ≥ 当前档位 nodeGap: showcase 12 / standard 8) */
  pillarGap?: number;
  pillarMinW?: number;
  pillarMinH?: number;
  /** 柱底到底座顶面的竖缝(px, 缺省 16, 须 ≥ 当前档位 nodeGap) */
  baseGap?: number;
  /** 底座最小高(px, 缺省 52) */
  baseH?: number;
  /** 柱身与底座圆角半径(px, 缺省 4; 想要圆润卡片观感可给 10+) */
  pillarRadius?: number;
  margin?: number;
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
  fit?: ExportOptions['fit'];
};

export const HOUSE_DEFAULTS = {
  roofH: 116,
  roofTopRatio: 0.56,
  roofOverhang: 18,
  roofGap: 0,
  pillarGap: 24,
  pillarMinW: 132,
  pillarMinH: 96,
  baseGap: 16,
  baseH: 52,
  pillarRadius: 4,
  margin: PATTERNS_DEFAULTS.margin,
} as const;

const SHAPE = 'buildHouseScene';
const VARIANTS: readonly Variant[] = ['outline', 'tint', 'solid'];
const ROOF_SHAPES: readonly string[] = ['triangle', 'trapezoid'];
/** 屋顶文字块离最窄弦/顶边之外的安全内缩(px) */
const ROOF_SLOPE_PAD = 22;
const ROOF_BOTTOM_PAD = 24;
const ROOF_VERTICAL_PAD = 18;

export type HouseRoofPlan = {
  rect: Rect;
  inkRect: Rect;
  points: Pt[];
  /** 屋顶 label/sub 文字块并集(保证在多边形内接安全区内) */
  labelBox: Rect;
  shape: 'triangle' | 'trapezoid';
  embedId: string;
  textIds: string[];
};

export type HousePillarPlan = {
  id: string;
  index: number;
  rect: Rect;
  /** 节点实际使用的合并次标签(sub + items 逐行) */
  nodeSub?: string;
  items: string[];
};

export type HouseBasePlan = {
  id: string;
  rect: Rect;
};

export type HouseChromePlan = {
  texts: SceneText[];
  headerRect: Rect | null;
  footerRect: Rect | null;
};

export type HousePlan = {
  roof: HouseRoofPlan;
  pillars: HousePillarPlan[];
  base?: HouseBasePlan;
  /** 柱列整体外接矩形 */
  row: Rect;
  width: number;
  height: number;
  maxWidth: number;
  chrome?: HouseChromePlan;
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

const assertSection = (sec: unknown, field: string): HouseSectionSpec => {
  if (!sec || typeof sec !== 'object' || Array.isArray(sec)) {
    throw new ShapeInputError(SHAPE, field, '不是对象', '给 { label, sub?, tone?, variant? }');
  }
  const s = sec as HouseSectionSpec;
  if (typeof s.label !== 'string' || s.label.length === 0) {
    throw new ShapeInputError(SHAPE, `${field}.label`, '缺失或空串', '屋顶 / 底座必须有非空主标签');
  }
  if (s.sub !== undefined && (typeof s.sub !== 'string' || s.sub.length === 0)) {
    throw new ShapeInputError(SHAPE, `${field}.sub`, s.sub === '' ? '是空串' : '不是字符串', 'sub 可选; 给了就得是非空文案');
  }
  readTone(s.tone, `${field}.tone`);
  readVariant(s.variant, `${field}.variant`);
  return s;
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

/**
 * 神庙支柱 Scene Builder: `{ roof, pillars, base?, roofShape?, ...chrome }` → `{ scene, options, plan }`。
 * 柱宽取全部柱 `nodeFit.w` 的统一最大值, 柱高同取 max; 屋顶文字槽按形状内接矩形反算。
 */
export function buildHouseScene(spec: HouseSceneSpec): BuiltDiagram<HousePlan> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError(SHAPE, 'spec', '不是对象', '入参是 { roof, pillars, base?, ...chrome }');
  }
  const { level, theme, maxWidth } = resolvePatternBase(spec, SHAPE);
  const chrome = readDiagramChrome(spec, SHAPE);
  const knobs = resolveKnobs(SHAPE, HOUSE_DEFAULTS, spec);
  const roofShape = spec.roofShape ?? 'triangle';
  assertOneOf(SHAPE, 'roofShape', roofShape, ROOF_SHAPES);
  for (const key of ['roofH', 'pillarMinW', 'pillarMinH', 'baseH'] as const) {
    if (!(knobs[key] > 0)) {
      throw new ShapeInputError(SHAPE, key, `须为正数(拿到 ${knobs[key]})`, '高度与宽度下限必须 > 0');
    }
  }
  if (!(knobs.roofTopRatio > 0 && knobs.roofTopRatio <= 1)) {
    throw new ShapeInputError(SHAPE, 'roofTopRatio', `不在 (0, 1] 内(拿到 ${knobs.roofTopRatio})`, '梯形屋顶顶宽/底宽比须在 (0, 1]');
  }
  const nodeGap = THRESHOLDS[level].nodeGap;
  for (const key of ['pillarGap', 'baseGap'] as const) {
    if (knobs[key] < nodeGap) {
      throw new ShapeInputError(SHAPE, key, `${knobs[key]}px 小于 ${level} 档 nodeGap ${nodeGap}px`, `调大 ${key} 到至少 ${nodeGap}px, 避免节点间距门禁拦截`);
    }
  }

  const roof = assertSection(spec.roof, 'roof');
  const base = spec.base === undefined ? undefined : assertSection(spec.base, 'base');
  const pillars = spec.pillars;
  if (!Array.isArray(pillars) || pillars.length === 0) {
    throw new ShapeInputError(SHAPE, 'pillars', '是空数组', '神庙至少一根柱子; 给 pillars 数组');
  }

  const seenIds = new Set<string>();
  const preparedPillars = pillars.map((p, i) => {
    if (!p || typeof p !== 'object') {
      throw new ShapeInputError(SHAPE, `pillars[${i}]`, '不是对象', '每根柱给 { id, label, sub?, items?, tone?, variant? }');
    }
    if (typeof p.id !== 'string' || p.id.length === 0) {
      throw new ShapeInputError(SHAPE, `pillars[${i}].id`, '缺失或空串', '柱 id 是 SceneNode id, 必须唯一非空');
    }
    if (seenIds.has(p.id)) {
      throw new ShapeInputError(SHAPE, `pillars[${i}].id`, `与前面的柱重名(${p.id})`, '柱 id 必须唯一');
    }
    seenIds.add(p.id);
    if (typeof p.label !== 'string' || p.label.length === 0) {
      throw new ShapeInputError(SHAPE, `pillars[${i}].label`, '缺失或空串', '柱身要有非空主标签');
    }
    if (p.sub !== undefined && (typeof p.sub !== 'string' || p.sub.length === 0)) {
      throw new ShapeInputError(SHAPE, `pillars[${i}].sub`, p.sub === '' ? '是空串' : '不是字符串', 'sub 可选; 给了就得是非空文案');
    }
    if (p.items !== undefined) {
      if (!Array.isArray(p.items)) {
        throw new ShapeInputError(SHAPE, `pillars[${i}].items`, '不是数组', 'items 是字符串数组, 逐行作为柱身次标签');
      }
      const itemList: readonly string[] = p.items;
      itemList.forEach((item, ii) => {
        if (typeof item !== 'string' || item.length === 0) {
          throw new ShapeInputError(SHAPE, `pillars[${i}].items[${ii}]`, typeof item === 'string' ? '是空串' : '不是字符串', '每条 item 都要非空字符串');
        }
      });
    }
    readTone(p.tone, `pillars[${i}].tone`);
    readVariant(p.variant, `pillars[${i}].variant`);
    const items = p.items ? [...p.items] : [];
    const subLines = [...(p.sub !== undefined ? [p.sub] : []), ...items];
    const nodeSub = subLines.length ? subLines.join('\n') : undefined;
    const fit = nodeFit({ label: p.label, sub: nodeSub, level });
    return { spec: p, items, nodeSub, fit };
  });

  const baseFit = base ? nodeFit({ label: base.label, sub: base.sub, level }) : null;
  const gapTotal = (pillars.length - 1) * knobs.pillarGap;
  let pillarW = Math.ceil(Math.max(knobs.pillarMinW, ...preparedPillars.map((p) => p.fit.w)));
  if (baseFit && pillars.length * pillarW + gapTotal < baseFit.w) {
    pillarW = Math.ceil(pillarW + (baseFit.w - (pillars.length * pillarW + gapTotal)) / pillars.length);
  }
  const rowW = round1(pillars.length * pillarW + gapTotal);
  const pillarH = Math.ceil(Math.max(knobs.pillarMinH, ...preparedPillars.map((p) => p.fit.h)));
  const baseH = baseFit ? Math.ceil(Math.max(knobs.baseH, baseFit.h)) : 0;

  // ② 屋顶内接文字槽反算屋顶宽与高
  const roofSize = NODE_TEXT_LAYOUT.fontSize;
  const roofLabelFit = textFit({ content: roof.label, fontSize: roofSize, weight: NODE_TEXT_LAYOUT.weight, anchor: 'middle' });
  const roofSubFit = roof.sub !== undefined
    ? textFit({ content: roof.sub, fontSize: roofSize - NODE_TEXT_LAYOUT.subSizeDelta, weight: 400, anchor: 'middle' })
    : null;
  const roofTextW = Math.max(roofLabelFit.w, roofSubFit?.w ?? 0);
  const roofTotalH = roofLabelFit.h + (roofSubFit ? 2 + roofSubFit.h : 0);
  const baseW0 = rowW + 2 * knobs.roofOverhang;
  let effBaseW: number;
  let effRoofH: number;
  let yyTop: number;
  if (roofShape === 'trapezoid') {
    const needTopW = roofTextW + 2 * ROOF_SLOPE_PAD + 4;
    effBaseW = Math.ceil(Math.max(baseW0, needTopW / knobs.roofTopRatio));
    effRoofH = Math.ceil(Math.max(knobs.roofH, roofTotalH + 2 * ROOF_VERTICAL_PAD));
    const minTop = ROOF_VERTICAL_PAD;
    const maxTop = effRoofH - ROOF_VERTICAL_PAD - roofTotalH;
    const targetTop = (effRoofH - roofTotalH) / 2;
    yyTop = round1(Math.min(maxTop, Math.max(minTop, targetTop)));
  } else {
    const needChordW = roofTextW + 2 * ROOF_SLOPE_PAD + 4;
    effBaseW = Math.ceil(Math.max(baseW0, needChordW / 0.8));
    const frac = needChordW / effBaseW;
    const hNeed = (roofTotalH + ROOF_BOTTOM_PAD) / (1 - frac);
    effRoofH = Math.ceil(Math.max(knobs.roofH, hNeed));
    const minTop = effRoofH * frac;
    const maxTop = effRoofH - ROOF_BOTTOM_PAD - roofTotalH;
    const targetTop = effRoofH * 0.56 - roofTotalH / 2;
    yyTop = round1(Math.min(maxTop, Math.max(minTop, targetTop)));
  }

  // ③ chrome 与画布预算
  const contentW = round1(Math.max(rowW, effBaseW));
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
      `缩短柱 / 屋顶 / 页眉页脚文案或减小 pillarMinW, 或把 maxWidth 提到至少 ${canvasW}px`,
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
      const note = noteAt(entry, `hs-chrome-${entry.part}`, knobs.margin, cursorY, fit.h);
      headerNotes.push(note);
      rects.push(note.rect);
      cursorY += fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = bounds(rects)!;
    contentTop = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }
  const originX = round1(knobs.margin + (spanW - contentW) / 2);
  const originY = contentTop;

  // ④ 屋顶多边形 + 内接屋顶文字
  const roofCx = round1(originX + contentW / 2);
  const roofBottomY = round1(originY + effRoofH);
  const roofPoints: Pt[] = roofShape === 'trapezoid'
    ? trapezoidPoints(roofCx, originY, round1(effBaseW * knobs.roofTopRatio), effBaseW, effRoofH)
    : [
        { x: roofCx, y: originY },
        { x: round1(roofCx + effBaseW / 2), y: roofBottomY },
        { x: round1(roofCx - effBaseW / 2), y: roofBottomY },
      ];
  const roofXs = roofPoints.map((p) => p.x);
  const roofMinX = Math.min(...roofXs);
  const roofMaxX = Math.max(...roofXs);
  const roofRect: Rect = {
    x: round1(roofMinX), y: originY,
    w: round1(roofMaxX - roofMinX), h: effRoofH,
  };
  const roofTone = readTone(roof.tone, 'roof.tone') ?? 'amber';
  const roofVariant = readVariant(roof.variant, 'roof.variant') ?? 'tint';
  const roofSt = toneStyle(theme, roofTone, roofVariant);
  const embedId = 'hs-roof';
  const localD = roofPoints.map((p, k) => `${k === 0 ? 'M' : 'L'} ${fmt(round1(p.x - roofRect.x))} ${fmt(round1(p.y - roofRect.y))}`).join(' ') + ' Z';
  const roofMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${roofRect.w} ${roofRect.h}" width="${roofRect.w}" height="${roofRect.h}">`
    + `<path d="${localD}" fill="${roofSt.fill}" stroke="${roofSt.stroke}" stroke-width="${roofSt.strokeWidth}" stroke-linejoin="round" data-shape="house-roof"/>`
    + '</svg>';
  const roofEmbed: SceneEmbed = {
    id: embedId,
    rect: roofRect,
    asset: embedAsset(roofMarkup, { name: embedId }),
  };

  const roofNotes: SceneText[] = [];
  const roofTextTop = round1(roofRect.y + yyTop);
  roofNotes.push(textNote({
    id: 'hs-roof-label', content: roof.label, anchor: 'middle',
    fontSize: roofSize, weight: NODE_TEXT_LAYOUT.weight, color: roofSt.text,
    at: { x: roofCx, y: round1(roofTextTop + roofLabelFit.h / 2) },
  }));
  if (roofSubFit && roof.sub !== undefined) {
    roofNotes.push(textNote({
      id: 'hs-roof-sub', content: roof.sub, anchor: 'middle',
      fontSize: roofSize - NODE_TEXT_LAYOUT.subSizeDelta, weight: 400, color: roofSt.text,
      at: { x: roofCx, y: round1(roofTextTop + roofLabelFit.h + 2 + roofSubFit.h / 2) },
    }));
  }
  const roofLabelBox = bounds(roofNotes.map((t) => t.rect))!;
  const roofPlan: HouseRoofPlan = {
    rect: roofRect, inkRect: { ...roofRect }, points: roofPoints,
    labelBox: roofLabelBox, shape: roofShape, embedId, textIds: roofNotes.map((t) => t.id),
  };

  // ⑤ 柱列 SceneNode + 底座 SceneNode
  const rowX = round1(originX + (contentW - rowW) / 2);
  const rowTopY = round1(roofBottomY + knobs.roofGap);
  const nodes: SceneNode[] = [];
  const pillarPlans: HousePillarPlan[] = [];
  preparedPillars.forEach((p, i) => {
    const rect: Rect = {
      x: round1(rowX + i * (pillarW + knobs.pillarGap)),
      y: rowTopY, w: pillarW, h: pillarH,
    };
    nodes.push({
      id: p.spec.id,
      rect,
      label: p.spec.label,
      ...(p.nodeSub !== undefined ? { sub: p.nodeSub } : {}),
      tone: readTone(p.spec.tone, 'pillar.tone') ?? 'slate',
      variant: readVariant(p.spec.variant, 'pillar.variant') ?? 'tint',
      radius: knobs.pillarRadius,
    });
    pillarPlans.push({
      id: p.spec.id, index: i, rect,
      ...(p.nodeSub !== undefined ? { nodeSub: p.nodeSub } : {}),
      items: [...p.items],
    });
  });
  const rowBottom = round1(rowTopY + pillarH);
  let basePlan: HouseBasePlan | undefined;
  let contentBottom = rowBottom;
  if (base && baseFit) {
    let baseNodeId = 'house-base';
    let k = 2;
    while (seenIds.has(baseNodeId)) baseNodeId = `house-base-${k++}`;
    seenIds.add(baseNodeId);
    const rect: Rect = {
      x: rowX, y: round1(rowBottom + knobs.baseGap), w: rowW, h: baseH,
    };
    nodes.push({
      id: baseNodeId,
      rect,
      label: base.label,
      ...(base.sub !== undefined ? { sub: base.sub } : {}),
      tone: readTone(base.tone, 'base.tone') ?? 'slate',
      variant: readVariant(base.variant, 'base.variant') ?? 'solid',
      radius: knobs.pillarRadius,
    });
    basePlan = { id: baseNodeId, rect };
    contentBottom = round1(rect.y + rect.h);
  }

  let canvasH: number;
  if (footerEntries.length) {
    const rects: Rect[] = [];
    let fy = round1(contentBottom + BORDER_CLEARANCE);
    for (const { entry, fit } of footerEntries) {
      const note = noteAt(entry, `hs-chrome-footer-${entry.index ?? 0}`, knobs.margin, fy, fit.h);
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
    nodes,
    edges: [],
    labels: [],
    texts: [...headerNotes, ...roofNotes, ...footerNotes],
    groups: [],
    embeds: [roofEmbed],
  };
  const plan: HousePlan = {
    roof: roofPlan,
    pillars: pillarPlans,
    ...(basePlan !== undefined ? { base: basePlan } : {}),
    row: { x: rowX, y: rowTopY, w: rowW, h: pillarH },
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
