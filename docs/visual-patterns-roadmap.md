---
name: svg-infovis-visual-patterns-roadmap
description: "非数据驱动逻辑视觉模式的扩展路线图: 15 种常见 PPT 结构模式划界 · 3+1 纯几何原语分层设计 · 具象隐喻(冰山/天平/拼图)的静态 SVG + meta.json + guide.md 资产包协议"
tags: [svg-infovis, roadmap, visual-patterns, illustration, embed]
date: 2026-12-24T10:50:00+08:00
---

# 逻辑视觉模式扩展路线图（纯几何框架 × 静态插画资产包）

> 🕒 261224 立项规划 · 同日晚些 Phase 3 全部落地 main(M2 / M3 / M4 / `buildQuadrantScene` / `puzzle-2x2`+`butterfly-compare`, L0 纯增量全塞 `./patterns`, 随 0.4.1 待发 npm); Phase 0–2 已随 0.4.0 发布: 承接 `ROADMAP.md` 与 `docs/infograph-roadmap.md` 的划界红线（不做数据图表、不做自动排布、不把具象插画硬塞进几何内核），将常见非数据驱动的商业 / 战略 / 架构视觉模式拆成**两条互补路径**：
> ① **规则几何框架**走内核薄原语（与 `shapes/quadrant` 同族）；
> ② **具象拟物隐喻**（冰山 / 天平 / 拼图 / 双翼）走**静态 SVG + `meta.json` + `guide.md` 资产包**，复用现有 `embedAsset` 链路贴图、由内核托管全部文字与引出标注。

---

## 一、15 种常见视觉模式划界总表

判据沿用 `docs/internals/layering.md`：**能不能由少量确定性几何参数复算，且与文字净空审计兼容？**

| 档位 | 模式 | 现状 / 归属 | 说明 |
|---|---|---|---|
| **已有能力直接画** | 层级堆叠 / 中心辐射 / 树状分解 / 对称双栏 | `layered` / `recipes #3,#4` / `layoutPanels` | 不动内核，补示例即可 |
| **腿一 · 纯几何原语** | 箭形价值链（Chevron） | `./patterns`（内部私有原语） | 纯六边形多边形，文字盒仍矩形，可直接挂在 `layoutPanels` 顶部当阶段带 |
| **腿一 · 纯几何原语** | 逻辑漏斗 · 文字金字塔 · 神庙屋顶 | `./patterns`（正反两用梯形原语） | 一个等腰梯形叠层原语一石三鸟（无比例尺；带转化率数值的漏斗仍走 echarts） |
| **腿一 · 纯几何原语** | 同心圆层级 · 闭环飞轮 | `./patterns`（极坐标环/弧原语） | 同心圆走水平引出标注栈、飞轮缺省 orbit 周圈标注；共用极坐标圆弧几何 |
| **腿一 · 纯几何原语** | 阶梯演进（L1–L4） | `./patterns`（阶梯 Builder） | `x` 递增 + `y` 递减的成熟度阶梯，表达“高度递增”语义 |
| **腿二 · 插画资产包** | 冰山模型 · 天平博弈 · 拼图拼合 · 双翼对比 | `illustration-kit`（静态 SVG + `meta.json` + `guide.md`） | 具象隐喻不进几何内核；SVG 只画纯净无字图形，文案与标注线由内核按锚点叠加并过门禁 |
| **暂缓 / 不做** | 蜂巢六边形矩阵 · 蛇形弯道里程碑 | — | 六边形内接矩形装中文空间利用率极低；S 形弯道与正交净空体系冲突，均不如 `quadrant` / `lifecycle` |

---

## 二、公共面防爆炸闸门（先于编码定死）

截至 261224，`package.json` 的 `exports` 已有 **54 条**子路径、`src/index.ts` barrel 已 `export *` 40+ 文件；按 `docs/internals/public-api.md`，任何进入 `exports` 的子路径都属于终身承诺面（L2/L3 破坏成本极高）。为避免新增视觉模式把公共面撑爆，拍板走**同仓单聚合出口（路线 A）**：

