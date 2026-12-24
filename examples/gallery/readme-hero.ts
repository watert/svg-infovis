// =====================================================================
// gallery/readme-hero · README 首图 `assets/hero.svg` 的生成器(261224 起)
//   bun run examples/gallery/readme-hero.ts > assets/hero.svg
//
// 这张图证明什么: 一张图同时亮出 `./patterns` 的四种主力视觉骨架 ——
//   ① 箭形价值链 `buildValueChainScene`   ② 逻辑金字塔 `buildTrapezoidScene`
//   ③ 闭环飞轮   `buildFlywheelScene`     ④ 插画资产包 `buildIllustrationScene`(puzzle-2x2)
// 四份 Builder 各自先过 `exportScene`(showcase, draft=false), 再经 `embedAsset` 隔离 ID 拼进
// 一张 1080×928 的能力总览图; 卡片外框与页眉由宿主 Scene 统一持有。
// 字节守卫在 `test/hero-svg.test.ts`: 产物变了没重出 `assets/hero.svg`, 测试当场红。
// =====================================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { textNote } from '../../src/knives/fit';
import { embedAsset } from '../../src/embed/svg-asset';
import { exportScene } from '../../src/export';
import { buildIllustrationScene } from '../../src/embed/illustration';
import type { IllustrationMeta } from '../../src/embed/illustration';
import { buildValueChainScene, buildTrapezoidScene, buildFlywheelScene } from '../../src/patterns/index';
import type { Scene } from '../../src/knives/audit';
import type { SceneEmbed } from '../../src/shapes/embed';
import type { Rect } from '../../src/geometry/vec';
import { round1 } from '../../src/geometry/vec';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

const TIGHT_FIT = { padding: 8, bleed: 0 } as const;

function toPanelSvg(built: { scene: Scene; options: Parameters<typeof exportScene>[1] }): string {
  const r = exportScene(built.scene, { ...built.options, fit: TIGHT_FIT });
  if (r.draft || !r.report.pass) throw new Error(`readme-hero 子图没过门禁: ${built.scene.width}×${built.scene.height}`);
  return r.svg;
}

const valueChain = buildValueChainScene({
  fit: TIGHT_FIT,
  stages: [
    { id: 'ask', label: '声明', sub: '只写业务 Spec', tone: 'blue', variant: 'tint' },
    { id: 'fit', label: '反算', sub: '盒宽自动解算', tone: 'emerald', variant: 'tint' },
    { id: 'route', label: '路由', sub: '正交折点解算', tone: 'amber', variant: 'tint' },
    { id: 'audit', label: '门禁', sub: 'showcase 交付', tone: 'violet', variant: 'solid' },
  ],
  cardsByStage: {
    ask: [
      { id: 'ask-c', label: '拓扑与文案', sub: '零手写折点', tone: 'blue', variant: 'outline' },
      { id: 'ask-c2', label: '显式 Spec', sub: '可 review 可 diff', tone: 'slate', variant: 'outline' },
    ],
    fit: [
      { id: 'fit-c', label: 'nodeFit', sub: '中文宽实测', tone: 'emerald', variant: 'outline' },
      { id: 'fit-c2', label: 'measureText', sub: '同源度量', tone: 'slate', variant: 'outline' },
    ],
    route: [
      { id: 'route-c', label: 'routeOrthogonal', sub: '腰线与端口', tone: 'amber', variant: 'outline' },
      { id: 'route-c2', label: 'routeCorridor', sub: '跨栏分 lane', tone: 'slate', variant: 'outline' },
    ],
    audit: [
      { id: 'audit-c', label: 'exportScene', sub: '25 码全过', tone: 'violet', variant: 'outline' },
      { id: 'audit-c2', label: 'plan 读数', sub: '坐标可追责', tone: 'slate', variant: 'outline' },
    ],
  },
});

const pyramid = buildTrapezoidScene({
  mode: 'pyramid',
  minTopWidth: 168,
  maxBottomWidth: 350,
  layerH: 56,
  layerGap: 7,
  fit: TIGHT_FIT,
  layers: [
    { id: 'p1', label: '方向共识', sub: '取舍同频', tone: 'violet', variant: 'solid' },
    { id: 'p2', label: '系统设计', sub: '契约先行', tone: 'blue', variant: 'tint' },
    { id: 'p3', label: '工程执行', sub: '小步集成', tone: 'teal', variant: 'tint' },
    { id: 'p4', label: '质量地基', sub: '评审与测试', tone: 'amber', variant: 'tint' },
  ],
  callouts: {
    p1: '先定不做什么',
    p2: '边界先于实现',
    p3: '反馈不过夜',
    p4: '底线自动兜底',
  },
});

const flywheel = buildFlywheelScene({
  center: '增长\n飞轮',
  outerRadius: 156,
  innerRadius: 98,
  gapAngleDeg: 7,
  calloutWidth: 128,
  fit: TIGHT_FIT,
  steps: [
    { id: 's1', label: '严选供给', tone: 'emerald', variant: 'solid' },
    { id: 's2', label: '稳定出品', tone: 'teal', variant: 'solid' },
    { id: 's3', label: '久坐体验', tone: 'blue', variant: 'solid' },
    { id: 's4', label: '熟客口碑', tone: 'violet', variant: 'solid' },
    { id: 's5', label: '复购反哺', tone: 'amber', variant: 'solid' },
  ],
});

