// =====================================================================
// skill-docs · skill 正文与源码的**对账守卫**(260927)
//
// 由来: skill 正文里的码表与数字是**手写**的(它们的"含义"是人的经验, 不像值那样能从源码生成),
//   而手写清单必然与真值漂开。260927 实测: 24 个门禁码里有 6 个(`finite_svg` / `node_overlap` /
//   `edge_degenerate` / `cluster_member_outside` / `cluster_frame_cross` /
//   `cluster_nesting_contradiction`)**从未在 skill 正文出现过** —— 只装了 skill 的 agent 报出
//   这几个码时, 手上既没有 `src/` 也没有全表, 只能猜。
//
// 判据: `refs/diagnostics.md` 的三张门禁码表与 `src/knives/codes.ts` 的注册表**一一对应**
//   (不多不少不重)。内核加码而表没补 / 表里留着已删的码, `bun run verify` 当场红。
//
// 为什么这里不做"生成器 + `--check` 孪生"(archify 那种做法): 那一套的前提是产物**纯派生**
//   —— 本仓那份的范例是 `scripts/build-skill-shots.ts`(副本 + PNG + 清单全从源码算出来)。
//   码表的"含义 / 往哪修"两列要人写, 整份生成不了; 能派生的那半(码集合)用对账守卫钉住, 就是本文件。
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AUDIT_CODES, CLUSTER_CODES, DENSITY_CODES, DIAGNOSTIC_CODES } from '../src/knives/codes';
import { SCENE_OWNER_KINDS, SCENE_TEXT_DEFAULTS } from '../src/knives/audit';
import { BORDER_CLEARANCE, GROUP_FIT_PAD } from '../src/knives/cluster';
import { LANE_STEP_MIN } from '../src/knives/lanes';
import { PAIR_GAP, PAIR_LABEL_GAP } from '../src/knives/route-pair';
import { PIERCE_MIN, STUB_MIN, THRESHOLDS } from '../src/knives/thresholds';
import { BASELINE_FACTORS } from '../src/descriptor';
import { LABEL_BOX_DEFAULTS, MASK_ROW_INK_EM } from '../src/shapes/edge';
import { GRID_ID } from '../src/shapes/grid-pattern';
import { GROUP_DEFAULTS } from '../src/shapes/group';
import { GROUP_ICON_DEFAULTS, ICON_DEFAULTS, NODE_ICON_DEFAULTS } from '../src/shapes/icon';
import { CYLINDER_CAP_RATIO, NODE_TEXT_LAYOUT } from '../src/shapes/node';
import { QUADRANT_LAYOUT } from '../src/shapes/quadrant';
import { SEQ_DEFAULTS } from '../templates/sequence';
import { LAYERED_DEFAULTS } from '../templates/layered';
import { LIFECYCLE_DEFAULTS } from '../templates/lifecycle';
import { PANELS_DEFAULTS } from '../src/knives/panels';
import { THEMES, TONES } from '../src/theme';

const ROOT = join(import.meta.dir, '..');
const DOC = join(ROOT, 'skills/svg-infovis/refs/diagnostics.md');
const QUICKREF = join(ROOT, 'skills/svg-infovis/QUICKREF.md');
const SKILL = join(ROOT, 'skills/svg-infovis/SKILL.md');
const LAYOUT = join(ROOT, 'skills/svg-infovis/refs/layout.md');
const REFS_DIR = join(ROOT, 'skills/svg-infovis/refs');

/**
 * 表里首列 = 反引号包的码。只认**表格行**(行首是 `| \`code\` |`)—— 正文里顺口提到的码不算"登记",
 * 否则「口径」那节写一句 `node_gap` / `node_overlap` 就会把它算成表里的一行。
 */
const listedCodes = (md: string): string[] => [...md.matchAll(/^\| `([a-z][a-z0-9_]*)` \|/gm)].map((m) => m[1]);

