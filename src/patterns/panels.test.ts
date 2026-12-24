// =====================================================================
// patterns/panels · buildPanelsScene 的判据(一个 describe 块)
//
// 守六件事:
//   ① `BuiltDiagram` 契约: `{ scene, options, plan }` 三件齐全, plan 就是 `layoutPanels` 读数
//   ② 确定性: 同输入 → 同 plan JSON / 同 SVG sha256, 且过 showcase 门禁
//   ③ chrome 缺省 / 声明两档: 缺省不出现 `plan.chrome`, 声明后 texts 直接落 scene.texts 且净空够
//   ④ 复刻 templates/panels 等价图: plan 与裸 `layoutPanels(DEMO_SPEC)` 逐字段同; 只剩 3 条白名单 warning
//   ⑤ 边映射: 内边走 routeOrthogonal(端口 / via / 标签), 跨栏边走 routeCorridor(显式走廊分组);
//      styles 覆盖表进 options, 作者可拿 plan 二次叠加
//   ⑥ 坏输入当场抛 + 公开面只走 ./patterns 聚合入口(不进 barrel)
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BORDER_CLEARANCE,
  THEMES,
  audit,
  layoutPanels,
  tryExport,
  ShapeInputError,
  type PanelsSpec,
  type SceneEdge,
} from '../../src/index.js';
import {
  buildPanelsScene,
  type PanelsSceneSpec,
  type PatternPanelCardSpec,
} from './index.js';
import {
  DEMO_SCENE_SPEC, DEMO_SPEC, plan as demoPlan, scene as demoScene,
} from '../../templates/panels.js';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

const C = (id: string, col: string | number, label = id, extra: Partial<PatternPanelCardSpec> = {}): PatternPanelCardSpec =>
  ({ id, col, label, ...extra });

/** 两面板 × 两行 × 单栏的最小卡片墙(测跨栏边 / 内边 / chrome) */
const twoPanelSpec = (extra: Partial<PanelsSceneSpec> = {}): PanelsSceneSpec => ({
  maxWidth: 900,
  level: 'showcase',
  panelGap: 72,
  panels: [
    {
      id: 'left', frame: 'declared', label: '左面板',
      columns: [{ id: 'c' }],
      rows: [
        { id: 'r0', cards: [C('a0', 'c', '**左零**', { sub: '起点', tone: 'slate' })] },
        { id: 'r1', cards: [C('a1', 'c', '**左一**', { sub: '中间', tone: 'blue', variant: 'tint' })] },
      ],
    },
    {
      id: 'right', frame: 'declared', label: '右面板',
      columns: [{ id: 'c' }],
      rows: [
        { id: 'r0', cards: [C('b0', 'c', '**右零**', { sub: '对应', tone: 'slate' })] },
        { id: 'r1', cards: [C('b1', 'c', '**右一**', { sub: '终点', tone: 'emerald', variant: 'tint' })] },
      ],
    },
  ],
  ...extra,
});

