// =====================================================================
// knives/panels · 多栏卡片墙布局器的判据
//
// 守的是"布局器替作者算掉的那几件容易翻车的事"(每一条都对应 issue 2 的实测痛点):
//   · 列宽 = 该栏 max(下限, nodeFit) · 行高 = 该行 max(盒高) —— 不是逐格各算
//   · 面板 `frame:'declared'` 的顶距来自 `groupLabelRect` + `BORDER_CLEARANCE`(同一份来源, 不抄 24)
//   · 多面板底对齐 + 走廊位坐标读数(panel / column / row 三档)
//   · 宽度超预算 → 结构化诊断点名最宽卡 + 超出 px, 不静默截断、不给半成品
//   · 同输入 → 同 plan / 同 SVG 字节(字节确定性)
//   · 模板 `templates/panels.ts` 的 showcase 门禁: 0 error, 只剩 3 条并排面板的 mixed_cluster_row
//     (白名单写死; 多出一条新警示就红 —— 与 lifecycle 模板同一条纪律)
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import {
  BORDER_CLEARANCE,
  groupLabelRect,
  nodeFit,
  round1,
  tryExport,
  audit,
  ShapeInputError,
  layoutPanels as layoutPanelsFromBarrel,
  describeScene,
} from '../src/index';
import {
  PANELS_DEFAULTS as D,
  layoutPanels,
  type PanelsSpec,
  type PanelCardSpec,
} from '../src/knives/panels';
import { DEMO_PANELS, DEMO_SPEC, options as demoOptions, plan as demoPlan, scene as demoScene } from '../templates/panels';

const ROOT = join(import.meta.dir, '..');
const LEVEL = 'showcase' as const;
const fitOf = (label: string, sub?: string) => nodeFit({ label, sub, level: LEVEL });

/** 极简卡片: 只给 id / col / label, 其余按需覆写 */
const C = (id: string, col: string | number, label = id, extra: Partial<PanelCardSpec> = {}): PanelCardSpec =>
  ({ id, col, label, ...extra });

/** 单面板极简 spec: 测单点行为时用, 别把内置示例的复杂度带进来 */
const one = (extra: Partial<PanelsSpec> = {}): PanelsSpec => ({
  maxWidth: 900,
  panels: [{
    id: 'p', frame: 'declared', label: '面板',
    columns: [{ id: 'a' }],
    rows: [{ cards: [C('n1', 'a', '节点')] }],
  }],
  ...extra,
});

const expectOk = (spec: PanelsSpec) => {
  const r = layoutPanels(spec);
  if (!r.ok) throw new Error(`本该 ok, 却撞了预算诊断: ${r.diagnostics[0]?.message}`);
  return r.plan;
};

