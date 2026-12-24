// =====================================================================
// embed/illustration · 插画资产包的薄协议层(issue 8 / illustration-kit)
//
// 由来: 冰山 / 天平 / 拼图这类具象隐喻不该塞进几何内核 —— 它们是"静态 SVG + meta.json
// + guide.md"三件套, 文字与引出标注由宿主管。本文件是那层**极薄胶水**(不进 barrel / exports, 0.4.0 再经 `./patterns` 暴露):
//   ① 复用 `embedAsset` 的全部 fail-closed 守卫(脚本 / 位图 / 外链 / 事件属性 …), 再硬禁
//      `<text>` / `<tspan>` / `<textPath>`(插画是纯净无字底图)与 CSS `var()` 上色;
//   ② 校验 `meta.viewBox` 与 SVG 根 `<svg viewBox>` 解析值一致(数值容差 1e-3, 按 x/y/w/h 顺序比);
//   ③ 可选 `paletteSlots`: 按调色板对**颜色属性值里的精确 hex** 做确定性字面替换
//      (不碰 `url(#…)` / id / href; `palette` 未给时字节一字不动);
//   ④ 按 `preserveAspectRatio="xMidYMid meet"`(等比 contain + 居中留白)把 `meta.anchors`
//      与 `meta.slots` 投影到宿主 `Scene` 坐标: 返回 `{ embed, anchor(name), slot(name), inkRect }`;
//   ⑤ `buildIllustrationScene` 薄 helper: 吐与 issue 7 `BuiltDiagram` 同形的
//      `{ scene, options, plan }`, 全部文字走 `textNote` / `textFit` 同源口径, 引出线是标准 `SceneEdge`。
//
// 定位: 与 `embed/svg-asset` 同层(纯字符串/纯数学, **零新依赖、不读盘**)。资产文件由调用方读进来。
// 边界: 插画**不进净空门禁**(素材是压在版式上的墨迹, 同 `Scene.embeds`), 但本模块产出的文字块与
// 引出线照常进 `audit` —— 也就是"插画本身不管, 挂在插画上的标注归门禁管"。
//
// 字节确定: 纯函数, 无时间 / 随机; 键遍历按 codepoint 序; 数值按仓内规矩 `round1`。
// =====================================================================

import { type EmbedAsset, embedAsset } from './svg-asset.js';
import { ShapeInputError, assertFiniteRect } from '../guard.js';
import { type Pt, type Rect, codepointSort, round1 } from '../geometry/vec.js';
import { type Scene, type SceneEdge, type SceneText } from '../knives/audit.js';
import { type AuditLevel } from '../knives/thresholds.js';
import { type ExportOptions, contentBounds, fitScene } from '../export.js';
import { textFit, textNote, wrapToWidth } from '../knives/fit.js';
import { type SceneEmbed } from '../shapes/embed.js';

// --- 契约类型 ----------------------------------------------------------

/** 锚点朝向: 决定 `buildIllustrationScene` 的 anchor 型 callout 把文字放哪一侧 */
export type IllustrationSide = 'left' | 'right' | 'top' | 'bottom';

/** 文字槽水平对齐(与 `textNote.anchor` 同一套词) */
export type IllustrationAlign = 'start' | 'middle' | 'end';

export type IllustrationAnchor = {
  /** 资产 viewBox 坐标系里的锚点 */
  x: number;
  y: number;
  /** 建议的文字朝向(缺省 `right`) */
  side?: IllustrationSide;
};

export type IllustrationSlot = {
  /** 资产 viewBox 坐标系里的文字槽矩形 `[x, y, w, h]` */
  rect: [number, number, number, number];
  /** 最多几行(给 `guide.md` 与 `buildIllustrationScene` 的行数守卫用) */
  maxLines?: number;
  /** 文字水平对齐(缺省 `start`) */
  align?: IllustrationAlign;
};

/** `<name>.meta.json` 的形状(机器可读坐标与槽位契约) */
export type IllustrationMeta = {
  name: string;
  /** 资产协议版本(从 1 起) */
  version: number;
  /** 必须与 SVG 根 `<svg viewBox>` 的四个数一致 */
  viewBox: [number, number, number, number];
  anchors: Record<string, IllustrationAnchor>;
  slots: Record<string, IllustrationSlot>;
  /** 占位色槽 → 资产 SVG 里的占位色(hex), 供 `palette` 确定性替换 */
  paletteSlots?: Record<string, string>;
};

