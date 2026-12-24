// =====================================================================
// patterns/chevron · 箭形价值链的纯几何原语(0.4.0 起经 `./patterns` 公开, 不进 barrel)
//
// 一个箭形格 = 六边形多边形(左凹口 + 右尖端), 文字槽仍是矩形; 宽度由 `nodeFit` 反算,
// 不手写估宽算法(与 label_fit / 卡片盒同一把尺子)。本文件只算几何与读数, 不碰 Scene / 主题:
//   · `chevronRowGeometry(stages, opts)` → 每格 6 个折点 + 矩形 + 文字槽(单行/多行都按 nodeFit)
//   · `chevronRowWidth` 同款反算只在 `chevronRowGeometry` 里一处(不另立估宽公式)
// 几何约定(全 y-down): 格 i 的矩形 `rect = { x, y, w, h }`; 多边形点序:
//   (x, y) → (x+w-tip, y) → (x+w, y+h/2) → (x+w-tip, y+h) → (x, y+h) → (x+tip, y+h/2)
// 文字槽落在 [x+tip, x+w-tip] 的交集里 —— 与多边形任意 y 的水平截面都留有 pad 余量。
// =====================================================================

import { ShapeInputError, assertFiniteNumber, assertOneOf, resolveKnobs } from '../guard.js';
import { type Pt, type Rect, round1 } from '../geometry/vec.js';
import { nodeFit } from '../knives/fit.js';
import type { AuditLevel } from '../knives/thresholds.js';
import type { Tone, Variant } from '../theme.js';

/** 箭形行缺省(唯一一份; 守卫提示引用这里, 不抄字面量) */
export const CHEVRON_LAYOUT = {
  /** 相邻箭形格之间的缝(px; 也是同排子卡片列间的横向缝 —— 需 ≥ showcase nodeGap 12) */
  gap: 16,
  /** 右尖端 / 左凹口的水平深度(px) */
  tip: 16,
  /** 文字槽外额外左右留白(px; 在 tip 之外) */
  padX: 6,
  /** 文字槽外额外上下留白(px) */
  padY: 4,
  /** 单格最小宽(px; 版式下限, 不够时按文字 nodeFit 顶开) */
  minWidth: 120,
  /** 单格最小高(px) */
  minHeight: 56,
} as const;

/** 阶段声明(纯几何只需要 id / label / sub; tone / variant 留给 Builder 取色) */
export type ChevronStage = {
  id: string;
  label: string;
  sub?: string;
  tone?: Tone;
  variant?: Variant;
};

export type ChevronLayoutOptions = {
  gap?: number;
  tip?: number;
  padX?: number;
  padY?: number;
  minWidth?: number;
  minHeight?: number;
  /** 审计档位(决定 nodeFit 的内边距档; 缺省 showcase) */
  level?: AuditLevel;
  /** 逐格宽下限(px; 如挂列子卡片时按列宽顶开, 长度必须 = stages.length) */
  minWidths?: readonly number[];
};

export type ChevronCell = {
  id: string;
  index: number;
  /** 格的外接矩形(六边形顶点/尖端都在它的边或中线上) */
  rect: Rect;
  /** 六边形多边形顶点(顺时针, 6 点, 已 round1) */
  points: Pt[];
  /** 文字槽(居中在格内; 宽高来自 nodeFit) */
  labelBox: Rect;
  label: string;
  sub?: string;
};

export type ChevronRowGeometry = {
  cells: ChevronCell[];
  /** 整行外接矩形(原点在 0,0) */
  row: Rect;
  width: number;
  height: number;
  gap: number;
  tip: number;
};

/** 规范形状: 六边形 6 点 */
const polygonFor = (rect: Rect, tip: number): Pt[] => {
  const { x, y, w, h } = rect;
  return [
    { x: round1(x), y: round1(y) },
    { x: round1(x + w - tip), y: round1(y) },
    { x: round1(x + w), y: round1(y + h / 2) },
    { x: round1(x + w - tip), y: round1(y + h) },
    { x: round1(x), y: round1(y + h) },
    { x: round1(x + tip), y: round1(y + h / 2) },
  ];
};

/**
 * 箭形行几何: 声明式阶段(顺序即链序)→ 每格六边形 / 矩形 / 文字槽 + 整行读数。
 *
 * 尺寸口径: 每格宽 = max(minWidth, 逐格 minWidths[i], `nodeFit` 宽 + 2×(tip+padX)); 整行统一高 =
 * max(minHeight, 所有阶段 `nodeFit` 高 + 2×padY)。同一份输入逐字节同输出; 坏输入当场抛。
 */