1. **Barrel 封顶 + 单聚合子路径 `./patterns`**：
   - `package.json` 的 `exports` 仅新增 **1 条 `./patterns`**（不给每个视觉模式单独开 `./shapes/chevron`、`./shapes/radial` 等子路径）；
   - 所有具体视觉模式的 Builder 与配套插画组装助手**一律不进 `src/index.ts` barrel**；
   - 底层拆分文件（如极坐标弧、箭形、梯形等）全部保持**仓内私有模块**（不进 `exports`），重构零 L3 破坏债；未来体量增大时，`./patterns` 可整块无痛迁出为独立伴生包。
2. **统一 O(1) 协议契约**：
   - `./patterns` 下所有 Builder 共享同一副签名：
     - 输入：最小业务字段 + 共享 `DiagramChrome`（`title? / sub? / footer? / theme? / maxWidth? / level?`）
     - 输出：统一的 **`BuiltDiagram<TPlan>`**
     ```ts
     type BuiltDiagram<TPlan> = {
       scene: Scene;           // 完整合法的 Scene 协议对象（含 nodeFit 反算、标注避让、页眉/注记）
       options: ExportOptions; // 配套的默认 theme / fit / styles，直接对接 svginfo 托管出口
       plan: TPlan;            // 全部盒/锚点/走廊读数，供调用方二次叠加自定义边、旁注或覆盖表
     };
     ```
   - 普通出图只需写 25–40 行纯业务 Spec（`export const { scene, options } = buildXxxScene(spec)`），零胶水映射、零字段撞车；同时产物仍是标准 `Scene + ExportOptions + plan`，作者随时可增量补线或覆写样式，**不变成黑盒模板**。
3. **新增子路径准入红线 & 存量 54 → 6 瘦身（261224 已在 0.4.0 落地）**：往后新建内部模块默认私有，不按 1:1 惯性往 `package.json` `exports` 和 barrel 加条目；原 54 个 exports 条目（含 `./package.json`；47 条 / 87% 为 0 次代码 `import`）已一次性收口为 **6 条按硬边界划分的入口**（`.` / `./patterns` / `./blocks` / `./icons/lucide` / `./geometry` / `./package.json`），同时为内部契约重构解除 L3 锁死。

---

## 三、腿一：纯几何视觉模式 + 存量模板收口（全经 `./patterns` 暴露）

全部严守 `shapes/quadrant` 边界：只提供版式轮廓、文字槽与锚点读数，**不改 `routeOrthogonal` 正交内核，不破坏 288 组 `route-pick-equivalence` 基线**。内部保留“底层几何件 + 场景级 Builder”两层分层以利复用，但对外只经 `./patterns` 暴露稳定入口。

### 3.1 新增 3+1 视觉模式

| 状态 | 期次 | 能力 | 内部私有原语 | `./patterns` 场景级 Builder（吐 `BuiltDiagram`） |
|---|---|---|---|---|
| [x] | **M1** | **箭形价值链**（Chevron） | 箭形行几何（`nodeFit` 反算宽） | `buildValueChainScene({ stages, cardsByStage?, ...chrome })`：支持纯箭形链或下方自动挂齐列子卡片 |
| [x] | **M2** | **梯形叠层 / 神庙支柱** | 正反两用等腰梯形叠层 | `buildTrapezoidScene`（逻辑漏斗 + 金字塔 + 右侧标注栈）与 `buildHouseScene({ roof, pillars, base })` |
| [x] | **M3** | **极坐标环与闭环飞轮** | 同心圆 / 弧段飞轮（≥2 消费者再抽内部 `arc` 原语） | `buildConcentricScene({ rings, callouts })` 与 `buildFlywheelScene({ center?, steps })` |
| [x] | **M4** | **阶梯演进** | 复用现有节点/边原语 | `buildStaircaseScene({ steps, ...chrome })`：递增阶梯 + 底座徽章 + 上方卡片 |

### 3.2 存量高频能力的 Builder 收口评估