export type EmbedIllustrationOptions = {
  /** 插画在宿主 Scene 里占的矩形 */
  rect: Rect;
  /** id 前缀(同时用于 `embedAsset` 命名空间化与 `SceneEmbed.id`) */
  idPrefix?: string;
  /** 调色板槽 → 替换色(hex); 未给则不做任何颜色替换(标记字节不变) */
  palette?: Record<string, string>;
};

export type ProjectedAnchor = { x: number; y: number; side?: IllustrationSide };

export type ProjectedSlot = {
  rect: Rect;
  maxLines?: number;
  align?: IllustrationAlign;
};

export type IllustrationResult = {
  /** 可直接进 `scene.embeds` 的素材声明(已过 embedAsset + 插画守卫 + 调色板替换) */
  embed: SceneEmbed;
  /** 资产锚点 → 宿主 Scene 坐标; 未知 name 抛 `ShapeInputError` */
  anchor: (name: string) => ProjectedAnchor;
  /** 资产文字槽 → 宿主 Scene 坐标; 未知 name 抛 `ShapeInputError` */
  slot: (name: string) => ProjectedSlot;
  /** 实际绘制内容在宿主坐标里的矩形(`xMidYMid meet` 的 contain 结果, 含居中留白偏移) */
  inkRect: Rect;
};

// --- 内部守卫 ----------------------------------------------------------

