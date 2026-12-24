// =====================================================================
// templates/panels · 多栏卡片墙(声明式栏 / 面板 / 行卡片 → 盒与框几何)
//
// 由来(issue 2 P1-4): 双栏 / 多栏卡片墙是架构总览图最常用的构图, 但手算列宽 / 同行统一高 /
// 面板标题顶距 / 底对齐 / 走廊位占了 agent 推理的大头。几何排布已下沉到 core 的
// `layoutPanels`(src/knives/panels.ts, 子路径 `@watert/svg-infovis/knives/panels`), 本文件是
// **可跑的完整示例**: 声明六条决策 → 布局器算盒 → 作者显式连线 → runner 出图。
//
// 决策全在这里(布局器一个不替它猜):
//   · 几个面板 / 每面板几栏 / 每栏宽(或自适应) / 每行哪些卡 / 卡在哪一栏
//   · 谁连谁 / 从哪个面出 / 中间走廊怎么走(跨栏边显式声明目标 corridor, 几何样板由 routeCorridor 算)
//   · 语义槽(tone / variant) 与主题
// 骨架替作者算掉的:
//   · 卡片盒 = max(版式下限, nodeFit) · 列宽 / 行高取 max · 面板帧 = groupLabelRect 顶距 + BORDER_CLEARANCE
//   · 多面板底对齐 · 列宽 / 行高 / 走廊坐标读数(`plan.cards` / `plan.frames` / `plan.corridors`)
//   · 跨栏边 lane / 端口 t 错开 / 标签落位(routeCorridor; 不猜走廊 / 不自动避障)
//
// 四条实测纪律(从 examples/gallery/infographic-panels.ts 抽出来, 布局器已守住前三条):
//   ① 盒尺寸 max(下限, nodeFit) —— 逐格用 fit、列宽写死会参差; 列宽/行高取该栏/该行的 max
//   ② 端口一律给比例 `t`, 绝不给绝对 `at` —— 盒高被 nodeFit 顶开时 `at` 会落到盒外
//   ③ 面板 `frame: 'declared'` —— 不声明就会被 `fitGroupFrames` 按成员并集反推, 版式当场作废
//   ④ 两条边从同一张面出发 / 共用同一走廊时错开面、显式 `via` 或用 `routeCorridor` —— 否则共线重叠(`edge_overlap`)
//
// 主题是**虚构的**(一家社区面包房的周末出炉链), 与任何真实品牌 / 公司无关。
//
// 门禁口径: showcase 档 **0 error**; 还剩 **3 条 `mixed_cluster_row` warning**(第 1–3 层混了两个分组)。
// 那是双面板**并排**跨同样三层的定义使然 —— 与 examples/gallery/infographic-panels.ts 的同名白名单同族
// (分组被同层打散), 不是版式漏洞; 判据在 test/panels-layout.test.ts 钉住"只有这三条"。
//
// 用法(直跑出图):
//   bun run templates/panels.ts --out=/tmp/panels.svg [--dark]
// 用法(只想拿几何接着改):
//   import { layoutPanels, PANELS_DEFAULTS } from '@watert/svg-infovis/knives/panels';
//   const r = layoutPanels({ maxWidth: 900, panels: [...] });
//   if (!r.ok) throw new Error(r.diagnostics[0].message);   // 点名卡 + 超了多少 px
//   const rect = r.plan.cards['card-id'];                    // 接着自己拼 SceneNode / 边
// =====================================================================

import {
  THEMES, layoutPanels, routeOrthogonal, routeCorridor, edgeLabel,
  type CorridorEdgeSpec, type ExportOptions, type PanelsPlan, type PanelsSpec, type PanelCardSpec, type PanelSpec,
  type Pt, type Scene, type SceneEdge, type SceneGroup, type SceneNode, type Side, type Theme, type Tone, type Variant,
} from '../src/index';
import { runScene } from '../scripts/runner';
import { isMainModule } from '../src/runtime';

const LEVEL = 'showcase' as const;

// 演示卡片多带语义槽(tone / variant) —— 布局器只吃几何字段, 这两列是作者给 SceneNode 的决策
type DemoCard = PanelCardSpec & { tone?: Tone; variant?: Variant };
type DemoPanel = Omit<PanelSpec, 'rows'> & { rows: Array<{ id?: string; cards: DemoCard[] }> };

