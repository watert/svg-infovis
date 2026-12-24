// =====================================================================
// gallery/concentric-rings · 同心圆层级(虚构题材: 一杯好咖啡的风味同心结构)
//   bun run examples/gallery/concentric-rings.ts > /tmp/concentric-rings.svg
//
// 这张图证明什么: `./patterns` 的 M3 场景级 Builder `buildConcentricScene` ——
//   · 只写 ~20 行声明式 rings + callouts: 核心圆在内、外圈环带依次向外扩展(中径留缝)
//   · 窄环内不硬塞字: 外圈各环的 label/sub 与补充说明自动汇成左右标注栈, 引出线连到
//     各环中径真实锚点(同侧自上而下单调, 不交叉、不穿字)
//   · 圆环与引线走纯几何 `embedAsset` / `Scene.embeds`(evenodd 环带), 文字全走 `SceneText`
//
// 门禁: showcase 档 0 error / 0 warning(`runScene` 走 `BuiltDiagram.options` 出口即审计)。
// 题材与任何真实品牌 / 门店无关。
// =====================================================================

import { buildConcentricScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

export const built = buildConcentricScene({
  title: '一杯好咖啡的风味同心结构',
  sub: '从产地底色到杯中呈现的由内向外的四层支撑(虚构题材示例)',
  footer: [
    'rings[0] = 核心圆(字在内切安全宽内) · 外圈窄环一律走两侧中径引线标注',
    '配色取自主题语义槽 tone × variant, 文字块全过 text_overlap 审计',
  ],
  level: 'showcase',
  rings: [
    { id: 'origin', label: '产地底色', sub: '海拔与土壤', tone: 'slate' },
    { id: 'process', label: '处理层次', sub: '日晒与水洗', tone: 'emerald' },
    { id: 'roast', label: '烘焙曲线', sub: '酸香到甜感', tone: 'amber' },
    { id: 'brew', label: '冲煮呈现', sub: '水温与注水', tone: 'violet' },
  ],
  callouts: {
    process: '日晒的熟果甜香\n与水洗的明亮酸质',
    roast: '浅烘托花果酸香\n中深烘转向焦糖坚果',
    brew: '92°C 分段注水\n收住前两层的风味底色',
  },
});

export const scene = built.scene;
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
