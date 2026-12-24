---
name: svg-infovis-layout
description: "svg-infovis 的摆位机械: grid 还是 pack、九点锚名、offset/pad/expandRect 三套边距的正负方向、bounds() 声明与 fitGroupFrames 派生二选一, 以及多栏卡片墙 layoutPanels 的入参/返回字段契约。要把盒子摆到某个位置、或差几像素说不清哪个边距写反时读"
tags: [svg-infovis, layout, grid, pack, anchor, reference]
date: 2026-12-01T18:40:00+08:00
---

# 摆位机械(原语 / 锚点 / 三套边距)

> 图型骨架与选型在 [`recipes.md`](./recipes.md) 与 [`../QUICKREF.md`](../QUICKREF.md); 本文只答「盒子怎么落到那个位置」与「距离算错时是哪个符号反了」。
> 签名与全部可选字段在 `README.md` 的 `box` / `grid` / `pack` 段 —— 这里只放**选型判据与方向**, 不复述签名。

## 版式原语怎么选

签名和示例在 `README.md` 的 `box` / `grid` / `pack` 段。画图时只记这几条:

- **两轴都等距 → `grid`; 只在一个轴上等距、尺寸可以参差 → `pack`。** `grid` 不是默认版式, 硬套会把作者决策抹平。
- **`hGutter` / `vGutter` 是缝的正中**, 不是「这里一定放得下」。缝里常常要排基准线 + 标签 + 折线三层。
- **`pack` 的 `x` / `y` 是对齐线**, 不是左缘 / 顶边。`align: 'center'` 时它是每项的中心线。
- **`pack` 主轴间距二选一**: 心里想的是「每格 100 一档」(前缘到前缘、含整个盒) → `pitch: 100`; 只想留固定空档(缝) → `gap`。同给当场抛。⚠ 尺寸参差时 `pitch` 换算出的**每一条缝都不同**(链上每环的中心距才是那个不变量), 而"某项尺寸 > pitch"就是重叠, 也当场抛。
- **三块的缝不一样宽(38 / 58 参差) → `gap: [38, 58]`**(逐项缝, 长度必须 = 盒数 − 1)。单值 `gap` 路径一字未改, 老图字节不变。三档(单值 / 逐项 / `pitch`)的并排对照活体见仓内 `examples/checks/pack-spacing.ts`。
- **盒摆到另一个盒的某侧 → `rightOf` / `leftOf` / `below` / `above`**: 隔 `gap`, 交叉轴 `align` 三档(**缺省 `center`**, 与 `pack` 的 `start` 不同 —— 面中点才是默认), 两轴对心用 `centeredOn`。别手写 `{ x: BOX_W + CORRIDOR, ... }`。
- **`pack` 构建期造 rect, `nudge` 事后微移**, 两件事不合并。
- **已经摆好的盒子只差对齐 / 等距 / 吸附 → `nudge` 三刀**(`align` / `distribute` / `snap`): 只动 `x`/`y`, 不改宽高与拓扑, 非法输入**整体拦停**(不给半成品)。它修的是"手摆出来的 ±2px 抖动", 不是"版式不对" —— 版式不对要重排(见 `refs/recipes.md`)。

## box / grid / pack

九点锚、面上的点、`bounds` 对 `fitGroupFrames` 的二选一留在下面 (这是拿错就全绿但错位的部分)。函数签名见 `README.md`。

九点锚名(y-down): `nw` 左上 · `n` 上中 · `ne` 右上 · `w` 左中 · `center` 心 · `e` 右中 · `sw` 左下 · `s` 下中 · `se` 右下。锚点查询叫 `rectAnchor` 而**不叫** `rectAt` —— `PortRef.at` 是绝对坐标, `at` 一词不许两义。
面上点只有一份: `rectFace(r, side, { t, at, offset })` = `portPoint` 加 `offset × sideDir` —— 它**不另起端口协议**(`t` / `at` 与 `PortRef` 同源)。⚠ 这两份都在 **bbox** 上工作: 给**菱形**挂边要用 `nodePortPoint('diamond', r, side)`(可见尖端, 圆角内缩已算进去), 矩/柱随便用哪个都逐字一致。

