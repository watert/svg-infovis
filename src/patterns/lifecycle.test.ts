// patterns/lifecycle · buildLifecycleScene 的判据(一个 describe 块)
import { describe, expect, it } from 'bun:test';
import { ShapeInputError } from '../guard.js';
import { exportScene } from '../export.js';
import { THEMES } from '../theme.js';
import { buildLifecycle, DEMO_LIFECYCLE, LIFECYCLE_DEFAULTS } from '../../templates/lifecycle.js';
import { buildLifecycleScene, LIFECYCLE_DEFAULTS as PATTERN_LIFECYCLE_DEFAULTS, type LifecycleSceneSpec } from './lifecycle.js';

const BASE_SPEC: LifecycleSceneSpec = {
  bands: [
    { id: 'main', label: '01 / 主流程', from: 0, to: 3, tone: 'slate' },
    { id: 'exc', label: '02 / 异常与恢复', from: 1, to: 2, tone: 'amber' },
    { id: 'end', label: '03 / 终态', from: 3, to: 3, tone: 'rose' },
  ],
  states: [
    { id: 'new', label: '新建', sub: 'queued', band: 'main', col: 0, tone: 'blue' },
    { id: 'run', label: '执行中', sub: 'running', band: 'main', col: 1, tone: 'emerald', focus: true },
    { id: 'check', label: '复核', sub: 'review', band: 'main', col: 2, tone: 'blue' },
    { id: 'done', label: '完成', sub: 'done', band: 'main', col: 3, tone: 'violet' },
    { id: 'manual', label: '人工介入', sub: 'manual', band: 'exc', col: 1, tone: 'amber' },
    { id: 'retry', label: '可重试失败', sub: 'retryable', band: 'exc', col: 2, tone: 'rose' },
    { id: 'dead', label: '已终止', sub: 'aborted', band: 'end', col: 3, tone: 'rose' },
    { id: 'closed', label: '已归档', sub: 'closed', band: 'end', col: 3, row: 1, tone: 'slate' },
  ],
  transitions: [
    { id: 't-new-run', from: 'new', to: 'run' },
    { id: 't-run-check', from: 'run', to: 'check' },
    { id: 't-check-done', from: 'check', to: 'done' },
    { id: 't-run-manual', from: 'run', to: 'manual', tone: 'amber' },
    { id: 't-check-retry', from: 'check', to: 'retry', tone: 'rose' },
    { id: 't-manual-retry', from: 'manual', to: 'retry', tone: 'amber' },
    { id: 't-retry-run', from: 'retry', to: 'run', label: '自动重试', tone: 'emerald' },
    { id: 't-done-dead', from: 'done', to: 'dead', tone: 'rose' },
    { id: 't-dead-closed', from: 'dead', to: 'closed' },
  ],
};

