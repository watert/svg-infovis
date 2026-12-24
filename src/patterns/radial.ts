// =====================================================================
// patterns/radial · M3 极坐标环与闭环飞轮(Phase 3; 私有实现, 公开只经 ./patterns)
//
// 两件场景级 Builder:
//   · `buildConcentricScene` —— 中心圆 + 外圈同心环带(annulus `fill-rule="evenodd"`);
//     核心 label/sub 在圆内(宽 ≤ 内接正方形安全宽), 外圈各环走左右侧边标注栈 + 引出标注线。
//   · `buildFlywheelScene`   —— 中心可选 hub + N 段顺时针圆弧块(末端一体三角箭头),
//     步骤文案缺省走中角朝外的周圈 orbit 标注 + 径向短引线(可选 labelLayout: 'columns' 旧档左右列),
//     文字水平不旋转、不斜排、不挤字。
//
// 渲染通道(与 value-chain 同源, 不新增内核 kind / 门禁码):
//   · 圆 / 环带 / 弧段多边形 + 标注引线折线全拼进纯几何 `<path>` / `<circle>` markup,
//     经 `embedAsset` + `Scene.embeds` 上屏(素材内零 `<text>`)。
//     引线放 embed 而不是 `SceneEdge` 的原因: 引线含斜线段, `SceneEdge`
//     要求全程正交(`orthogonal_edges` 硬门禁)且斜腿落不到对象上会报 `loose_end`;
//     几何引线画进底板后, 文字仍由 `SceneText` 进 `text_overlap` 门禁, 布局几何保证:
//     引线永不交叉、永不穿字、永不越出内容盒(见下方 plan 注释)。
// =====================================================================

import { ShapeInputError, assertFiniteNumber, assertOneOf } from '../guard.js';
import { type Pt, type Rect, fmt, round1 } from '../geometry/vec.js';
import { bounds } from '../geometry/box.js';
import { rectsOverlap } from '../geometry/predicates.js';
import { textFit, textNote, wrapToWidth } from '../knives/fit.js';
import { HEADING_LAYOUT } from '../shapes/heading.js';
import { BORDER_CLEARANCE } from '../knives/cluster.js';
import { TONES, toneStyle, type Tone, type Variant } from '../theme.js';
import { embedAsset } from '../embed/svg-asset.js';
import type { ExportOptions } from '../export.js';
import type { Scene, SceneText } from '../knives/audit.js';
import type { SceneEmbed } from '../shapes/embed.js';
import {
  PATTERNS_DEFAULTS, readDiagramChrome, resolvePatternBase,
  type BuiltDiagram, type DiagramChrome,
} from './contract.js';

// --- 契约类型 ------------------------------------------------------------

/** 同心圆一层:`rings[0]` 是核心圆, 之后依次向外扩展为环带 */
export type ConcentricRingSpec = {
  id: string;
  label: string;
  sub?: string;
  tone?: Tone;
  variant?: Variant;
};

export type RadialLabelSide = 'both' | 'right';

export type ConcentricSceneSpec = DiagramChrome & {
  /** 从核心到最外圈(`rings[0]` = 核心圆; 外圈窄环内不放字, 走侧边标注) */
  rings: readonly ConcentricRingSpec[];
  /**
   * 环 id → 补充说明:
   * - 外圈环(`rings[1..]`): 追加在该环侧边标注块里(排在 label / sub 之后);
   * - 核心环(`rings[0]`): 追加在核心圆内文字块里(核心半径自动撑大到装得下)。
   * 键必须是已声明的 ring id, 值是非空字符串(超宽自动按 calloutWidth / 内切宽折行)。
   */
  callouts?: Readonly<Record<string, string>>;
  /** 核心圆初始半径(缺省 52; 若文字块超内切安全区会自动撑大) */
  innerRadius?: number;
  /** 每条外圈环带的径向厚度(px, 缺省 46) */
  ringWidth?: number;
  /** 相邻圆/环之间的细缝(px, 缺省 6) */
  ringGap?: number;
  /** 侧边标注文字列的折行目标宽(px, 缺省 168) */
  calloutWidth?: number;
  /** 外圈标注放两侧还是只放右侧(缺省 `'both'`: 内半圈外环在左、其余在右) */
  labelSide?: RadialLabelSide;
  margin?: number;
  /** 标注块内 label/sub/说明 之间的行间距(px, 缺省 3) */
  calloutLineGap?: number;
  /** 同侧相邻标注块之间的竖向间距(px, 缺省 24) */
  calloutRowGap?: number;
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
  fit?: ExportOptions['fit'];
};

export type FlywheelStepSpec = {
  id: string;
  label: string;
  sub?: string;
  tone?: Tone;
  variant?: Variant;
};

export type FlywheelLabelLayout = 'orbit' | 'columns';

export type FlywheelSceneSpec = DiagramChrome & {
  /** 中心 hub 圆内的文案(不给则不画 hub 圆, 中心留空) */
  center?: string;
  /**
   * 步骤标注版式(缺省 `'orbit'`):
   * - `'orbit'`: 每段文字摆在所属弧段中角朝外的周圈方位, 文字水平不旋转 —— 右半圈 `start` 向右、
   *   左半圈 `end` 向左、近顶/底 `|cos(midAngle)| < 0.35` 死区 `middle` 居中; 相邻过近或挡到任一段
   *   引线射线时沿各自中角确定性径向外推。引线从本体弧外径锚点短接到文字块外 leaderGap 处。
   * - `'columns'`: 旧版左右两列标注栈 + 外圈 halo 折线引线(按段中角 cos 分左右、各侧自上而下排)。
   */
  labelLayout?: FlywheelLabelLayout;
  /** 顺时针排列的 N 步(3..10 步), 从正上方 `startAngleDeg` 起沿顺时针展开 */
  steps: readonly FlywheelStepSpec[];
  outerRadius?: number;
  innerRadius?: number;
  /** 相邻弧段之间的角度缝(度, 缺省 6) */
  gapAngleDeg?: number;
  /** 第 0 段起始角(度, 屏幕坐标 0 = 右、90 = 下; 缺省 -90 = 正上方起顺时针) */
  startAngleDeg?: number;
  /** 每段末端一体箭头的角度长(度, 缺省 14; 0 = 不画箭头纯弧段) */
  headAngleDeg?: number;
  /** 箭头肩部超出弧段内外径的径向扩张(px, 缺省 8; 须保证内肩不碰 hub) */
  headFlare?: number;
  /** hub 外缘与弧段内径之间的缝(px, 缺省 14) */
  hubGap?: number;
  hubTone?: Tone;
  hubVariant?: Variant;
  /** 标注文案折行目标宽(px, 缺省 160); orbit / columns 两种版式共用 */
  calloutWidth?: number;
  margin?: number;
  calloutLineGap?: number;
  calloutRowGap?: number;
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
  fit?: ExportOptions['fit'];
};

export type RadialChromePlan = {
  texts: SceneText[];
  headerRect: Rect | null;
  footerRect: Rect | null;
};

export type ConcentricRingPlan = {
  id: string;
  index: number;
  rIn: number;
  rOut: number;
  midRadius: number;
  tone: Tone;
  variant: Variant;
  /** 外圈环为侧边引线中径锚点; 核心环为 null */
  anchor: Pt | null;
  side: 'left' | 'right' | null;
  labelBox: Rect;
};

export type ConcentricCalloutPlan = {
  ringId: string;
  index: number;
  side: 'left' | 'right';
  /** 环带中径上的锚点(落在该环 [rIn, rOut] 内) */
  anchor: Pt;
  /** 外圈 halo 圆上的折点与标注块旁终点 */
  haloPoint: Pt;
  end: Pt;
  points: Pt[];
  rect: Rect;
  textIds: string[];
};

export type ConcentricPlan = {
  center: Pt;
  innerRadius: number;
  outerRadius: number;
  rings: ConcentricRingPlan[];
  coreTextBox: Rect | null;
  callouts: ConcentricCalloutPlan[];
  width: number;
  height: number;
  maxWidth: number;
  chrome?: RadialChromePlan;
};

export type FlywheelStepPlan = {
  id: string;
  index: number;
  startAngleDeg: number;
  endAngleDeg: number;
  midAngleDeg: number;
  tone: Tone;
  variant: Variant;
  /** 引线弧上锚点: 落在本段弧本体角度区间内(orbit 取外径 outerRadius, columns 取中径 rMid) */
  anchor: Pt;
  /** 左右归属桶: 按 cos(midAngleDeg) 符号划分(orbit 顶/底居中块的具体对齐看 labelAlign) */
  side: 'left' | 'right';
  /** 文字块水平对齐方式(columns 恒为 start/end) */
  labelAlign?: 'start' | 'middle' | 'end';
  /** 该步全部文字行(含 sub)的并集盒 */
  calloutRect: Rect;
  /** 完整引线折点(orbit 为 `[anchor, end]` 径向短线; columns 为 `[anchor, haloPoint, end]`, 与底板 embed 一致) */
  points: Pt[];
  textIds: string[];
};