### `bounds()` 还是 `fitGroupFrames`?(框从哪来 —— 二选一, 不留第三条路)

| 框是什么 | 走哪条 | 写法 |
|---|---|---|
| **版式本身**(先定框, 内容往框里摆; 泳道横铺全宽 / region 到 x=N 为止) | 构建期 `bounds()` 算盒, 写进 scene | `{ id, rect: bounds(children, { pad })!, frame: 'declared', contains: [...] }` |
| **跟随内容**(内容先摆好, 框是结果) | 让 `fitGroupFrames` 派生, **禁止手写** | 组框 `rect` 给个占位, 交 `fitGroupFrames(scene)` 刷 |

两个反模式(误用表也点名): ① 用 `bounds()` 算完**再**交给 `fitGroupFrames` 派生 = **pad 两次**(算出 28, 派生再吃一次 28 = 56); ② 用 `bounds()` 绕过 `fitGroupFrames` = 组框与成员**脱钩**(成员挪了框不动, membership 自洽那四条门禁的前提没了)。

## 三套符号对照(同一个"边距", 三个方向)

盒子往哪边让出距离, 三处口径**各不相同** —— 拿错方向就是图上一像素不差的错位(门禁还照样全绿):

| 符号 | 长在哪 | 正数朝哪 | 反向 / 备注 |
|---|---|---|---|
| `offset` | `rectFace(r, side, { offset })` | 沿该面**朝外**法线(`sideDir`): 底面往下 · 顶面往上 · 左面往左 | 负 = 朝内(左缘往里 12 写 `{ offset: -12 }`) |
| `pad` | `insetRect(r, pad)` · `bounds(rects, { pad })` | **边界给内容让出的空档**: `insetRect` 收边界(内缩) · `bounds` 放边界(并集外扩, 框把 children 包住) | 负 = 反向; 可给 `[x, y]`(左右 / 上下) |
| `expandRect` | `vec.ts` 的 `expandRect(r, by)` | 只缩放盒本身, **向外**扩 | 负 = 内缩; 只吃单值 —— 与 `pad` 方向相反、名字也不同, 三者不许互相代用 |

一句话记: `offset` 是**点**沿法线挪, `pad` 是**盒与内容之间**留白(看清楚"边界"是哪个), `expandRect` 只动盒子尺寸。

## 多栏卡片墙 `layoutPanels`(契约与读数)

布局器在根入口 `@watert/svg-infovis` 导出(barrel 同导出): **只排盒与框, 不路由边**。入参 `PanelsSpec`:

| 字段 | 必填 | 语义 |
|---|---|---|
| `panels` | ✅ | 面板数组; 面板序 = 数组序, 栏序 = `columns` 序, 行序 = `rows` 序 |
| `maxWidth` | ✅ | 根宽预算(正数); 自然总宽 > 它 → `ok:false` 结构化诊断, 不截断 |
| `chrome` | | 声明式页眉 / 页脚 `{ title, sub?, footer?: string \| string[] }`(见下节); 不声明 = 坐标 / 输出 / 字节同旧版 |
| `level` | | 审计档位(决定 `nodeFit` 内边距档), 缺省 `'showcase'` |
| `margin` / `panelPad` / `panelGap` / `colGap` / `rowGap` / `minCardW` / `minCardH` | | 版式旋钮, 缺省全在 `PANELS_DEFAULTS`(数值见下) |

- **缺省值**(`PANELS_DEFAULTS`, 与 `QUICKREF.md` 缺省值表同名行同源): 画布留白 **24** · 面板内距 **24**(= `BORDER_CLEARANCE`) · 面板走廊 **28** · 栏缝 **14** · 行缝 **32** · 卡宽下限 **96** · 卡高下限 **76**(px)。

面板 / 栏 / 行 / 卡四层:

