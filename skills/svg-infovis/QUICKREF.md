# svg-infovis · 速查

> 画图先读这一页 —— 起手代码、缺省值、选型、交付验收都在这。**但它不是全部**: 开局只读 `SKILL.md` 顶部「起手最小阅读包」里对应图型的 1–2 份, 下面的 refs 地图是**碰到才查**的索引(禁止开局通读 pitfalls / diagnostics / examples)。
> 图型骨架 [`refs/recipes.md`](./refs/recipes.md) · 三层入口与 `Scene` 契约 [`refs/contract.md`](./refs/contract.md) · 门禁码全表 [`refs/diagnostics.md`](./refs/diagnostics.md) · **踩过的坑 [`refs/pitfalls.md`](./refs/pitfalls.md)** · **样式字段与签名 [`refs/styling.md`](./refs/styling.md)** · **摆位机械 [`refs/layout.md`](./refs/layout.md)** · **要动才读 [`refs/motion.md`](./refs/motion.md)** · 真图在 [`examples/`](./examples/README.md)
> `src/` 是给改内核的人读的 —— **出图时**翻它只会多一份会漂的副本; **改内核时**它才是唯一权威。
> 函数与公共入口地图在 `README.md`(6 个硬边界入口; 函数级索引 `docs/api-index.md`, 仓内), 何时用 / 改内核的纪律在 `SKILL.md`。
> ⚠ 本文里出现的 `templates/…` `examples/…` `test/…` 这类路径: 只有 **`templates/` 随 npm 包发**(能读, 但没有包名入口 —— 起手走 `svginfo new <name>`), `examples/` 与 `test/` **只在 clone 的本仓里存在**。你现在是哪一档、能跑哪条命令, 见 `SKILL.md` 的「三条路」表。

## 30 秒起手

```ts
import { writeFileSync } from 'node:fs';
// 安装后从包名引; 在本仓内开发时也可相对路径引 `./src/index.ts`。这是唯一的起手代码。
import { THEMES, nodeFit, routeOrthogonal, tryExport } from '@watert/svg-infovis';

const f = nodeFit({ label: 'A', sub: 'note', level: 'showcase' });   // 盒宽走反算, 不手定
const a = { x: 40, y: 40, w: f.w, h: f.h }, b = { x: 40, y: 200, w: f.w, h: f.h };
const r = routeOrthogonal({ from: a, fromPort: { side: 'bottom' }, to: b, toPort: { side: 'top' } });

const scene = {
  width: 300, height: 300,
  nodes: [{ id: 'a', rect: a, label: 'A', sub: 'note' }, { id: 'b', rect: b, label: 'B' }],
  edges: [{ id: 'e', from: 'a', to: 'b', points: r.points }],
};
const { svg, report, draft } = tryExport(scene, { level: 'showcase', theme: THEMES.light, fit: true });
writeFileSync('/tmp/d.svg', svg);                       // 产物归脚本自己写, 不经 shell 重定向
if (draft) console.error('⚠ 草稿图(门禁没过 / 含估算值 / 缓存陈旧) —— 别直接交付');
if (!report.pass) {
  for (const d of report.diagnostics) console.error(`[${d.severity}] ${d.code}: ${d.message}`, d.evidence);
  process.exitCode = 1;                                 // ← 判决必须落到 exit code
}
```

```bash
bun run d.ts                                                   # → /tmp/d.svg
./scripts/svg2png.sh /tmp/d.svg /tmp/d.png 1200
```

⚠ 这两条是**本仓 / 本机**开发路径(要有 bun)。别人项目里装了包时, 用 `node ≥22.6` 或 bun 直接跑你这个脚本文件就行 —— 消费侧不需要构建步骤(包里带的已是产物), 起手代码照上面那段写。

交付前把 `tryExport` 换成 `exportScene`(不带 `force`)—— 它才是保险丝, 不过就抛 `ExportBlockedError`。

**执行节奏**(别在思考里手算像素表): ① 先锁纯拓扑与文案宽预算(1 次 `measureText` 探针收口, 不碰坐标; 用 `layoutPanels` 则连这步都可省 —— 直接写场景模块跑 `svginfo inspect <file> --fit --showcase`, 由超预算诊断与读数板一步反馈) → ② 套模板 / 相对布局速出首版骨架 → ③ `svginfo inspect <scene.ts> --fit --showcase --metrics` 按 `evidence` 修几何 → ④ 栅格化视觉验收后切 `exportScene`。细则见 `SKILL.md`「分步闭环」; 开局先按 `SKILL.md` 顶部「起手最小阅读包」只读 1–2 份。

## 仓外单文件场景: 最小导出骨架

场景文件放在**没有 `node_modules` 的任意目录**也能交给 `svginfo` 跑 —— CLI 自动把裸包名
`@watert/svg-infovis` 及其 `exports` 的 6 个公共入口(如 `./blocks` / `./geometry` / `./icons/lucide`)解析到本包,
不必手写 `isMainModule` / `ExportBlockedError` 捕获:

```ts
// my-scene.ts —— 只导出 scene(可选 options); run / render / inspect 都认
import { THEMES, nodeFit, routeOrthogonal } from '@watert/svg-infovis';

const f = nodeFit({ label: 'A', sub: 'note', level: 'showcase' });
const a = { x: 40, y: 40, w: f.w, h: f.h };
const b = { x: 40, y: 200, w: f.w, h: f.h };
const r = routeOrthogonal({ from: a, fromPort: { side: 'bottom' }, to: b, toPort: { side: 'top' } });

export const scene = {
  width: 300, height: 300,
  nodes: [{ id: 'a', rect: a, label: 'A', sub: 'note' }, { id: 'b', rect: b, label: 'B' }],
  edges: [{ id: 'e', from: 'a', to: 'b', points: r.points }],
};

// 可选: ExportOptions(level / theme / fit / title …)由 runner.runScene 应用; `-o` / `--golden` 仍归 CLI
export const options = { level: 'showcase', theme: THEMES.light, fit: true };
```

```bash
svginfo run my-scene.ts -o my-scene.svg           # 0 过 / 1 门禁不过(草稿照给) / 2 用法错
svginfo render my-scene.ts --png my-scene.png     # 出 SVG + 本地栅格化成 PNG
svginfo inspect my-scene.ts --showcase --metrics  # 读数板(不出图); --fit 读模块导出的 FIT(不是 options.fit)
```

- `export const options` 缺省可省; 只导出 `scene` 的旧脚本 / `export default scene` 写法**照旧兼容**。
- `--fit` 的 fit 参数取 `export const FIT = { padding: 60 }`(没导出则走 export 缺省); 要在 `run` 里 fit 就写 `options.fit`。
- 直接 `bun run my-scene.ts` 不经 `svginfo` —— 那种跑法仍需要项目里装了包(或 `bun link`); 自动映射只管 `svginfo run/inspect/render`。

**先选图型, 再写坐标** —— 这里是选型表。骨架与坑在 `refs/recipes.md`
(序列 / 泳道 `templates/sequence.ts`、分层带 `templates/layered.ts`、状态机 / 阶段带 `templates/lifecycle.ts` 已有可跑骨架, 能填参就别手写):

