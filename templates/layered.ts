// =====================================================================
// templates/layered · 分层架构模板薄壳(261224 Phase 4 起委托 `./patterns` 的 `buildLayeredScene`)
//
// 骨架几何真身已收口进 `src/patterns/layered.ts`(包外走 `@watert/svg-infovis/patterns` 的
// `buildLayeredScene`, 吐标准 `{ scene, options, plan }`)。本文件只保留旧模板兼容面:
//   · 原导出的类型名与 `LAYERED_DEFAULTS` 名称不变
//   · `buildLayered` 返回 `{ scene, opts, plan }`(旧 `opts` 字段名 + 旧 `LayeredPlan` 键集)
//   · `title` 只进 `opts.title` 作 `aria-label` 不画 `SceneText` 页眉 —— 与迁移前产物逐字节一致
//   · `emitLayered` / `DEMO_LAYERED` 演示与落盘逻辑原样保留
// =====================================================================

import { writeFileSync } from 'node:fs';
import type { Scene } from '../src/scene.js';
import type { Theme } from '../src/theme.js';
import { THEMES } from '../src/theme.js';
import type { AuditLevel } from '../src/knives/thresholds.js';
import type { Rect, Pt } from '../src/geometry/vec.js';
import type { LanePlan } from '../src/knives/lanes.js';
import type { Side } from '../src/geometry/port.js';
import { tryExport, type ExportOptions, type ExportResult } from '../src/export.js';
import { isMainModule } from '../src/runtime.js';
import { LAYERED_SCENE_DEFAULTS, buildLayeredScene } from '../src/patterns/layered.js';
import type { LayeredSideBasis, LayeredNodeSpec, LayeredLayerSpec, LayeredEdgeSpec } from '../src/patterns/layered.js';

export type LayeredFrameMode = 'derived' | 'band';
export type SideBasis = LayeredSideBasis;
export type LayeredNode = LayeredNodeSpec;
export type LayeredLayer = LayeredLayerSpec;
export type LayeredEdge = LayeredEdgeSpec;

export type LayeredSpec = {
  layers: readonly LayeredLayer[];
  edges?: readonly LayeredEdge[];
  frame?: LayeredFrameMode;
  nodeGapX?: number;
  nodeH?: number;
  rowGap?: number;
  layerPad?: number;
  layerGap?: number;
  laneGutter?: number;
  edgeStub?: number;
  margin?: number;
  level?: AuditLevel;
  theme?: Theme;
  out?: string;
  title?: string;
  fontFamily?: string;
  edgeStyles?: ExportOptions['edgeStyles'];
  nodeStyles?: ExportOptions['nodeStyles'];
  groupStyles?: ExportOptions['groupStyles'];
};

export type LayeredPlan = {
  layers: Array<{ id: string; label: string; top: number; frame: Rect; rows: number[]; members: string[] }>;
  gaps: Array<{ from: string; to: string; content: number; lanes: number; used: number; by: string[] }>;
  corridors: number[];
  boxes: Record<string, Rect>;
  edges: Array<{
    id: string; from: string; to: string;
    fromSide: Side; toSide: Side;
    fromBasis: SideBasis; toBasis: SideBasis;
    lane: number | null; points: Pt[]; flags: string[];
  }>;
  lanes: LanePlan;
  width: number;
  height: number;
};

export const LAYERED_DEFAULTS = LAYERED_SCENE_DEFAULTS;

/**
 * 旧签名兼容入口: 内部走 `buildLayeredScene` 唯一一份骨架实现。
 * `title` 不生成页眉 `SceneText` 而放回 `opts.title`, `maxWidth` 不额外加旧模板没有的预算上限。
 */
export function buildLayered(spec: LayeredSpec): { scene: Scene; opts: ExportOptions; plan: LayeredPlan } {
  const built = buildLayeredScene({ ...spec, title: undefined, maxWidth: Number.MAX_SAFE_INTEGER });
  const p = built.plan;
  const plan: LayeredPlan = {
    layers: p.layers, gaps: p.gaps, corridors: p.corridors, boxes: p.boxes,
    edges: p.edges, lanes: p.lanes, width: p.width, height: p.height,
  };
  const opts: ExportOptions = { ...built.options };
  if (spec.title !== undefined) opts.title = spec.title;
  return { scene: built.scene, opts, plan };
}

