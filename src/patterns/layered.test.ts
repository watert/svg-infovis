// =====================================================================
// patterns/layered.test · buildLayeredScene 单测
// 守: 声明式分层 + 跨层边 / 纯层带 / 样式与 chrome / plan 与 scene 同源 / 门禁与字节确定 / ShapeInputError
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { ShapeInputError } from '../guard.js';
import { THEMES } from '../theme.js';
import { exportScene } from '../export.js';
import { nodeFit } from '../knives/fit.js';
import {
  LAYERED_SCENE_DEFAULTS, buildLayeredScene,
  type LayeredSceneSpec,
} from './layered.js';
import { built as galleryBuilt } from '../../examples/gallery/layered-builder.js';

const N = (id: string, label = id) => ({ id, label });

/** 常规三层样本: 相邻层竖直直连 + 指向整带层框 + 同层显式面 */
const sampleSpec = (): LayeredSceneSpec => ({
  title: '虚构检索系统分层',
  sub: '接入 → 编排 → 存储',
  footer: ['声明式 Spec 直出', '跨层与层内连线分离'],
  maxWidth: 1000,
  layers: [
    { id: 'edge', label: '接入层', tone: 'slate', rows: [[N('gw', '网关'), N('auth', '鉴权'), N('quota', '限流器')]] },
    {
      id: 'orch', label: '编排层', tone: 'blue',
      rows: [
        [N('router', '请求路由'), N('planner', '任务编排')],
        [N('worker', '执行器'), N('retry', '重试队列')],
      ],
    },
    {
      id: 'store', label: '存储层', tone: 'emerald',
      rows: [
        [N('db', '主库'), N('cache', '缓存')],
        [N('archive', '归档库')],
      ],
    },
  ],
  edges: [
    { id: 'in-1', from: 'gw', to: 'router', tone: 'slate' },
    { id: 'in-band', from: 'auth', to: 'orch', label: '进入编排', tone: 'blue', toT: 0.75 },
    { id: 'w-r', from: 'worker', to: 'router', fromSide: 'top', toSide: 'bottom', tone: 'blue' },
    { id: 'out-1', from: 'retry', to: 'store', label: '落盘', tone: 'emerald', toT: 0.6 },
  ],
});

const expectCleanExport = (built: ReturnType<typeof buildLayeredScene>) => {
  const out = exportScene(built.scene, built.options);
  expect(out.report.pass).toBe(true);
  expect(out.draft).toBe(false);
  expect(out.report.metrics.errors).toBe(0);
  expect(out.report.metrics.warnings).toBe(0);
  expect(out.svg).toStartWith('<?xml');
  expect(out.svg).not.toContain('NaN');
  return out.svg;
};

const thrown = (spec: unknown): ShapeInputError => {
  try {
    buildLayeredScene(spec as LayeredSceneSpec);
  } catch (e) {
    expect(e).toBeInstanceOf(ShapeInputError);
    return e as ShapeInputError;
  }
  throw new Error('本该抛 ShapeInputError, 却返回了 BuiltDiagram');
};