export function chevronRowGeometry(stages: readonly ChevronStage[], opts: ChevronLayoutOptions = {}): ChevronRowGeometry {
  if (!Array.isArray(stages) || stages.length === 0) {
    throw new ShapeInputError('chevronRowGeometry', 'stages', '是空数组', '至少一个阶段; 箭形链按数组序从左到右排');
  }
  const level: AuditLevel = opts.level ?? 'showcase';
  assertOneOf('chevronRowGeometry', 'level', level, ['standard', 'showcase']);
  const knobs = resolveKnobs('chevronRowGeometry', CHEVRON_LAYOUT, opts);
  if (opts.minWidths !== undefined) {
    if (!Array.isArray(opts.minWidths) || opts.minWidths.length !== stages.length) {
      throw new ShapeInputError(
        'chevronRowGeometry', 'minWidths',
        `长度与 stages 不一致(拿到 ${Array.isArray(opts.minWidths) ? opts.minWidths.length : typeof opts.minWidths})`,
        'minWidths 逐格给宽下限, 长度必须 = stages.length',
      );
    }
    opts.minWidths.forEach((w, i) => {
      assertFiniteNumber('chevronRowGeometry', `minWidths[${i}]`, w, '宽下限是尺寸不是增量');
      if (w < 0) throw new ShapeInputError('chevronRowGeometry', `minWidths[${i}]`, `为负(${w})`, '宽下限是尺寸不是增量; 传非负数');
    });
  }

  // ① 逐格 nodeFit: 宽 = 文字块宽 + 两侧尖口/留白; 高取所有格 max(与 panel 同行统一高同口径)
  const seen = new Set<string>();
  const fits = stages.map((stage, i) => {
    if (!stage || typeof stage !== 'object') {
      throw new ShapeInputError('chevronRowGeometry', `stages[${i}]`, '不是对象', '每个阶段给 { id, label, sub?, tone?, variant? }');
    }
    if (typeof stage.id !== 'string' || stage.id.length === 0) {
      throw new ShapeInputError('chevronRowGeometry', `stages[${i}].id`, '缺失或空串', '阶段 id 用于 plan 读数与 SceneText id, 必须唯一非空');
    }
    if (seen.has(stage.id)) {
      throw new ShapeInputError('chevronRowGeometry', `stages[${i}].id`, `与前面的阶段重名(${stage.id})`, '阶段 id 必须唯一');
    }
    seen.add(stage.id);
    if (typeof stage.label !== 'string' || stage.label.length === 0) {
      throw new ShapeInputError('chevronRowGeometry', `stages[${i}].label`, '缺失或空串', '阶段要有可读主标签; 空标签会上屏一块空白');
    }
    if (stage.sub !== undefined && (typeof stage.sub !== 'string' || stage.sub.length === 0)) {
      throw new ShapeInputError('chevronRowGeometry', `stages[${i}].sub`, typeof stage.sub === 'string' ? '是空串' : `不是字符串(${typeof stage.sub})`, '次标签是可选的; 不要就别给, 给了就得是非空文案');
    }
    const fit = nodeFit({ label: stage.label, sub: stage.sub, level });
    const floor = opts.minWidths?.[i] ?? 0;
    const w = Math.ceil(Math.max(knobs.minWidth, floor, fit.w + 2 * (knobs.tip + knobs.padX)));
    const hNeed = Math.ceil(Math.max(knobs.minHeight, fit.h + 2 * knobs.padY));
    return { stage, fit, w, hNeed };
  });
  const height = Math.max(...fits.map((f) => f.hNeed));

  // ② 落位: x 从 0 起按 (格宽 + gap) 累加; 每格文字槽居中
  const cells: ChevronCell[] = [];
  let cursor = 0;
  fits.forEach((f, i) => {
    const rect: Rect = { x: round1(cursor), y: 0, w: round1(f.w), h: round1(height) };
    const labelBox: Rect = {
      x: round1(rect.x + rect.w / 2 - f.fit.w / 2),
      y: round1(rect.y + rect.h / 2 - f.fit.h / 2),
      w: round1(f.fit.w),
      h: round1(f.fit.h),
    };
    cells.push({
      id: f.stage.id, index: i, rect, points: polygonFor(rect, knobs.tip), labelBox,
      label: f.stage.label,
      ...(f.stage.sub !== undefined ? { sub: f.stage.sub } : {}),
    });
    cursor += rect.w + knobs.gap;
  });
  const width = round1(cursor - knobs.gap);
  return {
    cells,
    row: { x: 0, y: 0, w: width, h: round1(height) },
    width,
    height: round1(height),
    gap: knobs.gap,
    tip: knobs.tip,
  };
}