const SHAPE = 'embedIllustration';
const SIDES: readonly string[] = ['left', 'right', 'top', 'bottom'];
const ALIGNS: readonly string[] = ['start', 'middle', 'end'];
/** hex 颜色白名单: #rgb / #rgba / #rrggbb / #rrggbbaa */
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
/** 禁的内嵌文字标签: `<text>` / `<tspan>` / `<textPath>`, 大小写 / 属性 / 自闭合 / 闭合都认 */
const TEXT_TAG_RE = /<\s*\/?\s*(?:text|tspan|textpath)\b/i;
/** CSS 变量上色(rgba 渲染器会静默画成黑块) */
const CSS_VAR_RE = /\bvar\s*\(/i;
/** viewBox 数值容差(只容浮点写法差异, 不容真的不一致) */
const VIEWBOX_EPS = 1e-3;

function fail(field: string, reason: string, hint?: string, kind = '素材字段'): never {
  throw new ShapeInputError(SHAPE, field, reason, hint, kind);
}

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

function assertHexColor(field: string, v: unknown, kind: string): string {
  if (typeof v !== 'string' || !HEX_COLOR_RE.test(v)) {
    fail(field, `不是 hex 颜色(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`,
      '调色板只做确定性字面替换, 请用 #rgb / #rrggbb 这类固定 hex; CSS var() / 命名色不在协议里', kind);
  }
  return v;
}

/** 校验 meta(全部 fail-closed: 坏坐标 / 坏槽位不静默回落) */
function validateMeta(meta: IllustrationMeta): void {
  if (!meta || typeof meta !== 'object') fail('meta', '不是对象', 'meta 是 `<name>.meta.json` 解析后的对象', '元数据');
  if (typeof meta.name !== 'string' || meta.name.length === 0) {
    fail('meta.name', '必须是非空字符串', '资产名同时是缺省 id 前缀', '元数据');
  }
  if (typeof meta.version !== 'number' || !Number.isFinite(meta.version) || meta.version < 1) {
    fail('meta.version', `必须是不小于 1 的有限数(拿到 ${String(meta.version)})`, '协议版本从 1 起', '元数据');
  }
  if (!Array.isArray(meta.viewBox) || meta.viewBox.length !== 4 || meta.viewBox.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
    fail('meta.viewBox', '必须是四个有限数 [x, y, w, h]', 'viewBox 是资产自己的坐标系', '元数据');
  }
  if (!(meta.viewBox[2] > 0) || !(meta.viewBox[3] > 0)) {
    fail('meta.viewBox', `宽高必须为正(拿到 ${meta.viewBox[2]}×${meta.viewBox[3]})`, '坐标系没有面积就没法映射', '元数据');
  }
  if (!meta.anchors || typeof meta.anchors !== 'object' || Array.isArray(meta.anchors)) {
    fail('meta.anchors', '必须是 { name: { x, y, side? } } 对象', '锚点是导出坐标的公开面', '元数据');
  }
  for (const name of codepointSort(Object.keys(meta.anchors))) {
    const a = meta.anchors[name];
    if (!a || typeof a !== 'object') fail(`meta.anchors.${name}`, '不是对象', '写成 { x, y, side? }', '元数据');
    if (typeof a.x !== 'number' || !Number.isFinite(a.x) || typeof a.y !== 'number' || !Number.isFinite(a.y)) {
      fail(`meta.anchors.${name}`, 'x/y 必须是有限数', '锚点坐标是纯几何, 必须可复算', '元数据');
    }
    if (a.side !== undefined && (typeof a.side !== 'string' || !SIDES.includes(a.side))) {
      fail(`meta.anchors.${name}.side`, `不在词表里(拿到 "${String(a.side)}")`, `只认 ${SIDES.join(' / ')}`, '元数据');
    }
  }
  if (!meta.slots || typeof meta.slots !== 'object' || Array.isArray(meta.slots)) {
    fail('meta.slots', '必须是 { name: { rect, maxLines?, align? } } 对象', '文字槽是宿主落字的矩形', '元数据');
  }
  for (const name of codepointSort(Object.keys(meta.slots))) {
    const s = meta.slots[name];
    if (!s || typeof s !== 'object') fail(`meta.slots.${name}`, '不是对象', '写成 { rect: [x, y, w, h], maxLines?, align? }', '元数据');
    if (!Array.isArray(s.rect) || s.rect.length !== 4 || s.rect.some((n) => typeof n !== 'number' || !Number.isFinite(n))) {
      fail(`meta.slots.${name}.rect`, '必须是四个有限数 [x, y, w, h]', '文字槽是资产 viewBox 坐标系里的矩形', '元数据');
    }
    if (!(s.rect[2] > 0) || !(s.rect[3] > 0)) {
      fail(`meta.slots.${name}.rect`, `宽高必须为正(拿到 ${s.rect[2]}×${s.rect[3]})`, '槽位没有面积就放不下字', '元数据');
    }
    if (s.maxLines !== undefined && (!Number.isInteger(s.maxLines) || s.maxLines < 1)) {
      fail(`meta.slots.${name}.maxLines`, `必须是正整数(拿到 ${String(s.maxLines)})`, '行数上限是整数', '元数据');
    }
    if (s.align !== undefined && (typeof s.align !== 'string' || !ALIGNS.includes(s.align))) {
      fail(`meta.slots.${name}.align`, `不在词表里(拿到 "${String(s.align)}")`, `只认 ${ALIGNS.join(' / ')}`, '元数据');
    }
  }
  if (meta.paletteSlots !== undefined) {
    if (!meta.paletteSlots || typeof meta.paletteSlots !== 'object' || Array.isArray(meta.paletteSlots)) {
      fail('meta.paletteSlots', '必须是 { slot: "#rrggbb" } 对象', '占位色槽用于确定性换色', '元数据');
    }
    for (const k of codepointSort(Object.keys(meta.paletteSlots))) {
      assertHexColor(`meta.paletteSlots.${k}`, meta.paletteSlots[k], '元数据');
    }
  }
}

/** 根 `<svg>` 属性解析(与 embedAsset 同口径: 只认带引号的值) */
function parseAttrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) out[m[1]] = m[3] ?? m[4] ?? '';
  return out;
}

