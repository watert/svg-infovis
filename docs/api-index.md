---
name: api-index
description: "svg-infovis 的 6 个公共入口与函数地图: 每个入口放什么、何时用, `.` 主 barrel 按领域列出主要导出与契约。签名细节仍以源码为单一来源"
tags: [svg-infovis, api, exports, reference]
date: 2026-12-24T12:00:00+08:00
---

# API 索引(按 6 个公共入口分组)

公共面以 `package.json` 的 `exports` 为**唯一权威**, 现收口为 **6 个硬边界入口**: `.` · `./patterns` · `./blocks` · `./icons/lucide` · `./geometry` · `./package.json`。原 53 条业务子路径不再逐个承诺, 旧路径不再解析。

从包名引: `import { nodeFit, routeOrthogonal, exportScene } from '@watert/svg-infovis'`; 仓内开发也可相对路径引 `./src/...`。签名细节与判据以**源码为单一来源**, 本表只做"什么在哪个入口 / 哪个领域"的地图。想要一眼版(只看 6 个入口)去 `../README.md`。

## 6 入口地图

| 入口 | 放什么 | 含 `node:fs` / optional 依赖 | 何时用 |
|---|---|---|---|
| `.` | 主 barrel: 描述符与序列化 / 主题 / 守卫 / 几何 / 形状与排版件 / 刀刃(路由·布局·审计) / `scene` 与 `export` / `isMainModule` | 否(浏览器安全) | **绝大多数消费方**直接从这里引 |
| `./patterns` | 高层声明式场景 Builder / 插画组装(0.4.0 起公开; 不进 barrel, 预留未来整块迁出伴生包; 路线见 `../visual-patterns-roadmap.md`): 11 个场景 Builder(`buildPanelsScene` / `buildValueChainScene` / `buildTrapezoidScene` / `buildHouseScene` / `buildConcentricScene` / `buildFlywheelScene` / `buildStaircaseScene` / `buildQuadrantScene` / `buildSequenceScene` / `buildLayeredScene` / `buildLifecycleScene`) + `embedIllustration` / `buildIllustrationScene` | 否(浏览器安全, 纯几何拼装) | 用声明式 Spec 组装整图 / 拼具象隐喻插画资产时 |
| `./blocks` | 带数值语义的组合块: `progressBlock` / `stackedBarBlock` / `pictogramShape`(+ `pictogramFit`) | 否 | 进度条 / 堆叠条 / 图标阵列; 刻意不进 barrel |
| `./icons/lucide` | 图标素材读盘(`iconAsset` / `iconNames` / `findIcon` / `iconAssets` / `iconFromSvg` / `iconFromFile`) | **是**(唯一含 `node:fs`; optional 依赖 `lucide-static`) | 需要图标素材时; 与浏览器入口隔离 |
| `./geometry` | 纯几何原语聚合(原 10 条 `geometry/*`): 向量 / 圆角路径 / 谓词 / 行块与行内标记 / 端口与盒 / 格子 / 摆放 | 否 | 只要纯几何、不要形状与审计侧时 |
| `./package.json` | 包元信息(npm 惯例) | — | 读版本 / 元信息 |

## `.` 主 barrel — 按领域分组

主 barrel 浏览器安全、零 `node:fs`, 覆盖以下各领域; 其中几何原语也可经 `./geometry` 单独引。

### 描述符 / 序列化 / 主题 / 守卫 / 运行时

- **descriptor** — 纯数据描述符: `path` / `circle` / `rect` / `text` / `richText` / `group` / `svg` / `pattern` / `defs` / `embed` 构造器; 声明式动效 `animate()` → SMIL `<animate>` / `<animateTransform>`、`style()` → 内嵌样式表; 缓动词表 `EASING_SPLINES` 全仓唯一(名字写错当场抛)
- **serialize** — `toSVG` / `serialize`: descriptor → SVG 字符串(唯一字符串出口, 属性键 codepoint 序)
- **theme** — `THEMES`(7 tone × light / dark / paper × outline / tint / solid)、`TONES`、`TonePalette`(含线专用可选槽 `edge`)、`toneStyle` / `groupToneStyle` / `canvasLayer`; 未给 `tone` 的组框与版式线走 `groupStroke` / `groupText`
- **guard** — `ShapeInputError` / `resolveKnobs` 等入参守卫(把 NaN / 越界值拦在源头)
- **runtime** — `isMainModule(import.meta.url)`: 可移植的"这个模块是入口吗"判定(原 `./runtime` 已并入 barrel)

