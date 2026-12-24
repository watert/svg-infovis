// =====================================================================
// knives/corridor · 多边跨栏走廊路由助手的判据(issue 3 · 第 1 项)
//
// 覆盖 issue 要求的 5 类场景 + 确定性与模板门禁:
//   ① 同行直连(0 折弯直线, 不占 lane)
//   ② 交叉错行(独立 lane, 按起终点位置有序排布, 间距 ≥ LANE_STEP_MIN)
//   ③ 共享端行 t 错开(同端行 y 的端口居中摊开, 横段不共线)
//   ④ 带中文标签(竖线段标签显式旋转 -90°, 遮罩不压面板竖框线; 直线标签落走廊中轴)
//   ⑤ 走廊过窄报错(lane 装不下 / 标签遮罩装不下 → 结构化诊断, 不静默硬塞)
//   ⑥ 确定性 + barrel 同绑定 + templates/panels.ts 的 showcase 门禁(0 error, 3 条白名单 warning)
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  LANE_STEP_MIN,
  ShapeInputError,
  THRESHOLDS,
  audit,
  labelBoxSize,
  labelRect,
  layoutPanels,
  routeCorridor as routeCorridorFromBarrel,
  tryExport,
  type PanelsPlan,
  type PanelsSpec,
  type Pt,
} from '../src/index';
import { routeCorridor } from '../src/knives/corridor';
import { DEMO_SPEC, options as demoOptions, plan as demoPlan, scene as demoScene } from '../templates/panels';

const LEVEL = 'showcase' as const;

/** 两面板 × 三行 × 单栏的极简卡片墙: 只测走廊路由, 不把内置示例的复杂度带进来 */
const buildPlan = (panelGap = 72): PanelsPlan => {
  const spec: PanelsSpec = {
    maxWidth: 900,
    panelGap,
    level: LEVEL,
    panels: [
      {
        id: 'left', frame: 'declared', label: '左',
        columns: [{ id: 'c' }],
        rows: [
          { id: 'r0', cards: [{ id: 'a0', col: 'c', label: '左零' }] },
          { id: 'r1', cards: [{ id: 'a1', col: 'c', label: '左一' }] },
          { id: 'r2', cards: [{ id: 'a2', col: 'c', label: '左二' }] },
        ],
      },
      {
        id: 'right', frame: 'declared', label: '右',
        columns: [{ id: 'c' }],
        rows: [
          { id: 'r0', cards: [{ id: 'b0', col: 'c', label: '右零' }] },
          { id: 'r1', cards: [{ id: 'b1', col: 'c', label: '右一' }] },
          { id: 'r2', cards: [{ id: 'b2', col: 'c', label: '右二' }] },
        ],
      },
    ],
  };
  const r = layoutPanels(spec);
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join('\n'));
  return r.plan;
};

const corridorOf = (plan: PanelsPlan) => {
  const c = plan.corridors.find((x) => x.scope === 'panel');
  if (!c) throw new Error('测试夹具缺 panel 走廊');
  return c;
};

/** 折线是否全程正交(相邻两点同 x 或同 y) */
const isOrthogonal = (pts: Pt[]): boolean =>
  pts.every((p, i) => i === 0 || p.x === pts[i - 1].x || p.y === pts[i - 1].y);

/** 取竖直段的 x(相邻两点同 x 且 y 不同) */
const verticalX = (pts: Pt[]): number | undefined =>
  pts.find((p, i) => i > 0 && p.x === pts[i - 1].x && p.y !== pts[i - 1].y)?.x;

