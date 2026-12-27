// =====================================================================
// knives/panels · 多栏卡片墙的确定性布局器(声明式栏 / 面板 / 行卡片 → 盒与框几何 + 读数)
//
// 由来(issue 2 · P1-4): 双栏 / 多栏架构总览图实测里 51%–59% 的推理行在手算像素坐标
// (列宽 / 同行统一高 / 面板标题顶距 / 底对齐 / 走廊位) —— 这些本该是确定性推导, 不是人肉求解。
//
// 边界(与 core「不猜意图」同一条, 见 docs/internals/policies.md 纪律 13):
//   · **只排盒与框**, 不猜拓扑 / 不排边 / 不选端口 / 不换行 —— 面板序 = `panels` 数组序,
//     栏序 = `columns` 数组序, 行序 = `rows` 数组序; 卡落在哪一栏哪一行由 `card.col` 与所在行声明
//   · **边路由仍归作者**: 布局器只吐 `corridors` 坐标读数, 折点由作者显式喂 `routeOrthogonal`
//   · **盒尺寸 = max(下限, nodeFit)** —— 走门禁 ⑦ `label_fit` 的同一把 `nodeFit`, 绝不另写估宽
//   · **列宽 / 行高取 max**: 列宽 = 该栏所有卡 max(声明宽, 盒宽); 行高 = 该行所有卡 max(盒高)
//     —— 同行统一高、同栏同宽, 右缘与列缝才齐(逐格各算会参差, 实测一排差 20px 顶穿面板内距)
//   · **面板 `frame: 'declared'`** 自动预留标题带: `groupLabelRect` 的底边 + `BORDER_CLEARANCE`
//     (常量从 `cluster.ts` 读, 不抄字面量 24); 侧 / 底内距同样不低于 `BORDER_CLEARANCE`
//   · **宽度超预算 → 结构化诊断**(`ok:false`, 点名哪张卡 / 面板 / 栏 + 超出多少 px),
//     不静默截断、不出半成品 —— 诊断时还没写一处 scene
//   · **多面板底对齐**: 同面板 top y、frame 高统一取 max —— 并排两栏的底边是齐的
//   · **声明式页眉 / 页脚注记(`spec.chrome`)**: `{ title, sub?, footer? }` → 定案 `SceneText[]`
//     (`plan.chrome.texts`, 尺寸走 `textFit` / 组装走 `textNote` 同源口径, 字号取 `HEADING_LAYOUT`),
//     落在面板框上方 / 下方并与框缘保持 ≥ `BORDER_CLEARANCE` 净空; 宽超面板总占宽 → 结构化诊断
//     `panel_chrome_over_budget`(不折行猜、不截断)。缺省不声明 → 坐标 / 输出 / 字节一字不变
//
// 用法(构建期一次算完, 再把 rect 写死进 scene):
//   const r = layoutPanels({ maxWidth: 900, chrome: { title: '总览', sub: '说明', footer: ['图例一', '图例二'] }, panels: [{
//     id: 'left', label: '一、内容资产', frame: 'declared',
//     columns: [{ id: 'a' }, { id: 'b', width: 120 }],      // 声明宽是版式下限, 不够会被内容顶开
//     rows: [{ cards: [{ id: 'n1', col: 'a', label: '录音母带', sub: '按集归档' }, ...] }],
//   }] });
//   if (!r.ok) throw new Error(r.diagnostics[0].message);
//   const rect = r.plan.cards.n1;                             // 每张卡的矩形
//   const frame = r.plan.frames.left;                         // 面板 frame 矩形(可直接进 SceneGroup)
//   const corridor = r.plan.corridors.find((c) => c.scope === 'panel');  // 跨栏边的通道位
//   const texts = r.plan.chrome?.texts ?? [];                 // 页眉/页脚定案 SceneText(直接进 scene.texts)
// =====================================================================

import { ShapeInputError, assertFiniteNumber, assertOneOf, resolveKnobs } from '../guard.js';
import { bounds } from '../geometry/box.js';
import { type Rect, round1 } from '../geometry/vec.js';
import { groupLabelRect } from '../shapes/group.js';
import { type GroupIcon, type NodeIcon, resolveGroupIcon } from '../shapes/icon.js';
import { HEADING_LAYOUT } from '../shapes/heading.js';
import type { SceneText } from './audit.js';
import { BORDER_CLEARANCE } from './cluster.js';
import { nodeFit, textFit, textNote } from './fit.js';
import type { AuditLevel } from './thresholds.js';

// --- 契约(类型进 barrel 与子路径, 见 public-api.md) ----------------------

/** 一张卡片(行内的一个格): 几何由 `nodeFit({ label, sub, level })` 反算, `minW/minH` 是版式下限 */
export type PanelCardSpec = {
  id: string;
  /** 卡片落在哪一栏: 栏 id **或** 栏下标(0 起) —— 决策, 布局器不猜 */
  col: string | number;
  /** 主标签(可含 `\n`: 宽取最宽行、高按行数算 —— 与 `nodeFit` 同口径; 换行仍归作者) */
  label: string;
  /** 次标签(同 `nodeFit`) */
  sub?: string;
  /** 卡片版式下限宽(px): 实际盒宽 = max(minCardW, minW, nodeFit.w) */
  minW?: number;
  /** 卡片版式下限高(px): 实际盒高 = max(minCardH, minH, nodeFit.h) */
  minH?: number;
  /** 卡片图标(纯数据 `ParsedIcon`; 喂入 `nodeFit` 参与列宽 / 行高反算) */
  icon?: NodeIcon;
};