/** 取根 `<svg>` 的 viewBox 四个原始数值(不经过 embedAsset 的 round1) */
function rootViewBox(svgText: string): [number, number, number, number] {
  const root = /<\s*svg\b([^>]*)>/i.exec(svgText);
  if (!root) fail('svg', '找不到 <svg> 根元素', '先过 embedAsset, 这里不该缺根元素');
  const attrs = parseAttrs(root![1]);
  if (attrs.viewBox === undefined) {
    fail('svg.viewBox', '根 <svg> 上没有 viewBox', '插画协议要求显式 viewBox, 并与 meta.viewBox 一致(不接受 width/height 兜底)');
  }
  const parts = attrs.viewBox.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    fail('svg.viewBox', `不是四个数(拿到 "${attrs.viewBox}")`, 'viewBox 是资产坐标系, 四个数缺一不可');
  }
  return [parts[0], parts[1], parts[2], parts[3]];
}

function assertViewBoxMatches(svgText: string, meta: IllustrationMeta): void {
  const got = rootViewBox(svgText);
  const diff = got.map((v, i) => Math.abs(v - meta.viewBox[i]));
  if (diff.some((d) => d > VIEWBOX_EPS)) {
    fail('meta.viewBox',
      `与 SVG 根 viewBox 不一致(meta ${meta.viewBox.join(' ')} vs svg ${got.join(' ')})`,
      'meta.viewBox 就是投影坐标系; 改 SVG 的 viewBox 时同步改 meta.json');
  }
}

// --- 调色板确定性字面替换 ----------------------------------------------

/**
 * 在**颜色属性值**里做精确 hex 替换: 只认 `fill` / `stroke` / `stop-color` / `color` /
 * `flood-color` / `lighting-color` / `style`, 且跳过值里 `url(…)` 段 —— id / href 一个字节不动。
 */
const PAINT_ATTR_RE = /((?<![\w-])(?:fill|stroke|stop-color|color|flood-color|lighting-color|style)\s*=\s*)("([^"]*)"|'([^']*)')/g;

function replaceHexTokens(value: string, from: string, to: string): string {
  const hex = from.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 负向前/后看: 既别把 #fff 当 #ffffff 的前缀, 也别接在更长的 hex 后面
  const re = new RegExp(`(?<![0-9a-fA-F])#${hex}(?![0-9a-fA-F])`, 'gi');
  return value.replace(re, to);
}

function replaceHexInValue(value: string, from: string, to: string): string {
  let out = '';
  let i = 0;
  while (i < value.length) {
    const idx = value.toLowerCase().indexOf('url(', i);
    if (idx < 0) {
      out += replaceHexTokens(value.slice(i), from, to);
      break;
    }
    out += replaceHexTokens(value.slice(i, idx), from, to);
    const close = value.indexOf(')', idx + 4);
    if (close < 0) { out += value.slice(idx); break; }
    out += value.slice(idx, close + 1);
    i = close + 1;
  }
  return out;
}

function applyPalette(markup: string, meta: IllustrationMeta, palette: Record<string, string>): string {
  const slots = meta.paletteSlots ?? {};
  for (const k of codepointSort(Object.keys(palette))) {
    if (!hasOwn(slots, k)) {
      fail(`palette.${k}`, `meta.paletteSlots 里没有这个槽(声明了: ${codepointSort(Object.keys(slots)).join(' / ') || '(无)'})`,
        'palette 的键必须是 meta.paletteSlots 声明过的占位色槽', '调色板');
    }
    assertHexColor(`palette.${k}`, palette[k], '调色板');
  }
  const pairs = codepointSort(Object.keys(slots))
    .filter((k) => hasOwn(palette, k))
    .map((k) => [slots[k], palette[k]] as const);
  if (!pairs.length) return markup;
  return markup.replace(PAINT_ATTR_RE, (whole, head: string, quoteRaw: string, dq: string | undefined, sq: string | undefined) => {
    const quote = quoteRaw[0];
    const value = dq ?? sq ?? '';
    let next = value;
    for (const [from, to] of pairs) next = replaceHexInValue(next, from, to);
    return next === value ? whole : `${head}${quote}${next}${quote}`;
  });
}

// --- 主入口: embedIllustration -----------------------------------------

/**
 * 插画资产 → 可嵌进宿主的素材 + 坐标投影闭包。纯函数、不读盘、零新依赖。
 *
 * 校验顺序: meta 结构 → `embedAsset` 全部 fail-closed 守卫 → 禁 `<text>`/`<tspan>` →
 * 禁 CSS `var()` → `meta.viewBox` 与根 `viewBox` 对账。任何一条不过当场抛 `ShapeInputError`。
 */