| 状态 | 存量能力 | 现状胶水痛点 | 收口方向（不破既有接口） |
|---|---|---|---|
| [x] | `panels` + `corridor` | `layoutPanels` 只吐 `plan`，仍要手写 40–60 行 map 成 `SceneNode`/`SceneGroup`/`SceneText` | 补薄封装 `buildPanelsScene` 进 `./patterns`，把 ~180 行脚本压成 ~40 行声明 |
| [x] | `shapes/quadrant` | 只有墨迹与读数，拼一张完整 SWOT/九宫格要写 ~80 行胶水 | 补 `buildQuadrantScene` 进 `./patterns`，直接吐完整四象限/九宫格 `BuiltDiagram` |
| [x] | `templates/{sequence,layered,lifecycle}.ts` | 不在 `exports` 里，仓外需 `svginfo new` 拷 200 行改 | Phase 4 已收口 `buildSequenceScene` / `buildLayeredScene` / `buildLifecycleScene` 进 `./patterns`：`layered` 模板已退为薄兼容壳（产物逐字节不变）；`sequence` / `lifecycle` 模板因 `svginfo new` 裸字符串替换与 skill-shots / 行数守卫保留原文件，等价性单测钉死同输入输出与默认表一致 |
| — | `blocks/{progress,pictogram}` | 独立子路径、不进 barrel、边界清晰 | 保持原样，不动 |

> **数值语义红线（对齐 `docs/infograph-roadmap.md`）**：M1–M4 全部属于**无比例尺逻辑结构**（层宽 / 弧角均分或由作者显式指定档位）；若未来出现“按真实百分比编码面积/宽度的漏斗或环形图”，一律划入 `blocks/` 或走 echarts `embedAsset`，不混层。

### 3.3 Phase 1 公开契约（0.4.0 起经 `./patterns` 暴露）

> 坐标 261224 · `#7` 落盘并按 0.4.0 收口公开：`./patterns` 为 6 个 exports 入口之一，不进 barrel；实现文件仍为仓内私有模块。

```ts
// src/patterns/contract.ts —— 所有 Builder 共享
type DiagramChrome = { title?: string; sub?: string; footer?: string | readonly string[]; theme?: Theme; maxWidth?: number; level?: AuditLevel };
type BuiltDiagram<TPlan> = { scene: Scene; options: ExportOptions; plan: TPlan };

// src/patterns/panels.ts —— layoutPanels 的声明式薄封装（只映射, 不猜拓扑）
buildPanelsScene(spec: PanelsSceneSpec): BuiltDiagram<PanelsPlan>;
// spec = DiagramChrome & { panels, margin?/panelPad?/panelGap?/colGap?/rowGap?/minCardW?/minCardH?,
//   innerEdges?: { id, from, to, fromPort: Side | PortRef, toPort: Side | PortRef, via?, label?, tone?, dash? }[],
//   crossEdges?: { corridor: { scope: 'panel' | 'column', from, to, panel? }, edges: CorridorEdgeSpec[] }[],
//   nodeStyles?/groupStyles?/edgeStyles?, fit? }

// src/patterns/chevron.ts · src/patterns/value-chain.ts —— M1 箭形价值链
chevronRowGeometry(stages, opts?): { cells: { id, index, rect, points[6], labelBox, label, sub? }[], row, width, height, gap, tip };
buildValueChainScene(spec: ValueChainSceneSpec): BuiltDiagram<ValueChainPlan>;
// spec = DiagramChrome & { stages: { id, label, sub?, tone?, variant? }[], cardsByStage?: Record<stageId, { id, label, sub?, tone?, variant?, minW?, minH? }[]>, ...版式旋钮, nodeStyles?/groupStyles?/edgeStyles?, fit? }
```