/** 面板: 左 3 栏 × 3 行备料链, 右 2 栏 × 3 行周末取货与回流(栏序 / 行序 = 数组序) */
export const DEMO_PANELS: DemoPanel[] = [
  {
    id: 'prep', label: '一、到店与备料', frame: 'declared',
    columns: [{ id: 'c0' }, { id: 'c1' }, { id: 'c2' }],
    rows: [
      {
        id: 'r0',
        cards: [
          { id: 'beans', col: 'c0', label: '**生豆到店**', sub: '周一下午 · 两袋', tone: 'slate' },
          { id: 'roast', col: 'c1', label: '**排炉**', sub: '按烘焙曲线', tone: 'slate' },
          { id: 'cup', col: 'c2', label: '**杯测**', sub: '三人盲测', tone: 'slate' },
        ],
      },
      {
        id: 'r1',
        cards: [
          { id: 'rest', col: 'c0', label: '**醒豆**', sub: '静置 48 小时', tone: 'blue', variant: 'tint' },
          { id: 'pack', col: 'c1', label: '**分装**', sub: '每袋 200g', tone: 'blue', variant: 'tint' },
          { id: 'stick', col: 'c2', label: '**贴标**', sub: '日期与产地', tone: 'blue', variant: 'tint' },
        ],
      },
      {
        id: 'r2',
        cards: [
          { id: 'shelf', col: 'c0', label: '**上架**', sub: '门店货架', tone: 'emerald', variant: 'tint' },
          { id: 'stock', col: 'c1', label: '**入仓**', sub: '留足两周', tone: 'emerald', variant: 'tint' },
          { id: 'hold', col: 'c2', label: '**留样**', sub: '每批一小罐', tone: 'emerald', variant: 'tint' },
        ],
      },
    ],
  },
  {
    id: 'pickup', label: '二、周末取货与回流', frame: 'declared',
    columns: [{ id: 'c0' }, { id: 'c1' }],
    rows: [
      {
        id: 'r0',
        cards: [
          { id: 'order', col: 'c0', label: '**预订单**', sub: '周五晚截止', tone: 'slate' },
          { id: 'pickup', col: 'c1', label: '**门店自提**', sub: '周六 9–12 点', tone: 'slate' },
        ],
      },
      {
        id: 'r1',
        cards: [
          { id: 'delivery', col: 'c0', label: '**同城配送**', sub: '三公里内', tone: 'amber', variant: 'tint' },
          { id: 'tasting', col: 'c1', label: '**试饮台**', sub: '当日冲煮', tone: 'amber', variant: 'tint' },
        ],
      },
      {
        id: 'r2',
        cards: [
          { id: 'return', col: 'c0', label: '**空罐回收**', sub: '换下次折扣', tone: 'violet', variant: 'tint' },
          { id: 'tally', col: 'c1', label: '**周盘存**', sub: '下周一复盘', tone: 'violet', variant: 'tint' },
        ],
      },
    ],
  },
];

/** 布局声明: 根宽预算 900 + 版式旋钮(面板走廊 72 给跨栏边的标签留位) + 声明式页眉 / 页脚 */
export const DEMO_SPEC: PanelsSpec = {
  panels: DEMO_PANELS,
  maxWidth: 900,
  level: LEVEL,
  panelGap: 72,
  // 页眉 / 页脚只声明文案: 落位(画布顶留白 / 面板框净空)与尺寸由 layoutPanels 推导, 不写负坐标
  chrome: {
    title: '社区面包房的周末出炉链',
    sub: '生豆到店 → 杯测上架 → 周末取货 → 空罐回流(虚构示例)',
    footer: [
      '左面板 = 一、到店与备料(三栏逐行下落) · 右面板 = 二、周末取货与回流(两栏逐行下落)',
      '连线: 实线 = 同栏常规流转 · 跨栏折线 = 开放预订入口',
    ],
  },
};

// --- 一次布局: 盒 / 框 / 列宽 / 行高 / 走廊全部由 layoutPanels 推导 ---------
const laid = layoutPanels(DEMO_SPEC);
if (!laid.ok) {
  // 超预算 = 作者的决策问题(不是运行期兜底): 诊断已经点名最宽卡 + 超出 px, 直接抛
  throw new Error(laid.diagnostics.map((d) => d.message).join('\n'));
}
export const plan: PanelsPlan = laid.plan;
const rects = plan.cards;

// --- 节点: 卡片矩形直接取 plan.cards, 语义槽来自作者声明 ---------------------
const nodes: SceneNode[] = DEMO_PANELS.flatMap((p) => p.rows.flatMap((r) => r.cards)).map((c) => ({
  id: c.id, rect: rects[c.id], label: c.label, sub: c.sub, tone: c.tone, variant: c.variant,
}));

// --- 面板: frame 矩形直接取 plan.frames, `frame: 'declared'` 保住版式 --------
const theme: Theme = { ...THEMES.light, canvas: '#faf8f4', groupStroke: '#dcd7cc', groupText: '#6b6558' };
const groups: SceneGroup[] = plan.panels.map((p) => {
  const spec = DEMO_PANELS.find((x) => x.id === p.id);
  return {
    id: p.id, rect: p.rect, frame: 'declared' as const, label: spec?.label,
    // ⚠ plan.panels[].labelRect 是**标题盒 Rect**, 不是字符串; SceneGroup.label 要用 specs 里的标题文案,
    // labelRect 直接喂 SceneGroup.labelRect
    labelRect: p.labelRect ?? undefined, contains: p.members, tone: 'slate' as const,
  };
});

