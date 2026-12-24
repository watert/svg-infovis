// =====================================================================
// wrap_to_width · 文案宽度预算 / 显式折行(issue 2 P1-5)
//
// 本文件钉死三件事:
//   ① 量宽与渲染/门禁同源 —— 每行断言都拿 `measureText` 现算, 不抄宽度数字;
//   ② 折行规则显式可预测 —— 中文逐字 / 英文不拆词 / 标记段整段不拆 / 禁则标点不落行首行尾 /
//      空行保留 / 超长不可断原子不丢不截而是报 overflow 与逐行 slack;
//   ③ 守卫与确定性 —— 零/非法 maxWidth 当场抛 `ShapeInputError`; 同输入逐字段相同。
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { fitCardText, nodeFit, wrapToWidth } from '../src/knives/fit';
import { measureText } from '../src/knives/measure';
import { NODE_TEXT_LAYOUT } from '../src/shapes/node';
import { THRESHOLDS } from '../src/knives/thresholds';
import { round1 } from '../src/geometry/vec';
import { ShapeInputError } from '../src/guard';

const FS = NODE_TEXT_LAYOUT.fontSize; // 13
const wOf = (t: string, size: number = FS, weight: number = NODE_TEXT_LAYOUT.weight, letterSpacing = 0): number =>
  measureText(t, { fontSize: size, weight, letterSpacing }).width;

/** 断言某次调用抛 ShapeInputError, 并返回错误供核对字段 */
function shapeError(fn: () => unknown): ShapeInputError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ShapeInputError);
    return e as ShapeInputError;
  }
  throw new Error('本该抛 ShapeInputError, 却没有');
}

