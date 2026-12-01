// =====================================================================
// infographic-panels · 双栏信息图(office 风总览图)的完整版式
//
// 这张图证明什么: 一张"左格局 / 右流转"的分栏信息图, 几何**全部可复算**而没有一处猜出来的值 ——
// 盒宽盒高走 nodeFit, 列宽取该列内容的 max, 端口比例从 rect 现算, 面板用 frame:'declared'
// 保住版式, fan-out 与汇合靠共享端点自动出"主干 + 分叉"。
//
// 主题是**虚构的**(一档独立播客的更新链路), 与任何真实产品 / 公司无关 —— 它只用来承载版式。
//
// 四条纪律(261201 从一张真实双栏图里抽出来, 每条都对应一次实测翻车):
//   ① 盒尺寸: 表里写的是**版式下限**, 实际取 `max(下限, nodeFit)`; 列宽/行高再取该列/该行的 max
//      —— 逐格用 fit、列宽却写死, 右缘必然参差(实测一排差 20px, 直接顶穿面板内距)
//   ② 端口: 一律给比例 `t`, 绝不给绝对 `at` —— 盒高被 nodeFit 顶开时 `at` 会落到盒外, 引擎 clamp
//      后吐出"先横出去再折回来"的残折, 而**门禁不报**(它看到的是一条合法折线, 只是丑)
//   ③ 面板: `frame: 'declared'` —— 不写就被 `fitGroupFrames` 按成员并集反推, 作者定的版式当场作废
//   ④ 两条边从**同一张面**出发时, 谁先折谁后折要各给一条腰线: 否则引擎把两段画在同一根竖线上,
//      报 `edge_overlap` 的 collinear(实测 12px 重叠)。这里的做法是让它们从不同面出, 一个 top 一个 right
//
//   白名单(门禁报但有意如此):
//   · `mixed_cluster_row` —— 双栏**并排**就是这张图的全部版式, 两栏天然跨同样几层
//   · `long_edge` —— 页眉那条分隔线横跨全图, 它是版式基准线, 不是关系边
//
//   bun run examples/gallery/infographic-panels.ts > /tmp/panels.svg
// =====================================================================

import {
  THEMES, edgeLabel, nodeFit, routeOrthogonal, textFit,
  round1, type Pt, type Rect, type Scene, type SceneEdge, type SceneNode, type SceneText, type Side, type Theme,
} from '../../src/index';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

const LEVEL = 'showcase' as const;

// --- 主题: 暖白纸底 + UI 观感的灰阶(不用 mono 栈: 这是 dense 信息图, 不是抄录风) ---
const theme: Theme = { ...THEMES.light, canvas: '#faf8f4', groupStroke: '#dcd7cc', groupText: '#6b6558' };

// --- 盒表: 只声明"在第几列 / 第几行", 尺寸与坐标全部由内容反算 --------------
type Box = {
  id: string; col: number; row?: number; y?: number; label: string; sub?: string;
  tone?: SceneNode['tone']; variant?: 'outline' | 'tint' | 'solid';
};

// 版式旋钮(作者决策, 不是算出来的量)
const PAD = 24;            // 面板内距 —— showcase 档的门禁下限也是 24, 两边同源
const COL_GAP = 14;        // 列缝(左栏); 右栏用 RGAP 更松
const RGAP = 44;
const ROW_GAP = 56;        // 层间走廊: 要有空间放箭头与层标签
const MIN_W = 96, MIN_H = 76;
const LAYER_BAND = 44;   // 层标签独占一列(它压不住盒子, 因为盒子根本不在那一列)
const RULE_Y = 162;

const PANEL_A: Rect = { x: 44, y: 190, w: 476, h: 480 };    // 左: 三个层次
const PANEL_B: Rect = { x: 540, y: 190, w: 716, h: 480 };   // 右: 端到端流转

