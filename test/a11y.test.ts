// =====================================================================
// a11y · 根 `<svg>` 的无障碍语义层(261205)
//
// 由来: 实战里 `role="img"` / `<title>` / `<desc>` 是在**仓外**用一个字符串替换脚本补的
// (`.scratch/ms-figures/_finalize.ts`: 正则改根标签 + 插语义元素) —— 因为"scene 导出器不提供这两项"。
// 交付边界靠人肉补丁意味着: 每张图都要记得跑一遍, 忘了就静默出一张**读屏软件读不出**的图。
// 收进内核后由 `toSVG` 一处派生, 缺省不吐 ⇒ 既有产物逐字节不变。
//
// 本文件钉三件事:
//   ① 缺省零字节变化(不加 role / title / desc) —— 否则全仓 golden 都要换数, 那不叫"加法"
//   ② 语义元素的位置与转义: `<title>` 必须是根的头一个子元素, 且内容走 `escapeXml`
//   ③ 同一个键不许出现两次(root.attrs 里手写 aria-label + 又给 title = XML 不合法)
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { rect, svg } from '../src/descriptor';
import { toSVG } from '../src/serialize';
import { type Scene } from '../src/knives/audit';
import { exportScene } from '../src/export';

const doc = (opts: { title?: string; desc?: string } = {}): string =>
  toSVG(svg(100, 50, [rect(10, 10, 20, 20)]), opts);

/** 干净 scene(过门禁用): 一个节点, 没有边 */
const scene: Scene = { width: 200, height: 100, nodes: [{ id: 'n', rect: { x: 20, y: 20, w: 100, h: 40 } }], edges: [] };

describe('a11y · 根 svg 的无障碍语义层', () => {
  it('缺省不吐任何语义(既有产物逐字节不变)', () => {
    const out = doc();
    expect(out).not.toContain('role=');
    expect(out).not.toContain('<title>');
    expect(out).not.toContain('<desc>');
    expect(out).not.toContain('aria-label');
  });

  it('有 title → role="img" + aria-label + <title>, 且 <title> 是根的头一个子元素', () => {
    const out = doc({ title: '装配链路' });
    expect(out).toContain('role="img"');
    expect(out).toContain('aria-label="装配链路"');
    expect(out).toContain('<title>装配链路</title>');
    // 位置: 根标签之后第一个就是 <title>(AT 与浏览器按位置取用)
    const afterRoot = out.slice(out.indexOf('>', out.indexOf('<svg')) + 1);
    expect(afterRoot.trimStart().startsWith('<title>')).toBe(true);
  });

  it('只有 desc → role + <desc>, 不吐 aria-label / <title>', () => {
    const out = doc({ desc: '从左到右三段: 装配 → 校验 → 出图' });
    expect(out).toContain('role="img"');
    expect(out).toContain('<desc>从左到右三段: 装配 → 校验 → 出图</desc>');
    expect(out).not.toContain('aria-label');
    expect(out).not.toContain('<title>');
  });

  it('title + desc 都在 → <title> 在前, <desc> 紧随', () => {
    const out = doc({ title: 'T', desc: 'D' });
    expect(out.indexOf('<title>T</title>')).toBeLessThan(out.indexOf('<desc>D</desc>'));
    expect(out).toContain('role="img"');
  });

  it('转义: 标题 / 描述里的 < & " 不许把 XML 打成不合法', () => {
    const out = doc({ title: 'a & b < c > "d"', desc: 'x < y & z' });
    expect(out).toContain('<title>a &amp; b &lt; c &gt; &quot;d&quot;</title>');
    expect(out).toContain('<desc>x &lt; y &amp; z</desc>');
    // 属性位走同一把尺子
    expect(out).toContain('aria-label="a &amp; b &lt; c &gt; &quot;d&quot;"');
  });

  it('同一个键不许出现两次: root.attrs 手写 aria-label + 又给 title → 只留一份', () => {
    const out = toSVG(svg(100, 50, [rect(10, 10, 20, 20)], { 'aria-label': '手写的' }), { title: '给的' });
    expect(out.match(/aria-label=/g)?.length).toBe(1);
    expect(out).toContain('aria-label="给的"'); // 显式给的 title 赢(与"覆盖表永远赢"同一条)
  });

  it('字节确定: 同一份输入两遍逐字节相同', () => {
    expect(doc({ title: 'T', desc: 'D' })).toBe(doc({ title: 'T', desc: 'D' }));
  });

  it('exportScene 把 title / desc 透传到根(缺省仍不吐)', () => {
    const plain = exportScene(scene).svg;
    expect(plain).not.toContain('role=');
    const titled = exportScene(scene, { title: '节点图', desc: '只有一个节点' }).svg;
    expect(titled).toContain('role="img"');
    expect(titled).toContain('<title>节点图</title>');
    expect(titled).toContain('<desc>只有一个节点</desc>');
    // 草稿标与语义层共存(各自一个键, 不互相覆盖)
    expect(titled).not.toContain('data-draft');
  });
});
