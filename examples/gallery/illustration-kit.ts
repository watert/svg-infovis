// =====================================================================
// gallery/illustration-kit · 插画资产包协议成图(261224 issue 8)
//   bun run examples/gallery/illustration-kit.ts > /tmp/illustration-kit.svg
//
// 这张图证明: 静态无字 SVG + meta.json(anchors / slots / paletteSlots) 经
// `embedIllustration` / `buildIllustrationScene` 拼成一张成图, 文案与引出标注全部由宿主
// `Scene` 托管(走 `textNote` / `textFit`), 产物过 showcase 门禁 0 error。
//
// 底图是 `assets/illustrations/iceberg/` 三件套里的种子资产: 纯净无 `<text>` / `<tspan>`、
// 无 CSS var(), 单张 1.2KB(≤15KB 红线)。
// =====================================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildIllustrationScene } from '../../src/embed/illustration';
import { type IllustrationMeta } from '../../src/embed/illustration';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

const ASSET_DIR = new URL('../../assets/illustrations/iceberg/', import.meta.url);
export const svgText = readFileSync(fileURLToPath(new URL('iceberg.svg', ASSET_DIR)), 'utf8');
export const meta = JSON.parse(readFileSync(fileURLToPath(new URL('iceberg.meta.json', ASSET_DIR)), 'utf8')) as IllustrationMeta;

export const built = buildIllustrationScene(svgText, meta, {
  title: 'AI 能力值被低估的冰山模型',
  callouts: [
    { slot: 'above_label', text: '显性能力\n只占 20%' },
    { slot: 'below_label', text: '隐性成本与阻力\n才是水下主体' },
  ],
  footer: '水线之上是演示, 水线之下是组织与算力',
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