// 左栏: 3 列 × 3 行 —— 规则栅格, 所以 row 必填(右栏的不规则盒才用单独的 y)
type LayeredBox = Box & { row: number };
const A_BOXES: LayeredBox[] = [
  { id: 'tape', col: 0, row: 0, tone: 'slate', label: '**录音母带**', sub: '按集归档' },
  { id: 'memo', col: 1, row: 0, tone: 'slate', label: '**口述备忘**', sub: '随手录的片段' },
  { id: 'index', col: 2, row: 0, tone: 'slate', label: '**旧集索引**', sub: '按主题挂钩' },

  { id: 'rough', col: 0, row: 1, tone: 'blue', variant: 'tint', label: '**粗剪**', sub: '去口癖与停顿' },
  { id: 'mix', col: 1, row: 1, tone: 'blue', variant: 'tint', label: '**混音**', sub: '压限 · 响度' },
  { id: 'music', col: 2, row: 1, tone: 'blue', variant: 'tint', label: '**配乐**', sub: '片头与垫乐' },

  { id: 'episode', col: 0, row: 2, tone: 'emerald', variant: 'tint', label: '**正片**', sub: '主节目' },
  { id: 'clip', col: 1, row: 2, tone: 'emerald', variant: 'tint', label: '**切片**', sub: '短视频二创' },
  { id: 'skip', col: 2, row: 2, tone: 'slate', label: '**不做 · 日更**', sub: '刻意不排班' },
];

// 右栏: 4 列(入口 / 三源 / 中枢与归档 / 出口), 行由各自的 y 定(中枢与入口跨行)
// 右栏的行不是规则栅格(中枢跨行, 入口骑中枢中线), 所以逐盒给 y —— 那本就是作者决策
const B_BOXES: Box[] = [
  { id: 'rec', col: 0, y: 415, tone: 'slate', label: '**录音笔**', sub: '一键开录\n不打断思路' },
  { id: 'wav', col: 1, y: 254, tone: 'slate', label: '**录音文件**', sub: '分轨 + 时间戳' },
  { id: 'asr', col: 1, y: 364, tone: 'slate', label: '**转写稿**', sub: '带时间码' },
  { id: 'topic', col: 1, y: 474, tone: 'amber', variant: 'tint', label: '**选题池**', sub: '待排的候选题' },
  { id: 'hub', col: 2, y: 364, tone: 'slate', variant: 'solid', label: '**剪辑中枢**\n定剪 · 过审 · 排期', sub: '一份工程文件说了算' },
  { id: 'archive', col: 2, y: 560, tone: 'slate', label: '**归档**', sub: '母带 + 工程 + 稿件' },
  { id: 'publish', col: 3, y: 394, tone: 'emerald', variant: 'tint', label: '**正片发布**', sub: '主 feed + 站内' },
  { id: 'feedback', col: 3, y: 490, tone: 'blue', variant: 'tint', label: '**听众反馈**', sub: '评论 · 来信 · 点播' },
];

// --- 一次量完: 每个盒的实测尺寸(这是"先量后排"那一步, 别跳过) ------------
const fits = new Map<string, { w: number; h: number }>();
const fitOf = (b: Box) => {
  let f = fits.get(b.id);
  if (!f) {
    f = nodeFit({ label: b.label, sub: b.sub, level: LEVEL });
    fits.set(b.id, f);
  }
  return f;
};

/** 一列宽 = 该列所有盒的 max(下限, nodeFit) —— 逐格用 fit、列宽写死, 右缘必然参差 */
const colWidth = (boxes: Box[], col: number) =>
  Math.max(MIN_W, ...boxes.filter((b) => b.col === col).map((b) => fitOf(b).w));

const rects: Record<string, Rect> = {};
const nodes: SceneNode[] = [];

// 左栏: 列左缘累加(缝 = COL_GAP), 行顶边累加(缝 = ROW_GAP)
const aCols = [0, 1, 2].map((c) => colWidth(A_BOXES, c));
const aRows = [0, 1, 2].map((r) =>
  Math.max(MIN_H, ...A_BOXES.filter((b) => b.row === r).map((b) => fitOf(b).h)));
const aX = [PANEL_A.x + PAD + LAYER_BAND];
for (let i = 1; i < aCols.length; i++) aX.push(aX[i - 1] + aCols[i - 1] + COL_GAP);
const aY = [PANEL_A.y + PAD + 16];                   // +16: 面板标签占掉框顶那一截
for (let i = 1; i < aRows.length; i++) aY.push(aY[i - 1] + aRows[i - 1] + ROW_GAP);

for (const b of A_BOXES) {
  const r = { x: aX[b.col], y: aY[b.row], w: aCols[b.col], h: aRows[b.row] };
  rects[b.id] = r;
  nodes.push({ id: b.id, rect: r, label: b.label, sub: b.sub, tone: b.tone, variant: b.variant });
}

