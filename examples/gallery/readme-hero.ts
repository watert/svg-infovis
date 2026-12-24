// =====================================================================
// gallery/readme-hero · README 首图 `assets/hero.svg` 的生成器
//   bun run examples/gallery/readme-hero.ts > assets/hero.svg
//
// 这张图证明什么: 不画元信息示意图, 直接复用仓内 4 张真实 gallery 示例的出图产物原样拼版 ——
//   左上 infographic-panels(双栏信息图) · 右上 lifecycle-agent-run(深色状态机生命周期)
//   左下 sequence-archify-style(时序泳道 · paper 网格) · 右下 value-chain(箭形价值链)
// 做法: 逐个以子进程跑示例脚本(`bun run <file>`, cwd = 仓根), 断言 exit 0 且 stdout 是完整 SVG,
//   再经 `embedAsset` 隔离 ID 后放进等比对齐的 2×2 卡片版式(每行共享同一高度、左右外缘对齐, 不拉伸)。
// 字节守卫在 `test/hero-svg.test.ts`: 任一示例或内核改了字节而主图没重出, 测试当场红。
// =====================================================================

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { textNote } from '../../src/knives/fit';
import { embedAsset, type EmbedAsset } from '../../src/embed/svg-asset';
import type { Scene } from '../../src/knives/audit';
import type { SceneEmbed } from '../../src/shapes/embed';
import type { Rect } from '../../src/geometry/vec';
import { round1 } from '../../src/geometry/vec';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

type PanelDef = { file: string; label: string; tag: string; accent: string };

const ROWS: readonly (readonly PanelDef[])[] = [
  [
    {
      file: 'examples/gallery/infographic-panels.ts', label: '双栏信息图',
      tag: 'infographic-panels.ts', accent: '#3b82f6',
    },
    {
      file: 'examples/gallery/lifecycle-agent-run.ts', label: '深色状态机 / 生命周期',
      tag: 'lifecycle-agent-run.ts', accent: '#10b981',
    },
  ],
  [
    {
      file: 'templates/sequence-archify-style.ts', label: '时序泳道',
      tag: 'sequence-archify-style.ts', accent: '#8b5cf6',
    },
    {
      file: 'examples/gallery/value-chain.ts', label: '箭形价值链',
      tag: 'value-chain.ts', accent: '#f59e0b',
    },
  ],
];

function runGallerySvg(file: string): string {
  const r = spawnSync('bun', ['run', file], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'buffer' });
  const stderr = r.stderr.toString('utf8');
  if (r.status !== 0) throw new Error(`readme-hero 子示例门禁没过: ${file} (exit ${r.status})\n${stderr}`);
  const svg = r.stdout.toString('utf8');
  const body = svg.trim().replace(/^<\?xml[^>]*\?>\s*/, '');
  if (!body.startsWith('<svg') || !svg.trim().endsWith('</svg>')) {
    throw new Error(`readme-hero 子示例 stdout 不是完整 SVG: ${file}`);
  }
  return svg;
}

const assetsByRow = ROWS.map((row) => row.map((p) => ({
  def: p,
  asset: embedAsset(runGallerySvg(p.file), { idPrefix: `hero-${p.file.split('/').pop()!.replace(/\.ts$/, '')}` }),
})));

// --- 等比 2×2 拼版几何(不拉伸, 行内同高, 行左右外缘精确对齐) ----------------------

const W = 1160;
const MARGIN = 28;
const GAP = 24;
const HEADER_H = 92;
const CARD_HEAD = 40;
const CARD_PAD_Y = 12;
const CARD_PAD_X = 12;
const IMAGE_SPAN = W - MARGIN * 2 - GAP - 4 * CARD_PAD_X;

type PlacedCard = { def: PanelDef; asset: EmbedAsset; cardRect: Rect; imgRect: Rect };