/** 一栏(列): 宽度可声明为下限, 缺省 = 自适应到该栏最宽那张卡 */
export type PanelColumnSpec = {
  /** 栏 id(缺省 `col${index}`); 同行卡的 `col` 用它引用 */
  id?: string;
  /** 声明栏宽(px, **版式下限**): 实际 = max(声明宽, minCardW, 该栏所有卡 max(卡下限, nodeFit.w)) */
  width?: number;
};

/** 一行: 只写这一行有卡的栏(稀疏栅格); 行高 = 该行所有卡的 max(盒高) */
export type PanelRowSpec = {
  /** 行 id(缺省 `row${index}`); 走廊读数里点名用 */
  id?: string;
  cards: readonly PanelCardSpec[];
};

/** 一个面板: 可声明 `frame: 'declared'`(自动预留标题顶距 + BORDER_CLEARANCE 内距) */
export type PanelSpec = {
  id: string;
  /** 面板标题(进 `SceneGroup.label`; `frame: 'declared'` 时才预留标题带) */
  label?: string;
  /** 面板标题左端图标(喂入 `groupLabelRect` 参与声明式面板顶距计算) */
  icon?: GroupIcon;
  /**
   * 面板框形态。`'declared'` = 生成可直接塞进 `SceneGroup({ frame: 'declared' })` 的声明框:
   * 顶距 = `groupLabelRect` 底边 + `BORDER_CLEARANCE`(无 label 时取内距), 侧 / 底内距 ≥ `BORDER_CLEARANCE`。
   * 缺省 = 只排内容区(外包盒仍作读数返回, 内距取 `panelPad`; 此时不给 label)。
   */
  frame?: 'declared';
  columns: readonly PanelColumnSpec[];
  rows: readonly PanelRowSpec[];
};

/**
 * 声明式页眉 / 页脚注记(`spec.chrome`)。
 * 文案由作者给全, 尺寸(`textFit`)与落位(画布顶留白 / 面板框净空)全由 `plan` 推导 —— 不写负坐标。
 */
export type PanelChromeSpec = {
  /** 页眉主标题(必填非空; 可含 `\n`, 宽取最宽行) —— 字号 / 字重取 `HEADING_LAYOUT.title` */
  title: string;
  /** 页眉副标题(可选非空; 可含 `\n`) —— 字号 / 字重取 `HEADING_LAYOUT.sub` */
  sub?: string;
  /** 页脚注记: 单串 = 一条, 数组 = 逐条(每条一个 `SceneText`, 自上而下); 字号走 `SceneText` 缺省 */
  footer?: string | string[];
};

/** 页眉 / 页脚定案(可直接进 `scene.texts`): 文本 + 两块包围盒; 不声明 `chrome` 时 `plan.chrome` 整个字段不存在 */
export type PanelChromePlan = {
  /** 定案文本(顺序: title → sub → footer 各条; id 以首面板 id 为前缀: `<panel>-chrome-title` / `-sub` / `-footer-<i>`) */
  texts: SceneText[];
  /** 页眉文本块的包围盒(与面板框顶缘净空 ≥ `BORDER_CLEARANCE`) */
  headerRect: Rect;
  /** 页脚文本块的包围盒(未声明 `footer` → null; 与面板框底缘净空 ≥ `BORDER_CLEARANCE`) */
  footerRect: Rect | null;
};

/** 布局入参: 决策(面板/栏/行/卡 + 分组关系) + 根宽预算 + 版式旋钮(缺省见 `PANELS_DEFAULTS`) */
export type PanelsSpec = {
  panels: readonly PanelSpec[];
  /** 根宽预算(px, 必填): 自然总宽 > 它 → 返回 `ok:false` 结构化诊断(不截断) */
  maxWidth: number;
  /** 声明式页眉 / 页脚注记(可选): 不声明 = 坐标 / 输出逐字节同旧版, `plan.chrome` 也不出现 */
  chrome?: PanelChromeSpec;
  /** 审计档位 —— 决定 `nodeFit` 的内边距档(缺省 `showcase`) */
  level?: AuditLevel;
  /** 画布外侧留白(px) */
  margin?: number;
  /** 面板内距(px); `frame: 'declared'` 下按 `BORDER_CLEARANCE` 取 max(呼吸位是下限) */
  panelPad?: number;
  /** 相邻面板之间的走廊宽(px) —— 跨栏边的通道位从它来 */
  panelGap?: number;
  /** 面板内相邻栏的缝(px) */
  colGap?: number;
  /** 面板内相邻行的缝(px) */
  rowGap?: number;
  /** 卡片版式下限宽(px), 实际取 max(下限, nodeFit.w) */
  minCardW?: number;
  /** 卡片版式下限高(px), 实际取 max(下限, nodeFit.h) */
  minCardH?: number;
};

/**
 * 版式缺省 —— **这张表同时就是旋钮的声明**(键集 = 可覆盖的旋钮名, 由 `resolveKnobs` 读取)。
 * 文档引用的就是这一份, 不许在别处再写一遍字面量。
 */