// 右栏: 前两列左累加, 末列**右对齐**到面板内距(右缘才齐)
const bCols = [0, 1, 2, 3].map((c) => colWidth(B_BOXES, c));
const bX = [PANEL_B.x + PAD];
for (let i = 1; i < 3; i++) bX.push(bX[i - 1] + bCols[i - 1] + RGAP);
bX[3] = PANEL_B.x + PANEL_B.w - PAD - bCols[3];

for (const b of B_BOXES) {
  const r = { x: bX[b.col], y: b.y ?? 0, w: bCols[b.col], h: fitOf(b).h };
  rects[b.id] = r;
  nodes.push({ id: b.id, rect: r, label: b.label, sub: b.sub, tone: b.tone, variant: b.variant });
}

// 入口骑中枢的中线: 主干才会是一条水平直线, 而不是先上后下的折线
rects.rec = { ...rects.rec, y: round1(rects.hub.y + rects.hub.h / 2 - rects.rec.h / 2) };
nodes.find((n) => n.id === 'rec')!.rect = rects.rec;
// 归档落在中枢正下方: 底面出、顶面进, 一条竖直直线
rects.archive = { ...rects.archive, x: rects.hub.x, y: rects.hub.y + rects.hub.h + 62 };
nodes.find((n) => n.id === 'archive')!.rect = rects.archive;

const cx = (id: string) => rects[id].x + rects[id].w / 2;
const cy = (id: string) => rects[id].y + rects[id].h / 2;

/** 面上的一点: 给 side + 绝对目标(横向面给 y), 内部换算成**比例 t** —— 盒高变了也不会错位 */
const P = (id: string, side: Side, target?: number) => {
  if (target === undefined) return { side };
  const r = rects[id];
  const horiz = side === 'left' || side === 'right';
  return { side, t: horiz ? (target - r.y) / r.h : (target - r.x) / r.w };
};

// --- 边 ------------------------------------------------------------------
const edges: SceneEdge[] = [];
const labels: ReturnType<typeof edgeLabel>[] = [];

const link = (id: string, from: string, fs: ReturnType<typeof P>, to: string, ts: ReturnType<typeof P>,
  o: { via?: Pt[]; label?: string } = {}) => {
  const r = routeOrthogonal({ from: rects[from], fromPort: fs, to: rects[to], toPort: ts, via: o.via });
  edges.push({ id, from, to, points: r.points });
  if (o.label) labels.push(edgeLabel({ id, points: r.points }, o.label));
};

// 左栏: 层与层之间一条直下(层内三格并列, 不连线)
link('f1', 'memo', P('memo', 'bottom'), 'mix', P('mix', 'top'));
link('f2', 'mix', P('mix', 'bottom'), 'clip', P('clip', 'top'));

// 右栏 · 入口 fan-out(共享端点 = 主干 + 分叉)
link('e1', 'rec', P('rec', 'right'), 'wav', P('wav', 'left'));
link('e2', 'rec', P('rec', 'right'), 'asr', P('asr', 'left'));
link('e3', 'rec', P('rec', 'right'), 'topic', P('topic', 'left'));

// 三源汇入中枢(共享端点 = 汇合)
link('e4', 'wav', P('wav', 'right'), 'hub', P('hub', 'left'));
link('e5', 'asr', P('asr', 'right'), 'hub', P('hub', 'left'));
link('e6', 'topic', P('topic', 'right'), 'hub', P('hub', 'left'));

// 中枢三条去向: 发布(走顶面) / 反馈(走右面) / 归档(走底面)
// —— 发布与反馈若都从右面出, 引擎会把两段折在同一根竖线上(实测 collinear 12px)
link('e7', 'hub', P('hub', 'right'), 'publish', P('publish', 'left', cy('publish')));
// 反馈走在"中枢与出口列之间"那条走廊(显式 via): 让引擎自由路由时它会绕到画布最右缘再折回来
const cortX = rects.hub.x + rects.hub.w + 26;
link('e8', 'hub', P('hub', 'top', cx('hub')), 'feedback', P('feedback', 'left', cy('feedback')),
  { via: [{ x: cx('hub'), y: rects.hub.y - 18 }, { x: cortX, y: rects.hub.y - 18 }, { x: cortX, y: cy('feedback') }] });
