// =====================================================================
// shapes/node-text · 节点标签排布参数与行块度量(nodeShape / iconRect 共用)
//
// 为什么从 `shapes/node.ts` 拆出这小块:
//   · `shapes/node.ts` 依赖 `shapes/icon.ts`, 而盒内图标(`inline-left` / `inside-top`)的
//     `iconRect` 必须知道文字块宽/高(`align:'center'` 整体居中 / 垂直居中)才能与渲染同源;
//   · 若 `icon.ts` 反过来 import `node.ts`, 会构成 `node ↔ icon` 运行时环(`test/layering.test.ts` ①)。
//   · 把常量与行块度量收在这里, `node.ts` 仍原样导出 `NODE_TEXT_LAYOUT`(同一绑定、零重复)。
// =====================================================================

import { type RowBlock, rowBlock } from '../geometry/text-rows.js';
import { measureText } from '../geometry/measure.js';

/**
 * 节点内标签的**排布参数** —— 渲染(`nodeShape`)与几何 helper(`knives/fit.ts` 的 `nodeFit`)
 * 共用的唯一一份数字。为什么值得单拎出来: `nodeFit` 要按内容反算"多大的盒子装得下这两行",
 * 算的时候用的字号 / 行距 / 次标签缩量必须与真画上去的一模一样 —— 各写一份, 迟早变成
 * 盒按 13px 算、字按 12px 画, 于是 `label_fit` 量的是另一个盒子。
 */
export const NODE_TEXT_LAYOUT = {
  /** 主标签缺省字号(px) */
  fontSize: 13,
  /** 次标签字号 = 主标签字号 − 本值(px) */
  subSizeDelta: 2,
  /** 两行**行中心**的间距 = 字号 × 本值(em); 字号大时不至于两行挤在一起 */
  lineGapEm: 1.25,
  /**
   * 主标签缺省字重(600 = 标题档)。260920 起这一位可被 `NodeProps.weight` 覆盖(卡片正文用 400),
   * 于是它必须有一份**声明**: `nodeShape` / `nodeFit` / audit 的 `label_fit` 三方都从这儿取,
   * 谁都不许再写字面量 600(三者量的必须是同一段字)。
   */
  weight: 600,
} as const;

export type NodeTextRow = { content: string; rowSize: number; rowWeight: number; dim?: boolean };

export type NodeTextBlock = {
  rows: NodeTextRow[];
  block: RowBlock;
  size: number;
  subSize: number;
  lineGap: number;
  baseWeight: number;
  textW: number;
  textH: number;
  /** 首行顶相对行块中心的偏移(负数); 无行时为 0 */
  firstTopOffset: number;
};

/** 节点主/次标签的行块测量(供 `nodeShape` 渲染与 `iconRect` 定位共用, 同一份算法) */
export function measureNodeTextBlock(p: {
  label?: string;
  sub?: string;
  fontSize?: number;
  weight?: number;
}): NodeTextBlock {
  const size = p.fontSize ?? NODE_TEXT_LAYOUT.fontSize;
  const subSize = size - NODE_TEXT_LAYOUT.subSizeDelta;
  const lineGap = size * NODE_TEXT_LAYOUT.lineGapEm;
  const baseWeight = p.weight ?? NODE_TEXT_LAYOUT.weight;
  if (!p.label) {
    return {
      rows: [],
      block: rowBlock(0, lineGap),
      size,
      subSize,
      lineGap,
      baseWeight,
      textW: 0,
      textH: 0,
      firstTopOffset: 0,
    };
  }
  const rows: NodeTextRow[] = [
    ...p.label.split('\n').map((content) => ({ content, rowSize: size, rowWeight: baseWeight })),
    ...(p.sub ? p.sub.split('\n').map((content) => ({ content, rowSize: subSize, rowWeight: 400, dim: true as const })) : []),
  ];
  const rowHeights = rows.map((r) => measureText('x', { fontSize: r.rowSize }).height);
  const block = rowBlock(rows.length, lineGap, rowHeights);
  const textW = Math.max(...rows.map((r) => measureText(r.content, { fontSize: r.rowSize, weight: r.rowWeight }).width));
  const firstTopOffset = block.offsets[0] - rowHeights[0] / 2;
  return {
    rows,
    block,
    size,
    subSize,
    lineGap,
    baseWeight,
    textW,
    textH: block.height,
    firstTopOffset,
  };
}