const placedRows: PlacedCard[][] = [];
let cursorY = HEADER_H;
for (const row of assetsByRow) {
  const aspects = row.map(({ asset }) => asset.viewBox.w / asset.viewBox.h);
  const h = round1(IMAGE_SPAN / (aspects[0]! + aspects[1]!));
  const cards = row.map(({ def, asset }, i): PlacedCard => {
    const w = round1(h * (asset.viewBox.w / asset.viewBox.h));
    // 右列右缘精确贴画布内右缘, 左列左缘精确贴左缘; 0.1px 级舍入差由 xMidYMid meet 吸收(不可见)
    const cardX = i === 0 ? MARGIN : round1(W - MARGIN - (w + CARD_PAD_X * 2));
    const cardW = round1(w + CARD_PAD_X * 2);
    const cardH = round1(CARD_HEAD + CARD_PAD_Y * 2 + h);
    const cardRect: Rect = { x: cardX, y: cursorY, w: cardW, h: cardH };
    const imgRect: Rect = {
      x: round1(cardX + CARD_PAD_X),
      y: round1(cursorY + CARD_HEAD + CARD_PAD_Y),
      w,
      h,
    };
    return { def, asset, cardRect, imgRect };
  });
  const actualGap = round1(cards[1]!.cardRect.x - (cards[0]!.cardRect.x + cards[0]!.cardRect.w));
  if (actualGap < GAP - 1) throw new Error(`readme-hero 行内卡片间隙异常: ${actualGap} (期望 ~${GAP})`);
  placedRows.push(cards);
  cursorY = round1(cursorY + cards[0]!.cardRect.h + GAP);
}
const H = round1(cursorY - GAP + MARGIN * 0.6);

const frameSvg = placedRows.flat().map(({ cardRect, def }) =>
  `<rect x="${cardRect.x}" y="${cardRect.y}" width="${cardRect.w}" height="${cardRect.h}" rx="12" fill="#ffffff" stroke="#d9e2ef" stroke-width="1.2"/>`
  + `<rect x="${round1(cardRect.x + 14)}" y="${round1(cardRect.y + CARD_HEAD - 1)}" width="26" height="3" rx="1.5" fill="${def.accent}"/>`,
).join('\n');

const embeds: SceneEmbed[] = [
  {
    id: 'hero-frame',
    rect: { x: 0, y: 0, w: W, h: H },
    asset: embedAsset(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${frameSvg}</svg>`, { idPrefix: 'hero-frame' }),
  },
  ...placedRows.flat().map((c, i): SceneEmbed => ({ id: `panel-${i}`, rect: c.imgRect, asset: c.asset })),
];

const texts = [
  textNote({
    id: 'hero-title', content: 'svg-infovis · 真实示例出图拼版',
    at: { x: MARGIN, y: 34 }, fontSize: 26, weight: 700, anchor: 'start', color: '#0f172a',
  }),
  textNote({
    id: 'hero-sub',
    content: '信息图 · 深色状态机 · 时序泳道 · 业务价值链 —— 四格原样取自仓内示例脚本导出产物, 全部通过几何门禁',
    at: { x: MARGIN, y: 66 }, fontSize: 13, weight: 400, anchor: 'start', color: '#52637a',
  }),
  ...placedRows.flat().map((c): ReturnType<typeof textNote> => {
    const y = round1(c.cardRect.y + 23);
    return textNote({
      id: `label-${c.def.file.split('/').pop()}`,
      content: c.def.label,
      at: { x: round1(c.cardRect.x + 16), y },
      fontSize: 14, weight: 700, anchor: 'start', color: '#1e293b',
    });
  }),
  ...placedRows.flat().map((c): ReturnType<typeof textNote> => textNote({
    id: `tag-${c.def.file.split('/').pop()}`,
    content: c.def.tag,
    at: { x: round1(c.cardRect.x + c.cardRect.w - 16), y: round1(c.cardRect.y + 23) },
    fontSize: 11, weight: 400, anchor: 'end', color: '#64748b',
  })),
];

export const scene: Scene = {
  width: W,
  height: H,
  nodes: [],
  edges: [],
  texts,
  embeds,
};

export const options = { level: 'showcase' as const, fit: false as const };
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
