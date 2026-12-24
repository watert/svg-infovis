// =====================================================================
// gallery/illustration-butterfly · 对称双翼对比资产包成图(illustration-kit 扩充)
//   bun run examples/gallery/illustration-butterfly.ts > /tmp/illustration-butterfly.svg
//
// 底图是 assets/illustrations/butterfly-compare/ 三件套: 左右燕尾双翼显式镜像对称,
// 中轴代表共同基准。示例用 palette 把左右翼换成紫/翡翠主题色, 左右槽位 + 中轴锚点
// 标注全部由宿主 Scene 托管并过 showcase 门禁。
// =====================================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildIllustrationScene, type IllustrationMeta } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner.js';
import { isMainModule } from '../../src/runtime.js';

const ASSET_DIR = new URL('../../assets/illustrations/butterfly-compare/', import.meta.url);
export const svgText = readFileSync(fileURLToPath(new URL('butterfly-compare.svg', ASSET_DIR)), 'utf8');
export const meta = JSON.parse(readFileSync(fileURLToPath(new URL('butterfly-compare.meta.json', ASSET_DIR)), 'utf8')) as IllustrationMeta;

export const built = buildIllustrationScene(svgText, meta, {
  title: '工程师的双翼: 深度与广度',
  palette: { primary: '#7c3aed', accent: '#059669' },
  callouts: [
    { slot: 'left_caption', text: '深度\n钻透底层原理\n建立技术壁垒' },
    { slot: 'right_caption', text: '广度\n理解业务全局\n跨界协同落地' },
    { anchor: 'axis_top', text: '共同的问题解决力' },
    { anchor: 'axis_bottom', text: '同源收束' },
  ],
  footer: '两翼一深一广, 共用同一根问题中轴',
});

export const { scene, options, plan } = built;

if (isMainModule(import.meta.url)) {
  runScene(scene, {
    ...options,
    extra: [
      `资产: ${meta.name} v${meta.version} viewBox ${meta.viewBox.join(' ')}`,
      `投影: inkRect ${plan.inkRect.x},${plan.inkRect.y} ${plan.inkRect.w}×${plan.inkRect.h}`,
      `锚点 ${Object.keys(plan.anchors).length} · 文字槽 ${Object.keys(plan.slots).length} · 文字 ${plan.textIds.length}`,
    ],
  });
}
