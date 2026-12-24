// =====================================================================
// patterns/quadrant · buildQuadrantScene(shapes/quadrant 的存量场景级收口, Phase 3)
//
// 目标(见 docs/visual-patterns-roadmap.md 3.2): 过去拼一张 SWOT / 九宫格要在 `swot.ts` 里写
// ~80 行 descriptor 胶水(算 fits → 定 plot → 摆极标签包围盒 → 平移原点 → nodeShape + quadrantShape)。
// 这里让调用方只写声明式 Spec, 一次拿到 `{ scene, options, plan }`:
//   · 格内容走 `SceneNode` 卡片(`nodeFit` 反算, 统一取各格最大宽/高; 格内文字进 `label_fit` 门禁)
//   · 分区框架(分区线 / 外框 / 轴端箭头 / 极标签)直接由 `quadrantShape` 生成 DGroup, 序列化后经
//     `embedAsset` + `Scene.embeds` 铺底 —— 它是版式墨迹, 不进 `SceneEdge` 关系门禁, 也不会和卡片门禁打架
//   · 格位坐标全部来自 `quadrantGeometry().cell(c, r)` 与 `quadrantShape` 内部同源解算, 零手写格位坐标
//   · 画布/页眉/页脚按 `value-chain` 同款口径落位, 默认 `level: 'showcase'` 过 `exportScene` 门禁
//
// `cells` 顺序契约(两种给法等价, 都是 **row-major 先行后列**):
//   · 扁平数组: 下标 = `r * cols + c`(`r` 行 0 在上、`c` 列 0 在左), 长度必须 = `cols * rows`
//   · 二维数组: `cells[r][c]`(外层长度 = `rows`, 每个内层长度 = `cols`)
// 四象限 `(0,0)` 是左上格、`(1,0)` 右上、`(0,1)` 左下、`(1,1)` 右下(与屏幕行列直觉一致)。
// =====================================================================

import { ShapeInputError, assertFiniteNumber, assertOneOf } from '../guard.js';
import { type Rect, round1 } from '../geometry/vec.js';
import { type Side } from '../geometry/port.js';
import { bounds } from '../geometry/box.js';
import { nodeFit, textFit, textNote } from '../knives/fit.js';
import { measureText } from '../knives/measure.js';
import { THRESHOLDS } from '../knives/thresholds.js';
import { HEADING_LAYOUT } from '../shapes/heading.js';
import { NODE_ALIGN_KINDS, type NodeAlign } from '../shapes/node.js';
import { BORDER_CLEARANCE } from '../knives/cluster.js';
import { QUADRANT_LAYOUT, quadrantGeometry, quadrantShape, type QuadrantPoles, type QuadrantRules } from '../shapes/quadrant.js';
import { TONES, type Tone, type Variant } from '../theme.js';
import { embedAsset } from '../embed/svg-asset.js';
import { serialize } from '../serialize.js';
import type { ExportOptions } from '../export.js';
import type { Scene, SceneNode, SceneText } from '../knives/audit.js';
import type { SceneEmbed } from '../shapes/embed.js';
import type { DGroup } from '../descriptor.js';
import {
  PATTERNS_DEFAULTS, readDiagramChrome, resolvePatternBase,
  type BuiltDiagram, type DiagramChrome,
} from './contract.js';

// --- 契约类型 ------------------------------------------------------------

export type QuadrantCellSpec = {
  /** 卡片 / SceneNode id(可选; 缺省生成 `q-r{row}c{col}`); 全图唯一非空 */
  id?: string;
  /** 卡片主标签(与 `title` 至少给一个; 都给时取 `label`) */
  label?: string;
  /** `label` 的别名(方便从 `{ title, items }` 草稿直接搬入) */
  title?: string;
  /** 条目列表(逐条一行排在 `sub` 之后, 与 `sub` 合并为卡片次标签) */
  items?: readonly string[];
  sub?: string;
  tone?: Tone;
  variant?: Variant;
};