- 映射边界：`plan.cards / frames / panels[].members / labelRect / chrome.texts` 直接进 Scene；内边走 `routeOrthogonal`（显式端口 / `via`），跨栏边走 `routeCorridor`（显式走廊分组）；`plan` 原样返回供二次叠加。
- 箭形几何：六边形 polygon 由纯几何解算，宽度走 `nodeFit` 反算，文字槽仍矩形；阶段多边形经既有 `embedAsset` / `Scene.embeds` 上屏（不改内核 shape 词表、不新增门禁码），阶段 / 页眉 / 页脚文字走 `SceneText`，子卡片走 `SceneNode`。
- 已拍板（0.4.0）：公开名按上表落在 `./patterns`（含 `chevronRowGeometry` 独立导出）；`DiagramChrome` 后续新增槽按 L0 增量演进。

---

## 四、腿二：静态 SVG 插画资产包协议（`illustration-kit`）

冰山、天平、拼图、双翼这类具象隐喻的核心矛盾在于：**用代码硬生成贝塞尔轮廓又丑又脆，而直接贴成品位图/带字 SVG 又无法改文案、易糊、字体不统一**。

本方案复用已有的 `embedAsset` + `scene.embeds` 链路（已自带 fail-closed 过滤、ID 命名空间隔离、`xMidYMid meet` 缩放与字节确定性），只补一层**坐标投影与三件套资产约定**。

### 4.1 单个资产三件套约定

每个隐喻资产由同名三件组成（仓库内精选范本可放 `assets/illustrations/<name>/`，大规模素材库建议外置独立资产目录或独立包，避免膨胀核心 npm 包体积）：

1. **`<name>.svg`（纯净无字底图）**
   - **硬禁 `<text>` / `<tspan>`**：插画只画图形，零内嵌文字，彻底消除缩放字号失真、中文豆腐字与换文重画问题；
   - **过 `embedAsset` 全部 fail-closed 守卫**：禁 `<script>` / `<image>` / `<use>` / `<foreignObject>` / `on*` / 外链 `href`；
   - **硬禁 CSS `var()` 上色**：防止 `rsvg-convert` 静默渲染成黑块（exit 0）；若需主题换色，使用固定占位色配合 `meta.json` 的 `paletteSlots` 在构建期做确定性字面替换。
2. **`<name>.meta.json`（机器可读坐标与槽位契约）**
   ```jsonc
   {
     "name": "iceberg",
     "version": 1,
     "viewBox": [0, 0, 400, 360],
     "anchors": {
       "surface_right": { "x": 270, "y": 110, "side": "right" },
       "waterline_right": { "x": 360, "y": 152, "side": "right" },
       "submerged_right": { "x": 300, "y": 255, "side": "right" }
     },
     "slots": {
       "top_callout": { "rect": [300, 72, 160, 64], "maxLines": 3, "align": "start" },
       "bottom_callout": { "rect": [320, 210, 160, 96], "maxLines": 4, "align": "start" }
     },
     "paletteSlots": {
       "primary": "#3b82f6",
       "accent": "#0ea5e9",
       "muted": "#cbd5e1"
     }
   }
   ```
3. **`<name>.guide.md`（人 / Agent 速查手册）**
   - 20–40 行薄文档：适用命题与反例、各 `anchors`/`slots` 语义与推荐字数上限、一段 ≤15 行可直接粘贴的组合示例代码。

### 4.2 内核配套：`embedIllustration`（已随 0.4.0 经 `./patterns` 暴露，零新依赖）

在 `src/embed/` 新增一个极薄函数（与 `embedAsset` 同层、不读盘、零运行时依赖）：

- **输入**：`svgText` + `meta` + `{ rect: Rect, idPrefix?, palette?: Record<string, string> }`
- **做的三件事**：
  1. 校验 `svgText` 通过 `embedAsset` 且不含 `<text>`，校验 `meta.viewBox` 与 SVG `viewBox` 一致；
  2. 可选按 `paletteSlots` 做确定性颜色字面替换（不碰 CSS 变量）；
  3. 按 `preserveAspectRatio="xMidYMid meet"`（等比 contain + 居中留白）公式，将 `meta.anchors` 与 `meta.slots` 精确投影到宿主 `Scene` 坐标系，返回 `{ embed, anchor(name), slot(name), inkRect }`。
