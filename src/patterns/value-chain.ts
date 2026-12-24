// =====================================================================
// patterns/value-chain · buildValueChainScene(M1, 0.4.0 起经 `./patterns` 公开): 箭形价值链场景级 Builder
//
// 形态: 顶部一行箭形阶段带(Chevron, 纯几何原语见 ./chevron.ts), 每个阶段下方可自动挂列子卡片
// (`cardsByStage`) —— 列宽 = max(该列卡片 nodeFit 宽, 阶段 nodeFit 宽), 于是同列卡与箭形格
// 左右对齐、上下成列; 没给 cardsByStage 就是纯箭形链。
//
// 渲染通道说明(为什么不新增内核 kind):
//   · 阶段多边形走既有 `embedAsset` + `Scene.embeds`(嵌套 `<svg>` 里放一条 `<path>`; 纯几何
//     拼 markup, 零文字; 素材链 fail-closed / 字节确定的地基直接复用, 不动 Scene / barrel / 门禁)
//   · 阶段文字与页眉 / 页脚走 `SceneText`(textFit / textNote 同源, 进 `text_overlap` 门禁)
//   · 字卡片走 `SceneNode`(nodeFit 反算高宽, 进节点间距 / label_fit 门禁)
// 这就是 `docs/visual-patterns-roadmap.md` 的「纯几何框架」: 轮廓是几何、文字任是矩形槽、
// 锚点读数全进 plan; 不碰 routeOrthogonal / 默认值 / 288 组基线。
//
// 颜色全走语义槽: 阶段 `tone` + `variant`(缺省 slate / tint)经 `toneStyle(theme, …)` 取色
// (与节点同一份主题色板); 卡片同 `SceneNode` 的 tone / variant。作者仍可传 nodeStyles /
// groupStyles / edgeStyles 覆盖表, 或拿 `plan` 里的 rect / points 二次叠加自定义边与旁注。
// =====================================================================

import { ShapeInputError, assertFiniteNumber, resolveKnobs } from '../guard.js';
import {
  type Pt, type Rect, fmt, round1,
} from '../geometry/vec.js';
import { bounds } from '../geometry/box.js';
import { nodeFit, textFit, textNote } from '../knives/fit.js';
import { HEADING_LAYOUT } from '../shapes/heading.js';
import { NODE_TEXT_LAYOUT } from '../shapes/node.js';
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
import { chevronRowGeometry, type ChevronStage } from './chevron.js';

// --- 契约类型 -----------------------------------------------------------

/** 阶段声明(同 ChevronStage; 宽高由 nodeFit 反算) */
export type ValueChainStageSpec = ChevronStage;

/** 挂在某阶段下方的子卡片(宽 = 列宽, 高 = max(下限, nodeFit.h)) */
export type ValueChainCardSpec = {
  id: string;
  label: string;
  sub?: string;
  tone?: Tone;
  variant?: Variant;
  minW?: number;
  minH?: number;
};

/** buildValueChainScene 入参: 阶段链 + 可选按阶段挂的卡片列 + 共享 DiagramChrome + 版式旋钮 */
export type ValueChainSceneSpec = DiagramChrome & {
  stages: readonly ValueChainStageSpec[];
  /** 阶段 id → 该阶段下方自上而下的子卡片(键必须是已声明阶段; 省略 = 纯箭形链) */
  cardsByStage?: Readonly<Record<string, readonly ValueChainCardSpec[]>>;
  margin?: number;
  /** 箭形行到第一张卡片的竖向走廊(px) */
  rowGap?: number;
  /** 同列相邻卡片之间的竖向缝(px) */
  cardGap?: number;
  minCardW?: number;
  minCardH?: number;
  chevronGap?: number;
  chevronTip?: number;
  chevronPadX?: number;
  chevronPadY?: number;
  minChevronW?: number;
  minChevronH?: number;
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
  /** 出口 `fit`(缺省 `{ padding: 20, bleed: 1 }`; 传 `false` 关闭) */
  fit?: ExportOptions['fit'];
};

/** 价值链版式缺省(唯一一份; 与 chevron 自带缺省分工: 这里管整套画布) */
export const VALUE_CHAIN_DEFAULTS = {
  margin: PATTERNS_DEFAULTS.margin,
  rowGap: 44,
  cardGap: 16,
  minCardW: 96,
  minCardH: 64,
} as const;

