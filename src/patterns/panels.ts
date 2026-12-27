// =====================================================================
// patterns/panels · buildPanelsScene(0.4.0 起经 `./patterns` 公开): 声明式卡片墙 Spec → BuiltDiagram
//
// 由来(issue 7): `templates/panels.ts` 把 `layoutPanels` 的 plan 手写成 nodes / groups /
// texts / 内边 routeOrthogonal / 跨栏边 routeCorridor, 胶水 100+ 行且几乎每个双栏图都长一样。
// 本 Builder 把那段收成一层**薄封装**:
//   · 节点 = plan.cards + 作者声明的语义槽(tone / variant)
//   · 组框 = plan.frames + plan.panels[].labelRect / members(标题文案取面板声明)
//   · 页眉 / 页脚 = plan.chrome.texts(由 layoutPanels 推导落位)
//   · 内边 = 作者显式 from / to / 端口 + 可选 via → 喂 routeOrthogonal
//   · 跨栏边 = 作者显式分组 `{ corridor, edges }` → 喂 routeCorridor(同走廊共用 lane 分配)
// 只做映射, **不猜拓扑**: 不自动连边 / 不选走廊 / 不自动避障; 所有几何读数仍留在 `plan` 里,
// 作者可拿它追加自定义边 / 旁注或覆写 options 里的样式表。
//
// 边界: 不改 routeOrthogonal / routeCorridor / layoutPanels 行为, 不新增门禁码; 本文件不进
// `src/index.ts` barrel(公开面只有单聚合入口 `./patterns`, 见 docs/visual-patterns-roadmap.md)。
// =====================================================================

import { ShapeInputError, assertFiniteNumber, assertOneOf } from '../guard.js';
import { TONES, type Tone, type Variant } from '../theme.js';
import type { ExportOptions } from '../export.js';
import type { Scene, SceneEdge, SceneGroup, SceneLabel, SceneNode } from '../knives/audit.js';
import {
  layoutPanels,
  type PanelCardSpec, type PanelColumnSpec, type PanelsPlan, type PanelsSpec,
} from '../knives/panels.js';
import { routeCorridor, type CorridorEdgeSpec } from '../knives/corridor.js';
import { routeOrthogonal } from '../knives/route.js';
import type { PanelCorridor } from '../knives/panels.js';
import { edgeLabel } from '../shapes/edge.js';
import type { GroupIcon } from '../shapes/icon.js';
import { type Side, type PortRef } from '../geometry/port.js';
import type { Pt } from '../geometry/vec.js';
import {
  PATTERNS_DEFAULTS, readDiagramChrome, resolvePatternBase,
  type BuiltDiagram, type DiagramChrome,
} from './contract.js';

// --- 契约类型 -----------------------------------------------------------

/** 卡片声明 = 布局器的 PanelCardSpec + 作者给 SceneNode 的语义槽(tone / variant) */
export type PatternPanelCardSpec = PanelCardSpec & { tone?: Tone; variant?: Variant };

/** 一行: 只写本行有卡的栏(同 `PanelRowSpec`) */
export type PatternPanelRowSpec = { id?: string; cards: readonly PatternPanelCardSpec[] };

/** 一个面板声明: 栏 / 行同 `PanelSpec`, 另可给组框语义色 `tone`(缺省 `'slate'`) */
export type PatternPanelSpec = {
  id: string;
  label?: string;
  frame?: 'declared';
  tone?: Tone;
  /** 面板标题左端图标(参与 `layoutPanels` 顶距计算并透传进 `SceneGroup.icon`) */
  icon?: GroupIcon;
  columns: readonly PanelColumnSpec[];
  rows: readonly PatternPanelRowSpec[];
};

/** 端口: 面名字符串(`'bottom'` = 面中点)或完整 PortRef(可带比例 `t` / 绝对 `at`) */
export type PanelPortSpec = Side | PortRef;

/** 面板内边(显式声明): 折点由 routeOrthogonal 算, 可选 `via` 是作者的中间折点 */
export type PanelInnerEdgeSpec = {
  id: string;
  from: string;
  to: string;
  fromPort: PanelPortSpec;
  toPort: PanelPortSpec;
  via?: readonly Pt[];
  label?: string;
  tone?: Tone;
  dash?: string;
};

/** 目标走廊选择器: 按 scope + 两侧 id 从 `plan.corridors` 里取唯一一条 */
export type PanelCorridorRef = {
  scope: 'panel' | 'column';
  from: string;
  to: string;
  /** `scope:'column'` 时必填(同一栏 id 在多个面板里会重名) */
  panel?: string;
};

/** 同一目标走廊上的一组跨栏边(同组共用一次 routeCorridor 的 lane / 端口错开分配) */
export type PanelCrossEdgeGroupSpec = {
  corridor: PanelCorridorRef;
  edges: readonly CorridorEdgeSpec[];
};