| 你要讲的是 | 用哪种图型 | 关系怎么画 |
|---|---|---|
| 分层 / 泳道里的归属 | 三层带(分组框) —— **分层带 ✅ 有骨架, 别手写: `templates/layered.ts`** | 框 = 归属 |
| **并排几栏的卡片墙 / 架构总览(多栏 × 行卡片)** | **多栏卡片墙 —— 布局走 core `layoutPanels`(`@watert/svg-infovis` 根入口导出), 可跑示例 `templates/panels.ts`; 契约见 `refs/layout.md`** | **边仍由作者显式: 面板内走 `routeOrthogonal`, 跨栏多条边走 core `routeCorridor`(同样从 `@watert/svg-infovis` 根入口导出; 显式声明边 + 目标 corridor → lane / 端口 t / 标签落位; 配方见 `refs/recipes.md` §15)** |
| 版本演进 / 事件序列 | 时间线(单列同轴, 盒居中对齐) —— 若这条链带**段落 / 岔路 / 回流**, 那是阶段带: ✅ 有骨架, 别手写 `templates/lifecycle.ts` | 边 = 下一步 |
| 模块依赖 / 调用关系 | 依赖图(hub 居中 + 叶在外圈) | 边 = 调用 |
| 一源多目标 | fan-out(**先选画法**: 共享端点为**默认** —— 端口无语义就什么都不写; 端口有语义才 `assignLanes`, 骨架见 `refs/recipes.md` §4) | 边 = 分叉(共享端点长出主干 + 总线) |
| **谁 × 谁 的多对多关系** | **访问矩阵(点阵, 关系用点、实体用框)** | **点 = 有这条关系** |
| **判定 / 分流去向** | **判定流(菱形 + 多路散开, 竖向漏斗)** | 边 = 分支条件 |
| **一次连接的代价差** | **边形态编码边界(跨进程粗实线 / 进程内点线)** | **边的画法 = 边界类型** |
| **哪个格子是空的** | **二维定位(细节点当轴 + 两排块右对齐)** | 位置 = 两个维度 |
| **四象限 / SWOT / 九宫格(二维格局的分区)** | **分区框架(`quadrantShape`: 分区线 ± 轴端箭头 ± 极标签; 格位读数 `quadrantGeometry`)** —— 无模板, 活体参考图(skill 内 `examples/swot.ts` · `examples/dnd-alignment.ts`) | **位置 = 两个维度的组合(轴端极标签说维度, 分区线说分界)** |
| **一次调用的先后(谁在什么时刻调谁)** | **序列 / 泳道 —— ✅ 有骨架, 别手写: `templates/sequence.ts`** | **横线 = 一次消息, 行的先后 = 时间顺序** |
| **一个对象在哪几段之间流转 / 哪些岔路能暂停它 / 哪些出口没回头路** | **阶段带(lifecycle: 横向主链 + 段落 + 向下岔路 + 一条回流)** —— ✅ 有骨架, 别手写: `templates/lifecycle.ts`(手排参照 `examples/gallery/lifecycle-agent-run.ts` 仍可对读) | **主链箭头 = 下一步 · 向下 = 岔路 · 向上 = 可重试** |
| **一个领域里有哪些实体 / 各自的属性 / 谁能碰到谁** | **本体图(图标在上 + 多行说明卡片在下)** —— 无模板, 活体参照 `examples/gallery/ontology-icons.ts` | **线 = 关系; 同一对实体上的两条关系走 `routePair`(成对双线)** |
| **现成图表与结构的关系**(指标面板 / 看板: 把 echarts 那种整幅图当底板) | **图表底板(整幅外来 SVG 进 `scene.embeds`)** —— 骨架见 `refs/recipes.md` §12, 活体 `examples/gallery/embed-panel.ts` | **边 = 结构关系; 图表是底板(z 序在底, 边与标签压在它上面)** |
| **要投稿味的克制观感**(学术图) | **不是图型, 是风格族**: `THEMES.paper` + `tint`/`struck`/`weight` 四个槽 —— 图型仍从上面选, 清单见 `refs/recipes.md` §13 | **—(风格不动拓扑)** |

**高层声明式 Builder / 插画资产(`./patterns`, 独立聚合入口 · 不进 barrel)**: 卡片墙整图组装走 `buildPanelsScene`(`templates/panels.ts` 即其声明式示例); 箭形价值链走 `buildValueChainScene` / `chevronRowGeometry`(`examples/gallery/value-chain.ts`); 具象隐喻(冰山 / 天平)走 `embedIllustration` + `buildIllustrationScene`(无字静态 SVG + `meta.json` 锚点/槽位 + `guide.md`, 种子资产 `assets/illustrations/{iceberg,balance-scale}/`, 示例 `examples/gallery/illustration-kit.ts`)。

**别一路只用分组框** —— "并排几栏 + 矩形节点"能表达的东西最少(只有归属), 而读者常问的是**关系**(谁连谁 / 谁碰谁)与**边界**(哪一段跨了进程)。四个以上分区就说明该换图型了。

**布局 / 门禁看不动时**(先读数, 别写 debug 脚本):

```bash
bun run scripts/inspect.ts /path/to/my-scene.ts          # 逐对象 x/y/w/h + R/B + 折点列 + 诊断挂到对象下
bun run scripts/inspect.ts /path/to/my-scene.ts --metrics --rows=80 --showcase
# 退出码: 0 通过 / 1 门禁不过(读数照打全) / 2 用法错
```

## 缺省值表(全部核自源码; 文档没写时不必去翻)

