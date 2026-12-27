// =====================================================================
// scene · 场景契约 + 可重建的几何缓存
//
// ⚠ **本文件头分两段读**: 上段是**现行宪章**(仍然有效), 下段是 **HTML / blink 量框路线的存档**
// (该路线已废弃, 论证留在仓内只为"有人再想一遍时少走一趟")。现在的决策权威是**作者手写的声明**
// (见 QUICKREF「30 秒起手」), 不是 HTML —— 别照下段去理解本文件。
//
// ── 现行宪章 ────────────────────────────────────────────────────────
// ① **scene 是缓存不是决策源**: 层 / 顺序 / 分组 / 坐标全由作者的声明给出, core 不猜意图; 这里只存
//    可重建的度量产物(bounds)、边表与诊断快照。所以本文件没有、也不许有 order / group 之类的
//    决策字段 —— 要改序就改作者的声明。
// ② **陈旧缓存不许静默出图**: 版本号 + 逐节点来源 + 源指纹三件套(机制在存档段)仍在, 判决口
//    `assertFreshForExport` 装在 `exportScene` 里 —— 门禁是真焊上的。⚠ 但**当前无触发方**
//    (`applyBounds` 全仓只有 `test/` 引用它): 主路径是作者手写 scene, 天然新鲜。机制留着是因为
//    "陈旧缓存不许静默出图"这条契约迟早要有出口。
// ③ **纯函数**: 不 mutate 入参, 一律返回新对象 —— 便于 JSON 字节比对与 golden。
//
// ── 存档: HTML 决策层 + blink 量框(已废弃; 别复活, 也别照它改本文件) ────
// 曾试图让决策活在 HTML 骨架里(DOM 父子关系与 class), scene 存 CDP 实测的 bounds。两条契约钉死了
// 它: ①决策权威单源在 HTML, 可重建的 scene 不得持有决策; ②**scene 过期是定时炸弹** —— 两类事故
// 都真发生过: (a) agent 手改 bounds 后又重测, 手改值被静默覆盖; (b) agent 改了 HTML 忘了重测,
// export 出旧 bounds。焊法 = 版本号 + 逐节点来源: HTML 落盘推进 `html_rev`, 几何写回推进
// `scene_rev`, 每节点带 `bounds_source`; 写回遇 `manual` 节点跳过并报 warning(`force` 才覆盖),
// 遇 `estimate` 节点**不许跳过**(与 manual 规则相反)。
//   · **版本号语义**: 两条 rev 共用**一条单调时间线**, 每次推进取 `max(两值) + 1`, 不是各自独立
//     自增。理由是个可复现的反例: 连续重测两次(`scene_rev` 追过 `html_rev`)之后 agent 改了 HTML ——
//     独立自增的实现会算出 `html_rev <= scene_rev` 而放行, 恰好漏掉上面第 (b) 类事故。
//   · **源指纹(260918)**: 计数只知道"落过盘", 说不出"内容变没变"(同一轮改了又改回、或没变的重存
//     都会被判陈旧)。判决换口径: `html_hash` = 当前决策源的 `sha256(语义字段)`, `scene_hash` =
//     **最近一次写回时**那一版源的指纹; 两侧都在就只比指纹(相等 = 缓存量的正是这一版源 → 放行),
//     缺任一侧才降级回计数比较并出 warning(旧文档兼容, 不破坏既有数据)。决策源由调用方交给
//     `markHtmlChanged(scene, source)`: 一段源文本(HTML / JSON)或结构化语义字段 —— core 不读盘也不
//     解析 HTML, 只把这份输入规范化成**字节确定**的指纹(CRLF / 行尾空白 / HTML 注释 / 键顺序
//     一律不进哈希)。`html_rev`/`scene_rev` 保留: 旧文档降级比较 + 人读时序。
//     回归: test/scene.test.ts 的"源指纹"五条用例。
// 废弃理由与"为何最后选了 `measure` 估宽"见 docs/blink-archive.md 与 docs/internals/architecture.md。
// =====================================================================

import { type Pt, type Rect, codepointSort, rectBottom, rectRight, round1 } from './geometry/vec.js';
import { type Diagnostic, groupLabelBox } from './knives/audit.js';
import { GROUP_FIT_PAD, type ClusterTier, declaredMemberIds, isDeclaredFrame, memberRef } from './knives/cluster.js';
// Scene 协议字段引用的语义/素材/形状词表全部走纯 `import type`: 不为类型契约新增任何运行时模块边
import type { Tone, Variant } from './theme.js';
import type { NodeAlign, NodeShapeKind } from './shapes/node.js';
import type { GroupIcon, NodeIcon } from './shapes/icon.js';
import type { SceneEmbed } from './shapes/embed.js';
import type { GroupLabelPlacement } from './shapes/group.js';

// --- 契约类型 ----------------------------------------------------------

// Scene 协议核心类型(Scene / SceneNode / SceneGroup / SceneEdge / SceneLabel / SceneText / SceneOwner / FrameSource)
// 真身定义在本文件(261224 由 `knives/audit.ts` 回迁): 渲染面、审计面与作者读的都是这同一份类型,
// `knives/audit.ts` 只做 `import type` + `export type` 反读与再导出, 不再另立一份 Scene 契约。

