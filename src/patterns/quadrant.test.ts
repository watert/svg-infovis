// =====================================================================
// patterns/quadrant · buildQuadrantScene 的判据(单 describe)
// ① 2×2 SWOT(4 格): showcase 0 error / 0 warning / draft=false, 格位与 quadrantGeometry 同源
// ② 3×3(9 格, 不开 arrows): 二维 cells / 扁平 cells 都过门禁, 井字与外框走内嵌底板
// ③ plan 暴露 cellRect 与 cardRect, 卡片进 label_fit / node_gap 门禁且尺寸 = nodeFit 统一 max
// ④ 确定性逐字节相同 + 主题语义槽取色 + chrome 契约
// ⑤ 坏入参: 缺格 / 多格 / 2D 行列不齐 / 极标签错配 / 1×1 / 3×3 开 arrows / 其它守卫
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { ShapeInputError } from '../guard.js';
import { exportScene } from '../export.js';
import { nodeFit } from '../knives/fit.js';
import { audit } from '../knives/audit.js';
import { quadrantGeometry } from '../shapes/quadrant.js';
import { THEMES, toneStyle } from '../theme.js';
import { buildQuadrantScene, type QuadrantCellSpec, type QuadrantSceneSpec } from './quadrant.js';

const LEVEL = 'showcase' as const;

const SWOT_CELLS: QuadrantCellSpec[] = [
  { id: 's', title: '优势', tone: 'emerald', items: ['本地优先', '零运行时依赖'] },
  { id: 'o', title: '机会', tone: 'blue', items: ['细分场景空白', '插件生态'] },
  { id: 'w', title: '劣势', tone: 'amber', items: ['人力紧张', '协同待打磨'] },
  { id: 't', title: '威胁', tone: 'rose', items: ['套件捆绑免费', '流量入口迁移'] },
];

const swotSpec = (extra: Partial<QuadrantSceneSpec> = {}): QuadrantSceneSpec => ({
  cols: 2, rows: 2, cells: SWOT_CELLS,
  arrows: true,
  poles: { left: ['Helpful', 'Harmful'], bottom: ['Internal', 'External'] },
  ...extra,
});

const cells9 = (): QuadrantCellSpec[] =>
  Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, label: `档位 ${i + 1}`, items: [`要点 ${i + 1}A`, `要点 ${i + 1}B`] }));

const expectClean = (built: ReturnType<typeof buildQuadrantScene>) => {
  const res = exportScene(built.scene, built.options);
  expect(res.report.pass).toBe(true);
  expect(res.draft).toBe(false);
  expect(res.report.metrics.errors).toBe(0);
  expect(res.report.metrics.warnings).toBe(0);
  expect(audit(built.scene, { level: LEVEL }).pass).toBe(true);
  expect(res.svg).not.toContain('NaN');
  return res;
};