describe('knives/panels · 多栏卡片墙布局器', () => {
  it('① 列宽 = 该栏 max(声明下限, minCardW, nodeFit.w); 行高 = 该行 max(minCardH, nodeFit.h)', () => {
    // 两张卡故意一宽一矮 / 一窄一高: 列宽取该栏 max, 行高取该行 max —— 逐格各算会参差
    const longLabel = '**一张特别宽的卡片标签用来顶开列宽**';
    const twoLine = { id: 'tall', col: 'right', label: '**两行标签**', sub: '第一行\n第二行', minH: 118 } as const;
    const spec: PanelsSpec = {
      maxWidth: 1200,
      panels: [{
        id: 'grid', frame: 'declared', label: '栅格',
        columns: [{ id: 'left', width: 200 }, { id: 'right' }],
        rows: [
          { id: 'r0', cards: [C('a', 'left', '短', { minW: 140, minH: 90 }), C('wide', 'right', longLabel)] },
          { id: 'r1', cards: [C('bare', 'left', '**矮卡**'), twoLine] },
        ],
      }],
    };
    const plan = expectOk(spec);
    const col = (id: string) => plan.columns.find((c) => c.panel === 'grid' && c.id === id)!;
    const row = (id: string) => plan.rows.find((r) => r.panel === 'grid' && r.id === id)!;

    const fitA = fitOf('短');
    const fitWide = fitOf(longLabel);
    const fitBare = fitOf('**矮卡**');
    const fitTall = fitOf('**两行标签**', '第一行\n第二行');

    // 左栏声明宽 200 是**下限**: 两张卡的盒都装得下, 宽度就停在 200
    expect(col('left').w).toBe(200);
    expect(col('left').declared).toBe(200);
    // 右栏自适应 = 该栏两张卡 max(nodeFit.w), 与两张卡的标签无关的 96 下限被顶开
    expect(col('right').w).toBe(Math.ceil(Math.max(D.minCardW, fitWide.w, fitTall.w)));
    expect(col('right').declared).toBeNull();

    // 行高取该行 max(下限, nodeFit.h): r0 的 a 卡 minH 90 / wide 卡按 fit; r1 的 tall 卡 minH 118
    const hA = Math.ceil(Math.max(D.minCardH, 90, fitA.h));
    const hWide = Math.ceil(Math.max(D.minCardH, fitWide.h));
    const hBare = Math.ceil(Math.max(D.minCardH, fitBare.h));
    const hTall = Math.ceil(Math.max(D.minCardH, 118, fitTall.h));
    expect(row('r0').h).toBe(Math.max(hA, hWide));
    expect(row('r1').h).toBe(Math.max(hBare, hTall));

    // 同行统一高、同栏同宽(卡片吃的是栏宽 × 行高, 不是自己的 fit 尺寸)
    for (const id of ['a', 'wide']) expect(plan.cards[id].h).toBe(row('r0').h);
    for (const id of ['bare', 'tall']) expect(plan.cards[id].h).toBe(row('r1').h);
    for (const id of ['a', 'bare']) expect(plan.cards[id].w).toBe(col('left').w);
    for (const id of ['wide', 'tall']) expect(plan.cards[id].w).toBe(col('right').w);

    // 累加: 右栏 x = 左栏右缘 + colGap; 第二行 y = 首行底 + rowGap
    expect(plan.cards.wide.x).toBe(col('left').x + col('left').w + D.colGap);
    expect(plan.cards.tall.y).toBe(row('r0').y + row('r0').h + D.rowGap);
  });

  it('② 面板 frame:declared 的顶距 = groupLabelRect 底边 + BORDER_CLEARANCE; 侧/底内距不低于 BORDER_CLEARANCE', () => {
    const spec = one();
    const plan = expectOk(spec);
    const frame = plan.frames.p;
    const panel = plan.panels[0];
    const rel = groupLabelRect({ x: 0, y: 0, w: 1, h: 1, label: '面板' })!;

    // 顶距与 groupLabelRect 同源(不是抄一个 33/52 字面量)
    const expectedTop = Math.ceil(rel.y + rel.h + BORDER_CLEARANCE);
    expect(panel.topReserve).toBe(expectedTop);
    expect(panel.topReserve).toBeGreaterThanOrEqual(BORDER_CLEARANCE);
    expect(panel.content.y - frame.y).toBe(expectedTop);
    expect(panel.content.x - frame.x).toBe(BORDER_CLEARANCE);
    expect(frame.y + frame.h - (panel.content.y + panel.content.h)).toBeGreaterThanOrEqual(BORDER_CLEARANCE);

    // 卡片距框线四边都不低于 BORDER_CLEARANCE(子面板门禁的呼吸位)
    const card = plan.cards.n1;
    expect(card.x - frame.x).toBeGreaterThanOrEqual(BORDER_CLEARANCE);
    expect(card.y - frame.y).toBeGreaterThanOrEqual(BORDER_CLEARANCE);
    expect(frame.x + frame.w - (card.x + card.w)).toBeGreaterThanOrEqual(BORDER_CLEARANCE);
    expect(frame.y + frame.h - (card.y + card.h)).toBeGreaterThanOrEqual(BORDER_CLEARANCE);

    // 标题盒绝对位 = 对真实 frame 再调一次 groupLabelRect(摆放与读数同一份来源)
    const abs = groupLabelRect({ x: frame.x, y: frame.y, w: frame.w, h: frame.h, label: '面板' })!;
    expect(panel.labelRect).toEqual({ x: round1(abs.x), y: round1(abs.y), w: round1(abs.w), h: round1(abs.h) });
    // labelRect 是标题盒 Rect(不是字符串); 标题文案仍在 PanelSpec.label
    expect(typeof panel.labelRect).toBe('object');
    expect(DEMO_PANELS[0].rows[0].cards[0].label).toBeTypeOf('string');
    expect(frame.w).toBe(panel.content.w + 2 * BORDER_CLEARANCE);

    // 无 label 的声明框: 顶距退回内距(BORDER_CLEARANCE); panelPad 低于呼吸位时按呼吸位取 max
    const bare = expectOk(one({ panelPad: 10, panels: [{ id: 'p', frame: 'declared', columns: [{ id: 'a' }], rows: [{ cards: [C('n1', 'a')] }] }] }));
    expect(bare.panels[0].topReserve).toBe(BORDER_CLEARANCE);
    expect(bare.panels[0].labelRect).toBeNull();
    expect(bare.panels[0].content.x - bare.frames.p.x).toBe(BORDER_CLEARANCE);

    // 有标题却没声明 frame: 当场抛(标题带没有地方放, 不静默忽略)
    expect(() => layoutPanels(one({ panels: [{ id: 'p', label: '标题', columns: [{ id: 'a' }], rows: [{ cards: [C('n1', 'a')] }] }] })))
      .toThrow(ShapeInputError);
  });

  it('③ 多面板底对齐 + 走廊位坐标读数(panel / column / row 三档)', () => {
    const spec: PanelsSpec = {
      maxWidth: 1200,
      panelGap: 40,
      colGap: 16,
      rowGap: 30,
      panels: [
        {
          id: 'tall', frame: 'declared', label: '高面板',
          columns: [{ id: 't1' }, { id: 't2' }],
          rows: [
            { id: 'ta', cards: [C('a1', 't1'), C('a2', 't2')] },
            { id: 'tb', cards: [C('b1', 't1'), C('b2', 't2')] },
          ],
        },
        {
          id: 'short', frame: 'declared', label: '矮面板',
          columns: [{ id: 's1' }],
          rows: [{ id: 'sa', cards: [C('c1', 's1')] }],
        },
      ],
    };
    const plan = expectOk(spec);
    const tall = plan.frames.tall, short = plan.frames.short;
    // 底对齐: 同 top y、同 frame 高(max), 矮面板的内容不拉伸(只把框拉齐底边)
    expect(short.y).toBe(tall.y);
    expect(short.h).toBe(tall.h);
    expect(tall.h).toBeGreaterThan(plan.panels.find((p) => p.id === 'short')!.content.h);
    expect(short.y + short.h).toBe(tall.y + tall.h);

    // panel 级走廊: 两面板之间整条空带, 纵跨底对齐后的 frame 区间
    const panelGap = plan.corridors.find((c) => c.scope === 'panel' && c.from === 'tall' && c.to === 'short')!;
    expect(panelGap.panel).toBeNull();
    expect(panelGap.rect.x).toBe(tall.x + tall.w);
    expect(panelGap.rect.w).toBe(40);
    expect(panelGap.cx).toBe(round1(tall.x + tall.w + 20));
    expect(panelGap.rect.y).toBe(tall.y);
    expect(panelGap.rect.h).toBe(tall.h);

    // column 级走廊: 面板内相邻两栏之间的竖向空带
    const colGap = plan.corridors.find((c) => c.scope === 'column' && c.panel === 'tall' && c.from === 't1' && c.to === 't2')!;
    const c1 = plan.columns.find((c) => c.panel === 'tall' && c.id === 't1')!;
    const c2 = plan.columns.find((c) => c.panel === 'tall' && c.id === 't2')!;
    expect(colGap.rect.x).toBe(c1.x + c1.w);
    expect(colGap.rect.w).toBe(16);
    expect(colGap.cx).toBe(round1(c1.x + c1.w + 8));
    expect(colGap.rect.x + colGap.rect.w).toBe(c2.x);
    expect(colGap.rect.y).toBe(plan.panels.find((p) => p.id === 'tall')!.content.y);

    // row 级走廊: 面板内相邻两行之间的横向空带
    const rowGap = plan.corridors.find((c) => c.scope === 'row' && c.panel === 'tall' && c.from === 'ta' && c.to === 'tb')!;
    const ra = plan.rows.find((r) => r.panel === 'tall' && r.id === 'ta')!;
    const rb = plan.rows.find((r) => r.panel === 'tall' && r.id === 'tb')!;
    expect(rowGap.rect.y).toBe(ra.y + ra.h);
    expect(rowGap.rect.h).toBe(30);
    expect(rowGap.cy).toBe(round1(ra.y + ra.h + 15));
    expect(rowGap.rect.y + rowGap.rect.h).toBe(rb.y);
  });

  it('④ 宽度超预算: 返回结构化诊断(点名最宽卡 / 面板 / 栏 + 超出 px), 不截断、不出半成品', () => {
    const base: PanelsSpec = {
      maxWidth: 5000,
      panels: [
        {
          id: 'small', frame: 'declared', label: '小面板',
          columns: [{ id: 's' }],
          rows: [{ cards: [C('small-card', 's', '小卡')] }],
        },
        {
          id: 'wide', frame: 'declared', label: '宽面板',
          columns: [{ id: 'w0' }, { id: 'w1' }],
          rows: [{ cards: [C('normal', 'w0', '普通卡', { minW: 120 }), C('very-wide', 'w1', '**一张超宽的卡**', { minW: 260 })] }],
        },
      ],
    };
    const natural = expectOk(base);
    const budget = natural.width - 25;
    const r = layoutPanels({ ...base, maxWidth: budget });
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('unreachable');
    expect(r.plan).toBeNull();
    expect(r.diagnostics).toHaveLength(1);
    const d = r.diagnostics[0];
    // 诊断码是判别联合: 超宽这条才是 panel_width_over_budget(另一支是 panel_chrome_over_budget)
    if (d.code !== 'panel_width_over_budget') throw new Error(`诊断码变了: ${d.code}`);
    expect(d.code).toBe('panel_width_over_budget');
    // 第一个面板还装得下, 越过预算的是第二个面板 → 点名它最宽的那张卡
    expect(d.panel).toBe('wide');
    expect(d.card).toBe('very-wide');
    expect(d.column).toBe('w1');
    expect(d.needed).toBe(natural.width);
    expect(d.budget).toBe(budget);
    expect(d.over).toBe(25);
    expect(natural.width - budget).toBe(d.over);
    expect(d.cardWidth).toBe(Math.max(D.minCardW, 260, fitOf('**一张超宽的卡**').w));
    expect(d.message).toContain('very-wide');
    expect(d.message).toContain('25px');
    expect(d.supportedFixes.length).toBeGreaterThan(0);

    // 预算刚好够 → ok + 同一份自然宽(没有静默截断/缩盒)
    const exact = layoutPanels({ ...base, maxWidth: natural.width });
    expect(exact.ok).toBe(true);
    if (exact.ok) expect(exact.plan.width).toBe(natural.width);
  });

  it('⑤ 确定性: 同输入 → 同 plan(逐字节 JSON)/ 同 SVG 字节; 模板过 showcase 门禁(0 error + 白名单 3 条 warning)', () => {
    // barrel 与子路径是同一绑定(public-api.md: 子路径是公共面, barrel 再导出同一份)
    expect(layoutPanelsFromBarrel).toBe(layoutPanels);

    const a = layoutPanels(DEMO_SPEC);
    const b = layoutPanels(DEMO_SPEC);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.ok).toBe(true);

    // 模板内置示例: 双面板底对齐、宽不超预算、panel 走廊被跨栏边显式用到
    expect(demoPlan.maxWidth).toBe(DEMO_SPEC.maxWidth);
    expect(demoPlan.width).toBeLessThanOrEqual(DEMO_SPEC.maxWidth);
    expect(demoPlan.panels).toHaveLength(DEMO_PANELS.length);
    expect(new Set(demoPlan.panels.map((p) => p.rect.y)).size).toBe(1);
    expect(new Set(demoPlan.panels.map((p) => p.rect.h)).size).toBe(1);
    const gap = demoPlan.corridors.find((c) => c.scope === 'panel')!;
    const openEdge = demoScene.edges.find((e) => e.id === 'open')!;
    // 跨栏边由 routeCorridor 在走廊 rect 内分 lane: 竖直段落在走廊里(不再都吃中轴 cx),
    // 且离两侧面板框线留出安全边距 —— 作者显式声明边 + 目标 corridor, 几何样板归 core
    const verticalX = openEdge.points.find((p, i, arr) => i > 0 && p.x === arr[i - 1].x && p.y !== arr[i - 1].y)?.x;
    expect(verticalX).toBeDefined();
    expect(verticalX!).toBeGreaterThan(gap.rect.x);
    expect(verticalX!).toBeLessThan(gap.rect.x + gap.rect.w);
    // 面板 frame 原样进 SceneGroup 且带 frame:'declared' + contains(成员声明)
    for (const g of demoScene.groups ?? []) {
      expect(g.frame).toBe('declared');
      expect(g.rect).toEqual(demoPlan.frames[g.id]);
      expect(g.contains).toEqual(demoPlan.panels.find((p) => p.id === g.id)!.members);
    }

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
    expect(out1.svg).toStartWith('<?xml');
    const hash = (s: string) => createHash('sha256').update(s).digest('hex');
    expect(hash(out1.svg)).toBe(hash(out2.svg));

    // 模板本体直跑: 退出码 0、stdout 是完整 SVG(与 tryExport 同一份字节)
    const run = spawnSync('bun', ['run', join('templates', 'panels.ts')], { cwd: ROOT, encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toStartWith('<?xml');
    expect(hash(run.stdout)).toBe(hash(out1.svg));
  });

  it('⑥ 畸形入参当场抛(重复 id / 未知栏 / 同一行同一栏两张卡), 不静默丢卡', () => {
    const dupCard: PanelsSpec = one({ panels: [{ id: 'p', frame: 'declared', columns: [{ id: 'a' }, { id: 'b' }], rows: [{ cards: [C('same', 'a'), C('same', 'b')] }] }] });
    expect(() => layoutPanels(dupCard)).toThrow(ShapeInputError);

    const badCol: PanelsSpec = one({ panels: [{ id: 'p', frame: 'declared', columns: [{ id: 'a' }], rows: [{ cards: [C('n1', 'nope')] }] }] });
    expect(() => layoutPanels(badCol)).toThrow(ShapeInputError);

    const sameCell: PanelsSpec = one({ panels: [{ id: 'p', frame: 'declared', columns: [{ id: 'a' }], rows: [{ cards: [C('n1', 'a'), C('n2', 'a')] }] }] });
    expect(() => layoutPanels(sameCell)).toThrow(ShapeInputError);

    expect(() => layoutPanels(one({ maxWidth: 0 }))).toThrow(ShapeInputError);
    expect(() => layoutPanels(one({ panels: [] }))).toThrow(ShapeInputError);
  });

  it('⑦ labelRect 误当标题文案喂 SceneGroup.label 时读数板不裸抛(可读占位); options 与 scene 同源', () => {
    const plan = expectOk(one());
    const p = plan.panels[0];
    expect(p.labelRect).not.toBeNull();
    // 复现实测事故: 把 panels[].labelRect(Rect) 顺手塞给 SceneGroup.label
    const bad = {
      width: 400, height: 200,
      nodes: [{ id: 'n1', rect: plan.cards.n1, label: '节点' }],
      edges: [],
      groups: [{ id: 'p', rect: plan.frames.p, frame: 'declared' as const, label: p.labelRect as unknown as string, contains: p.members }],
    };
    const text = describeScene(bad);
    expect(text).toContain('⚠ 非字符串(object)');
    // 模板导出 options(仓外场景约定名)且确实被出口消费
    expect(demoOptions.level).toBe('showcase');
    expect(demoOptions.theme).toBeDefined();
  });
});