describe('patterns/lifecycle · buildLifecycleScene', () => {
  it('① 三段阶段带常规 Spec: showcase pass=true draft=false, errors=0, warning 仅限白名单 long_edge', () => {
    const built = buildLifecycleScene({
      ...BASE_SPEC,
      title: '异步任务状态流转',
      sub: '虚构示例: 主流程 · 异常恢复 · 终态出口',
      footer: 'buildLifecycleScene 声明式直出',
    });
    expect(built.options.level).toBe('showcase');
    expect(built.options.fit).toBe(true);
    const out = exportScene(built.scene, built.options);
    expect(out.report.pass).toBe(true);
    expect(out.draft).toBe(false);
    expect(out.report.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const warnings = out.report.diagnostics
      .filter((d) => d.severity === 'warning')
      .map((d) => `${d.severity}:${d.code}:${d.subject.id}`)
      .sort();
    expect(warnings.every((w) => w.startsWith('warning:long_edge:'))).toBe(true);
  });

  it('② 默认旋钮与模板 LIFECYCLE_DEFAULTS 数值一致, 缺省审计档 / theme / fit 与模板一致', () => {
    expect({ ...PATTERN_LIFECYCLE_DEFAULTS }).toEqual({ ...LIFECYCLE_DEFAULTS });
    const built = buildLifecycleScene(BASE_SPEC);
    expect(built.options.level).toBe('showcase');
    expect(built.options.fit).toBe(true);
    expect(built.options.theme).toEqual(THEMES.light);
  });

  it('③ 与模板旧接口同输入(不声明 chrome title)时 scene 逐字段一致, 导出 SVG 逐字节相同', () => {
    const { title: _title, ...plainSpec } = DEMO_LIFECYCLE;
    const built = buildLifecycleScene(plainSpec);
    const legacy = buildLifecycle(plainSpec);
    expect(built.scene).toEqual(legacy.scene);
    expect(built.options.edgeStyles).toEqual(legacy.opts.edgeStyles);
    expect(built.options.level).toBe(legacy.opts.level);
    expect(built.options.fit).toBe(legacy.opts.fit);
    expect(exportScene(built.scene, built.options).svg).toBe(exportScene(legacy.scene, legacy.opts).svg);
  });

  it('④ plan 读数自洽: boxes / bands.rule / routes.points / legendAnchor 对回 scene', () => {
    const built = buildLifecycleScene(BASE_SPEC);
    const { plan, scene } = built;
    expect(plan.columns.length).toBe(4);
    expect(plan.gaps).toHaveLength(3);
    for (const s of BASE_SPEC.states) {
      expect(scene.nodes.find((n) => n.id === s.id)?.rect).toEqual(plan.boxes[s.id]);
    }
    plan.routes.forEach((r) => {
      const edge = scene.edges.find((e) => e.id === r.id);
      expect(edge?.points).toEqual(r.points);
      expect(edge?.from).toBe(r.from);
      expect(edge?.to).toBe(r.to);
    });
    plan.bands.forEach((b) => {
      expect(b.rule.w).toBeGreaterThan(0);
      const line = scene.edges.find((e) => e.id === `band-${b.id}`);
      expect(line?.points).toEqual([{ x: b.rule.x, y: b.rule.y }, { x: b.rule.x + b.rule.w, y: b.rule.y }]);
    });
    // 同列下落边是 2 点直线
    const tDeadClosed = scene.edges.find((e) => e.id === 't-dead-closed');
    expect(tDeadClosed?.points).toHaveLength(2);
    expect(plan.legendAnchor.y).toBeGreaterThan(Math.max(...Object.values(plan.boxes).map((r) => r.y + r.h)));
  });

  it('⑤ via 显式折点优先且 plan 标 declarative; 跨列 spanMin 顶开列距并在 needs[].by 记账', () => {
    const via = [{ x: 180, y: 880 }, { x: 180, y: 36 }, { x: 620, y: 36 }];
    const viaBuilt = buildLifecycleScene({
      ...BASE_SPEC,
      transitions: BASE_SPEC.transitions.map((t) => (t.id === 't-retry-run' ? { ...t, via } : t)),
    });
    const r = viaBuilt.plan.routes.find((x) => x.id === 't-retry-run');
    expect(r?.family).toBe('via');
    expect(r?.declarative).toBe(true);
    expect(r?.points).toContainEqual(via[0]);
    expect(r?.points).toContainEqual(via[2]);

    const wide = buildLifecycleScene({ ...BASE_SPEC, bands: BASE_SPEC.bands.map((b) => (b.id === 'exc' ? { ...b, spanMin: 900 } : b)) });
    expect(wide.plan.needs.flatMap((n) => n.by)).toContain('band:exc');
    expect(wide.plan.bands.find((b) => b.id === 'exc')?.span ?? 0).toBeGreaterThanOrEqual(900);
  });

  it('⑥ 字节确定性: 同输入两次导出 SVG 逐字节相等', () => {
    const spec: LifecycleSceneSpec = { ...BASE_SPEC, title: '确定性' };
    const a = buildLifecycleScene(spec);
    const b = buildLifecycleScene(spec);
    expect(exportScene(a.scene, a.options).svg).toBe(exportScene(b.scene, b.options).svg);
    expect(JSON.stringify(a.plan)).toBe(JSON.stringify(b.plan));
  });

  it('⑦ 典型坏入参一律当场抛 ShapeInputError', () => {
    const expectBad = (patch: Partial<LifecycleSceneSpec> | Record<string, unknown>) => {
      expect(() => buildLifecycleScene({ ...BASE_SPEC, ...patch })).toThrow(ShapeInputError);
    };
    expectBad({ bands: [] });
    expectBad({ states: [] });
    expectBad({ bands: [BASE_SPEC.bands[0], BASE_SPEC.bands[0]] });
    expectBad({ states: BASE_SPEC.states.map((s) => (s.id === 'new' ? { ...s, band: 'ghost' } : s)) });
    expectBad({ states: [BASE_SPEC.states[0], BASE_SPEC.states[0]], bands: BASE_SPEC.bands });
    expectBad({ states: BASE_SPEC.states.map((s) => (s.id === 'retry' ? { ...s, col: 1.5 } : s)) });
    expectBad({ states: BASE_SPEC.states.map((s) => (s.id === 'manual' ? { ...s, col: 2, row: 0 } : s)) });
    expectBad({ transitions: [{ from: 'new', to: 'nowhere' }] });
    expectBad({ transitions: [{ from: 'new', to: 'run', id: 'dup' }, { from: 'run', to: 'check', id: 'dup' }] });
    expectBad({ transitions: [{ from: 'new', to: 'run', via: [{ x: Number.NaN, y: 0 }] }] });
    expectBad({ transitions: [{ from: 'new', to: 'run', fromSide: 'diagonal' }] });
    expectBad({ bands: BASE_SPEC.bands.map((b) => (b.id === 'exc' ? { ...b, from: 2, to: 3 } : b)) });
    expectBad({ bands: BASE_SPEC.bands.map((b) => (b.id === 'exc' ? { ...b, spanMin: -5 } : b)) });
    expectBad({ maxWidth: 500 });
    expectBad({ maxWidth: -10 });
    expectBad({ level: 'loose' });
    expectBad({ sub: '没有 title 的副标题' });
    expect(() => buildLifecycleScene([] as unknown as LifecycleSceneSpec)).toThrow(ShapeInputError);
  });
});