export type FlywheelPlan = {
  center: Pt;
  innerRadius: number;
  outerRadius: number;
  hubRadius: number | null;
  hubTextBox: Rect | null;
  steps: FlywheelStepPlan[];
  width: number;
  height: number;
  maxWidth: number;
  chrome?: RadialChromePlan;
};

// --- 缺省与纯几何原语 ------------------------------------------------------

export const CONCENTRIC_DEFAULTS = {
  innerRadius: 58,
  ringWidth: 44,
  ringGap: 6,
  calloutWidth: 168,
  /** 外圈 halo 半径超出最外环的距离(px) */
  haloOutset: 16,
  /** 引线 halo 折点所在竖直走廊与 halo 圆之间的水平距离(px) */
  elbowGap: 12,
  /** 引线终点与文字列之间的水平缝(px) */
  leaderGap: 12,
  calloutLineGap: 3,
  calloutRowGap: 24,
} as const;

export const FLYWHEEL_DEFAULTS = {
  outerRadius: 168,
  innerRadius: 104,
  gapAngleDeg: 7,
  startAngleDeg: -90,
  headAngleDeg: 14,
  headFlare: 8,
  hubGap: 14,
  calloutWidth: 160,
  haloOutset: 20,
  maxHaloOffsetDeg: 56,
  elbowGap: 14,
  leaderGap: 12,
  calloutLineGap: 3,
  calloutRowGap: 20,
  /** 默认标注版式: 周圈环绕 orbit; 旧左右两列档传 labelLayout: 'columns' */
  labelLayout: 'orbit',
  /** orbit 初始文字定位点半径超出 outerRadius + headFlare 的距离(px) */
  orbitLabelOutset: 34,
  /** orbit 水平对齐死区阈值: |cos(midAngle)| < 0.35 用 middle 居中, 否则右 start / 左 end */
  orbitAlignCos: 0.35,
  /** orbit 文字盒到箭头肩外圆(outerRadius + headFlare)的最小径向净空(px, 须 > leaderGap) */
  orbitShoulderGap: 18,
  /** orbit 任意两个文字盒之间的最小间距(px) */
  orbitLabelGap: 10,
  /** orbit 文字盒与任意其它段引线射线之间的净空间隔(px, 按外扩盒判定) */
  orbitRayClear: 3,
  /** orbit 纯几何径向外推步长(px, 固定步长无随机) */
  orbitPushStep: 2,
  minSteps: 3,
  maxSteps: 10,
} as const;

/** 极坐标 → 屏幕直角坐标(角度单位: 度; 0° = 正右, 90° = 正下, 角度增大 = 顺时针) */
export function polarPoint(cx: number, cy: number, r: number, angleDeg: number): Pt {
  for (const [k, v] of [['cx', cx], ['cy', cy], ['r', r], ['angleDeg', angleDeg]] as const) {
    assertFiniteNumber('polarPoint', k, v);
  }
  if (r < 0) throw new ShapeInputError('polarPoint', 'r', `为负(${r})`, '半径必须 ≥ 0');
  const a = (angleDeg * Math.PI) / 180;
  return { x: round1(cx + r * Math.cos(a)), y: round1(cy + r * Math.sin(a)) };
}

/** 圆环带闭合路径(两条子圆路径, 配合 `fill-rule="evenodd"` 画空心环) */
export function annulusPath(cx: number, cy: number, rIn: number, rOut: number): string {
  for (const [k, v] of [['cx', cx], ['cy', cy], ['rIn', rIn], ['rOut', rOut]] as const) {
    assertFiniteNumber('annulusPath', k, v);
  }
  if (rIn < 0 || rOut <= rIn) {
    throw new ShapeInputError('annulusPath', 'rOut', `需要 0 ≤ rIn < rOut(拿到 ${rIn}, ${rOut})`, '环带内外径必须满足 0 ≤ rIn < rOut');
  }
  const circleSub = (r: number): string => {
    const l = fmt(round1(cx - r));
    const rr = fmt(round1(cx + r));
    const yy = fmt(round1(cy));
    const rad = fmt(round1(r));
    return `M ${rr} ${yy} A ${rad} ${rad} 0 1 1 ${l} ${yy} A ${rad} ${rad} 0 1 1 ${rr} ${yy} Z`;
  };
  return rIn > 0 ? `${circleSub(rOut)} ${circleSub(rIn)}` : circleSub(rOut);
}

/**
 * 圆弧段闭合路径(含 `A` 弧命令, 顺时针 sweep=1):
 * - `headAngleDeg = 0`: 纯环扇形;
 * - `headAngleDeg > 0`: 末端留 `headAngleDeg` 角度做一体箭头, 尖角落在 `endAngleDeg` 的中径处。
 */
export function arcSegmentPath(
  cx: number, cy: number, rIn: number, rOut: number,
  startAngleDeg: number, endAngleDeg: number, headAngleDeg = 0, headFlare = 0,
): string {
  for (const [k, v] of [['cx', cx], ['cy', cy], ['rIn', rIn], ['rOut', rOut], ['startAngleDeg', startAngleDeg], ['endAngleDeg', endAngleDeg], ['headAngleDeg', headAngleDeg], ['headFlare', headFlare]] as const) {
    assertFiniteNumber('arcSegmentPath', k, v);
  }
  if (rIn <= 0 || rOut <= rIn) {
    throw new ShapeInputError('arcSegmentPath', 'rIn', `需要 0 < rIn < rOut(拿到 ${rIn}, ${rOut})`, '圆弧段内外径必须满足 0 < rIn < rOut');
  }
  if (headFlare < 0 || rIn - headFlare <= 0) {
    throw new ShapeInputError('arcSegmentPath', 'headFlare', `须 ≥ 0 且 rIn − headFlare > 0(拿到 flare=${headFlare}, rIn=${rIn})`, '箭头内肩不能收进圆心');
  }
  const span = endAngleDeg - startAngleDeg;
  if (span <= 0 || span >= 360) {
    throw new ShapeInputError('arcSegmentPath', 'endAngleDeg', `跨度须落在 (0, 360) 度内(拿到 ${span})`, '弧段不能反向或整圈闭合');
  }
  if (headAngleDeg < 0 || headAngleDeg >= span) {
    throw new ShapeInputError('arcSegmentPath', 'headAngleDeg', `须满足 0 ≤ headAngleDeg < 弧段跨度(拿到 ${headAngleDeg}, 跨度 ${span})`, '箭头角度不能超过弧段本身');
  }
  const p = (r: number, deg: number): string => {
    const a = (deg * Math.PI) / 180;
    return `${fmt(round1(cx + r * Math.cos(a)))} ${fmt(round1(cy + r * Math.sin(a)))}`;
  };
  const bodyEndDeg = endAngleDeg - headAngleDeg;
  const bodySpan = bodyEndDeg - startAngleDeg;
  const large = bodySpan > 180 ? 1 : 0;
  const radOut = fmt(round1(rOut));
  const radIn = fmt(round1(rIn));
  let d = `M ${p(rOut, startAngleDeg)} A ${radOut} ${radOut} 0 ${large} 1 ${p(rOut, bodyEndDeg)}`;
  if (headAngleDeg > 0) {
    if (headFlare > 0) d += ` L ${p(rOut + headFlare, bodyEndDeg)}`;
    d += ` L ${p((rIn + rOut) / 2, endAngleDeg)}`;
    if (headFlare > 0) d += ` L ${p(rIn - headFlare, bodyEndDeg)}`;
  }
  d += ` L ${p(rIn, bodyEndDeg)} A ${radIn} ${radIn} 0 ${large} 0 ${p(rIn, startAngleDeg)} Z`;
  return d;
}

// --- 内部守卫与共享解算 ----------------------------------------------------

const SHAPE_C = 'buildConcentricScene';
const SHAPE_F = 'buildFlywheelScene';
const VARIANTS: readonly Variant[] = ['outline', 'tint', 'solid'];
type Side = 'left' | 'right';

const readTone = (shape: string, v: unknown, field: string): Tone | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(TONES as readonly string[]).includes(v)) {
    throw new ShapeInputError(shape, field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `tone 只认 ${TONES.join(' / ')}`);
  }
  return v as Tone;
};

