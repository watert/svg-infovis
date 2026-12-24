// =====================================================================
// gallery/trapezoid-pyramid · 梯形金字塔(虚构题材: 团队交付能力金字塔)
//   bun run examples/gallery/trapezoid-pyramid.ts > /tmp/trapezoid-pyramid.svg
//
// 这张图证明什么: `./patterns` 的 M2 梯形叠层 Builder(`buildTrapezoidScene`, mode='pyramid') ——
//   · 层宽由 `minTopWidth` / `maxBottomWidth` 按 index 线性均分(纯版式旋钮, 不是数据比例尺),
//     相邻层按连续斜率解算上下底宽, 层间留细缝, 经 `embedAsset` + `Scene.embeds` 上屏
//   · 层内 label / sub 走 `SceneText` 放在最窄截面内缩安全槽里, 窄端不够宽会自动顶宽, 不画尖顶
//   · 右侧 callout 标注列按 `calloutWidth` 自动折行, 水平正交引线(`free: 'both'` + `owner`)连回层右缘中点
// 门禁: showcase 档 0 error / 0 warning。题材与任何真实团队 / 公司无关。
// =====================================================================

import { buildTrapezoidScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

export const built = buildTrapezoidScene({
  title: '团队交付能力金字塔',
  sub: '越往上越聚焦方向与决策, 越往下越依赖扎实的工程基本功(虚构题材示例)',
  footer: [
    '金字塔叠层: 层宽在窄端与宽端间线性均分(版式几何, 非数值比例) · 文字槽始终落在最窄截面内接区',
    '右侧标注: wrapToWidth 自动折行 + textFit 同源度量 + 正交引线 · 全图经 showcase 门禁审计',
  ],
  mode: 'pyramid',
  minTopWidth: 250,
  maxBottomWidth: 520,
  layerH: 72,
  layerGap: 8,
  calloutWidth: 230,
  layers: [
    { id: 'align', label: '战略共识', sub: '目标与不做清单同频', tone: 'violet', variant: 'solid' },
    { id: 'design', label: '系统设计', sub: '边界与契约先行', tone: 'blue', variant: 'tint' },
    { id: 'execute', label: '工程执行', sub: '小步集成与稳定节奏', tone: 'teal', variant: 'tint' },
    { id: 'craft', label: '质量地基', sub: '评审、测试与复盘文化', tone: 'amber', variant: 'tint' },
  ],
  callouts: {
    align: '方向先对齐：优先做什么、坚决不做什么，在写代码前说清楚',
    design: '模块边界与接口契约先于实现冻结，跨团队协作不靠猜',
    execute: '小步提交、持续集成，让风险在一两天内暴露',
    craft: '代码评审、自动化测试与复盘习惯，稳稳托住上面三层',
  },
});

export const scene = built.scene;
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