export function embedIllustration(
  svgText: string,
  meta: IllustrationMeta,
  opts: EmbedIllustrationOptions,
): IllustrationResult {
  if (typeof svgText !== 'string' || svgText.length === 0) {
    fail('svgText', '不是非空字符串', '传入 `<name>.svg` 的文本内容', '素材字段');
  }
  validateMeta(meta);
  if (!opts || typeof opts !== 'object' || !opts.rect) {
    fail('rect', '缺少宿主矩形', '传 `{ rect: { x, y, w, h }, ... }`', '素材字段');
  }
  assertFiniteRect(SHAPE, opts.rect);
  if (!(opts.rect.w > 0) || !(opts.rect.h > 0)) {
    fail('rect', `宽高必须为正(拿到 ${opts.rect.w}×${opts.rect.h})`, '素材占的是一块有面积的地方', '素材字段');
  }

  // ① 先过 embedAsset 全部 fail-closed 守卫(脚本 / foreignObject / 位图 / 事件属性 / 外链 …)
  const baseAsset: EmbedAsset = embedAsset(svgText, {
    name: meta.name,
    ...(opts.idPrefix === undefined ? {} : { idPrefix: opts.idPrefix }),
  });

  // ② 插画专属硬禁: 无字底图 + 不用 CSS 变量
  if (TEXT_TAG_RE.test(svgText)) {
    fail('svg.text', '插画 SVG 里出现了 <text> / <tspan> / <textPath>',
      '文案由宿主的 `texts` / `nodes` 托管; 把文字从底图里删掉, 改用 meta.json 的 anchors / slots 定位');
  }
  if (CSS_VAR_RE.test(svgText)) {
    fail('svg.css-var', '插画 SVG 里出现了 CSS var()',
      'rsvg 会静默把 var() 画成黑块; 用固定占位色 + meta.paletteSlots 在构建期确定性替换');
  }
  assertViewBoxMatches(svgText, meta);

  // ③ 可选调色板替换(只改颜色属性值里的精确 hex; palette 未给时 markup 逐字节不变)
  const markup = opts.palette === undefined ? baseAsset.markup : applyPalette(baseAsset.markup, meta, opts.palette);
  const asset: EmbedAsset = markup === baseAsset.markup ? baseAsset : { ...baseAsset, markup };

  // ④ xMidYMid meet 投影: scale 取两轴较小值, 居中留白
  const [vx, vy, vw, vh] = meta.viewBox;
  const scale = Math.min(opts.rect.w / vw, opts.rect.h / vh);
  const drawnW = vw * scale;
  const drawnH = vh * scale;
  const offsetX = opts.rect.x + (opts.rect.w - drawnW) / 2;
  const offsetY = opts.rect.y + (opts.rect.h - drawnH) / 2;
  const project = (x: number, y: number): Pt => ({
    x: round1(offsetX + (x - vx) * scale),
    y: round1(offsetY + (y - vy) * scale),
  });

  const embed: SceneEmbed = {
    id: opts.idPrefix ?? meta.name,
    rect: { ...opts.rect },
    asset,
  };
  const inkRect: Rect = { x: round1(offsetX), y: round1(offsetY), w: round1(drawnW), h: round1(drawnH) };

  return {
    embed,
    anchor(name: string): ProjectedAnchor {
      if (!hasOwn(meta.anchors, name)) {
        fail(`anchor.${name}`, 'meta.anchors 里没有这个锚点',
          `可用锚点: ${codepointSort(Object.keys(meta.anchors)).join(' / ') || '(无)'}`, '锚点名');
      }
      const a = meta.anchors[name];
      const p = project(a.x, a.y);
      return a.side === undefined ? p : { ...p, side: a.side };
    },
    slot(name: string): ProjectedSlot {
      if (!hasOwn(meta.slots, name)) {
        fail(`slot.${name}`, 'meta.slots 里没有这个文字槽',
          `可用槽位: ${codepointSort(Object.keys(meta.slots)).join(' / ') || '(无)'}`, '槽位名');
      }
      const s = meta.slots[name];
      const [sx, sy, sw, sh] = s.rect;
      const p = project(sx, sy);
      const rect: Rect = { x: p.x, y: p.y, w: round1(sw * scale), h: round1(sh * scale) };
      return {
        rect,
        ...(s.maxLines === undefined ? {} : { maxLines: s.maxLines }),
        ...(s.align === undefined ? {} : { align: s.align }),
      };
    },
    inkRect,
  };
}

