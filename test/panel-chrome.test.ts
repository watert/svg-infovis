// =====================================================================
// knives/panels · 声明式页眉 / 页脚 chrome 的判据
//
// 守的是 issue 3 第 2 项要消掉的摩擦(作者手算负坐标 / 纠结 headingShape vs textNote):
//   · 净空: 页眉在面板框上方、页脚在框下方, 距框缘 ≥ `BORDER_CLEARANCE`, 不压框 / 不压组标题
//   · 尺寸: 文案盒走 `textFit` / 组装走 `textNote` 同源口径(标题 / 副标题字号取 `HEADING_LAYOUT`)
//   · 宽度: 每条文案宽 ≤ 面板占宽(plan.width − 2×margin); 超了 → 结构化诊断, 不截断、不猜折行
//   · 多行: footer 数组逐条成 SceneText 自上而下排; footer 单串 / 无 sub 也成立
//   · 向后兼容: 未声明 chrome → plan 没有 chrome 键, JSON 逐字节等于旧版(钉死旧哈希)
//   · 入参守卫: 坏 chrome 形状当场抛 `ShapeInputError`
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import {
  BORDER_CLEARANCE,
  HEADING_LAYOUT,
  ShapeInputError,
  audit,
  layoutPanels,
  textFit,
} from '../src/index';
import type { PanelsSpec, Scene, SceneText } from '../src/index';
import { PANELS_DEFAULTS, type PanelCardSpec } from '../src/knives/panels';

const C = (id: string, col: string, label = id): PanelCardSpec => ({ id, col, label });

/** 单面板极简 spec: 测单点行为, 不把模板复杂度带进来 */
const base = (over: Partial<PanelsSpec> = {}): PanelsSpec => ({
  maxWidth: 900,
  panels: [{
    id: 'p', frame: 'declared', label: '面板',
    columns: [{ id: 'a' }, { id: 'b' }],
    rows: [{ cards: [C('n1', 'a', '**主标签**'), C('n2', 'b', '另一张')] }],
  }],
  ...over,
});

const expectOk = (spec: PanelsSpec) => {
  const r = layoutPanels(spec);
  if (!r.ok) throw new Error(`本该 ok, 却撞了诊断: ${r.diagnostics[0]?.message}`);
  return r.plan;
};