// --- 边: 作者显式声明(布局器不自动路由) ------------------------------------
// 端口一律给比例 `t`(这里都落在面中点), 不给绝对 `at` —— 盒高被 nodeFit 顶开也不漂
const edges: SceneEdge[] = [];
const labels: ReturnType<typeof edgeLabel>[] = [];
const link = (id: string, from: string, fromSide: Side, to: string, toSide: Side,
  o: { via?: Pt[]; label?: string; tone?: Tone } = {}) => {
  const r = routeOrthogonal({
    from: rects[from], fromPort: { side: fromSide },
    to: rects[to], toPort: { side: toSide }, via: o.via,
  });
  edges.push({ id, from, to, points: r.points, tone: o.tone });
  if (o.label) labels.push(edgeLabel({ id, points: r.points, tone: o.tone }, o.label));
};

// 左面板: 三栏各自从上往下一条直下(同栏同 x ⇒ 直线, 行间走廊 32px)
link('l0a', 'beans', 'bottom', 'rest', 'top');
link('l0b', 'rest', 'bottom', 'shelf', 'top');
link('l1a', 'roast', 'bottom', 'pack', 'top');
link('l1b', 'pack', 'bottom', 'stock', 'top');
link('l2a', 'cup', 'bottom', 'stick', 'top');
link('l2b', 'stick', 'bottom', 'hold', 'top');

// 右面板: 两栏各自往下
link('r0a', 'order', 'bottom', 'delivery', 'top');
link('r0b', 'delivery', 'bottom', 'return', 'top');
link('r1a', 'pickup', 'bottom', 'tasting', 'top');
link('r1b', 'tasting', 'bottom', 'tally', 'top');

// 跨栏边: 作者显式声明 { id, from, to, label?, tone? } + 目标 corridor(来自 plan.corridors),
// 几何样板交给 core 的 `routeCorridor`(确定性 lane / 端口 t 错开 / 标签落位; 不猜走廊 / 不自动避障):
//   · 跨行边(杯测排单 / 开放预订)自动分到独立竖向 lane, 共享端行 y 的端口 t 自动错开
//   · 同行边(空罐回收)自动走 0 折弯直线
//   · 3 条边都带中文标签: 竖线段标签显式旋转 -90°, 遮罩不压两侧面板竖框线
// 配方与"为什么"见 skill refs/recipes.md §15; 空间不足时 routeCorridor 返回结构化诊断(调大 panelGap)
const gap = plan.corridors.find((c) => c.scope === 'panel');
if (!gap) throw new Error('templates/panels: 找不到面板走廊(plan.corridors 里 scope=panel)');
const CROSS: CorridorEdgeSpec[] = [
  { id: 'cup-delivery', from: 'cup', to: 'delivery', label: '杯测排单', tone: 'blue' },
  { id: 'open', from: 'stick', to: 'order', label: '开放预订', tone: 'amber' },
  { id: 'hold-return', from: 'hold', to: 'return', label: '空罐回收', tone: 'violet' },
];
const routed = routeCorridor({ corridor: gap, cards: rects, edges: CROSS, level: LEVEL });
if (!routed.ok) throw new Error(routed.diagnostics.map((d) => d.message).join('\n'));
for (const r of routed.plan.routes) {
  edges.push({ id: r.id, from: r.from, to: r.to, points: r.points, tone: r.tone });
}
labels.push(...routed.plan.labels);

const scene: Scene = {
  width: plan.width,
  height: plan.height,
  nodes,
  edges,
  labels,
  // 声明式页眉 / 页脚: 定案 SceneText 直接落在 scene.texts(坐标已由布局器按 plan 推导)
  texts: plan.chrome?.texts ?? [],
  groups,
};

export { scene };
export default scene;

/** 出口参数: 模板只给缺省观感, 调用方的覆盖表永远优先 */
// `options` 是仓外单文件场景约定名: `svginfo run/inspect` 的场景探针会读 `export const options`
// (ExportOptions: level / theme / fit …)交给 runner.runScene 应用; `-o` / `--golden` 仍归 CLI,
// `inspect --fit` 的 fit 仍取 `export const FIT`(不是 options.fit)。直接 `bun run` 本文件时由下方自调 runScene。
export const options: ExportOptions = {
  level: LEVEL,
  theme,
  fit: { padding: 20, bleed: 1 },
  title: '社区面包房的周末出炉链',
  groupStyles: Object.fromEntries(plan.panels.map((p) => [p.id, {
    stroke: '#dcd7cc', strokeWidth: 1.2, radius: 14, dash: 'none', labelFill: '#4a4438',
  }])),
  // ⚠ 不给 groupStyles 覆写 fontSize / labelWeight: plan.panels[].labelRect 的顶距与 title 盒走 groupLabelRect 缺省,
  // 覆写了字号/字重两边就不同源(标题会压到卡片或留白对不上)
  nodeStyles: {
    hold: { dash: '7 5', stroke: '#b9b2a4', fill: '#f2eee6' },
  },
};

if (isMainModule(import.meta.url)) {
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  const dark = process.argv.includes('--dark');
  runScene(scene, {
    ...options,
    theme: dark ? THEMES.dark : theme,
    out: outArg ? outArg.slice('--out='.length) : 'stdout',
  });
}