- `PanelSpec`: `{ id, label?, frame?: 'declared', columns, rows }` — `label` 只在 `frame:'declared'` 时允许(否则当场抛); `frame:'declared'` 自动预留标题带: 顶距 = `groupLabelRect` 底边 + `BORDER_CLEARANCE`, 侧 / 底内距同样 ≥ `BORDER_CLEARANCE`; 不写 `frame` 只排内容区(`frame: null`, 不许有 `label`)。
- `PanelColumnSpec`: `{ id?, width? }`(`id` 缺省 `col${i}`; `width` 是**下限**, 实际 = max(声明宽, `minCardW`, 该栏最宽卡))。
- `PanelRowSpec`: `{ id?, cards }`(`id` 缺省 `row${i}`; 稀疏栅格只写本行有卡的栏, 同一行同一栏只能一张卡)。
- `PanelCardSpec`: `{ id, col: string | number, label, sub?, minW?, minH? }` — `col` 给栏 id 或下标; `id` 全图唯一(同时是 `SceneNode.id`)。卡片盒 = max(`minCardW/minH`, `minW/minH`, `nodeFit(label, sub, level)`); **列宽 = 该栏所有卡 max(盒宽), 行高 = 该行所有卡 max(盒高)** ⇒ 同栏同宽 / 同行统一高。

返回 `PanelsLayoutResult`:

- 失败 → `{ ok: false, plan: null, diagnostics: PanelsDiagnostic[] }`: `code: 'panel_width_over_budget'`, `message`, `card / cardWidth / panel / column`, `needed / budget / over`(px), `supportedFixes` —— 点名顶宽卡 + 面板 + 栏, 不截断、不给半成品。
- 成功 → `{ ok: true, plan: PanelsPlan, diagnostics: [] }`:

| `plan` 字段 | 是什么 |
|---|---|
| `cards` | `Record<cardId, Rect>` 每张卡的盒(直接当 `SceneNode.rect`) |
| `frames` | `Record<panelId, Rect>` 面板 frame(多面板同 top y、高取 max ⇒ 底对齐) |
| `panels` | `PanelFramePlan[]`: `{ id, frame: 'declared' 或 null, rect, content, labelRect, topReserve, pad: { top, right, bottom, left }, members }` |
| `columns` / `rows` | 逐栏 `{ panel, id, index, x, w, declared }` / 逐行 `{ panel, id, index, y, h }` |
| `corridors` | `PanelCorridor[]`: `{ scope: 'panel' / 'column' / 'row', panel: string 或 null, from, to, rect, cx, cy }` |
| `width` / `height` / `maxWidth` | 自然总宽(≤ 预算) / 总高(含页眉 / 页脚带) / 入参预算回吐 |
| `chrome` | 只在声明 `spec.chrome` 时存在(`PanelChromePlan`): `{ texts: SceneText[], headerRect, footerRect: Rect \| null }` |

### 声明式页眉 / 页脚 `chrome`

`chrome: { title, sub?, footer?: string | string[] }` —— 作者只声明**文案**, 尺寸 / 落位全由 `plan` 推导, 不写负坐标:

- 文案 → `plan.chrome.texts`(定案 `SceneText[]`, 直接 `scene.texts = [...plan.chrome.texts]`): 顺序 `title` → `sub` → `footer` 各条;
  id 以首面板 id 为前缀 `<panel>-chrome-title` / `-sub` / `-footer-<i>`(i 0 起, 单串 footer 也是 `-footer-0`)。
- 尺寸 / 组装走 `textFit` / `textNote` 同源口径: `title` / `sub` 字号与字重取 `HEADING_LAYOUT.title` / `.sub`; `footer` 走 `SceneText` 缺省字号 / 字重。
  锚点 `start`, 左缘贴面板左缘 `margin`。
- 净空: 页眉从画布顶留白 `margin` 起(标题 / 副标题之间缝取 `HEADING_LAYOUT.rowGap`), 面板框顶 = 页眉底 + `BORDER_CLEARANCE`;
  页脚自面板框底 + `BORDER_CLEARANCE` 起逐条续排(同缝)。不压面板框, 也不压框内组标题。
- 多行: `footer` 给数组 = 逐条一个 `SceneText` 自上而下排; `title` / `sub` / 单条 footer 自身也可含 `\n`(宽取最宽行)。
- 宽度: 每条文案宽必须 ≤ 面板占宽(`plan.width − 2×margin`); 超了返回 `{ ok: false, plan: null, diagnostics: [PanelChromeDiagnostic] }` ——
  `code: 'panel_chrome_over_budget'` + `part`(`'title' | 'sub' | 'footer'`) + `index`(footer 序号, 其余 null) + `content / width / budget / over` px + `supportedFixes`,
  **不折行猜、不截断**。想装下就缩短文案 / 加 `\n` / 拆 footer 数组 / 加宽面板占宽。