- **消费者怎么用**：
  - 细粒度拼装：`scene.embeds.push(ill.embed)` 落底图，`scene.texts` / `scene.nodes` / `scene.edges` 直接吃 `ill.anchor(...)` 与 `ill.slot(...)`；
  - 一步直出：同样可包一层薄 Helper `buildIllustrationScene(svgText, meta, { title, callouts, footer })`，与腿一共享同一套 `{ scene, options, plan }` 契约——**全部文字块与引出线照常走 `textFit` / `audit` 门禁**，既拿到插画表现力，又不丢几何追责。

### 4.3 首批落地顺序与边界守卫

- [x] **先打通协议再扩库**：优先落地 `embedIllustration`（含 `xMidYMid meet` 坐标投影单测 + 禁 `<text>` / `viewBox` 对账守卫）+ **2 张种子资产**（`iceberg` 冰山、`balance-scale` 天平），验证 Agent 照 `guide.md` 能否 1 分钟内直接拼出过门禁的成图（261224 #8 已落地）；
- [x] **随后再按需补资产**：`puzzle-2x2`（四块拼图）、`butterfly-compare`（对称双翼）已随 Phase 3 于 261224 落地(三件套 + 单测 + 成图示例), 后续资产仍按真实使用频次追加, 不提前囤素材；
- [x] **发包体积红线**：核心 npm 包 `@watert/svg-infovis` 的 `files` 仅保留少量轻矢量示范资产（单张 ≤15KB；两张种子 SVG 1.2–1.3KB）；若未来插画库扩充到数十张，独立为外部资产目录或单独包，保持主包精悍。

> **261224 Phase 1 落地进度（issue #8，已随 0.4.0 经 `./patterns` 公开；实现住在 `src/embed/illustration.ts`，不进 barrel）**：`embedIllustration` 与薄 helper `buildIllustrationScene`（吐 `{ scene, options, plan }`，`options.level` 缺省 `showcase`）。校验顺序：meta 结构 → `embedAsset` 全守卫 → 硬禁 `<text>` / `<tspan>` / `<textPath>` 与 CSS `var()` → `meta.viewBox` 与根 `<svg viewBox>` 对账（容差 `1e-3`，按 `x/y/w/h` 顺序）。投影公式：`scale = min(rect.w / vbW, rect.h / vbH)`、`ox = rect.x + (rect.w - vbW * scale) / 2`、`oy = rect.y + (rect.h - vbH * scale) / 2`；点 `(x, y) → (ox + (x - vbX) * scale, oy + (y - vbY) * scale)`，`inkRect = { ox, oy, vbW * scale, vbH * scale }`（输出一律 `round1`）。`palette` 只对 `meta.paletteSlots` 声明的占位色在颜色属性（`fill` / `stroke` / `stop-color` / `color` / `flood-color` / `lighting-color` / `style`）值里做精确 hex 字面替换并跳过 `url(#…)`；`palette` 未给时 `markup` 逐字节不变。种子资产 `assets/illustrations/{iceberg,balance-scale}/` 三件套 + 验收示例 `examples/gallery/illustration-kit.ts`；`buildIllustrationScene` 的 anchor 型标注引出线用 2 点 `SceneEdge`（`free: 'both'`，文字 `owner` 指回该边），文字块统一走 `textNote` / `textFit` / `wrapToWidth`。

---

## 五、实施顺序与进度（checklist：`[x]` 已落地 / `[ ]` 待做）

- [x] **Phase 0（收尾现有）**：#6 落地（`routeCorridor` 内侧列校验 / 跨行标签防撞 / `solid` 副标题对比度）
- [x] **Phase 1 · `./patterns` 原型期（先私有验证，再随 0.4.0 公开）**：两条独立线并行，先拿 examples/templates 验收、验证契约再定公开函数名：
  - [x] **#7**：`BuiltDiagram` 契约 + `buildPanelsScene` + `M1` `buildValueChainScene`（`src/patterns/`；`templates/panels.ts` 已迁 Builder；`examples/gallery/value-chain.ts`）
  - [x] **#8**：`embedIllustration` / `buildIllustrationScene` + `iceberg` / `balance-scale` 种子资产与 `meta.json` / `guide.md` 协议（`src/embed/illustration.ts`；`examples/gallery/illustration-kit.ts`）
