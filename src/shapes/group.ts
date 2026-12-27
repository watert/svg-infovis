// =====================================================================
// shapes/group · 分组虚线框
// 框体本身是圆角矩形(复用 node 的几何解算), 标签默认贴框内左上 —— 与 Archify 一致的观感。
// 注意: group 只画框, 不含任何"框住谁"的判断 —— 归属是决策, 活在 HTML 里(设计稿 §4.1)。
//
// 取色口径(issue 4 P0-1): **未显式给 `tone`** 读 `theme.groupStroke` / `theme.groupText`
// (主题中性组框槽, 容器退到 kicker 层); **显式给了 `tone`** 仍走 `groupToneStyle(theme, tone)`
// = `tones[tone].border` / `.text`(保住语义色)。默认样式的缺省集中在本文件 `GROUP_DEFAULTS`
// (dash '2 4' / 线宽 1 / 字号 11 / 字重 600): `labelAnchor`、`groupLabelRect`、`groupShape`
// 与 `layoutPanels` 的顶距推导同读这一份, 不许留第二个字面量。
// =====================================================================

import { type Descriptor, baselineY, group, path, text } from '../descriptor.js';
import { DEFAULT_THEME, type Theme, type Tone, groupToneStyle } from '../theme.js';
import { assertFiniteNumber, assertFiniteRect } from '../guard.js';
import { radiusPolygonPath } from '../geometry/rounded-path.js';
import { type Pt, type Rect, round1 } from '../geometry/vec.js';
import { measureText } from '../knives/measure.js';
import { type GroupIcon, iconShape, resolveGroupIcon } from './icon.js';

export type GroupProps = {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  radius?: number;
  /** 色调(语义槽)。未给时读主题中性组框槽 `theme.groupStroke` / `theme.groupText`; 给了走 `tones[tone]` */
  tone?: Tone;
  theme?: Theme;
  stroke?: string;
  fill?: string;
  dash?: string;
  strokeWidth?: number;
  fontSize?: number;
  /** 标签字重(缺省 600 粗体)。调它会同步影响 `groupLabelRect` 的宽度估算 */
  labelWeight?: number;
  /** 标签色(缺省: 有 tone 走 `tones[tone].text`, 无 tone 走 `theme.groupText`) */
  labelFill?: string;
  /** 组标题左端图标(缺省 14px, 间距 6px, 颜色继承组标题色; 与 `label` 同在时渲染并计入 `groupLabelRect`) */
  icon?: GroupIcon;
  /**
   * 标签位置:
   *  - `inner`(缺省): 框内左上 —— Archify 的观感
   *  - `outer`: 框**上方外侧** —— 组内已经被折线占满时用它, 标题不再与线抢空间
   *    (260917 实测: 架构图的 core 组框标题被折线穿字, 根因就是 inner 标题与组内主杆抢道)
   */
  labelPlacement?: GroupLabelPlacement;
  /**
   * 标签位移(相对**框左上角**), 两种 placement 共用同一语义, 只是缺省不同(inner [14,18] / outer [0,-12])。
   * 传了就整体覆盖缺省 —— 别在调用方各写一份默认值。
   */
  labelInset?: [number, number];
};

/** 标签位置: 框内左上 / 框上方外侧 */
export type GroupLabelPlacement = 'inner' | 'outer';

/**
 * 组框缺省(issue 4 P0-1 —— **一处事实**): 框体圆角 14 / 标题 11 号 600 / 细虚线 `2 4` / 线宽 1。
 * `labelAnchor`(字号) / `groupLabelRect`(字号 + 字重) / `groupShape`(全部) 与 `layoutPanels`
 * (经 `groupLabelRect` 的顶距) 都从这里读; 想改默认只动这一张表。
 */
export const GROUP_DEFAULTS = {
  radius: 14,
  fontSize: 11,
  labelWeight: 600,
  strokeWidth: 1,
  dash: '2 4',
} as const;

/** 两种 placement 的缺省位移(相对框左上角)。outer 取 -12: 字底距框顶 ~2.4px, 不压框线 */
const DEFAULT_LABEL_INSET: Record<GroupLabelPlacement, [number, number]> = {
  inner: [14, 18],
  outer: [0, -12],
};

/**
 * 标签锚点(文本基线左端)。`groupShape` 与 `groupLabelRect` **共用**这一个函数 ——
 * 摆放与审计必须同一套坐标, 各写一份默认值迟早会静静漂开。
 */