| 常量 | 值 | 位置 | 含义 / 什么时候会被它绊到 |
|---|---|---|---|
| `stub` | **18** | `route.ts` | 出盒后的直段长。**`via` 点落进"盒边 + 18px"这段距离内 → 折回自己**(实测: 盒底 y=675 时 via 给 670/680/690 全中招, **y≥693 才干净** → 吐 5 点坏折线 + `viaInfeasible`) |
| `LANE_STEP_MIN` | **15** | `lanes.ts` | `assignLanes` 同带内相邻腰线的最小间距(`= OVERLAP_MIN 8 + PARALLEL_GAP_MAX 7`)。**与 `edge_overlap` 修法里喊的"错开至少 15px"是同一个数** —— 门禁喊哪个值, 分配器就用哪个值 |
| `BORDER_CLEARANCE` | **24** | `cluster.ts` | 组成员距框线的门禁内距(`cluster_border_clearance`) |
| `GROUP_FIT_PAD` | **28** | `cluster.ts` | 派生框缺省 pad = 24 + 4px 余量。**刚派生的框必然过门禁, 不必再调** |
| `BORDER_RUN_GAP` | **6** | `cluster.ts` | 边"沿框线跑"的垂距上限(还要投影重叠 ≥ 24px) |
| `STUB_MIN` | **10** | `thresholds.ts` | 端点前直段下限 —— 仅**存在折弯**时才判(直连边不在此列, 否则与 `node_gap` 打架) |
| `END_BAND` | **18** | `audit.ts` | 倒数第二段"蹭"本端盒的距离; 这条是 **warning**, 不拦出口 |
| `PORT_SHARED_ATTACH` | **3** | `audit.ts` | 端口同源的"贴住"档(分工: ≤2px 且同向 / ≤3px 不问方向 / 更远但 clamp 回盒重合) |
| `NODE_TEXT_LAYOUT.fontSize` | **13** | `shapes/node.ts` | 节点主标签字号。**`nodeFit` 与 `nodeShape` 共用的唯一一份** |
| `.subSizeDelta` | **2** | `shapes/node.ts` | 次标签 = 主字号 − 2 |
| `.lineGapEm` | **1.25** | `shapes/node.ts` | 两行**行中心**距 = 字号 × 1.25 |
| `THRESHOLDS.standard` | 净空 **2** / 间距 **8** / 呼吸位 **6** | `thresholds.ts` | 起手档(也是 `nodeFit` 的缺省档) |
| `THRESHOLDS.showcase` | 净空 **4** / 间距 **12** / 呼吸位 **10** | `thresholds.ts` | 交付档。**两档呼吸位差 2×(10−6) = 8px 可用宽** |
| `fit` 缺省 | `bleed 1` / `padding 24` | `export.ts` | `fit: true` = 用这对缺省 |
| 端口缺省 | 面中点 | `geometry/port.ts` | `portPoint` 取值序: `at` → `t` → `0.5`。`knives/route` 再导出同一函数 |
| 自重叠 `eps` | **0.5px** | `predicates.ts` | 非相邻段同轴反向的投影重叠阈值 |
| `PIERCE_MIN` | **0.5px** | `thresholds.ts` | 边穿盒 / 端点擦边 / 组框穿越的**半像素**分界。门禁、代价层、cluster 读同一份, 别另定一个数 |
| `CYLINDER_CAP_RATIO` | **1/8** | `shapes/node.ts` | 圆柱盖高占盒高的比例 ⇒ 盒高 +4×盖高 = **×2**(与菱形两轴 ×2 同档)。`nodeFit({ shape: 'cylinder' })` 已含这一步 |
| `BASELINE_FACTORS.central` | **0.35em** | `descriptor.ts` | `baselineY` 的 central 折算 = 行心 + 0.35em, **纯公式、无 px 修正**(实测墨心: CJK 0.3555–0.3594em / 大写 0.3636 / 小写 0.3413, 残差 ≤0.1px)。⚠ 曾有一个 `OPTICAL_CENTRAL_FIX = 1.2`(260917 按两行块校准的常数补偿), 260925 已移除 —— 那是**内容依赖**的修正, 进了共享折算层就把每个单行场景(节点单标签 / 边标签 / 旁注 / 组标题)统一往下推 1.2px |
| `GRID_ID` | **`md-grid`** | `shapes/grid-pattern.ts` | 底纹 `<pattern>` 的缺省 id。**一图铺两种网格 / 同页多张带网格的图必须各自给 id** —— 重复 id 下 `url(#md-grid)` 全解析到第一个定义(实测四格整片渲染成第一种) |
| `measureText` 常量 | `0.6em / 1.4 / 1.015 / 0.03` | `measure.ts` | 半角宽 / 行高 / 估宽安全系数 / 粗体增益 |
| `SCENE_TEXT_DEFAULTS.fontSize` | **11** | `knives/audit.ts` | 旁注(`SceneText` / `textFit` / `textNote`)缺省字号 —— 与 `SceneText` 渲染上屏(`export.ts` 的 `t.fontSize ?? …`)同源, 没给 `fontSize` 时两边吃同一个数 |
| `SCENE_OWNER_KINDS` | **`node` / `edge` / `group`** | `knives/audit.ts` | `SceneText.owner.kind` 的词表(引用本 scene 里的节点 / 边 / 组)。词表外的 `kind` 由 `owner_ref` 当场报, **不静默当"没写归属"**; 三个 kind 里只有 `edge` 拿得到豁免(见 [`refs/pitfalls.md`](./refs/pitfalls.md) 的 `owner` 行) |
| `ICON_DEFAULTS` | 边长 **32** / 到盒顶间隙 **12** | `shapes/icon.ts` | `above`(盒外正上方)模式的缺省尺寸与间距。只有 `above` 脱离净空门禁(靠 `cardFit` 的 `block` 留位); 盒内模式见下 `NODE_ICON_DEFAULTS` |
| `NODE_ICON_DEFAULTS` | `above` **32** / **12** · `inline-left` **16** / **8** · `inside-top` **20** / **6** | `shapes/icon.ts` | 节点图标三种 `placement` 的缺省尺寸与间距。`inline-left` / `inside-top` 落在 `rect` 内(仅支持 `rect` 形态), 颜色缺省继承节点文字色, 自动纳入 `nodeFit` / `label_fit` / `iconInkRect = rect` 门禁保护 |
| `GROUP_ICON_DEFAULTS` | 边长 **14** / 间隙 **6** | `shapes/icon.ts` | 组框标题左端图标(`SceneGroup.icon` / `GroupProps.icon`)的缺省尺寸与标题间距。颜色缺省继承组标题色, 并纳入 `groupLabelRect` 与 `text_clearance` / `text_overlap` / `layoutPanels` 顶距 |
| `CARD_WEIGHT` | **400** | `knives/fit.ts` | `cardFit` 算盒时的基底字重。**渲染必须写同一个数**(`SceneNode.weight`) —— 节点缺省 600, 400/600 的估宽差 **3%**, 不同源就是"盒按一个字重量、字按另一个字重画" |
| `LABEL_BOX_DEFAULTS` | 字号 **11** / padX **3** / padY **1** · 行高口径 `MASK_ROW_INK_EM` **1.15**(墨迹) | `shapes/edge.ts` | 标签遮罩片**尺寸公式的唯一一份系数**(上屏那块与 audit 的 `labelRect` 同吃它)。要"这块标签多宽"只走 `labelBoxSize(content)`。**宽 = 最宽一行 + 2×padX · 高 = 行块并集 + 2×padY**, 行高取**墨迹**(`fontSize × 1.15 × 安全系数` = 11 号 12.8), 不取 `measureText` 那个 1.4em 行盒(11 号 = 15.6) —— 后者是**行距口径**服务多行 pitch, 含上下各 ~0.2em 空白, 给遮罩就是"盒按排版行盒给、字按墨迹画"。单行 11 号 = 12.8 + 2 = **14.8**; 多行 = `(n−1)×gap + 12.8 + 2`, gap 仍 `lineGapEm × 字号`。⚠ 三轮换代改过字节(19 → 23.6 → 19.6 → 14.8), 下游照新字节重出产物(SVG 文本 diff 即可对); **节点外盒 / `textFit` 不受影响**(它们仍吃 `measureText` 的行盒) |
| `PAIR_GAP` | **22** | `knives/route-pair.ts` | 成对双线的**中心距**(线到线) —— 够放一个 11px 标签 + 两侧各一点呼吸位 |
| `PAIR_LABEL_GAP` | **14** | `knives/route-pair.ts` | 成对标签离**自己那条线**的距离(与 `PAIR_GAP` 分工不同: 那是线距, 这是线到字; 落位 = `gap/2 + offset` 的外侧) |
| `SEQ_DEFAULTS` | 列距 **132** / 盒净空 **18** / 标签净空 **12** / 标签抬升 **4** / 行距 **56** / 首行留白 **52** / 尾量 **56** / 环 **36×30** / 端点间隙 **7** / 条宽 **8** / 条高下限 **24** / 画布留白 **40** | `templates/sequence.ts` | 序列图骨架的版式缺省; **列距与右缘还会被"标签宽"顶开**(逐格取 max), 别拿 132 当"一定够"。⚠ **`barW` 与 `msgInset` 是联立守卫**: 激活条以泳道线为中心、半宽 `barW/2`, 消息端点停在距泳道线 `msgInset` 处 —— 半宽一旦够到端点就落进条里, 模板**当场抛**, 所以改任一个都要看另一个(缺省 4 < 7 才安全; 不画激活条的图 `barW` 用不上, 守卫也不查) |
| `LAYERED_DEFAULTS` | 盒距 **56** / 盒高下限 **0** / 行距 **56** / 层内边距 **40** / 层间走廊 **96** / 腰线留白 **16** / stub **18** / 画布留白 **40** | `templates/layered.ts` | 分层带骨架的版式缺省; **层距还会被"内容高 + 走廊腰线条数"顶开**(两条约束竞争, `plan.gaps[].by` 指名谁顶开的), 别拿 96 当"一定够"。⚠ `nodeH: 0` = 盒高只吃 `nodeFit` 内容下限 —— 版式行高是作者旋钮, 不是缺省 |
| `LIFECYCLE_DEFAULTS` | 列距 **200** / 盒净空 **24** / 带内行距 **28** / 带间走廊 **104** / 跨度余量 **16** / 段标签↔段带缘 **12** / 分隔线抬升 **40** / 段标签抬升 **22** / 标签净空 **12** / 横段错开 **14** / 回边净空 **16** / 走廊↔分隔线净空 **40** / 图例引导 **48** / 图例预留 **0** / 画布留白 **40** | `templates/lifecycle.ts` | 状态机 / 阶段带骨架的版式缺省; **列距会被五类需求顶开**(盒宽 / `colGapMin` / 标签宽 / **跨列段带声明** / **回边竖走廊净空** —— 逐格**累积**取大, `plan.needs[].by` 指名谁顶开的), 别拿 200 当"一定够"; **带间走廊**同理(下限 104, 不够时按"标签 + 通道 + 分隔线"反算顶开)。⚠ `legendReserve: 0` = 图例是调用方义务(模板只给 `plan.legendAnchor` 的位, 一个图例节点都不出) |
| `PANELS_DEFAULTS` | 画布留白 **24** / 面板内距 **24**(= `BORDER_CLEARANCE`) / 面板走廊 **28** / 栏缝 **14** / 行缝 **32** / 卡宽下限 **96** / 卡高下限 **76** | `knives/panels.ts` | 多栏卡片墙布局缺省; **列宽 = 栏内 max(声明宽, 卡盒)、行高 = 行内 max(卡盒)**(同行统一高 / 同栏同宽); 面板 `frame:'declared'` 顶距 = `groupLabelRect` 底边 + `BORDER_CLEARANCE`, 侧 / 底内距 ≥ 它; 超 `maxWidth` 返回 `ok:false` 结构化诊断(点名卡 / 面板 / 栏 + 超出 px); 不自动路由边 |
| `GROUP_DEFAULTS` | 圆角 **14** / 字号 **11** / 字重 **600** / 线宽 **1** / 虚线 **`2 4`** | `shapes/group.ts` | 组框缺省(`labelAnchor` / `groupLabelRect` / `groupShape` / `layoutPanels` 顶距同读它)。无 `tone` 的组框读主题中性槽 `groupStroke` / `groupText`, 显式 `tone` 走 `tones[tone].border` / `.text` |
| `QUADRANT_LAYOUT` | 线宽 **1.5** / 箭头长 **9** / 箭头半宽 **4.5** / 极标签 offset **14** / 极标签字号 **11** | `shapes/quadrant.ts` | 四象限 / 九宫格(分区框架)的版式缺省。⚠ 箭头只在 2 分区那一维画(落在区域中线上那条唯一分区线), 两个方向都不是 2 分区时打开**当场抛**; 逐格极标签的数组长度必须 = 该边格位数。两件活体见上文「四象限 / 九宫格」一节 |
| 网格底纹 `opts.grid` | 线: step **10** / 线宽 **1** / opacity **0.1** · 点: step **10** / 直径 **2** / opacity **0.2** · 墨色 **#999999** | `shapes/grid-pattern.ts` | ① **paper 主题自带一层**(`Theme.grid`), 不写也有; `opts.grid` 逐字段盖它(只写要改的那位), `false` 关掉 ② 深浅精度是 serialize 的 1 位小数档(写 `0.06` 变 `0.1`) —— 要更细**只能**把 alpha 编进 `color`(`#9999991a` / `rgba(153,153,153,0.06)`, rsvg 两种都认) ③ `width` 是**视觉**尺寸: 线宽内部声明 2 倍(平铺裁掉 tile 外那半) ④ 它不进 scene, 不参与 audit ⑤ `origin` = 网格块的**左上角**(缺省 `(0, 0)` = 画布原点): 铺满那块矩形与 tile **相位**都从它起算 —— 并排多块网格各铺一格、或把 `<g transform>` 拆成绝对坐标时用(活体 `examples/labs/style-lab.ts` 四格); 主题层不给这一位(块级落位与 `id` 同族, 都是作者决策) |
| 外部素材 `embedAsset` | id 前缀 = **`name`**(不给名字则 `emb-`) · 嵌套 `<svg>` 的 `preserveAspectRatio` 恒为 **`xMidYMid meet`** | `embed/svg-asset.ts` · `serialize.ts` | ① **同一张图放两份素材必须给不同前缀**(echarts 的 id 从 `zr0` 起算, 同前缀时 `url(#…)` 全解析到第一份定义上 —— 与网格 `pattern` id 串台同族) ② `meet` = contain: 宿主矩形与素材 viewBox 宽高比不同时**居中留边**, 不会拉伸; 想不留边就按比值给 `w/h` ③ 素材**不进任何净空门禁**(与图标同档), 只进 `contentBounds` / `single_svg` / 读数板 |