/**
 * buildPanelsScene 入参: 版式旋钮同 `PanelsSpec`(maxWidth / level / exit fit 与 chrome 文案
 * 来自共享 `DiagramChrome`), 边全由作者显式声明。
 */
export type PanelsSceneSpec = DiagramChrome & {
  panels: readonly PatternPanelSpec[];
  margin?: number;
  panelPad?: number;
  panelGap?: number;
  colGap?: number;
  rowGap?: number;
  minCardW?: number;
  minCardH?: number;
  /** 面板内边(按声明序落位; 布局器不自动路由) */
  innerEdges?: readonly PanelInnerEdgeSpec[];
  /** 跨栏边(按目标走廊分组; 每组走一次 routeCorridor) */
  crossEdges?: readonly PanelCrossEdgeGroupSpec[];
  /** 样式覆盖表: 最终进 `options`(作者覆写永远优先) */
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
  edgeStyles?: ExportOptions['edgeStyles'];
  /** 出口 `fit`(缺省 `{ padding: 20, bleed: 1 }`; 传 `false` 关闭) */
  fit?: ExportOptions['fit'];
};

// --- 常量与守卫 ---------------------------------------------------------

const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];
const VARIANTS: readonly Variant[] = ['outline', 'tint', 'solid'];

const readSide = (v: unknown, field: string): Side => {
  if (typeof v !== 'string' || !(SIDES as readonly string[]).includes(v)) {
    throw new ShapeInputError(
      'buildPanelsScene', field, `不在词表里(拿到 ${typeof v === 'string' ? `"${v}"` : typeof v})`,
      `端口面只认 ${SIDES.join(' / ')}`,
    );
  }
  return v as Side;
};

const readPort = (v: unknown, field: string): PortRef => {
  if (typeof v === 'string') return { side: readSide(v, field) };
  if (v === null || typeof v !== 'object' || Array.isArray(v)) {
    throw new ShapeInputError(
      'buildPanelsScene', field, `既不是面名也不是端口对象(${v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v})`,
      "端口写面名字符串('bottom' / 'top' ...)或 { side, t? | at? }",
    );
  }
  const p = v as { side?: unknown; t?: unknown; at?: unknown };
  const side = readSide(p.side, `${field}.side`);
  const out: PortRef = { side };
  if (p.t !== undefined) {
    assertFiniteNumber('buildPanelsScene', `${field}.t`, p.t, '端口比例 t 是 0..1 的数');
    out.t = p.t as number;
  }
  if (p.at !== undefined) {
    assertFiniteNumber('buildPanelsScene', `${field}.at`, p.at, '端口绝对坐标 at 是有限数');
    out.at = p.at as number;
  }
  if (out.t !== undefined && out.at !== undefined) {
    throw new ShapeInputError('buildPanelsScene', field, '同时给了 t 与 at', '端口取点二选一: 比例 t 或绝对 at; 优先用 t 防盒高变化后漂移');
  }
  return out;
};

const failDiagnostics = (where: string, raw: Array<{ code: string; message: string; supportedFixes: string[] }>): ShapeInputError => {
  const text = raw.map((d) => `[${d.code}] ${d.message} —— 修法: ${d.supportedFixes.join(' / ')}`).join('\n');
  return new ShapeInputError('buildPanelsScene', where, text, '按诊断的 supportedFixes 调版式旋钮 / 文案 / 边声明后重建');
};

// --- 主入口 -------------------------------------------------------------

/**
 * 多栏卡片墙场景 Builder: 声明式面板 / 栏 / 行卡片 + 可选 chrome + 显式边声明 →
 * `{ scene, options, plan }`。`plan` 就是 `layoutPanels` 的完整读数(含 cards / frames / panels /
 * corridors / chrome), 供二次叠加。
 *
 * 坏输入一律当场抛 `ShapeInputError`: 宽度超预算(转写 layoutPanels 的 supportedFixes)、
 * chrome 形状错、端口面不在词表、未知卡片 / 未知走廊、routeCorridor 空间不足等。
 */