const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('knives/panels · 声明式页眉 / 页脚 chrome', () => {
  it('① 净空: 页眉在面板框上方 / 页脚在框下方, 距框缘 ≥ BORDER_CLEARANCE, 不压框与组标题', () => {
    const plan = expectOk(base({ chrome: { title: '**总览**', sub: '副标题一行', footer: ['图例一', '图例二'] } }));
    const chrome = plan.chrome!;
    const frame = plan.frames.p;
    const header = chrome.headerRect;
    const footer = chrome.footerRect!;

    // 页眉整块在面板框顶上方, 间隔正好是 BORDER_CLEARANCE(不是手写 24)
    expect(header.y + header.h).toBeLessThanOrEqual(frame.y);
    expect(frame.y - (header.y + header.h)).toBeCloseTo(BORDER_CLEARANCE, 5);
    // 画布外侧留白仍是 margin(页眉从 margin 起)
    expect(header.y).toBe(PANELS_DEFAULTS.margin);
    expect(header.x).toBe(PANELS_DEFAULTS.margin);

    // 页脚整块在面板框底下方, 间隔同样 ≥ BORDER_CLEARANCE; 画布底仍留 margin
    expect(footer.y).toBeGreaterThanOrEqual(frame.y + frame.h);
    expect(footer.y - (frame.y + frame.h)).toBeCloseTo(BORDER_CLEARANCE, 5);
    expect(plan.height).toBeCloseTo(footer.y + footer.h + PANELS_DEFAULTS.margin, 5);

    // 逐条文本不压面板框 / 组标题盒
    const label = plan.panels[0].labelRect!;
    for (const t of chrome.texts) {
      expect(overlap(t.rect, frame)).toBe(false);
      expect(overlap(t.rect, label)).toBe(false);
    }
  });

  it('② 尺寸与按钮口径同源: textFit 量宽 / textNote 组装, 字号取 HEADING_LAYOUT, footer 走 SceneText 缺省', () => {
    const plan = expectOk(base({ chrome: { title: '总览', sub: '说明', footer: '图例' } }));
    const [title, sub, footer] = plan.chrome!.texts;
    expect(title.id).toBe('p-chrome-title');
    expect(sub.id).toBe('p-chrome-sub');
    expect(footer.id).toBe('p-chrome-footer-0');

    // 字号 / 字重取标题阶梯的同一份常量(不另写 22 / 13)
    expect(title.fontSize).toBe(HEADING_LAYOUT.title.fontSize);
    expect(title.weight).toBe(HEADING_LAYOUT.title.weight);
    expect(sub.fontSize).toBe(HEADING_LAYOUT.sub.fontSize);
    expect(sub.weight).toBe(HEADING_LAYOUT.sub.weight);
    // footer 不吃字号旋钮: 缺省交给 SceneText / textFit 同一份缺省
    expect(footer.fontSize).toBeUndefined();
    expect(footer.weight).toBeUndefined();

    // 盒宽 = textFit 同口径; 盒高 = 行块并集(走 textNote); 锚点 start 左缘贴 margin
    const fit = textFit({ content: '总览', fontSize: HEADING_LAYOUT.title.fontSize, weight: HEADING_LAYOUT.title.weight, anchor: 'start' });
    expect(title.rect.w).toBe(fit.w);
    expect(title.rect.h).toBe(fit.h);
    expect(title.anchor).toBe('start');
    expect(title.rect.x).toBe(PANELS_DEFAULTS.margin);
  });

  it('③ 不越宽: 每条文案宽 ≤ 面板占宽(plan.width − 2×margin); 超了给结构化诊断不截断', () => {
    const plan = expectOk(base({ chrome: { title: '总览', sub: '说明', footer: ['图例一', '图例二'] } }));
    const budget = plan.width - 2 * PANELS_DEFAULTS.margin;
    for (const t of plan.chrome!.texts) {
      expect(t.rect.x + t.rect.w).toBeLessThanOrEqual(plan.width - PANELS_DEFAULTS.margin + 1e-6);
      expect(t.rect.w).toBeLessThanOrEqual(budget + 1e-6);
    }

    // title 过长: 通用诊断(ok:false, plan:null), 点名 part / width / budget / over, 不截断文案
    const longTitle = '**一条故意写得非常非常长的页眉主标题用来顶穿面板占宽预算让布局器必须给出结构化诊断**';
    const bad = layoutPanels(base({ chrome: { title: longTitle, sub: '说明', footer: ['图例一'] } }));
    expect(bad.ok).toBe(false);
    if (bad.ok) throw new Error('unreachable');
    expect(bad.plan).toBeNull();
    expect(bad.diagnostics).toHaveLength(1);
    const d = bad.diagnostics[0];
    if (d.code !== 'panel_chrome_over_budget') throw new Error(`诊断码不对: ${d.code}`);
    expect(d.part).toBe('title');
    expect(d.index).toBeNull();
    expect(d.content).toBe(longTitle);
    const fit = textFit({ content: longTitle, fontSize: HEADING_LAYOUT.title.fontSize, weight: HEADING_LAYOUT.title.weight, anchor: 'start' });
    expect(d.width).toBe(Math.round(fit.w * 10) / 10);
    expect(d.over).toBeGreaterThan(0);
    expect(d.over).toBeCloseTo(d.width - d.budget, 5);
    expect(d.message).toContain('chrome.title');
    expect(d.message).toContain('超面板占宽');
    expect(d.supportedFixes.length).toBeGreaterThan(0);

    // footer 第 2 条过长: 点名 index(0 起)且不截断; 前面的正文也不给半成品
    const badFooter = layoutPanels(base({
      chrome: { title: '总览', footer: ['短图例', '**第二条页脚注记非常非常长直接超出面板占宽预算必须被结构化诊断拦下**'] },
    }));
    expect(badFooter.ok).toBe(false);
    if (badFooter.ok) throw new Error('unreachable');
    const f = badFooter.diagnostics[0];
    if (f.code !== 'panel_chrome_over_budget') throw new Error(`诊断码不对: ${f.code}`);
    expect(f.part).toBe('footer');
    expect(f.index).toBe(1);
    expect(f.message).toContain('chrome.footer[1]');
  });

  it('④ footer 多行: 数组逐条成 SceneText 自上而下排(有行间缝、不互相重叠); 无 sub / 单串也成立', () => {
    const plan = expectOk(base({ chrome: { title: '总览', footer: ['第一行图例', '第二行图例', '第三行图例'] } }));
    const texts = plan.chrome!.texts;
    expect(texts.map((t) => t.id)).toEqual(['p-chrome-title', 'p-chrome-footer-0', 'p-chrome-footer-1', 'p-chrome-footer-2']);
    const footers = texts.filter((t) => t.id.includes('footer'));
    for (let i = 1; i < footers.length; i++) {
      const prev = footers[i - 1].rect;
      const cur = footers[i].rect;
      expect(cur.y).toBeGreaterThanOrEqual(prev.y + prev.h);
      expect(cur.y - (prev.y + prev.h)).toBeCloseTo(HEADING_LAYOUT.rowGap, 5);
      expect(overlap(prev, cur)).toBe(false);
    }
    expect(plan.chrome!.footerRect!.h).toBeGreaterThan(footers[0].rect.h);

    // 单串 footer + 无 sub: 只有 title 与一条 footer
    const single = expectOk(base({ chrome: { title: '总览', footer: '一行图例' } }));
    expect(single.chrome!.texts.map((t) => t.id)).toEqual(['p-chrome-title', 'p-chrome-footer-0']);
    // 无 footer: footerRect 为 null, 画布高 = 面板框底 + margin
    const noFooter = expectOk(base({ chrome: { title: '总览', sub: '说明' } }));
    expect(noFooter.chrome!.footerRect).toBeNull();
    const frame = noFooter.frames.p;
    expect(noFooter.height).toBeCloseTo(frame.y + frame.h + PANELS_DEFAULTS.margin, 5);

    // 页眉 / 页脚随面板一起下移: 所有卡片、面板框、走廊的 y 相对无 chrome 时整体平移同一量
    const plain = expectOk(base());
    const shift = plan.frames.p.y - plain.frames.p.y;
    expect(shift).toBeGreaterThanOrEqual(BORDER_CLEARANCE);
    expect(plan.cards.n1.y - plain.cards.n1.y).toBeCloseTo(shift, 5);
    expect(plan.panels[0].labelRect!.y - plain.panels[0].labelRect!.y).toBeCloseTo(shift, 5);
    expect(plan.height).toBeGreaterThan(plain.height);
  });

  it('⑤ 向后兼容: 未声明 chrome → plan 无 chrome 键, 坐标 / JSON 逐字节同旧版(旧哈希)', () => {
    const spec: PanelsSpec = {
      maxWidth: 900,
      panels: [{
        id: 'p', frame: 'declared', label: '面板',
        columns: [{ id: 'a' }],
        rows: [{ cards: [{ id: 'n1', col: 'a', label: '节点' }] }],
      }],
    };
    const r = layoutPanels(spec);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error('unreachable');
    // 改 chrome 之前的旧版输出哈希: 没声明 chrome 就一个字都不许变
    // (issue 4 P0-1 换过一次: 组框标题缺省字号 12 → 11, `labelRect` / `topReserve` 随 groupLabelRect 同源变化;
    //  结构不变, 只换数与字号 —— 不是 chrome 改动本体)
    const hash = createHash('sha256').update(JSON.stringify(r)).digest('hex');
    expect(hash).toBe('01caa4b41d7dfa31b46e47198bd6f963d6089c01fa4938dde493dd65cf84ed09');
    expect('chrome' in r.plan).toBe(false);
    // 基准坐标: frame 顶 = margin, 画布高 = margin×2 + maxFrameH
    expect(r.plan.frames.p.y).toBe(PANELS_DEFAULTS.margin);
    expect(r.plan.height).toBe(PANELS_DEFAULTS.margin * 2 + r.plan.frames.p.h);
  });

  it('⑥ chrome 文本进 scene.texts 后过门禁(不压框 / 不压边 / 不越界), 与模板一致', () => {
    const plan = expectOk(base({
      chrome: { title: '总览', sub: '一行说明', footer: ['图例一', '图例二'] },
    }));
    const spec = base();
    const texts: SceneText[] = plan.chrome!.texts;
    const scene: Scene = {
      width: plan.width,
      height: plan.height,
      nodes: spec.panels[0].rows.flatMap((r) => r.cards).map((c) => ({
        id: c.id, rect: plan.cards[c.id], label: c.label,
      })),
      edges: [],
      groups: [{
        id: 'p', rect: plan.frames.p, frame: 'declared', label: '面板',
        labelRect: plan.panels[0].labelRect ?? undefined, contains: plan.panels[0].members,
      }],
      texts,
    };
    const report = audit(scene, { level: 'showcase' });
    expect(report.pass).toBe(true);
    expect(report.diagnostics.filter((x) => x.severity === 'error')).toEqual([]);
    // 逐条文本的 rect 都落在画布内
    for (const t of texts) {
      expect(t.rect.x).toBeGreaterThanOrEqual(0);
      expect(t.rect.y).toBeGreaterThanOrEqual(0);
      expect(t.rect.x + t.rect.w).toBeLessThanOrEqual(plan.width);
      expect(t.rect.y + t.rect.h).toBeLessThanOrEqual(plan.height);
    }
  });

  it('⑦ 入参守卫: 坏 chrome 形状当场抛 ShapeInputError(不静默忽略 / 不猜)', () => {
    const bad = (chrome: unknown) => () => layoutPanels(base({ chrome: chrome as never }));
    expect(bad(null)).toThrow(ShapeInputError);
    expect(bad(['总览'])).toThrow(ShapeInputError);
    expect(bad('总览')).toThrow(ShapeInputError);
    expect(bad({})).toThrow(ShapeInputError);
    expect(bad({ title: '' })).toThrow(ShapeInputError);
    expect(bad({ title: 123 })).toThrow(ShapeInputError);
    expect(bad({ title: '总览', sub: '' })).toThrow(ShapeInputError);
    expect(bad({ title: '总览', sub: 13 })).toThrow(ShapeInputError);
    expect(bad({ title: '总览', footer: '' })).toThrow(ShapeInputError);
    expect(bad({ title: '总览', footer: [] })).toThrow(ShapeInputError);
    expect(bad({ title: '总览', footer: 42 })).toThrow(ShapeInputError);
    expect(bad({ title: '总览', footer: ['ok', ''] })).toThrow(ShapeInputError);
    expect(bad({ title: '总览', footer: ['ok', null] })).toThrow(ShapeInputError);
  });
});
