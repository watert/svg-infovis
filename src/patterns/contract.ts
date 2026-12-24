// =====================================================================
// patterns/contract · 视觉模式 Builder 的共享契约(0.4.0 起经 `./patterns` 公开, 不进 barrel)
//
// 由来(issue 7, 路线见 docs/visual-patterns-roadmap.md): 常见非数据驱动的逻辑结构图反复手写
// 同一段"声明式数据 → 几何 → Scene"胶水。本目录收口这类场景级 Builder, 统一吐
// `{ scene, options, plan }` —— 产物仍是标准 Scene + ExportOptions + plan, 作者可覆写样式 /
// 追加自定义边 / 用 plan 坐标二次叠加, **不是黑盒模板**。
//
// 边界(0.4.0 起经 `./patterns` 公开):
//   · 仅内部相对 import; **不进 src/index.ts barrel**; 公开面只经单聚合入口 `./patterns`(实现文件不单独进 exports)
//   · 不改 routeOrthogonal / audit 门禁 / 默认值, 不新增诊断码
//   · 零运行时依赖, 字节确定(禁时间 / 随机源, 坐标统一 round1)
// =====================================================================

import { ShapeInputError, assertFiniteNumber, assertOneOf } from '../guard.js';
import { THEMES, type Theme } from '../theme.js';
import type { AuditLevel } from '../knives/thresholds.js';
import type { ExportOptions } from '../export.js';
import type { Scene } from '../knives/audit.js';

/** 共享页眉 / 页脚 / 版式预算槽: 各 Builder 的入参都摊平继承它(调用处 `{ ...业务字段, ...chrome }`) */
export type DiagramChrome = {
  /** 页眉主标题(声明了 sub / footer 时必填非空; 可含 `\n`, 宽取最宽行) */
  title?: string;
  /** 页眉副标题(可选非空) */
  sub?: string;
  /** 页脚注记: 单串 = 一条, 数组 = 逐条自上而下; 每条非空 */
  footer?: string | readonly string[];
  /** 主题(缺省 THEMES.light; 语义槽 tone 由它取色) */
  theme?: Theme;
  /** 根宽预算(px, 缺省 900); 自然画布宽超出它 → 当场抛并点名需要多少 px */
  maxWidth?: number;
  /** 审计档位(缺省 `'showcase'`; 决定 nodeFit 内边距 / 门禁口径) */
  level?: AuditLevel;
};

/**
 * 场景级 Builder 的统一返回面: 场景本体 + 配套出口参数 + 全部几何读数。
 * `plan` 是二次叠加的入口(自定义边 / 旁注 / 追加节点), 作者不必回头拆 scene。
 */
export type BuiltDiagram<TPlan> = {
  scene: Scene;
  options: ExportOptions;
  plan: TPlan;
};

/** 视觉模式层共享缺省 —— 只在这里声明一次(不复制 core 的 PANELS_DEFAULTS / nodeFit 缺省) */
export const PATTERNS_DEFAULTS = {
  maxWidth: 900,
  level: 'showcase' as const,
  /** 出口 fit 缺省: 与既有模板同档(20 边距 / 1 出血), 作者传 `fit: false` 可关 */
  fit: { padding: 20, bleed: 1 },
  /** 画布外侧留白(px) */
  margin: 24,
} as const;

/** `readDiagramChrome` 的规范化形: 页眉 / 页脚文案与 footer 数组(落位由各 Builder 推导) */
export type ResolvedChrome = {
  title: string;
  sub: string | null;
  footers: string[];
};

/** 读 `DiagramChrome` 三个文案槽: 全缺省 = null(不生成 chrome 文本); 坏输入当场抛 ShapeInputError */
export function readDiagramChrome(spec: DiagramChrome, shape: string): ResolvedChrome | null {
  const rawTitle = spec.title;
  const rawSub = spec.sub;
  const rawFooter = spec.footer;
  if (rawTitle === undefined && rawSub === undefined && rawFooter === undefined) return null;
  if (typeof rawTitle !== 'string' || rawTitle.length === 0) {
    throw new ShapeInputError(
      shape, 'title',
      typeof rawTitle === 'string' ? '是空串' : (rawTitle === undefined ? '缺失' : `不是字符串(${typeof rawTitle})`),
      '声明了 sub / footer 就要给非空 title(页眉带由 title 撑起); 不要页眉 / 页脚就都别给',
    );
  }
  if (rawSub !== undefined && (typeof rawSub !== 'string' || rawSub.length === 0)) {
    throw new ShapeInputError(
      shape, 'sub', typeof rawSub === 'string' ? '是空串' : `不是字符串(${typeof rawSub})`,
      'sub 是可选的副标题; 不要就别给, 给了就得是非空文案',
    );
  }
  let footers: string[] = [];
  if (rawFooter !== undefined) {
    if (typeof rawFooter === 'string') {
      if (rawFooter.length === 0) {
        throw new ShapeInputError(shape, 'footer', '是空串', 'footer 是可选的注记; 空串没有可上屏的字, 不要就删掉');
      }
      footers = [rawFooter];
    } else if (Array.isArray(rawFooter)) {
      if (rawFooter.length === 0) {
        throw new ShapeInputError(shape, 'footer', '是空数组', 'footer 数组 = 逐条注记; 至少一条, 不要就删掉 footer');
      }
      footers = rawFooter.map((f, i) => {
        if (typeof f !== 'string' || f.length === 0) {
          throw new ShapeInputError(
            shape, `footer[${i}]`, typeof f === 'string' ? '是空串' : `不是字符串(${typeof f})`,
            'footer 数组每一条都是一个 SceneText; 每条都要非空文案',
          );
        }
        return f;
      });
    } else {
      throw new ShapeInputError(
        shape, 'footer', `不是字符串也不是字符串数组(${typeof rawFooter})`,
        'footer 给单串 = 一条注记, 给 string[] = 逐条自上而下排',
      );
    }
  }
  return { title: rawTitle, sub: typeof rawSub === 'string' ? rawSub : null, footers };
}

/** 共享版式槽的解析与守卫(level / theme / maxWidth): 缺省回落 PATTERNS_DEFAULTS, 坏值当场抛 */
export function resolvePatternBase(spec: DiagramChrome, shape: string): {
  level: AuditLevel; theme: Theme; maxWidth: number;
} {
  const level = spec.level ?? PATTERNS_DEFAULTS.level;
  assertOneOf(shape, 'level', level, ['standard', 'showcase']);
  const maxWidth = spec.maxWidth ?? PATTERNS_DEFAULTS.maxWidth;
  assertFiniteNumber(shape, 'maxWidth', maxWidth, '根宽预算是正数; 宽度是尺寸不是增量');
  if (!(maxWidth > 0)) {
    throw new ShapeInputError(shape, 'maxWidth', `≤ 0(${maxWidth})`, '根宽预算是正数; 宽度是尺寸不是增量');
  }
  const theme = spec.theme ?? THEMES.light;
  return { level, theme, maxWidth };
}