export function emitLayered(spec: LayeredSpec): ExportResult {
  const { scene, opts, plan } = buildLayered(spec);
  const result = tryExport(scene, opts);
  if (spec.out) writeFileSync(spec.out, result.svg);
  console.error(
    `layered: pass=${result.report.pass} draft=${result.draft} `
    + `层=${plan.layers.length} 节点=${scene.nodes.length} 边=${scene.edges.length} `
    + `画布=${plan.width}x${plan.height} 层距=[${plan.gaps.map((g) => g.used).join(', ')}] `
    + `走廊=[${plan.corridors.join(', ')}] bytes=${new TextEncoder().encode(result.svg).length}`,
  );
  // 走廊铺不开是**版式面**的事故(与门禁无关), 但它必须被看见 —— 否则作者以为已经错开了
  for (const d of plan.lanes.diagnostics) console.error(`  [${d.severity}] ${d.code} @ ${d.subject.kind}:${d.subject.id} — ${d.message}`);
  for (const d of result.report.diagnostics) {
    console.error(`  [${d.severity}] ${d.code} @ ${d.subject.kind}:${d.subject.id} — ${d.message}`, d.evidence);
  }
  return result;
}

// --- 内置示例(演示怎么喂 + 当冒烟用例) --------------------------------
//
// 决策全在这里: 三层 / 层内分几行 / 谁和谁竖直成对 / 每条边吃哪个面 / 色怎么分 —— 模板一个都没替它定。
// 拓扑与标签与 `examples/gallery/harness-arch.ts`(同图的**手排**对照组, 280 行)同源:
// 同一批层 / 成员 / 连边, 但**排布决策各给一份** —— 手排那份把注入对摆成水平、成对排放在末排
// (出口因此是一条竖直直线, 不必绕走廊), 本模板的选面三护栏只认邻层竖直通道, 于是收成
// "`SESS / LLM / SEAM` 在上、两对竖直成对在下"; 差值就是"起手骨架"值多少行、以及它收窄掉的那些摆法。
//
// 读法: 装配层是一条注入管线(行内次序 = 执行次序); 服务层里 `TOOLS→SP` 与 `LOOP→AG` 是**两对竖直
// 成对**的能力注入 —— 能力在下一排、消费方在上一排, 所以那两条边是直线而非折线; `SESS / LLM / SEAM`
// 是顶排的并列服务面; 运行层两个来源汇聚到 event log。**这就是"谁在哪一排"的全部理由** ——
// 模板不知道这些, 也猜不出: 换一组 rows, 图讲的必须是另一件事。