// --- 薄 helper: buildIllustrationScene ---------------------------------

export type IllustrationCallout = {
  /** 标注文案(可含 `\n`; 槽位型会按槽宽折行并受 `maxLines` 约束) */
  text: string;
  /** 落到 meta.slots 的某个文字槽(与 anchor 二选一) */
  slot?: string;
  /** 挂在 meta.anchors 的某个锚点旁(与 slot 二选一) */
  anchor?: string;
  /** 字号(缺省 12) */
  fontSize?: number;
  /** 字重(缺省 400) */
  weight?: number;
  /** 文字色(缺省 theme.label) */
  color?: string;
  /** anchor 型是否画引出线(缺省 true) */
  leader?: boolean;
};

export type IllustrationSceneSpec = {
  title?: string;
  callouts?: readonly IllustrationCallout[];
  footer?: string;
  /** 调色板覆盖(透传 `embedIllustration`) */
  palette?: Record<string, string>;
  idPrefix?: string;
  /** 审计档位(缺省 `showcase`, 让 helper 产出直接按最严档验收) */
  level?: AuditLevel;
};

export type IllustrationPlan = {
  name: string;
  viewBox: Rect;
  embedId: string;
  embedRect: Rect;
  inkRect: Rect;
  anchors: Record<string, ProjectedAnchor>;
  slots: Record<string, ProjectedSlot>;
  textIds: string[];
  edgeIds: string[];
};

/** 与 issue 7 `BuiltDiagram` 同形(局部声明等价结构, 避免跨分支 import 未合并文件) */
export type BuiltIllustrationScene = {
  scene: Scene;
  options: ExportOptions;
  plan: IllustrationPlan;
};

const CALLOUT_FONT_SIZE = 12;
const TITLE_FONT_SIZE = 18;
const TITLE_WEIGHT = 600;
const FOOTER_FONT_SIZE = 11;
const SECTION_GAP = 24;
const ANCHOR_GAP = 16;
const LEADER_LEN = 12;
/** 插画在 helper 里的基准宽度(高度按 meta.viewBox 比例推) */
const ILLUSTRATION_WIDTH = 480;

/** 槽位型标注: 按槽宽折行 + 行数/高度守卫, 左上对齐落在槽里 */
function placeSlotCallout(
  baseId: string, c: IllustrationCallout, slot: ProjectedSlot, index: number,
): SceneText {
  const fontSize = c.fontSize ?? CALLOUT_FONT_SIZE;
  const weight = c.weight ?? 400;
  const align = slot.align ?? 'start';
  const wrap = wrapToWidth({ text: c.text, maxWidth: slot.rect.w, fontSize, weight });
  if (wrap.overflow) {
    fail(`callout[${index}].text`, `在槽宽 ${slot.rect.w}px 下溢出 ${wrap.overflowBy}px(第 ${wrap.overflowLines.join(', ')} 行)`,
      '缩短文案或减小字号; 槽位宽度是资产契约, helper 不缩字号自救', '标注');
  }
  if (slot.maxLines !== undefined && wrap.lines.length > slot.maxLines) {
    fail(`callout[${index}].text`, `折成 ${wrap.lines.length} 行, 超过槽位 maxLines=${slot.maxLines}`,
      '精简文案; 文案是人的决定, helper 不偷偷丢行', '标注');
  }
  const content = wrap.lines.join('\n');
  const fit = textFit({ content, fontSize, weight, anchor: align });
  if (fit.h > slot.rect.h + 0.5) {
    fail(`callout[${index}].text`, `高度 ${fit.h}px 超过槽高 ${slot.rect.h}px`,
      '缩短文案或换一个更高的槽位', '标注');
  }
  const atX = align === 'start' ? slot.rect.x : align === 'end' ? slot.rect.x + slot.rect.w : slot.rect.x + slot.rect.w / 2;
  // 顶部对齐落在槽里(vertical 居中由 textNote 自己算, 这里把盒顶对到槽顶)
  const at: Pt = { x: round1(atX), y: round1(slot.rect.y + fit.h / 2) };
  return textNote({
    id: `${baseId}:callout-${index}`,
    content,
    at,
    anchor: align,
    ...(c.fontSize === undefined ? {} : { fontSize: c.fontSize }),
    ...(c.weight === undefined ? {} : { weight: c.weight }),
    ...(c.color === undefined ? {} : { color: c.color }),
  });
}

