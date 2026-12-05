// =====================================================================
// loose-end · 门禁 ⑳「每条线的两端都必须落在东西上」(261205, issue #1)
//
// 由来: "箭头指过来没有落点"是最常见的丑点之一, 而现有门禁全都管不到它 ——
// `edge_degenerate` 只管折点 < 2 / 长度为零, `endpoint_approach` 管端点前直段太短,
// `no_backtrack` 管原地折回。于是这类图会**静默通过** exportScene。
//
// 本文件钉三件事:
//   ① 落点三档各自成立(节点 / 另一条边 / 组框线) —— 少一档就是漏报
//   ② 豁免面**最小**: `noCheck` 整条边豁免、`free` 只豁免端点 —— 豁免开大了就成了"一开全关"
//   ③ **只查端点不查折点** —— 中间折点悬空是正交路由的常态, 查它会把每张图都喊一遍
//      (issue 初稿写的是"端点与折点", 这条是对它的纠正; anatomy 的 line-ends.mjs 也只查 first / last)
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { type Scene, audit } from '../src/knives/audit';

const S = (over: Partial<Scene>): Scene => ({ width: 500, height: 300, nodes: [], edges: [], ...over });

const loose = (s: Scene, level: 'standard' | 'showcase' = 'standard') =>
  audit(s, { level }).diagnostics.filter((d) => d.code === 'loose_end');

/** 边的两端分别报没报(按 edge id + 端) */
const endsOf = (s: Scene, level: 'standard' | 'showcase' = 'standard'): string[] =>
  loose(s, level).map((d) => `${d.subject.id}:${d.evidence.end}`).sort();

