// =====================================================================
// gallery/default-light · 纯缺省观感参考图(虚构题材: 清晨面包房的三步流程)
//   bun run examples/gallery/default-light.ts > /tmp/default-light.svg
//
// 这张图证明什么: **用户零配置拿到的那张图长什么样** —— 全图只写几何与内容, 样式一处都不覆盖:
//   · 主题走出口缺省(`DEFAULT_THEME` = `THEMES.light`): 画布 / 节点描边 / 边线 / 标签底全部取默认槽
//   · 字号走缺省(`NODE_TEXT_LAYOUT` 13 号主标签 / 次标签小两号; 组标题 / 边标签 / 旁注各自缺省)
//   · 组框走缺省样式(无 `groupStyles` 覆盖), 框体是 `fitGroupFrames` 按成员并集 + 默认 pad 派生的
//   · 出口只给 `level: 'showcase'` + `fit: true`, 没有 `theme` / `nodeStyles` / `edgeStyles`
//
// 它是 skill 参考图里唯一一张"原样默认"的基线: 其余几张各钉一种能力/主题, 只有它回答
// "什么都不调, 默认装配是什么样"。改内核缺省(颜色 / 线宽 / 字号 / 组框)时这张图会跟着变字节。
//
// 版式(全是派生量, 手写数字只剩下面的具名作者决策):
//   3 个节点竖排(`nodeFit` 取大统一盒 → `packCol` 摆位)→ 组框 `fitGroupFrames` 包住三者 →
//   2 条边 `routeOrthogonal` 直连相邻两面(一条带中文边标签)→ 一条旁注 `textNote` 挂组框正下方。
// =====================================================================

import {
  DEFAULT_THEME, GROUP_FIT_PAD, THEMES, below, edgeLabel, fitGroupFrames, nodeFit, packCol, rectCenter,
  routeOrthogonal, textFit, textNote,
  type Rect, type Scene, type SceneEdge, type SceneGroup, type SceneLabel, type SceneNode, type SceneText,
} from '../../src/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

const LEVEL = 'showcase' as const;

// --- 作者决策: 内容与两个版式常量 ---------------------------------------------

/** 三步流程(虚构小店): 主标签 + 次标签 —— 盒尺寸与字都从它来, 字号不覆盖 = 默认 13 */
const STEPS = [
  { id: 'ferment', label: '和面发酵', sub: '冷藏慢发酵 12 小时' },
  { id: 'shape', label: '整形割包', sub: '割出叶脉纹' },
  { id: 'bake', label: '进炉烘烤', sub: '230°C · 18 分钟' },
] as const;

const GAP = 56;                 // 节点之间的竖直走廊: 装得下边标签 + 门禁净空
const NOTE_GAP = 28;            // 组框底边到旁注的缝
const GROUP_TITLE = '清晨后厨';
const EDGE_LABEL = '醒面 40 分钟';
const NOTE = '虚构小店的一条流程 —— 零覆盖: 主题 / 字号 / 组框样式全走缺省。';

// --- ① 盒: 尺寸按内容反算, 取最大那份让三个盒齐整 ---------------------------

const fits = STEPS.map((s) => nodeFit({ label: s.label, sub: s.sub, level: LEVEL }));
const BOX = { w: Math.max(...fits.map((f) => f.w)), h: Math.max(...fits.map((f) => f.h)) };

// --- ② 摆位: 竖排一列(packCol 的中心线就是整列的轴) --------------------------

const col = packCol({ items: [BOX, BOX, BOX], gap: GAP, x: 0, y0: 0, align: 'center' });
const rects = col.rects;
const nodes: SceneNode[] = STEPS.map((s, i) => ({ id: s.id, rect: rects[i], label: s.label, sub: s.sub }));

// --- ③ 组框: 只声明成员与标题, 框体由内核算(默认 pad) ------------------------

const groups: SceneGroup[] = [{
  id: 'kitchen', rect: { x: 0, y: 0, w: 0, h: 0 },   // 占位: 由 fitGroupFrames 按成员并集 + 默认 pad 派生
  label: GROUP_TITLE,
  labelPlacement: 'inner',
  contains: STEPS.map((s) => s.id),
}];
// 先用成员盒派生框, 再把框与节点一起挪到原点右下(派生后坐标还在列顶, 平移到留白内交给出口 fit)
const scaffold: Scene = { width: 0, height: 0, nodes, edges: [], groups };
const framed = fitGroupFrames(scaffold, { pad: GROUP_FIT_PAD }).scene;
const frame: Rect = framed.groups![0].rect;

// --- ④ 边: 相邻两盒直面直连(端口同轴 ⇒ 天然一条竖直线, 不折) ----------------

const route = (from: Rect, to: Rect) =>
  routeOrthogonal({ from, fromPort: { side: 'bottom' }, to, toPort: { side: 'top' } });
const r1 = route(rects[0], rects[1]);
const r2 = route(rects[1], rects[2]);
const edges: SceneEdge[] = [
  { id: 'e-ferment-shape', from: 'ferment', to: 'shape', points: r1.points },
  { id: 'e-shape-bake', from: 'shape', to: 'bake', points: r2.points },
];
// 边标签里唯一一条: 中文文案, 落位与遮罩尺寸都走 `edgeLabel` 缺省(骑在边中点)
const labels: SceneLabel[] = [edgeLabel({ id: 'e-ferment-shape', points: r1.points }, EDGE_LABEL)];

// --- ⑤ 旁注: 挂组框正下方(尺寸 `textFit` + 落位 `below` 居中) ----------------

const noteFit = textFit({ content: NOTE });
const noteRect = below(frame, { w: noteFit.w, h: noteFit.h }, NOTE_GAP);
const texts: SceneText[] = [textNote({ id: 'note', content: NOTE, at: rectCenter(noteRect) })];

export const scene: Scene = {
  width: 0,                  // 交给出口 `fit: true` 按内容重定(先 fit 再审)
  height: 0,
  nodes,
  edges,
  groups: framed.groups,
  labels,
  texts,
};

if (isMainModule(import.meta.url)) {
  // 自检走 stderr(图走 stdout): 缺省主题与派生框各报一笔, 方便核对"零覆盖"口径
  if (DEFAULT_THEME !== THEMES.light) console.error('⚠ 缺省主题已不是 THEMES.light —— 本参考图的基线需要复核');
  console.error(`default-light · 盒 ${BOX.w}×${BOX.h} · 组框 ${frame.w}×${frame.h}(默认 pad ${GROUP_FIT_PAD})`);
  runScene(scene, {
    level: LEVEL,
    fit: true,
    title: '缺省观感参考图 · 清晨后厨',
    extra: [`节点 ${nodes.length} · 组 ${groups.length} · 边 ${edges.length} · 边标签 ${labels.length} · 旁注 ${texts.length}`],
  });
}
