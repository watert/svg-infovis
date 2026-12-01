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
| `icon` | — | 画在盒**正上方**, **不进任何净空门禁**(要让开距离靠 `cardFit` 的 `block` 留位) |
| `tone` | `slate` | 7 档语义槽 |
| `variant` | `outline` | `outline` 描边 / `tint` 浅色强调底 / `solid` 实色底 |
| `fill` · `stroke` · `textColor` · `strokeWidth` · `dash` | 走 tone + variant | 单点例外 |
| `opacity` | **1** | ghost 淡化(1 时不输出属性) |
| `struck` | `false` | 红 X 压在文字**之后**(连字一起划掉); 叉不进净空审计 |
| `theme` | `THEMES.light` | 一般由出口统一给, 别逐节点写 |

**`edgeStyles`** —— 值类型 `Omit<EdgeProps, 'points'>`

| 字段 | 缺省 | 备注 |
|---|---|---|
| `radius` | **8** | 折点圆角 |
| `start` | **`none`** | 起点标记 |
| `end` | **`arrow-triangle`** | ⚠ 画**基准线 / 泳道线 / 分隔线**必须显式 `none`, 否则右端长出一个三角 |
| `markerSize` | **7** | 端点标记尺寸 |
| `width` | **1.5** | 线宽 |
| `color` | 主题 `edge`(带 `tone` 则取 `tones[tone].border`) | 单点例外(precise 红 / 违规色) |
| `dash` | — | 虚线 |
| `tone` | — | 语义槽(`SceneEdge.tone` 才是作者该写的那一位, 这张表只是逃生口) |
| `theme` | `THEMES.light` | |

**`groupStyles`** —— 值类型 `Omit<GroupProps, 'x' | 'y' | 'w' | 'h'>`

| 字段 | 缺省 | 备注 |
|---|---|---|
| `label` | — | 标题; 位置由 `labelPlacement` / `labelInset` 定 |
| `radius` | **14** | 圆角 |
| `labelPlacement` | **`inner`** | `inner` 框内左上 / `outer` 框**上方外侧**(组内被折线占满时用它) |
| `labelInset` | inner `[14, 18]` · outer `[0, -12]` | 相对**框左上角**; 传了就整体覆盖缺省, 别在调用方各写一份 |
| `fontSize` | **12** | 组框标题字号(比节点主标签小一档) |
| `labelWeight` | **600** | 改它会**同步影响** `groupLabelRect` 的宽度估算 |
| `labelFill` | 走 `tone` 的文字色 | 单点例外 |
| `tone` | `slate` | 组框**只取描边与文字**, 不填实底(免得盖住里面的节点) |
| `stroke` · `fill` · `dash` · `strokeWidth` | 走 tone | 单点例外 |
| `theme` | `THEMES.light` | |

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

⚠ `ExportOptions.title` **不是可见标题**: 它只写进 `<title>`(无障碍 / 悬停提示), 图上看不见。要页眉用 `headingShape`。
