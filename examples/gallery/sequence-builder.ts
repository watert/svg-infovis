// =====================================================================
// gallery/sequence-builder · 序列图 Builder 收口(虚构题材: 山雾茶室的周末茶席预订时序)
//   bun run examples/gallery/sequence-builder.ts > /tmp/sequence-builder.svg
//
// 这张图证明什么: `buildSequenceScene` 把 `templates/sequence.ts` 的起手骨架收进了 `./patterns`
// 公开参数面 —— 包外消费者只写 ~35 行声明式 Spec 就能拿到 `{ scene, options, plan }`, 不必再
// `svginfo new` 拷 300 行模板改:
//   · 泳道盒宽高走 nodeFit 反算; 列距逐格取 max(版式下限, 盒净空, 源侧标签需)走 solveAxis 账本
//   · 激活条按消息下标闭区间声明; 泳道线虚线样式与豁免自动装配, edgeStyles 覆盖表永远赢
//   · `plan.messages` / `plan.columns` / `plan.rows` 暴露二次叠加读数 —— 下面用 plan.messages
//     挑出回执类消息覆写为虚线边, 不改 Builder 一行代码
//   · 页眉(title / sub)与页脚(footer)走 SceneText 参与门禁; 模板缺省口径 level='showcase'、fit=true
//
// 门禁: showcase 档 pass=true, draft=false, 0 error / 0 warning。题材与任何真实品牌 / 店铺无关。
// =====================================================================

import { buildSequenceScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

export const built = buildSequenceScene({
  title: '山雾茶室的周末茶席预订时序',
  sub: '茶客 → 预订小程序 → 值班茶人 → 茶席台账(虚构题材示例)',
  footer: '由 buildSequenceScene 声明式生成 · 回执消息由 plan.messages 读数二次覆写为虚线',
  level: 'showcase',
  maxWidth: 900,
  actors: [
    { id: 'guest', label: '茶客', sub: '微信小程序', tone: 'slate' },
    { id: 'mini', label: '预订小程序', sub: '前端入口', tone: 'blue', variant: 'solid' },
    { id: 'host', label: '值班茶人', sub: '门店确认', tone: 'emerald' },
    { id: 'ledger', label: '茶席台账', sub: '余位账本', tone: 'amber' },
  ],
  messages: [
    { from: 'guest', to: 'mini', label: '选时段与人数', tone: 'blue' },
    { from: 'mini', to: 'ledger', label: '查周六余位', tone: 'blue' },
    { from: 'ledger', to: 'ledger', label: '锁位校验', tone: 'violet' },
    { from: 'ledger', to: 'mini', label: '余位快照', tone: 'slate' },
    { from: 'mini', to: 'host', label: '推送预订申请', tone: 'blue' },
    { from: 'host', to: 'ledger', label: '确认留席', tone: 'emerald' },
    { from: 'mini', to: 'guest', label: '预订成功回执', tone: 'slate' },
  ],
  activations: [
    { actor: 'mini', from: 0, to: 6 },
    { actor: 'host', from: 4, to: 5, tone: 'emerald' },
  ],
});

const RETURN_LABELS = new Set(['余位快照', '预订成功回执']);
const edgeStyles = { ...built.options.edgeStyles };
for (const m of built.plan.messages) {
  if (m.label && RETURN_LABELS.has(m.label)) edgeStyles[m.id] = { dash: '5 4', width: 1.5 };
}

export const scene = built.scene;
export const options = { ...built.options, edgeStyles };
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