const readVariant = (shape: string, v: unknown, field: string): Variant | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(VARIANTS as readonly string[]).includes(v)) {
    throw new ShapeInputError(shape, field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `variant 只认 ${VARIANTS.join(' / ')}`);
  }
  return v as Variant;
};

const posKnob = (shape: string, field: string, v: number, allowZero = false): number => {
  assertFiniteNumber(shape, field, v, '尺寸参数是有限数; 半径/厚度须 > 0');
  if (allowZero ? v < 0 : v <= 0) {
    throw new ShapeInputError(shape, field, `须${allowZero ? ' ≥ 0' : ' > 0'}(拿到 ${v})`, `尺寸参数须${allowZero ? ' ≥ 0' : ' > 0'}`);
  }
  return v;
};

const checkIdLabel = (shape: string, item: { id?: unknown; label?: unknown; sub?: unknown }, i: number, seen: Set<string>, prefix: string): void => {
  const where = `${prefix}[${i}]`;
  if (!item || typeof item !== 'object') throw new ShapeInputError(shape, where, '不是对象', '给 { id, label, sub?, tone?, variant? }');
  if (typeof item.id !== 'string' || item.id.length === 0) throw new ShapeInputError(shape, `${where}.id`, '缺失或空串', 'id 用于标注与 plan 对账, 必须唯一非空');
  if (seen.has(item.id)) throw new ShapeInputError(shape, `${where}.id`, `重名(${item.id})`, 'id 必须唯一');
  seen.add(item.id);
  if (typeof item.label !== 'string' || item.label.length === 0) throw new ShapeInputError(shape, `${where}.label`, '缺失或空串', 'label 必须是非空文案');
  if (item.sub !== undefined && (typeof item.sub !== 'string' || item.sub.length === 0)) {
    throw new ShapeInputError(shape, `${where}.sub`, '是空串或非字符串', 'sub 可选; 不要就别给, 给了就得非空');
  }
};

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
  chrome.footers.forEach((content, i) => out.push({ part: 'footer', index: i, content }));
  return out;
};

const chromeNote = (entry: ChromeEntry, id: string, x: number, top: number, fitH: number): SceneText => textNote({
  id, content: entry.content, anchor: 'start',
  ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}),
  ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
  at: { x, y: round1(top + fitH / 2) },
});

type CalloutLineSpec = { content: string; fontSize: number; weight: number; color: string };

type PreparedBlock = {
  lines: CalloutLineSpec[];
  fits: ReturnType<typeof textFit>[];
  w: number;
  h: number;
  centerRel: number;
};

/** 按 textFit 反算一组文字行的并集盒宽与高(lineGap 与 emitBlockTexts 共用同一份) */
const measureLines = (lines: CalloutLineSpec[], lineGap: number) => {
  const fits = lines.map((l) => textFit({ content: l.content, fontSize: l.fontSize, weight: l.weight, anchor: 'start' }));
  const w = Math.max(...fits.map((f) => f.w));
  const h = fits.reduce((acc, f) => acc + f.h, 0) + lineGap * (fits.length - 1);
  return { fits, w, h };
};

/** 把一列标注块按块高 + calloutRowGap 排成竖栈, 返回各块中心相对栈中心的偏移 */
function prepareSideStack(blocks: CalloutLineSpec[][], lineGap: number, rowGap: number): PreparedBlock[] {
  const sized = blocks.map((lines) => ({ lines, ...measureLines(lines, lineGap), centerRel: 0 }));
  if (!sized.length) return [];
  const stackH = sized.reduce((acc, b) => acc + b.h, 0) + rowGap * (sized.length - 1);
  let cursor = -stackH / 2;
  for (const b of sized) {
    b.centerRel = round1(cursor + b.h / 2);
    cursor += b.h + rowGap;
  }
  return sized;
}

/** 在 `ty` 中心高度处把一组逻辑行落成 SceneText(`start` = x 为左缘, `middle` = x 为中心) */
const emitBlockTexts = (
  idPrefix: string, block: PreparedBlock, lineGap: number,
  anchor: 'start' | 'middle' | 'end', x: number, ty: number,
): SceneText[] => {
  const out: SceneText[] = [];
  let cursor = ty - block.h / 2;
  block.fits.forEach((fit, i) => {
    const spec = block.lines[i];
    out.push(textNote({
      id: `${idPrefix}-l${i}`, content: spec.content, anchor,
      fontSize: spec.fontSize, weight: spec.weight, color: spec.color,
      at: { x: round1(x), y: round1(cursor + fit.h / 2) },
    }));
    cursor += fit.h + lineGap;
  });
  return out;
};

type OrbitLabelAlign = 'start' | 'middle' | 'end';

type OrbitLayoutSeg = {
  index: number;
  midA: number;
  leaderA: number;
  align: OrbitLabelAlign;
  block: PreparedBlock;
};

type OrbitLocalSlot = {
  textX: number;
  ty: number;
  entryT: number | null;
  rect: Rect;
  anchorLocal: Pt;
  endLocal: Pt;
};

/** 从 origin 沿 angleDeg 射线与矩形的正向首个交点参数 t(无交返回 null); 距离沿单位方向量取 */
function rayRectT(origin: Pt, angleDeg: number, rect: Rect): number | null {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const slabs: readonly (readonly [number, number, number, number])[] = [
    [origin.x, dx, rect.x, rect.x + rect.w],
    [origin.y, dy, rect.y, rect.y + rect.h],
  ];
  let t0 = -Infinity;
  let t1 = Infinity;
  for (const [o, d, lo, hi] of slabs) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return null;
      continue;
    }
    const a = (lo - o) / d;
    const b = (hi - o) / d;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (t1 < Math.max(t0, 0)) return null;
  return t0 >= 0 ? t0 : t1;
}

/**
 * orbit 周圈落位(局部圆心 (0,0), 平移不变): 每个文字块初始落在本段中角射线 r0 = outer+flare+outset 上,
 * 按 cos(midAngle) 死区选 start/middle/end。候选依次满足三条才收, 否则沿本段中角固定步长径向外推:
 *   ① 整盒离箭头肩外圆 ≥ orbitShoulderGap, 且与已放文字盒间距 ≥ orbitLabelGap;
 *   ② 本段引线射线能进入该盒, 且引线终点(盒前 leaderGap)落在肩外圆之外;
 *   ③ 该盒不碰任何其它段(含尚未落位的段)的径向引线射线(按外扩 orbitRayClear 盒判定)。
 * 于是每根引线都是 `anchor(rOut) → end` 的单段径向直线: 角度锁在本段弧本体内, 不穿其它弧段/hub,
 * 不同射线只共圆心而线段均从外径起, 故引线两两不交; ③ 又保证射线上的其它文字盒不存在, 故不穿字。
 * 终止性: 矩形沿固定射线平移时, 与任一固定凸障碍(圆盘 / 已放盒 / 其它射线外扩盒)相交的参数集合都是
 * 有界区间, r 推过所有区间上界后恒合法, 所以 while 外推必在有限步收敛(纯几何、零随机、坐标 round1)。
 */