export const DEMO_LAYERED: LayeredSpec = {
  title: 'DeepSeek-Harness 装配链 · 分层',
  nodeH: 54, // 版式节奏: `nodeFit` 的内容下限是 39, 54 是作者给的行高
  layers: [
    {
      id: 'boot',
      label: '装配层',
      tone: 'slate',
      rows: [[
        { id: 'EMPTY', label: '空 entry list' },
        { id: 'BASE', label: 'dsh-base patch' },
        { id: 'MODE', label: 'web / headless patch' },
        { id: 'USER', label: 'profile + home cordis.patch.yml' },
        { id: 'FLAG', label: '--patch', tone: 'amber', variant: 'tint' }, // 命令行开关: 整条管线的入口
      ]],
    },
    {
      id: 'ctx',
      label: '服务层',
      tone: 'blue',
      rows: [
        [
          { id: 'SESS', label: 'ctx.runs', sub: '追加写 event log' },
          { id: 'LLM', label: 'ctx.llm', sub: '注册 adapter' },
          { id: 'SEAM', label: 'ctx.shell / ctx.fs / ctx.subprocess …' },
        ],
        [
          { id: 'SP', label: 'ctx.systemPrompt', sub: '拼 prompt 段 + tool schema', tone: 'blue', variant: 'tint' },
          { id: 'AG', label: 'ctx.agents', sub: 'Agent 接口、注册表', tone: 'violet', variant: 'tint' },
        ],
        [
          { id: 'TOOLS', label: 'ctx.tools', sub: '工具注册 + 执行管道', tone: 'blue', variant: 'tint' },
          { id: 'LOOP', label: 'ctx.agentLoop', sub: '默认驱动, 可换', tone: 'violet', variant: 'tint' },
        ],
      ],
    },
    {
      id: 'run',
      label: '运行层',
      tone: 'emerald',
      rows: [
        [
          { id: 'INBOX', label: 'agent inbox', tone: 'emerald', variant: 'tint' },
          { id: 'WF', label: 'agent/* 与 tools/* 瀑布', tone: 'emerald', variant: 'tint' },
        ],
        [
          { id: 'LOG', label: 'event log', tone: 'amber', variant: 'tint' }],
      ],
    },
  ],
  edges: [
    // 装配层的注入管线: 层内直线, 两端都是显式面(同层边**必须**显式)
    { id: 'boot-1', from: 'EMPTY', to: 'BASE', fromSide: 'right', toSide: 'left', tone: 'slate' },
    { id: 'boot-2', from: 'BASE', to: 'MODE', fromSide: 'right', toSide: 'left', tone: 'slate' },
    { id: 'boot-3', from: 'MODE', to: 'USER', fromSide: 'right', toSide: 'left', tone: 'slate' },
    { id: 'boot-4', from: 'USER', to: 'FLAG', fromSide: 'right', toSide: 'left', tone: 'slate' },
    // 跨层: 指向**整层**(对应 mermaid 的 `FLAG -->|Loader + inject| ctx`), 端口落在层框顶边上。
    // 两端都在相邻层的竖直通道里 ⇒ 面可以自动选。`toT: 0.85` 是作者决策: 把注入点放到层框右侧,
    // 贴近来源的管线末端(缺省中点会让这条边横跨半个画布, 撞上 `long_edge` 的 40% 基线)。
    { id: 'inject', from: 'FLAG', to: 'ctx', label: 'Loader + inject', tone: 'amber', toT: 0.85 },
    // 服务层的两对竖直注入: 能力在下一排 ⇒ 出顶面进底面, 行内同列 ⇒ 直线(标签落在行的间隙里)
    { id: 'tools', from: 'TOOLS', to: 'SP', label: 'tools provider', tone: 'blue', fromSide: 'top', toSide: 'bottom' },
    { id: 'factory', from: 'LOOP', to: 'AG', label: 'setFactory', tone: 'violet', fromSide: 'top', toSide: 'bottom' },
    // 跨层: `LOOP` 在服务层**末行** ⇒ 面可自动选。`toT: 0.15` 同上, 是入口落点的作者决策
    { id: 'assemble', from: 'LOOP', to: 'run', label: 'assemble / stream / execute', tone: 'violet', toT: 0.15 },
    // 运行层的汇聚: L 形(一出底面、一进侧面) ⇒ `laneSlot` 天然无解, 模板不会白给它分腰线
    { id: 'sink-1', from: 'INBOX', to: 'LOG', fromSide: 'bottom', toSide: 'left', tone: 'emerald' },
    { id: 'sink-2', from: 'WF', to: 'LOG', fromSide: 'bottom', toSide: 'right', tone: 'emerald' },
  ],
};

if (isMainModule(import.meta.url)) {
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  const out = outArg ? outArg.slice('--out='.length) : undefined;
  const dark = process.argv.includes('--dark'); // 笔记配图走 light, deck / 深色页走 dark
  const result = emitLayered({ ...DEMO_LAYERED, out, theme: dark ? THEMES.dark : THEMES.light });
  if (!out) process.stdout.write(result.svg);
  if (!result.report.pass) process.exitCode = 1;
}
