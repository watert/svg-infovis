// =====================================================================
// gallery/lifecycle-builder · 生命周期 / 阶段带 Builder 收口(虚构题材: 手作陶坊的柴烧订单周期)
//   bun run examples/gallery/lifecycle-builder.ts > /tmp/lifecycle-builder.svg
//
// 这张图证明什么: `buildLifecycleScene` 把 `templates/lifecycle.ts` 的共享列空间骨架收进了
// `./patterns` 公开参数面 —— 包外消费者只写声明式 Spec 就能拿到 `{ scene, options, plan }`,
// 不必 `svginfo new` 拷几百行模板改:
//   · 三段阶段带(bands, 跨列 from/to 声明) + 共享列空间状态盒(band + col + 带内 row) + 迁移边
//     (chain 直行 / same-col 直线 / down 走廊 / back 列间隙竖走廊自动按拓扑分族)
//   · 页眉(title / sub)与页脚(footer)由 Builder 落位进 SceneText; 模板缺省口径 level='showcase'、fit=true
//   · `plan.legendAnchor` 二次叠加: 图例仍是调用方义务(模板宪章), 这里用 plan.legendAnchor 定位,
//     色块计数从 states 派生(改状态 tone 图例自动跟上), 经 options.fit 自动纳入画布
//
// 门禁: showcase 档 pass=true, draft=false, **0 error**; 仅 1 条白名单 `long_edge` warning
// (`band-main` 全宽段带分隔线, 与模板 `DEMO_LIFECYCLE` 的 `band-main` 白名单同类 —— 段带分隔线
// 按定义横贯该段, 模板与本示例都不把它切碎去迁就启发式)。题材与任何真实品牌无关。
// =====================================================================

import { labelBoxSize, rightOf, textNote, THEMES, type Tone } from '../../src/index.js';
import { buildLifecycleScene, type LifecycleStateSpec } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

const LIFE_STATES: readonly LifecycleStateSpec[] = [
  { id: 'clay', label: '揉泥拉坯', sub: '瓷土定重', band: 'main', col: 0, tone: 'blue' },
  { id: 'trim', label: '阴干修坯', sub: '半干定型', band: 'main', col: 1, tone: 'blue' },
  { id: 'fire', label: '入窑柴烧', sub: '松柴升温', band: 'main', col: 2, tone: 'amber', focus: true },
  { id: 'cool', label: '出窑冷却', sub: '自然降温', band: 'main', col: 3, tone: 'violet' },
  { id: 'grade', label: '开窑分级', sub: '品相检验', band: 'main', col: 4, tone: 'emerald' },
  { id: 'rework', label: '修坯补泥', sub: '裂纹修补', band: 'fix', col: 1, tone: 'rose' },
  { id: 'reglaze', label: '补釉复检', sub: '二次施釉', band: 'fix', col: 3, tone: 'amber' },
  { id: 'discard', label: '瑕疵归档', sub: '留样记录', band: 'out', col: 2, tone: 'rose' },
  { id: 'pack', label: '棉纸包装', sub: '防震入箱', band: 'out', col: 4, tone: 'teal' },
];

export const built = buildLifecycleScene({
  title: '手作陶坊的柴烧订单周期',
  sub: '三段阶段带: 成型与柴烧 · 返修与复检 · 包装与归档(虚构题材示例)',
  footer: 'buildLifecycleScene 声明式直出 · 底部色例由 plan.legendAnchor 二次叠加',
  level: 'showcase',
  legendLead: 44,
  legendReserve: 36,
  bands: [
    { id: 'main', label: '01 / 成型与柴烧', from: 0, to: 4, tone: 'slate' },
    { id: 'fix', label: '02 / 返修与复检', from: 1, to: 3, tone: 'amber' },
    { id: 'out', label: '03 / 包装与归档', from: 2, to: 4, tone: 'emerald' },
  ],
  states: LIFE_STATES,
  transitions: [
    { id: 't-clay-trim', from: 'clay', to: 'trim' },
    { id: 't-trim-fire', from: 'trim', to: 'fire' },
    { id: 't-fire-cool', from: 'fire', to: 'cool' },
    { id: 't-cool-grade', from: 'cool', to: 'grade' },
    { id: 't-trim-rework', from: 'trim', to: 'rework', tone: 'rose' },
    { id: 't-rework-fire', from: 'rework', to: 'fire', label: '修补后复烧', tone: 'emerald' },
    { id: 't-cool-reglaze', from: 'cool', to: 'reglaze', tone: 'amber' },
    { id: 't-reglaze-refire', from: 'reglaze', to: 'fire', label: '复检重排', tone: 'emerald' },
    { id: 't-grade-pack', from: 'grade', to: 'pack', tone: 'teal' },
    { id: 't-reglaze-discard', from: 'reglaze', to: 'discard', tone: 'rose' },
  ],
});

// 二次叠加: 调用方义务件图例 —— 色块计数从 LIFE_STATES 的 tone 派生, 起点取 plan.legendAnchor
const theme = built.options.theme ?? THEMES.light;
const counts = new Map<Tone, number>();
for (const s of LIFE_STATES) if (s.tone) counts.set(s.tone, (counts.get(s.tone) ?? 0) + 1);

const TONE_NAME: Partial<Record<Tone, string>> = { blue: '制坯', amber: '窑烧与复检', emerald: '分级', rose: '返修', violet: '冷却', teal: '包装' };
let lx = built.plan.legendAnchor.x;
const ly = built.plan.legendAnchor.y;
const legendNodes: NonNullable<typeof built.scene.nodes> = [];
const legendTexts: NonNullable<typeof built.scene.texts> = [];
for (const [tone, count] of counts) {
  const content = `${TONE_NAME[tone] ?? tone} ${count}`;
  const size = labelBoxSize(content);
  const swatch = { x: lx, y: ly, w: 11, h: 11 };
  const box = rightOf(swatch, { w: size.width, h: size.height }, 8, { align: 'start' });
  legendNodes.push({ id: `legend-${tone}`, rect: swatch, tone, variant: 'solid' });
  legendTexts.push(textNote({
    id: `legend-text-${tone}`, content,
    at: { x: box.x, y: box.y + box.h / 2 }, fontSize: 11, anchor: 'start', color: theme.label,
  }));
  lx += 11 + 8 + size.width + 26;
}

export const scene = {
  ...built.scene,
  nodes: [...built.scene.nodes, ...legendNodes],
  texts: [...(built.scene.texts ?? []), ...legendTexts],
};
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