describe('knives/fit · wrapToWidth / fitCardText(文案宽度预算与显式折行)', () => {
  it('中文逐字可断: 按目标列宽贪心装满, 每行宽不超过 maxWidth', () => {
    const maxWidth = wOf('一二三', FS, 600);
    const r = wrapToWidth({ text: '一二三四五六七八九十', maxWidth });
    expect(r.lines).toEqual(['一二三', '四五六', '七八九', '十']);
    expect(r.overflow).toBe(false);
    expect(r.overflowBy).toBe(0);
    expect(r.overflowLines).toEqual([]);
    for (const li of r.lineInfo) {
      expect(li.width).toBe(wOf(li.text, FS, 600));
      expect(li.width).toBeLessThanOrEqual(maxWidth);
      expect(li.overflow).toBe(false);
    }
  });

  it('英文按空格断、拉丁词不拆: 断点处的空白不留在行首/行尾, 行内空白原样保留', () => {
    const maxWidth = wOf('gamma delta', FS, 400);
    const ok = wrapToWidth({ text: 'alpha beta gamma delta', maxWidth, weight: 400 });
    expect(ok.lines).toEqual(['alpha beta', 'gamma delta']);
    expect(ok.lines.join(' ')).toBe('alpha beta gamma delta');
    // 多个连续空格: 放得下时原样保留; 在它处折行时整段作为断点吃掉
    const keep = wrapToWidth({ text: 'alpha   beta', maxWidth: wOf('alpha   beta', FS, 400), weight: 400 });
    expect(keep.lines).toEqual(['alpha   beta']);
    const drop = wrapToWidth({ text: 'alpha   beta', maxWidth: wOf('alpha', FS, 400), weight: 400 });
    expect(drop.lines).toEqual(['alpha', 'beta']);
  });

  it('中英混排: 中文逐字 / 英文整词, 文本不增不减(只吃断点空白)', () => {
    const maxWidth = wOf('网关 gateway', FS, 400);
    const text = '网关 gateway 负责鉴权 auth';
    const r = wrapToWidth({ text, maxWidth, weight: 400 });
    expect(r.lines).toEqual(['网关 gateway', '负责鉴权', 'auth']);
    expect(r.lines.some((l) => l.includes('gateway'))).toBe(true);
    expect(r.lines.some((l) => l.includes('auth'))).toBe(true);
    expect(r.lines.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
    for (const li of r.lineInfo) expect(li.width).toBeLessThanOrEqual(maxWidth);
  });

  it('行内标记整段不拆: `**粗**` / `[字]{accent}` 的标记与内容同进同退(哪怕段内带空格)', () => {
    const bold = '**粗 体**';
    const paint = '[危险]{rose}';
    const maxWidth = Math.max(wOf(bold, FS, 400), wOf(paint, FS, 400));
    const r = wrapToWidth({ text: `前缀 ${bold} ${paint} 后缀`, maxWidth, weight: 400 });
    expect(r.lines).toContain(bold);
    expect(r.lines).toContain(paint);
    // 每行的 `**` 必须成对(没有一行只带开标记或只带闭标记)
    for (const l of r.lines) expect((l.split('**').length - 1) % 2).toBe(0);
    // 段落内带空格的粗体也整段保留, 不会被内部空格切开
    expect(r.lines.join('|')).not.toContain('**粗|');
    expect(r.overflow).toBe(false);
  });

  it('空串 / 空行 / 行尾换行都显式保留(不静默丢弃)', () => {
    const empty = wrapToWidth({ text: '', maxWidth: 100 });
    expect(empty.lines).toEqual(['']);
    expect(empty.lineInfo).toEqual([{ text: '', width: 0, slack: 100, overflow: false }]);
    expect(empty.overflow).toBe(false);
    expect(empty.overflowBy).toBe(0);
    expect(empty.overflowLines).toEqual([]);
    expect([empty.maxWidth, empty.fontSize, empty.weight, empty.letterSpacing]).toEqual([100, FS, NODE_TEXT_LAYOUT.weight, 0]);

    const multi = wrapToWidth({ text: 'A\n\nB', maxWidth: 100, weight: 400 });
    expect(multi.lines).toEqual(['A', '', 'B']);
    expect(multi.lineInfo[1]).toEqual({ text: '', width: 0, slack: 100, overflow: false });
    expect(multi.lines.join('\n')).toBe('A\n\nB');

    const trailing = wrapToWidth({ text: 'A\n', maxWidth: 100, weight: 400 });
    expect(trailing.lines).toEqual(['A', '']);
    expect(trailing.lines.join('\n')).toBe('A\n');
  });

  it('超长不可断词: 单独成行、不截不丢, 用 overflow / slack / overflowBy 报出来', () => {
    const long = 'supercalifragilisticexpialidocious';
    const maxWidth = wOf('short', FS, 400);
    const text = `short ${long} tail`;
    const r = wrapToWidth({ text, maxWidth, weight: 400 });
    expect(r.lines).toEqual(['short', long, 'tail']);
    expect(r.overflow).toBe(true);
    expect(r.overflowLines).toEqual([1]);
    expect(r.overflowBy).toBe(round1(wOf(long, FS, 400) - maxWidth));
    const bad = r.lineInfo[1];
    expect(bad.overflow).toBe(true);
    expect(bad.width).toBe(wOf(long, FS, 400));
    expect(bad.slack).toBe(round1(maxWidth - bad.width));
    expect(bad.slack).toBeLessThan(0);
    // 没丢字: 把断点空白去掉后与原文一致
    expect(r.lines.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
  });

  it('超长不可断标记段同样不拆语法: 整段一行并报溢出', () => {
    const seg = '**这是一段明显超过列宽的加粗文案**';
    const r = wrapToWidth({ text: seg, maxWidth: 40, weight: 400 });
    expect(r.lines).toEqual([seg]);
    expect(r.overflow).toBe(true);
    expect(r.overflowLines).toEqual([0]);
    expect(r.lineInfo[0].width).toBe(wOf(seg, FS, 400));
    expect(r.overflowBy).toBe(round1(r.lineInfo[0].width - 40));
  });

  it('中文禁则: 闭标点贴住前字(不落行首), 开标点贴住后字(不落行尾)', () => {
    const maxWidth = wOf('第一', FS, 400);
    const r = wrapToWidth({ text: '第一句，第二句。', maxWidth, weight: 400 });
    expect(r.lines).toEqual(['第一', '句，', '第二', '句。']);
    expect(r.overflow).toBe(false);

    const openMax = wOf('（乙', FS, 400);
    const r2 = wrapToWidth({ text: '甲（乙丙）丁', maxWidth: openMax, weight: 400 });
    expect(r2.lines).toEqual(['甲', '（乙', '丙）', '丁']);
    for (const l of r2.lines) {
      expect(l.startsWith('）')).toBe(false);
      expect(l.endsWith('（')).toBe(false);
    }
    expect(r2.overflow).toBe(false);
  });

  it('转义保持原样: `\\*` 不被当标记拆开, 宽度仍走 measureText 同一口径', () => {
    const maxWidth = wOf('a\\*b', FS, 400);
    const r = wrapToWidth({ text: 'a\\*b c', maxWidth, weight: 400 });
    expect(r.lines).toEqual(['a\\*b', 'c']);
    expect(r.lineInfo[0].width).toBe(wOf('a\\*b', FS, 400));
    expect(r.overflow).toBe(false);
  });

  it('逐行余量 / 溢出诊断与 measureText 同源(含 letterSpacing)', () => {
    const opts = { text: 'Alpha 说明 text 混排 longword', maxWidth: 120, fontSize: 12, weight: 500, letterSpacing: 1 };
    const r = wrapToWidth(opts);
    expect(r.lineInfo.length).toBe(r.lines.length);
    expect([r.fontSize, r.weight, r.letterSpacing, r.maxWidth]).toEqual([12, 500, 1, 120]);
    r.lines.forEach((line, i) => {
      const width = measureText(line, { fontSize: opts.fontSize, weight: opts.weight, letterSpacing: opts.letterSpacing }).width;
      const li = r.lineInfo[i];
      expect(li.text).toBe(line);
      expect(li.width).toBe(width);
      expect(li.slack).toBe(round1(opts.maxWidth - width));
      expect(li.overflow).toBe(width > opts.maxWidth);
    });
    expect(r.overflowLines).toEqual(r.lineInfo.flatMap((li, i) => (li.overflow ? [i] : [])));
    expect(r.overflow).toBe(r.overflowLines.length > 0);
    const expectedBy = r.overflowLines.length
      ? round1(Math.max(...r.overflowLines.map((i) => r.lineInfo[i].width - opts.maxWidth)))
      : 0;
    expect(r.overflowBy).toBe(expectedBy);
  });

  it('入参守卫: 零/负数/NaN/Infinity/非数字 maxWidth 与非字符串 text / 非法字号当场抛', () => {
    for (const bad of [0, -1, NaN, Infinity, -Infinity, undefined, '100']) {
      const e = shapeError(() => wrapToWidth({ text: 'x', maxWidth: bad as never }));
      expect(e.field).toBe('maxWidth');
    }
    for (const bad of [0, -5, NaN, Infinity]) {
      const e = shapeError(() => wrapToWidth({ text: 'x', maxWidth: 100, fontSize: bad as never }));
      expect(e.field).toBe('fontSize');
    }
    expect(shapeError(() => wrapToWidth({ text: 123 as never, maxWidth: 100 })).field).toBe('text');
    expect(shapeError(() => wrapToWidth({ text: 'x', maxWidth: 100, weight: NaN })).field).toBe('weight');
    expect(shapeError(() => wrapToWidth({ text: 'x', maxWidth: 100, letterSpacing: Infinity })).field).toBe('letterSpacing');
  });

  it('确定性: 同输入两次结果逐字段相同(不受调用次序影响)', () => {
    const opts = { text: '确定性 deterministic 测试 **粗体**。\n第二行', maxWidth: 90, fontSize: 12, weight: 400 };
    const a = wrapToWidth(opts);
    wrapToWidth({ text: '别的输入', maxWidth: 30 });
    const b = wrapToWidth(opts);
    expect(b).toEqual(a);
    const f1 = fitCardText({ text: opts.text, maxWidth: 140, level: 'showcase' });
    const f2 = fitCardText({ text: opts.text, maxWidth: 140, level: 'showcase' });
    expect(f2).toEqual(f1);
  });

  // --- fitCardText: 封装折行 + 建议盒(与 nodeFit 同源) ----------------------

  it('fitCardText · 按盒宽预算折行, 建议 w/h 与 nodeFit 同式且不超过预算', () => {
    const text = 'Object Type: **Airport**\n运营方: 机场集团';
    const maxWidth = 180;
    const t = fitCardText({ text, maxWidth, level: 'showcase' });
    const inset = THRESHOLDS.showcase.labelInset;
    expect(t.padding).toEqual([inset, inset]);
    expect([t.fontSize, t.weight, t.maxWidth]).toEqual([FS, 400, maxWidth]);
    expect(t.lineMaxWidth).toBe(round1(maxWidth - 2 * inset));
    expect(t.overflow).toBe(false);
    expect(t.lines.every((l) => l === l.trim())).toBe(true);
    expect(t.lineInfo.every((li) => li.width <= t.lineMaxWidth && !li.overflow)).toBe(true);
    // 建议盒 = nodeFit 同一份口径(内边距 / 行距 / 行块公式 / 字重)
    const nf = nodeFit({ label: t.lines.join('\n'), fontSize: t.fontSize, weight: t.weight, padding: t.padding });
    expect([t.w, t.h]).toEqual([nf.w, nf.h]);
    expect(t.w).toBeLessThanOrEqual(maxWidth);
    expect(t.slack).toBe(round1(maxWidth - t.w));
    expect(t.slack).toBeGreaterThanOrEqual(0);
    // 文本内容整体还在(只有空白随折行重排)
    expect(t.lines.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
    // 每行宽 / 余量仍与 measureText 同源
    t.lines.forEach((line, i) => {
      expect(t.lineInfo[i].width).toBe(measureText(line, { fontSize: t.fontSize, weight: t.weight }).width);
      expect(t.lineInfo[i].slack).toBe(round1(t.lineMaxWidth - t.lineInfo[i].width));
    });
  });

  it('fitCardText · 默认字重 400 / padding=0 内宽即预算 / shape 透传走 nodeFit 的外壳换算', () => {
    const maxWidth = Math.ceil(wOf('abc', FS, 400)) + 10;
    const t = fitCardText({ text: 'abc', maxWidth, padding: 0 });
    expect([t.weight, t.padding, t.lineMaxWidth]).toEqual([400, [0, 0], maxWidth]);
    expect(t.lines).toEqual(['abc']);
    expect(t.w).toBe(Math.ceil(measureText('abc', { fontSize: FS, weight: 400 }).width));
    expect(t.w).toBeLessThanOrEqual(maxWidth);

    const d = fitCardText({ text: '菱形标签', maxWidth: 300, padding: 0, shape: 'diamond' });
    const nd = nodeFit({ label: d.lines.join('\n'), fontSize: d.fontSize, weight: d.weight, padding: 0, shape: 'diamond' });
    expect(d.shape).toBe('diamond');
    expect([d.w, d.h]).toEqual([nd.w, nd.h]);
  });

  it('fitCardText · 不可断原子撑破预算: 不截字, 报 overflow / 负 slack / overflowBy', () => {
    const seg = '**不可断的超长加粗文案段**';
    const t = fitCardText({ text: seg, maxWidth: 60, padding: [6, 6] });
    expect(t.lineMaxWidth).toBe(48);
    expect(t.lines).toEqual([seg]);
    expect(t.overflow).toBe(true);
    expect(t.overflowLines).toEqual([0]);
    expect(t.overflowBy).toBe(round1(wOf(seg, FS, 400) - 48));
    expect(t.w).toBeGreaterThan(60);
    expect(t.slack).toBe(round1(60 - t.w));
    expect(t.slack).toBeLessThan(0);
    // 盒宽向上取整 ⇒ slack 至多比 -overflowBy 再负不到 1px(不会比行溢出小得离谱)
    expect(t.slack).toBeLessThanOrEqual(-t.overflowBy);
    expect(t.slack).toBeGreaterThan(-t.overflowBy - 1);
  });

  it('fitCardText · 守卫: 空串 / 非字符串 text、盒宽扣完 padding 无可用宽 / 零 maxWidth 当场抛', () => {
    expect(shapeError(() => fitCardText({ text: '', maxWidth: 100 })).field).toBe('text');
    expect(shapeError(() => fitCardText({ text: 12 as never, maxWidth: 100 })).field).toBe('text');
    const inset = THRESHOLDS.standard.labelInset;
    expect(shapeError(() => fitCardText({ text: 'x', maxWidth: 2 * inset })).field).toBe('maxWidth');
    expect(shapeError(() => fitCardText({ text: 'x', maxWidth: 0 })).field).toBe('maxWidth');
    expect(shapeError(() => fitCardText({ text: 'x', maxWidth: 100, fontSize: 0 })).field).toBe('fontSize');
    expect(shapeError(() => fitCardText({ text: 'x', maxWidth: 100, shape: 'moon' as never })).field).toBe('shape');
  });
});