/** 锚点型标注: 按 side 放字, 可选一条 2 点正交引出线(`free: 'both'`, 文本 owner 指回它) */
function placeAnchorCallout(
  baseId: string, c: IllustrationCallout, a: ProjectedAnchor, index: number,
  edges: SceneEdge[],
): SceneText {
  const fontSize = c.fontSize ?? CALLOUT_FONT_SIZE;
  const weight = c.weight ?? 400;
  const side: IllustrationSide = a.side ?? 'right';
  const fit = textFit({ content: c.text, fontSize, weight });
  let at: Pt;
  let anchor: IllustrationAlign;
  if (side === 'right') {
    at = { x: round1(a.x + ANCHOR_GAP), y: round1(a.y) };
    anchor = 'start';
  } else if (side === 'left') {
    at = { x: round1(a.x - ANCHOR_GAP), y: round1(a.y) };
    anchor = 'end';
  } else if (side === 'top') {
    at = { x: round1(a.x), y: round1(a.y - ANCHOR_GAP - fit.h / 2) };
    anchor = 'middle';
  } else {
    at = { x: round1(a.x), y: round1(a.y + ANCHOR_GAP + fit.h / 2) };
    anchor = 'middle';
  }
  const textId = `${baseId}:callout-${index}`;
  const leader = c.leader !== false;
  let owner: SceneText['owner'];
  if (leader) {
    const edgeId = `${baseId}:leader-${index}`;
    const dx = side === 'right' ? LEADER_LEN : side === 'left' ? -LEADER_LEN : 0;
    const dy = side === 'top' ? -LEADER_LEN : side === 'bottom' ? LEADER_LEN : 0;
    const end: Pt = { x: round1(a.x + dx), y: round1(a.y + dy) };
    edges.push({ id: edgeId, points: [{ x: a.x, y: a.y }, end], free: 'both' });
    owner = { kind: 'edge', id: edgeId };
  }
  return textNote({
    id: textId,
    content: c.text,
    at,
    anchor,
    ...(c.fontSize === undefined ? {} : { fontSize: c.fontSize }),
    ...(c.weight === undefined ? {} : { weight: c.weight }),
    ...(c.color === undefined ? {} : { color: c.color }),
    ...(owner === undefined ? {} : { owner }),
  });
}

/**
 * 一步直出插画成图: 吐 `{ scene, options, plan }`(与 issue 7 `BuiltDiagram` 同形)。
 *
 * - 底图走 `embedIllustration`, `callouts` 里的 slot/anchor 逐条落到投影坐标;
 * - 文字块一律 `textNote` / `textFit` / `wrapToWidth` 同源口径; anchor 型可带 2 点引出线
 *   (`free: 'both'`, 端点豁免只跳 `loose_end`, 正交 / 重叠照常审);
 * - 标题在内容包围盒上方、页脚在下方, 最后由 `fitScene` 统一平移 + 定画布;
 * - `options.level` 缺省 `showcase`, 产出直接按最严档验收。
 */