## 素材库(图标 / 图表底板)

- **图标**: 来自 optional 依赖 `lucide-static`(ISC; kebab-case 名, lazy 单图标读盘, 不 vendoring 进仓; **只有 `./icons/lucide` 入口与 CLI 的 `icons` 档读它, 不装也能用库本体**)。取素材走 `iconAsset('plane')`(⚠ 从 `@watert/svg-infovis/icons/lucide` 引, 它不在 barrel); 按概念找名 `findIcon('airplane')`(读包内 `tags.json`)。
  - 三种节点图标位置(`placement`): `above`(缺省, 盒外正上方 `32/12`, 仅它脱离净空门禁) · `inline-left`(盒内左侧与文字垂直居中 `16/8`, 仅 `rect`) · `inside-top`(盒内置顶水平居中 `20/6`, 仅 `rect`); 组标题左端图标 `GroupIcon`(`14/6`)。盒内与组图标全受既有 `nodeFit` / `label_fit` / `groupLabelRect` / `layoutPanels` 保护:

```ts
import { iconAsset } from '@watert/svg-infovis/icons/lucide';
const icon = { asset: iconAsset('server'), placement: 'inline-left' as const }; // 缺省 16px, gap 8
const fit = nodeFit({ label: 'API Gateway', icon, level: 'showcase' });            // 自动计入图标占位
const node = { id: 'gw', rect: { x: 40, y: 40, w: fit.w, h: fit.h }, label: 'API Gateway', icon };
// 组标题图标: groups: [{ id: 'g', rect, frame: 'declared', label: '接入层', labelPlacement: 'inner', icon: { asset: iconAsset('layers') } }]
```