describe('buildLayeredScene', () => {
  it('常规多层声明 + 跨层边 / 层框锚点: exportScene 0 error / 0 warning, options 与原模板同源', () => {
    const built = buildLayeredScene(sampleSpec());
    expectCleanExport(built);
    expect(built.options.level).toBe('showcase');
    expect(built.options.theme).toEqual(THEMES.light);
    expect(built.options.fit).toBe(true);
    expect(built.options.title).toBe('虚构检索系统分层');
    expect(built.scene.nodes.length).toBe(10);
    expect(built.scene.edges.length).toBe(4);
    expect(built.scene.groups?.length).toBe(3);
    expect(built.plan.layers.length).toBe(3);
    // 自动选面与显式选面的依据都写进 plan
    const e1 = built.plan.edges.find((e) => e.id === 'in-1')!;
    expect([e1.fromSide, e1.toSide, e1.fromBasis, e1.toBasis]).toEqual(['bottom', 'top', 'auto:adjacent-layer', 'auto:adjacent-layer']);
    const inBand = built.plan.edges.find((e) => e.id === 'in-band')!;
    expect(inBand.to).toBe('orch');
    expect(inBand.toBasis).toBe('auto:adjacent-layer');
    const wr = built.plan.edges.find((e) => e.id === 'w-r')!;
    expect([wr.fromSide, wr.toSide, wr.fromBasis]).toEqual(['top', 'bottom', 'explicit']);
    // 自动选面同样支持反向(下层 → 上层): 顶出底进
    const up = buildLayeredScene({
      layers: [
        { id: 'u', label: '上层', rows: [[N('a')]] },
        { id: 'd', label: '下层', rows: [[N('b')]] },
      ],
      edges: [{ from: 'b', to: 'a' }],
    });
    expect([up.plan.edges[0].fromSide, up.plan.edges[0].toSide]).toEqual(['top', 'bottom']);
  });

  it('无跨层边纯层带(edges 省略 / 空数组): 派生框与 band 全宽带都干净出图', () => {
    const layers = [
      { id: 'l1', label: '一层', tone: 'slate' as const, rows: [[N('a', '甲'), N('b', '乙')]] },
      { id: 'l2', label: '二层', tone: 'emerald' as const, rows: [[N('c', '丙'), N('d', '丁')]] },
    ];
    const derived = buildLayeredScene({ layers });
    expectCleanExport(derived);
    expect(derived.scene.edges).toEqual([]);
    expect(derived.plan.gaps.length).toBe(1);
    expect(derived.plan.gaps[0].by).toEqual(['content:l1']);
    expect(derived.plan.chrome).toBeUndefined();
    expect(derived.scene.texts).toBeUndefined();

    const band = buildLayeredScene({ layers, frame: 'band', nodeH: 44 });
    expectCleanExport(band);
    const ws = new Set(band.plan.layers.map((l) => l.frame.w));
    expect(ws.size).toBe(1); // 全宽铺满
    for (const l of band.plan.layers) {
      const g = band.scene.groups!.find((g) => g.id === l.id)!;
      expect(g.frame).toBe('declared');
    }
  });

  it('样式与 chrome 组合: tone/variant/shape + 覆盖表 + dark theme + 自定义 fit + footer 单串', () => {
    const built = buildLayeredScene({
      title: '存储与检索分层(虚构)',
      sub: 'dark + 样式覆盖',
      footer: '单条页脚注记',
      theme: THEMES.dark,
      level: 'standard',
      fit: { padding: 28, bleed: 2 },
      fontFamily: 'monospace',
      layers: [
        { id: 'q', label: '查询入口', rows: [[{ id: 'api', label: '检索 API', tone: 'blue' }, { id: 'cache', label: '热缓存', tone: 'amber', variant: 'solid' }]] },
        { id: 's', label: '存储层', rows: [[{ id: 'db', label: '主库', shape: 'cylinder', tone: 'violet' }, { id: 'vec', label: '向量索引', shape: 'cylinder', tone: 'teal', variant: 'tint' }]] },
      ],
      edges: [{ from: 'cache', to: 'db', label: '回源', tone: 'amber', labelDy: -8, fromT: 0.3, toT: 0.5 }],
      nodeStyles: { api: { dash: '4 3' } },
      groupStyles: { s: { radius: 6 } },
      edgeStyles: { e0: { dash: '2 2' } },
    });
    expectCleanExport(built);
    expect(built.options.theme).toBe(THEMES.dark);
    expect(built.options.level).toBe('standard');
    expect(built.options.fit).toEqual({ padding: 28, bleed: 2 });
    expect(built.options.fontFamily).toBe('monospace');
    expect(built.options.nodeStyles?.api?.dash).toBe('4 3');
    expect(built.plan.boxes.db.h).toBe(built.plan.boxH);
    expect(built.plan.chrome?.texts.length).toBe(3);
    expect(built.scene.texts?.length).toBe(3);

    const noFit = buildLayeredScene({ layers: [{ id: 'a', label: '层', rows: [[N('x', '盒')]] }], fit: false, level: 'standard' });
    expect(noFit.options.fit).toBe(false);
    expect(noFit.options.level).toBe('standard');
    expect(noFit.options.theme).toBe(THEMES.light);
    const out = exportScene(noFit.scene, noFit.options);
    expect(out.report.pass).toBe(true);
    expect(out.draft).toBe(false);
  });

  it('plan 读数与 scene 一致: 盒 / 框 / 边折点 / 画布尺寸 / 层距账可逐位对账', () => {
    const built = buildLayeredScene(sampleSpec());
    const { scene, plan } = built;
    for (const n of scene.nodes) expect(plan.boxes[n.id]).toEqual(n.rect);
    expect(Object.keys(plan.boxes).sort()).toEqual(scene.nodes.map((n) => n.id).sort());
    for (const l of plan.layers) {
      const g = scene.groups!.find((g) => g.id === l.id)!;
      expect(l.frame).toEqual(g.rect);
      expect(l.members.length).toBeGreaterThan(0);
      // 每行 y 读数 = 该行首节点盒顶
      const ys = new Set(l.members.map((id) => plan.boxes[id].y));
      expect([...ys].sort((a, b) => a - b)).toEqual(l.rows);
    }
    for (const pe of plan.edges) {
      const se = scene.edges.find((e) => e.id === pe.id)!;
      expect(pe.points).toEqual(se.points);
      expect(pe.points.every((p) => Number.isInteger(Math.round(p.x * 10)) && Number.isInteger(Math.round(p.y * 10)))).toBe(true);
    }
    expect(plan.width).toBe(scene.width);
    expect(plan.height).toBe(scene.height);
    expect(plan.corridors.length).toBe(2);
    plan.gaps.forEach((g) => {
      expect(g.used).toBeGreaterThanOrEqual(Math.max(g.content, g.lanes));
    });
    // 行内盒宽严格由 nodeFit 反算
    const n0 = scene.nodes.find((n) => n.id === 'gw')!;
    expect(plan.boxes.gw.w).toBe(nodeFit({ label: '网关', level: 'showcase' }).w);
    expect(n0.rect.w).toBe(plan.boxes.gw.w);

    // 多腰线走廊: 6 条并行跨层边把 `lanes` 需求顶成主导
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const multi = buildLayeredScene({
      layers: [
        { id: 'up', label: '上层', rows: [ids.map((id) => N(id))] },
        { id: 'down', label: '下层', rows: [ids.map((_, i) => N(`p${i}`))] },
      ],
      edges: ids.map((id, i) => ({ from: id, to: `p${i}` })),
      maxWidth: 2000,
    });
    expect(multi.plan.gaps[0].lanes).toBeGreaterThan(multi.plan.gaps[0].content);
    expect(multi.plan.gaps[0].used).toBe(multi.plan.gaps[0].lanes);
    expect(multi.plan.gaps[0].by).toEqual(['lanes:up→down']);
    expect(LAYERED_SCENE_DEFAULTS.layerGap).toBe(96);
  });

  it('门禁确定性: 同 spec 两次构建与两次 exportScene 逐字节相同; gallery 示例 0/0 通过', () => {
    const b1 = buildLayeredScene(sampleSpec());
    const b2 = buildLayeredScene(sampleSpec());
    const s1 = exportScene(b1.scene, b1.options).svg;
    const s2 = exportScene(b1.scene, b1.options).svg;
    const s3 = exportScene(b2.scene, b2.options).svg;
    expect(s1).toBe(s2);
    expect(s1).toBe(s3);

    expectCleanExport(galleryBuilt);
    expect(galleryBuilt.plan.layers.length).toBe(3);
    expect(galleryBuilt.scene.nodes.length).toBe(11);
  });

  it('坏输入抛 ShapeInputError: 空层 / 空行空节点 / 重名 / 悬空引用', () => {
    expect(() => thrown(null)).toThrow(ShapeInputError);
    expect(() => thrown({})).toThrow(/layers/);
    expect(() => thrown({ layers: [] })).toThrow(/非空数组/);
    expect(() => thrown({ layers: [{ id: 'l', label: 'L', rows: [] }] })).toThrow(/一行都没有/);
    expect(() => thrown({ layers: [{ id: 'l', label: 'L', rows: [[]] }] })).toThrow(/这一行没有节点/);
    expect(() => thrown({ layers: [{ id: 'l', label: 'L', rows: [[N('a'), N('a')]] }] })).toThrow(/重名/);
    expect(() => thrown({ layers: [{ id: 'a', label: 'L', rows: [[N('a')]] }] })).toThrow(/重名/);
    expect(() => thrown({ layers: [{ id: 'l1', label: 'A', rows: [[N('x')]] }, { id: 'l1', label: 'B', rows: [[N('y')]] }] })).toThrow(/重名/);
    expect(() => thrown({ layers: [{ id: 'l', label: '', rows: [[N('a')]] }] })).toThrow(/label/);
    expect(() => thrown({ layers: [{ id: 'l', label: 'L', rows: [[{ id: 'a', label: '' }]] }] })).toThrow(/label/);

    const ghost = thrown({ ...sampleSpec(), edges: [{ from: 'gw', to: 'ghost' }] });
    expect(ghost.field).toBe('edges[0].to');
    expect(ghost.message).toMatch(/不是任何节点 \/ 层的 id/);
  });

  it('坏输入抛 ShapeInputError: 非正预算 / 超 maxWidth / 负尺寸旋钮 / 词表与端口参数越界', () => {
    expect(() => thrown({ ...sampleSpec(), maxWidth: 0 })).toThrow(ShapeInputError);
    expect(() => thrown({ ...sampleSpec(), maxWidth: -10 })).toThrow(ShapeInputError);
    expect(() => thrown({ ...sampleSpec(), maxWidth: Number.NaN })).toThrow(ShapeInputError);
    const over = thrown({ ...sampleSpec(), maxWidth: 300 });
    expect(over.field).toBe('maxWidth');
    expect(over.message).toMatch(/超出 maxWidth 预算/);

    expect(() => thrown({ ...sampleSpec(), nodeGapX: -1 })).toThrow(/为负/);
    expect(() => thrown({ ...sampleSpec(), nodeH: -5 })).toThrow(/为负/);
    expect(() => thrown({ ...sampleSpec(), layerPad: 4 })).toThrow(/装不下框内标题/);
    expect(() => thrown({ ...sampleSpec(), frame: 'float' as never })).toThrow(/词表/);
    expect(() => thrown({ ...sampleSpec(), level: 'strict' as never })).toThrow(ShapeInputError);
    expect(() => thrown({ ...sampleSpec(), edges: [{ from: 'gw', to: 'router', fromT: 1.5 }] })).toThrow(/不在 \[0, 1\]/);
    expect(() => thrown({ ...sampleSpec(), edges: [{ from: 'gw', to: 'router', fromSide: 'up' as never }] })).toThrow(ShapeInputError);
    expect(() => thrown({ ...sampleSpec(), edges: [{ id: 'dup', from: 'gw', to: 'router' }, { id: 'dup', from: 'auth', to: 'router' }] })).toThrow(/边 id 重名/);
    expect(() => thrown({ ...sampleSpec(), edges: [{ from: 'gw', to: 'router', via: 'bad' as never }] })).toThrow(/折点数组/);

    // 层标题比窄层框还宽
    expect(() => thrown({
      layers: [
        { id: 'a', label: '这是一个非常长的层框标题会把窄框撑爆', rows: [[N('x', '窄')]] },
        { id: 'b', label: '下', rows: [[N('y', '窄')]] },
      ],
    })).toThrow(/比这一层的框还宽/);
  });

  it('端口三护栏: 同层 / 自环 / 跳层 / 非末行首行不给 side 当场抛; 显式 side 永远赢', () => {
    const three: LayeredSceneSpec = {
      layers: [
        { id: 'l1', label: '一', rows: [[N('a1'), N('a2')], [N('a3')]] },
        { id: 'l2', label: '二', rows: [[N('b1')]] },
        { id: 'l3', label: '三', rows: [[N('c1')]] },
      ],
    };
    expect(() => thrown({ ...three, edges: [{ from: 'a1', to: 'a2' }] })).toThrow(/同层/);
    expect(() => thrown({ ...three, edges: [{ from: 'a1', to: 'a1' }] })).toThrow(/自环/);
    expect(() => thrown({ ...three, edges: [{ from: 'a1', to: 'c1' }] })).toThrow(/隔着 1 层/);
    expect(() => thrown({ ...three, edges: [{ from: 'a1', to: 'b1' }] })).toThrow(/不在上层末行/);
    // 非末行源给了显式端口 → 可以出(不替作者猜, 显式优先)
    const explicit = buildLayeredScene({ ...three, edges: [{ from: 'a1', to: 'a2', fromSide: 'right', toSide: 'left' }] });
    expect(explicit.plan.edges[0].fromBasis).toBe('explicit');
  });

  it('chrome 与 tone/variant 坏值同样走 ShapeInputError', () => {
    expect(() => thrown({ layers: [{ id: 'a', label: '层', rows: [[N('x')]] }], sub: '没主标题' })).toThrow(/title/);
    expect(() => thrown({ ...sampleSpec(), title: '' })).toThrow(ShapeInputError);
    expect(() => thrown({ ...sampleSpec(), footer: '' })).toThrow(ShapeInputError);
    expect(() => thrown({ ...sampleSpec(), footer: [] })).toThrow(ShapeInputError);
    expect(() => thrown({
      layers: [{ id: 'a', label: '层', rows: [[{ ...N('x'), tone: 'neon' as never }]] }],
    })).toThrow(/tone/);
    expect(() => thrown({
      layers: [{ id: 'a', label: '层', rows: [[{ ...N('x'), shape: 'star' as never }]] }],
    })).toThrow(/shape/);
  });
});
