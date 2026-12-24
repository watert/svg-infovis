// patterns/sequence · buildSequenceScene 的判据(一个 describe 块)
import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { ShapeInputError } from '../guard.js';
import { exportScene } from '../export.js';
import { THEMES } from '../theme.js';
import { buildSequence, DEMO_SEQUENCE, SEQ_DEFAULTS } from '../../templates/sequence.js';
import { buildSequenceScene, SEQUENCE_DEFAULTS, type SequenceSceneSpec } from './sequence.js';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

const BASE_SPEC: SequenceSceneSpec = {
  actors: [
    { id: 'cli', label: '客户端', sub: 'CLI', tone: 'slate' },
    { id: 'svc', label: '调度服务', sub: 'queue', tone: 'blue', variant: 'solid' },
    { id: 'db', label: '任务库', sub: 'SQL', tone: 'amber' },
  ],
  messages: [
    { from: 'cli', to: 'svc', label: '提交任务', tone: 'blue' },
    { from: 'svc', to: 'db', label: 'INSERT job', tone: 'blue' },
    { from: 'db', to: 'svc', label: 'job id', tone: 'slate' },
    { from: 'svc', to: 'svc', label: '本地校验', tone: 'violet' },
    { from: 'svc', to: 'cli', label: '202 Accepted', tone: 'emerald' },
  ],
  activations: [
    { actor: 'svc', from: 0, to: 4 },
    { actor: 'db', from: 1, to: 2 },
  ],
};