- **图表底板**: `assets/embeds/echarts-{bar,line,pie,scatter}.svg` 四张现成素材, 喂 `embedAsset` 进 `scene.embeds`(版式与坑见 `refs/recipes.md` §12; 来源与许可见 `assets/embeds/LICENSE-APACHE-2`; 不进净空门禁)。

## 坐标纪律(`fit` 会平移, 不会缩放)

- `routeOrthogonal` 出的是**你给的盒坐标**下的折点列。`audit(scene)` 直接审这份 —— **排查几何时用它**。
- `exportScene(..., { fit: true })` 是 **先平移、再 audit**: 平移量 `pad − contentBounds.x/y`, 只动原点, **不缩放、不改任何相对几何**。
- ⇒ **几何判决与手工 audit 一致**。唯一会变的判据是 `single_svg` —— 画布跟着内容重算, 越界自然消失(这正是 fit 的目的)。
- ⇒ 但 **诊断 `evidence` 里的坐标是平移后的**。拿 `exportScene` 报的 `[17,17,160,46]` 去对照脚本里的 `rect.x = 300` 会对不上 —— 要按原坐标排查就**直接 `audit(scene)`**。

## 交付尺寸: 根 `<svg>` 的 `width` 就是读者看到的大小

交付件是 SVG, 进帖 / README / deck 时按**容器宽**缩(只缩不放)—— 一张 `width="844"` 的图放在 700px 宽的栏里, 13px 的正文字号实际渲染成 ~10.8px。**门禁全绿也救不了这件事**: 没有任何判据看"字会不会被缩到读不动"(`single_svg` 只管越界)。

- 经验档: **自然宽压到 ≤900**。超了就减文案 / 换纵向版式, **不是**加宽画布 —— 加宽只是把字缩得更小
- **读数现成的**: `svginfo run x.ts -o x.svg` 过守卫后在 stderr 打一行 `# canvas 1200×680  aspect=1.76`。它是**产物根元素**的宽高 —— 既不是你在场景里声明的 `width`, 也不是模板自报的 `画布=`(那几个在 `fit: true` 下不上屏, 见下); 手上没有 CLI 时才退回 `head -c 120 out.svg`

**纵横比只是构图提示, 不是几何真理**(不进 `audit`, 不加门禁码, 不影响退出码):

- `aspect ≈ 1.4 ~ 1.85`(宽高比)只对**横向架构全景图**成立 —— 它说的是"一屏能扫完、又不像条带"。序列图 / 泳道图 / 竖向树 / 单列时间线**都不适用**, 拿它卡那些图只会逼你去凑形状
- **双面板 × 多行纵向主链天然偏近方形**(aspect ≈ 1.1 常见) —— 这不是门禁、也不是版式错误, 别为凑 1.4–1.85 去拉大白边; 真要变横, 先问版式是不是该换(见 `refs/layout.md` 卡片墙节)
- 自检写法: 上面那行读数直接给了 `aspect=`(两位小数), 不用自己量; 不在这档就问一句"是因为内容真的这么宽, 还是我把一列拆成了三列"

## 中文排版: 内核只**测量**, 换行是你的事

**没有自动换行**(core 不猜意图), 也不会替你断句。作者按**目标列宽**插 `\n`, 宽度用现有能力反算:

- 目标列宽定了 → 用 `measureText(整行)` / `nodeFit` 逐行试, 超了就自己在合适的位置换行;**不要**手数"一行几个字"
- 要一次折行 / 算预算 → `wrapToWidth({ text, maxWidth, fontSize, weight })`(显式 opt-in 构建期辅助, 不改渲染与门禁): 与 `measureText` 同一口径, 返回 `lines`(join `\n` 直接喂 `nodeFit`)、逐行 `lineInfo[].width` / `slack`(负 = 溢出)、`overflow` / `overflowBy` / `overflowLines`。中文逐字断、英文不拆词、`**粗**` 等标记段整段不拆; 超长不可断词不截不丢, 单独成行并报 `overflow`。`fitCardText({ text, maxWidth, level })` 是卡片封装: `maxWidth` 是**盒宽预算**(内宽 = 预算 − 2×`padding`), 折行 + 建议 `w / h` 与 `nodeFit` 同式; 出口都在根入口 `@watert/svg-infovis`(barrel 导出)
- "13px 单行 8~10 个汉字"只是**一种**换算示例(≈104~130px 列宽), 不是规则。换字号 / 换列宽就重新算, 别把 8~10 当常量
- 一个汉字在 `measureText` 里是 **1em**(全角), 半角 0.6em —— 中英混排的宽度差异就是从这儿来的
- ⚠ 渲染与度量吃**同一份** run 表: 你插的 `\n` 会被 `label_fit` / `nodeFit` 认到, 所以"量出来装得下"与"画出来装得下"是一件事。**不要**用 `\u200b` / 软换行糊过去

## 语义槽怎么选(tone / variant / struck / noCheck)

角色进 scene, 例外进覆盖表 —— 判据就这一条。**肤色 / 强调不进审计**(颜色不是几何事实), 所以这几位全凭作者判断。

| 你想表达的 | 写什么 | 说明 |
|---|---|---|
| 这一格是**哪一类东西**(类型 → 肤色) | `SceneNode.tone` / `SceneGroup.tone`(7 档) | 语义槽, 跟几何一起进 scene; `tone` 不给就沿用主题缺省 |
| **唯一主角 / 当前焦点** | `variant: 'solid'` | 只给它一个, 想强调第二个就忍住 —— 架构图那张全图只有两处 solid |
| **角色框**(上下文 / 状态; 学术风) | `variant: 'tint'` | 浅色底 + 深一档描边(取 `solidBorder` 不是 `border`, 见「主题色速查」)。三档语义: `outline` 默认 / `tint` 角色 / `solid` 强调 |
| **这格被废除** | `SceneNode.struck: true` + `opacity` | 红 X + 淡化; 叉线不参与净空审计(它没有合法注入点) |
| 旁注要**加粗 / 上色** | `SceneText.weight` / `color` | 缺省 `theme.label` / 400 |
| 边标签的字色要**跟着这条边的肤色**走 | `edgeLabel({ id, points, tone }, text)`(边带 `tone` 就继承)或 options 的 `{ tone }`; 单点例外走 `{ color }` / `{ bg }` | 烘焙期写进 `SceneLabel.tone`, 出口取 `tones[tone].text` —— **文字槽**, 不是边线那个 `edge`/`border` 槽(线是描边、字是填充, 浅色系 border 当字色看不清)。三个模板已接线(`sequence` / `layered` / `lifecycle` 的 `tone` **一处给全**, 线与标签共用同一个值)。⚠ 遮罩片缺省**与画布同色 = 隐形**(只剩"切断穿过的线"的本职), 要徽章观感才显式给 `bg`; `labelChip` 是徽章语义, 缺省仍 `theme.labelBg` |
| 这条线是**版式基准线**(泳道线 / 坐标轴 / 分隔线) | `SceneEdge.noCheck: true` + 样式里 `end: 'none'` | 豁免面**只有穿盒一档**; 不写 `end: 'none'` 会在右端长出一个三角 |
| 这个框是**纯视觉分区**(band / region, 泳道线横穿是常态) | `SceneGroup.noCheck: true`(别写 `contains`) | 写 `contains` 会被 `cluster_border_clearance` 判成"切断分组" |
| **单点例外**(这一格就是那个颜色) | 出口覆盖表 `nodeStyles` / `edgeStyles` / `groupStyles`(三张表的字段与缺省在 [`refs/styling.md`](./refs/styling.md)) | 逃生口, 优先级永远最高 —— 但"角色"该写在 scene 里, 别让"哪一格是什么角色"只活在一张按 id 索引的表里 |

