// =====================================================================
// patterns/value-chain · chevronRowGeometry + buildValueChainScene 的判据(一个 describe 块)
//
// 守五件事:
//   ① 箭形几何原语: 六边形 6 点 / 宽度 nodeFit 反算 / 同排统一高 / minWidths 逐格顶宽 / 确定性
//   ② 纯箭形链: BuiltDiagram 契约 + 无节点 + 每阶段一个 embed + 阶段文字进 SceneText + 过门禁
//   ③ 挂齐列子卡片: 列宽 = max(阶段格宽, 该列最宽卡片 nodeFit 宽); 同列卡片同宽左缘对齐、
//      自上而下按 cardGap 堆叠; 行 / 卡片读数回 plan.cards
//   ④ chrome 缺省 / 声明两档: 缺省无 plan.chrome / 无页眉页脚文本; 声明后净空 / 画布高 / 文本 id 可对账
//   ⑤ 坏输入当场抛 ShapeInputError + 同输入同 SVG sha256
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  BORDER_CLEARANCE,
  audit,
  nodeFit,
  tryExport,
  ShapeInputError,
} from '../../src/index.js';
import {
  CHEVRON_LAYOUT,
  VALUE_CHAIN_DEFAULTS,
  buildValueChainScene,
  chevronRowGeometry,
  type ValueChainSceneSpec,
} from './index.js';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
const LEVEL = 'showcase' as const;

const STAGES = [
  { id: 'farm', label: '种植', sub: '产区采收', tone: 'emerald' as const },
  { id: 'roast', label: '烘焙', sub: '曲线控温', tone: 'amber' as const, variant: 'solid' as const },
  { id: 'brew', label: '冲煮', sub: '门店出品', tone: 'slate' as const, variant: 'tint' as const },
];

const chainSpec = (extra: Partial<ValueChainSceneSpec> = {}): ValueChainSceneSpec => ({
  stages: STAGES,
  level: LEVEL,
  ...extra,
});