- 未声明 `chrome` → `plan` **没有** `chrome` 键, 坐标 / 输出 / 字节与旧版逐字一致; 声明后所有面板 / 卡 / 走廊 y 整体下移同一量(页眉带 + `BORDER_CLEARANCE`), `height` 含页脚带。

⚠ 两处最容易混:

- **`plan.panels[].labelRect` 是标题盒 `Rect | null`, 不是字符串**; `SceneGroup.label` 用 `PanelSpec.label` 文案, `labelRect` 直接喂 `SceneGroup.labelRect`, `members` 喂 `SceneGroup.contains`。
- **`corridors` 只是坐标读数**: 布局器不自动路由边 / 不选端口; 跨栏边由作者用 `routeOrthogonal` 显式 `via` —— 单条取 `corridor.cx` / `cy`; 同一走廊多条边交给 `routeCorridor`(见下节)按 `corridor.rect` 自动分 lane, 配方见 `recipes.md` §15。

### 高层声明式封装 `buildPanelsScene`（`@watert/svg-infovis/patterns`，0.4.0 起公开）

想少写 plan→Scene 胶水时直接用它（Spec → `{ scene, options, plan }`）；`templates/panels.ts` 就是可跑示例。Spec 形状：

```ts
buildPanelsScene(spec: PanelsSceneSpec): BuiltDiagram<PanelsPlan>
// DiagramChrome & {
//   panels: { id; label?; frame?: 'declared'; columns: { id?; width? }[];
//             rows: { id?; cards: { id; col; label; sub?; tone?; variant?; minW?; minH? }[] }[] }[];
//   margin? / panelPad? / panelGap? / colGap? / rowGap? / minCardW? / minCardH?   // 缺省 PANELS_DEFAULTS
//   innerEdges?: { id; from; to; fromPort: Side | PortRef; toPort: Side | PortRef; via?; label?; tone?; dash? }[];
//   crossEdges?: { corridor: { scope: 'panel' | 'column'; panel?; from; to }; edges: CorridorEdgeSpec[] }[];
//   nodeStyles? / groupStyles? / edgeStyles?; fit?
// }
```

- 映射：cards→`SceneNode`、frames→`SceneGroup`（`label` 取面板声明文案、`labelRect`/`members` 取 plan）、chrome→`SceneText`、`innerEdges`→`routeOrthogonal`（显式端口 / `via`）、`crossEdges`→按目标 corridor 分组喂 `routeCorridor`；只映射**不猜拓扑**，样式覆盖表优先进 `options`，`built.plan` 原样返回供二次叠加（自定义边 / 旁注 / 覆写样式）。
- 跨栏边仍受下节「只用于紧邻走廊的内侧列」约束；节点语义槽缺省 outline / slate，合法 `Tone` 见 `QUICKREF.md` 主题色速查（`slate` / `blue` / `emerald` / `amber` / `rose` / `violet` / `teal`）。

### 卡片墙交付自检(读本节 + `templates/panels.ts` 就够)

`layoutPanels` 排完只是**几何**; 交付前过一遍这几条(与 `QUICKREF.md`「交付前验收」同一条底线, 这里只列卡片墙特有的是非):