export const PANELS_DEFAULTS = {
  /** 画布外侧留白 */
  margin: 24,
  /** 面板内距 —— 与组框呼吸位 `BORDER_CLEARANCE` 同一个数(不从字面量抄) */
  panelPad: BORDER_CLEARANCE,
  /** 相邻面板之间的走廊宽: 28 = 两侧各 14px(> BORDER_RUN_GAP 6, 竖向通道不贴框线跑) */
  panelGap: 28,
  /** 面板内相邻栏的缝: 14 > showcase 档 node_gap 12 */
  colGap: 14,
  /** 面板内相邻行的缝: 32 够放一条竖直箭头 + 端口 stub */
  rowGap: 32,
  /** 卡片版式下限宽(px): 双字短标签也有可点的盒面 */
  minCardW: 96,
  /** 卡片版式下限高(px) */
  minCardH: 76,
} as const;

/** 面板读数(几何 + 同源标题盒): `frame` 可直接进 `SceneGroup`, `contains` 用 `members` */
export type PanelFramePlan = {
  id: string;
  /** 声明框形态; null = 面板没声明 frame(只有内容区与外包盒读数) */
  frame: 'declared' | null;
  /** 面板外包盒(= frame 矩形; 多面板底对齐后同为 max 高) */
  rect: Rect;
  /** 卡片栅格占的内容区 */
  content: Rect;
  /** 面板标题的绝对矩形(`groupLabelRect` 同源, 可直接写 `SceneGroup.labelRect`) —— ⚠ 是 Rect, 不是字符串; 标题文案在 `PanelSpec.label` */
  labelRect: Rect | null;
  /** 顶部预留(px): declared frame 下 = 标题底边 + `BORDER_CLEARANCE`(无标题 = 内距) */
  topReserve: number;
  pad: { top: number; right: number; bottom: number; left: number };
  /** 面板成员卡 id(按行 / 栏声明序) —— 喂 `SceneGroup.contains` */
  members: string[];
};

/** 逐栏读数 */
export type PanelColumnPlan = {
  panel: string;
  id: string;
  index: number;
  x: number;
  w: number;
  /** 作者声明的栏宽(版式下限); null = 自适应 */
  declared: number | null;
};

/** 逐行读数 */
export type PanelRowPlan = {
  panel: string;
  id: string;
  index: number;
  y: number;
  h: number;
};

/**
 * 走廊坐标读数(两对象之间的整条空带):
 *   · `scope:'panel'`  —— 相邻两面板之间(竖向通道, 跨栏边从这里走)
 *   · `scope:'column'` —— 面板内相邻两栏之间(竖向通道, 栏间连线从这里走)
 *   · `scope:'row'`    —— 面板内相邻两行之间(横向通道, 上下行连线从这里走)
 */
export type PanelCorridor = {
  scope: 'panel' | 'column' | 'row';
  /** 所属面板(panel 级走廊不属于任何面板 → null) */
  panel: string | null;
  from: string;
  to: string;
  rect: Rect;
  /** 中轴: 竖向走廊读 `cx`, 横向走廊读 `cy` */
  cx: number;
  cy: number;
};

/** 布局读数(全部可复算): 卡片盒 / 面板框 / 列宽 / 行高 / 走廊 */
export type PanelsPlan = {
  /** 每张卡片的矩形(id → Rect) */
  cards: Record<string, Rect>;
  /** 每个面板的 frame 矩形(id → Rect; 多面板底对齐) */
  frames: Record<string, Rect>;
  /** 面板逐项读数(内容区 / 标题盒 / 顶距 / 成员) */
  panels: PanelFramePlan[];
  /** 逐栏读数 */
  columns: PanelColumnPlan[];
  /** 逐行读数 */
  rows: PanelRowPlan[];
  /** 走廊坐标读数(panel → column → row 三档) */
  corridors: PanelCorridor[];
  /** 自然总宽(≤ maxWidth) */
  width: number;
  /** 自然总高 */
  height: number;
  /** 根宽预算(原样回吐, 对账用) */
  maxWidth: number;
  /** 页眉 / 页脚定案(只在 `spec.chrome` 声明时出现; 未声明时该键不存在, 保证旧输出逐字节不变) */
  chrome?: PanelChromePlan;
};

/** 面板自然宽超 `maxWidth`: 点名最宽的卡 / 面板 / 栏 + 超出 px + 可动旋钮 */
export type PanelsWidthDiagnostic = {
  code: 'panel_width_over_budget';
  message: string;
  card: string;
  cardWidth: number;
  panel: string;
  column: string;
  /** 自然总宽(px) */
  needed: number;
  /** 根宽预算(px) */
  budget: number;
  /** needed − budget(px, > 0) */
  over: number;
  /** 作者能动的修法(同 core 诊断口径: 报错必须带旋钮) */
  supportedFixes: string[];
};

/** 页眉 / 页脚文案宽超面板占宽(= `plan.width` − 2×`margin`): 不折行猜、不截断 */
export type PanelChromeDiagnostic = {
  code: 'panel_chrome_over_budget';
  message: string;
  /** 越宽的是哪一块 */
  part: 'title' | 'sub' | 'footer';
  /** `footer` 数组序号(0 起); `title` / `sub` 为 null */
  index: number | null;
  /** 越宽文案(原样, 可含 `\n`) */
  content: string;
  /** 该文本盒宽(px, `textFit` 口径) */
  width: number;
  /** 可用宽预算(px) = `plan.width` − 2×`margin`(即面板总占宽) */
  budget: number;
  /** width − budget(px, > 0) */
  over: number;
  /** 作者能动的修法 */
  supportedFixes: string[];
};

/** 结构化诊断(宽度类): 面板自然宽超预算 / 页眉页脚文案超面板占宽 */
export type PanelsDiagnostic = PanelsWidthDiagnostic | PanelChromeDiagnostic;