export type ValueChainStagePlan = {
  id: string;
  index: number;
  /** 阶段格最终矩形(已含画布留白 / 页眉偏移) */
  rect: Rect;
  /** 六边形 6 点(最终坐标) */
  points: Pt[];
  /** 阶段文字槽(nodeFit 反算, 最终坐标) */
  labelBox: Rect;
};

export type ValueChainColumnPlan = {
  stage: string;
  x: number;
  w: number;
  cardIds: string[];
};

export type ValueChainChromePlan = {
  texts: SceneText[];
  headerRect: Rect | null;
  footerRect: Rect | null;
};

/** 全部几何读数: 阶段格 / 卡片 / 列 / 箭形行 + 画布尺寸 + chrome 定案 */
export type ValueChainPlan = {
  stages: ValueChainStagePlan[];
  cards: Record<string, Rect>;
  columns: ValueChainColumnPlan[];
  chevronRow: Rect;
  width: number;
  height: number;
  maxWidth: number;
  /** 只在声明了 chrome 文案时出现(与 panels 的 plan.chrome 同规矩) */
  chrome?: ValueChainChromePlan;
};

type PreparedCard = {
  spec: ValueChainCardSpec;
  w: number;
  h: number;
};

type ChromeEntry = {
  part: 'title' | 'sub' | 'footer';
  index: number | null;
  content: string;
  fontSize?: number;
  weight?: number;
};

const VARIANTS: readonly Variant[] = ['outline', 'tint', 'solid'];

const readTone = (v: unknown, field: string): Tone | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(TONES as readonly string[]).includes(v)) {
    throw new ShapeInputError('buildValueChainScene', field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `tone 只认 ${TONES.join(' / ')}`);
  }
  return v as Tone;
};