## 样式字段与常用签名(覆盖表)

**写样式时查的那一本在 [`refs/styling.md`](./refs/styling.md)**: `nodeStyles` / `edgeStyles` / `groupStyles` **三张独立字段表**(逐字段缺省值与坑注), 外加 `headingShape` / `textNote` / `edgeLabel` / `groupShape` 四个高频入口的签名与落位口径。

什么时候读它: 要给某一格 / 某条边 / 某个框写**单点例外**, 或拿不准「这个字段该写哪张表、缺省是多少」。⚠ 最贵的一条就在那份开头: 这三张表是 `ExportOptions` 的字段, **写进 `Scene` 不报错也不生效**。

**组框标题盒别手估**: `groupLabelRect`(根入口 `@watert/svg-infovis` 导出; 无 `label` 返回 `null`)与 `groupShape` 同源 —— 返回值直接当 `SceneGroup.labelRect`, 或声明 `labelPlacement` / `labelInset` 让 audit 派生(声明后手写 rect 不占优)。组标题进线会报 `text_clearance`(standard 2 / showcase 4, 无 `owner` 豁免): 首选改腰线, 次选 `labelPlacement` inner↔outer; 压节点 / 文本 / 组框线走 `text_overlap`。

## 主题色速查(`THEMES`)

出图**不需要抄色值** —— 写 `tone` 让主题取。这张表是给"要手写一个覆盖色 / 判断对比度 / 在 paper 与 light 之间挑"的场合用的。

**骨架槽**(6 个): 

| 槽 | light | dark | paper |
|---|---|---|---|
| `canvas` | `#ffffff` | `#0b1120` | `#fffdf8` |
| `edge` | `#64748b` | `#64748b` | `#1f2937` |
| `label` | `#475569` | `#94a3b8` | `#111827` |
| `labelBg` | `#f8fafc` | `#0f172a` | `#ffffff` |
| `groupStroke` | `#cbd5e1` | `#334155` | `#374151` |
| `groupText` | `#475569` | `#94a3b8` | `#111827` |

主题级额外槽: **`fontFamily`** 只有 paper 有(mono 栈, 即 archify 观感的一半); **`grid`** 也只有 paper 有(细线格 `step 10`, 纸感的另一半) —— light / dark **刻意不设**这两槽, 所以那两档的老产物逐字节不变。

`groupStroke` / `groupText` 是**中性版式槽**(不是死槽): **未显式给 `tone` 的组框**读它们; 显式给 `tone` 的组框走 `tones[tone].border` / `.text`; `dividerShape` / `quadrantShape` 无 tone 档 / `heading` 与 lifecycle 段带分隔线也读 `groupStroke`。

**7 个 tone**(`outline` 的描边 = `border` / `tint` 档的底 = `tint` / 线专用 = `edge`; 每格写成 `border` / `tint` / `edge`):

| tone | light | dark | paper |
|---|---|---|---|
| `slate` | `#94a3b8` / `#f1f5f9` / `#64748b` | `#475569` / `#1e293b` / `#64748b` | `#111827` / `#f1f5f9` / `#111827` |
| `blue` | `#60a5fa` / `#dbeafe` / `#3b82f6` | `#2563eb` / `#1e293b` / `#3b82f6` | `#1d4ed8` / `#dbeafe` / `#1d4ed8` |
| `emerald` | `#34d399` / `#d1fae5` / `#10b981` | `#059669` / `#132e26` / `#10b981` | `#047857` / `#d1fae5` / `#047857` |
| `amber` | `#fbbf24` / `#fef3c7` / `#f59e0b` | `#d97706` / `#2c2110` / `#f59e0b` | `#b45309` / `#fef3c7` / `#b45309` |
| `rose` | `#fb7185` / `#ffe4e6` / `#f43f5e` | `#e11d48` / `#331722` / `#f43f5e` | `#be123c` / `#ffe4e6` / `#be123c` |
| `violet` | `#a78bfa` / `#ede9fe` / `#8b5cf6` | `#7c3aed` / `#211a35` / `#8b5cf6` | `#5b21b6` / `#ede9fe` / `#5b21b6` |
| `teal` | `#2dd4bf` / `#ccfbf1` / `#14b8a6` | `#0d9488` / `#0d2b2a` / `#14b8a6` | `#0f766e` / `#ccfbf1` / `#0f766e` |

只列了最常用的三槽。**完整 8 槽 × 7 tone × 3 主题 = 168 个色值, 以 `src/theme.ts` 为准** —— 全抄进文档就是一份必然漂的第二事实源(这张表有对账守卫 `test/skill-docs.test.ts`)。容易踩的几条:

- **`amber` 的 `solidText` 是深字**(`#451a03`), 不是白字 —— 浅色系实底配白字看不清
- 一个 tone + 一个 variant 的取色走 `toneStyle(theme, tone, variant)`; 显式 tone 的组框走 `groupToneStyle`(只有描边 / 文字, 不填底; 无 tone 组框读 `theme.groupStroke` / `groupText`)。**别自己拼** `tones[x].border` 那一套
- ⚠ **`tint` 的描边取 `solidBorder` 不是 `border`**(`border` 是白底 `outline` 用的浅色, 压不住 tint 底): 以 `slate` 为例 tint 描边是 light `#334155` / dark `#64748b` / paper `#1f2937`, 别拿上表那列 `border` 当 tint 描边
- **带 `tone` 的边 / 分隔线 / 分区线取 `edge` 槽**(light / dark 500 档, paper 同 border), 不用 `border`(那是 400 档盒描边, 当线色会比中性线 `theme.edge` 还淡); `edge` 是可选槽, 旧主题对象缺它时回退 `border`

## 行内标记(一行字里的四种样式) — 260925

任何**文字内容串**里都能写字面标记(`label` / `sub` / `SceneText.text` / `edgeLabel` 的 content / 组框标签): 三个渲染面(节点标签 / 边标签遮罩片 / 旁注)与度量面(`measureText` ← `label_fit` / `nodeFit` / `labelBoxSize`)**读同一份 run 表**, 所以量出来的宽就是画出来的宽。

