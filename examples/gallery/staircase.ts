// =====================================================================
// gallery/staircase · 阶梯演进(虚构题材: Agent 画图能力成熟度阶梯)
//   bun run examples/gallery/staircase.ts > /tmp/staircase.svg
//
// 这张图证明什么: `./patterns` 的 M4 阶梯 Builder(`buildStaircaseScene`) ——
//   · L1 → L4 阶梯方块 x 向右递增、顶面 y 逐级抬升, 台阶身无缝相接拼出连续阶梯轮廓, 底边对齐同一基线
//   · 台阶面内 badge + label + sub 成组放在踏面上沿(文字宽反算加宽列宽, 首级高由各级反解兜底);
//     上方说明卡收窄留缝折行(`wrapToWidth` + `nodeFit` 两遍预算), 不与台阶面文字或其它卡片抢地
//   · 顶部斜向上升引导箭头放在独立留白走廊的 `<path>` 素材里, 不触发 loose_end / 非正交边门禁
// 门禁: showcase 档 0 error / 0 warning。
// =====================================================================

import { buildStaircaseScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

export const built = buildStaircaseScene({
  title: 'Agent 画图能力成熟度阶梯',
  sub: '从手填坐标到内建门禁的四个台阶(虚构题材示例)',
  footer: [
    '阶梯高度表达抽象阶段成熟度, 不代表量化分值 · 台阶面文字 + 上方折行说明卡 + 独立走廊引导箭头',
  ],
  direction: 'up-right',
  stepW: 160,
  stepH: 92,
  riser: 40,
  treadGap: 22,
  cardGap: 16,
  showArrow: true,
  arrowSpace: 56,
  steps: [
    { id: 'm1', badge: 'L1', label: '徒手拼坐标', sub: '逐框手写 x/y', card: '坐标全靠手填\n改一行字就错位', tone: 'slate', variant: 'tint' },
    { id: 'm2', badge: 'L2', label: '度量反算盒', sub: 'nodeFit 定宽高', card: '先量文字再定盒\n标签不再出框', tone: 'blue', variant: 'tint' },
    { id: 'm3', badge: 'L3', label: '模式 Builder', sub: '声明结构给几何', card: '声明结构给几何\n版式一次算清', tone: 'teal', variant: 'tint' },
    { id: 'm4', badge: 'L4', label: '门禁内建', sub: 'showcase 零告警', card: '产物自带 plan\n出厂即过门禁', tone: 'emerald', variant: 'solid' },
  ],
});

export const scene = built.scene;
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