const readVariant = (v: unknown, field: string): Variant | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !(VARIANTS as readonly string[]).includes(v)) {
    throw new ShapeInputError('buildValueChainScene', field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`, `variant 只认 ${VARIANTS.join(' / ')}`);
  }
  return v as Variant;
};

const assertNonNegNumber = (v: unknown, field: string): number => {
  assertFiniteNumber('buildValueChainScene', field, v, '尺寸下限是尺寸不是增量; 传非负数');
  if ((v as number) < 0) throw new ShapeInputError('buildValueChainScene', field, `为负(${v})`, '尺寸下限是尺寸不是增量; 传非负数');
  return v as number;
};

/** 一条 chrome 文案的落位(与 layoutPanels 的 chrome 落位同一套口径: 左对齐 margin / 行距 HEADING_LAYOUT.rowGap) */
const noteAt = (entry: ChromeEntry, id: string, x: number, top: number, fitH: number): SceneText => textNote({
  id,
  content: entry.content,
  anchor: 'start',
  ...(entry.fontSize !== undefined ? { fontSize: entry.fontSize } : {}),
  ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
  at: { x, y: round1(top + fitH / 2) },
});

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
    out.push({ part: 'footer', index: i, content, fontSize: undefined, weight: undefined });
  });
  return out;
};

// --- 主入口 -------------------------------------------------------------

/**
 * 箭形价值链 Scene Builder: `{ stages, cardsByStage?, ...chrome }` → `{ scene, options, plan }`。
 *
 * 版式(全部可复算):
 *   · 每格宽 = max(chevron 下限, 该列最宽卡片 nodeFit.w, 阶段 nodeFit.w + 2×(tip+padX)); 整行统一高
 *   · 卡片列宽 = 所属阶段格宽(同列卡片同宽、左缘与阶段格对齐), 自上而下按 cardGap 堆叠
 *   · chrome(title / sub / footer)落位同 layoutPanels 口径: 左对齐 margin, 页眉与箭形行 /
 *     页脚与内容底边各留 BORDER_CLEARANCE; 自然宽超 maxWidth 当场抛(点名超出 px)
 */
export function buildValueChainScene(spec: ValueChainSceneSpec): BuiltDiagram<ValueChainPlan> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError('buildValueChainScene', 'spec', '不是对象', '入参是 { stages, cardsByStage?, ...chrome }');
  }
  const { level, theme, maxWidth } = resolvePatternBase(spec, 'buildValueChainScene');
  const chrome = readDiagramChrome(spec, 'buildValueChainScene');
  const knobs = resolveKnobs('buildValueChainScene', VALUE_CHAIN_DEFAULTS, spec);
  const stages = spec.stages;
  if (!Array.isArray(stages) || stages.length === 0) {
    throw new ShapeInputError('buildValueChainScene', 'stages', '是空数组', '至少一个阶段; 箭形链按数组序从左到右排');
  }

  // ① 阶段基本守卫(唯一 id / 非空 label / 合法 tone-variant) —— 卡片列按 stage id 挂靠
  const stageIds = new Set<string>();
  stages.forEach((stage, i) => {
    if (!stage || typeof stage !== 'object') {
      throw new ShapeInputError('buildValueChainScene', `stages[${i}]`, '不是对象', '每个阶段给 { id, label, sub?, tone?, variant? }');
    }
    if (typeof stage.id !== 'string' || stage.id.length === 0) {
      throw new ShapeInputError('buildValueChainScene', `stages[${i}].id`, '缺失或空串', '阶段 id 用于 plan 读数与 SceneText id, 必须唯一非空');
    }
    if (stageIds.has(stage.id)) {
      throw new ShapeInputError('buildValueChainScene', `stages[${i}].id`, `与前面的阶段重名(${stage.id})`, '阶段 id 必须唯一');
    }
    stageIds.add(stage.id);
    readTone(stage.tone, `stages[${i}].tone`);
    readVariant(stage.variant, `stages[${i}].variant`);
  });

  // ② 卡片列: 校验 stage 键 / 卡片 id 全局唯一 / tone-variant; 逐卡 nodeFit 反算盒
  const cardsByStage = spec.cardsByStage;
  if (cardsByStage !== undefined && (cardsByStage === null || typeof cardsByStage !== 'object' || Array.isArray(cardsByStage))) {
    throw new ShapeInputError('buildValueChainScene', 'cardsByStage', '不是对象', 'cardsByStage 是 { [stageId]: card[] } 的映射');
  }
  if (cardsByStage) {
    for (const key of Object.keys(cardsByStage)) {
      if (!stageIds.has(key)) {
        throw new ShapeInputError(
          'buildValueChainScene', `cardsByStage.${key}`, '不是已声明的阶段 id',
          `已知阶段: ${[...stageIds].join(' / ')}; 卡片的键必须落在 stages 里`,
        );
      }
    }
  }
  const cardIds = new Set<string>();
  const cardsMaxW: number[] = [];
  const cardsByCol: PreparedCard[][] = [];
  stages.forEach((stage) => {
    const list = cardsByStage?.[stage.id] ?? [];
    if (!Array.isArray(list)) {
      throw new ShapeInputError('buildValueChainScene', `cardsByStage.${stage.id}`, '不是数组', '每个阶段下方是卡片数组(可为空数组)');
    }
    const prepared: PreparedCard[] = list.map((card, ci) => {
      const where = `cardsByStage.${stage.id}[${ci}]`;
      if (!card || typeof card !== 'object') {
        throw new ShapeInputError('buildValueChainScene', where, '不是对象', '卡片给 { id, label, sub?, tone?, variant?, minW?, minH? }');
      }
      if (typeof card.id !== 'string' || card.id.length === 0) {
        throw new ShapeInputError('buildValueChainScene', `${where}.id`, '缺失或空串', '卡片 id 是 SceneNode id, 全图唯一非空');
      }
      if (cardIds.has(card.id)) {
        throw new ShapeInputError('buildValueChainScene', `${where}.id`, `与前面的卡片重名(${card.id})`, '卡片 id 全图唯一');
      }
      cardIds.add(card.id);
      if (typeof card.label !== 'string' || card.label.length === 0) {
        throw new ShapeInputError('buildValueChainScene', `${where}.label`, '缺失或空串', '卡片要有可读主标签; 空标签会上屏一块空白');
      }
      if (card.sub !== undefined && (typeof card.sub !== 'string' || card.sub.length === 0)) {
        throw new ShapeInputError('buildValueChainScene', `${where}.sub`, typeof card.sub === 'string' ? '是空串' : `不是字符串(${typeof card.sub})`, '次标签是可选的; 不要就别给, 给了就得是非空文案');
      }
      readTone(card.tone, `${where}.tone`);
      readVariant(card.variant, `${where}.variant`);
      if (card.minW !== undefined) assertNonNegNumber(card.minW, `${where}.minW`);
      if (card.minH !== undefined) assertNonNegNumber(card.minH, `${where}.minH`);
      const fit = nodeFit({ label: card.label, sub: card.sub, level });
      return {
        spec: card,
        w: Math.ceil(Math.max(knobs.minCardW, card.minW ?? 0, fit.w)),
        h: Math.ceil(Math.max(knobs.minCardH, card.minH ?? 0, fit.h)),
      };
    });
    cardsByCol.push(prepared);
    cardsMaxW.push(prepared.length ? Math.max(...prepared.map((c) => c.w)) : 0);
  });

  // ③ 箭形行几何(宽走 nodeFit 反算 + 该列卡片宽下限; 纯几何原语)
  const chevron = chevronRowGeometry(stages, {
    gap: spec.chevronGap,
    tip: spec.chevronTip,
    padX: spec.chevronPadX,
    padY: spec.chevronPadY,
    minWidth: spec.minChevronW,
    minHeight: spec.minChevronH,
    level,
    minWidths: cardsMaxW,
  });

  // ④ 内容宽 = 箭形行宽(卡片列宽由阶段格宽顶开, 已含在 minWidths 里)
  const contentW = chevron.width;

  // ⑤ chrome: 文案守卫已做; 量宽 + 预算检查(每条文案宽 ≤ maxWidth − 2×margin 的可用宽)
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
      'buildValueChainScene', 'maxWidth',
      `自然宽 ${canvasW}px(内容 ${round1(contentW)} + 留白 ${round1(2 * knobs.margin)}${maxChromeW > contentW ? `, 页眉 / 页脚最宽文案 ${round1(maxChromeW)}` : ''}) 超出预算 ${maxWidth}px 共 ${over}px`,
      '缩短阶段 / 页眉 / 页脚文案(或加 \\n), 调小边距, 或把 maxWidth 提到至少 ' + canvasW + 'px',
    );
  }

  // ⑥ 页眉 / 页脚落位 + 内容原点(与 layoutPanels 的 chrome 口径同源)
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
      const note = noteAt(entry, `vc-chrome-${entry.part}`, knobs.margin, cursorY, fit.h);
      headerNotes.push(note);
      rects.push(note.rect);
      cursorY += fit.h + HEADING_LAYOUT.rowGap;
    }
    headerRect = bounds(rects)!;
    contentTop = round1(headerRect.y + headerRect.h + BORDER_CLEARANCE);
  }
  const originX = knobs.margin;
  const originY = contentTop;

  // ⑦ 阶段格 / 阶段文字 / 箭形多边形(嵌入素材链: 纯几何 path, 零文字)
  const themesStage = (stage: ValueChainStageSpec) => toneStyle(
    theme, readTone(stage.tone, 'stage.tone') ?? 'slate', readVariant(stage.variant, 'stage.variant') ?? 'tint',
  );
  const stageTexts: SceneText[] = [];
  const stagePlans: ValueChainStagePlan[] = [];
  const embeds: SceneEmbed[] = [];
  chevron.cells.forEach((cell, ci) => {
    const rect: Rect = {
      x: round1(originX + cell.rect.x), y: round1(originY + cell.rect.y),
      w: round1(cell.rect.w), h: round1(cell.rect.h),
    };
    const points = cell.points.map((p) => ({ x: round1(originX + p.x), y: round1(originY + p.y) }));
    const labelBox = {
      x: round1(originX + cell.labelBox.x), y: round1(originY + cell.labelBox.y),
      w: round1(cell.labelBox.w), h: round1(cell.labelBox.h),
    };
    const stage = stages[ci];
    const st = themesStage(stage);
    const size = NODE_TEXT_LAYOUT.fontSize;
    const labelFit = textFit({ content: stage.label, fontSize: size, weight: NODE_TEXT_LAYOUT.weight, anchor: 'middle' });
    const subFit = stage.sub !== undefined
      ? textFit({ content: stage.sub, fontSize: size - NODE_TEXT_LAYOUT.subSizeDelta, weight: 400, anchor: 'middle' })
      : null;
    const gap = stage.sub !== undefined ? 2 : 0;
    const totalH = labelFit.h + gap + (subFit?.h ?? 0);
    const cx = round1(rect.x + rect.w / 2);
    let ty = round1(rect.y + rect.h / 2 - totalH / 2);
    const labelNote = textNote({
      id: `vc-stage-${stage.id}-label`, content: stage.label, anchor: 'middle',
      fontSize: size, weight: NODE_TEXT_LAYOUT.weight, color: st.text,
      at: { x: cx, y: round1(ty + labelFit.h / 2) },
    });
    stageTexts.push(labelNote);
    ty = round1(ty + labelFit.h + gap);
    if (subFit) {
      stageTexts.push(textNote({
        id: `vc-stage-${stage.id}-sub`, content: stage.sub!, anchor: 'middle',
        fontSize: size - NODE_TEXT_LAYOUT.subSizeDelta, weight: 400, color: st.text,
        at: { x: cx, y: round1(ty + subFit.h / 2) },
      }));
    }
    // 六边形按格局部坐标烘进嵌套 svg(rect 与 viewBox 1:1 → 不缩放不偏位)
    const localD = cell.points.map((p, k) => `${k === 0 ? 'M' : 'L'} ${fmt(p.x - cell.rect.x)} ${fmt(p.y - cell.rect.y)}`).join(' ') + ' Z';
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${round1(rect.w)} ${round1(rect.h)}" width="${round1(rect.w)}" height="${round1(rect.h)}">`
      + `<path d="${localD}" fill="${st.fill}" stroke="${st.stroke}" stroke-width="${st.strokeWidth}" stroke-linejoin="round" data-shape="chevron"/>`
      + '</svg>';
    embeds.push({
      id: `vc-chevron-${stage.id}`,
      rect,
      asset: embedAsset(markup, { name: `vc-chevron-${stage.id}` }),
    });
    stagePlans.push({ id: stage.id, index: ci, rect, points, labelBox });
  });

  // ⑧ 卡片列: 宽 = 所属阶段格宽(同列同宽、左缘对齐), 自上而下排
  const nodes: SceneNode[] = [];
  const cardsPlan: Record<string, Rect> = {};
  const columns: ValueChainColumnPlan[] = [];
  let cardBottom = -Infinity;
  stages.forEach((stage, si) => {
    const stageRect = stagePlans[si].rect;
    const prepared = cardsByCol[si];
    const cardIdsForCol: string[] = [];
    let cy = round1(originY + chevron.height + knobs.rowGap);
    for (const card of prepared) {
      const rect: Rect = { x: stageRect.x, y: round1(cy), w: stageRect.w, h: round1(card.h) };
      cardsPlan[card.spec.id] = rect;
      cardIdsForCol.push(card.spec.id);
      nodes.push({
        id: card.spec.id, rect, label: card.spec.label,
        ...(card.spec.sub !== undefined ? { sub: card.spec.sub } : {}),
        ...(card.spec.tone !== undefined ? { tone: card.spec.tone } : {}),
        ...(card.spec.variant !== undefined ? { variant: card.spec.variant } : {}),
      });
      cardBottom = Math.max(cardBottom, rect.y + rect.h);
      cy = round1(cy + card.h + knobs.cardGap);
    }
    columns.push({ stage: stage.id, x: stageRect.x, w: stageRect.w, cardIds: cardIdsForCol });
  });
  const contentBottom = round1(Number.isFinite(cardBottom) ? Math.max(cardBottom, originY + chevron.height) : originY + chevron.height);

  // ⑨ 页脚 + 画布高
  let canvasH: number;
  if (footerEntries.length) {
    const rects: Rect[] = [];
    let fy = round1(contentBottom + BORDER_CLEARANCE);
    for (const { entry, fit } of footerEntries) {
      const note = noteAt(entry, `vc-chrome-footer-${entry.index ?? 0}`, knobs.margin, fy, fit.h);
      footerNotes.push(note);
      rects.push(note.rect);
      fy += fit.h + HEADING_LAYOUT.rowGap;
    }
    footerRect = bounds(rects)!;
    const footerBottom = Math.max(...rects.map((r) => r.y + r.h));
    canvasH = round1(footerBottom + knobs.margin);
  } else {
    canvasH = round1(contentBottom + knobs.margin);
  }

  const texts: SceneText[] = [...headerNotes, ...stageTexts, ...footerNotes];
  const scene: Scene = {
    width: canvasW,
    height: canvasH,
    nodes,
    edges: [],
    labels: [],
    texts,
    groups: [],
    embeds,
  };

  const plan: ValueChainPlan = {
    stages: stagePlans,
    cards: cardsPlan,
    columns,
    chevronRow: {
      x: round1(originX), y: round1(originY),
      w: round1(chevron.width), h: round1(chevron.height),
    },
    width: canvasW,
    height: canvasH,
    maxWidth,
  };
  if (entries.length > 0) {
    plan.chrome = {
      texts: [...headerNotes, ...footerNotes],
      headerRect,
      footerRect,
    };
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