export type SceneNode = {
  id: string;
  rect: Rect;
  /** 主标签(可含 `\n`: 逐行照画 —— 宽按最长行算、高按行数给, 三处同源) */
  label?: string;
  /**
   * 次标签(小两号、更淡, 主标签行块下方, **同样支持 `\n`**)。**进 scene 才能被 `label_fit` 审到** ——
   * 与 `texts` / `group.labelRect` 同一条教训: 看不见的东西没法审。
   *
   * ⚠ 盒高这一侧没有门禁(`label_fit` 只判宽): 盒一律走 `nodeFit` 反算, 别手写 rect。
   */
  sub?: string;
  /** 主标签字号(缺省 13, 必须与 `nodeShape` 的缺省同源, 否则门禁量的是另一个盒子) */
  fontSize?: number;
  radius?: number;
  /**
   * 节点肤色 —— **语义位, 不是样式参数**(260918 进 scene)。
   *
   * 判据: 参照实现的设计是"组件 schema 里**零样式词汇**, 颜色由节点 `type` 推出";
   * core 没有 `type`, **`tone` 就是那个语义位的替身**(类型 → 肤色), 所以它该跟几何一起进 scene
   * —— 与"scene 自解释"一致。样式参数(字号 / 圆角 / 单点 fill·stroke)继续留在调用方的覆盖表。
   *
   * 为什么必须进 (`作者写了却不上屏` 同族第四次): 过去 `tone` 只能靠 `ExportOptions.nodeStyles`
   * 逐 id 注入, 于是**作者在数据表里写的 tone 是死数据** —— archify 复刻实测两张 SVG 只有 7 个色值、
   * 全是 slate 灰阶, 一处 emerald / amber / rose / violet / teal 都没有; 连带 `NOTES §7.1`
   * "7 槽 tone 跟 archify type 一一对应"这个对齐点在产物层面是假的。
   *
   * 不进审计: 颜色不是几何事实(决策 14) —— 这里**不加任何门禁**, tone 只被渲染面读。
   */
  tone?: Tone;
  /**
   * 描边(`outline`, 缺省)还是实色底(`solid`)。**与 tone 同属那个语义位**:
   * 主题约定里 `solid` 只用来表达强调, 而"这一格是强调"是作者的**语义声明**(参照实现里就是
   * 另一种组件 type), 不是事后调色 —— 半个语义位留在覆盖表里, 只会让"哪一格该抢眼"重新变成
   * 一处看不见的决策。所以它跟 `tone` 一起进 scene, 由作者在 scene 里点。
   */
  variant?: Variant;
  /**
   * 节点**形状**: `rect` 圆角矩形(缺省) / `diamond` 菱形(判定) / `cylinder` 圆柱(数据存储)。
   * 与 `tone` / `variant` 同属那个**语义槽**(这一格在图上是什么角色) —— 三种形态的几何 bbox
   * 恒等于 `rect`, 但"我是菱形"这件事推不出来, 只能由作者点。
   *
   * 为什么必须进 scene(260919, "作者写了却不上屏"同族第五次): 形状过去只能靠
   * `ExportOptions.nodeStyles[id].shape` 进图, 于是复刻图那类"在数据表里声明形状"的写法里,
   * 菱形 / 圆柱是**死数据** —— 与 `tone` 当年一模一样。覆盖表仍是逐 id 逃生口(优先级更高)。
   * 不进审计: 形状是语义不是几何事实(决策 14), 这里不加门禁, 只被渲染面读。
   */
  shape?: NodeShapeKind;
  /**
   * 整节点淡化(0~1)。**语义槽**(260919): ghost 处理("这格已废弃")的一半, 与 `struck` 配套。
   * 与 `tone` / `variant` 同族进 scene, 不进审计(不是几何事实), 只被渲染面读。
   */
  opacity?: number;
  /**
   * 废除叉(红 X 压盒)。**语义槽**(260919): "这格被废除"是图在说什么 —— 与 `tone` 同族,
   * 进 scene 由出口统一渲染(裸装饰函数没有合法注入点: `sceneChildren` 是渲染面唯一映射)。
   * 不进审计: 叉是装饰线, 故意压在节点身上, 净空门禁不该管它。
   */
  struck?: boolean;
  /**
   * **主标签的字重**(缺省 `NODE_TEXT_LAYOUT.weight` = 600 标题档)。
   *
   * 为什么进 scene: 「这一格是标题还是正文」是**语义**, 而它同时是一个**几何量** ——
   * 400 与 600 的估算宽差 3%, 于是 `label_fit` 量宽、`nodeFit` / `cardFit` 算盒、`nodeShape`
   * 画字三方必须读同一个数。作者不写 = 老行为(600), 既有 scene 一个字节不变。
   */
  weight?: number;
  /**
   * **标签的水平对齐**(缺省 `center` 居中; `start` = 左对齐)。**排版语义槽**, 与 `tone` 同族。
   *
   * 存在理由(260920 卡片): "Object Type: Airport / Object: JFK / Properties: ..." 这类
   * 逐行说明块必须**左对齐**(居中会让每行的起点参差, 而说明文字是按行读的)。
   * ⚠ 它**不是纯样式**: 左对齐时文字起点是 `rect.x + padX`, 而 `label_fit` 判的是
   * "文字宽 > 盒宽 − 2 × 该档呼吸位" —— 两边的内边距必须是同一个数, 由出口按档位填
   * (`ExportOptions.level` 只有出口知道, 几何层不预扣呼吸位)。
   */
  align?: NodeAlign;
  /**
   * **图标**(画在盒正上方的素材)。**语义槽**: "这一格是什么东西"的视觉替身 —— 与 `tone` 同族。
   * 进 scene 的是解析好的原语表(`iconAsset(name)` 的产物), 于是**渲染路径不读盘**:
   * 只要 scene 在, 换台机器 / 换运行时也出同一张图。
   *
   * 不进审计: 它是压在版式上的墨迹(同 `struck` 叉线 / 网格底纹那一档), 不是参与排版的对象。
   * 想让图标与别的格子保持距离, 用 `cardFit` 反算的 `block` 留位 —— 那是作者决策。
   * (这条缺口登记在 `ROADMAP.md`「后续方向」: 图标目前只进 `contentBounds`, 不进任何净空判据。)
   */
  icon?: NodeIcon;
};
/**
 * 边。`tone` 是**语义槽**(这条边属于哪一族: 主干 / 可选步骤 / 异常回流), 与 `SceneNode.tone`
 * 同一口径 —— 渲染面读 scene, `edgeStyles[id].tone` 是逐 id 逃生口(显式给了值才顶掉)。
 * 取色槽(为什么落 outline 描边槽)见 `edgeShape`。
 */
export type SceneEdge = {
  id: string;
  points: Pt[];
  from?: string;
  to?: string;
  label?: string;
  tone?: Tone;
  /**
   * **纯视觉基准线豁免**(260920): 这条边不是"关系", 而是版式基准线(泳道线 / 坐标系轴线 /
   * 扫描线那一类)—— 贯穿全图、撞上节点是它的常态, 用途就是当背景。
   *
   * 命名与语义都随 `SceneGroup.noCheck`(同一天落地, 同一套话语体系: tsconfig `noCheck` /
   * eslint disable)—— **不是"别审我", 是"这一位不属于那条判据的适用面"**。
   *
   * **豁免面必须最小, 且要说清为什么**(照抄 group 那条纪律, 否则就成了"一开全关"的滑坡):
   *   · 跳 **`edge_node_clearance`**(穿盒)—— 基准线被自己的装饰覆盖是常态而非事故
   *     (活体: 序列图的激活条骑在泳道线上, 条是不透明填充, 那截"线在盒内"图上根本看不见)
   *   · 其余**一律照旧**: 正交 / 折回 / 自重叠 / 端点贴盒 / 端口拥挤 / 共线重叠 —— 一条基准线
   *     同样该正交、同样不该叠自己; 这些判据与"它是不是关系边"无关
   *   · 可读性判定(`label_clearance` / `text_clearance` / `text_overlap`)**也不让步** ——
   *     标签压着泳道线照样报(视觉分区不豁免可读性, 与 group 那条一字不差)
   *
   * ⚠ 豁免加在**边**上, 不加在装饰物(节点)上, 这是刻意的: 若改成"给激活条开豁免",
   * 连带会放过"跨列消息横穿中间泳道的激活条"—— 那才是真事故(线横在色条上)。加在泳道线上,
   * 恰好只豁免"泳道线穿过自己的装饰"这一点。
   */
  noCheck?: boolean;
  /**
   * **悬空端点豁免**(261205): 这条边的某一端(或两端)**刻意**不落在任何东西上 ——
   * 引线 / 装饰引导线 / 指向画布外的指示线那一类。
   *
   * 命名与值域都随 anatomy 的 `data-free`(它认 `""` / `"both"` / `"start"` / `"end"`),
   * 语义与 `noCheck` 同一套话语体系: **不是"别审我", 是"这一位不属于那条判据的适用面"**。
   * 区别在于粒度 —— `noCheck` 豁免整条边(基准线穿过节点是它的常态), `free` 只豁免**端点**这一件事,
   * 边的正交 / 折回 / 重叠照旧全审。
   *
   * ⚠ 豁免面必须最小: 只跳 `loose_end` 这一条, 其余判据一字不让。写 `true` / `'both'` 之前先问
   * 一句"这条线的两头真的都该悬在空气里吗" —— 多数真事故(箭头指过来没有落点)看起来就像这样。
   */
  free?: true | 'start' | 'end' | 'both';
};
/**
 * 标签 = **几何 + 文字**。两个字段各有分工:
 * · `at`/`width`/`height`: 审计用的检测矩形(同时也是上屏遮罩片的矩形 —— 同一份数字, 不许各算一遍)
 * · `text`: 要画的文字。**缺省不上屏** —— 只给位置的 label 是"占位"(几何上存在、图上没有),
 *   数量统计在 `metrics.phantom_labels` 里; 不要让它静默地只活在审计里
 */
