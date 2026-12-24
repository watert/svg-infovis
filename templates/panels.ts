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
  THEMES,
  type CorridorEdgeSpec, type PanelCardSpec, type PanelsPlan, type PanelsSpec, type PanelSpec,
  type Theme, type Tone, type Variant,
} from '../src/index';
import { buildPanelsScene, type PanelsSceneSpec } from '../src/patterns/index.js';
import { runScene } from '../scripts/runner';
import { isMainModule } from '../src/runtime';

const LEVEL = 'showcase' as const;

/** 主题(虚构)... 暖白纸底 + UI 观感灰阶 */
const theme: Theme = { ...THEMES.light, canvas: '#faf8f4', groupStroke: '#dcd7cc', groupText: '#6b6558' };

// 演示卡片多带语义槽(tone / variant) —— 布局器只吃几何字段, 这两列是作者给 SceneNode 的决策
type DemoCard = PanelCardSpec & { tone?: Tone; variant?: Variant };
type DemoPanel = Omit<PanelSpec, 'rows'> & { rows: Array<{ id?: string; cards: DemoCard[] }> };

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
  chrome: {
    title: '社区面包房的周末出炉链',
    sub: '生豆到店 → 杯测上架 → 周末取货 → 空罐回流(虚构示例)',
    footer: [
      '左面板 = 一、到店与备料(三栏逐行下落) · 右面板 = 二、周末取货与回流(两栏逐行下落)',
      '连线: 实线 = 同栏常规流转 · 跨栏折线 = 开放预订入口',
    ],
  },
};

// --- 声明式场景 Spec(25~40 行): 盒 / 框 / 页眉页脚 / 内边 / 跨栏边全声明, 胶水归 buildPanelsScene ---
// 端口一律给面名(面中点, 比例 t=0.5): 盒高被 nodeFit 顶开也不会落到盒外。
const CROSS: CorridorEdgeSpec[] = [
  { id: 'cup-delivery', from: 'cup', to: 'delivery', label: '杯测排单', tone: 'blue' },
  { id: 'open', from: 'stick', to: 'order', label: '开放预订', tone: 'amber' },
  { id: 'hold-return', from: 'hold', to: 'return', label: '空罐回收', tone: 'violet' },
];

export const DEMO_SCENE_SPEC: PanelsSceneSpec = {
  panels: DEMO_PANELS,
  maxWidth: DEMO_SPEC.maxWidth,
  level: LEVEL,
  panelGap: DEMO_SPEC.panelGap,
  title: '社区面包房的周末出炉链',
  sub: '生豆到店 → 杯测上架 → 周末取货 → 空罐回流(虚构示例)',
  footer: [
    '左面板 = 一、到店与备料(三栏逐行下落) · 右面板 = 二、周末取货与回流(两栏逐行下落)',
    '连线: 实线 = 同栏常规流转 · 跨栏折线 = 开放预订入口',
  ],
  theme,
  fit: { padding: 20, bleed: 1 },
  // 面板内边: 同栏逐行下落(同栏同 x ⇒ 直线)
  innerEdges: [
    { id: 'l0a', from: 'beans', to: 'rest', fromPort: 'bottom', toPort: 'top' },
    { id: 'l0b', from: 'rest', to: 'shelf', fromPort: 'bottom', toPort: 'top' },
    { id: 'l1a', from: 'roast', to: 'pack', fromPort: 'bottom', toPort: 'top' },
    { id: 'l1b', from: 'pack', to: 'stock', fromPort: 'bottom', toPort: 'top' },
    { id: 'l2a', from: 'cup', to: 'stick', fromPort: 'bottom', toPort: 'top' },
    { id: 'l2b', from: 'stick', to: 'hold', fromPort: 'bottom', toPort: 'top' },
    { id: 'r0a', from: 'order', to: 'delivery', fromPort: 'bottom', toPort: 'top' },
    { id: 'r0b', from: 'delivery', to: 'return', fromPort: 'bottom', toPort: 'top' },
    { id: 'r1a', from: 'pickup', to: 'tasting', fromPort: 'bottom', toPort: 'top' },
    { id: 'r1b', from: 'tasting', to: 'tally', fromPort: 'bottom', toPort: 'top' },
  ],
  // 跨栏边: 作者显式声明边 + 目标面板走廊 → routeCorridor 分 lane / 错开端口 / 标签旋转落位
  crossEdges: [{ corridor: { scope: 'panel', from: 'prep', to: 'pickup' }, edges: CROSS }],
  groupStyles: {
    prep: { stroke: '#dcd7cc', strokeWidth: 1.2, radius: 14, dash: 'none', labelFill: '#4a4438' },
    pickup: { stroke: '#dcd7cc', strokeWidth: 1.2, radius: 14, dash: 'none', labelFill: '#4a4438' },
  },
  nodeStyles: { hold: { dash: '7 5', stroke: '#b9b2a4', fill: '#f2eee6' } },
};

const built = buildPanelsScene(DEMO_SCENE_SPEC);
export const scene = built.scene;
export const options = built.options;
export const plan: PanelsPlan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  const dark = process.argv.includes('--dark');
  runScene(scene, {
    ...options,
    theme: dark ? THEMES.dark : theme,
    out: outArg ? outArg.slice('--out='.length) : 'stdout',
  });
}