function labelAnchor(p: GroupProps): { x: number; cy: number; baseline: number } | null {
  if (!p.label) return null;
  const fs = p.fontSize ?? GROUP_DEFAULTS.fontSize;
  const place = p.labelPlacement ?? 'inner';
  const [ix, iy] = p.labelInset ?? DEFAULT_LABEL_INSET[place];
  assertFiniteNumber('labelAnchor', 'labelInset[0]', ix);
  assertFiniteNumber('labelAnchor', 'labelInset[1]', iy);
  const cy = p.y + iy;
  return { x: p.x + ix, cy, baseline: baselineY(cy, fs, 'central') };
}

/**
 * 分组框标签的包围盒 —— 与 `groupShape` 同源(同一个 labelAnchor)。
 * 存在的理由: 组框标题在 scene 里原本只是个字符串(null 位置), 于是 audit 看不见它 ——
 * 260917 实测: 折线从组框标题身上穿过去, 全部门禁照样 pass。
 * 存在 `icon`（且有 `label`）时, 宽度纳入 `size + gap`, 高度取 `max(fs * 1.25, size)`。
 */
export function groupLabelRect(p: GroupProps): Rect | null {
  assertFiniteRect('groupLabelRect', p);
  if (p.fontSize !== undefined) assertFiniteNumber('groupLabelRect', 'fontSize', p.fontSize);
  const gi = resolveGroupIcon(p.icon, 'groupLabelRect');
  const a = labelAnchor(p);
  if (!a || !p.label) return null;
  const fs = p.fontSize ?? GROUP_DEFAULTS.fontSize;
  // label 缺省 600 粗体 —— weight 不同宽度不同, 所以 measure 必须跟渲染用同一个值
  const m = measureText(p.label, { fontSize: fs, weight: p.labelWeight ?? GROUP_DEFAULTS.labelWeight });
  const textH = fs * 1.25;
  const textTop = a.baseline - fs * 0.8;
  if (!gi) return { x: a.x, y: textTop, w: m.width, h: textH };
  const h = Math.max(textH, gi.size);
  const y = textTop - Math.max(0, (gi.size - textH) / 2);
  return { x: a.x, y, w: round1(gi.size + gi.gap + m.width), h };
}

export function groupShape(p: GroupProps): Descriptor {
  assertFiniteRect('groupShape', p);
  if (p.fontSize !== undefined) assertFiniteNumber('groupShape', 'fontSize', p.fontSize);
  const gi = resolveGroupIcon(p.icon, 'groupShape');
  const theme = p.theme ?? DEFAULT_THEME;
  // 无 tone = 主题中性组框槽(不再是 slate 族); 显式 tone = 语义色族(原 `groupToneStyle` 口径)
  const st = p.tone === undefined
    ? { stroke: theme.groupStroke, text: theme.groupText }
    : groupToneStyle(theme, p.tone);
  const r = p.radius ?? GROUP_DEFAULTS.radius;
  const pts: Pt[] = [
    { x: p.x, y: p.y }, { x: p.x + p.w, y: p.y },
    { x: p.x + p.w, y: p.y + p.h }, { x: p.x, y: p.y + p.h },
  ];
  const { d } = radiusPolygonPath(pts, r);
  const children: Descriptor[] = [
    path(d, {
      fill: p.fill ?? 'none',
      stroke: p.stroke ?? st.stroke,
      'stroke-width': p.strokeWidth ?? GROUP_DEFAULTS.strokeWidth,
      'stroke-dasharray': p.dash ?? GROUP_DEFAULTS.dash,
    }),
  ];
  const a = labelAnchor(p);
  if (a && p.label) {
    const fs = p.fontSize ?? GROUP_DEFAULTS.fontSize;
    const labelColor = p.labelFill ?? st.text;
    if (gi && p.icon) {
      children.push(iconShape({
        x: round1(a.x),
        y: round1(a.cy - gi.size / 2),
        w: gi.size,
        h: gi.size,
        asset: p.icon.asset,
        color: p.icon.color ?? labelColor,
        strokeWidth: p.icon.strokeWidth,
        theme,
      }));
    }
    children.push(text(gi ? round1(a.x + gi.size + gi.gap) : a.x, a.baseline, p.label, {
      'font-size': fs,
      'font-weight': p.labelWeight ?? GROUP_DEFAULTS.labelWeight,
      fill: labelColor,
      'font-family': 'inherit',
    }));
  }
  return group(children, { 'data-shape': 'group' });
}