export type SceneLabel = {
  id: string; at: Pt; width: number; height: number; ownerEdge?: string; text?: string; fontSize?: number;
  /**
   * **绕 `at` 旋转的角度**(度, 屏幕顺时针为正; 缺省 0 = 不旋转)。
   *
   * 存在理由(260920 ontology 图): 边标签沿着**自己的那条线**排 —— 竖线旁的 "Flown By" 得竖着读,
   * 斜线旁的 "Hub For" 得斜着读。这是"这段文字属于哪条边"的排版表达, 不是装饰。
   *
   * 口径(审计与渲染共用 `labelRect`): 检测矩形取**旋转后矩形的轴对齐包围盒**
   * (`w|cos| + h|sin|` × `w|sin| + h|cos|`, 中心仍是 `at`)。90° 的整数倍下它是**精确**的
   * (宽高互换); 其它角度下它是**保守**的(比真墨迹大, 门禁宁可多报不放过)。
   * 这条必须写在这里: 门禁只认轴对齐矩形, 若还拿未旋转的 w×h 去量, 一条 45° 的标签
   * 会以"很窄"的身份通过所有净空判定 —— 而它斜着占的位置是两倍大。
   */
  rotate?: number;
  /**
   * 标签**肤色**(语义槽, 与 `SceneNode.tone` / `SceneEdge.tone` 同一口径): 这块标签属于哪一族,
   * 字色就跟着哪一族走 —— 出口取 `tones[tone].text`(**文字槽**, 不是边线用的 border 槽:
   * 线是描边、字是填充, 各吃各槽; 浅色系的 border 当字色看不清)。
   *
   * 缺省不写 = 中立标签, 字色回落 `theme.label`。它由 `edgeLabel()` **构建期烘进来**
   * (边有 tone 则标签继承), 渲染期不回头去 join `scene.edges`。
   */
  tone?: Tone;
  /** 遮罩底色的**显式覆盖**(缺省不写 ⇒ 出口用 `theme.canvas`, 遮罩与画布同色即隐形) */
  bg?: string;
  /** 文字色的**显式覆盖**(优先级高于 `tone`, 缺省不写 ⇒ 出口按 `tone` → `theme.label` 取值) */
  color?: string;
};
/**
 * 自由文本块(旁注 / 组框说明这类**不属于任何节点标签**的说明文字)。
 * `rect` 是文本**实际占据的包围盒**(渲染就居中于它, 不另算位置) —— core 不猜文本尺寸;
 * 宽度走 `measureText` 估算或量框实测。`anchor` 只管水平对齐(垂直一律居中):
 * 左对齐(`start`)的包围盒左端就是文字左端。`text` 缺省不上屏, 计入 `metrics.phantom_texts`。
 */
export type SceneText = {
  id: string; rect: Rect; text?: string; fontSize?: number;
  anchor?: 'start' | 'middle' | 'end';
  /**
   * 字重(缺省 400)。**排版语义**(260919): "这是标题/这是警示注" —— 与 `fontSize` 同族,
   * 进 scene; 度量(`measureText`)与渲染必须同源, 否则 label_fit 量的是另一个宽度的字。
   */
  weight?: number;
  /** 文字色(缺省 `theme.label`)。同族语义: 红字警示注 / 强调标题这类"这段话什么角色" */
  color?: string;
  /**
   * **归属位**(260923): 这段自由文本在图上**属于谁**。
   *
   * 与 `SceneLabel.ownerEdge` 完全对位 —— owner 只做两件事: **声明归属** + **收窄豁免面**;
   * **不做落位**(位置仍由构建期算好写进 `rect`, 这是"决策在作者的数据里"那条边界)。
   * 不做自动落位 / 不做 owner 继承: 要动位置就动 `rect`。
   *
   * 唯一豁免面: `text_clearance` 里**命中 owner 的那一条边**(组 / 节点不豁免任何东西 ——
   * 压在它们的框线上算不算事故还没定, 别提前给空位)。压在节点盒上照旧报 `text_overlap`。
   *
   * ⚠ 引用必须真实存在: 幽灵归属(deleted 的边还留着 owner)会让豁免静静失效 ——
   * 由 `owner_ref` 门禁拦下(它就是这么一条: 结构校验, error 级, 拦出口)。
   */
  owner?: SceneOwner;
};
/** `SceneText.owner` 的取值 —— 指向本 scene 里的一个对象(引用, 不是内联几何) */
export type SceneOwner = { kind: 'node' | 'edge' | 'group'; id: string };

/** 框的来源: `'members'`(缺省, 派生量) / `'declared'`(作者声明的 frame) */
export type FrameSource = 'members' | 'declared';