1. **先看读数再出图**: `svginfo inspect <scene.ts> --fit --showcase --metrics`(仓内 `bun run scripts/inspect.ts <scene.ts> --fit --showcase --metrics`)。超预算由 `layoutPanels` 返回 `{ ok:false }` 结构化诊断(`panel_width_over_budget` / `panel_chrome_over_budget`, 点名卡 / 面板 / 栏 + 超出 px) —— 直接 throw 或按 `supportedFixes` 收文案, 别截断、别手算。交付出口是 `svginfo run <scene.ts>`(仓外场景 `export scene + options` 走 fail-closed `exportScene`; 过了 stderr 打 `level=… pass=true draft=false`, 不过 exit 1 只给草稿图)。
2. **声明框接线**: `frame:'declared'` 的面板 → `SceneGroup { frame:'declared', rect: plan.frames[id], label: 文案, labelRect: plan.panels[i].labelRect, contains: plan.panels[i].members }`; ⚠ `labelRect` 是 `Rect | null`(不是标题字符串, 别传给 `SceneGroup.label`)。读数板里声明框的「成员并集」按 `contains` 成员的 rect 取, 不是 frame 自身。
3. **双面板 × N 行 = N 条 `mixed_cluster_row` warning**: 左右两面板**并排**跨同样几层, density 会在**每个水平层**报 1 条(3 行 = 3 条)。它是 **warning, 不进 fail-closed**(不改退出码); 设计确认后当**版式白名单**写进文件头即可 —— 先例 `templates/panels.ts` 与 `examples/gallery/infographic-panels.ts`(判据 `test/panels-layout.test.ts` / `test/route-corridor.test.ts` 钉死只剩这几条)。别为消 warning 拆版式。
4. **短水平走廊的标签是观感权衡**: `colGap` 窄(如 70px)时 4 字中文标签遮罩(~60px)会吃掉横线大半 —— 门禁全绿也不管(标签遮罩不进净空门禁)。可把标签缩到 2–3 字, 或把走廊余量让给 `colGap` / `panelGap`。
5. **纵横比不是门禁**: `QUICKREF.md` 的 1.4–1.85 建议面向横向全景图; 双面板 × 多行纵向主链天然偏近方形(~1.1), 别为凑比例拉白边。

## 多边跨栏走廊 `routeCorridor`(契约与读数)

`routeCorridor` 从根入口 `@watert/svg-infovis` 导出(barrel 同导出): **只下沉确定性几何样板, 不猜拓扑; ⚠ 只用于紧邻走廊的内侧列卡片互联** —— 外侧列卡片出线会穿透内侧列卡片, 按实际端口 y 做前置校验命中即返回 `corridor_edge_blocked`(点名 edge / card / blockers); 外侧列跨栏需显式走顶部 / 底部外绕(`routeOrthogonal` 的 `via`)或调整卡片列位。作者仍显式声明每条跨栏边与目标走廊(来自 `plan.corridors`), 函数不自动选走廊 / 不猜谁连谁 / 不自动避障。

```ts
const gap = plan.corridors.find((c) => c.scope === 'panel' && c.from === 'left' && c.to === 'right')!;
const r = routeCorridor({
  corridor: gap,                       // 只接受竖向走廊(scope 'panel' | 'column'); row 走廊当场抛
  cards: plan.cards,                   // 来自 layoutPanels 的 plan.cards
  edges: [                             // 作者显式声明(顺序即 routes 顺序)
    { id: 'e1', from: 'a0', to: 'b1', label: '杯测排单', tone: 'amber' },
    { id: 'e2', from: 'a1', to: 'b0', label: '开放预订' },
    { id: 'e3', from: 'a2', to: 'b2', label: '空罐回收' },
  ],
  level: 'showcase',                   // 标签净空口径(缺省 showcase)
});
if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join('\n'));
for (const route of r.plan.routes) {
  edges.push({ id: route.id, from: route.from, to: route.to, points: route.points, tone: route.tone });
}
labels.push(...r.plan.labels);         // 已按 edgeLabel / labelBoxSize 口径落位, 可直接进 scene.labels
```

入参 `CorridorRouteSpec`:

| 字段 | 必填 | 语义 |
|---|---|---|
| `corridor` | ✅ | 目标走廊(`PanelCorridor`, 来自 `plan.corridors`; 只接受 `scope: 'panel' | 'column'` 的竖向走廊) |
| `cards` | ✅ | 卡片矩形表(`plan.cards`); `from` / `to` 必须是走廊两侧的卡片, 压进走廊或同侧当场抛 |
| `edges` | ✅ | 作者显式声明的跨栏边 `{ id, from, to, label?, tone?, dash? }`; `id` 唯一, 顺序即返回顺序 |
| `level` | | 审计档位(决定标签净空口径), 缺省 `'showcase'` |