export function buildIllustrationScene(
  svgText: string,
  meta: IllustrationMeta,
  spec: IllustrationSceneSpec,
): BuiltIllustrationScene {
  validateMeta(meta);
  const baseId = spec.idPrefix ?? meta.name;
  const width = ILLUSTRATION_WIDTH;
  const height = round1(width * (meta.viewBox[3] / meta.viewBox[2]));
  const ill = embedIllustration(svgText, meta, {
    rect: { x: 0, y: 0, w: width, h: height },
    idPrefix: spec.idPrefix,
    ...(spec.palette === undefined ? {} : { palette: spec.palette }),
  });

  const texts: SceneText[] = [];
  const edges: SceneEdge[] = [];
  for (let i = 0; i < (spec.callouts ?? []).length; i++) {
    const c = spec.callouts![i];
    const hasSlot = c.slot !== undefined;
    const hasAnchor = c.anchor !== undefined;
    if (hasSlot === hasAnchor) {
      fail(`callout[${i}]`, '必须且只能给 slot / anchor 之一', '槽位型写 slot, 锚点型写 anchor', '标注');
    }
    if (typeof c.text !== 'string' || c.text.length === 0) {
      fail(`callout[${i}].text`, '必须是非空字符串', '标注要有一段文案', '标注');
    }
    if (hasSlot) {
      texts.push(placeSlotCallout(baseId, c, ill.slot(c.slot!), i));
    } else {
      texts.push(placeAnchorCallout(baseId, c, ill.anchor(c.anchor!), i, edges));
    }
  }

  const draft: Scene = {
    width: 0,
    height: 0,
    nodes: [],
    edges,
    texts,
    embeds: [ill.embed],
  };

  // 标题在内容上方, 页脚在最新内容包围盒下方 —— 位置都从 contentBounds 推, 不手拍
  if (spec.title !== undefined) {
    if (typeof spec.title !== 'string' || spec.title.length === 0) {
      fail('title', '给了就必须是非空字符串', '不要标题就别传这一位', '文本');
    }
    const b = contentBounds(draft);
    const fit = textFit({ content: spec.title, fontSize: TITLE_FONT_SIZE, weight: TITLE_WEIGHT });
    const at: Pt = {
      x: round1(b?.x ?? 0),
      y: round1((b?.y ?? 0) - SECTION_GAP - fit.h / 2),
    };
    texts.push(textNote({
      id: `${baseId}:title`, content: spec.title, at, anchor: 'start',
      fontSize: TITLE_FONT_SIZE, weight: TITLE_WEIGHT,
    }));
  }
  if (spec.footer !== undefined) {
    if (typeof spec.footer !== 'string' || spec.footer.length === 0) {
      fail('footer', '给了就必须是非空字符串', '不要页脚就别传这一位', '文本');
    }
    const b = contentBounds(draft);
    const bottom = b ? b.y + b.h : 0;
    const fit = textFit({ content: spec.footer, fontSize: FOOTER_FONT_SIZE });
    const at: Pt = {
      x: round1(b?.x ?? 0),
      y: round1(bottom + SECTION_GAP + fit.h / 2),
    };
    texts.push(textNote({
      id: `${baseId}:footer`, content: spec.footer, at, anchor: 'start',
      fontSize: FOOTER_FONT_SIZE,
    }));
  }

  // 统一平移 + 定画布(与 exportScene 的 fit 同源: 先 fit, 审计吃 fit 后的 scene)
  const scene = fitScene(draft, { padding: SECTION_GAP });

  // plan 坐标按 fit 后的 embedRect 重投影一次, 保证与 scene 同坐标系
  const finalRect = scene.embeds![0].rect;
  const projected = embedIllustration(svgText, meta, {
    rect: finalRect,
    idPrefix: spec.idPrefix,
    ...(spec.palette === undefined ? {} : { palette: spec.palette }),
  });
  const anchors: Record<string, ProjectedAnchor> = {};
  for (const k of codepointSort(Object.keys(meta.anchors))) anchors[k] = projected.anchor(k);
  const slots: Record<string, ProjectedSlot> = {};
  for (const k of codepointSort(Object.keys(meta.slots))) slots[k] = projected.slot(k);

  const plan: IllustrationPlan = {
    name: meta.name,
    viewBox: { x: meta.viewBox[0], y: meta.viewBox[1], w: meta.viewBox[2], h: meta.viewBox[3] },
    embedId: projected.embed.id,
    embedRect: { ...finalRect },
    inkRect: projected.inkRect,
    anchors,
    slots,
    textIds: scene.texts!.map((t) => t.id),
    edgeIds: scene.edges.map((e) => e.id),
  };

  return {
    scene,
    options: { level: spec.level ?? 'showcase' },
    plan,
  };
}
