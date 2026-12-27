---
name: svg-infovis-styling
description: "svg-infovis 的样式字段表与高频签名: nodeStyles / edgeStyles / groupStyles 三张独立覆盖表的逐字段缺省值与坑注, 加 headingShape / textNote / edgeLabel / groupShape 四个入口。写单点例外或拿不准字段该写哪张表时读"
tags: [svg-infovis, styling, overrides, api, reference]
date: 2026-12-01T18:40:00+08:00
---

# 样式字段与常用签名

> **角色写进 `Scene`, 例外写进覆盖表** —— 这条判据在 [`../QUICKREF.md`](../QUICKREF.md) 的「语义槽怎么选」; 本文只答「例外具体能写哪些字段、缺省是多少」。
> `Scene` 的逐字段契约在 [`contract.md`](./contract.md); 签名的唯一来源仍是源码 / 包内 `.d.ts`。

## 出口覆盖表:三张独立字段表

`ExportOptions` 的三个字段, **key = scene 里的 id**, 优先级最高(压过 `tone`/`variant` 推出的那套)。⚠ 写进 `Scene`、或喂到 `exportScene` 第二个参数以外的地方,**不报错也不生效** —— bun 不做类型检查, 产物只是悄悄退回主题缺省(只有 `tsc` 报 `TS2353`; 栽过两次, 记在 [`pitfalls.md`](./pitfalls.md))。**三张表各管一摊, 别混成一张字段并集**: 同名字段(`radius` 三处都有)缺省值并不相同。

**`nodeStyles`** —— 值类型 `Omit<NodeProps, 'x' | 'y' | 'w' | 'h'>`

| 字段 | 缺省 | 备注 |
|---|---|---|
| `label` · `sub` | — | 主 / 次标签; **都认 `\n`**(逐行画, 行块对盒心对称) |
| `radius` | **10** | 圆角 |
| `shape` | **`rect`** | `rect` / `diamond` / `cylinder`;**几何 bbox 恒等于 `rect`**(三形态都顶满盒子) |
| `capRadius` | 盒高 × **1/8** | 圆柱盖高(椭圆半轴), 上限 `h/2` —— 被钳制时 `NodeGeometry.capClamped` 为 true |
| `weight` | **600** | **卡片正文要给 400**, 且必须与 `cardFit().weight` 同源(400 / 600 的估宽差 **3%**) |
| `align` · `padX` | `center` · **0** | 左对齐时 x = `rect.x + padX`;几何层**不预扣呼吸位**(那是门禁的事) |
| `fontSize` | **13** | 与 `nodeFit` / `nodeShape` 共用 `NODE_TEXT_LAYOUT.fontSize` |
| `icon` | — | 三种 `placement`: `'above'`(缺省, 盒外正上方 `32/12`, 色值缺省 `theme.edge`, 不进净空门禁) / `'inline-left'`(盒内左侧垂直居中 `16/8`, 仅 `rect`, 缺省继承节点文字色 `st.text`) / `'inside-top'`(盒内置顶水平居中 `20/6`, 仅 `rect`, 缺省继承 `st.text`); 盒内模式已纳入 `nodeFit` / `label_fit` / `iconInkRect = node.rect` 保护 |
| `tone` | `slate` | 7 档语义槽 |
| `variant` | `outline` | `outline` 描边 / `tint` 浅色强调底 / `solid` 实色底 |
| `fill` · `stroke` · `textColor` · `strokeWidth` · `dash` | 走 tone + variant | 单点例外 |
| `opacity` | **1** | ghost 淡化(1 时不输出属性) |
| `struck` | `false` | 红 X 压在文字**之后**(连字一起划掉); 叉不进净空审计 |
| `theme` | `THEMES.light` | 一般由出口统一给, 别逐节点写 |

⚠ **`variant: 'tint'` 的描边取 `tones[tone].solidBorder`, 不是 `border`** —— `toneStyle()` 里 `border` 是给白底 `outline` 用的浅色, 压不住 tint 底, 所以 tint 描边借深一档的 `solidBorder`。以 `slate` 为例: tint 描边是 light `#334155` / dark `#64748b` / paper `#1f2937`(不是主题色表那列 `border` 的 `#94a3b8` / `#475569` / `#111827`); 取色统一走 `toneStyle(theme, tone, variant)`, 别自己拼。
⚠ **节点次标签 `sub` 的透明度按 variant 分档**: `outline` / `tint` 仍带 `opacity: 0.72` 淡化; **`solid` 档不降透明度**(与主标签同用 `solidText`, 层级靠字号 −2 与字重 400 守) —— 深底白字(blue 等)与 `amber` 浅底深字都不被 0.72 压低对比度。

**`edgeStyles`** —— 值类型 `Omit<EdgeProps, 'points'>`