describe('patterns/panels · buildPanelsScene', () => {
  it('① 契约 + 确定性: 同输入同 plan JSON / 同 SVG sha256, 过 showcase 门禁, 无 NaN', () => {
    const spec = twoPanelSpec({
      title: '双栏最小图', sub: '左 → 右', footer: '注记一条',
      innerEdges: [{ id: 'in-a', from: 'a0', to: 'a1', fromPort: 'bottom', toPort: 'top', tone: 'blue' }],
      crossEdges: [{
        corridor: { scope: 'panel', from: 'left', to: 'right' },
        edges: [{ id: 'cross-a', from: 'a0', to: 'b1', label: '跨栏', tone: 'amber' }],
      }],
    });
    const one = buildPanelsScene(spec);
    const two = buildPanelsScene(spec);
    expect(Object.keys(one).sort()).toEqual(['options', 'plan', 'scene']);
    expect(JSON.stringify(one.plan)).toBe(JSON.stringify(two.plan));
    expect(one.plan.width).toBeLessThanOrEqual(spec.maxWidth!);
    expect(one.plan.maxWidth).toBe(spec.maxWidth!);
    // plan 是 layoutPanels 的读数: 用同一份布局声明再算一遍, 逐字段相同
    const raw = layoutPanels({
      panels: spec.panels as PanelsSpec['panels'], maxWidth: spec.maxWidth!, level: spec.level!,
      panelGap: spec.panelGap!, chrome: { title: spec.title!, sub: spec.sub!, footer: typeof spec.footer === 'string' ? spec.footer : [...(spec.footer ?? [])] },
    });
    expect(raw.ok).toBe(true);
    if (!raw.ok) throw new Error('unreachable');
    expect(JSON.stringify(one.plan)).toBe(JSON.stringify(raw.plan));

    expect(one.options.level).toBe('showcase');
    expect(one.options.theme).toBe(THEMES.light);
    expect(one.options.fit).toEqual({ padding: 20, bleed: 1 });
    expect(one.options.title).toBe('双栏最小图');

    const report = audit(one.scene, { level: 'showcase' });
    expect(report.pass).toBe(true);
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const out1 = tryExport(one.scene, one.options);
    const out2 = tryExport(two.scene, two.options);
    expect(out1.report.pass).toBe(true);
    expect(out1.draft).toBe(false);
    expect(out1.svg).not.toContain('NaN');
    expect(sha256(out1.svg)).toBe(sha256(out2.svg));
  });

  it('② chrome 缺省时 plan.chrome 不存在 / texts 为空 / 不改画布; 声明后落 scene.texts 且净空达标', () => {
    const bare = buildPanelsScene(twoPanelSpec());
    expect(bare.plan.chrome).toBeUndefined();
    expect(bare.scene.texts).toEqual([]);
    expect(bare.options.title).toBeUndefined();
    const bareReport = audit(bare.scene, { level: 'showcase' });
    expect(bareReport.pass).toBe(true);

    const withChrome = buildPanelsScene(twoPanelSpec({
      title: '标题', sub: '副标题', footer: ['图例一', '图例二'],
    }));
    const chrome = withChrome.plan.chrome!;
    expect(chrome.texts).toHaveLength(4);
    expect(withChrome.scene.texts).toEqual(chrome.texts);
    expect(chrome.texts.map((t) => t.id)).toEqual([
      'left-chrome-title', 'left-chrome-sub', 'left-chrome-footer-0', 'left-chrome-footer-1',
    ]);
    expect(withChrome.scene.texts!.every((t) => t.text !== undefined)).toBe(true);
    const frame = withChrome.plan.frames.left;
    expect(frame.y - (chrome.headerRect.y + chrome.headerRect.h)).toBeCloseTo(BORDER_CLEARANCE, 5);
    expect(chrome.footerRect!.y - (frame.y + frame.h)).toBeCloseTo(BORDER_CLEARANCE, 5);
    expect(withChrome.plan.height).toBeGreaterThan(bare.plan.height);
    expect(withChrome.options.title).toBe('标题');
    const report = audit(withChrome.scene, { level: 'showcase' });
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('③ 复刻 templates/panels 等价图: plan 与裸 layoutPanels(DEMO_SPEC) 相同, 白名单 3 条 mixed_cluster_row', () => {
    const built = buildPanelsScene(DEMO_SCENE_SPEC);
    const raw = layoutPanels(DEMO_SPEC);
    expect(raw.ok).toBe(true);
    if (!raw.ok) throw new Error('unreachable');
    expect(JSON.stringify(built.plan)).toBe(JSON.stringify(raw.plan));
    expect(JSON.stringify(built.plan)).toBe(JSON.stringify(demoPlan));
    expect(built.scene.groups).toHaveLength(2);
    for (const g of built.scene.groups ?? []) {
      const p = built.plan.panels.find((x) => x.id === g.id)!;
      expect(g.frame).toBe('declared');
      expect(g.rect).toEqual(built.plan.frames[g.id]);
      expect(g.labelRect).toEqual(p.labelRect ?? undefined);
      expect(typeof g.label).toBe('string');
      expect(g.contains).toEqual(p.members);
    }
    // 跨栏边 / 标签仍由 routeCorridor 生成: 2 条跨行 rotate -90 + 1 条同行直线
    const cross = ['cup-delivery', 'open', 'hold-return'].map((id) => built.scene.edges.find((e) => e.id === id)!);
    expect(cross.every((e) => e !== undefined)).toBe(true);
    const crossLabels = (built.scene.labels ?? []).filter((l) => ['cup-delivery', 'open', 'hold-return'].includes(l.ownerEdge ?? ''));
    expect(crossLabels).toHaveLength(3);
    expect(crossLabels.filter((l) => l.rotate === -90)).toHaveLength(2);
    expect(built.scene.edges.find((e) => e.id === 'hold-return')!.points).toHaveLength(2);
    expect(built.scene.edges.find((e) => e.id === 'open')!.points).toHaveLength(4);
    // 与模板 scene 的结构等价(节点 / 边 / 文本数量一致)
    expect(built.scene.nodes).toEqual(demoScene.nodes as typeof built.scene.nodes);
    expect(built.scene.edges.map((e) => e.id)).toEqual(demoScene.edges.map((e) => e.id));
    // showcase: 0 error + 只有并排双面板的 3 条 mixed_cluster_row
    const report = audit(built.scene, { level: 'showcase' });
    expect(report.pass).toBe(true);
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(report.diagnostics.map((d) => `${d.severity}:${d.code}`).sort())
      .toEqual(['warning:mixed_cluster_row', 'warning:mixed_cluster_row', 'warning:mixed_cluster_row']);
  });

  it('④ 内边 / 跨栏边映射: 端口 t 与 via、标签落位、dash 进 edgeStyles(作者覆盖优先), plan 可二次叠加', () => {
    const built = buildPanelsScene(twoPanelSpec({
      innerEdges: [
        { id: 'l0', from: 'a0', to: 'a1', fromPort: 'bottom', toPort: { side: 'top', t: 0.5 }, tone: 'blue', label: '直下', dash: '5 4' },
        { id: 'l1', from: 'b0', to: 'b1', fromPort: { side: 'bottom', t: 0.25 }, toPort: 'top', via: [{ x: 0, y: 0 }] },
      ],
      crossEdges: [{
        corridor: { scope: 'panel', from: 'left', to: 'right' },
        edges: [
          { id: 'x1', from: 'a0', to: 'b1', label: '跨行', tone: 'amber', dash: '2 3' },
          { id: 'x2', from: 'a0', to: 'b0' },
        ],
      }],
      edgeStyles: { x1: { dash: '9 1' } },
    }));
    const edges = new Map(built.scene.edges.map((e) => [e.id, e]));
    expect([...edges.keys()]).toEqual(['l0', 'l1', 'x1', 'x2']);
    // 内边直下: 端口同 x → 2 点直线; 标签走 edgeLabel 缺省 id
    expect(edges.get('l0')!.points).toHaveLength(2);
    expect(edges.get('l0')!.tone).toBe('blue');
    expect(built.scene.labels!.some((l) => l.id === 'L-l0' && l.text === '直下')).toBe(true);
    // via 原样参与路由: 折点列至少含 via 附近折点且正交
    const l1 = edges.get('l1') as SceneEdge;
    expect(l1.points.length).toBeGreaterThan(2);
    // 跨栏边按 routeCorridor: 直连 x2 0 折弯, 跨行 x1 2 折弯 + 旋转标签
    expect(edges.get('x2')!.points).toHaveLength(2);
    expect(edges.get('x1')!.points).toHaveLength(4);
    expect(built.scene.labels!.find((l) => l.ownerEdge === 'x1')!.rotate).toBe(-90);
    // 生成 dash 被作者 edgeStyles 覆写(覆盖表永远赢), 未覆写的用生成值
    expect(built.options.edgeStyles).toEqual({ l0: { dash: '5 4' }, x1: { dash: '9 1' } });
    // 节点 rect 直接来自 plan.cards; 组框 labelRect 是 Rect(不是标题字符串)
    for (const n of built.scene.nodes) expect(n.rect).toEqual(built.plan.cards[n.id]);
    for (const g of built.scene.groups ?? []) {
      expect(g.rect).toEqual(built.plan.frames[g.id]);
      const p = built.plan.panels.find((x) => x.id === g.id)!;
      expect(g.labelRect).toEqual(p.labelRect ?? undefined);
    }
    // 二次叠加: 作者拿 plan.cards 追加一条自定义边, 原 scene 不被 mutate
    const extra: SceneEdge = { id: 'mine', from: 'a0', to: 'b0', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] };
    const overlaid = { ...built.scene, edges: [...built.scene.edges, extra] };
    expect(built.scene.edges.some((e) => e.id === 'mine')).toBe(false);
    expect(overlaid.edges.at(-1)!.id).toBe('mine');
  });

  it('⑤ 样式覆盖进 options: nodeStyles / groupStyles / edgeStyles 原样保留', () => {
    const nodeStyles = { a0: { dash: '4 4', stroke: '#888' } };
    const groupStyles = { left: { strokeWidth: 2, labelFill: '#333' } };
    const edgeStyles = { 'in-a': { width: 2 } };
    const built = buildPanelsScene(twoPanelSpec({
      innerEdges: [{ id: 'in-a', from: 'a0', to: 'a1', fromPort: 'bottom', toPort: 'top' }],
      nodeStyles, groupStyles, edgeStyles,
    }));
    expect(built.options.nodeStyles).toBe(nodeStyles);
    expect(built.options.groupStyles).toBe(groupStyles);
    expect(built.options.edgeStyles).toBe(edgeStyles);
    expect(built.scene.nodes.find((n) => n.id === 'a1')!.tone).toBe('blue');
    expect(built.scene.nodes.find((n) => n.id === 'a1')!.variant).toBe('tint');
    expect(built.scene.groups!.find((g) => g.id === 'left')!.tone).toBe('slate');
  });

  it('⑥ 坏输入当场抛 ShapeInputError; 公开面只走 ./patterns 聚合入口(不进 barrel)', () => {
    expect(() => buildPanelsScene(null as unknown as PanelsSceneSpec)).toThrow(ShapeInputError);
    expect(() => buildPanelsScene(twoPanelSpec({ panels: [] }))).toThrow(ShapeInputError);
    // chrome 文案与布局器同一契约: sub / footer 无 title 当场抛
    expect(() => buildPanelsScene(twoPanelSpec({ sub: '没有主标题' }))).toThrow(ShapeInputError);
    expect(() => buildPanelsScene(twoPanelSpec({ title: '有标题', footer: [] }))).toThrow(ShapeInputError);
    expect(() => buildPanelsScene(twoPanelSpec({ title: '标题', footer: ['ok', ''] }))).toThrow(ShapeInputError);
    // 宽预算超了: 诊断码 / 修法转写进报错(不静默截断)
    expect(() => buildPanelsScene(twoPanelSpec({ maxWidth: 200 }))).toThrow(/panel_width_over_budget/);
    // 卡片重名 / 非法 tone
    expect(() => buildPanelsScene(twoPanelSpec({
      panels: [{ id: 'p', frame: 'declared', columns: [{ id: 'c' }], rows: [{ cards: [C('x', 'c'), C('x', 'c')] }] }],
    }))).toThrow(ShapeInputError);
    expect(() => buildPanelsScene(twoPanelSpec({
      panels: [{
        id: 'p', frame: 'declared', columns: [{ id: 'c' }],
        rows: [{ cards: [C('x', 'c', 'x', { tone: 'nope' as never })] }],
      }],
    }))).toThrow(ShapeInputError);
    // 内边: 未知卡片 / 非法端口面 / t+at 同给
    expect(() => buildPanelsScene(twoPanelSpec({
      innerEdges: [{ id: 'bad', from: 'a0', to: 'nope', fromPort: 'bottom', toPort: 'top' }],
    }))).toThrow(ShapeInputError);
    expect(() => buildPanelsScene(twoPanelSpec({
      innerEdges: [{ id: 'bad', from: 'a0', to: 'a1', fromPort: 'north' as never, toPort: 'top' }],
    }))).toThrow(ShapeInputError);
    expect(() => buildPanelsScene(twoPanelSpec({
      innerEdges: [{ id: 'bad', from: 'a0', to: 'a1', fromPort: { side: 'bottom', t: 0.5, at: 10 }, toPort: 'top' }],
    }))).toThrow(ShapeInputError);
    // 跨栏边: 未知走廊 / 窄走廊装不下 lane / 跨组边 id 重名
    expect(() => buildPanelsScene(twoPanelSpec({
      crossEdges: [{ corridor: { scope: 'panel', from: 'left', to: 'nope' }, edges: [{ id: 'x', from: 'a0', to: 'b0' }] }],
    }))).toThrow(ShapeInputError);
    expect(() => buildPanelsScene(twoPanelSpec({
      panelGap: 28,
      crossEdges: [{
        corridor: { scope: 'panel', from: 'left', to: 'right' },
        edges: [{ id: 'x1', from: 'a0', to: 'b1' }, { id: 'x2', from: 'a1', to: 'b0' }],
      }],
    }))).toThrow(/corridor_lane_overflow/);
    expect(() => buildPanelsScene(twoPanelSpec({
      innerEdges: [{ id: 'dup', from: 'a0', to: 'a1', fromPort: 'bottom', toPort: 'top' }],
      crossEdges: [{ corridor: { scope: 'panel', from: 'left', to: 'right' }, edges: [{ id: 'dup', from: 'a0', to: 'b0' }] }],
    }))).toThrow(ShapeInputError);
    // 0.4.0 公共面: ./patterns 是独立聚合入口(在 exports), 但不进主 barrel
    const barrel = readFileSync(join(import.meta.dir, '../../src/index.ts'), 'utf8');
    expect(barrel).not.toContain('patterns');
    const pkg = JSON.parse(readFileSync(join(import.meta.dir, '../../package.json'), 'utf8')) as { exports: Record<string, unknown> };
    expect(Object.keys(pkg.exports)).toContain('./patterns');
    // 底层拆分文件不单独暴露为子路径(公开面只有单聚合入口)
    expect(Object.keys(pkg.exports)).not.toContain('./patterns/panels');
    expect(Object.keys(pkg.exports)).not.toContain('./patterns/value-chain');
  });
});