export type SceneGroup = {
  id: string; rect: Rect; label?: string;
  /**
   * 标签的包围盒。**有它才有净空保护** —— 只给 label 字符串时 audit 算不出它在哪,
   * 于是就看不到它(组框标题就是这么漏的)。
   *
   * 两种给法(缺省行为与过去一字不差):
   * · **不声明** `labelPlacement` / `labelInset` → 这里就是作者手写的值(`groupLabelRect()` 生成, 别手估)
   * · **声明了**归属位 → 本字段由 core 从同一个 `labelAnchor` 派生(`groupLabelBox`), 手写值不占优
   */
  labelRect?: Rect;
  /**
   * 框的来源声明 —— 「框由作者定」是**第三种表达**, 与 `contains`(成员声明) / `clusterTier`(语义档)并列:
   * · 不写 / `'members'`: 框是**派生量** —— `deriveGroupRect` / `fitGroupFrames` 按成员并集 + pad 重算
   * · `'declared'`: 框是**作者声明的 frame**(泳道横铺全宽 / region 到 x = N 为止), `rect` 就是框本身,
   *   派生一律跳过 —— 作者给的值不许被成员并集覆盖
   *
   * **为什么只声明来源、不再给一个 Rect**: 框的位置本就只该有一份(`rect`), 这里声明的是"这份 rect
   * 谁说了算" —— 与 `SceneNode.bounds_source` 同一手法。再给第二个 Rect 就是第二个几何真相,
   * 而"同一个东西算两遍"正是本仓最贵的那类事故(NaN 静默丢元素 / fit 与审计不同源 / 组框标签双源)。
   *
   * **为什么必须有这一位**: archify 复刻实测量出 15 条 `cluster_border_clearance`, 其中 12 条是
   * 节点距泳道框线**恰好 18px** —— 那不是作者摆错, 而是**成员派生框的几何必然**(成员并集 + pad
   * 派出来的框, 成员必然贴框线)。archify 的泳道是**横跨画布的一等公民**, 成员的并集从来不是它。
   * 这里缺的不是阈值, 是表达。
   */
  frame?: FrameSource;
  /** 组框标签字号(缺省 11, 见 `shapes/group` 的 `GROUP_DEFAULTS`)。进 scene 才谈得上同源: 渲染与审计的标签盒都要用它 */
  fontSize?: number;
  /** 组框标题左端图标(纯数据 `ParsedIcon`; 由 `groupShape` / `groupLabelRect` 消费) */
  icon?: GroupIcon;
  /**
   * 组框肤色(语义位, 与 `SceneNode.tone` 同一口径; `groupShape` 本就吃这个参数)。
   * 组框的"哪一层/哪一类区域"同样是类型语义 —— 不写就走主题中性组框槽(`groupStroke` / `groupText`),
   * 显式给了才取 `tones[tone]`(issue 4 P0-1); **不再**默认落 slate 族。
   */
  tone?: Tone;
  /**
   * 组框标签的**归属位**: `inner`(缺省, 框内左上; Archify 观感) / `outer`(框上方外侧, 组内被折线占满时用)。
   * 声明了它(或 `labelInset`)之后, `labelRect` 由 core 用 `groupLabelRect` **派生** —— 作者只写一次
   * placement, 审计(`textBlocks` 读到的那份矩形)与渲染(`groupShape` 按同一 placement 落位)从此同源。
   *
   * **为什么这条字段是结构修**(同族第四次): 过去 `labelPlacement` 只有 `groupShape` 认, `SceneGroup`
   * 上没有它 —— 作者只能自己调 `groupLabelRect({ labelPlacement: 'outer' })` 手算 `labelRect` 塞进 scene
   * (审计面), 而渲染走 `groupShape` 的缺省 `inner`(渲染面), 出口从不读 `labelRect`。结果: 审计在为
   * **没画出来的那个框**判定, 真画出来的那个框没人审(复刻图实测 `text_overlap` ×2 + `text_clearance` ×1
   * 全是幽灵)。判据见决策 16: **渲染面必须是 scene 的满射**。
   */
  labelPlacement?: GroupLabelPlacement;
  /** 标签位移(相对框左上角); 与 `groupShape` 的 `labelInset` 同一语义、同一缺省(inner `[14,18]` / outer `[0,-12]`)。同样触发 labelRect 派生 */
  labelInset?: [number, number];
  /**
   * **成员声明**(membership 声明制, 260918): 这个框装了谁 —— 节点 id 或**子框 id** 都行
   * (「子框整个跑到父框外」就是靠后者抓到的)。
   *
   * 两种写法语义**不同**, 别混:
   * · `contains: [...]` —— 作者声明。audit 拿它跟几何对账(成员在不在框里 / 框交不交叉),
   *   `density` 的度量也以它为准
   * · 不写 —— 没有声明。四条组自洽门禁**一概不管**(没有声明就没有"声明与几何的矛盾"可谈);
   *   `density` 的启发式回落"几何包含反推", 差集由 `metrics.undeclared_groups` 暴露
   *
   * 归属是**决策**, 权威在 HTML; 这里声明只是把它带进场景好让门禁审得到。
   */
  contains?: string[];
  /**
   * 纯视觉分区豁免(260920, 命名随 tsconfig `noCheck` / eslint disable 的话语体系):
   * band / region 这类**纯版式框** —— archify 的 phase 分隔带是活体案例 —— 框线被泳道线
   * 横穿是它的常态, 而「框 = 这些属于一伙」的语义判读对它不成立。置位后:
   *   · 四条组自洽门禁**整体跳过**(它不进 cluster 度量, `undeclared_groups` 也不计)
   *   · density 启发式不管它(空框走廊 / 混组层都是对"分组"说的话)
   *   · `text_overlap` 里它的框线**不再是文本的障碍**(标签压 band 边线是合法构图)
   * 仍然生效的: `single_svg`(它也在画布内) 与它**标签**的 `text_clearance`(文字压线照样报 ——
   * 视觉分区不豁免可读性)。**别写 `contains`**: 声明了成员却不审, 差集不可见, 违反纪律 8。
   */
  noCheck?: boolean;
};
export type Scene = {
  width: number; height: number;
  nodes: SceneNode[];
  edges: SceneEdge[];
  labels?: SceneLabel[];
  groups?: SceneGroup[];
  /**
   * 旁注类自由文本。**过去它们不进 scene, 于是 audit 物理上看不见** ——
   * 260917 实测: 架构图的折线从组框标题身上穿过去, 全部门禁照样 pass。
   * 看不到的东西没法审, 所以文本块必须先成为 scene 的第一类元素。
   */
  texts?: SceneText[];
  /**
   * **外部素材**(260920): 整幅别人画的画 —— echarts 出的图表这种"这一格的数据"。
   * 与 `SceneNode.icon` 同族(一次"素材上屏"的声明), 素材在构建期已由 `embedAsset()` 收拾干净,
   * 渲染路径不读盘不解析 SVG。
   *
   * **明确不加任何门禁**: 素材是压在版式上的墨迹(同图标 / 网格底纹 / `struck` 叉线那一档),
   * 不是参与排版的对象。它只进 `contentBounds`(auto-fit 不裁素材)与 `single_svg`(画布装不下
   * 照样是事实 —— 那一档本来就在逐集合枚举, 见 `checkSingleCanvas`)。
   * "边 / 标签压在图表上"这条缺口登记在 `ROADMAP.md`「后续方向」, 要收口得先按纪律 9 举证 + 纪律 11 给旋钮。
   */
  embeds?: SceneEmbed[];
  /**
   * 组语义档(默认 `'set'`)。**显式选**: `set` = 平铺集合(允许共享成员 / 正交 scope 交叉),
   * `tree` = opt-in 的层级 ownership(额外启用 `cluster_nesting_contradiction`)。
   * `audit` 的选项可临时覆盖它。
   */
  clusterTier?: ClusterTier;
};

/**
 * bounds 的来源。三层含义必须分开: **谁写的** / **能不能被重测覆盖** / **能不能进交付图**。
 * ⚠ `layout` / `manual` / `estimate` 三值的实际判罚依赖**已废弃的 blink 量框路线**(见文件头存档段);
 * 手写 scene 的当前主路径不产出它们。字段留着是因为陈旧检测与来源标注仍按它在写。
 * · `layout`: blink(CDP 真渲染)实测值 —— 唯一能进交付图的来源, 重测时正常覆盖
 * · `manual`: 作者手改值 —— 重测时跳过(作者特权), 只 `force` 能覆盖
 * · `estimate`: core 宽度表估算值(无浏览器路径) —— 只出草稿图, blink 回归时全量重测
 */
export type BoundsSource = 'layout' | 'manual' | 'estimate';

/**
 * 决策源: 一段源文本(HTML / JSON / mmd)或一份**结构化语义描述**
 * (节点/边的 id、层级、成员声明、分组档…… 凡是从 HTML 里的决策抽出来的字段)。
 * core 不读盘、不解析 HTML —— 谁来抽这份描述是调用方的事, 这里只管把它压成字节确定的指纹。
 */
export type DecisionSource = string | readonly unknown[] | { readonly [k: string]: unknown };

/** 判决依据: `source-hash`(指纹, 精确) / `counter`(旧格式降级, 分不清"源变了"与"重存了一次") */
export type FreshnessBasis = 'source-hash' | 'counter';

/** 陈旧的两副面孔 —— 修法不同, 报错就得分开 */
export type StaleReason =
  /** 两侧指纹不等: 决策源内容确实变过(结论确定, 去重测) */
  | 'source-changed'
  /** 旧格式无指纹可比: 只能按计数猜(可能与"源变了"同因, 也可能只是重存了一次) */
  | 'counter-degraded';

/**
 * 缓存层节点 = 本文件核心协议 `SceneNode` + 可选 `bounds_source`。
 * 只加这一个可选字段是为了让 `SceneDoc` 仍能原样喂 `audit` / `exportScene`(见 test 的结构兼容用例)
 * —— 缓存戳与来源只属于"缓存"这层, 不进核心几何契约; `knives/audit.ts` 的 `SceneNode` 保持无缓存戳形态。
 */