### 几何原语(也可从 `./geometry` 引)

- **vec** — 向量 / 矩形原语与 `mid` / `round1` / `fmt` / `codepointSort`
- **rounded-path** — 圆角路径逐角解算 + 端点标记 `endpointMarker` / 线端内缩 `trimPolyline`
- **predicates** — 几何谓词(相交 / 净空 / 正交 / 自重叠 / 有限性守卫)
- **text-rows** — 多行文本行块 `rowBlock`(度量与渲染共用)
- **inline-text** — 行内标记解析(`**粗**` / `*斜*` / `~~删~~` / `[字]{accent}`; `parseTextRuns` / `plainText` / `INLINE_STYLE`)
- **port** — 面的朝外法线与面上的点(`Side` / `PortRef` / `sideDir` / `portPoint`)
- **box** — 面上的点 / 九点锚 / `bounds` / `placeRect` / `rectFace` / `rectAnchor` / `insetRect`
- **grid** — 均匀格子(格位 / 格心 / 格面 / 缝中线)
- **pack** — 行 / 列摆放(`packRow` / `packCol`; `gap` 是缝、`pitch` 是节距, 二选一)
- **place** — 锚点糖面(`rightOf` / `leftOf` / `below` / `above` / `centeredOn`)

### 形状与排版件(props → descriptor)

- **node** — 三形态节点(`nodeShape` / `nodeGeometry` / `nodePortPoint`, `rect` / `diamond` / `cylinder`)
- **edge** — 边装配 + `edgeLabel` / `labelBoxSize` / `edgePairShape`
- **group** — 组框 `groupShape` + 标题盒 `groupLabelRect`
- **text** — 文本 / 标签遮罩 `textShape` / `labelBoxShape` / `labelChip`
- **inline** — 行内标记的**唯一上屏器** `inlineTextRow`(节点标签 / 边标签 / 旁注共用)
- **grid-pattern** — 画布网格底纹 `gridPattern` / `gridLayer`(`line` / `dot`, 不参与 audit)
- **icon** — 图标槽几何 `iconShape` / `iconInkRect` / `iconRect`
- **embed** — 整幅外来 SVG 的嵌套 `<svg>` 渲染 `embedShape`
- **stat** — 大数字块 `statShape` / `statFit`(数字 + 标签 ± delta)
- **badge** — 徽章与列表行 `badgeShape` / `badgeFit` / `listRowShape` / `listRowFit`
- **heading** — 标题梯级与分隔线 `headingShape` / `headingGeometry` / `dividerShape`
- **quadrant** — 象限分区框架(四象限 / 九宫格:`quadrantGeometry` / `quadrantShape`; 版式分区, **不是数据坐标轴**)

### 构建期刀刃(推导 / 布局 / 审计)

