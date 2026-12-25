---
name: svg-infovis-pitfalls
description: "svg-infovis 的实测误用表: 59 条「这么写会坏 / 该这么写 / 坏成什么样」, 每行都来自一次真实翻车(数字是当时实测的)。图看着不对劲但门禁全绿、或想少返工一次时翻这一份"
tags: [svg-infovis, pitfalls, mistakes, audit, reference]
date: 2026-12-01T18:40:00+08:00
---

# 常见误用(实测踩过的那一面)

> 本文只写**写错了会怎样**; 「该怎么写」在 [`../QUICKREF.md`](../QUICKREF.md), 门禁码的含义在 [`diagnostics.md`](./diagnostics.md)。
> 每一行都是实测翻车记录 —— 中列是当时改对的那一笔, 右列是代价(px / 条数 / 渲染结果)。**别把它当风格建议, 它只是账单。**

## 一张表: 症状 → 正解 → 代价

| ✗ 这么写 | ✓ 应该 | 后果 |
|---|---|---|
| `fromPort: { side: 'bottom', at: 0.9 }` 当比例用 | `t: 0.9`(比例) 或 `at: <绝对 px>` | `at` 是**绝对坐标** → 端口落到 x=0.9, 边横穿整张图(实测) |
| `nodeFit({ fontSize: 12 })` 算盒, 节点不写 `fontSize`(缺省 13) | 同源: 两边都 13, 或都 12 | 盒宽差 **11px** → `label_fit` 报溢出 **18.8px** |
| 按 `standard` 算盒, 按 `showcase` 出图 | `nodeFit({ level: 'showcase' })` | 可用宽差 8px → `label_fit` 照样溢出 |
| 只打 `d.code: d.message` | 连 `d.evidence` 一起打 | 净空 `0.00px` 的原始矩形本就在 evidence 里 |
| 布局靠心算 / 自己写 debug 脚本 dump rect | `describeScene(scene)` 或 `bun run scripts/inspect.ts <file>` | 按 `curY += 180` 累加而盒高实为 **229** → 四个框互叠, 只好临时写脚本 dump rect 对坐标 |
| 端口**有语义**(每条边必须从自己的口出)却全写**同一个** `lane`(或都不写) | 整束交给 `assignLanes(reqs)` | 端口摊开时中段共线是**真丢信息**(读者追不出哪条进哪条出)→ `edge_overlap` error(实测 5 条边报 10 条); 手算 N 个值要同时满足"各自可行域 + 两两错开", 于是人**放弃画边** |
| 一束 fan-out 边都吃**同一个**端口, 看到"共线了"就想一条条错开 | **什么都别写** —— 那是主干 + 水平总线, 门禁认得(「分叉 / 汇合」豁免) | 共享端点模式下"自动中线全相同"是**特性**不是事故: 零手工长出树形图(260920)。错开掉反而得到一束挤成一团的平行线(三态对照见 `examples/checks/lanes-fanout.ts`) |
| `via` 点离盒边 < 18px | 挪到 stub 之外 | 吐自重叠折线(先走满 stub 再回退) + `viaInfeasible` |
| 同层多列组框(并排的几栏), 列距 ≤ 56px | 列距 **> 56**(派生框两侧各吃 28) | 派生框**必然交叠** → `cluster_overlap` warning(实测 260919: 列距 28/30 全中招)。竖排的组间距同理要看标签占位 |
| 组框里想"框顶多留一点给标题" | 要么 `frame: 'declared'` 手工给框, 要么把标题挪到 `'outer'` | 派生框的顶永远是 `成员顶 − 28`; 想留 40+ 给 inner 标题只能声明框(否则标题压节点 → `text_overlap`) |
| `bounds(children, { pad })` 算完框**再**交给 `fitGroupFrames` 派生 | 二选一: 框是版式 → `bounds()` 算好写进组框 `rect` + `frame: 'declared'`; 框跟随内容 → 只交给 `fitGroupFrames` | **pad 两次**(算出的 28 再被派生吃一次) → 框比该有的大一圈, 成员与框线也离得莫名远 |
| 用 `bounds()` 绕过 `fitGroupFrames`(成员后来挪了, 框没跟着动) | 内容先摆好就该派生: 组框 `rect` 给占位, 交 `fitGroupFrames(scene)` 刷 | 组框与成员**脱钩** —— membership 自洽与四条 cluster 门禁的前提没了 |
| 把 `metrics` 的 `-1` 读成"通过" | `-1` = 未测量 | 把"没量"当"没问题" |
| `catch` 后正常返回 | `process.exitCode = 1` | 门禁在 shell 层失效, `&&` 链揣着坏图一路过 |
| `> out.svg 2>&1` | 诊断走 stderr, 图走文件 | 诊断霸占文件头部, 且 **exit 0** |
| 菱形节点给 `t: 0.3` 摊多条出边 | 菱形只有四个**面中点**落在轮廓上, 一个面一条边; 三路分叉交给矩形 | 端点跑到菱形外的空气里, 边像悬空长出来 |
| 拿 `portPoint` / `rectFace` 的**面中点**当菱形边的端点 | 走 route: `routeOrthogonal({ ..., fromShape: 'diamond' })` 端点自动回缩到**可见尖端**; 手工取点: `nodePortPoint('diamond', rect, side)`(`shapes/node`) | 数学顶点 ≠ 可见尖端: 圆角沿平分线内缩 `r·(1/sin(half)−1)`, 宽菱形左右锐顶点内缩 ~19px(261009 实测), 水平边悬空; 上下钝顶点 <1px, 所以竖边看起来没事 |
| 改 `SceneEdge` 想给边加虚线 / 换端点形态 | `tryExport(scene, { edgeStyles: { e1: { dash, width, end } } })` | `SceneEdge` 只有 `id/points/from/to/label/tone` —— 那四项在 scene 里没处放。⚠ `edgeStyles` / `nodeStyles` / `groupStyles` **都是 `ExportOptions` 的字段**: 写进 `Scene`(或喂给 `exportScene` 的第二个参数以外的地方)**不报错也不生效**, 产物只是悄悄退回主题默认值 —— bun 不做类型检查, 只有 `tsc` 报 `TS2353`(260920 实测踩中两次, 产物"看着正常"骗过了肉检) |
| 想给节点"浅色强调底"(角色框: 上下文/状态/当前步) | `variant: 'tint'`(**语义槽**, 进 scene 或覆盖表) | 学术图三态 outline/tint/solid 的中间档(260919): tint 填充 + solidBorder 深描边; 只有 outline/solid 时要么太素要么太重 |
| 节点标签 / 旁注 / 边标签要两行 | `label` / `sub` / `SceneText.text` / `edgeLabel` 的 content 里直接写 `\n`(260920 起渲染同拍拆行, 与 `label_fit` / `nodeFit` 同源; **边标签 260923 接通**, 旧口径"遮罩片只吃一行"已废) | 此前"审计认可、渲染不拆"是欠账, `sub` 那份是同病灶的第二半(度量子按行、渲染发整串 ⇒ 盒窄字宽且**门禁全绿**)。⚠ 边标签多行**改了字节**: 检测盒高换了公式 ⇒ **所有 `edgeLabel` 产物的字节都变了**, 下游照新字节重出(数与来龙去脉见缺省值表的 `LABEL_BOX_DEFAULTS`)。活体: `examples/gallery/academic-figure.ts` 的 `loop` —— 双行说明从两条 `SceneText` 收回 `labels[]`, 代价是 `SceneLabel` 没有 `weight` 槽、主/次字重差随之消失(明写的取舍) |
| paper/mono 主题里写 Unicode 下标(ₜ/₋₁) | LaTeX 记法(`o_t` / `Σ_{t-1}`) | mono 字体 + rsvg 管线**没有字形回退**, 实测 tofu(260920) |
| 想画 phase band / region 这类**纯视觉分区框**(泳道线横穿是常态) | `SceneGroup.noCheck: true`(别写 `contains`) | 缺位时 `cluster_border_clearance` 把"泳道线横穿 band"判成切断分组(实测 12 条 error) —— 组框语义是"这些属于一伙", 纯版式框不成立, 得显式豁免 |
| 想换全局字体 | `THEMES.<mode>.fontFamily`(主题级)或出口 `opts.fontFamily`(覆盖) | 三级取值: 出口覆盖 → 主题槽 → sans 栈; 内置 light/dark 无槽, 字节不变 |
| 想画"这格被废除"(ghost) | `SceneNode.struck: true`(红 X 语义槽) + `opacity`(淡化), 进 scene | 裸装饰函数在 `sceneChildren` 唯一映射下**没有合法注入点**; `struck` 由出口统一渲染, 叉线不参与净空审计 |
| 想在 `Scene.texts` 里上色 / 加粗 | `SceneText.color` / `weight`(260919 进 scene) | 此前 `SceneText` 没有色槽只能绕小节点; 现在标题/警示注直接写(缺省仍 `theme.label` / 400, 老产物字节不变) |
| 边标签比两端节点的间距还长 | 缩标签, 或把这段间距拉到 > 标签宽 | `text_overlap`: 标签同时压住两端节点(实测间距 132px 装不下 157px 的标签) |
| 盒宽/列宽手定一个"看着舒服"的数(如 392) | `Math.max(...全部内容 fit.w) + 16` —— 两列等宽就取全局 max | ⚠ **门禁只查"装不装得下", 不查"空不空"**: 实测列宽手定 392 而内容只需 263 → 每格左右各空 96px, 而 audit **0 error / 0 warning 照样全绿**。这是 aesthetics 说的"门禁管不着的那半"的又一实例 —— **唯一发现手段是栅格化后目视** |
| `new URL('./x.svg', import.meta.url).pathname` 当落盘路径 | `fileURLToPath(new URL('./x.svg', import.meta.url))` | `URL.pathname` 会 **percent-encode**: 路径含**空格**或 `~` 时吐 `%20` / `%7E` → `writeFileSync` **ENOENT**。磁盘上任何带空格的目录都会撞上它, 想"产物归脚本自己写"就用 `fileURLToPath` |
| 序列图给消息边写 `from`/`to`(想表达"这条消息属于谁") | 留空; **泳道线**才写 `from`/`to` | `port_crowding` 的 `shared_projected_port` 把"端点在盒外"读成手写错误 —— 而序列图的端点天然在盒外: 实测 8 条消息报 **9 条 error**(端点相距 392px 也照报)。走 `templates/sequence.ts` 不会撞上 |
| 一条边是**版式基准线**(泳道线 / 坐标轴 / 扫描线): 撞上节点是常态, 那条判据对它根本不成立 | `SceneEdge.noCheck: true`(260920) | 缺位时 `edge_node_clearance` 把"泳道线被自己的装饰骑住"读成"线压着盒子走"(序列图激活条实测 3 条 error, 穿透 392 / 112 / 56px)。⚠ 豁免面**只有穿盒这一档** —— 正交 / 折回 / 端点贴盒 / 共线 / 端口拥挤与文本可读性全照旧, 它不是免死金牌(举证 `test/edge-no-check.test.ts`) |
| 序列图要画**激活条**(泳道线上的纵向圆头竖条: "这一列这段时间在忙") | `templates/sequence.ts` 的 `activations: [{ actor, from, to }]` —— **消息下标**区间, 不是像素 | 手写的话三件事都得自己算: 条的 y 由起止消息行反算 · **该列 lifeline 必须标 `noCheck`**(条骑在线上) · **`barW/2` 要小于 `msgInset`**(否则消息端点落进条里)。⚠ 层序固定"边在节点之上", 所以那截泳道线**看得见**地走在色条中央 —— 要彻底看不见只能把 lifeline 按条区间分段(代价: 一条泳道线在数据里碎成 N 条边) |
| 一张图里并排铺**两种网格**(或同页 inline 多张带网格的图) | 每处显式给 `id`(`opts.grid.id` / `GridProps.id`) | 缺省 id 一律 `md-grid`, 而**重复 id 下 `url(#md-grid)` 全解析到第一个定义** —— 实测 `examples/labs/style-lab.ts grid` 四格(线10 / 线8 / 点14 / 点10)整片渲染成**线 10**, dot 格纵向量到的间距是 10 不是 14。⚠ 一图只铺一种网格时最常见的写法(不传 id)没事。**判据**: `test/style-lab-grid.test.ts`(四格 id 两两不同 + 零 `transform`) |
| 用 `SceneEdge` 画**分隔线 / 泳道线 / 坐标轴**(不是关系边) | ① `noCheck: true` ② 样式里**必须写 `end: 'none'`** | `edgeShape` 的缺省端点是 `arrow-triangle` —— 不写就在基准线**右端长出一个三角**(260920 实测: 三条段落分隔线各长一个)  |
| 关系边**走在基准线上**(候选线 / 泳道线 / 分隔线是同一条几何线 —— 比如管道网格的 pipe、时间线的轨) | ① 基准线是**候选线**: 关系边占走的那一段**就别画基准线**(按区间挖断, 断口 ≥7px, 让关系边"点亮"那一段) ② 基准线是**版式分区**: 让关系边错开 **≥8px** | 两条同向共线重叠 ≥8px 就是 `edge_overlap` **error**(画成一条, 信息丢了); 同向近平行(垂距 >0 且 <7px、投影重叠 ≥8px)是同码的 **warning** 档 —— 相邻太近同样读成"贴着基准线跑"(活体段注 `examples/gallery/lifecycle-agent-run.ts:226`, 那是 lane 落在分隔线 12px 外的实测记录)。⚠ 挖断只改"哪几段画", 折点列一字不动(它仍是 `routeOrthogonal` 吐的那份) |
| 想画"阶段带"(lifecycle / 状态机的段落) | ✅ 有骨架: `templates/lifecycle.ts`(分隔线 / 标签槽 / 走廊全由它算); 手写则分隔线走上面那行, **段落标签放左边槽**, 竖向脊柱要落在标签 x 区间**之外** | 脊柱落进标签盒 = `text_clearance` error(模板那条实测坑记的是同一件事)。另: 同列上下两状态之间**要留走廊**, 否则中间那条边只能绕行(参照实现的坏法; 加 `via` 绕过去门禁全绿, 所以判据在 `test/lifecycle-agent-run.test.ts`) |
| 想给画布加底纹 | `tryExport(scene, { grid: { style: 'line' \| 'dot', step, color, opacity, width } })` | `undefined` = 不铺(老产物逐字节不变); 它不进 scene、**不参与 audit**(网格是版式不是信息)。dark 主题**刻意不带**底纹, 想要就自己给(活体: `examples/gallery/lifecycle-agent-run.ts` 用 `rgba(148,163,184,0.06)` 的细线格) |
| 想按 scene 的 id / 语义槽给**产物**挂抓手(CSS 动画、外部脚本按元素找目标), 于是去数产物顺序 / 写 `:nth-child` | `tryExport(scene, { hooks: true })`(260926 起) | 缺省**关**时产物一个抓手都不吐 —— scene 的 id / tone / variant / shape 过完渲染映射全不落盘。开了: 每个元素的顶层元素带 `id`(scene id 原样透传)+ `data-kind`(`node` / `edge` / `group` / `label` / `text` / `embed`), 节点另有**恒吐**的 `data-form`(`rect` 也吐: 选择器不该猜缺省值)与**有值才吐**的 `data-tone` / `data-variant`。⚠ 它只改属性, **一个像素都不动**(六张真实图逐像素对账); 缺省关那条"逐字节不变"是对账基线, 所以开了就是**换了产物字节**; 不进 audit(门禁读 scene 不读产物) |
| 要按内容反算间距 / 列距 / 图例宽度: 得先知道"这块标签多宽" | `labelBoxSize(content, { fontSize?, padX?, padY? })` | 它是遮罩片尺寸的**唯一来源**(与 `edgeLabel` 上屏那块、audit 的 `labelRect` 逐字同源), 多行(260923)按 `\n` 拆行算 —— 公式与缺省系数见上文缺省值表的 `LABEL_BOX_DEFAULTS`, 高不再是"字号 + 2×padY"。⚠ **宽高口径不同源**(260925): 宽吃 `measureText`(宁宽不窄), 高吃**墨迹**行高 1.15em —— 反算列距只用宽, 别顺手把 `.height` 当成"行盒高"去用。⚠ 别自己估宽(两份口径必然漂), **也别造一条假边喂 `edgeLabel` 再抠 `.width`** —— 260920 之前 `templates/sequence.ts` 就是这么绕的, 缺口已补 |
| 自建旁注(`Scene.texts`)的 rect: 拿 `measureText(整串)` 量多行文案 | **逐行量 + 走 `rowBlock`**: 宽取最宽行、高取行块并集(与 `nodeShape` / `SceneText` 的渲染**同一份堆法**), `align` 决定 rect 哪条边落在 `at` 上 | `measureText` **不拆 `\n`** —— 整串喂进去量到的是"所有行拼成一行"的宽, 检测盒比真墨迹窄, 于是 `text_overlap` / `text_clearance` 全绿而字压在别人身上(260920 自建 helper 实测踩中; 三处示例的旁注 helper 也都只处理单行)。同族: `nodeFit` 的 `lineBox` 才是"拆行量宽"那一层 |
| 想在 `Scene.texts` 里说清"这段字属于谁"(或让它别报自家边的净空) | `SceneText.owner = { kind: 'node' \| 'edge' \| 'group', id }`(`textNote({ owner })` 原样透传) | 它只做两件事: **声明归属** + **收窄豁免面**;**不做落位**(位置仍由 `rect` 说了算), 也没有 owner 继承。唯一豁免面 = `text_clearance` 里**命中 `owner.id` 的那一条边**(与 `SceneLabel.ownerEdge` 同规定) —— `kind: 'node' / 'group'` **什么都不豁免**: 那段字压在节点盒上照旧 `text_overlap`, 压别的线照旧 `text_clearance`。活体: `examples/gallery/academic-figure.ts` 的 `discard` 图注 |
| `owner_ref` error: 归属引用不存在 | 按 `evidence` 的 `ownerKind` / `ownerId` 对账本 scene 的 id(修法 `fix-owner-id` 的 hint 里会列候选 id), 或 `drop-owner` 承认这段字不归属任何对象 | 四种各报一条: 指到的 id 在本 scene 里不存在 / `kind` 不在词表(`node` / `edge` / `group`) / `id` 不是非空字符串 / `owner` 根本不是 `{kind, id}` 对象。⚠ 幽灵归属贵在**假安全感**: 豁免静静失效, 而作者以为"我配了归属、压自家边不算事", 于是去猜别的旋钮。`drop-owner` 的代价是那段字压到任何一条线都得自己让开。读数板 `texts` 行会打 `owner=<kind>:<id>`(在 `anchor=` 与 `fs` 之间, 没声明就没有) |
| 自己写 spec 驱动的函数(模板 / 场景脚本), 手上又攒出"缺省回落 + 逐个校验"的样板 | `resolveKnobs(shape, defaults, spec)` 一行收齐 | 键集由 `defaults` 决定 —— **那张缺省表就是旋钮的声明**; 只守调用方给的值, 非有限 / 负值当场抛(提示同 `assertFiniteRect`: 尺寸不是增量)。⚠ 代价: 拼错的旋钮名被静默无视(tsc 拦得住字面量, JSON 进来的拦不住, 用例 `test/guard.test.ts` 把这个代价钉住了) |
| 手工推导了落位, 却"先建 `SceneLabel` 再把 `at` 覆盖掉" | `edgeLabel(edge, text, { at })` | 先建后改等于请 core 算一个马上被扔掉的落点, 而且从调用点上看不出"这个落位是自定义的"; `at` 一给, `labelAnchor` 整段让位(也不再读 `dy`) |
| 节点带图标(图标在盒**上方**), 边却拿**卡片盒**当端口 | 端口对着 `iconInkRect(card, { size, gap })`(整块的外廓) | 线从图标身上穿过去, 而 **`edge_node_clearance` 一声不响** —— 图标压根不是节点盒、不进净空门禁。活体: `examples/gallery/ontology-icons.ts` 的 `at(id)` |
| 卡片正文不写 `weight`(节点缺省 **600** = 标题档) | `weight: fit.weight`(`cardFit` 产出 = 400) | 盒按 400 算、字按 600 画(估宽差 **3%**)→ 长行照样 `label_fit` 溢出。同族: 字号同源(`cardFit({ fontSize })` ↔ `SceneNode.fontSize`)、档位同源(`level`) |
| 同一对实体上两条关系, 手写两条边各给一个 `at` 偏移 | `routePair({ ..., gap })` + `pairLabels(pair, [关系A, 关系B])` | 手算偏移**必然不平行、间距必然不等**(实测 `at` 差 3px 就能看出来); 成对路由是"中线跑一次 + 沿法线平移 ±gap/2", **凭构造保证平行**。`pair.onFace` 报"端点滑出面"但不替你挪端口(端口是作者决策) |
| 竖线 / 斜线旁的标签**一律**沿线旋转(中文也照转) | **先看文案语种**: 拉丁文 / 数字 / 短缩写 → 沿线旋转(`edgeLabel(..., { rotate: labelAngle(pts) })`; 成对双线由 `pairLabels` 内置, 但它的角度**恒取 `labelAngle` —— 没有横排旋钮**); 中文 / 日文这类"竖排要一列读下来"的 → **横排**: `edgeLabel(edge, text, { at, rotate: 0 })`, `at` 自己按线的**旁侧**算(让开 = 线宽/2 + 半个字高 + 呼吸位)。成对双线要中文横排, 目前只能 `routePair` + 两次手算 `edgeLabel` | 判据不是"竖线就得转", 而是"转过来读着顺不顺": "Flown By" 顺, 中文四个字竖着读要歪头。⚠ `rotate: 0` 与不传等价(`edgeLabel` 用真值判断, 0 不落字段)。角度归一化到 `[-90, 90)`, **竖线一律 -90°**(文字永不倒着写)。⚠ 旋转是**本仓自产产物里唯一**用 `transform` 的地方 —— 审计取的是旋转后的轴对齐包围盒(`labelRect`), 两边读的是同一块地方, 不是双源。(这个"唯一"260925 才立住: 并排四格底纹从前借 `<g transform="translate(…)">` 把一格整体平移, 是 `geometry/box.ts` 红线「不做嵌套坐标系」上最后一个活体违例, 现已拆成绝对坐标 + 逐格 `origin` —— tile 相位钉回各自格角, 栅格像素零差, 判据 `test/style-lab-grid.test.ts`; 外来素材 markup 里的 `transform` 是原样透传, 不计。) |
| 以为落单的 `**` 也是加粗开关(如 `Object: **JFK** (**推定**)` 之类写歪一处) | 落单的 `**` 是**字面星号**; 只有**成对**的才开关加粗 | 旧解析见 `**` 就切换: `a ** b` 会把星号吞掉、还把后半段误加粗。现在 `runs.join('') === plainText(text)` 是硬不变式(度量与渲染同一份, 见 `geometry/inline-text.ts`) |
| 想给一行字里某几个字加粗 / 斜体 / 删除线 / 换个色, 于是**拆成多个 `<text>` 元素**自己累加 x | 就在**一个内容串**里写标记: `**粗**` / `*斜*` / `~~删~~` / `[字]{rose}` | 拆成多个 `<text>` 的段间距由你的估算宽决定, 而渲染器用的是真字体 —— 两把尺子必然在接缝处露出破绽(挤在一起或裂开一条缝)。`<tspan>` 让渲染器自己接。⚠ 标记**紧贴内容**才算: `agent/* 与 tools/* 瀑布` 是两个通配符不是斜体(260925 实测: 少了这条判据, 两张既有架构图的星号被吃掉、盒宽跟着变小) |
| 素材名写 `iconAsset('plane.svg')` / 传个路径 | 名字是**不带扩展名的 kebab-case**: `iconAsset('plane')` | 拿不准概念用 `findIcon('airplane')` 找名字, 全量名字走 `iconNames()`(读包内 `tags.json`); 传错当场抛而不是给你一个空图标 |
| 自己的 SVG 素材里有 `<g>` / `transform` | 先拍平(Inkscape / `svgo --pretty`), 或换一张 | `parseIconSvg` 见到就抛 —— 静默跳过等于画出一个**少几笔的图标**, 而图上没人看得出丢了一根线 |
| 一整幅外部 SVG(echarts 图表)也想喂 `parseIconSvg` | 走**素材链**: `embedAsset(svgText)` → `scene.embeds`(嵌套 `<svg>`, 内部标记原样透传) | 那套解析器只认七原语且零 `<g>` / 零 `transform` —— 实测 echarts 四份产物**全在第一个 `class` 属性上抛**。别为一条支路把它撑开 |
| 两个素材(或同一张图放两份)不给前缀 | `embedAsset(svg, { name: 'left' })` / `{ idPrefix: 'left.' }` —— **各给不同的** | echarts 的 id 从 `zr0` 起算(`id="zr1-c0"` + `url(#zr1-c0)`), 同前缀时 `url(#…)` 全解析到**第一份定义**上: 看着两张图各画各的, 实际第二张的裁剪/引用全走第一张 |
| 想"顺手把素材的 markup 重新缩进一下"(为了产物好读 / diff 好看) | **一个字都别动** —— `serialize` 对它不做任何格式化 | `<text>` 元素内部的首尾空白会真影响渲染: 给居中标签插一个换行, 文字就被推偏一格, 而图上没人看得出这是"排版美化"干的 |
| 手搓 `Scene` 时把素材摆上屏, 却只顾着给节点 / 边算包围盒 | 素材的 `rect` 也要进 `contentBounds`(用 `exportScene(scene, { fit: true })` 就自动带上) | 少了它 `auto-fit` 会把整块图表裁掉; 而素材不进净空门禁 ⇒ **没有任何门禁会喊**(只有 `single_svg` 在越出画布时报, 而 fit 之后它也没了) |
| 以为"素材进了 scene 就有人管它压没压着别人" | 别指望 —— 素材**不进任何净空门禁**(与图标 / 网格底纹同档), 边与标签压在图表上现在**无人管** | 想让线与图表保持距离是**作者留位**(面板列距 / 端口位置); 这条缺口记在 `ROADMAP.md`, 要收口得先按纪律 9 举证 + 纪律 11 给旋钮 |
| 把整页标题 / 副标题 / 来源脚注 / 画布底色 / 外圈留白一起烘焙进 SVG, 再嵌进 HTML / PDF / md | 图表只画主体(面板 / 图例 / 坐标 / 标注), 背景透明; 标题、图注、来源、页边距交给宿主 HTML / CSS / caption 管 | 宿主再套标题 → 双重标题、底色冲突、改版式要改图源; 裁掉外圈时还容易切掉描边 |
| 裁掉画布边距时把 `viewBox` 贴内容边框 | 按当前生成物的**实际 bbox + 描边外扩**裁: 描边外伸半个 `stroke-width`, 至少留 2×最大描边 + 4–8px(实测留 8px 稳妥, 2px 仍切底边) | 描边中心线在路径上、一半在路径外 → 卡片圆角 / 汇总条少一条边; SVG 根视口裁切, 门禁不报 |
| 裁 crop 靠旧坐标 / 印象写死(不从当前 SVG 量 bbox) | 用当前生成物算 bbox(含 path 控制点与 stroke)或改场景源码重新导出 | 实际底边 y=1137 仍按 1125 裁 → 切掉 10px 底边, 图上只缺一条边、肉眼易漏 |