export type CachedSceneNode = SceneNode & { bounds_source?: BoundsSource };

/**
 * 缓存有效期: 一条单调时间线(双计数器) + 一对源指纹。
 *
 * 指纹是**首选**判据(`html_hash` = 当前决策源 / `scene_hash` = 最近一次写回时那一版源),
 * 任一缺失即降级为计数比较并出 warning —— 旧文档原样可用, 不破坏既有数据。
 */
export type SceneStamp = {
  html_rev: number;
  scene_rev: number;
  /** 当前决策源的 sha256(见 `decisionDigest`); 旧文档没有 = 降级计数比较 */
  html_hash?: string;
  /** 最近一次几何写回时那一版源的 sha256 —— 缓存"量的是哪一版源" */
  scene_hash?: string;
};

/** HTML 下游的几何缓存文档: 与核心 `Scene` 结构兼容, 多出 stamp 与逐节点来源 */
export type SceneDoc = Omit<Scene, 'nodes'> & SceneStamp & { nodes: CachedSceneNode[] };

/** `createScene` 的入参: 几何 + 可选缓存戳(传回一份已有 SceneDoc 不会把版本号清零) */
export type SceneInput = Omit<Scene, 'nodes'> & Partial<SceneStamp> & { nodes: CachedSceneNode[] };

export type CreateSceneOptions = {
  /** 从磁盘恢复缓存时的初始修订号; 缺省沿用入参自带的(没有则 0) */
  html_rev?: number;
  scene_rev?: number;
  /** 源指纹; 与修订号同规矩: 缺省沿用入参自带的(传回一份已有 SceneDoc 不会把指纹抹掉) */
  html_hash?: string;
  scene_hash?: string;
  /** 给**未声明来源**的节点统一打的标; 缺省 `'estimate'`(理由见 createScene) */
  bounds_source?: BoundsSource;
  /** 组语义档; 缺省 `'set'`(平铺集合)。`'tree'` 是 opt-in —— 它额外启用"框包含 ⇒ 成员包含"那条门禁 */
  clusterTier?: ClusterTier;
};

/** 一次几何写回: 写哪个节点、写成什么、来源是谁 */
export type BoundsPatch = {
  id: string;
  rect: Rect;
  /**
   * 本次写回的来源。**缺省沿用节点原有来源**, 不是 `'layout'` ——
   * 与 `createScene` 的保守默认同向: 调用方忘传时, 估算值不许被静默升格成实测值。
   * 唯一例外: `force` 覆盖 `manual` 节点时缺省取 `'layout'`(force 的语义就是"信量框值")。
   */
  source?: BoundsSource;
};

export type ApplyBoundsResult = {
  scene: SceneDoc;
  /** 真正写进去的节点 id(按 patch 顺序) */
  applied: string[];
  /** 被跳过 / 目标缺失的写回, 一律是诊断四元组形状, 可直接并进 export 报告(带 supportedFixes) */
  warnings: Diagnostic[];
};

export type SceneStatus = {
  html_rev: number;
  scene_rev: number;
  /** 当前决策源 / 最近写回那一版源的指纹(旧文档为 undefined —— 见 `freshness_basis`) */
  html_hash?: string;
  scene_hash?: string;
  /** 这次判决用的依据: `source-hash`(指纹, 精确) / `counter`(旧格式降级, 会误报"改了又改回") */
  freshness_basis: FreshnessBasis;
  /** true = 缓存量与当前源对不上 —— 不许出图 */
  stale: boolean;
  /** 各来源的节点数(一眼看这份缓存有多少是实测的) */
  bounds_sources: Record<BoundsSource, number>;
  /** 还是估算值的节点 id —— 交付图不许含它(设计稿 §4.2: estimate 只出草稿图) */
  estimated_nodes: string[];
  /** 降级提示(诊断四元组形状, 带 supportedFixes)。有修订史却只能靠计数判 → 一条 `scene_hash_missing` */
  warnings: Diagnostic[];
};

/** 陈旧缓存的出口拦停(与 `ExportBlockedError` 同风格: 报错带得动判断所需的值) */
export class SceneStaleError extends Error {
  readonly html_rev: number;
  readonly scene_rev: number;
  readonly html_hash?: string;
  readonly scene_hash?: string;
  /** 哪一副陈旧面孔: 源真变了 / 旧格式只能按计数猜(两种修法不同, 报错必须分开) */
  readonly reason: StaleReason;
  constructor(stamp: SceneStamp) {
    const reason = staleReason(stamp);
    super(
      reason === 'source-changed'
        ? `scene 缓存陈旧(源指纹 ${shortHash(stamp.html_hash)} ≠ ${shortHash(stamp.scene_hash)}): ` +
            '决策源在上次重测之后变过, 现在出图会带上旧 bounds —— 先重测写回再 export'
        : `scene 缓存陈旧(旧格式无源指纹, 只能按计数判: html_rev ${stamp.html_rev} > scene_rev ${stamp.scene_rev}): ` +
            'HTML 在最近一次几何写回之后又落过盘 —— 计数分不清"决策源真的改了"与"只是重存了一次' +
            '(上次重测仍然有效)", 保险起见拦下; 带源重测写回一次即升级为指纹判据',
    );
    this.name = 'SceneStaleError';
    this.reason = reason;
    this.html_rev = stamp.html_rev;
    this.scene_rev = stamp.scene_rev;
    this.html_hash = stamp.html_hash;
    this.scene_hash = stamp.scene_hash;
  }
}

/** 指纹只报前 12 位 —— 够人对账, 不刷屏 */
const shortHash = (h?: string): string => (h ? h.slice(0, 12) : '无');

// --- 版本号与源指纹(判决: 指纹优先, 计数兜底) -------------------------

/** 修订号推进: 取 `max(html_rev, scene_rev) + 1` —— 两个计数器数的是同一条时间线上的事件 */
const advanceTimeline = (stamp: SceneStamp): number => Math.max(stamp.html_rev, stamp.scene_rev) + 1;

/** 判决依据: **两侧指纹齐了才配指纹判**; 缺任一侧 = 旧格式, 降级计数 */
const freshnessBasis = (stamp: SceneStamp): FreshnessBasis =>
  stamp.html_hash && stamp.scene_hash ? 'source-hash' : 'counter';

/**
 * 陈旧判据: 指纹相等 = 缓存量的正是这一版源 —— 计数说"落过盘"也不算数(改了又改回不算陈旧,
 * 内容没变的重存也不算); 只有拿不到指纹时才退回"最近一次修订是不是 HTML 落盘"。
 */
const isStale = (stamp: SceneStamp): boolean =>
  freshnessBasis(stamp) === 'source-hash' ? stamp.html_hash !== stamp.scene_hash : stamp.html_rev > stamp.scene_rev;

/** 按判据给陈旧定性: 指纹不等是**确定的**"源变了"; 计数兜底说不出原因, 只报"降级" */
const staleReason = (stamp: SceneStamp): StaleReason =>
  freshnessBasis(stamp) === 'source-hash' ? 'source-changed' : 'counter-degraded';

/** 语义无关的键: 下划线 / `$` 前缀 + 注释类名 —— 改一句注释不该让缓存显得陈旧 */
const NON_SEMANTIC_KEY = /^(?:_|\$|comment|comments|note|notes)/i;