- **route** — `routeOrthogonal` / `routeAll` / `laneSlot`(正交路由; `via` 是作者声明, 不是避障)
- **route-pair** — `routePair` / `pairLabels`(成对双线 + 沿线标签)
- **route-cost** — `routeCost` / `compareRouteCost` / `formatRouteCost`(候选折点列代价向量, 读数不是门禁)
- **lanes** — `assignLanes`(共享走廊的腰线批量分配, 旋钮不是门禁)
- **spine** — `spineFanout` / `spineFanin`(分叉 / 汇合共干走线)
- **constraints** — `solveAxis`(一维约束账本 + 最长路)
- **thresholds** — `AuditLevel` / `THRESHOLDS` / `PIERCE_MIN` / `STUB_MIN`(门禁与排序共用的尺子)
- **audit** — `audit`(二十项门禁 + 两档阈值 → `{ pass, metrics, diagnostics }`)、`labelRect` / `groupLabelBox` / `Scene*` 契约类型
- **measure** — `measureText`(无浏览器文本估宽)
- **fit** — `nodeFit` / `cardFit` / `textFit` / `placeText` / `placeCard` / `textNote` 盒反算与落位, `wrapToWidth` / `fitCardText` 显式 opt-in 折行与预算
- **panels** — `layoutPanels(PanelsSpec)` 多栏卡片墙布局(只排盒与框, 不自动路由边; 返回 `{ ok, plan | diagnostics }`, `plan` 含 `cards / frames / panels / columns / rows / corridors`; 可选 `chrome` 声明式页眉 / 页脚; 缺省 `PANELS_DEFAULTS`)
- **corridor** — `routeCorridor(CorridorRouteSpec)` 多边跨栏走廊路由(显式边 + 目标 corridor → lane / 端口 `t` / 标签落位; 只用于紧邻走廊的内侧列卡片互联)
- **codes** — `DIAGNOSTIC_CODES` / `AUDIT_CODES` / `CLUSTER_CODES` / `DENSITY_CODES`(诊断码注册表单一来源)
- **density** — `density` / `clusterDensity` / `clusterCorridor`(密度 / 长边 / 混组层警示, 全 warning)
- **describe** — `describeScene`(场景读数板: 几何 × 判决 join, 不新增判据)
- **nudge** — `align` / `distribute` / `snap`(对齐 / 等距 / 吸附; 只动坐标不动拓扑)
- **cluster** — `clusterAudit`(组语义 membership 声明制 + 自洽四条门禁)

### scene / export

- **scene** — `createScene` / `deriveGroupRect` / `fitGroupFrames` / `sceneStatus` / `assertFreshForExport` / `decisionDigest` / `SceneStaleError`(scene 构造 / 组框派生 / 缓存新鲜度)
- **export** — `tryExport`(迭代回路, 永不抛) / `exportScene`(fail-closed 交付) / `sceneChildren`(渲染面 = 审计面) / `toSceneSVG` / `contentBounds` / `fitScene` / `translateScene` / `ExportBlockedError`

### 图标解析与外来素材

- **icons/svg-parse** — `parseIconSvg` / `primsBounds`(窄解析器, 七原语, 零 transform)
- **icons/path-data** — `parsePathData` / `mapPathData`(`path` 的 `d` 逐坐标改写)
- **embed/svg-asset** — `embedAsset`(整幅 SVG → 素材: fail-closed 消毒 + id 命名空间化)

> ⚠ 想读盘取图标素材(`iconAsset` / `findIcon` 等)请走独立入口 `./icons/lucide` —— 它含 `node:fs`, 刻意不在主 barrel。

## `./patterns` — 高层声明式场景 Builder + 插画组装(独立聚合入口, **不进 barrel**)

所有 Builder 共享 `BuiltDiagram<TPlan> = { scene, options, plan }` 契约；路线与后续期次见 `../visual-patterns-roadmap.md`。