link('e9', 'hub', P('hub', 'bottom'), 'archive', P('archive', 'top'));

// 发布 → 反馈 → 选题池: 这一轮的反馈回到下一轮的候选池(虚线闭环)
link('e10', 'publish', P('publish', 'bottom'), 'feedback', P('feedback', 'top'));
// 回流走**底部走廊**: 横线落在归档之下(每条都用 rect 现算, 不写死像素)
const backY = rects.archive.y + rects.archive.h + 18;
link('e11', 'feedback', P('feedback', 'bottom'), 'topic', P('topic', 'bottom'),
  { via: [{ x: cx('feedback'), y: backY }, { x: cx('topic'), y: backY }], label: '下一轮' });

// --- 面板 + 层标签 + 页眉 ------------------------------------------------
const groups = [
  { id: 'panelA', rect: PANEL_A, frame: 'declared' as const, label: '一、内容资产的三个层次',
    contains: A_BOXES.map((b) => b.id) },
  { id: 'panelB', rect: PANEL_B, frame: 'declared' as const, label: '二、从按下录音键到下一期选题',
    contains: B_BOXES.map((b) => b.id) },
];

const texts: SceneText[] = [];
const txt = (id: string, content: string, x: number, yTop: number,
  o: { size?: number; weight?: number; anchor?: 'start' | 'middle' | 'end'; color?: string } = {}) => {
  const size = o.size ?? 11, weight = o.weight ?? 400, anchor = o.anchor ?? 'start';
  const f = textFit({ content, fontSize: size, weight, anchor });
  const rx = anchor === 'start' ? x : anchor === 'end' ? x - f.w : x - f.w / 2;
  texts.push({ id, rect: { x: rx, y: yTop, w: f.w, h: f.h }, text: content, fontSize: size, weight, anchor, color: o.color });
};

txt('t.main', '一档独立播客的更新链路', 44, 58, { size: 26, weight: 700, color: '#241f19' });
txt('t.sub', '素材 → 加工 → 分发, 以及听众反馈回到下一轮选题的闭环', 48, 116, { size: 15, color: '#6a6153' });
txt('t.en1', 'WORKFLOW BLUEPRINT v1.0', 1256, 58, { size: 10, anchor: 'end', color: '#8a8171' });
txt('t.en2', 'PODCAST PRODUCTION (FICTIONAL)', 1256, 76, { size: 10, anchor: 'end', color: '#8a8171' });

// 层标签: 竖列在盒子左外侧, 与所在层共中线 —— 层带的分段感靠它, 不靠组框
['素材层', '加工层', '分发层'].forEach((label, i) => {
  const f = textFit({ content: label, fontSize: 11 });
  txt(`t.layer${i}`, label, PANEL_A.x + PAD, aY[i] + aRows[i] / 2 - f.h / 2, { size: 11, color: '#8a8171' });
});

// 页眉分隔线(版式基准线: noCheck + end:'none')
edges.push({ id: 'rule', points: [{ x: PANEL_A.x, y: RULE_Y }, { x: PANEL_B.x + PANEL_B.w, y: RULE_Y }], noCheck: true });

const scene: Scene = { width: 1300, height: 740, nodes, edges, labels, texts, groups };

export { scene };
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, {
    level: LEVEL, theme, fit: { padding: 28, bleed: 1 },
    title: '双栏信息图 · 三个层次与端到端流转',
    grid: { style: 'dot', step: 14 },
    edgeStyles: {
      rule: { end: 'none', width: 1, color: '#d8d2c6' },
      e11: { dash: '5 4', end: 'arrow-line' },
    },
    groupStyles: {
      panelA: { stroke: '#dcd7cc', strokeWidth: 1.2, radius: 14, dash: 'none', fontSize: 13, labelWeight: 700, labelFill: '#4a4438' },
      panelB: { stroke: '#dcd7cc', strokeWidth: 1.2, radius: 14, dash: 'none', fontSize: 13, labelWeight: 700, labelFill: '#4a4438' },
    },
    nodeStyles: {
      // "刻意不做"的那一格: 虚线 + 淡填充, 与实心候选区分(语义是"这一格退出了排班")
      skip: { dash: '7 5', stroke: '#b9b2a4', fill: '#f2eee6' },
    },
  });
}