确定性处理(同输入必得同输出):

- **同行直连**: 两端端口 y 对齐 → 0 折弯直线, 不占 lane。
- **跨行分 lane**: 按 `LANE_STEP_MIN`(15px, 从 `knives/lanes` 引用)在 `corridor.rect` 内分配独立竖向 lane; 按 `(from 端口 y, to 端口 y, id)` 升序从左到右排布, 减少交叉; 两侧留安全边距(≥ `LANE_STEP_MIN / 2`, 且 ≥ 标签遮罩半高)。
- **共享端行错开 `t`**: 同一端行 y(含不同卡片)的端口按 edge id 码点序居中摊开, 相邻偏移差 `LANE_STEP_MIN`; 同一条边两端在同一行时共用偏移(保持直线)。横段不再共线 → 消除 `edge_overlap`。
- **标签落位**: 复用 `edgeLabel` / `labelBoxSize` 同一份口径。竖线段上的标签**显式旋转 -90°**(`labelAngle` 对竖线的归一化口径), 遮罩横向占位从"文案宽"缩成"遮罩高"(≈14.8px), 不压两侧面板竖框线; 直线边标签横排落走廊中轴。⚠ `edgeLabel` 缺省落位是折线中点 + 横排, 竖线段上直接用它会让遮罩横跨走廊、压断框线。竖段标签默认落中点; 与同走廊其它标签框(直线标签 / 其它竖段标签, 真实框 + `labelClearance` 净空)冲突时在竖段内避让到上/下空段中心(确定性, 不跑出竖段 / 不压框线), 整段放不下返回 `corridor_label_blocked`。
- **内侧列前置校验**: 源 / 目标卡片不在紧邻走廊的内侧列(水平出线带被其它卡挡住) → `corridor_edge_blocked`(点名 edge / card / blockers), fail-closed 不吐 plan。
- **空间不足 fail-closed**: 返回 `{ ok:false, plan:null, diagnostics }`, 不静默硬塞。

返回 `CorridorRouteResult`:

- 失败 → `{ ok:false, plan:null, diagnostics: CorridorDiagnostic[] }`: 诊断码 `corridor_lane_overflow`(走廊宽装不下 N 条 lane) / `corridor_label_overflow`(带标签后走廊宽 / 直线标签遮罩宽不够) / `corridor_port_overflow`(共享端行端口在卡片面上装不下) / `corridor_route_infeasible`(折点列不可行) / `corridor_edge_blocked`(源 / 目标卡片不在紧邻走廊的内侧列, 水平出线带会穿同侧别的卡; 带 `blockers`) / `corridor_label_blocked`(竖段标签避让后整段仍放不下); 每条带 `corridor / edge? / card? / blockers? / needed / available / suggestedGap? / supportedFixes`, 提示调大 `panelGap`(面板走廊)/ `rowGap` 或 `colGap`(栏间走廊)。
- 成功 → `{ ok:true, plan: CorridorPlan, diagnostics: [] }`:

| `plan` 字段 | 是什么 |
|---|---|
| `corridor` | 原样回吐的目标走廊 |
| `routes` | `CorridorRoute[]`(与入参 `edges` 同序): `{ id, from, to, points, bends, straight, lane, fromT, toT, fromSide, toSide, label?, tone?, dash? }` |
| `labels` | `SceneLabel[]`(与带 `label` 的边同序), 可直接 `labels.push(...plan.labels)` |
| `lanes` | 分配到的竖向 lane x(升序; 只含跨行边) |
| `inset` / `laneSpacing` / `laneStep` | 两侧安全边距 / 相邻 lane 实际最小间距 / 最小间距常量(`LANE_STEP_MIN`) |

⚠ `routeCorridor` 只保证 lane 间距与标签不压框线; 它**不做自动避障** —— 非贴走廊的外侧列卡片出线会穿同排卡片, 由前置校验直接返回 `corridor_edge_blocked`; 竖段标签与同走廊其它标签相撞时在竖段内确定避让, 整段放不下返回 `corridor_label_blocked`; 其余版式冲突由作者换边 / 换行 / 调 `panelGap` 解决。