- **契约**: `BuiltDiagram<TPlan>` · `DiagramChrome`(`title?` / `sub?` / `footer?` / `theme?` / `maxWidth?` / `level?`) · `PATTERNS_DEFAULTS`
- **卡片墙 Builder**: `buildPanelsScene(spec: PanelsSceneSpec): BuiltDiagram<PanelsPlan>` —— `layoutPanels` + `routeCorridor` + `chrome` 的声明式薄封装(面板 / 栏卡 / 组标题 / 内边 / 跨栏边分组 / 样式覆盖); 等价范本 `templates/panels.ts`
- **M1 箭形价值链**: `chevronRowGeometry` / `CHEVRON_LAYOUT` 几何原语 + `buildValueChainScene(spec: ValueChainSceneSpec): BuiltDiagram<ValueChainPlan>`(纯箭形链或下方挂齐列子卡片, 宽走 `nodeFit` 反算); 示例 `examples/gallery/value-chain.ts`
- **M2 梯形叠层 / 神庙支柱(Phase 3, L0 纯增量)**: `buildTrapezoidScene(spec: TrapezoidSceneSpec): BuiltDiagram<TrapezoidPlan>`(`mode: 'pyramid' | 'funnel'` 正反两用等腰梯形叠层, `layers` 层宽按窄/宽端基准线性均分(无比例尺), 文字槽在最窄截面内缩区, `callouts` 右侧自动折行 + 正交同色引线; 几何辅助 `trapezoidPoints` / 常量 `TRAPEZOID_DEFAULTS`) 与 `buildHouseScene(spec: HouseSceneSpec): BuiltDiagram<HousePlan>`(`roof` 三角/梯形屋顶 + `pillars` 等宽 `nodeFit` 柱列(支持 `items`) + 可选 `base` 实色底座; 常量 `HOUSE_DEFAULTS`); 示例 `examples/gallery/trapezoid-pyramid.ts` · `trapezoid-funnel.ts` · `house.ts`
- **M3 同心圆与闭环飞轮(Phase 3, L0 纯增量)**: `buildConcentricScene(spec: ConcentricSceneSpec): BuiltDiagram<ConcentricPlan>`(`rings[0]` 为核心圆, 外圈环带文字走两侧中径引线标注栈, `labelSide?: 'both' | 'right'`) 与 `buildFlywheelScene(spec: FlywheelSceneSpec): BuiltDiagram<FlywheelPlan>`(3..10 段顺时针一体箭头弧段 + 可选中心 `center` hub 圆, 缺省 `labelLayout: 'orbit'` 沿各段中角朝外环绕排字(文字恒水平, 外径锚点短径向引线不交叉不穿字), 可选 `'columns'` 切回左右标注栈); 纯几何辅助 `polarPoint` / `annulusPath` / `arcSegmentPath`, 常量 `CONCENTRIC_DEFAULTS` / `FLYWHEEL_DEFAULTS`; 示例 `examples/gallery/concentric-rings.ts` · `flywheel.ts`
- **M4 阶梯演进(Phase 3, L0 纯增量)**: `buildStaircaseScene(spec: StaircaseSceneSpec): BuiltDiagram<StaircasePlan>`(`steps` 共基线逐级抬升无缝台阶 + 台阶面 `badge`/`label`/`sub` 与上方折行 `card` 卡, `direction?: 'up-right' | 'up-left'`, `showArrow` 独立走廊斜向引导箭头; 常量 `STAIRCASE_DEFAULTS`); 示例 `examples/gallery/staircase.ts`
- **四象限 Builder 收口(Phase 3, L0 纯增量)**: `buildQuadrantScene(spec: QuadrantSceneSpec): BuiltDiagram<QuadrantPlan>`(`cols`/`rows` 与扁平 row-major 或二维 `cells`(`label`/`title` + `items`/`sub`), 格尺寸按内容 `nodeFit` 取 max 反算, 格位走 `quadrantGeometry`, 轴线与极标签由 `quadrantShape` 铺底(2×2 可开 `arrows`, 3×3 禁开中轴箭头同 core 守卫), 格内卡片走 `SceneNode` 进门禁; 常量 `QUADRANT_SCENE_DEFAULTS`); 示例 `examples/gallery/quadrant-builder.ts`
- **存量模板收口(Phase 4, L0 纯增量, 261224 落 main 待发 npm)**: `buildSequenceScene(spec: SequenceSceneSpec): BuiltDiagram<SequencePlan>`(`actors` / `messages` / `activations` 下标闭区间, `maxWidth` 仅显式传时预算, 辅助 `sequenceLifelineStyle`, 常量 `SEQUENCE_DEFAULTS`; 示例 `examples/gallery/sequence-builder.ts`); `buildLayeredScene(spec: LayeredSceneSpec): BuiltDiagram<LayeredPlan>`(`layers` 行声明, `from`/`to` 支持节点或层 id, 端口选面三护栏, `LAYERED_SCENE_DEFAULTS`; `templates/layered.ts` 已委托本 Builder 且产物逐字节不变; 示例 `examples/gallery/layered-builder.ts`); `buildLifecycleScene(spec: LifecycleSceneSpec): BuiltDiagram<LifecyclePlan>`(`bands` / `states` / `transitions`, `via` 绝对折点优先, 图例在 `plan.legendAnchor` 由作者叠加, `lifecycleBandRuleStyle` / `LIFECYCLE_DEFAULTS`; 示例 `examples/gallery/lifecycle-builder.ts`)。前两者与模板同输入不带 chrome 时 `scene` 与导出 SVG 逐字节一致(单测钉住)。
- **插画资产包协议**: `embedIllustration(svgText, meta, { rect, idPrefix?, palette? })`(无字静态 SVG + `meta.json`: `embedAsset` fail-closed 守卫 / 禁 `<text>`/`<tspan>` / viewBox 对账 / `paletteSlots` 字面替换 / `xMidYMid meet` 锚点与槽位坐标投影) 与 `buildIllustrationScene(svgText, meta, { title?, callouts?, footer?, ... })`; 种子资产 `assets/illustrations/{iceberg,balance-scale,puzzle-2x2,butterfly-compare}/{<name>.svg,.meta.json,.guide.md}`(后两张 261224 Phase 3 增补); 示例 `examples/gallery/illustration-kit.ts` · `illustration-puzzle.ts` · `illustration-butterfly.ts`