export type QuadrantSceneSpec = DiagramChrome & {
  /** 列数(缺省 2; cells 传二维数组时缺省取内层长度) */
  cols?: number;
  /** 行数(缺省 2; cells 传二维数组时缺省取外层长度) */
  rows?: number;
  /** 格内容: 扁平 row-major `cells[r*cols+c]` 或二维 `cells[r][c]` */
  cells: readonly QuadrantCellSpec[] | readonly (readonly QuadrantCellSpec[])[];
  /** 极标签(契约同 `quadrantShape`: 字符串 = 整边居中, 数组 = 逐格一个且长度须等于格位数) */
  poles?: QuadrantPoles;
  /** 分区线配置(同 `quadrantShape.rules`; `false` = 不画线, 但仍画 poles) */
  rules?: boolean | QuadrantRules;
  /** 轴端箭头的快捷开关(写进 `rules.arrows`; 非 2 分区方向开箭头由 `quadrantShape` 守卫抛错) */
  arrows?: boolean;
  /** `false` = 关闭全部分区线/箭头/外框(等价 `rules: false`, 优先级高于 `rules` 对象) */
  showRules?: boolean;
  /** 分区带缝 `{ x?, y? }`(缺省 `{ x: 0, y: 0 }` 密铺, 分区线画在格界缝中线上) */
  gap?: { x?: number; y?: number };
  /** 分区格 `cellRect` 到卡片 `cardRect` 的单边内缩(px, 缺省 12) */
  cellInset?: number;
  /** `nodeFit` 反算卡片时的内边距(缺省 `[18, 14]`; x 向不得小于该档 labelInset) */
  cardPad?: number | [number, number];
  minCardW?: number;
  minCardH?: number;
  /** 卡片主标签字号(缺省 13, 与 nodeShape / label_fit 同源) */
  fontSize?: number;
  /** 卡片文本水平对齐(缺省 `'start'` 左对齐, 适合条目列表) */
  align?: NodeAlign;
  /** 卡片圆角(缺省走出口 nodeRadius / nodeShape 缺省 10) */
  radius?: number;
  margin?: number;
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
  fit?: ExportOptions['fit'];
};

export const QUADRANT_SCENE_DEFAULTS = {
  cols: 2,
  rows: 2,
  cellInset: 12,
  cardPadX: 18,
  cardPadY: 14,
  minCardW: 160,
  minCardH: 84,
  fontSize: 13,
  align: 'start' as const,
} as const;

export type QuadrantCellPlan = {
  id: string;
  /** 行优先序号(`row * cols + col`) */
  index: number;
  row: number;
  col: number;
  label: string;
  tone: Tone;
  variant: Variant;
  /** `quadrantGeometry().cell(c, r)` 的分区格矩形(最终 scene 坐标) */
  cellRect: Rect;
  /** 格内卡片 SceneNode 的矩形(最终 scene 坐标, 与 scene.nodes 中同 id 节点 rect 一致) */
  cardRect: Rect;
};

export type QuadrantChromePlan = {
  texts: SceneText[];
  headerRect: Rect | null;
  footerRect: Rect | null;
};

export type QuadrantPlan = {
  cols: number;
  rows: number;
  /** 按 (row, col) 行优先排列的全部格读数 */
  cells: QuadrantCellPlan[];
  /** 卡片 id → cardRect 查表 */
  cards: Record<string, Rect>;
  /** 分区区域矩形(= quadrantGeometry 的 bounds) */
  grid: Rect;
  /** 统一卡片盒宽高(nodeFit max + 下限顶宽) */
  cardSize: { w: number; h: number };
  width: number;
  height: number;
  maxWidth: number;
  chrome?: QuadrantChromePlan;
};

// --- 内部守卫 --------------------------------------------------------------

const SHAPE_Q = 'buildQuadrantScene';
const VARIANTS_Q: readonly Variant[] = ['outline', 'tint', 'solid'];
const POLE_SIDES: readonly Side[] = ['top', 'bottom', 'left', 'right'];

const readToneQ = (v: unknown, field: string): Tone | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(TONES as readonly string[]).includes(v)) {
    throw new ShapeInputError(SHAPE_Q, field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `tone 只认 ${TONES.join(' / ')}`);
  }
  return v as Tone;
};