| 写什么 | 效果 | 例 |
|---|---|---|
| `**粗**` | 粗体。**唯一会改宽**的标记(推进宽 +3%), 档位 `max(行字重, 600)` | `Object Type: **Airport**` |
| `*斜*` | 斜体(`font-style`)。最长匹配: 先认 `**` 再认 `*` | `*见附录 B*` |
| `~~删~~` | 删除线(`text-decoration` 属性, 不画线) | `~~旧接口~~` |
| `[字]{accent}` | 这段字**着色**: `{…}` 里是 tone 名(`slate` / `blue` / `emerald` / `amber` / `rose` / `violet` / `teal`, 取该族的**文字槽**)或直接写 `#hex` / CSS 色 | `[危险]{rose}` / `[注]{#b91c1c}` |

四条规矩(每条都有反证用例):

1. **成对才作数, 落单退字面量** —— `a ** b` 里的星号**留在图上**(看得见, 于是自己暴露), 不吞字符、不抛错
2. **标记紧贴内容**(开标记右边、闭标记左边不能是空白) —— 通配符 `agent/* 与 tools/* 瀑布` 是两个星号, **不是**一段斜体。要写紧贴空白的字面星号用 `\*`
3. **转义**: `\*` `\~` `\[` `\]` `\{` `\}` `\\` 拿掉反斜杠留字符, 且该字符不参与配对
4. **嵌套只认不交叉** —— `**粗 *斜* 粗**` 两条都在(样式合并); 交叉(`*a **b* c**`)时**内层那个开标记退字面量**

样式**从不改变文本长度**(`runs.join('') === plainText(text)` 是硬不变式), 斜体 / 删除 / 着色也**都不改宽高** —— 只有粗体那截吃掉 3% 推进宽。定位靠 `TextRun.start/end`(原串下标): 报"第几列写歪了"用得上。

**接壤的空格保得住**(260925): 拆分后的每个 `<tspan>` 是一个独立的字符 chunk, 而渲染器在 `xml:space` 缺省档下会剥掉 chunk 的首尾空白 —— 少了这一条, `Object Type: **Airport**` 在图上成 `Object Type:Airport`(度量面量的是含空格的整串 ⇒ 盒宽与实际画的字分叉)。pin 在 `descriptor.richText` 一处: 走 spans 的 `<text>` 一律带 `xml:space="preserve"`, 无标记的单 run 老路不过那里, 字节一字不动。

```ts
nodeShape({ x, y, w, h, label: 'Status: **ready** · 见 [附录]{blue}' })
edgeLabel(edge, '**过审** 才往下走')          // 边标签一样认(旧版这里画的是两个字面星号)
```

新增一种样式只改 `geometry/inline-text.ts` 的 `INLINE_STYLE` 表一处(标记 / 加宽 / 渲染属性同一处声明)。上屏入口是 `shapes/inline.ts` 的 `inlineTextRow` —— **别再手写第二份 `<tspan>` 拼装**。

## 诊断怎么读

每条诊断 = `code / severity / message / subject / evidence / supportedFixes`。**`evidence` 里已经是原始数值, 不要手算**:

```jsonc
// 标签净空不足(实测输出)
{"edgeId":"e3","clearance":0,"threshold":4,"labelAt":[220,160]}
// 节点文字装不下(实测输出)
{"field":"label","content":"…","textWidth":146.8,"available":128,"overflow":18.8,"inset":10,"nodeRect":[40,60,148,31]}
```

`supportedFixes` 是**可执行修法**(带 `kind` 与可选 `patch`), 照它改, 不要猜。

**诊断是一张按 `(code, kind, id)` 排的平表** —— 要"看清哪条挂在哪个对象上"用读数板(`describeScene` / `scripts/inspect.ts`), 它把诊断挂回对象旁边, 并顺带打出该对象的真实坐标。

⚠ **`metrics` 里的 `-1` = 没有测量对象, 不是"合格"**。例: 标签压自家边时 `min_label_clearance = -1`,
因为 `ownerEdge` 让自家边豁免、没有可测对象 —— 它既不报错也不代表"净空无穷大"。
同族(260923): 旁注声明了 `owner` 指向某条边时, 那条边也退出它的可测集合 —— 一段字只压在自家边上
就是 `min_text_clearance = -1`(`owner_ref` 那格反过来: `0` = 引用全对得上, 不是"没测")。

## 候选折线哪条更好

`routeCost` 是读数, 不是门禁。维度表、门槛从哪来、怎么加一维, 都在 `README.md` 的 `knives/route-cost.ts` 段。

**改择优不用记得跑什么** —— 288 组端口×盒位×lane 的逐字节基线住在 `test/route-pick-equivalence.test.ts`, `bun run verify` 里就带着它: 任何静默改择优当场红。差异是想要的再重写基线:

```bash
UPDATE_BASELINE=1 bun test test/route-pick-equivalence.test.ts
```

## 四象限 / 九宫格(版式分区)

`quadrantShape`(墨迹) + `quadrantGeometry`(读数) —— 2×2 = 四象限(SWOT / 二维格局), 3×3 = 九宫格(阵营图 / 矩阵)。
与 `grid` 的分工: `grid` 是"**格尺寸** → 格位", quadrant 是"**区域** → 格位", 且多三样东西 —— 分区线(`rules`, 画在缝中线上)、轴端箭头(`arrows`)、边上的极标签(`poles`)。

- **它不是数据坐标轴**(仓内 `docs/internals/layering.md` 的「轴一」): 无刻度 / 无比例尺 / 不碰数据 —— 真图表走 `embed` 链(echarts 底板)。它是**版式分区**, 与 `dividerShape` 的分隔线同族(不进 scene / 不进净空门禁, 离别的距离靠作者留位)。
- **`arrows` 只在 2 分区那一维可用** —— 箭头属于"轴" = 落在区域中线上、唯一那条分区线; 两个方向都不是 2 分区(如 3×3)时打开**当场抛**。九宫格的方向感用 `poles` 的行列头说。
- **极标签分两族**: `left` / `right` 按**行**(每行一个), `top` / `bottom` 按**列**; 给数组 = 逐格一个(长度必须 = 该边的格位数, 不符当场抛), 给单个字符串 = 整边居中(四象限那种"一个维度名管一整边")。**单行** —— 含 `\n` 当场抛。
- **格位先量再画**: 格子尺寸通常由内容反算(`nodeFit` / `cardFit` 取 max, 四格 / 九格统一) → 区域 = 格 × 分区数 + 缝 → 再 `quadrantGeometry` / `quadrantShape`。密铺格记得 `radius: 0` + `stroke: 'none'`(圆角会在格界露白缝, 描边会与轴线画成两条), 且**格底先落、轴线后压**。
- 参考图: skill 内 `examples/swot.ts`(2×2, 带轴十字 + 逐行 / 逐列极标签)与 `examples/dnd-alignment.ts`(3×3, 井字 + 外框 + 行列头); 仓内真身在 `examples/gallery/`。

## 摆位机械(grid / pack / 锚点 / 三套边距)

**摆在哪个位置、距离算错时是哪个符号反了 —— 全在 [`refs/layout.md`](./refs/layout.md)。** 里面有 `grid` 还是 `pack` 的判据、九点锚名、`offset` / `pad` / `expandRect` 三套边距的正负方向、「框从哪来」的二选一(`bounds()` 声明 vs `fitGroupFrames` 派生), 以及多栏卡片墙 `layoutPanels` 的入参 / 返回字段契约(`PanelsSpec` / `PanelsPlan` / `PanelCorridor`)。

什么时候读它: 要把盒子摆到某个位置, 或图上差了几像素却说不清是哪一处写反。