function layoutFlywheelOrbit(
  segs: readonly OrbitLayoutSeg[], outerRadius: number, headFlare: number,
  lineGap: number, leaderGap: number,
): OrbitLocalSlot[] {
  const origin: Pt = { x: 0, y: 0 };
  const { orbitLabelOutset, orbitShoulderGap, orbitLabelGap, orbitRayClear, orbitPushStep } = FLYWHEEL_DEFAULTS;
  const keepR = outerRadius + headFlare + orbitShoulderGap;
  const placedRects: Rect[] = [];
  const out: OrbitLocalSlot[] = [];

  for (const seg of segs) {
    const rad = (seg.midA * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const lrad = (seg.leaderA * Math.PI) / 180;
    const make = (r: number): OrbitLocalSlot => {
      const textX = round1(r * ux);
      const ty = round1(r * uy);
      const notes = emitBlockTexts(`orbit-measure-${seg.index}`, seg.block, lineGap, seg.align, textX, ty);
      const rect = bounds(notes.map((n) => n.rect))!;
      const entryT = rayRectT(origin, seg.leaderA, rect);
      const tEnd = entryT !== null ? Math.max(0, entryT - leaderGap) : 0;
      return {
        textX, ty, entryT, rect,
        anchorLocal: polarPoint(0, 0, outerRadius, seg.leaderA),
        endLocal: { x: round1(tEnd * Math.cos(lrad)), y: round1(tEnd * Math.sin(lrad)) },
      };
    };
    const fits = (s: OrbitLocalSlot): boolean => {
      const nx = Math.max(s.rect.x, Math.min(0, s.rect.x + s.rect.w));
      const ny = Math.max(s.rect.y, Math.min(0, s.rect.y + s.rect.h));
      if (Math.hypot(nx, ny) < keepR) return false;
      if (s.entryT === null || s.entryT - leaderGap <= outerRadius + headFlare + 4) return false;
      if (placedRects.some((r) => rectsOverlap(s.rect, r, orbitLabelGap))) return false;
      const grown: Rect = {
        x: s.rect.x - orbitRayClear, y: s.rect.y - orbitRayClear,
        w: s.rect.w + 2 * orbitRayClear, h: s.rect.h + 2 * orbitRayClear,
      };
      for (const other of segs) {
        if (other.index === seg.index) continue;
        if (rayRectT(origin, other.leaderA, grown) !== null) return false;
      }
      return true;
    };

    let r = outerRadius + headFlare + orbitLabelOutset;
    let slot = make(r);
    while (!fits(slot)) {
      r += orbitPushStep;
      slot = make(r);
    }
    placedRects.push(slot.rect);
    out.push(slot);
  }
  return out;
}

// --- 主入口: 同心圆层级 ----------------------------------------------------

const DEFAULT_TONE_SEQ: readonly Tone[] = ['slate', 'emerald', 'amber', 'violet', 'blue', 'rose', 'teal'];
const toneAt = (i: number): Tone => DEFAULT_TONE_SEQ[i % DEFAULT_TONE_SEQ.length];

const wrapLines = (text: string, maxW: number, fontSize: number, weight: number): string =>
  wrapToWidth({ text, maxWidth: maxW, fontSize, weight }).lines.join('\n');

/**
 * 同心圆层级 Scene Builder: `{ rings, callouts?, ...chrome }` → `{ scene, options, plan }`。
 *
 * 版式与标注契约:
 * - `rings[0]` 是核心圆: `label` / `sub` / `callouts[rings[0].id]`(若有)全部排在圆内, 单逻辑块宽 ≤
 *   内接正方形安全宽 `2r/√2`, 且整块文字外接角点到圆心距离 + 5px ≤ 核心半径(不够时自动撑大核心半径,
 *   实际半径见 `plan.innerRadius`)。
 * - `rings[1..]` 是外圈环带: 窄环内不放字, 每环一个侧边标注块(`label` 粗体 + 可选 `sub` + 可选
 *   `callouts[id]`, 按 `calloutWidth` 折行)。`labelSide: 'both'`(缺省)把外圈环前半放左列、后半放右列;
 *   `'right'` 全部放右列。各侧列内按环序自上而下排。
 * - 引线折点 `[anchor(环中径) → haloPoint(外圈 halo 圆同射线点) → end(文字列旁走廊点)]` 烘进底板 embed:
 *   同侧引线不交叉、全部落在文字列外侧的走廊里(不碰任何文字块), 锚点坐标同时写进 `plan`。
 */
export function buildConcentricScene(spec: ConcentricSceneSpec): BuiltDiagram<ConcentricPlan> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError(SHAPE_C, 'spec', '不是对象', '入参是 { rings, callouts?, ...chrome }');
  }
  const { level, theme, maxWidth } = resolvePatternBase(spec, SHAPE_C);
  const chrome = readDiagramChrome(spec, SHAPE_C);
  const rings = spec.rings;
  if (!Array.isArray(rings) || rings.length < 1) {
    throw new ShapeInputError(SHAPE_C, 'rings', '为空或非数组', '至少 1 层(核心圆 + 外圈环带从核心向外排)');
  }
  const seen = new Set<string>();
  rings.forEach((r, i) => {
    checkIdLabel(SHAPE_C, r, i, seen, 'rings');
    readTone(SHAPE_C, r.tone, `rings[${i}].tone`);
    readVariant(SHAPE_C, r.variant, `rings[${i}].variant`);
  });
  const margin = posKnob(SHAPE_C, 'margin', spec.margin ?? PATTERNS_DEFAULTS.margin, true);
  const innerRadiusKnob = posKnob(SHAPE_C, 'innerRadius', spec.innerRadius ?? CONCENTRIC_DEFAULTS.innerRadius);
  const ringWidth = posKnob(SHAPE_C, 'ringWidth', spec.ringWidth ?? CONCENTRIC_DEFAULTS.ringWidth);
  const ringGap = posKnob(SHAPE_C, 'ringGap', spec.ringGap ?? CONCENTRIC_DEFAULTS.ringGap, true);
  const calloutWidth = posKnob(SHAPE_C, 'calloutWidth', spec.calloutWidth ?? CONCENTRIC_DEFAULTS.calloutWidth);
  const lineGap = posKnob(SHAPE_C, 'calloutLineGap', spec.calloutLineGap ?? CONCENTRIC_DEFAULTS.calloutLineGap);
  if (lineGap <= 1) throw new ShapeInputError(SHAPE_C, 'calloutLineGap', `过小(${lineGap})`, '逻辑块间距须 > 1px, 避免 text_overlap');
  const rowGap = posKnob(SHAPE_C, 'calloutRowGap', spec.calloutRowGap ?? CONCENTRIC_DEFAULTS.calloutRowGap);
  const labelSide: RadialLabelSide = spec.labelSide ?? 'both';
  assertOneOf(SHAPE_C, 'labelSide', labelSide, ['both', 'right']);

  const ringIds = new Set(rings.map((r) => r.id));
  const callouts = spec.callouts ?? {};
  if (spec.callouts !== undefined && (spec.callouts === null || typeof spec.callouts !== 'object' || Array.isArray(spec.callouts))) {
    throw new ShapeInputError(SHAPE_C, 'callouts', '不是对象', 'callouts 是 { [ringId]: string } 映射');
  }
  for (const key of Object.keys(callouts)) {
    if (!ringIds.has(key)) {
      throw new ShapeInputError(SHAPE_C, `callouts.${key}`, '不是已声明的 ring id', `已知 ring id: ${[...ringIds].join(' / ')}`);
    }
    if (typeof callouts[key] !== 'string' || callouts[key].trim().length === 0) {
      throw new ShapeInputError(SHAPE_C, `callouts.${key}`, '不是非空字符串', '补充说明给了就要有可读文案; 不要就删键');
    }
  }

  // ① 核心圆半径: 文字块内接圆心安全(外接角点到圆心 ≤ r - 5), 不够自动撑大
  const coreSpec = rings[0];
  const coreTone = readTone(SHAPE_C, coreSpec.tone, 'rings[0].tone') ?? toneAt(0);
  const coreVariant = readVariant(SHAPE_C, coreSpec.variant, 'rings[0].variant') ?? 'solid';
  const coreSt = toneStyle(theme, coreTone, coreVariant);
  const coreLinesFor = (r: number): CalloutLineSpec[] => {
    const safeW = (2 * r) / Math.SQRT2 - 8;
    const lines: CalloutLineSpec[] = [
      { content: wrapLines(coreSpec.label, safeW, 13, 600), fontSize: 13, weight: 600, color: coreSt.text },
    ];
    if (coreSpec.sub !== undefined) lines.push({ content: wrapLines(coreSpec.sub, safeW, 11, 400), fontSize: 11, weight: 400, color: coreSt.text });
    if (callouts[coreSpec.id] !== undefined) {
      lines.push({ content: wrapLines(callouts[coreSpec.id], safeW, 11, 400), fontSize: 11, weight: 400, color: coreSt.text });
    }
    return lines;
  };
  const fitCoreRadius = (startR: number): { r: number; m: ReturnType<typeof measureLines> } => {
    let r = startR;
    let m = measureLines(coreLinesFor(r), lineGap);
    for (let iter = 0; iter < 24 && Math.hypot(m.w / 2, m.h / 2) + 5 > r; iter++) {
      r = Math.ceil(Math.hypot(m.w / 2, m.h / 2) + 6);
      m = measureLines(coreLinesFor(r), lineGap);
    }
    return { r, m };
  };
  const hasTinyTail = (r: number): boolean =>
    coreLinesFor(r).some((l) => {
      const rows = l.content.split('\n');
      return rows.length > 1 && Array.from(rows[rows.length - 1]).length <= 2;
    });
  let coreFit = fitCoreRadius(innerRadiusKnob);
  // 孤字尾行回避: 6 字折成 5+1 这类碎尾说明核心略窄, 小幅外扩核心半径直到不折或折得整齐(上限 8 步)
  for (let bump = 0; bump < 8 && hasTinyTail(coreFit.r); bump++) {
    coreFit = fitCoreRadius(coreFit.r + 6);
  }
  const r0 = coreFit.r;

  // ② 外圈半径与侧边标注块
  const ringRadii: { rIn: number; rOut: number; midRadius: number }[] = rings.map(() => ({ rIn: 0, rOut: 0, midRadius: 0 }));
  ringRadii[0] = { rIn: 0, rOut: round1(r0), midRadius: round1(r0 / 2) };
  let cursorOut = r0;
  for (let i = 1; i < rings.length; i++) {
    const rIn = cursorOut + ringGap;
    ringRadii[i] = { rIn: round1(rIn), rOut: round1(rIn + ringWidth), midRadius: round1(rIn + ringWidth / 2) };
    cursorOut = rIn + ringWidth;
  }
  const R = ringRadii[ringRadii.length - 1].rOut;
  const Rh = R + CONCENTRIC_DEFAULTS.haloOutset;

  const outerIdxs = rings.map((_, i) => i).slice(1);
  const cut = labelSide === 'right' ? 0 : Math.ceil(outerIdxs.length / 2);
  const leftIdxs = labelSide === 'right' ? [] : outerIdxs.slice(0, cut);
  const rightIdxs = outerIdxs.slice(cut);

  const linesForOuter = (i: number): CalloutLineSpec[] => {
    const r = rings[i];
    const tone = readTone(SHAPE_C, r.tone, `rings[${i}].tone`) ?? toneAt(i);
    const lines: CalloutLineSpec[] = [
      { content: wrapLines(r.label, calloutWidth, 13, 600), fontSize: 13, weight: 600, color: theme.tones[tone].text },
    ];
    if (r.sub !== undefined) lines.push({ content: wrapLines(r.sub, calloutWidth, 11, 400), fontSize: 11, weight: 400, color: theme.label });
    if (callouts[r.id] !== undefined) lines.push({ content: wrapLines(callouts[r.id], calloutWidth, 11, 400), fontSize: 11, weight: 400, color: theme.label });
    return lines;
  };
  const leftStack = prepareSideStack(leftIdxs.map(linesForOuter), lineGap, rowGap);
  const rightStack = prepareSideStack(rightIdxs.map(linesForOuter), lineGap, rowGap);
  const leftW = leftStack.length ? Math.max(...leftStack.map((b) => b.w)) : 0;
  const rightW = rightStack.length ? Math.max(...rightStack.map((b) => b.w)) : 0;
  const { elbowGap, leaderGap } = CONCENTRIC_DEFAULTS;
  const leftHalfW = leftStack.length ? Rh + elbowGap + leaderGap + leftW : R;
  const rightHalfW = rightStack.length ? Rh + elbowGap + leaderGap + rightW : R;

  // ③ chrome 与画布预算
  const entries = chromeEntriesOf(chrome);
  const measuredChrome = entries.map((entry) => ({
    entry,
    fit: textFit({ content: entry.content, ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}), ...(entry.weight !== undefined ? { weight: entry.weight } : {}), anchor: 'start' }),
  }));
  const maxChromeW = measuredChrome.length ? Math.max(...measuredChrome.map((m) => m.fit.w)) : 0;
  const diagramW = round1(leftHalfW + rightHalfW);
  const spanW = Math.max(diagramW, maxChromeW);
  const canvasW = round1(spanW + 2 * margin);
  if (canvasW > maxWidth + 1e-9) {
    throw new ShapeInputError(
      SHAPE_C, 'maxWidth', `自然宽 ${canvasW}px 超出预算 ${maxWidth}px 共 ${round1(canvasW - maxWidth)}px`,
      `调小 ringWidth / calloutWidth 或缩短文案, 或把 maxWidth 提到至少 ${canvasW}px`,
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
      const note = chromeNote(entry, `rc-chrome-${entry.part}`, margin, y, fit.h);
      headerNotes.push(note);
      rects.push(note.rect);
      y += fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = bounds(rects)!;
    contentTop = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }
  const leftMaxH = leftStack.length ? leftStack.reduce((a, b) => a + b.h, 0) + rowGap * (leftStack.length - 1) : 0;
  const rightMaxH = rightStack.length ? rightStack.reduce((a, b) => a + b.h, 0) + rowGap * (rightStack.length - 1) : 0;
  const halfSpan = Math.max(R, leftMaxH / 2, rightMaxH / 2);
  const originX = round1(margin + (spanW - diagramW) / 2);
  const cx = round1(originX + leftHalfW);
  const cy = round1(contentTop + halfSpan);

  // ④ 侧边文字 + 引线(点列与 embed 里画的完全一致)
  const texts: SceneText[] = [...headerNotes];
  const calloutPlans: ConcentricCalloutPlan[] = [];
  const calloutByRing = new Map<number, { anchor: Pt; side: Side; rect: Rect }>();
  const leaderInk: { points: Pt[]; stroke: string }[] = [];

  const emitSide = (idxs: number[], stack: PreparedBlock[], side: Side): void => {
    stack.forEach((block, j) => {
      const ri = idxs[j];
      const ring = rings[ri];
      const ty = round1(cy + block.centerRel);
      const p2x = round1(side === 'left' ? cx - (Rh + elbowGap) : cx + (Rh + elbowGap));
      const textX = round1(side === 'left' ? p2x - leaderGap : p2x + leaderGap);
      const notes = emitBlockTexts(`rc-callout-${ring.id}`, block, lineGap, side === 'left' ? 'end' : 'start', textX, ty);
      texts.push(...notes);
      const rect = bounds(notes.map((n) => n.rect))!;

      const dy = ty - cy;
      const uy = dy === 0 ? 0 : dy / Math.hypot(dy, Rh);
      const ux = side === 'left' ? -Math.sqrt(Math.max(0, 1 - uy * uy)) : Math.sqrt(Math.max(0, 1 - uy * uy));
      const midR = ringRadii[ri].midRadius;
      const anchor: Pt = { x: round1(cx + midR * ux), y: round1(cy + midR * uy) };
      const haloPoint: Pt = { x: round1(cx + Rh * ux), y: round1(cy + Rh * uy) };
      const end: Pt = { x: p2x, y: ty };
      const points = [anchor, haloPoint, end];
      const tone = readTone(SHAPE_C, ring.tone, 'tone') ?? toneAt(ri);
      const stroke = theme.tones[tone].edge ?? theme.tones[tone].border;
      leaderInk.push({ points, stroke });
      calloutByRing.set(ri, { anchor, side, rect });
      calloutPlans.push({ ringId: ring.id, index: ri, side, anchor, haloPoint, end, points, rect, textIds: notes.map((n) => n.id) });
    });
  };
  emitSide(leftIdxs, leftStack, 'left');
  emitSide(rightIdxs, rightStack, 'right');
  calloutPlans.sort((a, b) => a.index - b.index);

  // ⑤ 核心圆内文字 + 圆环 embed + 引线
  const coreLines = coreLinesFor(r0);
  const coreBlock: PreparedBlock = { lines: coreLines, ...measureLines(coreLines, lineGap), centerRel: 0 };
  const coreNotes = emitBlockTexts('rc-core', coreBlock, lineGap, 'middle', cx, cy);
  texts.push(...coreNotes);
  const coreTextBox = bounds(coreNotes.map((n) => n.rect))!;

  let minX = cx - R;
  let maxX = cx + R;
  let minY = cy - R;
  let maxY = cy + R;
  for (const l of leaderInk) {
    for (const p of l.points) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  const strokePad = 6;
  const ex = round1(minX - strokePad);
  const ey = round1(minY - strokePad);
  const ew = round1(maxX - minX + 2 * strokePad);
  const eh = round1(maxY - minY + 2 * strokePad);
  const local = (p: Pt): string => `${fmt(round1(p.x - ex))} ${fmt(round1(p.y - ey))}`;
  const lx = (x: number): string => fmt(round1(x - ex));
  const ly = (y: number): string => fmt(round1(y - ey));

  const parts: string[] = [];
  // 外圈到核心逐个落, 环间 ringGap 留缝不重叠
  for (let i = 1; i < rings.length; i++) {
    const r = rings[i];
    const tone = readTone(SHAPE_C, r.tone, 'tone') ?? toneAt(i);
    const variant = readVariant(SHAPE_C, r.variant, 'variant') ?? 'tint';
    const st = toneStyle(theme, tone, variant);
    const rr = ringRadii[i];
    parts.push(`<path d="${annulusPath(cx - ex, cy - ey, rr.rIn, rr.rOut)}" fill-rule="evenodd" fill="${st.fill}" stroke="${st.stroke}" stroke-width="${st.strokeWidth}" data-ring-index="${i}"/>`);
  }
  parts.push(`<circle cx="${lx(cx)}" cy="${ly(cy)}" r="${fmt(round1(r0))}" fill="${coreSt.fill}" stroke="${coreSt.stroke}" stroke-width="${coreSt.strokeWidth}" data-ring-index="0"/>`);
  for (const l of leaderInk) {
    const d = `M ${l.points.map((p) => local(p)).join(' L ')}`;
    parts.push(`<path d="${d}" fill="none" stroke="${l.stroke}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`);
    parts.push(`<circle cx="${fmt(round1(l.points[0].x - ex))}" cy="${fmt(round1(l.points[0].y - ey))}" r="3" fill="${l.stroke}"/>`);
  }
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ew} ${eh}" width="${ew}" height="${eh}">${parts.join('')}</svg>`;
  const embeds: SceneEmbed[] = [{ id: 'rc-geometry', rect: { x: ex, y: ey, w: ew, h: eh }, asset: embedAsset(markup, { name: 'rc-geometry' }) }];

  let contentBottom = round1(cy + halfSpan);
  if (footers.length) {
    let y = round1(contentBottom + BORDER_CLEARANCE);
    const rects: Rect[] = [];
    for (const { entry, fit } of footers) {
      const note = chromeNote(entry, `rc-chrome-footer-${entry.index ?? 0}`, margin, y, fit.h);
      footerNotes.push(note);
      rects.push(note.rect);
      y += fit.h + HEADING_LAYOUT.rowGap;
    }
    texts.push(...footerNotes);
    footerRect = bounds(rects)!;
    contentBottom = Math.max(...rects.map((r) => r.y + r.h));
  }
  const canvasH = round1(contentBottom + margin);

  const ringPlans: ConcentricRingPlan[] = rings.map((r, i) => {
    const tone = readTone(SHAPE_C, r.tone, 'tone') ?? toneAt(i);
    const variant = readVariant(SHAPE_C, r.variant, 'variant') ?? (i === 0 ? 'solid' : 'tint');
    const rr = ringRadii[i];
    const co = calloutByRing.get(i);
    return {
      id: r.id, index: i, rIn: rr.rIn, rOut: rr.rOut, midRadius: rr.midRadius, tone, variant,
      anchor: co?.anchor ?? null, side: co?.side ?? null,
      labelBox: i === 0 ? coreTextBox : co!.rect,
    };
  });
  // 外圈 labelBox 只取该块第一行 label 的矩形
  for (const cp of calloutPlans) {
    const rp = ringPlans[cp.index];
    const note = texts.find((t) => t.id === cp.textIds[0]);
    if (note && cp.index !== 0) rp.labelBox = note.rect;
  }

  const scene: Scene = {
    width: canvasW, height: canvasH, nodes: [], edges: [], labels: [], texts, groups: [], embeds,
  };
  const plan: ConcentricPlan = {
    center: { x: cx, y: cy },
    innerRadius: round1(r0), outerRadius: R, rings: ringPlans, coreTextBox, callouts: calloutPlans,
    width: canvasW, height: canvasH, maxWidth,
  };
  if (entries.length > 0) plan.chrome = { texts: [...headerNotes, ...footerNotes], headerRect, footerRect };

  const options: ExportOptions = {
    level, theme,
    fit: spec.fit === undefined ? { ...PATTERNS_DEFAULTS.fit } : spec.fit,
    ...(spec.title !== undefined ? { title: spec.title } : {}),
    ...(spec.nodeStyles !== undefined ? { nodeStyles: spec.nodeStyles } : {}),
    ...(spec.groupStyles !== undefined ? { groupStyles: spec.groupStyles } : {}),
    ...(spec.edgeStyles !== undefined ? { edgeStyles: spec.edgeStyles } : {}),
  };
  return { scene, options, plan };
}

