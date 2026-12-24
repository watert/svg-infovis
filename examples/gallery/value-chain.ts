// =====================================================================
// gallery/value-chain · 箭形价值链(虚构题材: 山谷茶园的春茶出山链)
//   bun run examples/gallery/value-chain.ts > /tmp/value-chain.svg
//
// 这张图证明什么: `./patterns` 的 M1 场景级 Builder(`buildValueChainScene`, 0.4.0 起公开) ——
// 一张图只写 ~30 行声明式 Spec:
//   · 顶部箭形阶段带(Chevron)纯几何原语: 格宽 / 格高走 `nodeFit` 反算, 六边形多边形由
//     几何点直接生成(走既有 embedAsset / Scene.embeds 通道, 不改内核 shape 词表)
//   · 下方按阶段自动挂齐列子卡片: 列宽 = max(阶段格宽, 该列卡片 nodeFit 宽), 同列同宽 / 左缘对齐
//   · 语义色全走 tone × variant(主题缺省), 文字与卡片仍进 text_overlap / label_fit 门禁
//
// 门禁: showcase 档 0 error / 0 warning(走 BuiltDiagram.options; `runScene` 出图即审计)。
// 题材与任何真实品牌 / 公司无关。
// =====================================================================

import { buildValueChainScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

const built = buildValueChainScene({
  title: '山谷茶园的春茶出山链',
  sub: '采摘 → 萎凋 → 揉捻 → 焙火 → 出样(虚构题材示例)',
  footer: [
    '箭形阶段带 + 每阶段下方自动挂齐列子卡片 · 列宽 = max(阶段格宽, 该列卡片 nodeFit 宽)',
    '链由 ./patterns 私有 Builder 生成(Phase 1 原型)',
  ],
  level: 'showcase',
  stages: [
    { id: 'pick', label: '采摘', sub: '清明前一芽一叶', tone: 'emerald', variant: 'tint' },
    { id: 'wither', label: '萎凋', sub: '竹匾摊晾 6 小时', tone: 'emerald', variant: 'tint' },
    { id: 'roll', label: '揉捻', sub: '手工轻揉成条', tone: 'amber', variant: 'tint' },
    { id: 'roast', label: '焙火', sub: '炭焙两道提香', tone: 'amber', variant: 'solid' },
    { id: 'sample', label: '出样', sub: '寄样与杯测记录', tone: 'slate', variant: 'tint' },
  ],
  cardsByStage: {
    pick: [
      { id: 'pick-a', label: '早春头采', sub: '海拔 680m 阳坡', tone: 'emerald', variant: 'outline' },
      { id: 'pick-b', label: '雨天停采', sub: '叶面水未干不采', tone: 'slate', variant: 'outline' },
    ],
    wither: [
      { id: 'wither-a', label: '薄摊失水', sub: '每匾 400g', tone: 'emerald', variant: 'outline' },
    ],
    roll: [
      { id: 'roll-a', label: '轻度揉捻', sub: '保留完整叶形', tone: 'amber', variant: 'outline' },
    ],
    roast: [
      { id: 'roast-a', label: '低温初焙', sub: '80°C · 45 分钟', tone: 'amber', variant: 'outline' },
      { id: 'roast-b', label: '炭焙提香', sub: '隔夜回润再焙', tone: 'amber', variant: 'outline' },
    ],
    sample: [
      { id: 'sample-a', label: '盲测记录卡', sub: '香气 / 汤色 / 回甘', tone: 'slate', variant: 'outline' },
    ],
  },
});

export const scene = built.scene;
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
