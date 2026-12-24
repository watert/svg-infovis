// =====================================================================
// gallery/illustration-puzzle · 四块拼图资产包成图(illustration-kit 扩充)
//   bun run examples/gallery/illustration-puzzle.ts > /tmp/illustration-puzzle.svg
//
// 底图是 assets/illustrations/puzzle-2x2/ 三件套: 四块真正共用三次贝塞尔边界的
// 风车咬合拼图, 纯净无字、无 CSS var()。四个象限各配一个左右留白文字槽(slot),
// 全部文案由宿主 Scene 托管并过 showcase 门禁。
// =====================================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildIllustrationScene, type IllustrationMeta } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner.js';
import { isMainModule } from '../../src/runtime.js';

const ASSET_DIR = new URL('../../assets/illustrations/puzzle-2x2/', import.meta.url);
export const svgText = readFileSync(fileURLToPath(new URL('puzzle-2x2.svg', ASSET_DIR)), 'utf8');
export const meta = JSON.parse(readFileSync(fileURLToPath(new URL('puzzle-2x2.meta.json', ASSET_DIR)), 'utf8')) as IllustrationMeta;

export const built = buildIllustrationScene(svgText, meta, {
  title: '好产品的四块拼图',
  callouts: [
    { slot: 'left_top', text: '用户洞察\n找准真痛点\n不做伪需求' },
    { slot: 'right_top', text: '技术可行\n工程能落地\n架构可演进' },
    { slot: 'left_bottom', text: '商业闭环\n价值能定价\n增长可持续' },
    { slot: 'right_bottom', text: '体验细节\n上手零门槛\n留存有口碑' },
  ],
  footer: '四块缺一不可: 缺一块, 产品闭环就合不上',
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