const readVariantQ = (v: unknown, field: string): Variant | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(VARIANTS_Q as readonly string[]).includes(v)) {
    throw new ShapeInputError(SHAPE_Q, field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `variant 只认 ${VARIANTS_Q.join(' / ')}`);
  }
  return v as Variant;
};

const nonNegQ = (field: string, v: number): number => {
  assertFiniteNumber(SHAPE_Q, field, v, '尺寸参数是有限非负数');
  if (v < 0) throw new ShapeInputError(SHAPE_Q, field, `为负(${v})`, '尺寸参数须 ≥ 0');
  return v;
};

const posQ = (field: string, v: number): number => {
  assertFiniteNumber(SHAPE_Q, field, v, '尺寸参数是有限正数');
  if (v <= 0) throw new ShapeInputError(SHAPE_Q, field, `须 > 0(拿到 ${v})`, '尺寸参数须 > 0');
  return v;
};

const intDim = (field: string, v: number): number => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
    throw new ShapeInputError(SHAPE_Q, field, `不是 ≥1 的整数(拿到 ${String(v)})`, '分区数是格数, 写正整数');
  }
  return v;
};

type ChromeLine = { part: 'title' | 'sub' | 'footer'; index: number | null; content: string; fontSize?: number; weight?: number };

type NormalCell = {
  id: string;
  label: string;
  subText?: string;
  tone: Tone;
  variant: Variant;
  r: number;
  c: number;
};

// --- 主入口 ----------------------------------------------------------------

/**
 * 四象限 / 九宫格(或任意 n×m 分区, 至少一维 > 1)Scene Builder。
 *
 * 版式口径:
 * - 每格卡片内容 = `label ?? title` 主标签 + `sub` 与 `items` 逐行合并的次标签; 卡片宽高 = 全部格
 *   `nodeFit` 的最大值(再受 `minCardW` / `minCardH` 托底), 四格/九格统一尺寸。
 * - 分区区域 = `cols × (cardW + 2*cellInset)` + 缝, 位置与格位全由 `quadrantGeometry` 推出;
 *   `cardRect` = `cellRect` 向内缩 `cellInset`。相邻卡片净距 = `2*cellInset + gap`(须 ≥ 该档 nodeGap)。
 * - 框架线 / 轴箭头 / 极标签走 `quadrantShape` 内嵌底板; 默认 `rules` 线色取 `theme.edge`,
 *   非 2×2 分区默认补外框 `frame: true`(可用 `rules.frame` 覆盖)。
 */