/**
 * 源文本 → 规范文本。四件事全是**排版**, 与决策无关, 所以一并抹掉:
 * CRLF / CR → LF、行尾空白去掉、HTML 注释剥掉、首尾空行去掉 + 统一收单个结尾换行。
 * **不重排缩进** —— 缩进在 HTML 里能表达层级, 那是决策, 不是排版。
 */
export function normalizeSourceText(text: string): string {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''));
  const body = lines.join('\n').replace(/^\n+|\n+$/g, '');
  return body.length ? `${body}\n` : '';
}

/** 结构化值的规范文本: 键 codepoint 序、语义无关键剔除、数 round1、undefined 丢弃; 数组保序(**序是决策**) */
function canonicalValue(v: unknown): string {
  if (v === null) return 'null';
  if (typeof v === 'number') return Number.isFinite(v) ? String(round1(v)) : 'NaN';
  if (typeof v === 'boolean' || typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalValue).join(',')}]`;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const keys = codepointSort(Object.keys(o).filter((k) => o[k] !== undefined && !NON_SEMANTIC_KEY.test(k)));
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalValue(o[k])}`).join(',')}}`;
  }
  return 'null'; // 函数 / symbol 之类不是决策, 折成 null 不参与区分
}

/** 决策源 → 规范文本(既是哈希的输入, 也是人对账时该看的那串 —— 同一个源在任何机器上都是它) */
export const decisionSourceText = (source: DecisionSource): string =>
  typeof source === 'string' ? normalizeSourceText(source) : canonicalValue(source);

/** 决策源指纹: 规范文本的 sha256(hex, 64 位)。判据本体, 字节确定 —— 换机器换运行时都不许变 */
export const decisionDigest = (source: DecisionSource): string =>
  sha256Hex(new TextEncoder().encode(decisionSourceText(source)));

/**
 * hasher 的最小结构签名 —— bun 的 `CryptoHasher` 与 node 的 `createHash()` 都长这样。
 * 不为它引 @types/bun / @types/node: B 端浏览器 demo 也要能编译本文件
 */
type Hasher = { update(data: Uint8Array): unknown; digest(encoding: 'hex'): string };
type HasherCtor = new (algorithm: string) => Hasher;
/** node `createHash()` 的那一档多一个链式返回(它的 `update` 回自己) —— 单独描一笔, 不去动上面的公共签名 */
type NodeHash = { update(data: Uint8Array): { digest(encoding: 'hex'): string } };

/** node 内置的**调用期**取用口 —— 见下面 sha256Hex 的"为什么不许静态 import" */
function nodeBuiltin<T>(specifier: string): T | undefined {
  const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process;
  try {
    return (proc?.getBuiltinModule?.(specifier) as T | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * sha256 hex(同步)。两档, 各自**都在调用期**取: ① bun 内置 `Bun.CryptoHasher` ② node 的
 * `node:crypto.createHash`(经 `process.getBuiltinModule` 取, bun 与 node ≥20.16 都有)。
 *
 * 为什么坚持调用期取、且**一句静态 `node:` import 都不许有**: scene 经 barrel 进浏览器 demo,
 * import 期解析 node 内置就让整条浏览器路径当场炸 —— 而指纹只在 server 侧算。所以浏览器里
 * (`globalThis.process` 不存在)才落进下面那个"两档都没有"的错误。
 * `decisionDigest` 是同步判据(audit 在一个函数里连着调它), 不许为了兼容改成 async。
 */
function sha256Hex(bytes: Uint8Array): string {
  const BunCtor = (globalThis as { Bun?: { CryptoHasher?: HasherCtor } }).Bun?.CryptoHasher;
  if (BunCtor) {
    const hasher = new BunCtor('sha256');
    hasher.update(bytes);
    return hasher.digest('hex');
  }
  const crypto = nodeBuiltin<{ createHash(algorithm: string): NodeHash }>('node:crypto');
  if (crypto) return crypto.createHash('sha256').update(bytes).digest('hex');
  throw new Error('源指纹需要 sha256, 但当前运行时两档都没有: bun 内置 Bun.CryptoHasher, 或 node'
    + ' `process.getBuiltinModule("node:crypto")`(node ≥20.16, getBuiltinModule 回移档) —— 浏览器侧算源指纹暂不支持');
}

// --- 建缓存 / 标 HTML 变更 ---------------------------------------------

/**
 * 把一份几何(手写 golden / 宽度表估算 / 反序列化的缓存)采纳成 scene 缓存文档。
 *
 * · 已有 `bounds_source` 的节点**保留自己的标**(混合来源是常态: 估算了三个、手改了其中一个);
 *   未声明来源的一律按 `opts.bounds_source` 打标, 缺省 `'estimate'`。
 *   为什么默认是 estimate 而不是 layout: 没被 blink 量过的坐标不许冒充实测值。
 *   默认乐观(当作 layout)会让估算坐标直接进交付图; 默认保守只多出一次重测。
 * · 入参不带版本号时的 0/0 含义: 还没落过盘、也还没量过 —— 此时 `stale` 为 false,
 *   但 `bounds_sources` 会把"全是估算值"这件事说清楚(交付图另由 estimate 门槛把)。
 * · 源指纹与修订号同规矩: 缺省沿用入参自带的 —— 从磁盘恢复缓存**不许**把指纹抹掉
 *   (抹掉就等于把判决降级成计数, 白丢"改了又改回"那点分辨力)。
 * · 组侧三道**规范化**(不改语义, 只让文档自解释且字节确定):
 *   ① `clusterTier` 落缺省 `'set'` —— 两个语义档要**显式**选, `tree` 不许靠"没写"生效;
 *   ② `contains` 去重 + codepoint 序 —— JSON 对账不该取决于作者写声明的先后;
 *   ③ **声明了归属位的组, `labelRect` 落成派生值** —— 这是杀组框标签双源的那一刀: 作者写一次
 *      `labelPlacement` / `labelInset`(**输入**), 框体的标签盒(**产物**)由同一个 `labelAnchor` 派生,
 *      渲染面读同一个 placement。手写的 `labelRect` 在这条路上不占优 —— 两份值只留一份。
 *      不声明归属位的组**一个字都不动**(手工算框的老路仍在, 且缺省行为与过去逐字节相同)。
 * · **语义位不参与规范化**: `tone` / `variant` / `shape`(节点)与 `tone`(边)是作者写的**语义**
 *   (类型 → 肤色 / 形状), 不是可派生的缺失值 —— 这里是**刻意不管**它们: 不落缺省(落一个
 *   `'slate'` / `'rect'` 就等于替作者写了一条它没写过的决策, 还顺手抹掉"作者到底表没表态"这条
 *   信息; 真缺省在 `toneStyle` / `nodeShape` 里, 效果一致), 也不校验取值(取值是非几何事实,
 *   按决策 14 不该进诊断; 且这几位的类型已是词表类型, TS 侧就把错别字拦在了编译期)。
 *   规范化只做"让文档自解释且字节确定"那三件事。
 */
export function createScene(scene: SceneInput, opts: CreateSceneOptions = {}): SceneDoc {
  const fallback: BoundsSource = opts.bounds_source ?? 'estimate';
  return {
    ...scene,
    html_rev: opts.html_rev ?? scene.html_rev ?? 0,
    scene_rev: opts.scene_rev ?? scene.scene_rev ?? 0,
    html_hash: opts.html_hash ?? scene.html_hash,
    scene_hash: opts.scene_hash ?? scene.scene_hash,
    clusterTier: scene.clusterTier ?? opts.clusterTier ?? 'set',
    groups: scene.groups?.map(normalizeGroup),
    // 节点对象逐个换新实例: 采纳一份缓存不许改写原对象(原对象是调用方的)
    nodes: scene.nodes.map((n) => ({ ...n, bounds_source: n.bounds_source ?? fallback })),
  };
}

/**
 * 单个组的规范化(见 `createScene` 的 ②③)。**没东西可规范时原样返回入参实例** ——
 * 采纳一份缓存不该凭空换掉调用方手里的对象引用。
 */
function normalizeGroup(g: SceneGroup): SceneGroup {
  const placed = g.labelPlacement !== undefined || g.labelInset !== undefined;
  if (!placed && !g.contains) return g;
  const next: SceneGroup = placed ? { ...g, labelRect: groupLabelBox(g) } : { ...g };
  return g.contains ? { ...next, contains: codepointSort([...new Set(g.contains)]) } : next;
}

// --- 组框派生(membership 声明制的几何侧) ------------------------------

/**
 * 组框的**派生几何** = 声明成员的并集 + pad。
 *
 * 为什么框该是派生量: 手写框与手写成员迟早漂开(那正是 `cluster_member_outside` 要报的事);
 * 框由成员算出来就永远自洽。缺省 pad 走 `GROUP_FIT_PAD`(= 呼吸位门禁 + 4px 余量)——
 * **刚派生的框必然过 `cluster_border_clearance`**, 不必再调。
 *
 * **`frame: 'declared'` 的组不派生**: 它的 `rect` 是作者亲手给的框(泳道横铺全宽 / region 到 x = N 为止),
 * 成员并集从来不是它 —— 拿并集去覆盖作者的值, 等于把唯一的表达方式又删掉了。往下递归时同理:
 * 声明框的子框作为父框成员参与并集时, 用的是**它自己的框**, 不是它的成员并集。
 *
 * 成员是子框时**递归**派生(子框先算自己的框, 再作为父框的成员参与并集) —— 与 archify 同法;
 * 坐标始终是**全画布绝对值**, 不引入任何局部坐标系。
 * 未声明成员 / 声明的成员一个都不存在 / 出现循环引用 → `null`(推不出来就别说"框在哪")。
 */
export function deriveGroupRect(scene: Scene, groupId: string, opts: { pad?: number } = {}): Rect | null {
  const pad = opts.pad ?? GROUP_FIT_PAD;
  const seen = new Set<string>();
  const walk = (id: string): Rect | null => {
    if (seen.has(id)) return null; // 自指 / 互相引用: 派生不出来, 交给门禁去报
    seen.add(id);
    const g = (scene.groups ?? []).find((x) => x.id === id);
    if (!g) return null;
    if (isDeclaredFrame(g)) return g.rect; // 作者声明的框: 到此为止, 不被成员并集覆盖
    const refs = (declaredMemberIds(g) ?? [])
      .filter((mid) => mid !== id)
      .map((mid) => {
        const m = memberRef(scene, mid);
        if (!m) return null;
        return m.kind === 'node' ? m.rect : walk(mid);
      })
      .filter((r): r is Rect => r !== null);
    if (!refs.length) return null;
    const x = Math.min(...refs.map((r) => r.x));
    const y = Math.min(...refs.map((r) => r.y));
    return {
      x: round1(x - pad), y: round1(y - pad),
      w: round1(Math.max(...refs.map(rectRight)) - x + 2 * pad),
      h: round1(Math.max(...refs.map(rectBottom)) - y + 2 * pad),
    };
  };
  return walk(groupId);
}

/**
 * 把所有**声明了成员**的组框刷成派生值(组合器 `fit_group` 的批量形态)。
 *
 * ⚠ `frame: 'declared'` 的组**整个跳过**: 它的框是作者给的, 派生刷它就是把作者唯一的表达删掉。
 * (顺带, 这类组的标签位由 `labelPlacement` 现算, 不存在"过期 labelRect"的问题。)
 *
 * ⚠ 挪动过的组, 它的 `labelRect` 会被**丢掉** —— 那个矩形是按旧框算出来的, 留着就是让 audit
 * 去审一个图上不存在的标签(同族事故的根因: 审计面与渲染面漂开)。调用方要么用 `groupLabelRect()`
 * 重算, 要么明确接受这组暂时没有标签净空保护。(声明了 `labelPlacement` 的组不在此列: 它的标签位
 * 由 `groupLabelBox` 从当前 rect 现算, 框一挪标签就跟上。)
 * 未声明成员 / 派生不出几何的组**原样保留** —— 不许拿一个猜出来的框覆盖作者写的框。
 */
export function fitGroupFrames<T extends Scene>(scene: T, opts: { pad?: number } = {}): { scene: T; changed: string[] } {
  const changed: string[] = [];
  const groups: SceneGroup[] = (scene.groups ?? []).map((g) => {
    if (isDeclaredFrame(g)) return g; // 声明框: 作者说了算
    const rect = deriveGroupRect(scene, g.id, opts);
    if (!rect) return g;
    const same = rect.x === g.rect.x && rect.y === g.rect.y && rect.w === g.rect.w && rect.h === g.rect.h;
    if (same) return g;
    changed.push(g.id);
    return { ...g, rect, labelRect: undefined };
  });
  return changed.length ? { scene: { ...scene, groups }, changed } : { scene, changed };
}

/**
 * HTML 落盘了(决策变了) → 推进 `html_rev`, 并(给了源就)记下新源指纹。
 * 之后这份 scene 就是陈旧缓存: 几何还停在旧 DOM 上, 必须重测写回才许出图。
 *
 * · 带 `source`: 指纹取自源本身(源文本或结构化语义字段, 见 `decisionDigest`) —— 于是
 *   "改了又改回" **不算陈旧**(指纹回到写回时那一版), 而计数判据在这里只能误报。
 * · 不带 `source`: 调用方拿不出源内容 —— 此时**清掉 `html_hash`**, 宁可退回计数兜底,
 *   也不许留着旧指纹把真改动伪装成"源没变"(假新鲜正是这次升级要修的结构病)。
 */
export function markHtmlChanged(scene: SceneDoc, source?: DecisionSource): SceneDoc {
  return {
    ...scene,
    html_rev: advanceTimeline(scene),
    html_hash: source === undefined ? undefined : decisionDigest(source),
  };
}

// --- 几何写回 ----------------------------------------------------------

/**
 * 几何写回(blink 实测 / 宽度表估算 / 作者手改三条路共用一个入口)。逐 patch 判定:
 *
 * · 目标节点是 `manual` 且没给 `force` → **跳过**并报 warning(手改是作者特权, 不许被重测静默覆盖);
 *   覆盖的路只有一条: 显式 `force`
 * · 其余来源一律覆盖, `estimate` 不设任何保护 —— blink 回归时它就该被换掉(与 manual 的规则正好相反)
 * · 找不到目标节点 → warning 跳过: HTML 与 scene 已经分叉, 静默丢弃会把分叉藏起来
 *
 * 只有真的写进去至少一条 patch 才推进 `scene_rev` —— 几何没变, 缓存新鲜度就不该变。
 * 一条都没写进去时原样返回入参实例(调用方可用 `===` 判断"这次没动几何")。
 *
 * **来源缺省规则**(接 `BoundsPatch.source`): 沿用节点原有来源; `force` 覆盖 `manual` 节点时取 `layout`。
 * 旧版缺省写死 `'layout'`, 后果是估算路径忘传 source 就把 estimate 值升格成实测值直接进交付图。
 *
 * **写回即对齐源指纹**: 量的是当前 DOM(= 当前 `html_hash` 那一版源), 所以顺手把 `scene_hash`
 * 追平 `html_hash` —— 一次写回就把缓存判据从"陈旧"翻成"新鲜", 不必调用方再声明一次。
 * `html_hash` 缺失(旧文档 / 没给源)时保持缺失: 那时只有计数可比, 不许伪造指纹。
 */
export function applyBounds(
  scene: SceneDoc,
  patches: BoundsPatch[],
  opts: { force?: boolean } = {},
): ApplyBoundsResult {
  const force = opts.force ?? false;
  const warnings: Diagnostic[] = [];
  const applied: string[] = [];
  const replaced = new Map<number, CachedSceneNode>();

  // 同一次调用里同一个 id 出现多次: 后写覆盖前写(按 patch 顺序最后一次生效)
  const lastPatch = new Map<string, { patch: BoundsPatch; index: number }>();
  patches.forEach((patch, index) => lastPatch.set(patch.id, { patch, index }));
  const indexOf = new Map(scene.nodes.map((n, i) => [n.id, i]));

  for (const [id, { patch, index }] of lastPatch) {
    const at = indexOf.get(id);
    if (at === undefined) {
      warnings.push(boundsTargetMissing(id, index));
      continue;
    }
    const node = scene.nodes[at];
    if (node.bounds_source === 'manual' && !force) {
      warnings.push(manualBoundsProtected(node));
      continue;
    }
    replaced.set(at, { ...node, rect: { ...patch.rect }, bounds_source: resolveSource(patch, node) });
    applied.push(id);
  }

  if (!applied.length) return { scene, applied, warnings };
  return {
    scene: {
      ...scene,
      nodes: scene.nodes.map((n, i) => replaced.get(i) ?? n),
      scene_rev: advanceTimeline(scene),
      scene_hash: scene.html_hash, // 写回即对齐当前源(见上方文档注释)
    },
    applied,
    warnings,
  };
}

/** 来源缺省: 沿用节点原有来源(缺失按 estimate); 仅当 force 从 manual 手里抢过控制权时取 layout */
function resolveSource(patch: BoundsPatch, node: CachedSceneNode): BoundsSource {
  if (patch.source) return patch.source;
  if (node.bounds_source === 'manual') return 'layout';
  return node.bounds_source ?? 'estimate';
}

/** 手改值被保护: 这条 warning 的修法就是"要么什么都别做, 要么显式 force" */
function manualBoundsProtected(node: CachedSceneNode): Diagnostic {
  return {
    code: 'manual_bounds_protected',
    severity: 'warning',
    message: `节点 ${node.id} 的 bounds 是手改值(bounds_source: manual), 本次写回已跳过; 确实要覆盖再显式 force`,
    subject: { kind: 'node', id: node.id },
    evidence: { bounds_source: 'manual', rect: [node.rect.x, node.rect.y, node.rect.w, node.rect.h] },
    supportedFixes: [
      { kind: 'keep-manual', hint: '手改值是对的: 什么都不做(默认行为); 若它该长期生效, 把改动写回 HTML 让决策与几何重新对齐' },
      { kind: 'force-overwrite', hint: '确定量框值更可信: 重测时加 --force 覆盖手改值' },
    ],
  };
}

/** 写回目标不在 scene 里: 这是"HTML 与 scene 分叉"的信号, 必须报出来 */
function boundsTargetMissing(id: string, index: number): Diagnostic {
  return {
    code: 'node_not_found',
    severity: 'warning',
    message: `写回目标节点 ${id} 不在 scene 里 —— HTML 与 scene 已经分叉, 这条 bounds 被丢弃`,
    subject: { kind: 'scene', id },
    evidence: { nodeId: id, patchIndex: index },
    supportedFixes: [
      { kind: 'remeasure', hint: '整体重测一遍: 节点增删之后 scene 要重建, 不要只补单点' },
      { kind: 'check-id', hint: `核对 HTML 里的节点 id 是否就是 ${id}(改名会让整份缓存失效, 需要整份重建)` },
    ],
  };
}

// --- 状态与出口门禁 ----------------------------------------------------

/**
 * 缓存状态一览: 修订号 / 指纹 / 判决依据 / 是否陈旧 / 各来源节点数 / 还是估算值的节点 id / 降级提示。
 * **两个门槛是分开的两件事, 不要混判**: 陈旧(`stale`)是硬拦(见 `assertFreshForExport`),
 * 尚有 `estimated_nodes` 是"只许出草稿图"(调低档位、产物打 draft), 不是拦死。
 * 注意 `bounds_source` 缺失的节点按 `estimate` 计(与 `createScene` 的缺省一致: 没量过的不许冒充实测)。
 * `freshness_basis` 说清这次判决的依据: 指纹判(精确)还是计数兜底(会误报"改了又改回")。
 */
export function sceneStatus(scene: SceneDoc): SceneStatus {
  const bounds_sources: Record<BoundsSource, number> = { layout: 0, manual: 0, estimate: 0 };
  const estimated_nodes: string[] = [];
  for (const n of scene.nodes) {
    const source: BoundsSource = n.bounds_source ?? 'estimate';
    bounds_sources[source] += 1;
    if (source === 'estimate') estimated_nodes.push(n.id);
  }
  const basis = freshnessBasis(scene);
  return {
    html_rev: scene.html_rev,
    scene_rev: scene.scene_rev,
    html_hash: scene.html_hash,
    scene_hash: scene.scene_hash,
    freshness_basis: basis,
    stale: isStale(scene),
    bounds_sources,
    estimated_nodes,
    // 有修订史却只能靠计数判 → 提醒判据退化; 一刀未动的 0/0 没什么可判, 不刷屏
    warnings: basis === 'counter' && (scene.html_rev > 0 || scene.scene_rev > 0) ? [hashBasisMissing(scene)] : [],
  };
}

/** 判据降级: 计数说不出"源真变了"与"只是重存了一次"的区别, 得让调用方知道自己在用弱判据 */
function hashBasisMissing(scene: SceneDoc): Diagnostic {
  return {
    code: 'scene_hash_missing',
    severity: 'warning',
    message:
      'scene 缺源指纹(html_hash / scene_hash), 缓存有效期降级为计数比较 —— ' +
      '计数分不清"决策源真的改了"与"只是重存了一次", 会把内容没变的落盘也判成陈旧',
    subject: { kind: 'scene', id: 'html_hash' },
    evidence: { html_rev: scene.html_rev, scene_rev: scene.scene_rev },
    supportedFixes: [
      { kind: 'declare-source', hint: 'HTML 落盘时带上源: markHtmlChanged(scene, 源文本 或 结构化语义字段)' },
      { kind: 'remeasure', hint: '再重测写回一次: scene_hash 会对齐 html_hash, 判据自动升级为指纹' },
    ],
  };
}

/**
 * export 前的硬门禁: 陈旧缓存**不许静默出图**。
 * 判据有两副面孔(见 `SceneStaleError.reason`): **指纹不等** = 源确实变了(确定);
 * 无指纹则退回计数 = "HTML 落过盘"(分不清源变了还是只是重存了一次)。
 * `estimate` 节点**不在**这条门禁里: 它按设计稿只出草稿图, 由调用方读 `sceneStatus().estimated_nodes`
 * 去降档打标; 若在这里拦死, 草稿图也出不来, 与 §4.2 相反。
 */
export function assertFreshForExport(scene: SceneDoc): void {
  if (isStale(scene)) throw new SceneStaleError(scene);
}
