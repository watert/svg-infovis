// =====================================================================
// gallery/quadrant-builder · 四象限 SWOT 的 Builder 收口(虚构题材: 独立文档工具团队)
//   bun run examples/gallery/quadrant-builder.ts > /tmp/quadrant-builder.svg
//
// 这张图证明什么: `./patterns` 的 `buildQuadrantScene` 把 `examples/gallery/swot.ts` 那套
// ~80 行 descriptor 胶水(nodeFit 取 max、plot 定位、极标签包围盒并集、平移原点、nodeShape +
// quadrantShape)收成了下面 ~30 行纯业务声明 —— 调用方只给分区数、格内容、极标签和 arrows:
//   · 格位与区域全部由 `quadrantGeometry` 算, 零手写格位坐标
//   · 卡片走 `SceneNode`(进 `label_fit` / `node_gap` / `node_overlap` 门禁), 分区线与极标签走
//     `quadrantShape` 内嵌底板铺底, 产物是标准 `{ scene, options, plan }`
//
// 门禁: showcase 档 0 error / 0 warning。题材与任何真实公司 / 品牌无关。
// =====================================================================

import { buildQuadrantScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

export const built = buildQuadrantScene({
  title: '独立文档工具团队的季度 SWOT',
  sub: '行 = 有利 ↔ 不利, 列 = 内部 ↔ 外部(虚构题材; 扁平 cells 按 row-major 先行后列)',
  footer: 'buildQuadrantScene 声明式直出 · 格内卡片左对齐, 轴线与极标签由 quadrantShape 铺底',
  level: 'showcase',
  cols: 2,
  rows: 2,
  arrows: true,
  poles: {
    left: ['有利因素 Helpful', '不利因素 Harmful'],
    bottom: ['内部可控 Internal', '外部变量 External'],
  },
  cells: [
    { title: 'S · 优势 Strengths', tone: 'emerald', items: ['本地优先同步引擎自研', '离线零延迟编辑体验', '数据格式完全对用户透明'] },
    { title: 'O · 机会 Opportunities', tone: 'blue', items: ['团队数据主权诉求升温', '开放插件 API 吸引开发者', '远程小团队知识库需求'] },
    { title: 'W · 劣势 Weaknesses', tone: 'amber', items: ['插件生态仍显单薄', '多人实时协同打磨不足', '市场声量集中在极客圈'] },
    { title: 'T · 威胁 Threats', tone: 'rose', items: ['大厂套件捆绑免费策略', '模型入口分走检索流量', '关键开源依赖维护断档'] },
  ],
});

export const scene = built.scene;
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