- [x] **Phase 2 · 0.4.0 公共面一次性收口（与 `./patterns` 首发同车，已落地）**：
  - [x] `exports` 54 → 6：`.` 合并 `./runtime` / `./patterns` 承接 Phase 1 原型 / `./blocks` 合并 / `./icons/lucide` / `./geometry` 合并 10 条为 1 条 / `./package.json`
  - [x] 按 `public-api.md` L3 四步一次性拆净、不留旧子路径别名
  - [x] 迁完仓内代码 / tests / 文档 / website 与 vault 下游（含 `mini-diagram` skill 陈旧路径/计数）
  - [x] 版本 `0.4.0` 已发布 npm（261224；读路径/空缓存安装验收通过，见 `docs/npm-release.md`）
- [x] **Phase 3 · 0.4.x 起的 L0 增量（全部塞进 `./patterns`，不再开新子路径；261224 落地 main，随 `0.4.1` 待发 npm）**：
  - [x] `M2` 梯形叠层（`buildTrapezoidScene` 漏斗 / 金字塔）与神庙 `buildHouseScene`（`src/patterns/trapezoid.ts` · `house.ts`）
  - [x] `M3` 同心圆与闭环飞轮（`buildConcentricScene` / `buildFlywheelScene`，`src/patterns/radial.ts`；几何辅助 `annulusPath` / `arcSegmentPath` 同入口暴露）
  - [x] `M4` 阶梯（`buildStaircaseScene`，`src/patterns/staircase.ts`）
  - [x] 存量 `buildQuadrantScene` 收口（`src/patterns/quadrant.ts`，`Scene` + `SceneNode` 卡进门禁，不碰 `swot` / `dnd-alignment` 既有描述符出口）
  - [x] `templates/{sequence,layered,lifecycle}` Builder 收口（261224 收口，随下一版 npm 待发；详见 Phase 4）
  - [x] 插画按真实频次增补（`puzzle-2x2` / `butterfly-compare`）+ `SKILL.md` / `refs/recipes.md` 索引接入

---

## 六、Phase 4 记录（261224，`./patterns` L0 收口存量骨架）

- [x] `buildSequenceScene`（`src/patterns/sequence.ts`）：泳道 / 消息 / 下标闭区间激活条 + `DiagramChrome` 页眉页脚，辅助 `sequenceLifelineStyle`，默认表 `SEQUENCE_DEFAULTS`；示例 `examples/gallery/sequence-builder.ts`。
- [x] `buildLifecycleScene`（`src/patterns/lifecycle.ts`）：共享列空间 `bands` + `states` + `transitions` 走廊族路由，辅助 `lifecycleBandRuleStyle`，默认表 `LIFECYCLE_DEFAULTS`；图例仍归作者在 `plan.legendAnchor` 自绘；示例 `examples/gallery/lifecycle-builder.ts`。
- [x] `buildLayeredScene`（`src/patterns/layered.ts`）：`layers` 行声明 + 节点/层框混合锚点跨层连线 + 端口三护栏，`LAYERED_SCENE_DEFAULTS`；`templates/layered.ts` 已改薄适配壳（默认与 `--dark` 导出 SVG 逐字节不变）；示例 `examples/gallery/layered-builder.ts`。
- 兼容边界：`templates/sequence.ts`（`svginfo new` 按裸字符串替换拷单文件）与 `templates/lifecycle.ts`（skill-shots / 模板行数守卫）保持源文件不动，由 `sequence.test.ts` / `lifecycle.test.ts` 断言与 Builder 同输入 `scene` 及导出 SVG 逐字节一致、默认表数值一致。