const PUZZLE_DIR = new URL('../../assets/illustrations/puzzle-2x2/', import.meta.url);
const puzzleSvg = readFileSync(fileURLToPath(new URL('puzzle-2x2.svg', PUZZLE_DIR)), 'utf8');
const puzzleMeta = JSON.parse(
  readFileSync(fileURLToPath(new URL('puzzle-2x2.meta.json', PUZZLE_DIR)), 'utf8'),
) as IllustrationMeta;
const puzzle = buildIllustrationScene(puzzleSvg, puzzleMeta, {
  level: 'showcase',
  callouts: [
    { slot: 'left_top', text: '用户洞察\n找准真痛点' },
    { slot: 'left_bottom', text: '商业闭环\n价值可定价' },
    { slot: 'right_top', text: '技术可行\n工程能落地' },
    { slot: 'right_bottom', text: '体验细节\n留存有口碑' },
  ],
});

// --- 拼版外框: 1080×960, 2×2 卡片墙 -------------------------------------------

const W = 1080;
const H = 956;
const MARGIN = 28;
const GAP = 22;
const CARD_W = (W - MARGIN * 2 - GAP) / 2;   // 501
const CARD_H = 382;
const CARD_HEAD_H = 52;
const ROW0_Y = 96;
const cardPos = [
  { x: MARGIN, y: ROW0_Y },
  { x: round1(MARGIN + CARD_W + GAP), y: ROW0_Y },
  { x: MARGIN, y: round1(ROW0_Y + CARD_H + GAP) },
  { x: round1(MARGIN + CARD_W + GAP), y: round1(ROW0_Y + CARD_H + GAP) },
];

const TITLES = [
  { kicker: '01 · 箭形价值链', title: 'buildValueChainScene', accent: '#3b82f6' },
  { kicker: '02 · 逻辑金字塔', title: 'buildTrapezoidScene', accent: '#8b5cf6' },
  { kicker: '03 · 闭环飞轮', title: 'buildFlywheelScene', accent: '#10b981' },
  { kicker: '04 · 隐喻插画组装', title: 'buildIllustrationScene + meta', accent: '#f59e0b' },
];

// 卡片外框纯几何底图(圆角白卡 + 顶部 3px 强调条), 走同一素材链垫底
const frameMarkup = cardPos.map((p, i) => {
  const t = TITLES[i];
  return `<rect x="${p.x}" y="${p.y}" width="${CARD_W}" height="${CARD_H}" rx="12" fill="#ffffff" stroke="#dbe3ef" stroke-width="1.2"/>`
    + `<path d="M ${p.x + 12} ${p.y + 1.5} L ${round1(p.x + CARD_W - 12)} ${p.y + 1.5}" stroke="${t.accent}" stroke-width="3" stroke-linecap="round"/>`;
}).join('\n');
const frameAsset = embedAsset(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${frameMarkup}</svg>`,
  { idPrefix: 'hero-frame' },
);

const subs = [
  { built: valueChain, prefix: 'hero-vc' },
  { built: pyramid, prefix: 'hero-pyr' },
  { built: flywheel, prefix: 'hero-fly' },
  { built: puzzle, prefix: 'hero-puz' },
].map(({ built, prefix }, i) => {
  const asset = embedAsset(toPanelSvg(built), { idPrefix: prefix });
  const vbW = asset.viewBox.w;
  const vbH = asset.viewBox.h;
  const body: Rect = {
    x: round1(cardPos[i].x + 14),
    y: round1(cardPos[i].y + CARD_HEAD_H + 2),
    w: round1(CARD_W - 28),
    h: round1(CARD_H - CARD_HEAD_H - 18),
  };
  const scale = Math.min(body.w / vbW, body.h / vbH);
  const w = round1(vbW * scale);
  const h = round1(vbH * scale);
  const rect: Rect = {
    x: round1(body.x + (body.w - w) / 2),
    y: round1(body.y + (body.h - h) / 2),
    w,
    h,
  };
  const e: SceneEmbed = { id: prefix, rect, asset };
  return e;
});

const headerTexts = [
  textNote({
    id: 'hero-title', content: 'svg-infovis · 声明几何, 自带门禁',
    at: { x: MARGIN, y: 38 }, fontSize: 27, weight: 700, anchor: 'start', color: '#0f172a',
  }),
  textNote({
    id: 'hero-sub',
    content: '零运行时依赖 · 字节确定 · ./patterns 场景 Builder × 几何审计 × 插画资产包',
    at: { x: MARGIN, y: 73 }, fontSize: 13, weight: 400, anchor: 'start', color: '#52637a',
  }),
  ...TITLES.flatMap((t, i) => [
    textNote({
      id: `card-kicker-${i}`, content: t.kicker,
      at: { x: round1(cardPos[i].x + 18), y: round1(cardPos[i].y + 21) },
      fontSize: 15, weight: 700, anchor: 'start', color: '#1e293b',
    }),
    textNote({
      id: `card-api-${i}`, content: t.title,
      at: { x: round1(cardPos[i].x + CARD_W - 18), y: round1(cardPos[i].y + 22) },
      fontSize: 11.5, weight: 400, anchor: 'end', color: '#64748b',
    }),
  ]),
];

export const scene: Scene = {
  width: W,
  height: H,
  nodes: [],
  edges: [],
  texts: headerTexts,
  embeds: [
    { id: 'hero-frame', rect: { x: 0, y: 0, w: W, h: H }, asset: frameAsset },
    ...subs,
  ],
};

export const options = { level: 'showcase' as const, fit: false as const };
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