## `./blocks` — 带数值语义的组合块(独立入口, **不进 barrel**)

判据是"几何里有没有一个比例 / 计数": 只收"一个数值 → 一段几何"的组件, 契约 `{ shape, bounds }`(块能被 `pack` / `place` 当盒摆)。版式纪律与动笔前的四问见 `../blocks/README.md`。

- `progressBlock` — 单值进度条(`ratio` 由作者算好, kernel 不归一化)
- `stackedBarBlock` — 100% 堆叠条(合计 > 1 当场抛)
- `pictogramShape` / `pictogramFit` — 图标阵列(`k / N` 的 ISOTYPE 排布)

## `./geometry` — 纯几何原语(合并原 10 条 `geometry/*`)

只收纯函数几何原语, 按域列出同上文「几何原语」一节: 向量(`vec`) · 圆角路径(`rounded-path`) · 几何谓词(`predicates`) · 行块(`text-rows`) · 行内标记解析(`inline-text`) · 端口(`port`) · 盒(`box`) · 均匀格子(`grid`) · 行 / 列摆放(`pack`) · 锚点摆放(`place`)。主 barrel 也导出其中大部分; 只要纯几何、不想连带形状与审计侧时引本入口。

## `./icons/lucide` — 图标素材读盘(唯一 `node:fs` 入口)

- `iconAsset` / `iconAssets` — 读单个 / 多个图标素材(optional 依赖 `lucide-static`, lazy 单图标读盘)
- `findIcon` / `iconNames` — 按概念找名(读包内 `tags.json`) / 枚举图标名
- `iconFromSvg` / `iconFromFile` — 从 SVG 文本 / 文件构造素材

⚠ 含 `node:fs` 且依赖 optional `lucide-static`, 与浏览器入口隔离; 唯一例外, 不进 barrel。

## `./package.json`

npm 惯例入口, 读包版本 / 元信息。

---

模板层(`templates/{sequence,layered,lifecycle,panels}.ts`)**不在 `exports` 里** —— 仓内按路径引入, 边界宪章与字段表见 `../templates/README.md`。

## 相关

- 公共入口承诺面、变更分级与破坏性改动四步 → `internals/public-api.md`
- 消费侧须知(运行时 / 模块解析 / 可选依赖 / CLI)→ `consuming.md`
- 画图起手与缺省值 → `../QUICKREF.md`