describe('patterns/value-chain · 箭形几何原语 + buildValueChainScene', () => {
  it('① chevronRowGeometry: 六边形 6 点按公式落位, 宽高走 nodeFit 反算, minWidths 顶宽, 同输入同输出', () => {
    const g = chevronRowGeometry(STAGES, { level: LEVEL });
    expect(g.cells).toHaveLength(3);
    expect(g.gap).toBe(CHEVRON_LAYOUT.gap);
    expect(g.tip).toBe(CHEVRON_LAYOUT.tip);
    const fits = STAGES.map((s) => nodeFit({ label: s.label, sub: s.sub, level: LEVEL }));
    const expectedH = Math.max(...fits.map((f) => Math.max(CHEVRON_LAYOUT.minHeight, f.h + 2 * CHEVRON_LAYOUT.padY)));
    expect(g.height).toBe(expectedH);
    g.cells.forEach((cell, i) => {
      expect(cell.index).toBe(i);
      expect(cell.rect.h).toBe(g.height);
      expect(cell.rect.w).toBe(Math.ceil(Math.max(
        CHEVRON_LAYOUT.minWidth, fits[i].w + 2 * (CHEVRON_LAYOUT.tip + CHEVRON_LAYOUT.padX),
      )));
      expect(cell.points).toHaveLength(6);
      const r = cell.rect;
      const tip = CHEVRON_LAYOUT.tip;
      expect(cell.points).toEqual([
        { x: r.x, y: r.y },
        { x: r.x + r.w - tip, y: r.y },
        { x: r.x + r.w, y: r.y + r.h / 2 },
        { x: r.x + r.w - tip, y: r.y + r.h },
        { x: r.x, y: r.y + r.h },
        { x: r.x + tip, y: r.y + r.h / 2 },
      ]);
      // 文字槽落在 [x+tip, x+w-tip] 交集里(不压斜边)
      expect(cell.labelBox.x).toBeGreaterThanOrEqual(r.x + tip);
      expect(cell.labelBox.x + cell.labelBox.w).toBeLessThanOrEqual(r.x + r.w - tip);
      if (i > 0) expect(cell.rect.x).toBe(g.cells[i - 1].rect.x + g.cells[i - 1].rect.w + g.gap);
    });
    expect(g.width).toBe(g.cells[2].rect.x + g.cells[2].rect.w);
    expect(g.row).toEqual({ x: 0, y: 0, w: g.width, h: g.height });
    // 同输入逐字节同 JSON
    expect(JSON.stringify(chevronRowGeometry(STAGES, { level: LEVEL }))).toBe(JSON.stringify(g));
    // minWidths 顶开单格宽
    const widened = chevronRowGeometry(STAGES, { level: LEVEL, minWidths: [0, 400, 0] });
    expect(widened.cells[1].rect.w).toBe(400);
    expect(widened.width).toBeGreaterThan(g.width);
  });

  it('② 纯箭形链: 无节点 / 每阶段一个嵌几何 + 阶段文字进 SceneText / 过 showcase 门禁 / 确定性 sha256', () => {
    const built = buildValueChainScene(chainSpec());
    expect(Object.keys(built).sort()).toEqual(['options', 'plan', 'scene']);
    expect(built.scene.nodes).toEqual([]);
    expect(built.scene.embeds).toHaveLength(3);
    expect(built.plan.stages).toHaveLength(3);
    expect(built.plan.cards).toEqual({});
    expect(built.plan.chevronRow).toEqual({ x: 24, y: 24, w: built.plan.chevronRow.w, h: built.plan.chevronRow.h });
    expect(built.scene.width).toBe(built.plan.width);
    expect(built.scene.height).toBe(built.plan.height);
    // 阶段文字: 3 个 label + 3 个 sub; 颜色走 toneStyle(theme)
    expect(built.scene.texts!.map((t) => t.id)).toEqual([
      'vc-stage-farm-label', 'vc-stage-farm-sub',
      'vc-stage-roast-label', 'vc-stage-roast-sub',
      'vc-stage-brew-label', 'vc-stage-brew-sub',
    ]);
    expect(built.scene.texts!.every((t) => t.text !== undefined)).toBe(true);
    // embed 几何: 每格 rect 与 plan 阶段 rect 一致, viewBox 宽高 = 格宽高, 零文本
    built.plan.stages.forEach((s, i) => {
      const e = built.scene.embeds![i];
      expect(e.id).toBe(`vc-chevron-${s.id}`);
      expect(e.rect).toEqual(s.rect);
      expect(e.asset.viewBox).toEqual({ x: 0, y: 0, w: s.rect.w, h: s.rect.h });
      expect(e.asset.markup).not.toContain('<text');
    });
    // 门禁 + 确定性
    const report = audit(built.scene, { level: LEVEL });
    expect(report.pass).toBe(true);
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const out1 = tryExport(built.scene, built.options);
    const out2 = tryExport(built.scene, built.options);
    expect(out1.report.pass).toBe(true);
    expect(out1.draft).toBe(false);
    expect(out1.svg).not.toContain('NaN');
    expect(sha256(out1.svg)).toBe(sha256(out2.svg));
  });

  it('③ 挂齐列子卡片: 列宽 = max(阶段 nodeFit 宽, 该列最宽卡) / 同列同宽左缘对齐 / 自上而下按 cardGap', () => {
    const built = buildValueChainScene(chainSpec({
      cardsByStage: {
        farm: [
          { id: 'f1', label: '日晒处理', sub: '高海拔庄园', tone: 'emerald', variant: 'tint' },
          { id: 'f2', label: '分级挑豆', sub: '瑕疵剔除', tone: 'emerald', variant: 'tint' },
        ],
        roast: [{ id: 'r1', label: '**一张特别宽的浅烘批次卡片用来顶开整列宽度**', sub: '花果调', tone: 'amber', variant: 'tint' }],
        brew: [{ id: 'b1', label: '手冲', sub: '单杯出品', tone: 'slate', variant: 'tint' }],
      },
    }));
    expect(built.scene.nodes.map((n) => n.id)).toEqual(['f1', 'f2', 'r1', 'b1']);
    for (const col of built.plan.columns) {
      const stage = built.plan.stages.find((s) => s.id === col.stage)!;
      expect(col.x).toBe(stage.rect.x);
      expect(col.w).toBe(stage.rect.w);
      for (const id of col.cardIds) {
        const r = built.plan.cards[id];
        expect(r.x).toBe(stage.rect.x);
        expect(r.w).toBe(stage.rect.w);
      }
    }
    // 最宽卡那列被 nodeFit 顶宽
    const rFit = nodeFit({ label: '**一张特别宽的浅烘批次卡片用来顶开整列宽度**', sub: '花果调', level: LEVEL });
    expect(built.plan.stages[1].rect.w).toBeGreaterThanOrEqual(Math.ceil(Math.max(VALUE_CHAIN_DEFAULTS.minCardW, rFit.w)));
    // 列内堆叠: 第一张卡在箭形行底 + rowGap; 下一张 = 上一张底 + cardGap
    const top = built.plan.chevronRow.y + built.plan.chevronRow.h + VALUE_CHAIN_DEFAULTS.rowGap;
    expect(built.plan.cards.f1.y).toBe(top);
    expect(built.plan.cards.f2.y).toBe(built.plan.cards.f1.y + built.plan.cards.f1.h + VALUE_CHAIN_DEFAULTS.cardGap);
    expect(built.plan.cards.r1.y).toBe(top);
    expect(built.plan.cards.b1.y).toBe(top);
    // 卡片盒高 = max(下限, nodeFit.h)
    const f1Fit = nodeFit({ label: '日晒处理', sub: '高海拔庄园', level: LEVEL });
    expect(built.plan.cards.f1.h).toBe(Math.ceil(Math.max(VALUE_CHAIN_DEFAULTS.minCardH, f1Fit.h)));
    // 节点 rect 与 plan.cards 同源
    for (const n of built.scene.nodes) expect(n.rect).toEqual(built.plan.cards[n.id]);
    // 门禁全绿(卡列横向间距 = chevron.gap 16 ≥ showcase nodeGap 12)
    const report = audit(built.scene, { level: LEVEL });
    expect(report.pass).toBe(true);
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const out = tryExport(built.scene, built.options);
    expect(out.report.pass).toBe(true);
    expect(out.svg).not.toContain('NaN');
  });

  it('④ chrome 缺省 / 声明: 缺省无 plan.chrome 与页眉页脚文本; 声明后净空 / 画布高 / id 可对账', () => {
    const bare = buildValueChainScene(chainSpec());
    expect(bare.plan.chrome).toBeUndefined();
    expect(bare.options.title).toBeUndefined();
    expect(bare.scene.texts!.some((t) => t.id.startsWith('vc-chrome'))).toBe(false);

    const built = buildValueChainScene(chainSpec({
      title: '山谷茶园的春茶出山链',
      sub: '采摘 → 萎凋 → 揉捻 → 焙火',
      footer: ['注记一', '注记二'],
      cardsByStage: { roast: [{ id: 'r1', label: '炭焙', sub: '两道提香', tone: 'amber', variant: 'tint' }] },
    }));
    const chrome = built.plan.chrome!;
    expect(chrome.texts.map((t) => t.id)).toEqual([
      'vc-chrome-title', 'vc-chrome-sub', 'vc-chrome-footer-0', 'vc-chrome-footer-1',
    ]);
    expect(chrome.headerRect).not.toBeNull();
    expect(chrome.footerRect).not.toBeNull();
    expect(built.options.title).toBe('山谷茶园的春茶出山链');
    // 页眉底 → 箭形行顶 = BORDER_CLEARANCE; 内容底 → 页脚顶 = BORDER_CLEARANCE
    expect(built.plan.chevronRow.y - (chrome.headerRect!.y + chrome.headerRect!.h)).toBeCloseTo(BORDER_CLEARANCE, 5);
    const lastCard = built.plan.cards.r1;
    const contentBottom = lastCard.y + lastCard.h;
    expect(chrome.footerRect!.y - contentBottom).toBeCloseTo(BORDER_CLEARANCE, 5);
    expect(built.plan.height).toBeCloseTo(chrome.footerRect!.y + chrome.footerRect!.h + VALUE_CHAIN_DEFAULTS.margin, 5);
    expect(built.plan.height).toBeGreaterThan(bare.plan.height);
    expect(built.scene.texts!.some((t) => t.id === 'vc-chrome-title')).toBe(true);
    const report = audit(built.scene, { level: LEVEL });
    expect(report.pass).toBe(true);
    expect(report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(tryExport(built.scene, built.options).report.pass).toBe(true);
  });

  it('⑤ 坏输入当场抛 ShapeInputError; 宽度超 maxWidth 点名所需 px; 词表外的 tone/variant 不静默落灰', () => {
    expect(() => buildValueChainScene(null as unknown as ValueChainSceneSpec)).toThrow(ShapeInputError);
    expect(() => buildValueChainScene(chainSpec({ stages: [] }))).toThrow(ShapeInputError);
    expect(() => buildValueChainScene(chainSpec({
      stages: [{ id: 'a', label: 'x' }, { id: 'a', label: 'y' }],
    }))).toThrow(ShapeInputError);
    expect(() => buildValueChainScene(chainSpec({
      stages: [{ id: 'a', label: '' }],
    }))).toThrow(ShapeInputError);
    expect(() => chevronRowGeometry([{ id: 'a', label: 'x' }], { minWidths: [1, 2] })).toThrow(ShapeInputError);
    expect(() => chevronRowGeometry([], {})).toThrow(ShapeInputError);
    // cardsByStage 键必须是已声明阶段 id
    expect(() => buildValueChainScene(chainSpec({
      cardsByStage: { nope: [{ id: 'c', label: '卡' }] },
    }))).toThrow(ShapeInputError);
    // 卡片 id 全局唯一
    expect(() => buildValueChainScene(chainSpec({
      cardsByStage: {
        farm: [{ id: 'dup', label: '甲' }],
        roast: [{ id: 'dup', label: '乙' }],
      },
    }))).toThrow(ShapeInputError);
    expect(() => buildValueChainScene(chainSpec({
      cardsByStage: { farm: [{ id: 'c', label: '卡', tone: 'nope' as never }] },
    }))).toThrow(ShapeInputError);
    expect(() => buildValueChainScene(chainSpec({
      stages: [{ id: 'a', label: 'x', variant: 'nope' as never }],
    }))).toThrow(ShapeInputError);
    // chrome: sub / footer 缺 title / 空 footer
    expect(() => buildValueChainScene(chainSpec({ sub: '没有 title' }))).toThrow(ShapeInputError);
    expect(() => buildValueChainScene(chainSpec({ title: '标题', footer: [] }))).toThrow(ShapeInputError);
    // 预算: 太小 → 报错点名需要多少 px
    expect(() => buildValueChainScene(chainSpec({ maxWidth: 200 }))).toThrow(/maxWidth/);
    // 旋钮: 负 gap 当场抛
    expect(() => buildValueChainScene(chainSpec({ chevronGap: -1 }))).toThrow(ShapeInputError);
  });
});