/** 取某一节(`## 一、…` 到下一个 `## ` 之前) */
function section(md: string, title: string): string {
  const i = md.indexOf(title);
  if (i < 0) throw new Error(`diagnostics.md 里找不到小节「${title}」—— 标题改了就把守卫一起改`);
  const j = md.indexOf('\n## ', i + 1);
  return md.slice(i, j < 0 ? undefined : j);
}

describe('skill 正文 · 与源码对账', () => {
  it('门禁码全表与注册表一一对应(不多不少不重)', () => {
    const codes = listedCodes(readFileSync(DOC, 'utf8'));
    expect(codes.length, 'diagnostics.md 的码表里有重复行').toBe(new Set(codes).size);
    // 差集两边都要可见: 少一个 / 多一个都点名 —— 只钉一向会留下"永远绿"的缺口
    expect([...new Set(codes)].sort(), '门禁码表与 DIAGNOSTIC_CODES 对不上(缺的 / 多的都在这份差集里)')
      .toEqual([...DIAGNOSTIC_CODES].sort());
  });

  it('三张表各自只装自己那一组(码不串门)', () => {
    const md = readFileSync(DOC, 'utf8');
    for (const [title, table] of [
      ['## 一、audit', AUDIT_CODES],
      ['## 二、cluster', CLUSTER_CODES],
      ['## 三、density', DENSITY_CODES],
    ] as const) {
      expect(listedCodes(section(md, title)).sort(), `「${title}」这一段与它对应的注册表对不上`)
        .toEqual([...Object.values(table)].sort());
    }
  });

  it('判据自检: 表里塞一个未注册的码, 差集当场现形(否则这条守卫只是绿的摆设)', () => {
    const real = listedCodes(readFileSync(DOC, 'utf8'));
    expect([...real].sort()).toEqual([...DIAGNOSTIC_CODES].sort()); // 真表干净
    // 合成一份"内核加了码、表忘了补"的输入 —— 这正是缺口发生的那个瞬间
    const stale = [...real, 'brand_new_gate'].sort();
    expect(stale).not.toEqual([...DIAGNOSTIC_CODES].sort());
    // 反向: 表里留着一个已删的码
    const leftover = real.filter((c) => c !== 'finite_svg');
    expect(leftover).not.toEqual([...DIAGNOSTIC_CODES].sort());
  });

  // ── 第二组: QUICKREF「缺省值表」逐行逐值对账(260927) ──────────────────────
  // 那张表的表头自称"全部核自源码; 文档没写时不必去翻", 但在此之前**没有任何守卫**对着源码
  // 核过它 —— 内核改了常量而文档没跟上, 只有靠人恰好翻到才会发现。规矩是:
  // **能 import 到的常量逐值对账; import 不到的必须显式登记进 SKIPPED 并写明原因**,
  // 于是"表里新加了一行而守卫不知道"也会当场红 —— 缺口不会悄悄长出来。

  /** 表里一行 → 它期望的值(**从源码读**, 不在这里重抄一份数字) */
  const ROWS: Array<{ label: string; read: () => unknown }> = [
    { label: '`LANE_STEP_MIN`', read: () => LANE_STEP_MIN },
    { label: '`BORDER_CLEARANCE`', read: () => BORDER_CLEARANCE },
    { label: '`GROUP_FIT_PAD`', read: () => GROUP_FIT_PAD },
    { label: '`STUB_MIN`', read: () => STUB_MIN },
    { label: '`PIERCE_MIN`', read: () => PIERCE_MIN },
    { label: '`NODE_TEXT_LAYOUT.fontSize`', read: () => NODE_TEXT_LAYOUT.fontSize },
    { label: '`.subSizeDelta`', read: () => NODE_TEXT_LAYOUT.subSizeDelta },
    { label: '`.lineGapEm`', read: () => NODE_TEXT_LAYOUT.lineGapEm },
    { label: '`THRESHOLDS.standard`', read: () => Object.values(THRESHOLDS.standard) },
    { label: '`THRESHOLDS.showcase`', read: () => Object.values(THRESHOLDS.showcase) },
    { label: '`CYLINDER_CAP_RATIO`', read: () => CYLINDER_CAP_RATIO },
    { label: '`BASELINE_FACTORS.central`', read: () => BASELINE_FACTORS.central },
    { label: '`GRID_ID`', read: () => GRID_ID },
    { label: '`SCENE_TEXT_DEFAULTS.fontSize`', read: () => SCENE_TEXT_DEFAULTS.fontSize },
    { label: '`SCENE_OWNER_KINDS`', read: () => [...SCENE_OWNER_KINDS] },
    { label: '`ICON_DEFAULTS`', read: () => Object.values(ICON_DEFAULTS) },
    { label: '`NODE_ICON_DEFAULTS`', read: () => Object.values(NODE_ICON_DEFAULTS).flatMap(Object.values) },
    { label: '`GROUP_ICON_DEFAULTS`', read: () => Object.values(GROUP_ICON_DEFAULTS) },
    // 这一行的值列有四个数, 第 4 个(1.15)不在 LABEL_BOX_DEFAULTS 里 —— 是同文件的兄弟常量
    { label: '`LABEL_BOX_DEFAULTS`', read: () => [...Object.values(LABEL_BOX_DEFAULTS), MASK_ROW_INK_EM] },
    { label: '`PAIR_GAP`', read: () => PAIR_GAP },
    { label: '`PAIR_LABEL_GAP`', read: () => PAIR_LABEL_GAP },
    { label: '`SEQ_DEFAULTS`', read: () => Object.values(SEQ_DEFAULTS) },
    { label: '`LAYERED_DEFAULTS`', read: () => Object.values(LAYERED_DEFAULTS) },
    { label: '`LIFECYCLE_DEFAULTS`', read: () => Object.values(LIFECYCLE_DEFAULTS) },
    { label: '`PANELS_DEFAULTS`', read: () => Object.values(PANELS_DEFAULTS) },
    { label: '`GROUP_DEFAULTS`', read: () => Object.values(GROUP_DEFAULTS) },
    { label: '`QUADRANT_LAYOUT`', read: () => Object.values(QUADRANT_LAYOUT) },
  ];

  /**
   * 剩下的 11 行**核不到源码常量**, 逐条写明是哪一种 —— 免得"登记一下绕过去"变成新习惯。
   * 它们要真守只能靠**行为探测**(跑一次函数量结果), 那是另一条腿, 本轮不做。
   */
  const SKIPPED: Array<{ label: string; why: string }> = [
    { label: '`stub`', why: 'route.ts 里是两处 `req.stub ?? 18` 字面量, 没有可 import 的常量' },
    { label: '`BORDER_RUN_GAP`', why: 'cluster.ts 的模块内部 `const`(未导出)' },
    { label: '`END_BAND`', why: 'audit.ts 的模块内部 `const`(未导出)' },
    { label: '`PORT_SHARED_ATTACH`', why: 'audit.ts 的模块内部 `const`(未导出)' },
    { label: '`fit` 缺省', why: 'export.ts 里是 `opts.bleed ?? 1` / `opts.padding ?? 24` 字面量' },
    { label: '端口缺省', why: '散在 port.ts 的行内字面量, 只能行为探测(取面中点)' },
    { label: '自重叠 `eps`', why: 'predicates.ts 里是函数默认参数 `eps = 0.5`, 没有绑定' },
    { label: '`measureText` 常量', why: '四个数跨两个文件(measure.ts 三个 + inline-text.ts 的 advanceGain), 值列也不带粗体' },
    { label: '`CARD_WEIGHT`', why: 'fit.ts 的模块内部 `const`(未导出)' },
    { label: '网格底纹 `opts.grid`', why: '六个数散在 grid-pattern.ts 的函数内字面量(只有墨色 `GRID_INK` 是命名导出)' },
    { label: '外部素材 `embedAsset`', why: '值列是语义描述(id 前缀规则 + 硬编码的 preserveAspectRatio)' },
  ];

  /** 「缺省值表」这一节(标题到下一个 `## ` 之前) */
  const quickrefTable = (): string => {
    const md = readFileSync(QUICKREF, 'utf8');
    const i = md.indexOf('## 缺省值表');
    if (i < 0) throw new Error('QUICKREF.md 里找不到「缺省值表」小节 —— 标题改了就把守卫一起改');
    const j = md.indexOf('\n## ', i + 1);
    return md.slice(i, j < 0 ? undefined : j);
  };

  /** 表体行的第一列(原样) —— 表头与 `|---|` 分隔行不算 */
  const rowLabels = (): string[] => quickrefTable().split('\n')
    .filter((l) => l.startsWith('| ') && !l.startsWith('| 常量') && !l.startsWith('|---'))
    .map((l) => l.split('|')[1].trim());

  /** 某一行的第二列(值列) */
  function valueCell(label: string): string {
    const line = quickrefTable().split('\n').find((l) => l.startsWith(`| ${label} |`));
    if (!line) throw new Error(`缺省值表里找不到第一列是「${label}」的行 —— 改行名就把守卫一起改`);
    return line.split('|')[2];
  }

  /**
   * 值列 → 值序列。只认 `**粗体**` 段(那是作者标出来的"这就是那个数"), 段内去反引号;
   * `1/8` 当分数(不是一个数除以另一个)、`36×30` 拆成两个数、其余抽开头那个数字(剥掉 em/px);
   * 抽不出数字的(`` `md-grid` `` / 词表)去反引号后按 ` / ` 拆词。
   */
  const parseValueCell = (cell: string): (number | string)[] =>
    [...cell.matchAll(/\*\*([^*]+)\*\*/g)].flatMap((m) =>
      m[1].replace(/`/g, '').trim().split('×').flatMap((part): (number | string)[] => {
        const p = part.trim();
        const frac = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(p);
        if (frac) return [Number(frac[1]) / Number(frac[2])];
        // 虚线数组 `2 4` 是原串(不是"开头那个数 2") —— 空格分隔的一对数按字符串原样返回
        if (/^-?\d+(?:\.\d+)? \d+(?:\.\d+)?$/.test(p)) return [p];
        const num = /^-?\d+(?:\.\d+)?/.exec(p);
        if (num) return [Number(num[0])];
        return p.split(' / ').map((s) => s.trim()).filter(Boolean);
      }),
    );

  // 断言的两边都是"数值 / 字符串"这一档(分数已折成数、词表是字符串), 单值包成一元数组
  const asArray = (v: unknown): (string | number)[] =>
    (Array.isArray(v) ? v : [v]) as (string | number)[];

  it('缺省值表每一行的值都从源码核过(对不上 = 内核改了而表没跟上)', () => {
    for (const { label, read } of ROWS) {
      expect(parseValueCell(valueCell(label)), `缺省值表「${label}」那一行的值与源码对不上`).toEqual(asArray(read()));
    }
  });

  it('核不到的 11 行都有归宿: 表里少一行 / 多一行都要点名', () => {
    const labels = rowLabels();
    const known = new Set([...ROWS.map((r) => r.label), ...SKIPPED.map((s) => s.label)]);
    // 表里出现了守卫不认识的行 —— 要么加进 ROWS(能 import), 要么加进 SKIPPED 并写明为什么核不到
    expect(labels.filter((l) => !known.has(l)), '缺省值表里这几行守卫不认识(新加的?请归到 ROWS 或 SKIPPED)').toEqual([]);
    // 反向: 守卫登记的行在表里已不存在(行被删或改名, 登记还留着)
    expect([...known].filter((l) => !labels.includes(l)), '守卫登记的行在缺省值表里已不存在').toEqual([]);
  });

  it('判据自检: 值列里改一个数, 差集当场现形', () => {
    const cell = valueCell('`STUB_MIN`');
    expect(parseValueCell(cell), '真表那一格没抽出 STUB_MIN').toEqual([STUB_MIN]);
    // 模拟作者手滑改错表里的数 —— 这条判据必须能抓住它, 否则它只是绿的摆设
    expect(parseValueCell(cell.replace('10', '12'))).not.toEqual([STUB_MIN]);
  });

  it('layout.md 的 PANELS_DEFAULTS 缺省值(最小阅读包内联那份)也与源码同源', () => {
    // issue 5: 卡片墙最小阅读包(模板 + layout.md)要 2 份自足, layout.md 因此内联一份
    // PANELS_DEFAULTS —— 但它仍是第二处会漂的数字, 逐值对账钉死
    const line = readFileSync(LAYOUT, 'utf8').split('\n').find((l) => l.includes('PANELS_DEFAULTS') && l.includes('画布留白'));
    expect(line, 'layout.md 的 layoutPanels 节里找不到 PANELS_DEFAULTS 缺省值行').toBeDefined();
    const values = [...line!.matchAll(/\*\*([\d.]+)\*\*/g)].map((m) => Number(m[1]));
    expect(values, 'layout.md 内联的 PANELS_DEFAULTS 值与 src/knives/panels.ts 对不上').toEqual(Object.values(PANELS_DEFAULTS));
  });

  // ── 第三组: QUICKREF「主题色速查」与 THEMES 逐色对账(260201) ──────────────
  // 那张表的定位是"给要手写覆盖色 / 判对比度的人看", 而色值是最容易手抄错的一类事实
  // (错一位 hex 肉眼分不出、门禁也不管)。所以它只列最常用的两槽, 但**列了就逐格对账**;
  // 完整 147 个色值仍以 `src/theme.ts` 为准 —— 文档里另抄一份全集必然漂, 这条守卫也不接受。

  const SKELETON_KEYS = ['canvas', 'edge', 'label', 'labelBg', 'groupStroke', 'groupText'] as const;
  const MODES = ['light', 'dark', 'paper'] as const;

  /** 「主题色速查」这一节(标题到下一个 `## ` 之前) */
  function themeSection(): string {
    const md = readFileSync(QUICKREF, 'utf8');
    const i = md.indexOf('## 主题色速查');
    if (i < 0) throw new Error('QUICKREF.md 里找不到「主题色速查」小节 —— 标题改了就把守卫一起改');
    const j = md.indexOf('\n## ', i + 1);
    return md.slice(i, j < 0 ? undefined : j);
  }

  /** 两张颜色表的行: 第一列 name(去反引号), 后三列依次是 light / dark / paper */
  const colorRows = (): Array<{ name: string; cells: string[] }> =>
    themeSection().split('\n')
      .filter((l) => l.startsWith('| `'))
      .map((l) => {
        const cells = l.split('|').slice(1, -1).map((c) => c.trim());
        return { name: cells[0].replace(/`/g, '').trim(), cells: cells.slice(1) };
      });

  const bare = (c: string): string => c.replace(/`/g, '').trim();

  it('主题色表 · 骨架槽逐格等于 THEMES(hex 抄错一位就红)', () => {
    const rows = colorRows().filter((r) => (SKELETON_KEYS as readonly string[]).includes(r.name));
    expect(rows.map((r) => r.name), '骨架槽表漏了槽(六个都得在)').toEqual([...SKELETON_KEYS]);
    for (const { name, cells } of rows) {
      for (const [i, mode] of MODES.entries()) {
        expect(bare(cells[i]), `主题色表「${name}」的 ${mode} 与 THEMES.${mode}.${name} 对不上`)
          .toBe((THEMES[mode] as unknown as Record<string, string>)[name]);
      }
    }
  });

  it('主题色表 · 7 个 tone 的 border / tint / edge 逐格等于 THEMES', () => {
    const rows = colorRows().filter((r) => (TONES as string[]).includes(r.name));
    expect(rows.map((r) => r.name), 'tone 表漏了 tone(七个都得在)').toEqual([...TONES]);
    for (const { name, cells } of rows) {
      for (const [i, mode] of MODES.entries()) {
        // 一格写成 `border` / `tint` / `edge`
        const [border, tint, edge] = cells[i].split(' / ').map(bare);
        const p = THEMES[mode].tones[name as (typeof TONES)[number]];
        expect(border, `主题色表「${name}.border」的 ${mode} 对不上`).toBe(p.border);
        expect(tint, `主题色表「${name}.tint」的 ${mode} 对不上`).toBe(p.tint);
        // 三主题的 edge 槽均已配齐(core-defaults 守卫钉住), 这里以非空断言参与逐色对账
        expect(edge, `主题色表「${name}.edge」的 ${mode} 对不上`).toBe(p.edge!);
      }
    }
  });

  it('判据自检: 表里改一个 hex, 对账当场现形', () => {
    const row = colorRows().find((r) => r.name === 'blue');
    expect(row, '真表没抽出 blue 那一行').toBeDefined();
    const good = row!.cells[0].split(' / ').map(bare)[0];
    expect(good, '真表 blue 的 border 与源码已经对不上(先修表)').toBe(THEMES.light.tones.blue.border);
    // 手滑抄错最后一位: 肉眼分不出的那种错, 守卫必须抓住
    expect(good.slice(0, -1) + 'e').not.toBe(THEMES.light.tones.blue.border);
  });

  // ── 第四组: 从 QUICKREF 拆出去的那几份**必须被指到**(261201) ──────────────
  // 判据是"什么时候要"而不是"重不重要": QUICKREF 只留画图现场每 30 秒查一次的东西,
  // 出事才翻 / 特例才翻 / 要动才翻 / 要摆位才翻的四份搬进 refs/。
  // ⚠ 但"搬到另一个文件"对只装了 skill 的 agent 等于**删除** —— 它不会去翻没人提过的路径。
  //   现有的相对链接守卫只保证"链到的地方存在", 管不到"文件在、但没人指路"这另一半。

  it('每个 refs/*.md 都被 SKILL 或 QUICKREF 指到(搬走 = 对 agent 不存在)', () => {
    const files = readdirSync(REFS_DIR).filter((f) => f.endsWith('.md'));
    expect(files.length, 'refs/ 里一份文档都没有 —— 路径写错了吧').toBeGreaterThan(0);
    const reachable = readFileSync(SKILL, 'utf8') + readFileSync(QUICKREF, 'utf8');
    const orphan = files.filter((f) => !reachable.includes(f));
    expect(orphan, '这几份没有被任何入口指到 —— 在 SKILL.md 的指路表 / 文件地图或 QUICKREF 导言里加一行')
      .toEqual([]);
  });

  it('QUICKREF 里每个 refs/ 指针都指向真文件(拆完留下的死指针 = 点进去 404)', () => {
    const md = readFileSync(QUICKREF, 'utf8');
    const named = new Set([...md.matchAll(/refs\/([a-z0-9-]+\.md)/g)].map((m) => m[1]));
    expect(named.size, 'QUICKREF 里一个 refs/ 指针都没有 —— 拆完总得留指路').toBeGreaterThan(0);
    const onDisk = new Set(readdirSync(REFS_DIR).filter((f) => f.endsWith('.md')));
    expect([...named].filter((f) => !onDisk.has(f))).toEqual([]);
  });

  // ── 第五组: QUICKREF / SKILL 的相对 Markdown 链接两侧可解析(261224) ──────────
  // 由来(issue #2 P0-1): 仓根 QUICKREF.md 是软链, 顶部链的 ./refs/{contract,diagnostics,layout,
  //   motion,pitfalls,styling}.md 从仓根读曾全是 404(仓根 refs/ 只有 recipes/aesthetics 两条) ——
  //   只装 skill 的 agent 看 skill 侧能通, 但 clone 本仓的 agent 从仓根点进去拿不到, 只能回 src/ 翻。
  //   第四组只查"文字里提到了某个 refs 文件名", 不查链接本身能不能点开。
  // 判据: QUICKREF.md / SKILL.md 里的相对链接在 skill 真身侧必须存在; 指向 refs/ 的额外要求
  //   仓根侧也解析得到(仓根 refs/ 是指向真身的软链)。examples/ 这类 skill-only 资源只查 skill 侧
  //   —— 仓根没有 examples/, 不要求仓根也有一份。跨出 skill 的引用一律写成代码串, 不写成相对链接。

  const SKILL_DIR = join(ROOT, 'skills/svg-infovis');
  const REL_LINK = /\[[^\]]*\]\(([^)#]+)\)/g;

  /** 一份 md 里的相对链接(剥掉外链与纯锚点); QUICKREF / SKILL 都在 skill 根, 解析按那一层 */
  const relativeLinks = (md: string): string[] => [...md.matchAll(REL_LINK)]
    .map((m) => m[1])
    .filter((href) => !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('#'));

  /** 死链判定: skill 侧不存在 = 死; 指向 refs/ 但仓根侧不存在 = 死(其余 skill-only 资源不查仓根) */
  function deadRelativeLinks(md: string, skillBase: string, repoRoot: string): string[] {
    const dead: string[] = [];
    for (const href of relativeLinks(md)) {
      if (!existsSync(join(skillBase, href))) { dead.push(`skill 侧缺: ${href}`); continue; }
      if (href.startsWith('refs/') || href.startsWith('./refs/')) {
        if (!existsSync(join(repoRoot, href))) dead.push(`仓根侧解析不到: ${href}`);
      }
    }
    return dead;
  }

  it('QUICKREF / SKILL 的相对链接: skill 侧必须存在, refs/ 链接在仓根侧也要可达', () => {
    for (const f of [QUICKREF, SKILL]) {
      const dead = deadRelativeLinks(readFileSync(f, 'utf8'), SKILL_DIR, ROOT);
      expect(dead, `${f.slice(ROOT.length + 1)} 有死链 —— 改成代码串或修路径 / 补仓根 refs/ 软链`).toEqual([]);
    }
    // 反向自保: 正则写飘导致一条 refs/ 链接都没扫到时, 上面会"全绿" —— 这里钉住至少扫到几条
    const refsLinks = [QUICKREF, SKILL]
      .flatMap((f) => relativeLinks(readFileSync(f, 'utf8')))
      .filter((h) => h.startsWith('refs/') || h.startsWith('./refs/'));
    expect(refsLinks.length, 'QUICKREF / SKILL 里没扫到一条 refs/ 相对链接 —— 链接写法或正则改了').toBeGreaterThan(0);
  });

  it('判据自检: 仓根缺映射 / skill 侧缺文件, 守卫当场现形', () => {
    // 真仓根已映射: 同一条链接两侧都通
    const md = '[契约](./refs/contract.md)';
    expect(deadRelativeLinks(md, SKILL_DIR, ROOT)).toEqual([]);
    // 合成"skill 有真身但仓根 refs/ 没映射"(261224 之前的病灶) —— 拿一个没有 refs/ 的假仓根
    expect(deadRelativeLinks(md, SKILL_DIR, join(ROOT, 'skills'))).toEqual(['仓根侧解析不到: ./refs/contract.md']);
    // skill 侧真缺文件: 这一条跟仓根无关, 照样红
    expect(deadRelativeLinks('[x](./refs/nope.md)', SKILL_DIR, ROOT)).toEqual(['skill 侧缺: ./refs/nope.md']);
  });
});
