// =====================================================================
// inline-icons · NodeIcon.placement + GroupIcon + panels 透传闭环测试 (Issue #9)
//
// 覆盖:
//   ① `above` 逐字节回归(未传 placement ≡ placement:'above')
//   ② `inline-left` (center / start 对齐) 与 `inside-top` 的 nodeShape + nodeFit + checkLabelFit 闭环
//   ③ 非法 placement / diamond·cylinder 混用 / 负 gap 等抛 ShapeInputError
//   ④ 盒内配色继承(st.text)与显式 icon.color 覆盖; iconInkRect === node.rect
//   ⑤ GroupIcon 渲染 + groupLabelRect 占位 + text_clearance/text_overlap 碰撞审计 + groupStyles 覆写
//   ⑥ layoutPanels / buildPanelsScene 透传 + 零运行时依赖
// =====================================================================

import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GROUP_DEFAULTS,
  GROUP_ICON_DEFAULTS,
  ICON_DEFAULTS,
  NODE_ICON_DEFAULTS,
  NODE_ICON_PLACEMENTS,
  NODE_TEXT_LAYOUT,
  ShapeInputError,
  THEMES,
  THRESHOLDS,
  audit,
  contentBounds,
  exportScene,
  groupLabelRect,
  groupShape,
  iconInkRect,
  iconRect,
  layoutPanels,
  measureText,
  nodeFit,
  nodeShape,
  round1,
  svg,
  toSVG,
  toneStyle,
  type Diagnostic,
  type DGroup,
  type DText,
  type Scene,
} from '../src/index';
import { buildPanelsScene } from '../src/patterns/index';
import { iconAsset, iconFromSvg } from '../src/icons/lucide';
import { baselineY } from '../src/descriptor';

const ROOT = join(import.meta.dir, '..');

/** 简单确定的测试图标(24×24 含一个中心圆, 方便黑盒读渲染坐标) */
const DOT_ICON = iconFromSvg('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>', 'dot');
const SERVER_ICON = iconAsset('server');
const LAYERS_ICON = iconAsset('layers');

const findIconGroup = (d: DGroup): DGroup => {
  const g = d.children.find((c): c is DGroup => c.kind === 'group' && c.attrs?.['data-shape'] === 'icon');
  if (!g) throw new Error('未找到 data-shape="icon" 的子组');
  return g;
};

const iconCenterOf = (g: DGroup): { cx: number; cy: number; r: number } => {
  const c = g.children[0];
  if (!c || c.kind !== 'circle') throw new Error('期望 DOT_ICON 的首元素是 circle');
  return { cx: c.cx, cy: c.cy, r: c.r };
};

const firstTextOf = (d: DGroup): DText => {
  const t = d.children.find((c): c is DText => c.kind === 'text');
  if (!t) throw new Error('未找到 text 子元素');
  return t;
};

const throws = (fn: () => unknown): ShapeInputError => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ShapeInputError);
    return e as ShapeInputError;
  }
  throw new Error('本该抛 ShapeInputError, 却没有');
};

const labelFits = (r: { diagnostics: Diagnostic[] }): Diagnostic[] =>
  r.diagnostics.filter((d) => d.code === 'label_fit');