describe('patterns/quadrant · buildQuadrantScene 存量收口', () => {
  it('① 2×2 SWOT: 4 格全过 showcase 门禁, cellRect 与 quadrantGeometry 同源, plan 同时暴露 cardRect', () => {
    const built = buildQuadrantScene(swotSpec({ title: '虚构产品 SWOT', sub: '行列语义对照', footer: '页脚注记' }));
    expect(built.options.level).toBe(LEVEL);
    expect(built.scene.nodes).toHaveLength(4);
    expect(built.scene.edges).toEqual([]);
    expect(built.scene.groups ?? []).toEqual([]);
    expect(built.scene.embeds).toHaveLength(1);
    expect(built.scene.embeds![0].asset.markup).toContain('Helpful');
    expect(built.scene.embeds![0].asset.markup).toContain('Internal');

    const plan = built.plan;
    expect(plan.cols).toBe(2);
    expect(plan.rows).toBe(2);
    expect(plan.cells).toHaveLength(4);
    const g = quadrantGeometry({ rect: plan.grid, cols: 2, rows: 2, gap: { x: 0, y: 0 } });
    const nodeById = new Map(built.scene.nodes.map((n) => [n.id, n]));
    plan.cells.forEach((cp, i) => {
      const expectedCell = g.cell(cp.col, cp.row);
      expect(cp.index).toBe(i);
      expect(Math.abs(cp.cellRect.x - expectedCell.x)).toBeLessThanOrEqual(0.15);
      expect(Math.abs(cp.cellRect.y - expectedCell.y)).toBeLessThanOrEqual(0.15);
      expect(cp.cellRect.w).toBeCloseTo(expectedCell.w, 1);
      expect(cp.cellRect.h).toBeCloseTo(expectedCell.h, 1);
      // cardRect = cellRect 内缩默认 12, 与 scene.nodes 同一份 rect
      expect(cp.cardRect.x).toBeCloseTo(cp.cellRect.x + 12, 1);
      expect(cp.cardRect.y).toBeCloseTo(cp.cellRect.y + 12, 1);
      expect(cp.cardRect.w).toBe(plan.cardSize.w);
      expect(cp.cardRect.h).toBe(plan.cardSize.h);
      expect(plan.cards[cp.id]).toEqual(cp.cardRect);
      expect(nodeById.get(cp.id)?.rect).toEqual(cp.cardRect);
    });
    // 首格位置: (0,0) S 左上, (1,0) O 右上, (0,1) W 左下
    expect(plan.cells[0].label).toBe('优势');
    expect([plan.cells[0].row, plan.cells[0].col]).toEqual([0, 0]);
    expect([plan.cells[1].row, plan.cells[1].col]).toEqual([0, 1]);
    expect([plan.cells[2].row, plan.cells[2].col]).toEqual([1, 0]);
    expect(plan.chrome).toBeDefined();
    expect(plan.chrome!.texts.map((t) => t.id)).toEqual(['qs-chrome-title', 'qs-chrome-sub', 'qs-chrome-footer-0']);
    expectClean(built);
  });

  it('② 3×3 九宫格(不开 arrows): 二维 cells 与扁平 cells 结果一致, 9 格过门禁, 默认带外框与行列头', () => {
    const flat = cells9();
    const grid2d = [0, 1, 2].map((r) => flat.slice(r * 3, r * 3 + 3));
    const base = {
      cols: 3, rows: 3,
      poles: { top: ['守序', '中立', '混乱'], left: ['善良', '中立', '邪恶'] },
    };
    const bFlat = buildQuadrantScene({ ...base, cells: flat });
    const b2d = buildQuadrantScene({ ...base, cells: grid2d });
    expect(b2d.scene.nodes).toHaveLength(9);
    expect(bFlat.plan).toEqual(b2d.plan);
    expectClean(bFlat);
    expectClean(b2d);
    const markup = b2d.scene.embeds![0].asset.markup;
    expect(markup).toContain('守序');
    expect(markup).toContain('邪恶');
    // 无轴箭头时分区线仍是路径, 卡片不与任何线重叠(节点门禁已过); 验证每个 cell 都被 cardRect 覆盖
    for (const cp of b2d.plan.cells) {
      expect(cp.cardRect.x).toBeGreaterThanOrEqual(cp.cellRect.x);
      expect(cp.cardRect.y).toBeGreaterThanOrEqual(cp.cellRect.y);
      expect(cp.cardRect.x + cp.cardRect.w).toBeLessThanOrEqual(cp.cellRect.x + cp.cellRect.w + 0.15);
      expect(cp.cardRect.y + cp.cardRect.h).toBeLessThanOrEqual(cp.cellRect.y + cp.cellRect.h + 0.15);
    }
    // 缺省 cols/rows = 2×2
    const defDims = buildQuadrantScene({ cells: SWOT_CELLS });
    expect(defDims.plan.cols).toBe(2);
    expect(defDims.plan.rows).toBe(2);
    expectClean(defDims);
  });

  it('③ 卡片尺寸 = 全格 nodeFit 最大宽/高, 宽标题/多条目只顶开对应维度, 所有格仍同大同高', () => {
    const wide = '**这是一个用来顶开整行卡片宽度的超长中文主标题**';
    const cells: QuadrantCellSpec[] = [
      { label: wide, items: ['短'] },
      { label: '普通标题', items: ['条目一', '条目二', '条目三', '条目四', '条目五', '条目六'] },
      { label: '甲', sub: '次标签与条目合并' },
      { title: '丁格', tone: 'violet', variant: 'outline' },
    ];
    const built = buildQuadrantScene({ cols: 2, rows: 2, cells, cellInset: 16, maxWidth: 1000 });
    const fits = cells.map((c) => nodeFit({
      label: (c.label ?? c.title)!,
      sub: [...(c.sub ? [c.sub] : []), ...(c.items ?? [])].join('\n') || undefined,
      fontSize: 13, level: LEVEL, padding: [18, 14],
    }));
    expect(built.plan.cardSize.w).toBe(Math.ceil(Math.max(160, ...fits.map((f) => f.w))));
    expect(built.plan.cardSize.h).toBe(Math.ceil(Math.max(84, ...fits.map((f) => f.h))));
    for (const cp of built.plan.cells) {
      expect(cp.cardRect.w).toBe(built.plan.cardSize.w);
      expect(cp.cardRect.h).toBe(built.plan.cardSize.h);
      expect(cp.cardRect.x).toBeCloseTo(cp.cellRect.x + 16, 1);
    }
    expectClean(built);
  });

  it('④ 主题取色来自 toneStyle, 覆盖表 nodeStyles 可叠加, 同输入逐字节相同', () => {
    const theme = THEMES.dark;
    const spec = swotSpec({ theme, cells: SWOT_CELLS.map((c, i) => (i === 0 ? { ...c, variant: 'solid' } : c)), nodeStyles: { s: { radius: 4 } } });
    const b1 = buildQuadrantScene(spec);
    const b2 = buildQuadrantScene(spec);
    expect(b1.options.nodeStyles?.s?.radius).toBe(4);
    const res1 = exportScene(b1.scene, b1.options);
    const res2 = exportScene(b2.scene, b2.options);
    expect(res1.svg).toBe(res2.svg);
    expect(JSON.stringify(b1.plan)).toBe(JSON.stringify(b2.plan));
    expect(res1.svg).toContain(toneStyle(theme, 'emerald', 'solid').fill);
    expect(res1.svg).toContain(toneStyle(theme, 'blue', 'tint').fill);
    expect(b1.plan.chrome).toBeUndefined();
    expect(res1.report.metrics.warnings).toBe(0);
  });

  it('⑤ 坏入参守卫: 缺格 / 多格 / 极标签错配 / 1×1 / 3×3 开 arrows 等当场抛 ShapeInputError', () => {
    expect(() => buildQuadrantScene(null as unknown as QuadrantSceneSpec)).toThrow(ShapeInputError);
    expect(() => buildQuadrantScene(swotSpec({ cells: SWOT_CELLS.slice(0, 3) }))).toThrow(ShapeInputError);
    expect(() => buildQuadrantScene(swotSpec({ cells: [...SWOT_CELLS, { label: '多一格' }] }))).toThrow(ShapeInputError);
    // 二维行列错配
    expect(() => buildQuadrantScene({
      cols: 2, rows: 2, cells: [[SWOT_CELLS[0], SWOT_CELLS[1]], [SWOT_CELLS[2]]],
    })).toThrow(ShapeInputError);
    expect(() => buildQuadrantScene({ cols: 3, rows: 2, cells: SWOT_CELLS })).toThrow(ShapeInputError);
    // 极标签数量错配: 数组长度须等于该边格位数
    expect(() => buildQuadrantScene(swotSpec({ poles: { top: ['一', '二', '三'] } }))).toThrow(ShapeInputError);
    expect(() => buildQuadrantScene(swotSpec({ poles: { left: ['只有一项'] } }))).toThrow(ShapeInputError);
    expect(() => buildQuadrantScene(swotSpec({ poles: { bottom: ['含\n换行', 'B'] } }))).toThrow(ShapeInputError);
    // 1×1 与非法分区数
    expect(() => buildQuadrantScene({ cols: 1, rows: 1, cells: [{ label: '独格' }] })).toThrow(ShapeInputError);
    expect(() => buildQuadrantScene(swotSpec({ cols: 0 }))).toThrow(ShapeInputError);
    expect(() => buildQuadrantScene(swotSpec({ rows: 1.5 as never }))).toThrow(ShapeInputError);
    // 3×3 开中轴 arrows 必须抛(quadrantShape 原生守卫)
    expect(() => buildQuadrantScene({ cols: 3, rows: 3, cells: cells9(), arrows: true })).toThrow(ShapeInputError);
    expect(() => buildQuadrantScene({ cols: 3, rows: 3, cells: cells9(), rules: { arrows: true } })).toThrow(ShapeInputError);
    // 其它字段守卫(含显式 id 重名)
    expect(() => buildQuadrantScene(swotSpec({
      cells: SWOT_CELLS.map((c, i) => ({ ...c, id: i < 2 ? 'dup' : c.id })),
    }))).toThrow(ShapeInputError);
    for (const bad of [
      { cells: [{ label: '' }, { label: 'b' }, { label: 'c' }, { label: 'd' }] },
      { cells: [{ items: ['无标题'] }, { label: 'b' }, { label: 'c' }, { label: 'd' }] },
      { cells: [{ label: 'a', tone: 'bad' as never }, { label: 'b' }, { label: 'c' }, { label: 'd' }] },
      { cells: [{ label: 'a', items: [''] }, { label: 'b' }, { label: 'c' }, { label: 'd' }] },
      { cellInset: 0, gap: { x: 0, y: 0 } }, { cardPad: 2 }, { minCardW: -1 },
      { maxWidth: 200 }, { sub: '无标题副标' },
    ]) {
      expect(() => buildQuadrantScene(swotSpec(bad))).toThrow(ShapeInputError);
    }
    expect(() => buildQuadrantScene(swotSpec({ maxWidth: 200 }))).toThrow(/maxWidth/);
    // showRules: false 关掉轴线仍画 poles, 且照样过门禁
    const noRules = buildQuadrantScene(swotSpec({ showRules: false }));
    expectClean(noRules);
  });
});