export function buildQuadrantScene(spec: QuadrantSceneSpec): BuiltDiagram<QuadrantPlan> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError(SHAPE_Q, 'spec', '不是对象', '入参是 { cols?, rows?, cells, poles?, ...chrome }');
  }
  const { level, theme, maxWidth } = resolvePatternBase(spec, SHAPE_Q);
  const chrome = readDiagramChrome(spec, SHAPE_Q);
  const rawCells = spec.cells;
  if (!Array.isArray(rawCells) || rawCells.length === 0) {
    throw new ShapeInputError(SHAPE_Q, 'cells', '为空或非数组', 'cells 给扁平 row-major 数组或 cells[row][col] 二维数组');
  }
  const is2D = Array.isArray(rawCells[0]);
  let cols: number;
  let rows: number;
  const flatRaw: { cell: QuadrantCellSpec; r: number; c: number }[] = [];
  if (is2D) {
    const rows2d = rawCells as readonly (readonly QuadrantCellSpec[])[];
    rows = intDim('rows', spec.rows ?? rows2d.length);
    cols = intDim('cols', spec.cols ?? (Array.isArray(rows2d[0]) ? rows2d[0].length : 0));
    if (rows2d.length !== rows) {
      throw new ShapeInputError(SHAPE_Q, 'cells', `二维外层长度 ${rows2d.length} ≠ rows ${rows}`, '外层下标 = 行 r, 长度须等于 rows');
    }
    rows2d.forEach((rowArr, r) => {
      if (!Array.isArray(rowArr) || rowArr.length !== cols) {
        throw new ShapeInputError(SHAPE_Q, `cells[${r}]`, `内层长度 ${Array.isArray(rowArr) ? rowArr.length : '非数组'} ≠ cols ${cols}`, '内层下标 = 列 c, 每行长度须等于 cols');
      }
      rowArr.forEach((cell, c) => flatRaw.push({ cell, r, c }));
    });
  } else {
    cols = intDim('cols', spec.cols ?? QUADRANT_SCENE_DEFAULTS.cols);
    rows = intDim('rows', spec.rows ?? QUADRANT_SCENE_DEFAULTS.rows);
    if (rawCells.length !== cols * rows) {
      throw new ShapeInputError(
        SHAPE_Q, 'cells', `给了 ${rawCells.length} 格, 但 ${cols}×${rows} 需要 ${cols * rows} 格`,
        '扁平数组按 row-major 排列: cells[r * cols + c]; 格数须恰好等于 cols*rows',
      );
    }
    (rawCells as readonly QuadrantCellSpec[]).forEach((cell, i) => {
      flatRaw.push({ cell, r: Math.floor(i / cols), c: i % cols });
    });
  }
  if (cols === 1 && rows === 1) {
    throw new ShapeInputError(SHAPE_Q, 'cols', 'cols 与 rows 同时为 1(1×1)', '一个格子没有分区可言; 至少一个方向 ≥ 2');
  }

  // ① 格内容守卫 + nodeFit 反算
  const margin = nonNegQ('margin', spec.margin ?? PATTERNS_DEFAULTS.margin);
  const cellInset = nonNegQ('cellInset', spec.cellInset ?? QUADRANT_SCENE_DEFAULTS.cellInset);
  const gapX = nonNegQ('gap.x', spec.gap?.x ?? 0);
  const gapY = nonNegQ('gap.y', spec.gap?.y ?? 0);
  const insetX = THRESHOLDS[level].labelInset;
  let padX: number = QUADRANT_SCENE_DEFAULTS.cardPadX;
  let padY: number = QUADRANT_SCENE_DEFAULTS.cardPadY;
  if (spec.cardPad !== undefined) {
    if (typeof spec.cardPad === 'number') {
      padX = nonNegQ('cardPad', spec.cardPad);
      padY = padX;
    } else if (Array.isArray(spec.cardPad) && spec.cardPad.length === 2) {
      padX = nonNegQ('cardPad[0]', spec.cardPad[0]);
      padY = nonNegQ('cardPad[1]', spec.cardPad[1]);
    } else {
      throw new ShapeInputError(SHAPE_Q, 'cardPad', '不是数字或 [x, y] 二元组', '给单值或 [x, y]');
    }
  }
  if (padX < insetX) {
    throw new ShapeInputError(SHAPE_Q, 'cardPad', `x 向内边距 ${padX} 小于 ${level} 档 labelInset ${insetX}`, `cardPad 的 x 向至少给 ${insetX}, 否则过不了 label_fit`);
  }
  const fontSize = posQ('fontSize', spec.fontSize ?? QUADRANT_SCENE_DEFAULTS.fontSize);
  const align: NodeAlign = spec.align ?? QUADRANT_SCENE_DEFAULTS.align;
  assertOneOf(SHAPE_Q, 'align', align, NODE_ALIGN_KINDS);
  const minCardW = nonNegQ('minCardW', spec.minCardW ?? QUADRANT_SCENE_DEFAULTS.minCardW);
  const minCardH = nonNegQ('minCardH', spec.minCardH ?? QUADRANT_SCENE_DEFAULTS.minCardH);
  if (spec.radius !== undefined) nonNegQ('radius', spec.radius);

  const seenIds = new Set<string>();
  const normal: NormalCell[] = [];
  const fits: ReturnType<typeof nodeFit>[] = [];
  flatRaw.forEach(({ cell, r, c }) => {
    const where = `cells[${r}][${c}]`;
    if (!cell || typeof cell !== 'object') throw new ShapeInputError(SHAPE_Q, where, '不是对象', '每格给 { id?, label/title, items?, sub?, tone?, variant? }');
    const label = cell.label ?? cell.title;
    if (typeof label !== 'string' || label.length === 0) {
      throw new ShapeInputError(SHAPE_Q, `${where}.label`, '缺失或空串', '每格至少给非空 label 或 title');
    }
    if (cell.sub !== undefined && (typeof cell.sub !== 'string' || cell.sub.length === 0)) {
      throw new ShapeInputError(SHAPE_Q, `${where}.sub`, '是空串或非字符串', 'sub 可选; 给了就得非空');
    }
    if (cell.items !== undefined) {
      if (!Array.isArray(cell.items) || cell.items.some((it) => typeof it !== 'string' || it.length === 0)) {
        throw new ShapeInputError(SHAPE_Q, `${where}.items`, '不是非空字符串数组', 'items 每一项都是非空一行文案; 不要就别给');
      }
    }
    const id = cell.id ?? `q-r${r}c${c}`;
    if (typeof id !== 'string' || id.length === 0) throw new ShapeInputError(SHAPE_Q, `${where}.id`, '空串或非字符串', '显式 id 须非空');
    if (seenIds.has(id)) throw new ShapeInputError(SHAPE_Q, `${where}.id`, `重名(${id})`, '格 id 全图唯一');
    seenIds.add(id);
    const tone = readToneQ(cell.tone, `${where}.tone`) ?? 'slate';
    const variant = readVariantQ(cell.variant, `${where}.variant`) ?? 'tint';
    const subParts: string[] = [];
    if (cell.sub !== undefined) subParts.push(cell.sub);
    if (cell.items) subParts.push(...cell.items);
    const subText = subParts.length ? subParts.join('\n') : undefined;
    normal.push({ id, label, subText, tone, variant, r, c });
    fits.push(nodeFit({
      label, ...(subText !== undefined ? { sub: subText } : {}),
      fontSize, level, padding: [padX, padY],
    }));
  });
  const cardW = Math.ceil(Math.max(minCardW, ...fits.map((f) => f.w)));
  const cardH = Math.ceil(Math.max(minCardH, ...fits.map((f) => f.h)));
  const nodeGap = THRESHOLDS[level].nodeGap;
  if (2 * cellInset + gapX < nodeGap || 2 * cellInset + gapY < nodeGap) {
    throw new ShapeInputError(
      SHAPE_Q, 'cellInset', `相邻卡片净距 ${round1(2 * cellInset)} + 缝小于 ${level} 档 nodeGap ${nodeGap}`,
      `调大 cellInset(当前 ${cellInset}, 至少 ${Math.ceil(nodeGap / 2)})或调大 gap.x / gap.y`,
    );
  }

  // ② rules 解析与 quadrantShape(同时借它原生守卫校验 poles 数量 / arrows 适用面 / rules 参数)
  let rules: boolean | QuadrantRules;
  if (spec.showRules === false || spec.rules === false) {
    rules = false;
  } else {
    const base: QuadrantRules = spec.rules === true || spec.rules === undefined ? {} : { ...spec.rules };
    if (spec.arrows !== undefined) base.arrows = spec.arrows;
    if (base.frame === undefined) base.frame = cols !== 2 || rows !== 2;
    if (base.color === undefined && base.tone === undefined) base.color = theme.edge;
    rules = base;
  }
  const cellSizeW = round1(cardW + 2 * cellInset);
  const cellSizeH = round1(cardH + 2 * cellInset);
  const gridW = round1(cols * cellSizeW + (cols - 1) * gapX);
  const gridH = round1(rows * cellSizeH + (rows - 1) * gapY);
  const gapOpt = { x: gapX, y: gapY };
  const polesOpt = spec.poles !== undefined ? { poles: spec.poles } : {};
  const qLocal: DGroup = quadrantShape({
    rect: { x: 0, y: 0, w: gridW, h: gridH }, cols, rows, gap: gapOpt,
    rules, ...polesOpt, theme,
  });
  const gLocal = quadrantGeometry({ rect: { x: 0, y: 0, w: gridW, h: gridH }, cols, rows, gap: gapOpt });

  // ③ 极标签墨迹盒与 embed viewBox(本地 1:1 坐标, 不产生缩放偏移)
  const inkRects: Rect[] = [gLocal.bounds];
  if (rules !== false) {
    const ov = rules.overshoot ?? (rules.arrows ? QUADRANT_LAYOUT.arrowLen : 0);
    if (ov > 0) inkRects.push({ x: -ov, y: -ov, w: gridW + 2 * ov, h: gridH + 2 * ov });
  }
  if (spec.poles) {
    const pFontSize = spec.poles.fontSize ?? QUADRANT_LAYOUT.poleFontSize;
    for (const side of POLE_SIDES) {
      const v = spec.poles[side];
      if (v === undefined) continue;
      const single = typeof v === 'string';
      const list = single ? [v as string] : (v as readonly string[]);
      list.forEach((content, i) => {
        const a = gLocal.pole(side, single ? undefined : i, { offset: spec.poles?.offset });
        const m = measureText(content, { fontSize: pFontSize });
        const bx = a.anchor === 'end' ? a.at.x - m.width : a.anchor === 'start' ? a.at.x : a.at.x - m.width / 2;
        inkRects.push({ x: bx, y: a.at.y - m.height / 2, w: m.width, h: m.height });
      });
    }
  }
  const inkBounds = bounds(inkRects)!;
  const edgePad = 8;
  const vbX = round1(inkBounds.x - edgePad);
  const vbY = round1(inkBounds.y - edgePad);
  const vbW = round1(inkBounds.w + 2 * edgePad);
  const vbH = round1(inkBounds.h + 2 * edgePad);
  const frameMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${vbW}" height="${vbH}">${serialize(qLocal)}</svg>`;
  const frameEmbed: SceneEmbed = {
    id: 'qs-frame', rect: { x: 0, y: 0, w: vbW, h: vbH },
    asset: embedAsset(frameMarkup, { name: 'qs-frame' }),
  };

  // ④ chrome 与画布落位
  const chromeLines: ChromeLine[] = [];
  if (chrome) {
    chromeLines.push({ part: 'title', index: null, content: chrome.title, fontSize: HEADING_LAYOUT.title.fontSize, weight: HEADING_LAYOUT.title.weight });
    if (chrome.sub !== null) chromeLines.push({ part: 'sub', index: null, content: chrome.sub, fontSize: HEADING_LAYOUT.sub.fontSize, weight: HEADING_LAYOUT.sub.weight });
    chrome.footers.forEach((content, i) => chromeLines.push({ part: 'footer', index: i, content }));
  }
  const measuredChrome = chromeLines.map((entry) => ({
    entry,
    fit: textFit({ content: entry.content, ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}), ...(entry.weight !== undefined ? { weight: entry.weight } : {}), anchor: 'start' }),
  }));
  const maxChromeW = measuredChrome.length ? Math.max(...measuredChrome.map((m) => m.fit.w)) : 0;
  const canvasW = round1(Math.max(margin + vbW + margin, maxChromeW + 2 * margin));
  if (canvasW > maxWidth + 1e-9) {
    throw new ShapeInputError(
      SHAPE_Q, 'maxWidth', `自然宽 ${canvasW}px 超出预算 ${maxWidth}px 共 ${round1(canvasW - maxWidth)}px`,
      `缩短格内条目/极标签文案或调小 cardPad, 或把 maxWidth 提到至少 ${canvasW}px`,
    );
  }

  const headerNotes: SceneText[] = [];
  const footerNotes: SceneText[] = [];
  let headerRect: Rect | null = null;
  let footerRect: Rect | null = null;
  let contentTop = margin;
  const headers = measuredChrome.filter((m) => m.entry.part !== 'footer');
  const footers = measuredChrome.filter((m) => m.entry.part === 'footer');
  if (headers.length) {
    let y = margin;
    const rects: Rect[] = [];
    for (const { entry, fit } of headers) {
      const note = textNote({
        id: `qs-chrome-${entry.part}`, content: entry.content, anchor: 'start',
        ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}),
        ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
        at: { x: margin, y: round1(y + fit.h / 2) },
      });
      headerNotes.push(note);
      rects.push(note.rect);
      y += fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = bounds(rects)!;
    contentTop = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }

  const plotX = round1(margin - vbX);
  const plotY = round1(contentTop - vbY);
  frameEmbed.rect = { x: round1(plotX + vbX), y: round1(plotY + vbY), w: vbW, h: vbH };
  const embedBottom = round1(frameEmbed.rect.y + frameEmbed.rect.h);
  let canvasH: number;
  if (footers.length) {
    let y = round1(embedBottom + BORDER_CLEARANCE);
    const rects: Rect[] = [];
    for (const { entry, fit } of footers) {
      const note = textNote({
        id: `qs-chrome-footer-${entry.index ?? 0}`, content: entry.content, anchor: 'start',
        at: { x: margin, y: round1(y + fit.h / 2) },
      });
      footerNotes.push(note);
      rects.push(note.rect);
      y += fit.h + HEADING_LAYOUT.rowGap;
    }
    footerRect = bounds(rects)!;
    canvasH = round1(Math.max(...rects.map((r) => r.y + r.h)) + margin);
  } else {
    canvasH = round1(embedBottom + margin);
  }

  // ⑤ 格位与卡片节点: 位置全走 quadrantGeometry(最终坐标)
  const gFinal = quadrantGeometry({ rect: { x: plotX, y: plotY, w: gridW, h: gridH }, cols, rows, gap: gapOpt });
  const nodes: SceneNode[] = [];
  const cellPlans: QuadrantCellPlan[] = [];
  const cardsMap: Record<string, Rect> = {};
  const nodeStyles: NonNullable<ExportOptions['nodeStyles']> = {};

  normal.forEach((nc, i) => {
    const cellRect = gFinal.cell(nc.c, nc.r);
    const cardRect: Rect = {
      x: round1(cellRect.x + cellInset), y: round1(cellRect.y + cellInset),
      w: cardW, h: cardH,
    };
    nodes.push({
      id: nc.id, rect: cardRect, label: nc.label,
      ...(nc.subText !== undefined ? { sub: nc.subText } : {}),
      fontSize, tone: nc.tone, variant: nc.variant, align,
      ...(spec.radius !== undefined ? { radius: spec.radius } : {}),
    });
    cellPlans.push({
      id: nc.id, index: i, row: nc.r, col: nc.c, label: nc.label, tone: nc.tone, variant: nc.variant, cellRect, cardRect,
    });
    cardsMap[nc.id] = cardRect;
    nodeStyles[nc.id] = {
      align, ...(align === 'start' ? { padX } : {}),
      ...spec.nodeStyles?.[nc.id],
    };
  });

  const texts: SceneText[] = [...headerNotes, ...footerNotes];
  const scene: Scene = {
    width: canvasW, height: canvasH, nodes, edges: [], labels: [], texts, groups: [], embeds: [frameEmbed],
  };
  const plan: QuadrantPlan = {
    cols, rows, cells: cellPlans, cards: cardsMap,
    grid: { x: plotX, y: plotY, w: gridW, h: gridH },
    cardSize: { w: cardW, h: cardH },
    width: canvasW, height: canvasH, maxWidth,
  };
  if (chromeLines.length > 0) plan.chrome = { texts: texts.slice(), headerRect, footerRect };

  const options: ExportOptions = {
    level, theme,
    fit: spec.fit === undefined ? { ...PATTERNS_DEFAULTS.fit } : spec.fit,
    ...(spec.title !== undefined ? { title: spec.title } : {}),
    nodeStyles,
    ...(spec.groupStyles !== undefined ? { groupStyles: spec.groupStyles } : {}),
    ...(spec.edgeStyles !== undefined ? { edgeStyles: spec.edgeStyles } : {}),
  };
  return { scene, options, plan };
}