| 字段 | 缺省 | 备注 |
|---|---|---|
| `radius` | **10** | 折点圆角。出口取 `edgeRadius ?? 10`(`src/export.ts`); 直调 `edgeGeometry` 缺省 8 |
| `start` | **`none`** | 起点标记 |
| `end` | **`arrow-triangle`** | ⚠ 画**基准线 / 泳道线 / 分隔线**必须显式 `none`, 否则右端长出一个三角 |
| `markerSize` | **7** | 端点标记尺寸 |
| `width` | **1.5** | 线宽 |
| `color` | 主题 `edge`(带 `tone` 则取 `tones[tone].edge ?? tones[tone].border`) | 单点例外(precise 红 / 违规色) |
| `dash` | — | 虚线 |
| `tone` | — | 语义槽: 带 `tone` 的边取该族**线专用槽** `edge`(light/dark 500 档, paper 同 border; 不再借浅色盒描边 `border` 当线色, 旧主题缺 `edge` 才回退 `border`)。`SceneEdge.tone` 才是作者该写的那一位, 这张表只是逃生口 |
| `theme` | `THEMES.light` | |

**`groupStyles`** —— 值类型 `Omit<GroupProps, 'x' | 'y' | 'w' | 'h'>`

| 字段 | 缺省 | 备注 |
|---|---|---|
| `label` | — | 标题; 位置由 `labelPlacement` / `labelInset` 定 |
| `radius` | **14** | 圆角 |
| `labelPlacement` | **`inner`** | `inner` 框内左上 / `outer` 框**上方外侧**(组内被折线占满时用它) |
| `labelInset` | inner `[14, 18]` · outer `[0, -12]` | 相对**框左上角**; 传了就整体覆盖缺省, 别在调用方各写一份 |
| `fontSize` | **11** | 组框标题字号(退成 kicker 档, 比节点主标签小) |
| `labelWeight` | **600** | 改它会**同步影响** `groupLabelRect` 的宽度估算 |
| `labelFill` | 有 `tone` 走 `tones[tone].text` · 无 `tone` 走 `theme.groupText` | 单点例外 |
| `icon` | — | `GroupIcon`: 标题左端图标(`size` 缺省 **14**, `gap` 缺省 **6**, 描边色缺省继承 `labelFill` / 组文字槽); 与 `label` 同在时渲染并自动纳入 `groupLabelRect` |
| `tone` | —(不给) | **未给** `tone` → 读 `theme.groupStroke` / `theme.groupText`(主题中性组框槽); **显式给** `tone` → 走 `tones[tone].border` / `.text`(保住语义色族)。组框**只取描边与文字**, 不填实底(免得盖住里面的节点) |
| `dash` | **`'2 4'`** | 细虚线(实线给 `'none'`) |
| `strokeWidth` | **1** | 细线宽 |
| `fill` | `none` | 组框不填实底; 单点例外 |
| `stroke` | 无 `tone` 走 `theme.groupStroke` · 有 `tone` 走 `tones[tone].border` | 单点例外 |
| `theme` | `THEMES.light` | |

**组框标题盒别手估** —— `groupLabelRect(p: GroupProps): Rect | null`(没有 `label` 返回 `null`)从根入口 `@watert/svg-infovis` 导出, 与 `groupShape` 共用同一个 `labelAnchor`: `x = 框.x + inset[0]`, `y = baselineY(框.y + inset[1], fontSize, 'central') - fontSize * 0.8`, `w = measureText(label, { fontSize, weight: labelWeight ?? 600 }).width`, `h = fontSize * 1.25`; 缺省 `fontSize` 11 / `labelWeight` 600 / inset 同上表(`inner [14, 18]` · `outer [0, -12]`, 相对框左上角)。若传了 `icon`(`GroupIcon`, 缺省 `size 14, gap 6`), `groupShape` 在标题左端绘制垂直居中图标并把标题右移 `size + gap`, `groupLabelRect` 同步返回 `w = size + gap + textW`、`h = max(fontSize * 1.25, size)`。产出就是 `SceneGroup.labelRect` 该填的那份矩形。

**进 scene 才被审计看见**: 要么把 `groupLabelRect()` 的结果填进 `SceneGroup.labelRect`, 要么直接声明 `labelPlacement` / `labelInset` —— audit 的 `groupLabelBox` 会用同一个 `groupLabelRect` **派生**审计矩形(声明后手写的 `labelRect` 不占优), 渲染与审计逐像素同源。组标题进 `textBlocks` 后: `text_clearance` 拿它跟**每条边**比净空(`labelClearance`: standard 2 / showcase 4; standard warning → showcase error; 组标题没有 `owner` 豁免), `text_overlap` 再查它压节点 / 别的文本 / 非 `noCheck` 组框线(在框内正常, 骑框线才算)。压线修法首选改那条边的腰线(`lane-shift`), 次选改 `labelPlacement`(inner ↔ outer)或 `labelInset` —— 派生标题手改 `labelRect` 不上屏。

## 默认观感与何时覆盖

缺省主题按"纯白画布 + light + showcase"调过; 换宿主或想松一点时按下面覆盖, **别动门禁阈值**:

- **宿主底色非纯白**: 传 `theme: { ...THEMES.light, canvas: '<宿主底色>' }` —— 画布底层默认保留(`canvasLayer`), 别默认透明; 真要透明底自行去掉画布层, 并说明 rsvg / PDF 管线不吃 CSS `background` 的代价。
- **嵌进 HTML / PDF / 文档(宿主管版式)**: 整页标题、副标题、来源脚注、画布底色和外圈留白都不该烘焙进图里 —— 这些归宿主(HTML 标题 / md 图注 / CSS margin)管; SVG 只留图表主体(面板 / 图例 / 坐标 / 标注), 背景透明。裁紧 `viewBox` 时按**实际内容 bbox + 描边外扩**留安全边距: 描边以路径为中心向外伸出一半 `stroke-width`, 贴边裁会把卡片圆角 / 汇总条边框切掉一半; 实测外留 **8px** 稳妥(2px 仍会切底边), 改完重新栅格看四边。
- **想松的卡片**: 显式传 `nodeFit({ padding })`, 别改 `THRESHOLDS`(门禁阈值是判决尺子, 不是版式旋钮)。
- **强调配额**: `solid` 超过一个就该考虑 `tint`; 全图零 `solid` 但有组框时, 写明主角是哪个(组框本身不是主角)。
- **图标卡片**: 独立大图卡走 `placement: 'above'`(24–32px, `ICON_DEFAULTS.size` = 32, 不进净空门禁, 靠 `cardFit` 的 `block` 留位); 紧凑架构 / 信息图卡片优先用 `placement: 'inline-left'`(`16/8`) 或 `'inside-top'`(`20/6`), 图标落在盒内并受 `nodeFit` / `label_fit` 门禁保护。
- **paper 中文**: mono 字体栈缺 CJK, 中文走 fallback(字体栈已知取舍); 要整图统一就换 light / dark 或显式 `fontFamily`。
- **边标签遮罩**: 缺省与 `theme.canvas` 同色(隐形); 落在非画布底(tint 节点 / 深色面板 / 分隔线)上会露一块补丁 —— 这些位置必须显式给 `bg`。
- **组框**: 缺省读 `theme.groupStroke` / `theme.groupText`(中性细虚线 `2 4` / 1px / 11 号 600); 要族色才显式给 `tone`。

## 常用签名(四个高频入口)

四个"写着写着就要查"的入口, 一次给全。完整签名与全部可选字段见 `README.md` 的对应段。

```ts
// 可见页眉(不是无障碍标题 —— 那个是 ExportOptions.title, 见下)
headingShape({ x, y, title: '装配链路', kicker: 'ARCHITECTURE', sub: '15 个节点', align: 'start' })
// 三档层级: kicker 11 / title 22 / sub 13; 行距 HEADING_LAYOUT.rowGap = 4
// y 是**块顶边**(= 首行行盒顶, 真墨迹还要往下 ~0.2em); align: start 左端 / middle 中轴 / end 右端

// 旁注: 算尺寸 → 落位 → 组装, 一步到位
textNote({ id: 'note-1', content: 'GHOST\n(已废弃)', at: { x: 550, y: 660 }, anchor: 'start', owner: { kind: 'edge', id: 'e3' } })
// 缺省 fontSize 11 / weight 400 / anchor 'middle'; rect 由 textFit 反算(逐行量宽 + 行块并集)
// owner 只做两件事: 声明归属 + 收窄豁免面(只豁免 text_clearance 里命中那条边的那一条)

// 边标签: 落位不传就取折线长度中点 + dy 法线偏移
edgeLabel(edge, '过审 才往下走', { dy: -10 })              // 缺省落位
edgeLabel(edge, '竖着读', { rotate: labelAngle(edge.points) })  // 沿线旋转
edgeLabel(edge, '横着读', { at: { x, y }, rotate: 0 })        // 中文横排: at 自己按旁侧算

// 组框标题: 两种 placement, inset 相对框左上角
groupShape({ x, y, w, h, label: '接入层', labelPlacement: 'outer', labelInset: [0, -18] })
```

- **`edgeLabel` 落位**: 锚点是**折线长度中点所在段**的 `at`(盒心), 再沿该段法线 `perpL(dir) = (-dir.y, dir.x)` 平移 `dy`(缺省 0)。**竖直段不自带左右让位**: 中点落在竖线上时盒心就压在最中(缺省不旋转, 横排字) —— 向下走的段 `dy > 0` 偏左 / `dy < 0` 偏右, 向上走的段反过来; 要贴一侧就给 `dy` 或显式 `at`, 沿线竖读给 `rotate: labelAngle(edge.points)`(竖线一律归一到 -90°)。
- **遮罩**: `bg` 不写时出口落 `theme.canvas`(与画布同色 = 隐形, 只负责切断穿过的线); 要徽章观感才显式给 `bg`, 文字色缺省有 `tone` 走 `tones[tone].text` / 否则 `theme.label`。

⚠ `ExportOptions.title` **不是可见标题**: 它只写进 `<title>`(无障碍 / 悬停提示), 图上看不见。要页眉用 `headingShape`。