// --- 主入口: 闭环飞轮 --------------------------------------------------------

const FW_TONE_SEQ: readonly Tone[] = ['emerald', 'teal', 'blue', 'violet', 'amber', 'rose', 'slate'];

/**
 * 闭环飞轮 Scene Builder: `{ center?, steps, ...chrome }` → `{ scene, options, plan }`。
 *
 * - `steps` 按顺时针从 `startAngleDeg`(缺省 -90°, 正上方)依次排布, 每段占 `360/N - gapAngleDeg`,
 *   末端内嵌一体三角箭头指向顺时针下一段; `center` 给了就在内圈画 hub 圆并放字(内接安全宽内, 装不下当场抛)。
 * - 步骤文字不塞进弧段也不斜排: 缺省 `labelLayout: 'orbit'` 把每段文字摆在该段中角朝外的周圈方位
 *   (右 `start` / 左 `end` / 近顶底死区 `middle`), 引线从本段本体弧外径锚点沿径向短接到文字块前 `leaderGap` 处;
 *   传 `'columns'` 回到旧版左右标注栈 + halo 折线引线。
 */
export function buildFlywheelScene(spec: FlywheelSceneSpec): BuiltDiagram<FlywheelPlan> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError(SHAPE_F, 'spec', '不是对象', '入参是 { center?, steps, ...chrome }');
  }
  const { level, theme, maxWidth } = resolvePatternBase(spec, SHAPE_F);
  const chrome = readDiagramChrome(spec, SHAPE_F);
  const steps = spec.steps;
  if (!Array.isArray(steps) || steps.length < FLYWHEEL_DEFAULTS.minSteps || steps.length > FLYWHEEL_DEFAULTS.maxSteps) {
    throw new ShapeInputError(
      SHAPE_F, 'steps', `步数须为 ${FLYWHEEL_DEFAULTS.minSteps}..${FLYWHEEL_DEFAULTS.maxSteps}(拿到 ${Array.isArray(steps) ? steps.length : typeof steps})`,
      '飞轮至少 3 步、至多 10 步; 更多环节请拆阶段或改价值链',
    );
  }
  const seen = new Set<string>();
  steps.forEach((s, i) => {
    checkIdLabel(SHAPE_F, s, i, seen, 'steps');
    readTone(SHAPE_F, s.tone, `steps[${i}].tone`);
    readVariant(SHAPE_F, s.variant, `steps[${i}].variant`);
  });
  const margin = posKnob(SHAPE_F, 'margin', spec.margin ?? PATTERNS_DEFAULTS.margin, true);
  const outerRadius = posKnob(SHAPE_F, 'outerRadius', spec.outerRadius ?? FLYWHEEL_DEFAULTS.outerRadius);
  const innerRadius = posKnob(SHAPE_F, 'innerRadius', spec.innerRadius ?? FLYWHEEL_DEFAULTS.innerRadius);
  if (innerRadius >= outerRadius) {
    throw new ShapeInputError(SHAPE_F, 'innerRadius', `内径须 < 外径(拿到 ${innerRadius} ≥ ${outerRadius})`, 'innerRadius 必须小于 outerRadius');
  }
  const gapAngleDeg = posKnob(SHAPE_F, 'gapAngleDeg', spec.gapAngleDeg ?? FLYWHEEL_DEFAULTS.gapAngleDeg, true);
  const startAngleDeg = spec.startAngleDeg ?? FLYWHEEL_DEFAULTS.startAngleDeg;
  assertFiniteNumber(SHAPE_F, 'startAngleDeg', startAngleDeg, '起始角是有限角度数');
  const headAngleDeg = posKnob(SHAPE_F, 'headAngleDeg', spec.headAngleDeg ?? FLYWHEEL_DEFAULTS.headAngleDeg, true);
  const headFlare = posKnob(SHAPE_F, 'headFlare', spec.headFlare ?? FLYWHEEL_DEFAULTS.headFlare, true);
  if (innerRadius - headFlare <= 0) throw new ShapeInputError(SHAPE_F, 'headFlare', `内肩收进圆心(innerRadius=${innerRadius}, headFlare=${headFlare})`, '减小 headFlare 或调大 innerRadius');
  const spanDeg = 360 / steps.length - gapAngleDeg;
  if (spanDeg <= headAngleDeg + 4) {
    throw new ShapeInputError(
      SHAPE_F, 'gapAngleDeg', `缝隙或箭头过大, 弧段本体跨度只剩 ${round1(spanDeg - headAngleDeg)}°`,
      '调小 gapAngleDeg 或 headAngleDeg, 保证每段弧本体有可读长度',
    );
  }
  const hubGap = posKnob(SHAPE_F, 'hubGap', spec.hubGap ?? FLYWHEEL_DEFAULTS.hubGap, true);
  const calloutWidth = posKnob(SHAPE_F, 'calloutWidth', spec.calloutWidth ?? FLYWHEEL_DEFAULTS.calloutWidth);
  const lineGap = posKnob(SHAPE_F, 'calloutLineGap', spec.calloutLineGap ?? FLYWHEEL_DEFAULTS.calloutLineGap);
  if (lineGap <= 1) throw new ShapeInputError(SHAPE_F, 'calloutLineGap', `过小(${lineGap})`, '逻辑块间距须 > 1px');
  const rowGap = posKnob(SHAPE_F, 'calloutRowGap', spec.calloutRowGap ?? FLYWHEEL_DEFAULTS.calloutRowGap);
  const labelLayout: FlywheelLabelLayout = spec.labelLayout ?? FLYWHEEL_DEFAULTS.labelLayout;
  assertOneOf(SHAPE_F, 'labelLayout', labelLayout, ['orbit', 'columns']);
  const hubTone = readTone(SHAPE_F, spec.hubTone, 'hubTone') ?? 'slate';
  const hubVariant = readVariant(SHAPE_F, spec.hubVariant, 'hubVariant') ?? 'solid';
  const hubSt = toneStyle(theme, hubTone, hubVariant);

  // ① hub 圆与文案(内切圆内安全)
  const rHub = round1(innerRadius - hubGap);
  let hubBlock: PreparedBlock | null = null;
  if (spec.center !== undefined) {
    if (typeof spec.center !== 'string' || spec.center.trim().length === 0) {
      throw new ShapeInputError(SHAPE_F, 'center', '不是非空字符串', 'center 是 hub 圆文案; 不要 hub 就删掉这一位');
    }
    if (rHub <= 20) throw new ShapeInputError(SHAPE_F, 'innerRadius', `内径 ${innerRadius} 减去 hubGap ${hubGap} 后放不下 hub`, '调大 innerRadius 或调小 hubGap');
    const safeW = (2 * rHub) / Math.SQRT2 - 8;
    const lines: CalloutLineSpec[] = [
      { content: wrapLines(spec.center, safeW, 14, 600), fontSize: 14, weight: 600, color: hubSt.text },
    ];
    const m = measureLines(lines, lineGap);
    if (Math.hypot(m.w / 2, m.h / 2) + 4 > rHub) {
      throw new ShapeInputError(
        SHAPE_F, 'center', `hub 文案块 ${round1(m.w)}×${round1(m.h)} 超出 hub 内切安全区(半径 ${rHub}px)`,
        '缩短 center 文案(或加 \\n 主动断行), 或调大 innerRadius',
      );
    }
    hubBlock = { lines, fits: m.fits, w: m.w, h: m.h, centerRel: 0 };
  }

  // ② 弧段几何、引线角与标注落位(orbit 周圈 / columns 左右栈)
  const stepAngle = 360 / steps.length;
  const rMid = (innerRadius + outerRadius) / 2;
  const Rh = outerRadius + FLYWHEEL_DEFAULTS.haloOutset;
  const { elbowGap, leaderGap, orbitAlignCos } = FLYWHEEL_DEFAULTS;
  const isOrbit = labelLayout === 'orbit';

  type PreparedSeg = OrbitLayoutSeg & {
    spec: FlywheelStepSpec; tone: Tone; variant: Variant;
    startA: number; endA: number; haloA: number; side: Side;
  };
  const segs: PreparedSeg[] = steps.map((s, i) => {
    const base = startAngleDeg + i * stepAngle;
    const startA = round1(base + gapAngleDeg / 2);
    const endA = round1(startA + spanDeg);
    const midA = round1((startA + endA) / 2);
    const bodyEndA = round1(endA - headAngleDeg);
    // 引线角收在本体弧角度区间内(默认即 midA; 箭头占比大时略退到箭头颈前, 保证 rMid 锚点稳落弧段本体)
    const leaderA = round1(Math.min(midA, bodyEndA - 0.6));
    const rad = (midA * Math.PI) / 180;
    const side: Side = Math.cos(rad) < 0 ? 'left' : 'right';
    const align: OrbitLabelAlign = Math.cos(rad) >= orbitAlignCos ? 'start' : Math.cos(rad) <= -orbitAlignCos ? 'end' : 'middle';
    const rawOffset = side === 'left'
      ? ((((midA - 180) % 360) + 540) % 360) - 180
      : ((((midA % 360) + 540) % 360) - 180);
    const haloA = round1(side === 'left'
      ? 180 + rawOffset * (FLYWHEEL_DEFAULTS.maxHaloOffsetDeg / 90)
      : rawOffset * (FLYWHEEL_DEFAULTS.maxHaloOffsetDeg / 90));
    const tone = readTone(SHAPE_F, s.tone, 'tone') ?? FW_TONE_SEQ[i % FW_TONE_SEQ.length];
    const variant = readVariant(SHAPE_F, s.variant, 'variant') ?? 'solid';
    const lines: CalloutLineSpec[] = [
      { content: wrapLines(s.label, calloutWidth, 13, 600), fontSize: 13, weight: 600, color: theme.tones[tone].text },
    ];
    if (s.sub !== undefined) lines.push({ content: wrapLines(s.sub, calloutWidth, 11, 400), fontSize: 11, weight: 400, color: theme.label });
    const m = measureLines(lines, lineGap);
    const block: PreparedBlock = { lines, ...m, centerRel: 0 };
    return { spec: s, index: i, tone, variant, startA, endA, midA, leaderA, align, block, haloA, side };
  });

  // columns: 各侧按 sin(midAngle) 升序 = 屏幕从上到下; orbit 不用侧栈但保留同形空数组走共享预算代码
  const leftSegs = isOrbit ? [] : segs.filter((s) => s.side === 'left').sort((a, b) => Math.sin(a.midA * Math.PI / 180) - Math.sin(b.midA * Math.PI / 180));
  const rightSegs = isOrbit ? [] : segs.filter((s) => s.side === 'right').sort((a, b) => Math.sin(a.midA * Math.PI / 180) - Math.sin(b.midA * Math.PI / 180));
  const leftStack = prepareSideStack(leftSegs.map((s) => s.block.lines), lineGap, rowGap);
  const rightStack = prepareSideStack(rightSegs.map((s) => s.block.lines), lineGap, rowGap);
  const leftW = leftStack.length ? Math.max(...leftStack.map((b) => b.w)) : 0;
  const rightW = rightStack.length ? Math.max(...rightStack.map((b) => b.w)) : 0;
  const orbitLocal = isOrbit
    ? layoutFlywheelOrbit(segs, outerRadius, headFlare, lineGap, leaderGap)
    : [];

  // orbit 画布半宽 / 上下跨度按实际局部盒与引线点取非对称包围, 加 8px 余量吸收 embed 描边出血
  const extPad = 8;
  const ringBound = outerRadius + headFlare;
  let diagramLeftW = leftStack.length ? Rh + elbowGap + leaderGap + leftW : outerRadius;
  let diagramRightW = rightStack.length ? Rh + elbowGap + leaderGap + rightW : outerRadius;
  let upSpan = outerRadius;
  let downSpan = outerRadius;
  if (isOrbit) {
    let minRX = -ringBound, maxRX = ringBound, minRY = -ringBound, maxRY = ringBound;
    for (const s of orbitLocal) {
      minRX = Math.min(minRX, s.rect.x, s.anchorLocal.x, s.endLocal.x);
      maxRX = Math.max(maxRX, s.rect.x + s.rect.w, s.anchorLocal.x, s.endLocal.x);
      minRY = Math.min(minRY, s.rect.y, s.anchorLocal.y, s.endLocal.y);
      maxRY = Math.max(maxRY, s.rect.y + s.rect.h, s.anchorLocal.y, s.endLocal.y);
    }
    diagramLeftW = round1(-minRX + extPad);
    diagramRightW = round1(maxRX + extPad);
    upSpan = round1(-minRY + extPad);
    downSpan = round1(maxRY + extPad);
  } else {
    const stackH = (stack: PreparedBlock[]): number => stack.length ? stack.reduce((a, b) => a + b.h, 0) + rowGap * (stack.length - 1) : 0;
    const halfSpan = Math.max(outerRadius, stackH(leftStack) / 2, stackH(rightStack) / 2);
    upSpan = halfSpan;
    downSpan = halfSpan;
  }

  // ③ chrome 与画布预算
  const entries = chromeEntriesOf(chrome);
  const measuredChrome = entries.map((entry) => ({
    entry,
    fit: textFit({ content: entry.content, ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}), ...(entry.weight !== undefined ? { weight: entry.weight } : {}), anchor: 'start' }),
  }));
  const maxChromeW = measuredChrome.length ? Math.max(...measuredChrome.map((m) => m.fit.w)) : 0;
  const diagramW = round1(diagramLeftW + diagramRightW);
  const spanW = Math.max(diagramW, maxChromeW);
  const canvasW = round1(spanW + 2 * margin);
  if (canvasW > maxWidth + 1e-9) {
    throw new ShapeInputError(
      SHAPE_F, 'maxWidth', `自然宽 ${canvasW}px 超出预算 ${maxWidth}px 共 ${round1(canvasW - maxWidth)}px`,
      `调小 outerRadius / calloutWidth 或缩短文案, 或把 maxWidth 提到至少 ${canvasW}px`,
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
      const note = chromeNote(entry, `fw-chrome-${entry.part}`, margin, y, fit.h);
      headerNotes.push(note);
      rects.push(note.rect);
      y += fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = bounds(rects)!;
    contentTop = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }
  const originX = round1(margin + (spanW - diagramW) / 2);
  const cx = round1(originX + diagramLeftW);
  const cy = round1(contentTop + upSpan);

  // ④ 标注文字与引线
  const texts: SceneText[] = [...headerNotes];
  const stepPlans = Array.from({ length: steps.length }) as FlywheelStepPlan[];
  const leaderInk: { points: Pt[]; stroke: string }[] = [];

  if (isOrbit) {
    segs.forEach((seg, i) => {
      const loc = orbitLocal[i];
      const notes = emitBlockTexts(
        `fw-step-${seg.spec.id}`, seg.block, lineGap, seg.align,
        round1(cx + loc.textX), round1(cy + loc.ty),
      );
      texts.push(...notes);
      const calloutRect = bounds(notes.map((n) => n.rect))!;
      const anchor = polarPoint(cx, cy, outerRadius, seg.leaderA);
      const entryT = rayRectT({ x: cx, y: cy }, seg.leaderA, calloutRect)!;
      const tEnd = entryT - leaderGap;
      const lrad = (seg.leaderA * Math.PI) / 180;
      const end: Pt = { x: round1(cx + tEnd * Math.cos(lrad)), y: round1(cy + tEnd * Math.sin(lrad)) };
      const points = [anchor, end];
      const stroke = theme.tones[seg.tone].edge ?? theme.tones[seg.tone].border;
      leaderInk.push({ points, stroke });
      stepPlans[seg.index] = {
        id: seg.spec.id, index: seg.index, startAngleDeg: seg.startA, endAngleDeg: seg.endA, midAngleDeg: seg.midA,
        tone: seg.tone, variant: seg.variant, anchor, side: seg.side, labelAlign: seg.align, calloutRect, points,
        textIds: notes.map((n) => n.id),
      };
    });
  } else {
    const emitSide = (list: PreparedSeg[], stack: PreparedBlock[], side: Side): void => {
      stack.forEach((block, j) => {
        const seg = list[j];
        const ty = round1(cy + block.centerRel);
        const p2x = round1(side === 'left' ? cx - (Rh + elbowGap) : cx + (Rh + elbowGap));
        const textX = round1(side === 'left' ? p2x - leaderGap : p2x + leaderGap);
        const notes = emitBlockTexts(`fw-step-${seg.spec.id}`, seg.block, lineGap, side === 'left' ? 'end' : 'start', textX, ty);
        texts.push(...notes);
        const calloutRect = bounds(notes.map((n) => n.rect))!;
        const anchor = polarPoint(cx, cy, rMid, seg.midA);
        const haloPoint = polarPoint(cx, cy, Rh, seg.haloA);
        const end: Pt = { x: p2x, y: ty };
        const points = [anchor, haloPoint, end];
        const stroke = theme.tones[seg.tone].edge ?? theme.tones[seg.tone].border;
        leaderInk.push({ points, stroke });
        stepPlans[seg.index] = {
          id: seg.spec.id, index: seg.index, startAngleDeg: seg.startA, endAngleDeg: seg.endA, midAngleDeg: seg.midA,
          tone: seg.tone, variant: seg.variant, anchor, side, labelAlign: side === 'left' ? 'end' : 'start',
          calloutRect, points, textIds: notes.map((n) => n.id),
        };
      });
    };
    emitSide(leftSegs, leftStack, 'left');
    emitSide(rightSegs, rightStack, 'right');
  }

  let hubNotes: SceneText[] = [];
  if (hubBlock) {
    hubNotes = emitBlockTexts('fw-hub', hubBlock, lineGap, 'middle', cx, cy);
    texts.push(...hubNotes);
  }

  // ⑤ 底板 embed: 顺时针弧段(末端一体箭头) + 可选 hub + 标注引线与锚点
  let minX = cx - ringBound;
  let maxX = cx + ringBound;
  let minY = cy - ringBound;
  let maxY = cy + ringBound;
  for (const l of leaderInk) {
    for (const p of l.points) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
  }
  const strokePad = 6;
  const ex = round1(minX - strokePad);
  const ey = round1(minY - strokePad);
  const ew = round1(maxX - minX + 2 * strokePad);
  const eh = round1(maxY - minY + 2 * strokePad);

  const parts: string[] = [];
  segs.forEach((seg) => {
    const st = toneStyle(theme, seg.tone, seg.variant);
    parts.push(`<path d="${arcSegmentPath(cx - ex, cy - ey, innerRadius, outerRadius, seg.startA, seg.endA, headAngleDeg, headFlare)}" fill="${st.fill}" stroke="${st.stroke}" stroke-width="${st.strokeWidth}" stroke-linejoin="round" data-step-index="${seg.index}"/>`);
  });
  if (hubBlock) {
    parts.push(`<circle cx="${fmt(round1(cx - ex))}" cy="${fmt(round1(cy - ey))}" r="${fmt(rHub)}" fill="${hubSt.fill}" stroke="${hubSt.stroke}" stroke-width="${hubSt.strokeWidth}" data-hub="1"/>`);
  }
  for (const l of leaderInk) {
    const d = `M ${l.points.map((p) => `${fmt(round1(p.x - ex))} ${fmt(round1(p.y - ey))}`).join(' L ')}`;
    parts.push(`<path d="${d}" fill="none" stroke="${theme.canvas}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`);
    parts.push(`<path d="${d}" fill="none" stroke="${l.stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`);
    parts.push(`<circle cx="${fmt(round1(l.points[0].x - ex))}" cy="${fmt(round1(l.points[0].y - ey))}" r="3.2" fill="${l.stroke}" stroke="${theme.canvas}" stroke-width="1.4"/>`);
  }
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ew} ${eh}" width="${ew}" height="${eh}">${parts.join('')}</svg>`;
  const embeds: SceneEmbed[] = [{ id: 'fw-geometry', rect: { x: ex, y: ey, w: ew, h: eh }, asset: embedAsset(markup, { name: 'fw-geometry' }) }];

  let contentBottom = round1(cy + downSpan);
  if (footers.length) {
    let y = round1(contentBottom + BORDER_CLEARANCE);
    const rects: Rect[] = [];
    for (const { entry, fit } of footers) {
      const note = chromeNote(entry, `fw-chrome-footer-${entry.index ?? 0}`, margin, y, fit.h);
      footerNotes.push(note);
      rects.push(note.rect);
      y += fit.h + HEADING_LAYOUT.rowGap;
    }
    texts.push(...footerNotes);
    footerRect = bounds(rects)!;
    contentBottom = Math.max(...rects.map((r) => r.y + r.h));
  }
  const canvasH = round1(contentBottom + margin);

  const scene: Scene = {
    width: canvasW, height: canvasH, nodes: [], edges: [], labels: [], texts, groups: [], embeds,
  };
  const plan: FlywheelPlan = {
    center: { x: cx, y: cy },
    innerRadius, outerRadius,
    hubRadius: hubBlock ? rHub : null,
    hubTextBox: hubNotes.length ? bounds(hubNotes.map((n) => n.rect))! : null,
    steps: stepPlans,
    width: canvasW, height: canvasH, maxWidth,
  };
  if (entries.length > 0) plan.chrome = { texts: [...headerNotes, ...footerNotes], headerRect, footerRect };

  const options: ExportOptions = {
    level, theme,
    fit: spec.fit === undefined ? { ...PATTERNS_DEFAULTS.fit } : spec.fit,
    ...(spec.title !== undefined ? { title: spec.title } : {}),
    ...(spec.nodeStyles !== undefined ? { nodeStyles: spec.nodeStyles } : {}),
    ...(spec.groupStyles !== undefined ? { groupStyles: spec.groupStyles } : {}),
    ...(spec.edgeStyles !== undefined ? { edgeStyles: spec.edgeStyles } : {}),
  };
  return { scene, options, plan };
}