export function buildPanelsScene(spec: PanelsSceneSpec): BuiltDiagram<PanelsPlan> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new ShapeInputError('buildPanelsScene', 'spec', '不是对象', '入参是 { panels, ...chrome, innerEdges?, crossEdges? }');
  }
  const { level, theme, maxWidth } = resolvePatternBase(spec, 'buildPanelsScene');
  const chrome = readDiagramChrome(spec, 'buildPanelsScene');

  const layoutSpec: PanelsSpec = {
    panels: spec.panels,
    maxWidth,
    level,
    ...(spec.margin !== undefined ? { margin: spec.margin } : {}),
    ...(spec.panelPad !== undefined ? { panelPad: spec.panelPad } : {}),
    ...(spec.panelGap !== undefined ? { panelGap: spec.panelGap } : {}),
    ...(spec.colGap !== undefined ? { colGap: spec.colGap } : {}),
    ...(spec.rowGap !== undefined ? { rowGap: spec.rowGap } : {}),
    ...(spec.minCardW !== undefined ? { minCardW: spec.minCardW } : {}),
    ...(spec.minCardH !== undefined ? { minCardH: spec.minCardH } : {}),
    ...(chrome ? {
      chrome: {
        title: chrome.title,
        ...(chrome.sub !== null ? { sub: chrome.sub } : {}),
        ...(chrome.footers.length ? { footer: chrome.footers } : {}),
      },
    } : {}),
  };

  // ① 布局: 盒 / 框 / 列宽 / 行高 / 走廊 / chrome 全由 core 推导(超预算转结构化诊断)
  const laid = layoutPanels(layoutSpec);
  if (!laid.ok) throw failDiagnostics('panels', laid.diagnostics);
  const plan = laid.plan;

  // ② 节点: plan.cards + 作者的语义槽(tone / variant)
  const nodes: SceneNode[] = [];
  for (const p of spec.panels) {
    for (const row of p.rows) {
      for (const c of row.cards) {
        const rect = plan.cards[c.id];
        if (!rect) {
          throw new ShapeInputError(
            'buildPanelsScene', `panels[${p.id}].cards[${c.id}]`, '布局读数里找不到这张卡',
            '卡片 id 必须唯一且非空(布局器按 id 回填 plan.cards)',
          );
        }
        if (c.tone !== undefined) assertOneOf('buildPanelsScene', `card.${c.id}.tone`, c.tone, TONES);
        if (c.variant !== undefined) assertOneOf('buildPanelsScene', `card.${c.id}.variant`, c.variant, VARIANTS);
        nodes.push({
          id: c.id, rect, label: c.label, sub: c.sub, tone: c.tone, variant: c.variant,
          ...(c.icon !== undefined ? { icon: c.icon } : {}),
        });
      }
    }
  }

  // ③ 组框: plan.frames + plan.panels[].labelRect / members(标题文案取面板声明, 不是 Rect)
  const panelSpecById = new Map(spec.panels.map((p) => [p.id, p]));
  const groups: SceneGroup[] = plan.panels.map((p) => {
    const ps = panelSpecById.get(p.id);
    if (ps?.tone !== undefined) assertOneOf('buildPanelsScene', `panel.${p.id}.tone`, ps.tone, TONES);
    return {
      id: p.id,
      rect: p.rect,
      ...(p.frame === 'declared' ? { frame: 'declared' as const } : {}),
      ...(ps?.label !== undefined ? { label: ps.label } : {}),
      ...(p.labelRect ? { labelRect: p.labelRect } : {}),
      ...(ps?.icon !== undefined ? { icon: ps.icon } : {}),
      contains: p.members,
      tone: ps?.tone ?? ('slate' as const),
    };
  });

  // ④ 边: 内边 routeOrthogonal(显式端口 / via) → 跨栏边 routeCorridor(显式走廊分组)
  const edges: SceneEdge[] = [];
  const labels: SceneLabel[] = [];
  const generatedEdgeStyles: Record<string, { dash?: string }> = {};
  const edgeIds = new Set<string>();
  const claimEdgeId = (id: unknown, where: string): string => {
    if (typeof id !== 'string' || id.length === 0) {
      throw new ShapeInputError('buildPanelsScene', `${where}.id`, '缺失或空串', '边 id 是 scene.edges / edgeStyles 的键, 全图唯一');
    }
    if (edgeIds.has(id)) {
      throw new ShapeInputError('buildPanelsScene', `${where}.id`, `与前面的边重名(${id})`, '边 id 全图唯一');
    }
    edgeIds.add(id);
    return id;
  };

  (spec.innerEdges ?? []).forEach((e, i) => {
    const where = `innerEdges[${i}]`;
    const id = claimEdgeId(e?.id, where);
    const fromRect = plan.cards[e.from];
    const toRect = plan.cards[e.to];
    if (!fromRect) {
      throw new ShapeInputError('buildPanelsScene', `${where}.from`, `不是 plan.cards 里的卡片(${String(e.from)})`, 'from 必须是本图已声明的卡片 id');
    }
    if (!toRect) {
      throw new ShapeInputError('buildPanelsScene', `${where}.to`, `不是 plan.cards 里的卡片(${String(e.to)})`, 'to 必须是本图已声明的卡片 id');
    }
    const fromPort = readPort(e.fromPort, `${where}.fromPort`);
    const toPort = readPort(e.toPort, `${where}.toPort`);
    if (e.via !== undefined && !Array.isArray(e.via)) {
      throw new ShapeInputError('buildPanelsScene', `${where}.via`, '不是折点数组', 'via 是中间折点 Pt[]; 不给就按端口与腰线自动路由');
    }
    const r = routeOrthogonal({
      from: fromRect, fromPort, to: toRect, toPort,
      ...(e.via !== undefined ? { via: [...e.via] } : {}),
    });
    edges.push({ id, from: e.from, to: e.to, points: r.points, ...(e.tone !== undefined ? { tone: e.tone } : {}) });
    if (e.dash !== undefined) generatedEdgeStyles[id] = { ...generatedEdgeStyles[id], dash: e.dash };
    if (e.label !== undefined) {
      if (typeof e.label !== 'string' || e.label.length === 0) {
        throw new ShapeInputError('buildPanelsScene', `${where}.label`, '是空串', '边标签要么别给, 要么给非空文案');
      }
      labels.push(edgeLabel({ id, points: r.points, tone: e.tone }, e.label));
    }
  });

  (spec.crossEdges ?? []).forEach((group, gi) => {
    const where = `crossEdges[${gi}]`;
    const key = group?.corridor;
    if (!key || typeof key !== 'object') {
      throw new ShapeInputError('buildPanelsScene', `${where}.corridor`, '缺失', '每组跨栏边要显式声明目标走廊 { scope, from, to, panel? }');
    }
    assertOneOf('buildPanelsScene', `${where}.corridor.scope`, key.scope, ['panel', 'column']);
    if (key.scope === 'column' && (typeof key.panel !== 'string' || key.panel.length === 0)) {
      throw new ShapeInputError('buildPanelsScene', `${where}.corridor.panel`, '缺失', "scope:'column' 时要给 panel(同一栏 id 在多个面板里会重名)");
    }
    const candidates = plan.corridors.filter((c) => (
      c.scope === key.scope && c.from === key.from && c.to === key.to
      && (key.scope === 'panel' ? true : c.panel === key.panel)
    ));
    const describeCorridors = (): string => plan.corridors
      .map((c) => `${c.scope}:${c.panel ?? '-'}:${c.from}->${c.to}`)
      .join(' / ');
    if (candidates.length === 0) {
      throw new ShapeInputError(
        'buildPanelsScene', `${where}.corridor`, `plan.corridors 里找不到 ${key.scope}:${key.panel ?? '-'}:${key.from}->${key.to}`,
        `可用走廊: ${describeCorridors() || '(无)'}`,
      );
    }
    if (candidates.length > 1) {
      throw new ShapeInputError(
        'buildPanelsScene', `${where}.corridor`, `匹配到 ${candidates.length} 条走廊(${describeCorridors()})`,
        "selector 写细一点: scope:'column' 要给 panel; 不要靠第一条猜",
      );
    }
    const corridor: PanelCorridor = candidates[0];
    const edgeSpecs = group.edges;
    if (!Array.isArray(edgeSpecs)) {
      throw new ShapeInputError('buildPanelsScene', `${where}.edges`, '不是数组', 'edges 是 CorridorEdgeSpec[]; 可以为空数组');
    }
    for (let ei = 0; ei < edgeSpecs.length; ei++) claimEdgeId(edgeSpecs[ei]?.id, `${where}.edges[${ei}]`);
    const routed = routeCorridor({ corridor, cards: plan.cards, edges: edgeSpecs, level });
    if (!routed.ok) throw failDiagnostics(`${where}.edges`, routed.diagnostics);
    for (const r of routed.plan.routes) {
      edges.push({
        id: r.id, from: r.from, to: r.to, points: r.points,
        ...(r.tone !== undefined ? { tone: r.tone } : {}),
      });
      if (r.dash !== undefined) generatedEdgeStyles[r.id] = { ...generatedEdgeStyles[r.id], dash: r.dash };
    }
    labels.push(...routed.plan.labels);
  });

  // ⑤ 出口: 默认 theme / fit / 样式表 + 作者覆盖(覆盖表永远赢)
  const hasGenerated = Object.keys(generatedEdgeStyles).length > 0;
  const edgeStyles = hasGenerated
    ? { ...generatedEdgeStyles, ...spec.edgeStyles }
    : spec.edgeStyles;
  const options: ExportOptions = {
    level,
    theme,
    fit: spec.fit === undefined ? { ...PATTERNS_DEFAULTS.fit } : spec.fit,
    ...(spec.title !== undefined ? { title: spec.title } : {}),
    ...(edgeStyles ? { edgeStyles } : {}),
    ...(spec.groupStyles !== undefined ? { groupStyles: spec.groupStyles } : {}),
    ...(spec.nodeStyles !== undefined ? { nodeStyles: spec.nodeStyles } : {}),
  };

  const scene: Scene = {
    width: plan.width,
    height: plan.height,
    nodes,
    edges,
    labels,
    texts: plan.chrome?.texts ?? [],
    groups,
  };
  return { scene, options, plan };
}