describe('patterns/sequence · buildSequenceScene', () => {
  it('① 常规 Spec 直出 { scene, options, plan }, exportScene showcase pass=true 且 draft=false', () => {
    const built = buildSequenceScene({
      ...BASE_SPEC,
      title: '任务投递时序',
      sub: '虚构示例: 客户端 → 调度服务 → 任务库',
      footer: '由 buildSequenceScene 声明式生成',
      maxWidth: 900,
    });
    expect(built.options.level).toBe('showcase');
    expect(built.options.fit).toBe(true);
    expect(built.options.theme).toBe(THEMES.light);
    const out = exportScene(built.scene, built.options);
    expect(out.report.pass).toBe(true);
    expect(out.draft).toBe(false);
    expect(out.report.diagnostics).toEqual([]);
    expect(out.svg).not.toContain('NaN');
  });

  it('② 默认旋钮与模板 SEQ_DEFAULTS 数值完全一致, 缺省审计档 / theme / fit 与模板同口径', () => {
    expect({ ...SEQUENCE_DEFAULTS }).toEqual({ ...SEQ_DEFAULTS });
    const built = buildSequenceScene(BASE_SPEC);
    expect(built.options.level).toBe('showcase');
    expect(built.options.fit).toBe(true);
    expect(built.options.theme).toEqual(THEMES.light);
  });

  it('③ 与模板旧接口同输入(不声明 chrome title)时 scene 逐字段一致, 导出 SVG 逐字节相同', () => {
    const { title: _title, ...plainSpec } = DEMO_SEQUENCE;
    const built = buildSequenceScene(plainSpec);
    const legacy = buildSequence(plainSpec);
    expect(built.scene).toEqual(legacy.scene);
    expect(built.options.level).toBe(legacy.opts.level);
    expect(built.options.fit).toBe(legacy.opts.fit);
    expect(built.options.theme).toEqual(legacy.opts.theme);
    expect(built.options.edgeStyles).toEqual(legacy.opts.edgeStyles);
    expect(exportScene(built.scene, built.options).svg).toBe(exportScene(legacy.scene, legacy.opts).svg);
    expect(exportScene(built.scene, built.options).report.pass).toBe(true);
  });

  it('④ plan 读数自洽: 泳道盒 / 列心 / 行 y / 消息折点 / 激活条区间可对回 scene', () => {
    const built = buildSequenceScene(BASE_SPEC);
    const { plan, scene } = built;
    expect(plan.columns).toHaveLength(BASE_SPEC.actors.length);
    expect(plan.gaps).toHaveLength(BASE_SPEC.actors.length - 1);
    expect(plan.rows).toHaveLength(BASE_SPEC.messages.length);
    expect(plan.needs).toHaveLength(BASE_SPEC.actors.length - 1);
    for (const n of plan.needs) expect(n.used).toBe(plan.gaps[n.index]);
    BASE_SPEC.actors.forEach((a, i) => {
      const r = plan.actorRects[a.id];
      expect(scene.nodes.find((n) => n.id === a.id)?.rect).toEqual(r);
      // 盒左缘 Math.round 取整 ⇒ 盒心距名义列心 ≤0.5px; 泳道线端点 x 严格等于列心
      expect(Math.abs(r.x + r.w / 2 - plan.columns[i])).toBeLessThanOrEqual(0.5);
      expect(scene.edges.find((e) => e.id === `life:${a.id}`)?.points[0].x).toBe(plan.columns[i]);
    });
    plan.messages.forEach((m, i) => {
      expect(m.id).toBe(`m${i}`);
      expect(m.y).toBe(plan.rows[i]);
      expect(scene.edges.find((e) => e.id === m.id)?.points).toEqual(m.points);
      expect(m.points[0].y).toBe(plan.rows[i]);
    });
    plan.bars.forEach((b) => {
      expect(b.rect.y).toBe(plan.rows[b.from]);
      const col = BASE_SPEC.actors.findIndex((a) => a.id === b.actor);
      expect(Math.abs(b.rect.x + b.rect.w / 2 - plan.columns[col])).toBeLessThanOrEqual(0.5);
      expect(scene.nodes.find((n) => n.id === b.id)?.rect).toEqual(b.rect);
    });
    expect(plan.lifelineTop).toBeLessThan(plan.rows[0]);
    expect(plan.lifelineBottom).toBeGreaterThan(plan.rows[plan.rows.length - 1]);
    expect(scene.texts).toBeUndefined();
  });

  it('⑤ chrome 位置与 plan.chrome 自洽; 显式 fit: false 与 dark theme / edgeStyles 覆盖生效', () => {
    const built = buildSequenceScene({
      ...BASE_SPEC,
      title: '带页眉页脚的序列图',
      sub: '副标题行',
      footer: ['注记一', '注记二'],
      fit: false,
      theme: THEMES.dark,
      edgeStyles: { 'life:cli': { dash: 'none', width: 2 } },
    });
    expect(built.plan.chrome?.headerRect).not.toBeNull();
    expect(built.plan.chrome?.footerRect).not.toBeNull();
    expect(built.plan.chrome?.texts).toHaveLength(4);
    expect(built.scene.texts).toEqual(built.plan.chrome?.texts);
    expect(built.options.fit).toBe(false);
    expect(built.options.theme).toBe(THEMES.dark);
    expect(built.options.edgeStyles?.['life:cli']).toMatchObject({ dash: 'none', width: 2 });
    expect(built.options.edgeStyles?.['life:svc']).toMatchObject({ dash: '2 7' });
    expect(exportScene(built.scene, built.options).report.pass).toBe(true);
  });

  it('⑥ 字节确定性: 同输入两次导出的 SVG 与 sha256 完全相等', () => {
    const spec: SequenceSceneSpec = { ...BASE_SPEC, title: '确定性校验' };
    const a = buildSequenceScene(spec);
    const b = buildSequenceScene(spec);
    expect(JSON.stringify(a.plan)).toBe(JSON.stringify(b.plan));
    expect(exportScene(a.scene, a.options).svg).toBe(exportScene(b.scene, b.options).svg);
    expect(sha256(exportScene(a.scene, a.options).svg)).toBe(sha256(exportScene(b.scene, b.options).svg));
  });

  it('⑦ 典型坏入参一律当场抛 ShapeInputError', () => {
    const expectBad = (patch: Partial<SequenceSceneSpec> | Record<string, unknown>) => {
      expect(() => buildSequenceScene({ ...BASE_SPEC, ...patch })).toThrow(ShapeInputError);
    };
    expectBad({ actors: [] });
    expectBad({ actors: [BASE_SPEC.actors[0], BASE_SPEC.actors[0]] });
    expectBad({ actors: [{ id: 'x', label: '' }], messages: [] });
    expectBad({ messages: [{ from: 'cli', to: 'ghost' }] });
    expectBad({ messages: [{ from: 'cli', to: 'svc', label: '' }] });
    expectBad({ messages: 'nope' });
    expectBad({ activations: [{ actor: 'ghost', from: 0, to: 1 }] });
    expectBad({ activations: [{ actor: 'svc', from: 0, to: 99 }] });
    expectBad({ activations: [{ actor: 'svc', from: 4, to: 1 }] });
    expectBad({ activations: [{ actor: 'svc', from: 0, to: 0 }], barW: 16 });
    expectBad({ rowGap: -1 });
    expectBad({ margin: Number.NaN });
    expectBad({ level: 'draft' });
    expectBad({ maxWidth: 0 });
    expectBad({ maxWidth: 320 });
    expectBad({ footer: '没有 title 的 footer' });
    expectBad({ actors: [{ id: 'a', label: 'A', tone: 'neon' }, { id: 'b', label: 'B' }], messages: [] });
    expect(() => buildSequenceScene(null as unknown as SequenceSceneSpec)).toThrow(ShapeInputError);
  });
});
