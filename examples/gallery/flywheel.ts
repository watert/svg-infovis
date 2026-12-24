// =====================================================================
// gallery/flywheel · 闭环飞轮(虚构题材: 社区咖啡馆的口碑飞轮)
//   bun run examples/gallery/flywheel.ts > /tmp/flywheel.svg
//
// 这张图证明什么: `./patterns` 的 M3 场景级 Builder `buildFlywheelScene` ——
//   · 中心 hub + 外圈 N 段一体带箭头的顺时针圆弧段(`A` 弧命令 + 三角箭头肩部), 一眼读出转动闭环
//   · 步骤 label/sub 缺省走周圈 orbit 环绕标注: 沿各段中角朝外舒展、文字水平不旋转, 径向短引线
//     从本段弧引出且互不交叉不穿字, 文字全走 `SceneText` 门禁
//
// 门禁: showcase 档 0 error / 0 warning。题材与任何真实品牌 / 门店无关。
// =====================================================================

import { buildFlywheelScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

export const built = buildFlywheelScene({
  title: '社区咖啡馆的口碑飞轮',
  sub: '六步顺时针闭环: 每一圈都在为下一圈攒信任(虚构题材示例)',
  footer: [
    'steps 按顺时针排布, 每段末端一体箭头指向下一环; 中心 hub 文案在内切安全区',
    '标注沿各弧段中角朝外环绕排布、水平舒展, 径向短引线互不交叉且不穿过文字',
  ],
  level: 'showcase',
  center: '口碑\n飞轮',
  steps: [
    { id: 'bean', label: '严选生豆', sub: '当季微批次豆单', tone: 'emerald' },
    { id: 'brew', label: '稳定出品', sub: '每日杯测校准曲线', tone: 'teal' },
    { id: 'space', label: '久坐空间', sub: '光线与插座友好', tone: 'blue' },
    { id: 'share', label: '熟客分享', sub: '邻里口口相传', tone: 'violet' },
    { id: 'member', label: '偏好档案', sub: '记住常客的口味', tone: 'amber' },
    { id: 'rebuy', label: '复购反哺', sub: '更有底气选好豆', tone: 'rose' },
  ],
});

export const scene = built.scene;
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