/** 布局结果: `plan` 只在 `ok:true` 时给(坏输入不给半成品) */
export type PanelsLayoutResult =
  | { ok: true; plan: PanelsPlan; diagnostics: [] }
  | { ok: false; plan: null; diagnostics: PanelsDiagnostic[] };

// --- 起手骨架(声明式输入 → 确定性几何) --------------------------------

type PreparedCard = { id: string; colIndex: number; w: number; h: number };
type PreparedColumn = { id: string; declaredW: number | null; w: number; x: number };
type PreparedRow = { id: string; h: number; y: number; cards: PreparedCard[] };
type PreparedPanel = {
  spec: PanelSpec;
  declared: boolean;
  columns: PreparedColumn[];
  rows: PreparedRow[];
  cards: PreparedCard[];
  labelRel: Rect | null;
  sidePad: number;
  topPad: number;
  contentW: number;
  contentH: number;
  frameW: number;
  frameH: number;
};

const assertOptDim = (v: number | undefined, field: string): void => {
  if (v === undefined) return;
  assertFiniteNumber('layoutPanels', field, v, '尺寸下限是尺寸不是增量; 传正数或省略');
  if (v < 0) throw new ShapeInputError('layoutPanels', field, `为负(${v})`, '尺寸下限是尺寸不是增量; 传正数或省略');
};

// --- 声明式页眉 / 页脚: 入参守卫 + 同源字号 --------------------------------

type ChromeSpecRead = { title: string; sub: string | null; footers: string[] };

/** 读了 `spec.chrome` 之后的一条文案: 样式只有 title / sub 两档(取 `HEADING_LAYOUT`), footer 走 SceneText 缺省 */
type ChromeEntry = {
  part: 'title' | 'sub' | 'footer';
  index: number | null;
  content: string;
  fontSize: number | undefined;
  weight: number | undefined;
};

/** 读 `spec.chrome`: 只认 `{ title, sub?, footer? }`; 坏输入当场抛(与 panels / label 同一口径, 不静默忽略) */
function readChrome(raw: unknown): ChromeSpecRead | null {
  if (raw === undefined) return null;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ShapeInputError(
      'layoutPanels', 'chrome', `不是对象(${raw === null ? 'null' : Array.isArray(raw) ? 'array' : typeof raw})`,
      'chrome 是声明式页眉 / 页脚: { title, sub?, footer? }; 不要页眉 / 页脚就别传 chrome',
    );
  }
  const c = raw as Record<string, unknown>;
  if (typeof c.title !== 'string' || c.title.length === 0) {
    throw new ShapeInputError(
      'layoutPanels', 'chrome.title', typeof c.title === 'string' ? '是空串' : `缺失或不是字符串(${typeof c.title})`,
      '声明 chrome 就要给非空 title; 只想画页脚时把 title 写成图名, 或别传 chrome',
    );
  }
  if (c.sub !== undefined && (typeof c.sub !== 'string' || c.sub.length === 0)) {
    throw new ShapeInputError(
      'layoutPanels', 'chrome.sub', typeof c.sub === 'string' ? '是空串' : `不是字符串(${typeof c.sub})`,
      'sub 是可选的副标题; 不要就别给, 给了就得是非空文案',
    );
  }
  let footers: string[] = [];
  if (c.footer !== undefined) {
    if (typeof c.footer === 'string') {
      if (c.footer.length === 0) {
        throw new ShapeInputError('layoutPanels', 'chrome.footer', '是空串', 'footer 是可选的注记; 空串没有可上屏的字, 不要就删掉');
      }
      footers = [c.footer];
    } else if (Array.isArray(c.footer)) {
      if (c.footer.length === 0) {
        throw new ShapeInputError('layoutPanels', 'chrome.footer', '是空数组', 'footer 数组 = 逐条注记; 至少一条, 不要就删掉 footer');
      }
      footers = c.footer.map((f, i) => {
        if (typeof f !== 'string' || f.length === 0) {
          throw new ShapeInputError(
            'layoutPanels', `chrome.footer[${i}]`, typeof f === 'string' ? '是空串' : `不是字符串(${typeof f})`,
            'footer 数组每一条都是一个 SceneText; 每条都要非空文案',
          );
        }
        return f;
      });
    } else {
      throw new ShapeInputError(
        'layoutPanels', 'chrome.footer', `不是字符串也不是字符串数组(${typeof c.footer})`,
        'footer 给单串 = 一条注记, 给 string[] = 逐条自上而下排',
      );
    }
  }
  return { title: c.title, sub: typeof c.sub === 'string' ? c.sub : null, footers };
}

/** 文案表(顺序即落位序): title → sub → footer 各条; 字号 / 字重取 `HEADING_LAYOUT` 同源常量 */
function chromeEntries(chrome: ChromeSpecRead): ChromeEntry[] {
  const out: ChromeEntry[] = [
    {
      part: 'title', index: null, content: chrome.title,
      fontSize: HEADING_LAYOUT.title.fontSize, weight: HEADING_LAYOUT.title.weight,
    },
  ];
  if (chrome.sub !== null) {
    out.push({
      part: 'sub', index: null, content: chrome.sub,
      fontSize: HEADING_LAYOUT.sub.fontSize, weight: HEADING_LAYOUT.sub.weight,
    });
  }
  chrome.footers.forEach((content, i) => {
    out.push({ part: 'footer', index: i, content, fontSize: undefined, weight: undefined });
  });
  return out;
}