describe('loose_end · 线端必须落在东西上', () => {
  it('两端都归到节点 → 一条都不报', () => {
    const s = S({
      nodes: [{ id: 'a', rect: { x: 20, y: 20, w: 100, h: 40 } }, { id: 'b', rect: { x: 20, y: 200, w: 100, h: 40 } }],
      edges: [{ id: 'e', from: 'a', to: 'b', points: [{ x: 70, y: 60 }, { x: 70, y: 200 }] }],
    });
    expect(loose(s)).toEqual([]);
    expect(audit(s).metrics.loose_ends).toBe(0);
  });

  it('一端悬空 → 只报那一端; standard 警示 / showcase 拦出口', () => {
    const s = S({
      nodes: [{ id: 'a', rect: { x: 20, y: 20, w: 100, h: 40 } }],
      edges: [{ id: 'e', from: 'a', points: [{ x: 70, y: 60 }, { x: 70, y: 200 }] }],
    });
    expect(endsOf(s)).toEqual(['e:end']);
    expect(loose(s)[0].severity).toBe('warning');
    expect(loose(s, 'showcase')[0].severity).toBe('error');
    // 证据要能指路: 落点坐标 + 最近候选落点的距离
    const d = loose(s)[0];
    expect(d.evidence.at).toEqual([70, 200]);
    expect(d.evidence.nearest).toBe('node');
    expect(d.evidence.nearestId).toBe('a');
    expect(d.evidence.nearestDist as number).toBeGreaterThan(0);
    // 修法必须给齐: 挪过去 / 补落点 / 声明豁免 / 删掉
    expect(d.supportedFixes.map((f) => f.kind)).toEqual(['snap-to-port', 'add-terminal', 'mark-free', 'drop-edge']);
    expect(audit(s).metrics.loose_ends).toBe(1);
  });

  it('T 型接续: 端点落在另一条边的某段上 → 那一端不报', () => {
    const main = { id: 'main', points: [{ x: 20, y: 100 }, { x: 300, y: 100 }] };
    const tap = { id: 'tap', points: [{ x: 160, y: 100 }, { x: 160, y: 200 }] };
    const s = S({ edges: [main, tap] });
    // tap 的 start 被 main 认领; main 两端与 tap 的 end 仍在空气里
    expect(endsOf(s)).toEqual(['main:end', 'main:start', 'tap:end']);
  });

  it('判据自检: 把 T 型那一端挪离主线 10px → 当场报出来(否则上面那条只是"恰好没报")', () => {
    const s = S({
      edges: [
        { id: 'main', points: [{ x: 20, y: 100 }, { x: 300, y: 100 }] },
        { id: 'tap', points: [{ x: 160, y: 110 }, { x: 160, y: 200 }] },
      ],
    });
    expect(endsOf(s)).toContain('tap:start');
  });

  it('共享端点: 两条边从同一个点出发 → 那一端互相认领, 都不报', () => {
    const s = S({
      edges: [
        { id: 'a', points: [{ x: 50, y: 50 }, { x: 50, y: 150 }] },
        { id: 'b', points: [{ x: 50, y: 50 }, { x: 200, y: 50 }] },
      ],
    });
    expect(endsOf(s)).toEqual(['a:end', 'b:end']);
  });

  it('组框线算落点; noCheck 的纯版式框(band / region)不算', () => {
    const edge = { id: 'e', points: [{ x: 20, y: 70 }, { x: 400, y: 70 }] };
    const framed = S({ edges: [edge], groups: [{ id: 'g', rect: { x: 20, y: 20, w: 200, h: 100 } }] });
    expect(endsOf(framed)).toEqual(['e:end']); // start 贴在 g 的左边框上
    const band = S({ edges: [edge], groups: [{ id: 'g', rect: { x: 20, y: 20, w: 200, h: 100 }, noCheck: true }] });
    expect(endsOf(band)).toEqual(['e:end', 'e:start']);
  });

  it('落在组框**里**(不贴框线)不算落点', () => {
    const s = S({
      edges: [{ id: 'e', points: [{ x: 100, y: 70 }, { x: 400, y: 70 }] }],
      groups: [{ id: 'g', rect: { x: 20, y: 20, w: 200, h: 100 } }],
    });
    expect(endsOf(s)).toContain('e:start');
  });

  it('豁免面最小: noCheck 整条边跳过; free 只跳端点这一件事', () => {
    const dangling = [{ x: 40, y: 40 }, { x: 200, y: 40 }];
    // 基准线(泳道线 / 轴线): 两端悬空是它的常态
    expect(loose(S({ edges: [{ id: 'lane', points: dangling, noCheck: true }] }))).toEqual([]);
    // free 各档: true / both 全豁免, start / end 只豁免那一端
    expect(loose(S({ edges: [{ id: 'e', points: dangling, free: true }] }))).toEqual([]);
    expect(loose(S({ edges: [{ id: 'e', points: dangling, free: 'both' }] }))).toEqual([]);
    expect(endsOf(S({ edges: [{ id: 'e', points: dangling, free: 'start' }] }))).toEqual(['e:end']);
    expect(endsOf(S({ edges: [{ id: 'e', points: dangling, free: 'end' }] }))).toEqual(['e:start']);
  });

  it('只查端点不查折点: 中间折点悬在空气里是路由常态, 不报', () => {
    const s = S({
      nodes: [
        { id: 'a', rect: { x: 20, y: 20, w: 100, h: 40 } },
        { id: 'b', rect: { x: 300, y: 200, w: 100, h: 40 } },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b', points: [{ x: 70, y: 60 }, { x: 70, y: 120 }, { x: 350, y: 120 }, { x: 350, y: 200 }] }],
    });
    expect(loose(s)).toEqual([]); // 两个中间折点都在空白里, 一个都不许报
  });

  it('退化边不报 loose_end(交给 edge_degenerate, 一条缺陷只报一次)', () => {
    const s = S({ edges: [{ id: 'ghost', points: [{ x: 40, y: 40 }] }] });
    expect(loose(s)).toEqual([]);
    expect(audit(s).diagnostics.map((d) => d.code)).toContain('edge_degenerate');
  });

  it('诊断顺序与输入序解耦(逐字节 diff 的前提)', () => {
    const a = S({ edges: [{ id: 'x', points: [{ x: 40, y: 40 }, { x: 200, y: 40 }] }, { id: 'y', points: [{ x: 40, y: 80 }, { x: 200, y: 80 }] }] });
    const b = S({ edges: [...a.edges].reverse() });
    expect(JSON.stringify(loose(a))).toBe(JSON.stringify(loose(b)));
  });
});
