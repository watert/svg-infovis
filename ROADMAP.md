---
name: svg-infovis-roadmap
description: "svg-infovis 的立项依据、当前能力与后续方向"
tags: [svg-infovis, roadmap]
date: 2026-09-26T21:30:00+08:00
---

# ROADMAP

> 🕒 更新 261224: `./patterns` Phase 3(M2 梯形/神庙 · M3 同心圆/飞轮 · M4 阶梯 · quadrant Builder · 2 张新插画资产)与 README/主图焕新与飞轮 orbit 缺省已随 0.4.1 发 npm; 契约归属 ①②③ 与 Phase 4 templates Builder 收口落 main(待随下一版 npm 发布) · 早前: 0.4.0 收口(exports 54→6 / `./patterns` Phase 1 / 美学升级 / issue #2–#8)
> 261205: 补记 10–12 月增量(此前只活在 git log 里) · 门禁 ⑳ `loose_end` 落地(issue #1) ·
> 无障碍语义层收进内核 · 修掉三处过期口径(「发布还没发生」/ skill refs 只列四项 / 动画 ⓪ 的文档欠账其实早已补齐)

## 立项依据

- 独立、零运行时依赖是刻意的前提; 为发布 npm 包补了一档 `dist/` 构建(260926), 但它是派生产物、gitignored —— 版本库里仍不囤构建产物, 大目录云同步环境不会与版本库抢成旧内容。
- 立项实测: 8 张真实 Mermaid 结构图上, 纯几何门禁只喊 3 声(召回 ≈ 21%), 而肉眼每图 1–2 处想改(分层被排成阶梯 / 组内空白 41–80% / 长边横扫)。结论: 疼在**意图表达与排布旋钮**, 不在像素精度 —— 需要一个"零运行时依赖、字节确定、排布归作者"的 diagramming 几何内核, 门禁 fail-closed、旋钮显式。

## 当前能力(v0.1 · v0.2 排版层)

- **geometry**: 向量 / 圆角路径解算 / 几何谓词 / 行块堆法 / box·grid·pack·place 版式原语(`place` 是 260925 补的"盒摆到另一个盒某侧", 与 `pack` 并列 —— pack 管一列 / 一行, place 管两个盒的关系)
- **knives**: 正交路由(`via` 声明、腰线分配)、门禁审计(二十项 + 密度四项警示)、fit 盒反算、describe 读数板、nudge 微调、cluster 组语义、一维约束账本
- **shapes / serialize / theme**: 三形态节点、标签遮罩几何、7 tone × 3 mode × 3 variant、字节确定序列化
- **排版层(v0.2, 260925)**: `shapes/` 补三件**无数值语义**的排版件(stat 大数字块 / badge 徽章与列表行 / heading 标题梯级与分隔线); 新建顶层 `blocks/` 层收**带数值语义**的组合块(progress 单值条与堆叠条 / pictogram 图标阵列) —— 块契约 `{ shape, bounds }`, 独立 `exports` 子路径且**不进 barrel**; 划界与排期见 `docs/infograph-roadmap.md`
- **export**: `tryExport`(迭代草稿)/ `exportScene`(fail-closed 交付)/ auto-fit
- **templates**: sequence / layered / lifecycle 三套可填参骨架
- **examples**: 五桶示例(项数 = `examples/manifest.ts` 的 `EXAMPLES` 长度, 数它别数人脑); PNG 快照 260926 已退役 —— 出图产物就是 SVG 文本; 配方与架构文档齐备
- **10–12 月增量(261205 补记, 此前只活在 git log 里)**: `shapes/quadrant` 四象限 / 九宫格分区框架(261011) ·
  菱形边端点回缩到圆角后的可见尖端(261011) · `knives/spine` 脊柱几何 `spineFanout` / `spineFanin`(261201) ·
  `infographic-panels` 双栏信息图示例 + 第七张参考图(261201) · CLI 出图后回一行画布读数(261201) ·
  `run` 的产物过一道 SVG 守卫(261201: stdout 有字节 ≠ 有图) · QUICKREF 拆成「起手一页 + 四份按需」(261201)
- **门禁 ⑳ `loose_end`(261205, issue #1)**: 线端必须落在东西上(节点盒 / 另一条边 / 组框线) ——
  与 anatomy `scripts/line-ends.mjs` 逐条对账后落地: **只查端点不查折点**(issue 初稿写的是"端点与折点",
  折点悬空是正交路由的常态)、做归属判定而非 clearance 距离、不做"被不透明面盖住"那一档;
  warning(standard) → error(showcase), 豁免面 `SceneEdge.free`(只跳端点) 与 `noCheck`(整条边)分开。
  全部 examples 实测零误报; 序列模板的消息边声明 `free`(端点刻意停在泳道线外 `msgInset` 处)
- **无障碍语义层(261205)**: `toSVG` 统一派生 `role="img"` / `aria-label` / `<title>` / `<desc>`
  (`ExportOptions.desc` 新增) —— 此前靠**仓外**字符串替换脚本补(`.scratch/ms-figures/_finalize.ts`),
  忘了跑就静默出一张读屏软件读不出的图。缺省不吐 ⇒ 既有产物逐字节不变; 有 `title` 的产物多 `role` + `<title>`
- **素材链**: 图标走 optional 依赖 `lucide-static` + lazy 读盘; 整幅外来 SVG 走 fail-closed 素材链
- **CLI `svginfo`**: authoring 入口(run / inspect / render / new / icons) —— `bun link` 后全局可用, 或 `npx svginfo`; 双运行时(有 bun 走 bun, 否则 node ≥22.6 的类型剥离)
- **发布形态(260926)**: `exports` 全部指向 `dist/`(三条件映射、逐条列举、不通配)、ESM-only、`engines >= 20.16`、`files` 白名单(详见下节「npm 发包」)
- **契约文档(260926)**: `docs/internals/layering.md`(七层 + 依赖方向 + 准入门槛 + 三条边界轴) · `docs/internals/principles.md`(原则的代价与事故出处) · `docs/internals/public-api.md`(exports 即公共面 / 变更分级 / 破坏性改动四步) · `docs/internals/architecture-v3.svg`(现状分层图, core 自画自审; v1/v2 那份降级为演进史)

## 后续方向

> 状态用 GFM checklist 维护: `[x]` 已落地 / `[ ]` 待做; 勾选只标进度, 判据、出处与「为什么」保留在各条正文里, 不删依据。

### 公共面与内部契约

- [x] **`package.json` `exports` 公共面瘦身：54 个条目 → 6 条（261224 已随 `0.4.0` 一次性收口落地）** ——
  实测扫描本仓（`website`/`examples`/`templates`/`scripts`/`test`）与全部下游仓，原 54 个 exports 条目（含 `./package.json`；业务子路径 53 条）里 **47 条（87%）为 0 次代码 `import`**，95%+ 消费方只走主入口 `.`（且本包已声明 `sideEffects: false` + ESM-only，打包器原生按符号 tree-shake）。继续按 1:1 文件名暴露不但让 `package.json` 膨胀、违背 `public-api.md` 白名单防内部文件泄出的初衷，还把内部模块搬家全锁死成 L3 破坏。已按 `public-api.md` L3 四步一次性拆净、不留旧子路径别名，仓内与 vault 下游（含 `mini-diagram` skill）迁完，现行入口见 [`docs/internals/public-api.md`](./docs/internals/public-api.md)：
  - [x] `.` 主 barrel（零 `node:fs`、浏览器安全，含 `isMainModule`，并掉 `./runtime`）
  - [x] `./patterns` 单聚合出口（高层声明式场景 Builder + 插画组装，**不进 barrel**，预留未来整块迁出伴生包；见 `docs/visual-patterns-roadmap.md`）
  - [x] `./blocks`（合并原 `blocks/progress` + `blocks/pictogram`，含数值语义，**不进 barrel**）
  - [x] `./icons/lucide`（唯一含 `node:fs` + optional 依赖 `lucide-static`，与浏览器入口隔离）
  - [x] `./geometry`（合并原 10 条 `geometry/*` 纯几何原语为 1 条）
  - [x] `./package.json`（npm 生态惯例）
  - [x] **关键红利**：撤掉 ~48 条内部文件级子路径后，`knives/measure` 搬入 `geometry/`、`Scene` 契约回迁 `scene.ts` 等内部重构全部降级为 **L0 零破坏**（不再锁死为 L3）；全机下游实际受影响调用点 <10 行，已随 0.4.0 一次切完。
- [x] **契约归属三处错位（260926 审计；0.4.0 收口后降为 L0 零破坏，261224 ①②③ 已全部归位）** ——
  现状与判据见 `docs/internals/layering.md`「契约归属」：
  - [x] ④ 阈值那半已收口（260926）：`AuditLevel` / `THRESHOLDS` / `PIERCE_MIN` / `STUB_MIN` 住在 `knives/thresholds.ts`（不是 `geometry/predicates`: 这些数是判决档, 不是几何谓词）。`audit` 再导出同一绑定，公开路径没断；`route` 不再值导入 `audit`；`cluster` 里手写的 `0.5` 改读这一份；端口公式同时下沉到 `geometry/port.ts`，`geometry → route → audit` 这条链断开。
  - [x] ① `Scene` / `SceneNode` / `SceneGroup` 等 8 个核心协议类型回迁 `scene.ts`（261224）：`audit` 纯 `import type` / `export type` 反读同一份契约并保旧路径类型 re-export；`bounds_source` 缓存扩展拆为 `CachedSceneNode`，不污染公开 `SceneNode`；`scene → audit` 剩余 `groupLabelBox` 等值导入与 `knives/cluster` 派生框值导入如实留在 `layering.md`「已知越层」备案（运行时单向无环）。
  - [x] ② `knives/measure` 搬 `geometry/`（261224）：真身迁 `src/geometry/measure.ts`（纯 geometry 同层依赖），`knives/measure.ts` 留 `export *` 同绑定薄转发壳，主 barrel 行改指新真身（282 个运行时导出集合 diff 为空）并同步聚合进 `./geometry`（L0 新增 5 个导出符号）。
  - [x] ③ `GridDefaults` 类型下沉 `descriptor.ts`（261224）：`theme.ts` 改从 `./descriptor.js` `import type`，不再引 `shapes/grid-pattern`；`shapes/grid-pattern.ts` 留同绑定 type re-export 保旧引用。

### 能力与生态

- [ ] **行内标记的第二档** —— v1（260925）只有四种样式：`**粗**` / `*斜*` / `~~删~~` / `[字]{tone|#hex}`。未做且已知：
  - [ ] ① 等宽 `code`（加一种 `InlineKind` + `INLINE_STYLE` 一行即可：样式袋 / `DTextSpan.attrs` 都吃得下 `font-family` —— 刻意**没**预置空字段，见 QUICKREF「边界」那条"不提前给空位"）
  - [ ] ② 链接 / 上标 / 名字引用（`name` / `link` / `sup`）
  - [ ] ③ 着色的 **tint 底**（现在只改文字色，给底就得同时动 `labelBoxShape` 的背景片）
  - [ ] ④ **落单标记的报位诊断**（`TextRun.start/end` 已经带出来了，门禁还没拿它指路）
  - [ ] ⑤ `knives/describe.ts` 的读数板走 `textUnits(原串)` —— 带标记的标签在终端里会多算那几个标记字符（`cells(plainText(s))` 一行可收，但那会改 `describe` 的既有输出字节，等下次一并做）。前三项都要"先有真需求再开"，第四项等下一次"作者写歪了却没人喊"的实例
- [x] **web playground / 薄壳演示页（260926 已起步）** —— `website/`（Vite + React 静态站，独立 package，依赖单向 —— core 一行不动、零依赖不破；画廊 SVG 全走 prerender 管线直出，hero 是内核在浏览器里现场算）已落地。后续按 `docs/infograph-roadmap.md` 的"划界"排（**不占 v0.x 号**，260925 起 v0.x 归 infograph 排期）：
  - [ ] playground 交互编辑
  - [ ] React 薄壳狗粮场
- [ ] **动画：descriptor 缺"随时间变的量"这一维（260926 缺口盘点，按证据排期，别当 v0.4 的并列项）** —— 全仓原零动画能力（`Attrs` 是**静态**的）；三档成本差三个数量级：
  - [x] ① 档地基 **SVG 内建动画（SMIL / CSS `@keyframes`）** —— 最便宜且**不破任何现有纪律**（动画在浏览器端跑，产物仍是静态字节，字节确定 / golden / `禁 Date.now` 全不受影响，门禁不用动：动画走轴二"不进净空门禁"档）。已落 `DAnimate` + `DStyle` + `EASING_SPLINES`（唯一缓动表，词表同源写错即抛）+ serialize 两 case，纯加法、golden 逐字节不变；实测口径（SMIL 目标是父元素 / 非继承属性走 href 逃生舱）钉在 `descriptor.ts` 动画段注释与 `test/animate.test.ts`。服务核心定位：导出的 .svg **自己就会动, 零 JS**。
  - [x] 隐藏前置：**选择器 hook 通道** —— `ExportOptions.hooks`（缺省关，关时产物逐字节不变；`src/export.ts` 的 `hookAttrs` 单点派生）。恒吐 `id` + `data-kind`；有值才吐 `data-tone` / `data-variant`；`data-form` 恒吐节点形态（不用 `data-shape`）。设计判据：SMIL 档要 **id 透传**；CSS 档才要语义 `data-*` hook（不用自由 class）；样式表只能**内嵌 `<style>`**（`DStyle`），与「自包含 SVG」一致。
  - [x] ⓪ 文档补齐（261205 已补）：README 入口一览点到 `animate()` / `style()` / `EASING_SPLINES`；`QUICKREF.md` 的「动效」节与 `refs/motion.md` 早已在（9/27–12/1 之间补的，⓪ 属于**文档自己过期**）。
  - [x] archify 对账调研（260926 归档）：外部对账（Remotion / motion / 官方 skills 三仓）→ `docs/animation-parity.md`；消费面规划（三个场景 / 两条腿 / 方向清单 / 边界 / 待拍板）→ `docs/animation-roadmap.md`。两篇是这条目的展开，排期前先读。结论：archify 动画 95% 是宿主 viewer 运行时叠加（机制不可搬）；可搬的只有声明式产物动画的表达式与节拍：
  - [ ] ⓵ `animateMotion`（`DAnimate` 加一个 kind 分支，纯加法）：语义 token 沿真实 authored 路径跑，`calcMode="spline"` + `keySplines` + `rotate="auto"`，比 dashoffset 更"信息性"（方向 + 语义种类同时表达），是 archify 全仓唯一 SMIL 用法、可验证。
  - [ ] ⓶ `TIMING` 节拍表（对称于 `EASING_SPLINES` 的单一真值）：蚂蚁线 / 节点脉冲 / stagger 基底的时长与延迟各收敛一处；archify 参考节拍 160 / 780 / 2400 / 3600ms 当参考不抄写。⚠ 表内分两类：**正确性常量**（缝重叠量）**不暴露**给作者，**风格旋钮**（节拍快慢）**暴露可覆写**。现方案数字自相矛盾（160ms × 11 = 1760ms vs token 单程 780ms），建议 `TIMING` 直接写毫秒（`staggerSpan`），不写个数。
  - [ ] ⓷ stagger 的正确姿势：作者数组顺序 → 步进索引 → 延迟，只压视觉不动语义顺序。⚠ "cap 在上界 12" 已否（会丢第 12 个之后元素的顺序信息）：正解是 cap 从"数量上限"换成**时间跨度上限**，`delay = S · e(i/(n-1))`，e 严格递增且 e(0)=0 / e(1)=1。
  - [ ] ⓸ `prefers-reduced-motion` 兜底配方：**分两类**（位移类瞬间落到终态、淡入类照常渐变）；`style()` 档能自己包 `@media (prefers-reduced-motion: reduce)`，**SMIL 档没有等价钩子**。选型判据：纯装饰优先走 `style()`，SMIL 留给需要属性插值的场合并配 `fill="freeze"` 兜底。
  - [ ] ⓹ finite + settled 纪律：动画一次跑完永久回到 authored 静态样式，不重播（对"golden 是静帧"的仓比动画本身值钱）；可机器验证 `serialize(sampleAt(末)) === serialize(静态产物)`。
  - [ ] ① 档其余缺口：`<set>` / `<discard>` 未做；形状 descriptor 无 animate 子槽（动 `r`·`cx` 只能 href + 作者给 id）；`skewX/Y` 词表外（故意）；逐段 `values` 缓动取舍未定（`keyTimes` 归一化没有"帧"这回事，定前不立项）；`EASING_SPLINES` 要加一条机器守卫（词表 10 条今天全合规，SMIL `keySplines` 必须 ∈ [0,1] ⇒ back / bounce / elastic 单段表达不了）；WebM 拖尾算法是纯函数真需要时可做 `knives/` 级纯计算 util（不进 core 产物链）；infinite 循环装饰不做。
  - [ ] ② **时间序列多态 + JS 驱动** —— 消费侧拿纯函数 `sampleAt(t)`，标量插值（`{x,y,w,h}` / tone / opacity）对本仓极自然。明确消费方 = 帧驱动渲染（Remotion 这类宿主逐帧截图）：`sceneFn(t) => Scene` 作用于参数层，求值是普通 scene，现有 `audit` / `exportScene` 不改 ⇒ 每帧都过几何门禁；① 档在帧驱动宿主里**必须关掉**。⚠ 路径 morph 是真难点（`orthogonal_deviation` / `no_backtrack` 建立在整数正交折点上，一插值就违反）—— 别一上来就碰，先做横移型；remotion 的 `interpolatePath` 是顶点 lerp 并非弧长重采样，中间态既非整数也不正交（那套东西解决的不是我们的问题）。
  - [x] ③ **播放状态机** —— 已焊进「不做」（见下），别再想。
  - [ ] 前置：**先有一张要动的真图** —— 跟「≥3 张真实样本才升级为判据」同精神。判据：动画是**装饰性需求**还是**信息性需求**? 前者按「不做投影」同款判词留在外面，后者才立项。
- [ ] **descriptor 的双态承诺没有归属（260926 缺口）** —— `src/descriptor.ts` 文件头写着"双态序列化的分界点: `serialize.ts` → SVG 字符串 / **react 薄壳 → JSX 元素**"，`layering.md` 的依赖方向也给它留了位，但 **ROADMAP 里没有任何 React 消费面的立项**，`public-api.md` 的变更分级也没给它预算（它不是入口）。倾向的归属（**待定，别先焊**）：**薄壳建在仓外**（vault 的 htmls / skill 侧），core 只保证 descriptor 表达力够薄壳用 —— "react / vite / esbuild 一律不引"红线一个字不破。真正要回答的是"**descriptor 要不要为时间维度设计**"。
- [x] **npm 发包（260926 发布形态已落地）** —— ESM-only；`exports` 指向 `dist/`（三条件映射、逐条显式、**不用通配**）；`bin.svginfo` 走 `#!/usr/bin/env node` + 双运行时；`files` 白名单只带 `dist` / `src` / `blocks` / `scripts` / `templates` / `assets` / `skills` + `README.md` / `LICENSE`（`test/` / `examples/` / `website/` / `docs/` / `.github/` / `ROADMAP.md` / `AGENTS.md` 不进包）；**本仓同时是一份 Agent Skill** —— 真身在 `skills/svg-infovis/`（`npx skills add watert/svg-infovis` 可装），skill 只装**画图现场用得上**的那些（`SKILL.md` / `QUICKREF.md` / `refs/{recipes,contract,diagnostics,aesthetics,pitfalls,styling,layout,motion}.md` / `examples/` 八张参考图 + 源码副本）；仓根 `QUICKREF.md` 与 `refs/` 下 8 份是指向 skill 真身的**完整软链映射**（软链本身不进 npm 包）。受众是内核开发者 / 发布者的那几份（`layering` / `principles` / `public-api` / `architecture` + 纪律全表 `policies.md`）留在 `docs/internals/`，不随 skill 走（260926 分治，260927 从仓根 `refs/` 归入 `docs/`）；布局纪律与三条实测坑见 `AGENTS.md` 的「skill 与文档的真身在哪」。`skills/` 里的 `examples/` 是 260926 走查补的第五项（只装了 skill 的 agent 读不了 SVG 文本也拿不到 `src/`），补法是八张 PNG + 逐字节副本，生成器 `scripts/build-skill-shots.ts`，守卫 `test/skill-shots.test.ts`（PNG 不做字节守卫，钉导出指纹，理由见 `AGENTS.md`「产物」）。包名 260926 改成 `@watert/svg-infovis`（scoped）。**发布已发生**：`0.2.0`（260926 首发占名）、`0.2.1`（260927 文档 / skill 面）、`0.3.0`（261205 门禁 ⑳ + 无障碍语义层）、`0.4.0`（261224 issue #2–#8：exports 6 入口 / `./patterns` Phase 1 / 美学升级 / corridor 校验）、`0.4.1`（261224：`./patterns` Phase 3 + 飞轮 orbit 缺省 + README/主图焕新）都已发且逐条验收过，线上 `latest` = `0.4.1`。打包名、发布步骤、OIDC 规则与验收清单 → `docs/npm-release.md`；`prepare` 保证 link / git URL 安装时自动构建。消费侧 `bun` / `vite` / `esbuild` / `tsc(bundler|nodenext)` 零配置可用（实测）。**已知未覆盖**（别当支持）：① `moduleResolution: node`（node10 老档）不认；② CJS `require` 不支持（ESM-only；但 node ≥22.12 的 `require(ESM)` 能拿到它，实测 269 个 key）；③ 浏览器侧算源指纹 `decisionDigest` 不支持（要 sha256，走 bun 或 node 内置）；④ `engines >= 20.16`（20.16 起 `getBuiltinModule` 回移可用），更低版本的纯 node 用户跑不动源指纹那档；⑤ `docs/internals/build-arch*.ts` 与 `test/*-probe.ts` 里还留着 bun 专有的 `import.meta.main`（两者都不进包、也不参与门禁，留作演进史与夹具的追认，不跟着改）；⑥ `./icons/lucide` 在浏览器打包下两家行为不同 —— esbuild 硬失败（分层预期），vite 只给 warning 并把 `node:fs` 换成空壳对象，要到运行时才炸成 `readFileSync is not a function`（vite 的规矩，不是包的）。代价记账见 `docs/internals/public-api.md`。
  - [x] `0.3.0`（261205）/ `0.4.0`（261224）/ `0.4.1`（261224）npm 已发布（`v0.4.1` tag 在 origin；读路径 & 空缓存安装验收通过，见 `docs/npm-release.md`）
- [ ] **美学度量校准** —— 攒够 ≥3 张真实图的踩坑样本后才谈把警告升级为判据（现在启发式一律 warning）
- [ ] **一维约束账本之上的列心求解 / 回吐重解、跳线（line jump）** —— 按证据排期
- [ ] **整幅外来素材不进净空门禁** —— 图标 / 网格底纹 / `embedAsset` 同档，边与标签压在图表上眼下无人管；要收口得先按纪律 9 举证 + 纪律 11 给旋钮，现在靠作者留位（见 `QUICKREF.md` 误用表）
- [x] **逻辑视觉模式与插画资产包（261224 规划并全表收口；Phase 1 随 0.4.0 发 npm，Phase 3 随 0.4.1 发 npm，Phase 4 已落 main 随下一版待发，详版见 `docs/visual-patterns-roadmap.md`）** —— 面向非数据驱动的战略 / 商业 / 架构视觉表达，**公共面锁死为同仓单聚合子路径 `./patterns`（不进 barrel、内部私有，预留未来整块迁出伴生包）**，统一吐 `BuiltDiagram = { scene, options, plan }` 契约消除胶水税：
  - [x] 公共面 `./patterns` 单聚合入口（随 0.4.0 exports 6 入口公开；实现文件仍仓内私有）
  - [x] Phase 1 · #7：`BuiltDiagram` / `DiagramChrome` 契约 + `buildPanelsScene`（`templates/panels.ts` 已迁移）+ M1 `buildValueChainScene` / `chevronRowGeometry`（`examples/gallery/value-chain.ts`）
  - [x] Phase 1 · #8：`embedIllustration` / `buildIllustrationScene` 协议 + `iceberg` / `balance-scale` 三件套种子资产（`assets/illustrations/`）+ `examples/gallery/illustration-kit.ts`
  - [x] M2 梯形叠层（`buildTrapezoidScene` 正反两用等腰梯形逻辑漏斗 / 金字塔 + `buildHouseScene` 神庙屋顶支柱底座，261224 Phase 3）
  - [x] M3 极坐标同心圆 / 闭环飞轮（`buildConcentricScene` / `buildFlywheelScene`，261224 Phase 3）
  - [x] M4 阶梯演进（`buildStaircaseScene`，261224 Phase 3）
  - [x] 存量 `buildQuadrantScene` 收口（261224 Phase 3；只收口纯几何与读数，不新增数值语义）
  - [x] `templates/{sequence,layered,lifecycle}` Builder 收口（261224 Phase 4：`buildSequenceScene` / `buildLayeredScene` / `buildLifecycleScene` 经 `./patterns` 暴露；`layered` 模板薄壳化且产物逐字节不变，`sequence`/`lifecycle` 由等价性单测钉死零漂移）
  - [x] 插画资产按真实频次增补（`puzzle-2x2` / `butterfly-compare` 已落地）+ `SKILL.md` / `refs/recipes.md` 索引接入
- [ ] **几何谓词层的坏中间量没有出口（260926 对账记下，不立项）** —— `guard` 守的是**传入**的坏值（shape 入参的 rect / points / 旋钮 / 词表），守不到**推导出来的**：`orthogonalDeviation` 的偏差 / `measureText` 的估宽 / 凸包遇退化点列 / 半剖面 profile 遇自交。按"启发式一律 warning、攒够 ≥3 个真实样本才谈升级为判据"的既有纪律，现在**只记不动**；先等一个"agent 手写 scene 推出一个坏中间量、且没有一道门喊"的真实例。对账详见 `docs/avatar-lab-parity.md`

## 不做

- 不做 data visualization, 不做自动排布(排布是作者决策, core 不猜意图)
- **播放状态机 / 播放器状态不进 core(260926 焊死)** —— 谁在播 / 播到哪 / loop·ping-pong·暂停补偿
  是**消费态**不是作者声明, 与「轴三 · 决策与推导分离」同族: 几何内核没有它的位置。真要动画,
  消费侧自己拿纯函数 `sampleAt(t)` 驱动, 别让 core 持有时钟
- **不做投影 / 3D 几何(260926 对账焊死)** —— 深度、透视、遮挡排序一律不进内核; 视觉立体感走
  `theme` 的 7 tone × `solid`/`variant`。证据: 外部那份纯解析投影 + 凸包剪影的 3D 渲染器
  (`docs/avatar-lab-parity.md`) 绕过的每一样东西在 SVG 语境里都不需要, 立体感可以完全由轮廓承担 ——
  "给节点加个投影显得立体"是装饰性需求, 不是几何需求
- 不引入 npm 之外的运行时依赖(唯一第三方是 optional 的 `lucide-static`, 只有 `./icons/lucide` 读它);
  本体不引 react / vite / esbuild。⚠「不上 build step」260926 已修正 —— 发布 npm 包需要 `dist/`,
  但它是派生产物、gitignored, 版本库里仍不囤构建产物(代价见 `docs/internals/public-api.md`)
- 不为第三方图标库的破坏性升级做兼容层(升版走 PR)