**先记两条, 其余去那份查**: ① **两轴都等距 → `grid`; 只在一个轴上等距、尺寸可参差 → `pack`**(`grid` 不是默认版式, 硬套会把作者决策抹平); ② 盒摆到另一个盒的某侧用 `rightOf` / `leftOf` / `below` / `above`, **别手写 `{ x: BOX_W + CORRIDOR }`**。

## 动效

**这张图要动才读 [`refs/motion.md`](./refs/motion.md)** —— 声明式 SMIL / 内嵌 `<style>`, 零 JS, 产物仍是静态字节。

静态出图不需要它: 本文其余各节都是「不动」的写法。

## 常见误用

**整张表搬到了 [`refs/pitfalls.md`](./refs/pitfalls.md)** —— 56 条, 每条都是实测翻车: 症状在左、正解在中、代价在右。

什么时候读它: 图看着不对劲但门禁全绿 / 门禁报了个 `code` 你看不懂 / 想少返工一次。**本文写「该怎么写」, 那份写「写错了会怎样」** —— 两份不重复。

## 动手前

写第一个坐标之前逐条回答, 答不出来就别动笔。答案落进 scene 注释, 收尾时当白名单。
`refs/aesthetics.md` 是这套问题的理论草案, 阈值没校准, **不许按它写门禁**, 也别把它当阅读路径。

1. **主路径**是哪条链, 够不够直
2. **方向**: 主流向从左到右还是从上到下, 全图是否一致
3. **分层**: 几层、每层放什么。主轴一定下来, 组框标题必须整段落在主轴某一侧, 否则 `inner` / `outer` 都会被竖杆穿过
4. **分组**: 每个框是语义边界还是装饰。装饰 (band / region) 用 `noCheck`, 别写 `contains`
5. **主角**: 视觉焦点是谁。`solid` 只给它, 还想强调第二个就忍住
6. **规模**: 单层或组内扫不扫得完。超了拆图, 不硬塞
7. **画布**: 纵横比配不配得上拓扑。自然宽见上文「交付尺寸」, 经验档 ≤900。加宽画布只会把字缩得更小
8. **分叉的端口有没有语义**。没有 → 共享端点, 什么都不写。有 → 端口摊开 + `assignLanes`。判据只有一条: 读者能不能沿线追出哪条进哪条出 (`refs/recipes.md` §4)

收尾: 对一遍上面的回答 → `audit` 全绿只是地板 → density 警示里, 设计期声明过的跳过, 没声明的问一句是漏写还是没想到 → `scripts/svg2png.sh` 看一眼。警示不是命令。

## 交付前验收

「动手前」问的是**画什么**; 这里问的是**画完了凭什么说它能交**。逐条过, 别跳 —— 前面全是"怎么画", 这一节是"交之前拿什么自证"。

1. **出口是 `exportScene`, 不是 `tryExport`** —— 迭代用 `tryExport` 拿草稿, 交付换 `exportScene`(不带 `force`), 门禁不过它当场抛 `ExportBlockedError`。产物里带 `data-draft="1"` 就等于没交付。⚠ 仓外场景模块(`export scene + options`)经 `svginfo run` 走的**就是同一个 fail-closed `exportScene` 出口**(`scripts/runner.ts` 的 `runScene`): 过了 stderr 打 `level=… pass=true draft=false` 即判决, 不过退出码 1 且只给草稿图 —— 不必"再手动换一遍"。
2. **判决落到了退出码** —— `report.pass === false` 或 `draft` 必须 `process.exitCode = 1`(照 `examples/start/full-chain.ts` 的出口)。图走文件或 stdout、**诊断只走 stderr, 绝不 `2>&1`**; 验尸: `head -c 200` 得是 `<svg` 或 `<?xml`。
3. **读数板看一眼**(不看图也知道哪条门禁在喊) —— `svginfo inspect <scene.ts> --showcase --metrics`(仓内 `bun run scripts/inspect.ts <scene.ts> --showcase --metrics`)。退出码 `0` 通过 / `1` 门禁不过 / `2` 用法错。诊断四段 + `evidence` 里已经是原始数值, 别手算(`refs/diagnostics.md` 有 25 个码的档位与修法)。
4. **density 警示逐条过** —— 设计期声明过的跳过; 没声明的问一句"是漏写还是没想到"。⚠ 它**警示不拦出口**, 不是命令(见 `refs/diagnostics.md` 第三节)。
5. **栅格化看一眼** —— `svg2png <in.svg> [out.png]`: 门禁只管几何, **字会不会被缩到读不动它不看**。外来 SVG 整张靠 CSS 变量上色时先 `svg-varflatten`(否则渲成黑底黑块且 exit 0)。
6. **交付尺寸** —— 根 `<svg>` 的 `width` 就是读者看到的大小, 经验档 ≤900(细则见上文「交付尺寸」)。
7. **门禁审不到的自己扫一遍** —— 盒外图标(`above`) / 网格底纹 / `embedAsset` 素材**不进净空门禁**(盒内 `inline-left` / `inside-top` 与组标题 `GroupIcon` 已纳入 `nodeFit` / `label_fit` / `groupLabelRect` 保护); 忘记重测 HTML 走 `sceneStatus`; 出图后顺手 `grep NaN 产物`。

**三种"完成"互不蕴含, 别互相顶替**(这一节真正的骨架):

- `audit` 全绿证明的只是**几何**(正交 / 净空 / 重叠那些量);
- 栅格化把产物变成人眼能看的东西, 但"**看到了**"不等于"**评审过**" —— 瞥一眼不算评审;
- 好不好看、读不读得懂、表意对不对, 只有**人或有视觉能力的评审者**能判。门禁全绿的图照样可能丑、可能表达错。

所以交付时分开说清楚: **几何过了(附退出码) · 尺寸是多少 · 视觉我看了 / 没看**。⚠ 不许把"门禁全绿"说成"图没问题" —— 前者只管几何; 也不许把"我看了"说成"我评审过了"。

## 边界(别越界)

- **core 不猜意图** —— 层序 / 端口 / 折点 / 分组全是作者决策; `via` 是**声明**不是避障
- **有些墨迹天生不进门禁** —— 盒外图标(`above`) / 网格底纹 / `struck` 叉线都不进净空审计(它们是压在版式上的墨迹, 不是参与排版的对象)。要是图说"这两块别贴太近"就自己用 `cardFit` 的 `block` / 列距留位 —— **别指望门禁替你喊**。反之, 紧凑架构/卡片图请优先用 `placement: 'inline-left' | 'inside-top'` 与 `GroupIcon`, 它们落在盒内/组标题盒内, 全程受门禁保护
- **门禁审不到的东西别指望它** —— 忘记重测 HTML 走 `sceneStatus`; 出图后顺手 `grep NaN 产物`
- **择优不是门禁, 门禁也不是择优** —— 前者回答"哪个更好"(不拦出口), 后者回答"能不能出"(不排先后); 别拿代价向量当第二道门禁, 也别指望门禁告诉你"这条边画得丑"
- **只有改内核时才读源码** —— 出图遇到问题时先查本页; 图型看 `refs/recipes.md`, 函数看 `README.md`。三处都没有才是内核缺口, 记进 `ROADMAP.md`, 不要硬猜