/** 一条文案的 `textNote` 参数: 锚点一律 `start`(左缘贴面板左缘 `margin`), 未给字号 / 字重就不上屏字段 */
function chromeNote(
  id: string, entry: ChromeEntry, x: number, fitH: number, top: number,
): SceneText {
  return textNote({
    id,
    content: entry.content,
    anchor: 'start',
    ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}),
    ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
    at: { x, y: round1(top + fitH / 2) },
  });
}

/**
 * 多栏卡片墙布局: 声明式栏 / 面板 / 行卡片 + `maxWidth` → 卡片盒 / 面板 frame / 列宽 / 行高 / 走廊读数。
 *
 * 它**只算不猜**: 盒尺寸走 `nodeFit`(列宽 / 行高取 max), 面板标题顶距走 `groupLabelRect` +
 * `BORDER_CLEARANCE`, 底对齐取面板 max 高; 拓扑(谁在哪栏哪行 / 谁连谁)全由调用方给全。
 * 宽度超预算时返回 `{ ok: false, diagnostics }` —— 点名最宽那张卡 + 超出 px, 不截断。
 * 声明了 `chrome` 时另在面板框上 / 下方生成页眉 / 页脚 `SceneText`(`plan.chrome.texts`), 与框缘保持
 * `BORDER_CLEARANCE` 净空; 文案宽超面板占宽 → 结构化诊断 `panel_chrome_over_budget`(不猜折行)。
 */