describe('knives/corridor · 多边跨栏走廊路由助手', () => {
  it('① 同行直连: 起终点 cy 对齐 → 0 折弯直线, 不占 lane', () => {
    const plan = buildPlan();
    const corridor = corridorOf(plan);
    const res = routeCorridor({
      corridor, cards: plan.cards,
      edges: [{ id: 'same', from: 'a0', to: 'b0' }],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('本该 ok');
    const r = res.plan.routes[0];
    expect(r.straight).toBe(true);
    expect(r.bends).toBe(0);
    expect(r.points).toHaveLength(2);
    expect(r.points[0].y).toBe(r.points[1].y);
    expect(r.points[0].x).toBe(plan.cards.a0.x + plan.cards.a0.w);
    expect(r.points[1].x).toBe(plan.cards.b0.x);
    expect(r.lane).toBeNull();
    expect(r.fromT).toBe(0.5);
    expect(r.toT).toBe(0.5);
    expect(res.plan.lanes).toEqual([]);
    expect(res.plan.labels).toEqual([]);
  });

  it('② 交叉错行: 独立 lane 按起终点位置有序排布, 间距 ≥ LANE_STEP_MIN, 折线全程正交', () => {
    const plan = buildPlan();
    const corridor = corridorOf(plan);
    const res = routeCorridor({
      corridor, cards: plan.cards,
      edges: [
        { id: 'e1', from: 'a0', to: 'b2' },
        { id: 'e2', from: 'a2', to: 'b0' },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('本该 ok');
    const [e1, e2] = res.plan.routes;
    expect(res.plan.lanes).toHaveLength(2);
    expect(res.plan.laneSpacing).toBeGreaterThanOrEqual(LANE_STEP_MIN);
    expect(res.plan.lanes[1] - res.plan.lanes[0]).toBeGreaterThanOrEqual(LANE_STEP_MIN - 1e-6);
    // lane 落在走廊 rect 内(离两侧框线有安全边距)
    for (const x of res.plan.lanes) {
      expect(x).toBeGreaterThan(corridor.rect.x);
      expect(x).toBeLessThan(corridor.rect.x + corridor.rect.w);
    }
    // 按 from 端口 y 升序排 lane: e1 从 r0 出, e2 从 r2 出 ⇒ e1 在左 lane
    expect(e1.lane).toBe(res.plan.lanes[0]);
    expect(e2.lane).toBe(res.plan.lanes[1]);
    for (const r of [e1, e2]) {
      expect(r.straight).toBe(false);
      expect(r.bends).toBe(2);
      expect(r.points).toHaveLength(4);
      expect(isOrthogonal(r.points)).toBe(true);
      expect(verticalX(r.points)).toBe(r.lane as number);
    }
    // 共享端行 y 的横段被错开(不再共线): r0 上 e1 的起点与 e2 的终点相差 ≥ LANE_STEP_MIN
    expect(Math.abs(e1.points[0].y - e2.points[3].y)).toBeGreaterThanOrEqual(LANE_STEP_MIN - 1e-6);
  });

  it('③ 共享端行 t 错开: 同一张卡同一行出两条边 → 端口比例 t 居中摊开, 横段不共线', () => {
    const plan = buildPlan();
    const corridor = corridorOf(plan);
    const res = routeCorridor({
      corridor, cards: plan.cards,
      edges: [
        { id: 's1', from: 'a1', to: 'b0' },
        { id: 's2', from: 'a1', to: 'b2' },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('本该 ok');
    const [s1, s2] = res.plan.routes;
    const faceH = plan.cards.a1.h;
    // 两个端口比例不同, 且换算成像素后间距 ≥ LANE_STEP_MIN(同时 > port_crowding 的 3px)
    expect(s1.fromT).not.toBe(s2.fromT);
    expect(Math.abs(s1.fromT - s2.fromT) * faceH).toBeGreaterThanOrEqual(LANE_STEP_MIN - 1e-6);
    expect(Math.abs(s1.points[0].y - s2.points[0].y)).toBeGreaterThanOrEqual(LANE_STEP_MIN - 1e-6);
    // 目标端各自独占一张卡 → 仍是面中点
    expect(s1.toT).toBe(0.5);
    expect(s2.toT).toBe(0.5);
    // 两条都是跨行边(端口 y 不同), 各占一条 lane
    expect(s1.straight).toBe(false);
    expect(s2.straight).toBe(false);
    expect(res.plan.lanes).toHaveLength(2);
    expect(isOrthogonal(s1.points)).toBe(true);
    expect(isOrthogonal(s2.points)).toBe(true);
  });

  it('④ 带中文标签: 竖线段标签显式旋转 -90°(横向占位 = 遮罩高), 直线标签落走廊中轴', () => {
    const plan = buildPlan();
    const corridor = corridorOf(plan);
    const res = routeCorridor({
      corridor, cards: plan.cards, level: LEVEL,
      edges: [
        { id: 'lab1', from: 'a0', to: 'b1', label: '杯测排单', tone: 'amber' },
        { id: 'lab2', from: 'a1', to: 'b0', label: '开放预订', tone: 'blue' },
        { id: 'lab3', from: 'a2', to: 'b2', label: '空罐回收', tone: 'violet' },
      ],
    });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('本该 ok');
    expect(res.plan.labels).toHaveLength(3);
    const byId = new Map(res.plan.routes.map((r) => [r.id, r]));
    for (const text of ['杯测排单', '开放预订', '空罐回收']) {
      const label = res.plan.labels.find((l) => l.text === text);
      expect(label).toBeDefined();
      // 尺寸与 labelBoxSize 同一份口径(不另写估宽)
      const size = labelBoxSize(text);
      expect(label!.width).toBe(size.width);
      expect(label!.height).toBe(size.height);
      expect(label!.ownerEdge).toBeDefined();
      expect(label!.tone).toBeDefined();
    }
    // 跨行边: 标签旋转 -90°, 落在自己 lane 的竖段中点; 遮罩横向占位 = height/2, 不越出走廊
    for (const id of ['lab1', 'lab2']) {
      const r = byId.get(id)!;
      const label = r.label!;
      expect(r.straight).toBe(false);
      expect(label.rotate).toBe(-90);
      expect(label.at.x).toBe(r.lane as number);
      expect(label.at.y).toBe((r.points[0].y + r.points[3].y) / 2);
      expect(label.at.x - label.height / 2).toBeGreaterThanOrEqual(corridor.rect.x - 1e-6);
      expect(label.at.x + label.height / 2).toBeLessThanOrEqual(corridor.rect.x + corridor.rect.w + 1e-6);
    }
    // 同行直线边: 标签横排落走廊中轴, 遮罩宽 ≤ 走廊宽(不压断两侧面板竖框线)
    const straight = byId.get('lab3')!;
    expect(straight.straight).toBe(true);
    expect(straight.label!.rotate).toBeUndefined();
    expect(straight.label!.at.x).toBe(Math.round((corridor.rect.x + corridor.rect.w / 2) * 10) / 10);
    expect(straight.label!.width).toBeLessThanOrEqual(corridor.rect.w);
  });

  it('⑤ 走廊过窄报错: lane 装不下 / 标签遮罩装不下 → 结构化诊断提示调大 panelGap, 不静默硬塞', () => {
    // 5a. panelGap 28 装不下 2 条跨行 lane(需要 2×7.5 + 15 = 30px)
    const narrow = buildPlan(28);
    const narrowCorridor = corridorOf(narrow);
    const laneRes = routeCorridor({
      corridor: narrowCorridor, cards: narrow.cards,
      edges: [
        { id: 'n1', from: 'a0', to: 'b1' },
        { id: 'n2', from: 'a1', to: 'b0' },
      ],
    });
    expect(laneRes.ok).toBe(false);
    if (laneRes.ok) throw new Error('本该失败');
    expect(laneRes.plan).toBeNull();
    const d = laneRes.diagnostics[0];
    expect(d.code).toBe('corridor_lane_overflow');
    expect(d.needed).toBe(30);
    expect(d.available).toBe(28);
    expect(d.suggestedGap).toBe(30);
    expect(d.message).toContain('panelGap');
    expect(d.supportedFixes.length).toBeGreaterThan(0);

    // 5b. 直线边标签遮罩宽 59.6px > 走廊 28px → 会压断面板竖框线
    const labelRes = routeCorridor({
      corridor: narrowCorridor, cards: narrow.cards,
      edges: [{ id: 'wide-label', from: 'a0', to: 'b0', label: '空罐回收' }],
    });
    expect(labelRes.ok).toBe(false);
    if (labelRes.ok) throw new Error('本该失败');
    const dl = labelRes.diagnostics[0];
    expect(dl.code).toBe('corridor_label_overflow');
    expect(dl.edge).toBe('wide-label');
    expect(dl.needed).toBe(labelBoxSize('空罐回收').width);
    expect(dl.available).toBe(28);
    expect(dl.suggestedGap).toBe(Math.ceil(labelBoxSize('空罐回收').width));
    expect(dl.message).toContain('panelGap');

    // 5c. 走廊 72px 但跨行边挂 4 行标签(遮罩高 56.1px) → 带标签后 lane 间距不够
    const plan = buildPlan(72);
    const corridor = corridorOf(plan);
    const tallLabel = '一\n二\n三\n四';
    const tallRes = routeCorridor({
      corridor, cards: plan.cards,
      edges: [
        { id: 't1', from: 'a0', to: 'b1', label: tallLabel },
        { id: 't2', from: 'a1', to: 'b0' },
      ],
    });
    expect(tallRes.ok).toBe(false);
    if (tallRes.ok) throw new Error('本该失败');
    const dt = tallRes.diagnostics[0];
    expect(dt.code).toBe('corridor_label_overflow');
    expect(dt.edge).toBe('t1');
    expect(dt.needed).toBeGreaterThan(corridor.rect.w);
    expect(dt.available).toBe(corridor.rect.w);
    expect(dt.suggestedGap).toBeGreaterThanOrEqual(Math.ceil(dt.needed));
    expect(dt.message).toContain('panelGap');
  });

  it('⑥ 确定性 + barrel 同绑定 + 模板 showcase 门禁(0 error, 3 条白名单 warning, ≥3 条中文标签跨栏边)', () => {
    // barrel 与子路径是同一绑定(public-api.md: 子路径是公共面, barrel 再导出同一份)
    expect(routeCorridorFromBarrel).toBe(routeCorridor);

    const plan = buildPlan();
    const corridor = corridorOf(plan);
    const edges = [
      { id: 'd1', from: 'a0', to: 'b2', label: '杯测排单' },
      { id: 'd2', from: 'a2', to: 'b0', label: '开放预订' },
      { id: 'd3', from: 'a1', to: 'b1', label: '空罐回收' },
    ];
    const a = routeCorridor({ corridor, cards: plan.cards, edges, level: LEVEL });
    const b = routeCorridor({ corridor, cards: plan.cards, edges, level: LEVEL });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.ok).toBe(true);

    // 模板: 跨栏边由 routeCorridor 生成, 至少 3 条带中文标签
    expect(demoPlan.width).toBeLessThanOrEqual(DEMO_SPEC.maxWidth);
    const crossIds = ['cup-delivery', 'open', 'hold-return'];
    const crossEdges = crossIds.map((id) => demoScene.edges.find((e) => e.id === id));
    for (const e of crossEdges) expect(e).toBeDefined();
    const crossLabels = (demoScene.labels ?? []).filter((l) => crossIds.includes(l.ownerEdge ?? ''));
    expect(crossLabels.length).toBeGreaterThanOrEqual(3);
    for (const l of crossLabels) expect(l.text).toMatch(/[\u4e00-\u9fff]/);
    // 两条跨行边标签旋转 -90°(竖线段), 一条同行直线边标签横排
    expect(crossLabels.filter((l) => l.rotate === -90)).toHaveLength(2);
    expect(crossLabels.filter((l) => l.rotate === undefined)).toHaveLength(1);
    // 同行直线边 0 折弯, 跨行边 2 折弯
    expect(demoScene.edges.find((e) => e.id === 'hold-return')!.points).toHaveLength(2);
    expect(demoScene.edges.find((e) => e.id === 'open')!.points).toHaveLength(4);

    // showcase 门禁: 0 error, 只剩并排双面板的 3 条 mixed_cluster_row(白名单写死, 多一条就红)
    const report = audit(demoScene, { level: 'showcase' });
    expect(report.pass).toBe(true);
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(report.diagnostics.map((d) => `${d.severity}:${d.code}:${(d.evidence as { row?: number }).row}`).sort())
      .toEqual(['warning:mixed_cluster_row:0', 'warning:mixed_cluster_row:1', 'warning:mixed_cluster_row:2']);

    const out1 = tryExport(demoScene, demoOptions);
    const out2 = tryExport(demoScene, demoOptions);
    expect(out1.report.pass).toBe(true);
    expect(out1.draft).toBe(false);
    expect(out1.svg).not.toContain('NaN');
    const hash = (s: string) => createHash('sha256').update(s).digest('hex');
    expect(hash(out1.svg)).toBe(hash(out2.svg));
  });

  it('⑦ 畸形入参当场抛(缺卡片 / 同侧边 / 横向走廊), 不静默猜拓扑', () => {
    const plan = buildPlan();
    const corridor = corridorOf(plan);
    expect(() => routeCorridor({ corridor, cards: plan.cards, edges: [{ id: 'x', from: 'a0', to: 'nope' }] }))
      .toThrow(ShapeInputError);
    expect(() => routeCorridor({ corridor, cards: plan.cards, edges: [{ id: 'x', from: 'a0', to: 'a1' }] }))
      .toThrow(ShapeInputError);
    const rowCorridor = { ...corridor, scope: 'row' as const };
    expect(() => routeCorridor({ corridor: rowCorridor, cards: plan.cards, edges: [] }))
      .toThrow(ShapeInputError);
  });

  it('⑧ 外侧列卡片不紧邻走廊 → corridor_edge_blocked 点名边 / 卡 / 挡住的卡, 不吐半成品', () => {
    // 左面板 c0 外侧 → c1 贴走廊; 右面板 c0 贴走廊 → c1 外侧
    const twoCol: PanelsSpec = {
      maxWidth: 900, panelGap: 72, level: LEVEL,
      panels: [
        {
          id: 'left', frame: 'declared', label: '左',
          columns: [{ id: 'c0' }, { id: 'c1' }],
          rows: [
            { id: 'r0', cards: [{ id: 'lo0', col: 'c0', label: '左外零' }, { id: 'li0', col: 'c1', label: '左内零' }] },
            { id: 'r1', cards: [{ id: 'lo1', col: 'c0', label: '左外一' }, { id: 'li1', col: 'c1', label: '左内一' }] },
          ],
        },
        {
          id: 'right', frame: 'declared', label: '右',
          columns: [{ id: 'c0' }, { id: 'c1' }],
          rows: [
            { id: 'r0', cards: [{ id: 'ri0', col: 'c0', label: '右内零' }, { id: 'ro0', col: 'c1', label: '右外零' }] },
            { id: 'r1', cards: [{ id: 'ri1', col: 'c0', label: '右内一' }, { id: 'ro1', col: 'c1', label: '右外一' }] },
          ],
        },
      ],
    };
    const laid = layoutPanels(twoCol);
    if (!laid.ok) throw new Error(laid.diagnostics.map((d) => d.message).join('\n'));
    const corridor = laid.plan.corridors.find((c) => c.scope === 'panel')!;
    const cards = laid.plan.cards;

    // 源在外侧列: 水平出线会穿透同排的内侧列卡片 li0
    const src = routeCorridor({ corridor, cards, edges: [{ id: 'outer-src', from: 'lo0', to: 'ri0' }] });
    expect(src.ok).toBe(false);
    if (src.ok) throw new Error('本该失败');
    expect(src.plan).toBeNull();
    const ds = src.diagnostics[0];
    expect(ds.code).toBe('corridor_edge_blocked');
    expect(ds.edge).toBe('outer-src');
    expect(ds.card).toBe('lo0');
    expect(ds.blockers).toEqual(['li0']);
    expect(ds.message).toContain('li0');
    expect(ds.message).toContain('内侧列');
    expect(ds.supportedFixes.length).toBeGreaterThan(0);
    expect(ds.supportedFixes.join(' ')).toContain('外绕');

    // 目标在外侧列: 水平入线会被同排右面板内侧列卡片 ri0 挡住
    const dst = routeCorridor({ corridor, cards, edges: [{ id: 'outer-dst', from: 'li0', to: 'ro0' }] });
    expect(dst.ok).toBe(false);
    if (dst.ok) throw new Error('本该失败');
    expect(dst.plan).toBeNull();
    const dd = dst.diagnostics[0];
    expect(dd.code).toBe('corridor_edge_blocked');
    expect(dd.edge).toBe('outer-dst');
    expect(dd.card).toBe('ro0');
    expect(dd.blockers).toEqual(['ri0']);

    // 内侧列 ↔ 内侧列: 合法, 仍是原来的确定性路由
    const ok = routeCorridor({
      corridor, cards,
      edges: [{ id: 'inner', from: 'li0', to: 'ri1', label: '内侧互通' }],
    });
    expect(ok.ok).toBe(true);
    if (!ok.ok) throw new Error('内侧列互联本该 ok');
    expect(ok.plan.routes[0].straight).toBe(false);
  });

  it('⑨ 跨 2 行竖段标签与中间行直连标签同走廊 → 竖段标签避让到空段中心, 两标签不撞且审计无标签冲突', () => {
    // panelGap 90: 两条跨行边分到左右 lane(距中轴 ±37.5), 竖段标签与居中直连标签框净空不足
    const plan = buildPlan(90);
    const corridor = corridorOf(plan);
    const edges = [
      { id: 'over', from: 'a0', to: 'b2', label: '跨越两行', tone: 'blue' as const },
      { id: 'mid', from: 'a1', to: 'b1', label: '中间直连', tone: 'amber' as const },
      { id: 'back', from: 'a2', to: 'b0' },
    ];
    const res = routeCorridor({ corridor, cards: plan.cards, edges, level: LEVEL });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('本该 ok');
    const over = res.plan.routes.find((r) => r.id === 'over')!;
    const mid = res.plan.routes.find((r) => r.id === 'mid')!;
    expect(over.label!.rotate).toBe(-90);
    expect(over.label!.at.x).toBe(over.lane as number);
    // 默认中点正好撞在中间行直连标签上 → 竖段标签被挪开(仍在竖段内)
    expect(over.label!.at.y).not.toBe(mid.label!.at.y);
    const boxOver = labelRect(over.label!);
    const segMin = Math.min(over.points[0].y, over.points[3].y);
    const segMax = Math.max(over.points[0].y, over.points[3].y);
    expect(boxOver.y).toBeGreaterThanOrEqual(segMin);
    expect(boxOver.y + boxOver.h).toBeLessThanOrEqual(segMax);
    // 真实框 + showcase 净空: 两标签不相犯
    const gap = THRESHOLDS[LEVEL].labelClearance;
    const boxMid = labelRect(mid.label!);
    const clear = boxOver.x + boxOver.w + gap <= boxMid.x
      || boxMid.x + boxMid.w + gap <= boxOver.x
      || boxOver.y + boxOver.h + gap <= boxMid.y
      || boxMid.y + boxMid.h + gap <= boxOver.y;
    expect(clear).toBe(true);
    // 上生成 scene 跑审计: 无 label_clearance / text_overlap
    const scene = {
      width: plan.width, height: plan.height,
      nodes: Object.entries(plan.cards).map(([id, rect]) => ({ id, rect })),
      edges: res.plan.routes.map((r) => ({ id: r.id, from: r.from, to: r.to, points: r.points })),
      labels: res.plan.labels,
    };
    const report = audit(scene, { level: LEVEL });
    const labelIssues = report.diagnostics.filter((d) => d.code === 'label_clearance' || d.code === 'text_overlap');
    expect(labelIssues).toEqual([]);
    // 确定性: 同输入同输出
    const res2 = routeCorridor({ corridor, cards: plan.cards, edges, level: LEVEL });
    expect(JSON.stringify(res2)).toBe(JSON.stringify(res));
  });

  it('⑩ 竖段整段放不下避让位 → corridor_label_blocked 结构化诊断(提示 panelGap / 精简标签)', () => {
    const plan = buildPlan(90);
    const corridor = corridorOf(plan);
    const res = routeCorridor({
      corridor, cards: plan.cards, level: LEVEL,
      edges: [
        { id: 'over-long', from: 'a0', to: 'b2', label: '很长的跨栏标签文字会占满竖段' },
        { id: 'mid', from: 'a1', to: 'b1', label: '中间直连' },
        { id: 'back', from: 'a2', to: 'b0' },
      ],
    });
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error('本该失败');
    expect(res.plan).toBeNull();
    const d = res.diagnostics[0];
    expect(d.code).toBe('corridor_label_blocked');
    expect(d.edge).toBe('over-long');
    expect(d.message).toContain('panelGap');
    expect(d.message).toContain('精简');
    expect(d.supportedFixes.length).toBeGreaterThan(0);
  });
});
