// =====================================================================
// gallery/house · 神庙支柱(虚构题材: 开源几何内核的质量神庙)
//   bun run examples/gallery/house.ts > /tmp/house.svg
//
// 这张图证明什么: `./patterns` 的 M2 神庙支柱 Builder(`buildHouseScene`) ——
//   · 三角屋顶(也支持 trapezoid 平顶梯形)走纯 `<path>` embed, 屋顶 label / sub 放在按内接弦宽反算的
//     安全矩形里, 不压斜边; 屋檐挑出柱列两侧且随文字宽自动加宽
//   · 柱身是等宽等高对齐的 `SceneNode`(`nodeFit` 反算), `items` 逐行进次标签并接受 `label_fit` 审计
//   · 底座横条贯穿柱列全宽, 窄宽同样随内容反算顶宽; 屋顶坐柱顶、柱底留缝落底座, 不画多余拓扑线
// 门禁: showcase 档 0 error / 0 warning。
// =====================================================================

import { buildHouseScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

export const built = buildHouseScene({
  title: '开源几何内核的质量神庙',
  sub: '一根屋顶四根柱: 任何一条底线塌了, 上面的几何承诺都立不住(虚构主题示例)',
  footer: [
    '屋顶走内接矩形安全文字槽 · 柱宽取全部柱 nodeFit.w 最大值, 柱高等齐 · 底座贯穿柱列全宽',
  ],
  roofShape: 'triangle',
  roofH: 168,
  roofOverhang: 12,
  pillarGap: 24,
  roof: {
    label: '可信赖的几何内核',
    sub: '每次出图可复算、可追责',
    tone: 'amber',
    variant: 'tint',
  },
  pillars: [
    { id: 'geom', label: '几何精度', items: ['坐标统一取整', '折点公式同源', '坏数当场拦截'], tone: 'blue', variant: 'tint' },
    { id: 'audit', label: '门禁审计', items: ['文字不压斜边', '连线不穿节点', '引线都有归属'], tone: 'emerald', variant: 'tint' },
    { id: 'theme', label: '语义配色', items: ['tone 色族语义', '三档明暗层次', '深浅主题适配'], tone: 'violet', variant: 'tint' },
    { id: 'export', label: '字节确定', items: ['无随机与时间', '素材前缀隔离', '摘要对账稳定'], tone: 'teal', variant: 'tint' },
  ],
  base: {
    label: '零运行时依赖的确定性内核',
    sub: '纯函数 · 标准 Scene · 全链路可审计',
    tone: 'slate',
    variant: 'solid',
  },
});

export const scene = built.scene;
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