export function layoutPanels(spec: PanelsSpec): PanelsLayoutResult {
  const D = PANELS_DEFAULTS;
  // ⚠ 不用 `Array.isArray(spec.panels)`: 它会把 `readonly PanelSpec[]` 窄成 `any[]`, 后面全丢类型
  const inputPanels = spec?.panels as readonly PanelSpec[] | undefined;
  if (!inputPanels || typeof (inputPanels as unknown) !== 'object' || inputPanels.length === 0) {
    throw new ShapeInputError('layoutPanels', 'panels', '是空数组', '至少一个面板; 面板序 = 数组序, 布局器不替你排');
  }
  assertFiniteNumber('layoutPanels', 'maxWidth', spec.maxWidth, '根宽预算是必填几何量');
  if (spec.maxWidth <= 0) {
    throw new ShapeInputError('layoutPanels', 'maxWidth', `≤ 0(${spec.maxWidth})`, '根宽预算是正数; 宽度是尺寸不是增量');
  }
  const level: AuditLevel = spec.level ?? 'showcase';
  assertOneOf('layoutPanels', 'level', level, ['standard', 'showcase']);
  const { margin, panelPad, panelGap, colGap, rowGap, minCardW, minCardH } = resolveKnobs('layoutPanels', D, spec);
  const chromeSpec = readChrome(spec.chrome);

  // --- ① 入参守卫 + 卡片尺寸(与 label_fit 同一把 nodeFit, 不另写估宽) ---
  const panelIds = new Set<string>();
  const cardIds = new Set<string>();
  const prepared: PreparedPanel[] = [];

  inputPanels.forEach((p, pi) => {
    if (!p?.id) throw new ShapeInputError('layoutPanels', `panels[${pi}].id`, '缺失', '面板 id 是 frames 读数的键');
    if (panelIds.has(p.id)) throw new ShapeInputError('layoutPanels', `panels[${pi}].id`, `与前面的面板重名(${p.id})`, '面板 id 必须唯一');
    panelIds.add(p.id);
    if (p.frame !== undefined && p.frame !== 'declared') {
      throw new ShapeInputError('layoutPanels', `panels[${pi}].frame`, `不是合法形态(${String(p.frame)})`, "只支持 'declared' 或省略 —— 其它形态不要猜");
    }
    const declared = p.frame === 'declared';
    if (!Array.isArray(p.columns) || p.columns.length === 0) {
      throw new ShapeInputError('layoutPanels', `panels[${pi}].columns`, '是空数组', '至少一栏; 栏序 = 数组序');
    }
    if (!Array.isArray(p.rows) || p.rows.length === 0) {
      throw new ShapeInputError('layoutPanels', `panels[${pi}].rows`, '是空数组', '至少一行卡; 行序 = 数组序');
    }
    if (!declared && p.label) {
      throw new ShapeInputError(
        'layoutPanels', `panels[${pi}].label`, `有标题但没有声明 frame(${p.label})`,
        "标题带只在 frame: 'declared' 时预留; 要么声明 frame: 'declared', 要么别给 label",
      );
    }
    resolveGroupIcon(p.icon, 'layoutPanels');

    // 栏: 声明宽是**下限**, 实际 = max(声明宽, minCardW, 该栏最宽卡)
    const colIds = new Map<string, number>();
    const columns: PreparedColumn[] = p.columns.map((c, ci) => {
      const id = c?.id ?? `col${ci}`;
      if (colIds.has(id)) throw new ShapeInputError('layoutPanels', `panels[${pi}].columns[${ci}].id`, `与前面的栏重名(${id})`, '同一面板内栏 id 必须唯一');
      colIds.set(id, ci);
      assertOptDim(c?.width, `panels[${pi}].columns[${ci}].width`);
      const declaredW = c?.width ?? null;
      return { id, declaredW, w: Math.max(Math.ceil(declaredW ?? 0), Math.ceil(minCardW)), x: 0 };
    });
    const resolveCol = (raw: string | number, where: string): number => {
      if (typeof raw === 'number') {
        if (!Number.isInteger(raw) || raw < 0 || raw >= columns.length) {
          throw new ShapeInputError('layoutPanels', `${where}.col`, `不是合法的栏下标(${raw})`, `本面板有 ${columns.length} 栏, 下标 [0, ${columns.length - 1}]`);
        }
        return raw;
      }
      const idx = colIds.get(raw);
      if (idx === undefined) {
        throw new ShapeInputError('layoutPanels', `${where}.col`, `不是任何栏 id(${String(raw)})`, `已知栏: ${columns.map((c) => c.id).join(' / ')}`);
      }
      return idx;
    };

    // 行: 每行卡落在声明的栏里; 卡尺寸 = max(下限, nodeFit), 行高 = 该行 max(盒高)
    const rowIds = new Set<string>();
    const rows: PreparedRow[] = p.rows.map((r, ri) => {
      const rowId = r?.id ?? `row${ri}`;
      if (rowIds.has(rowId)) throw new ShapeInputError('layoutPanels', `panels[${pi}].rows[${ri}].id`, `与前面的行重名(${rowId})`, '同一面板内行 id 必须唯一');
      rowIds.add(rowId);
      const rowCards = r?.cards as readonly PanelCardSpec[] | undefined;
      if (!rowCards || rowCards.length === 0) {
        throw new ShapeInputError('layoutPanels', `panels[${pi}].rows[${ri}].cards`, '是空数组', '空行没有可排的卡; 删掉这一行或补卡');
      }
      const usedCols = new Set<number>();
      const cards: PreparedCard[] = rowCards.map((c, ci) => {
        const where = `panels[${pi}].rows[${ri}].cards[${ci}]`;
        if (!c?.id || typeof c.id !== 'string') throw new ShapeInputError('layoutPanels', `${where}.id`, '缺失', '卡片 id 是 cards 读数的键, 全图唯一');
        if (cardIds.has(c.id)) throw new ShapeInputError('layoutPanels', `${where}.id`, `与前面的卡片重名(${c.id})`, '卡片 id 全图唯一(它同时是 SceneNode id)');
        if (typeof c.label !== 'string' || c.label.length === 0) {
          throw new ShapeInputError('layoutPanels', `${where}.label`, '缺失或空串', '卡片要有可读的主标签; 空标签会上屏一块空白');
        }
        if (c.sub !== undefined && typeof c.sub !== 'string') {
          throw new ShapeInputError('layoutPanels', `${where}.sub`, '不是字符串', '次标签是可选的字符串; 不要就不要给');
        }
        assertOptDim(c.minW, `${where}.minW`);
        assertOptDim(c.minH, `${where}.minH`);
        const colIndex = resolveCol(c.col, where);
        if (usedCols.has(colIndex)) {
          throw new ShapeInputError('layoutPanels', `${where}.col`, `与同一行的另一张卡落在同一栏(${columns[colIndex].id})`, '同一行同一栏只能放一张卡; 要并排就给两张卡各一栏');
        }
        usedCols.add(colIndex);
        cardIds.add(c.id);
        const fit = nodeFit({ label: c.label, sub: c.sub, level, ...(c.icon !== undefined ? { icon: c.icon } : {}) });
        return {
          id: c.id, colIndex,
          w: Math.ceil(Math.max(minCardW, c.minW ?? 0, fit.w)),
          h: Math.ceil(Math.max(minCardH, c.minH ?? 0, fit.h)),
        };
      });
      const h = Math.max(...cards.map((c) => c.h));
      return { id: rowId, h, y: 0, cards };
    });

    // 列宽取 max: 该栏所有卡 max(声明宽, minCardW, 盒宽)
    const cards = rows.flatMap((r) => r.cards);
    for (const c of cards) columns[c.colIndex].w = Math.max(columns[c.colIndex].w, c.w);
    const contentW = columns.reduce((sum, c) => sum + c.w, 0) + colGap * (columns.length - 1);
    const contentH = rows.reduce((sum, r) => sum + r.h, 0) + rowGap * (rows.length - 1);

    // 面板框: frame:'declared' 预留标题带(groupLabelRect 同源) + BORDER_CLEARANCE 呼吸位
    const sidePad = declared ? Math.max(panelPad, BORDER_CLEARANCE) : panelPad;
    // 探针框只为拿标签相对 frame 顶边的底边位置(与 groupShape 的 labelAnchor 同一份, 不抄 33)
    const labelRel = declared && p.label
      ? groupLabelRect({ x: 0, y: 0, w: 1, h: 1, label: p.label, ...(p.icon !== undefined ? { icon: p.icon } : {}) })
      : null;
    const topPad = declared
      ? Math.ceil(Math.max(sidePad, labelRel ? labelRel.y + labelRel.h + BORDER_CLEARANCE : 0))
      : panelPad;
    prepared.push({
      spec: p, declared, columns, rows, cards, labelRel,
      sidePad, topPad, contentW, contentH,
      frameW: contentW + 2 * sidePad, frameH: topPad + contentH + sidePad,
    });
  });

  // --- ② 根宽预算: 超了立刻返回结构化诊断(不截断、不写半成品) ----------
  const totalNatural = margin * 2
    + prepared.reduce((sum, p, i) => sum + p.frameW + (i > 0 ? panelGap : 0), 0);
  if (totalNatural > spec.maxWidth) {
    // 早炸: 顺序排到谁先越过预算, 就把那一栏里最宽的那张卡点名出来
    let cursor = margin;
    let failing = prepared[prepared.length - 1];
    for (const p of prepared) {
      if (cursor + p.frameW + margin > spec.maxWidth) { failing = p; break; }
      cursor += p.frameW + panelGap;
    }
    const widest = [...failing.cards]
      .sort((a, b) => b.w - a.w || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
    const columnId = failing.columns[widest.colIndex].id;
    const needed = round1(totalNatural);
    const over = round1(totalNatural - spec.maxWidth);
    const panelIdx = prepared.indexOf(failing);
    const diag: PanelsDiagnostic = {
      code: 'panel_width_over_budget',
      card: widest.id,
      cardWidth: widest.w,
      panel: failing.spec.id,
      column: columnId,
      needed,
      budget: spec.maxWidth,
      over,
      message: `面板 ${failing.spec.id}(${panelIdx + 1}/${prepared.length}) 的卡片 ${widest.id}(宽 ${widest.w}px, 第 ${widest.colIndex + 1} 栏 ${columnId})`
        + ` 把全图自然宽顶到 ${needed}px —— 超出 maxWidth ${spec.maxWidth} 共 ${over}px(未截断任何盒)`,
      supportedFixes: [
        `给卡片 ${widest.id} 的文案加 \\n 换行(宽取最宽行), 或把它拆到相邻栏 / 下一个面板`,
        `把 maxWidth 提到至少 ${needed}px`,
        `调小版式旋钮: minCardW / colGap / panelGap / panelPad(当前总宽已含全部 ${prepared.length} 个面板)`,
      ],
    };
    return { ok: false, plan: null, diagnostics: [diag] };
  }

  const planWidth = round1(totalNatural);
  const maxFrameH = Math.max(...prepared.map((p) => p.frameH));

  // --- ②.b 声明式页眉 / 页脚: 量宽(超了结构化诊断) → 由 plan 推导落位 ------
  let chromePlan: PanelChromePlan | undefined;
  let frameY = margin;
  let canvasHeight = round1(margin * 2 + maxFrameH);
  if (chromeSpec) {
    const entries = chromeEntries(chromeSpec);
    // 可用宽 = 面板总占宽(plan.width − 2×margin): 页眉 / 页脚与面板左缘同起, 右缘不越出画布留白
    const spanW = round1(planWidth - 2 * margin);
    const measured = entries.map((entry) => ({
      entry,
      fit: textFit({ content: entry.content, fontSize: entry.fontSize, weight: entry.weight, anchor: 'start' }),
    }));
    const over = measured.find((m) => m.fit.w > spanW);
    if (over) {
      const e = over.entry;
      const partLabel = e.part === 'title' ? '页眉主标题' : e.part === 'sub' ? '页眉副标题' : `页脚第 ${(e.index ?? 0) + 1} 条`;
      const where = `chrome.${e.part}${e.index !== null ? `[${e.index}]` : ''}`;
      const width = round1(over.fit.w);
      const excess = round1(over.fit.w - spanW);
      const diag: PanelChromeDiagnostic = {
        code: 'panel_chrome_over_budget',
        part: e.part,
        index: e.index,
        content: e.content,
        width,
        budget: round1(spanW),
        over: excess,
        message: `${where}(${partLabel})文案宽 ${width}px, 超面板占宽 ${round1(spanW)}px(plan.width ${planWidth} − 2×margin ${round1(margin * 2)}) 共 ${excess}px —— 页眉 / 页脚只落在面板占宽内, 未截断、未猜折行`,
        supportedFixes: [
          `缩短${partLabel}文案, 或在文案里加 \\n 拆成多行(宽取最宽行)`,
          e.part === 'footer'
            ? '页脚多条请改传 string[]: 每条各量各的宽, 自上而下续排'
            : '副标题太长可删掉 sub 或加 \\n; 页脚多条改传 string[] 逐条排',
          '加宽面板占宽(栏宽下限 / minCardW / 多栏)让自然总宽容得下它 —— 或删掉这段文字',
        ],
      };
      return { ok: false, plan: null, diagnostics: [diag] };
    }

    const firstPanelId = prepared[0].spec.id;
    const texts: SceneText[] = [];
    const headerRects: Rect[] = [];
    let cursorY = margin;
    for (const { entry, fit } of measured) {
      if (entry.part === 'footer') break; // 文案序: title → sub → footer 各条, 页眉先落位
      const note = chromeNote(`${firstPanelId}-chrome-${entry.part}`, entry, margin, fit.h, cursorY);
      texts.push(note);
      headerRects.push(note.rect);
      cursorY += fit.h + HEADING_LAYOUT.rowGap;
    }
    const headerRect = bounds(headerRects)!;
    // 面板框顶 = 页眉底 + BORDER_CLEARANCE(与框缘留净空, 不压组标题带)
    frameY = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
    const footerEntries = measured.filter((m) => m.entry.part === 'footer');
    const footerRects: Rect[] = [];
    let footerRect: Rect | null = null;
    if (footerEntries.length) {
      // 页脚自面板框底 + BORDER_CLEARANCE 起, 逐条自上而下(缝取 HEADING_LAYOUT.rowGap)
      const frameBottom = round1(round1(frameY) + round1(maxFrameH));
      let fy = round1(frameBottom + BORDER_CLEARANCE);
      for (const { entry, fit } of footerEntries) {
        const note = chromeNote(`${firstPanelId}-chrome-footer-${entry.index ?? 0}`, entry, margin, fit.h, fy);
        texts.push(note);
        footerRects.push(note.rect);
        fy += fit.h + HEADING_LAYOUT.rowGap;
      }
      footerRect = bounds(footerRects);
      const footerBottom = Math.max(...footerRects.map((r) => r.y + r.h));
      canvasHeight = round1(footerBottom + margin);
    } else {
      canvasHeight = round1(round1(frameY) + round1(maxFrameH) + margin);
    }
    chromePlan = { texts, headerRect, footerRect };
  }

  // --- ③ 落位: 面板横排 + 底对齐(max 高), 栏/行累加, 卡片吃栏宽 × 行高 -----
  const cards: Record<string, Rect> = {};
  const frames: Record<string, Rect> = {};
  const panels: PanelFramePlan[] = [];
  const columnsOut: PanelColumnPlan[] = [];
  const rowsOut: PanelRowPlan[] = [];
  const innerCorridors: PanelCorridor[] = [];
  let cursorX = margin;

  const frameTop = round1(frameY);
  for (const p of prepared) {
    const frameX = cursorX;
    const contentX = frameX + p.sidePad;
    const contentY = frameY + p.topPad;
    const frameRect: Rect = { x: round1(frameX), y: frameTop, w: round1(p.frameW), h: round1(maxFrameH) };
    const contentRect: Rect = { x: round1(contentX), y: round1(contentY), w: round1(p.contentW), h: round1(p.contentH) };
    frames[p.spec.id] = frameRect;

    // 栏 x
    let colX = contentX;
    p.columns.forEach((c, ci) => {
      c.x = colX;
      columnsOut.push({ panel: p.spec.id, id: c.id, index: ci, x: round1(colX), w: round1(c.w), declared: c.declaredW });
      colX += c.w + colGap;
    });
    // 行 y
    let rowY = contentY;
    p.rows.forEach((r, ri) => {
      r.y = rowY;
      rowsOut.push({ panel: p.spec.id, id: r.id, index: ri, y: round1(rowY), h: round1(r.h) });
      for (const c of r.cards) {
        const col = p.columns[c.colIndex];
        cards[c.id] = { x: round1(col.x), y: round1(rowY), w: round1(col.w), h: round1(r.h) };
      }
      rowY += r.h + rowGap;
    });

    // 面板标题盒: 走同一个 groupLabelRect(探针只用来定相对位, 绝对位由 frame 平移)
    const labelRect = p.labelRel
      ? { x: round1(frameRect.x + p.labelRel.x), y: round1(frameRect.y + p.labelRel.y), w: round1(p.labelRel.w), h: round1(p.labelRel.h) }
      : null;
    panels.push({
      id: p.spec.id, frame: p.declared ? 'declared' : null,
      rect: frameRect, content: contentRect, labelRect, topReserve: round1(p.topPad),
      pad: { top: round1(p.topPad), right: round1(p.sidePad), bottom: round1(p.sidePad), left: round1(p.sidePad) },
      members: p.rows.flatMap((r) => r.cards.map((c) => c.id)),
    });

    // 面板内: 栏与栏之间的竖向走廊(跨栏线走这里) + 行与行之间的横向走廊
    for (let i = 0; i < p.columns.length - 1; i++) {
      const x0 = p.columns[i].x + p.columns[i].w;
      const x1 = p.columns[i + 1].x;
      innerCorridors.push({
        scope: 'column', panel: p.spec.id, from: p.columns[i].id, to: p.columns[i + 1].id,
        rect: { x: round1(x0), y: contentRect.y, w: round1(x1 - x0), h: contentRect.h },
        cx: round1((x0 + x1) / 2), cy: round1(contentRect.y + contentRect.h / 2),
      });
    }
    for (let i = 0; i < p.rows.length - 1; i++) {
      const y0 = p.rows[i].y + p.rows[i].h;
      const y1 = p.rows[i + 1].y;
      innerCorridors.push({
        scope: 'row', panel: p.spec.id, from: p.rows[i].id, to: p.rows[i + 1].id,
        rect: { x: contentRect.x, y: round1(y0), w: contentRect.w, h: round1(y1 - y0) },
        cx: round1(contentRect.x + contentRect.w / 2), cy: round1((y0 + y1) / 2),
      });
    }
    cursorX += p.frameW + panelGap;
  }

  // 面板与面板之间的竖向走廊(跨栏边从这里走) —— 纵跨所有面板的底对齐区间
  const panelCorridors: PanelCorridor[] = [];
  for (let i = 0; i < prepared.length - 1; i++) {
    const left = prepared[i].spec.id;
    const right = prepared[i + 1].spec.id;
    const x0 = frames[left].x + frames[left].w;
    const x1 = frames[right].x;
    panelCorridors.push({
      scope: 'panel', panel: null, from: left, to: right,
      rect: { x: round1(x0), y: frameTop, w: round1(x1 - x0), h: round1(maxFrameH) },
      cx: round1((x0 + x1) / 2), cy: round1(frameTop + maxFrameH / 2),
    });
  }

  const plan: PanelsPlan = {
    cards, frames, panels, columns: columnsOut, rows: rowsOut,
    corridors: [...panelCorridors, ...innerCorridors],
    width: planWidth,
    height: canvasHeight,
    maxWidth: spec.maxWidth,
  };
  // 未声明 chrome 时**不加这个键**: 旧 plan 的 JSON / 坐标 / 字节逐字不变
  if (chromePlan) plan.chrome = chromePlan;
  return { ok: true, plan, diagnostics: [] };
}