describe('inline-icons · NodeIcon.placement 与 GroupIcon 闭环', () => {
  it('① 常量词表与缺省值 + above 逐字节回归', () => {
    expect(NODE_ICON_PLACEMENTS).toEqual(['above', 'inline-left', 'inside-top']);
    expect(NODE_ICON_DEFAULTS).toEqual({
      above: { size: 32, gap: 12 },
      'inline-left': { size: 16, gap: 8 },
      'inside-top': { size: 20, gap: 6 },
    });
    expect(ICON_DEFAULTS).toEqual({ size: 32, gap: 12 });
    expect(GROUP_ICON_DEFAULTS).toEqual({ size: 14, gap: 6 });

    const baseProps = { x: 80, y: 100, w: 160, h: 52, label: 'Gateway', sub: 'API' };
    const omitted = toSVG(svg(400, 300, [nodeShape({ ...baseProps, icon: { asset: SERVER_ICON } })]));
    const explicit = toSVG(svg(400, 300, [nodeShape({ ...baseProps, icon: { asset: SERVER_ICON, placement: 'above' } })]));
    expect(omitted).toBe(explicit);

    // 无图标的节点与组框产物同样不受影响
    expect(nodeFit({ label: 'Gateway', sub: 'API' })).toEqual(
      nodeFit({ label: 'Gateway', sub: 'API', icon: { placement: 'above' } }),
    );
  });

  it('② 守卫: 非法 placement / 盒内图标与 diamond·cylinder 混用 / 非法尺寸当场抛', () => {
    expect(throws(() => nodeShape({
      x: 0, y: 0, w: 120, h: 48, label: 'X',
      icon: { asset: DOT_ICON, placement: 'left' as never },
    })).field).toBe('placement');

    expect(throws(() => nodeFit({
      label: 'X',
      icon: { placement: 'bottom' as never },
    })).field).toBe('placement');

    for (const shape of ['diamond', 'cylinder'] as const) {
      for (const placement of ['inline-left', 'inside-top'] as const) {
        expect(throws(() => nodeShape({
          x: 0, y: 0, w: 120, h: 80, label: 'X', shape,
          icon: { asset: DOT_ICON, placement },
        })).field).toBe('icon.placement');

        expect(throws(() => nodeFit({
          label: 'X', shape, icon: { placement },
        })).field).toBe('icon.placement');
      }
      // above 允许用于 diamond / cylinder
      expect(() => nodeShape({
        x: 0, y: 0, w: 120, h: 80, label: 'X', shape,
        icon: { asset: DOT_ICON, placement: 'above' },
      })).not.toThrow();
    }

    expect(throws(() => groupShape({
      x: 0, y: 0, w: 200, h: 100, label: '组',
      icon: { asset: DOT_ICON, size: 0 },
    })).field).toBe('size');

    expect(throws(() => groupLabelRect({
      x: 0, y: 0, w: 200, h: 100, label: '组',
      icon: { asset: DOT_ICON, gap: -2 },
    })).field).toBe('gap');
  });

  it('③ inline-left (align: center): nodeFit + nodeShape + checkLabelFit 闭环, 整体居中且 iconRect 同源', () => {
    const label = 'API Gateway';
    const sub = 'Edge Router';
    const icon = { asset: DOT_ICON, placement: 'inline-left' as const };
    const fit = nodeFit({ label, sub, icon, level: 'showcase' });

    const padX = THRESHOLDS.showcase.labelInset; // 10
    const padY = THRESHOLDS.showcase.labelInset; // 10
    const { size, gap } = NODE_ICON_DEFAULTS['inline-left']; // 16, 8
    const expectedTextW = Math.max(
      measureText(label, { fontSize: 13, weight: 600 }).width,
      measureText(sub, { fontSize: 11, weight: 400 }).width,
    );
    expect(fit.w).toBe(Math.ceil(expectedTextW + size + gap + 2 * padX));
    expect(fit.h).toBe(Math.ceil(Math.max(fit.contentH, size) + 2 * padY));

    // 大图标(size: 40)时, 盒高由 max(contentH, 40) 决定
    const tallFit = nodeFit({ label: 'OK', icon: { placement: 'inline-left', size: 40 }, level: 'showcase' });
    expect(tallFit.h).toBe(Math.ceil(40 + 2 * padY));

    // 渲染与 iconRect 同源检验
    const rect = { x: 40, y: 60, w: fit.w, h: fit.h };
    const g = nodeShape({ ...rect, label, sub, icon, align: 'center' });
    const ir = iconRect(rect, icon, { label, sub, align: 'center' });
    expect(ir.x).toBeGreaterThanOrEqual(rect.x + padX - 0.1);
    expect(ir.y).toBe(round1(rect.y + (rect.h - size) / 2));

    // 图标渲染的圆心正好落在 iconRect 中心
    const dot = iconCenterOf(findIconGroup(g));
    expect(dot.cx).toBeCloseTo(ir.x + ir.w / 2, 1);
    expect(dot.cy).toBeCloseTo(ir.y + ir.h / 2, 1);

    // 文字块中心偏移 = groupLeft + size + gap + textW / 2, 与图标整体对称于盒中心
    const t = firstTextOf(g);
    const textCenter = Number(t.attrs?.['text-anchor'] === 'middle' ? t.x : 0);
    const groupLeft = ir.x;
    const groupRight = textCenter + expectedTextW / 2;
    expect((groupLeft + groupRight) / 2).toBeCloseTo(rect.x + rect.w / 2, 0);

    // iconInkRect 恒等于 node.rect本身, contentBounds 不多扩白边
    expect(iconInkRect(rect, icon)).toEqual(rect);
    const sc: Scene = { width: 400, height: 300, nodes: [{ id: 'gw', rect, label, sub, icon }], edges: [] };
    expect(contentBounds(sc, { bleed: 0 })).toEqual(rect);

    // audit 门禁闭环: fit.w 通过, fit.w - 1 必触发 label_fit, 且 widen-node === fit.w
    const ok = audit(sc, { level: 'showcase' });
    expect(ok.pass).toBe(true);
    expect(labelFits(ok)).toEqual([]);

    const bad = audit({ ...sc, nodes: [{ id: 'gw', rect: { ...rect, w: fit.w - 1 }, label, sub, icon }] }, { level: 'showcase' });
    const diags = labelFits(bad);
    expect(diags.length).toBe(1);
    expect(diags[0].evidence.iconInlineW).toBe(size + gap);
    const widen = diags[0].supportedFixes.find((f) => f.kind === 'widen-node');
    expect((widen?.patch as { w: number }).w).toBe(fit.w);
  });

  it('④ inline-left (align: start): 图标贴 rect.x + padX, 文字紧跟其右', () => {
    const label = 'Worker Node';
    const padX = THRESHOLDS.showcase.labelInset;
    const icon = { asset: DOT_ICON, placement: 'inline-left' as const, size: 18, gap: 10 };
    const fit = nodeFit({ label, icon, level: 'showcase' });
    const rect = { x: 50, y: 80, w: fit.w, h: fit.h };

    const g = nodeShape({ ...rect, label, icon, align: 'start', padX });
    const ir = iconRect(rect, icon, { label, align: 'start', padX });
    expect(ir.x).toBe(round1(rect.x + padX));
    expect(ir.y).toBe(round1(rect.y + (rect.h - 18) / 2));

    const dot = iconCenterOf(findIconGroup(g));
    expect(dot.cx).toBeCloseTo(ir.x + 9, 1);
    expect(dot.cy).toBeCloseTo(ir.y + 9, 1);

    const t = firstTextOf(g);
    expect(t.attrs?.['text-anchor']).toBeUndefined(); // 'start' 是 SVG 缺省锚点, anchorAttrs('start') 不输出属性
    expect(t.x).toBe(round1(rect.x + padX + 18 + 10));

    // 通过 exportScene 端到端(padX 由出口按 level 填入; fit: true 会将内容左上平移到 pad+bleed=25)
    const exp = exportScene({
      width: 0, height: 0,
      nodes: [{ id: 'w', rect, label, align: 'start', icon }],
      edges: [],
    }, { level: 'showcase', fit: true });
    expect(exp.report.pass).toBe(true);
    expect(exp.draft).toBe(false);
    expect(exp.svg).toContain(`x="${round1(25 + padX + 18 + 10)}`);
  });

  it('⑤ inside-top: 盒内置顶水平居中, 文字紧跟下方, 整体垂直居中 + nodeFit 闭环', () => {
    const label = 'OK';
    const icon = { asset: DOT_ICON, placement: 'inside-top' as const, size: 28, gap: 6 };
    const fit = nodeFit({ label, icon, level: 'showcase' });
    const padX = THRESHOLDS.showcase.labelInset;
    const padY = THRESHOLDS.showcase.labelInset;

    // 窄文字配 28px 图标: 盒宽由 max(textW, 28) 决定
    expect(fit.w).toBe(Math.ceil(28 + 2 * padX));
    expect(fit.h).toBe(Math.ceil(fit.contentH + 28 + 6 + 2 * padY));

    const rect = { x: 20, y: 30, w: fit.w, h: fit.h };
    const g = nodeShape({ ...rect, label, icon });
    const ir = iconRect(rect, icon, { label });
    const totalH = 28 + 6 + fit.contentH;
    const groupTop = rect.y + (rect.h - totalH) / 2;

    expect(ir.x).toBe(round1(rect.x + (rect.w - 28) / 2));
    expect(ir.y).toBe(round1(groupTop));
    expect(ir.y).toBeGreaterThanOrEqual(rect.y + padY - 0.1);

    const dot = iconCenterOf(findIconGroup(g));
    expect(dot.cx).toBeCloseTo(ir.x + 14, 1);
    expect(dot.cy).toBeCloseTo(ir.y + 14, 1);

    const t = firstTextOf(g);
    const lineCy = t.y - baselineY(0, NODE_TEXT_LAYOUT.fontSize, 'central');
    expect(lineCy).toBeCloseTo(groupTop + 28 + 6 + fit.contentH / 2, 1);

    // iconInkRect 恒等于 node.rect 本身
    expect(iconInkRect(rect, icon)).toEqual(rect);

    const exp = exportScene({
      width: 0, height: 0,
      nodes: [{ id: 'ok', rect, label, icon }],
      edges: [],
    }, { level: 'showcase', fit: true });
    expect(exp.report.pass).toBe(true);
    expect(exp.draft).toBe(false);
  });

  it('⑥ 盒内模式缺省继承节点文字色(st.text), 显式 icon.color 覆盖优先', () => {
    const theme = THEMES.light;
    // solid blue → 浅色字 (#ffffff)
    const solidBlue = nodeShape({
      x: 0, y: 0, w: 160, h: 48, label: 'Core', tone: 'blue', variant: 'solid', theme,
      icon: { asset: DOT_ICON, placement: 'inline-left' },
    });
    expect(findIconGroup(solidBlue).attrs?.stroke).toBe(toneStyle(theme, 'blue', 'solid').text);

    // solid amber → 深棕字 (#451a03)
    const solidAmber = nodeShape({
      x: 0, y: 0, w: 160, h: 48, label: 'Warn', tone: 'amber', variant: 'solid', theme,
      icon: { asset: DOT_ICON, placement: 'inside-top' },
    });
    expect(findIconGroup(solidAmber).attrs?.stroke).toBe(toneStyle(theme, 'amber', 'solid').text);

    // tint emerald → emerald 文字色
    const tintEmerald = nodeShape({
      x: 0, y: 0, w: 160, h: 48, label: 'Cache', tone: 'emerald', variant: 'tint', theme,
      icon: { asset: DOT_ICON, placement: 'inline-left' },
    });
    expect(findIconGroup(tintEmerald).attrs?.stroke).toBe(toneStyle(theme, 'emerald', 'tint').text);

    // 显式 icon.color 覆盖优先
    const override = nodeShape({
      x: 0, y: 0, w: 160, h: 48, label: 'Custom', tone: 'blue', variant: 'solid', theme,
      icon: { asset: DOT_ICON, placement: 'inline-left', color: '#f43f5e' },
    });
    expect(findIconGroup(override).attrs?.stroke).toBe('#f43f5e');

    // above 保持缺省 theme.edge
    const above = nodeShape({
      x: 0, y: 0, w: 160, h: 48, label: 'Above', tone: 'blue', variant: 'solid', theme,
      icon: { asset: DOT_ICON, placement: 'above' },
    });
    expect(findIconGroup(above).attrs?.stroke).toBe(theme.edge);
  });

  it('⑦ GroupIcon 渲染 + groupLabelRect 占位 + text_clearance/text_overlap 碰撞审计 + groupStyles 透传', () => {
    const box = { x: 40, y: 40, w: 320, h: 180 };
    const label = '核心服务层';
    const icon = { asset: DOT_ICON };
    const { size, gap } = GROUP_ICON_DEFAULTS; // 14, 6
    const fs = GROUP_DEFAULTS.fontSize; // 11
    const textW = measureText(label, { fontSize: fs, weight: GROUP_DEFAULTS.labelWeight }).width;

    // 1. groupLabelRect 宽度与高度公式
    const noIconRect = groupLabelRect({ ...box, label })!;
    const withIconRect = groupLabelRect({ ...box, label, icon })!;
    expect(withIconRect.x).toBe(noIconRect.x);
    expect(withIconRect.w).toBe(round1(size + gap + textW));
    expect(withIconRect.h).toBe(Math.max(fs * 1.25, size));

    // 大图标(24px)时高度取 24
    const bigIconRect = groupLabelRect({ ...box, label, icon: { asset: DOT_ICON, size: 24, gap: 8 } })!;
    expect(bigIconRect.h).toBe(24);
    expect(bigIconRect.w).toBe(round1(24 + 8 + textW));

    // 2. groupShape 绘制图标且文字右移 size + gap, 颜色继承组标题色
    const gDesc = groupShape({ ...box, label, tone: 'violet', icon }) as DGroup;
    const gIcon = findIconGroup(gDesc);
    expect(gIcon.attrs?.stroke).toBe(THEMES.light.tones.violet.text);
    const dot = iconCenterOf(gIcon);
    expect(dot.cx).toBeCloseTo(withIconRect.x + size / 2, 1);
    expect(dot.cy).toBeCloseTo(box.y + 18, 1); // inner inset y = 18
    const gText = firstTextOf(gDesc);
    expect(gText.x).toBe(round1(withIconRect.x + size + gap));

    // labelFill 覆盖与 icon.color 覆盖
    const gCustomFill = groupShape({ ...box, label, labelFill: '#112233', icon }) as DGroup;
    expect(findIconGroup(gCustomFill).attrs?.stroke).toBe('#112233');
    const gCustomIconColor = groupShape({ ...box, label, labelFill: '#112233', icon: { asset: DOT_ICON, color: '#ff0066' } }) as DGroup;
    expect(findIconGroup(gCustomIconColor).attrs?.stroke).toBe('#ff0066');

    // 3. 碰撞审计闭环: 边刚好压到新增的 (size + gap) 图标右缘延伸区(原本无图标不压文字、有图标压标题盒)
    const edgeCrossX = round1(noIconRect.x + noIconRect.w + 4);
    const aRect = { x: 60, y: 120, w: 90, h: 48 };
    const bRect = { x: 220, y: 120, w: 90, h: 48 };
    const baseScene: Scene = {
      width: 420, height: 260,
      nodes: [
        { id: 'a', rect: aRect, label: 'A' },
        { id: 'b', rect: bRect, label: 'B' },
      ],
      edges: [
        { id: 'e', from: 'a', to: 'b', points: [{ x: edgeCrossX, y: 120 }, { x: edgeCrossX, y: 50 }, { x: 265, y: 50 }, { x: 265, y: 120 }] },
      ],
      groups: [
        { id: 'g', rect: box, label, labelPlacement: 'inner' },
      ],
    };
    expect(audit(baseScene, { level: 'showcase' }).diagnostics.filter((d) => d.code === 'text_clearance')).toEqual([]);
    const withGroupIconScene: Scene = {
      ...baseScene,
      groups: [{ id: 'g', rect: box, label, labelPlacement: 'inner', icon }],
    };
    const tc = audit(withGroupIconScene, { level: 'showcase' }).diagnostics.filter((d) => d.code === 'text_clearance');
    expect(tc.length).toBeGreaterThan(0);

    // 4. text_overlap: 节点压住组标题图标区也会被拦
    const overlapNodeRect = { x: withIconRect.x, y: withIconRect.y, w: 40, h: 40 };
    const overlapScene: Scene = {
      width: 420, height: 260,
      nodes: [{ id: 'n', rect: overlapNodeRect, label: 'N' }],
      edges: [],
      groups: [{ id: 'g', rect: box, label, labelPlacement: 'inner', icon }],
    };
    expect(audit(overlapScene, { level: 'showcase' }).diagnostics.some((d) => d.code === 'text_overlap')).toBe(true);

    // 5. exportScene + groupStyles 透传覆盖
    const exp = exportScene({
      width: 420, height: 260,
      nodes: [{ id: 'n', rect: { x: 100, y: 110, w: 120, h: 50 }, label: 'Node' }],
      edges: [],
      groups: [{ id: 'g', rect: box, label, labelPlacement: 'inner', icon }],
    }, {
      level: 'showcase',
      groupStyles: { g: { icon: { asset: DOT_ICON, color: '#0ea5e9' } } },
    });
    expect(exp.report.pass).toBe(true);
    expect(exp.svg).toContain('stroke="#0ea5e9"');
  });

  it('⑧ layoutPanels / buildPanelsScene 透传 NodeIcon & GroupIcon, 且零运行时依赖', () => {
    const barePlan = layoutPanels({
      maxWidth: 900,
      panels: [{
        id: 'p1', frame: 'declared', label: '接入层',
        columns: [{ id: 'c0' }],
        rows: [{ cards: [{ id: 'gw', col: 'c0', label: 'Gateway' }] }],
      }],
    });
    const iconPlan = layoutPanels({
      maxWidth: 900,
      panels: [{
        id: 'p1', frame: 'declared', label: '接入层',
        icon: { asset: LAYERS_ICON, size: 28, gap: 6 },
        columns: [{ id: 'c0' }],
        rows: [{
          cards: [{
            id: 'gw', col: 'c0', label: 'Gateway',
            icon: { asset: SERVER_ICON, placement: 'inline-left', size: 20, gap: 8 },
          }],
        }],
      }],
    });
    expect(barePlan.ok && iconPlan.ok).toBe(true);
    if (!barePlan.ok || !iconPlan.ok) throw new Error('unreachable');
    // 面板图标 size=28 增大 topReserve; 卡片 inline-left 图标撑大卡片宽
    expect(iconPlan.plan.panels[0].topReserve).toBeGreaterThan(barePlan.plan.panels[0].topReserve);
    expect(iconPlan.plan.cards.gw.w).toBeGreaterThan(barePlan.plan.cards.gw.w);
    expect(iconPlan.plan.panels[0].labelRect!.w).toBeGreaterThan(barePlan.plan.panels[0].labelRect!.w);

    // buildPanelsScene 端到端透传 + showcase 全绿出图
    const built = buildPanelsScene({
      maxWidth: 900,
      title: '内联图标',
      panels: [
        {
          id: 'left', frame: 'declared', label: '接入与路由', tone: 'blue',
          icon: { asset: LAYERS_ICON },
          columns: [{ id: 'c0' }],
          rows: [
            {
              cards: [{
                id: 'gw', col: 'c0', label: 'API Gateway', sub: 'HTTPS / gRPC',
                tone: 'blue', variant: 'solid',
                icon: { asset: SERVER_ICON, placement: 'inline-left' },
              }],
            },
            {
              cards: [{
                id: 'auth', col: 'c0', label: 'Auth', sub: 'JWT',
                tone: 'teal', variant: 'tint',
                icon: { asset: iconAsset('shield-check'), placement: 'inside-top' },
              }],
            },
          ],
        },
        {
          id: 'right', frame: 'declared', label: '数据存储', tone: 'emerald',
          icon: { asset: iconAsset('database') },
          columns: [{ id: 'c0' }],
          rows: [
            {
              cards: [{
                id: 'db', col: 'c0', label: 'Primary DB', sub: 'PostgreSQL',
                tone: 'emerald', variant: 'outline',
                icon: { asset: iconAsset('database'), placement: 'inline-left' },
              }],
            },
          ],
        },
      ],
      innerEdges: [
        { id: 'e1', from: 'gw', to: 'auth', fromPort: 'bottom', toPort: 'top', tone: 'blue' },
      ],
    });
    expect(built.scene.nodes.find((n) => n.id === 'gw')?.icon?.placement).toBe('inline-left');
    expect(built.scene.nodes.find((n) => n.id === 'auth')?.icon?.placement).toBe('inside-top');
    expect(built.scene.groups?.[0].icon?.asset.name).toBe('layers');

    const exp = exportScene(built.scene, built.options);
    expect(exp.report.pass).toBe(true);
    expect(exp.draft).toBe(false);
    expect(exp.svg).not.toContain('NaN');
    expect((exp.svg.match(/data-shape="icon"/g) ?? []).length).toBe(5);

    // 零运行时依赖守卫: barrel / knives/panels / patterns/panels 不引 node:fs 或 lucide-static
    for (const rel of ['src/index.ts', 'src/knives/panels.ts', 'src/patterns/panels.ts']) {
      const codeOnly = readFileSync(join(ROOT, rel), 'utf8').replace(/\/\/.*$/gm, '');
      expect(codeOnly).not.toContain('node:fs');
      expect(codeOnly).not.toContain('lucide-static');
    }
  });
});
