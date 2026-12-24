# svg-infovis

**零运行时依赖、字节确定的 diagramming 几何内核 + 声明式场景 Builder + fail-closed 几何门禁。**
写 TypeScript 声明业务结构, 内核负责盒宽反算、正交折点、几何谓词与门禁审计, 直出可 diff、可上屏的自包含 SVG。

ESM-only · 纯 TypeScript · 零运行时依赖(仅 `./icons/lucide` 读 optional 依赖 `lucide-static`)

[![npm](https://img.shields.io/npm/v/@watert/svg-infovis.svg)](https://www.npmjs.com/package/@watert/svg-infovis)
[![pages](https://github.com/watert/svg-infovis/actions/workflows/pages.yml/badge.svg)](https://watert.github.io/svg-infovis/)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

[在线画廊](https://watert.github.io/svg-infovis/) · [函数索引](https://github.com/watert/svg-infovis/blob/main/docs/api-index.md) · [QUICKREF](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/QUICKREF.md)

![svg-infovis 能力总览](https://raw.githubusercontent.com/watert/svg-infovis/main/assets/hero.svg?v=57d4ef5)

> 上图是 `assets/hero.svg`, 由本仓脚本生成并受 `test/hero-svg.test.ts` 逐字节守卫 —— 内核导出变了而主图没重出, 测试当场红。

## 是什么 / 不是什么

- **是**: 结构与逻辑图的几何层 —— `nodeFit` 盒宽反算、`routeOrthogonal` / `routeCorridor` 正交路由、`layoutPanels` 多栏卡片墙、`./patterns` 声明式整图 Builder、25 个诊断码的 fail-closed 几何门禁, 以及 descriptor → 字节确定的 SVG。
- **不是**:
  - 不是数据可视化库(不绑比例尺 / 数据; 柱线饼桑基等真图表用 ECharts 出 SVG 后经 `embedAsset` 嵌进来);
  - 不是自动布局引擎(拓扑与排布归作者; Builder 封装的是确定性版式骨架, 不猜业务关系);
  - 不是交互 viewer 或动画播放器(产物是自包含静态 SVG; 装饰/表达用 SMIL 与内嵌 CSS 可让 `.svg` 零 JS 自播)。

## 装

```bash
bun add @watert/svg-infovis        # 运行时首选 bun, .ts 场景文件直跑
npm i @watert/svg-infovis          # 或 pnpm / yarn
```

- **ESM-only**: `moduleResolution` 用 `bundler` 或 `nodenext`(不支持老式 `node` / node10)。
- **Node 底线** `>= 20.16`; 没有 bun 时 `svginfo` CLI 自动退回 Node 类型剥离跑 `.ts`(建议 Node `>= 22.18`, 产物与 bun 逐字节相同)。
- 其它消费侧细节(可选依赖 `lucide-static`、已知边界)见 [`docs/consuming.md`](https://github.com/watert/svg-infovis/blob/main/docs/consuming.md)。

## 30 秒起手

### 方式 A: 声明式整图(`./patterns`, 最少代码)

只写业务 Spec, 拿到 `{ scene, options, plan }`(`plan` 含全部坐标与锚点读数, 可随时二次叠加自定义边与旁注):

```ts
// pattern.ts —— 同时导出 scene / options 的场景模块, 可直接交给 svginfo
import { buildValueChainScene } from '@watert/svg-infovis/patterns';

export const { scene, options } = buildValueChainScene({
  title: '一份声明 = 一张过门禁的图',
  stages: [
    { id: 'spec', label: '写 Spec', sub: '只写业务字段', tone: 'emerald', variant: 'tint' },
    { id: 'geom', label: '算几何', sub: '盒宽 / 折点 / 配色', tone: 'amber', variant: 'tint' },
    { id: 'svg', label: '过门禁出 SVG', sub: 'showcase 0 error', tone: 'slate', variant: 'solid' },
  ],
});

export default scene;
```

```bash
npx svginfo run pattern.ts -o pattern.svg              # 0 过 / 1 门禁不过(草稿照给) / 2 用法错
npx svginfo render pattern.ts --png pattern.png        # 出 SVG 并本地栅格化成 PNG
npx svginfo inspect pattern.ts --fit --showcase        # 不出图, 只看审计读数板
```

`svginfo` 会自动把场景里的 `@watert/svg-infovis` 及其子路径解析到已安装的包 —— **场景文件放在没有 `node_modules` 的任意目录也能跑**。

### 方式 B: 内核主链(细粒度控制节点与正交边)

```ts
// core.ts —— 盒宽反算 + 正交折点, 全程零手写折点坐标
import { THEMES, nodeFit, routeOrthogonal, type ExportOptions } from '@watert/svg-infovis';

const f = nodeFit({ label: '提取几何', sub: 'nodeFit 反算盒宽', level: 'showcase' });
const a = { x: 60, y: 40, w: f.w, h: f.h };
const b = { x: 60, y: 200, w: f.w, h: f.h };
const r = routeOrthogonal({ from: a, fromPort: { side: 'bottom' }, to: b, toPort: { side: 'top' } });

export const scene = {
  width: 0, height: 0,   // 0×0 + options.fit: 出口按内容自动定画布
  nodes: [{ id: 'a', rect: a, label: '提取几何', sub: 'nodeFit 反算盒宽' }, { id: 'b', rect: b, label: '正交路由' }],
  edges: [{ id: 'e', from: 'a', to: 'b', points: r.points }],
};
export const options: ExportOptions = { level: 'showcase', theme: THEMES.light, fit: { padding: 24 } };
export default scene;
```

同样用 `npx svginfo run core.ts -o core.svg` 出图。在自己的脚本里交付请直接调 `exportScene(scene, options)`(不带 `force`): 门禁不过抛 `ExportBlockedError`, 不拿草稿冒充交付(`draft === true` 即草稿)。更多起手模板与缺省值见 [QUICKREF](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/QUICKREF.md)。

## 能画什么, 从哪里进

全部视觉示例都在 [`examples/`](https://github.com/watert/svg-infovis/tree/main/examples) 与[在线画廊](https://watert.github.io/svg-infovis/)里。

| 你要画的 | 入口 / Builder | 仓内参考 |
|---|---|---|
| 多栏卡片墙 / 双栏信息图 / 面板内与跨栏走廊 | `./patterns` 的 `buildPanelsScene` 或主入口 `layoutPanels` + `routeCorridor` | `templates/panels.ts` · `examples/gallery/infographic-panels.ts` |
| 箭形价值链(阶段带 + 下方子卡片) | `./patterns` 的 `buildValueChainScene` | `examples/gallery/value-chain.ts` |
| 金字塔 / 逻辑漏斗(无比例尺) | `./patterns` 的 `buildTrapezoidScene` | `examples/gallery/trapezoid-pyramid.ts` · `trapezoid-funnel.ts` |
| 神庙模型(屋顶 + 支柱 + 底座) | `./patterns` 的 `buildHouseScene` | `examples/gallery/house.ts` |
| 阶梯演进(成熟度 / 阶段升级) | `./patterns` 的 `buildStaircaseScene` | `examples/gallery/staircase.ts` |
| 同心圆层级 / 闭环飞轮 | `./patterns` 的 `buildConcentricScene` · `buildFlywheelScene` | `examples/gallery/concentric-rings.ts` · `flywheel.ts` |
| 四象限 SWOT / 九宫格 | `./patterns` 的 `buildQuadrantScene` 或主入口 `quadrantShape` | `examples/gallery/quadrant-builder.ts` · `swot.ts` |
| 具象隐喻插画 + 文字引出标注(冰山 / 天平 / 拼图 / 双翼) | `./patterns` 的 `embedIllustration` · `buildIllustrationScene` + `assets/illustrations/` 三件套 | `examples/gallery/illustration-*.ts` |
| 时序泳道 / 分层架构 / 生命周期阶段带 | 仓内 `templates/{sequence,layered,lifecycle}.ts` 或 `svginfo new <name>` 脚手架 | `templates/*.ts` |
| 本体 / 图标说明卡 / 数值块 / 进度与图标阵列 | 主入口 `iconShape` 等 + `./blocks`(`progress` / `pictogram`) | `examples/gallery/ontology-icons.ts` · `examples/infograph/` |
| ECharts 等外来 SVG 底板 + 结构标注 | 主入口 `embedAsset` + `scene.embeds` | `examples/gallery/embed-panel.ts` |

## 6 个公共入口(`package.json` `exports` 为最终权威)

0.4.0 起公共面一次性收口为以下 6 条(不进 barrel 的子路径显式标注), 原 53 条业务子路径不再解析:

| 入口 | 内容 | 备注 |
|---|---|---|
| `.` | **主 barrel**: 几何原语 · shapes/descriptor/serialize · 7 tone × 3 variant 主题 · `nodeFit`/`routeOrthogonal`/`routeCorridor`/`layoutPanels` · `audit`/`exportScene`/`tryExport` · `embedAsset` · SMIL/CSS 动效 descriptor | 浏览器安全、零 `node:fs`、零第三方运行时依赖 |
| `./patterns` | **声明式场景 Builder 与插画组装**: `buildPanelsScene` · `buildValueChainScene` · `buildTrapezoidScene` · `buildHouseScene` · `buildConcentricScene` · `buildFlywheelScene` · `buildStaircaseScene` · `buildQuadrantScene` · `embedIllustration` · `buildIllustrationScene` | 不进 barrel, 预留未来迁出伴生包 |
| `./blocks` | **带数值语义的组合块**: 进度条 / 堆叠条 / 图标阵列(契约 `{ shape, bounds }`) | 不进 barrel; 数值由作者声明 |
| `./icons/lucide` | 图标素材读盘(`iconAsset` / `findIcon`, 依赖 optional `lucide-static`) | **唯一含 `node:fs` 的入口**, 不进 barrel |
| `./geometry` | 纯几何原语聚合(向量 / 圆角路径 / 几何谓词 / 端口 / 格子 / 行列与锚点摆放) | 纯函数, 不含形状与审计 |
| `./package.json` | npm 元信息惯例 | — |

从 `0.3.x` 升级读 `0.4.0` 的 exports 变更与分级规则: [`docs/internals/public-api.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/public-api.md)。函数级符号归属查 [`docs/api-index.md`](https://github.com/watert/svg-infovis/blob/main/docs/api-index.md)。

## 给 coding agent 装 skill

本仓自带 Agent Skill, 装上后 agent 知道何时选它、按图型只读哪 1–2 份最小阅读包、按诊断码修几何、以及交付前过 `exportScene`:

```bash
npx skills add watert/svg-infovis          # 装到当前项目
npx skills add watert/svg-infovis -g       # 装到全局(跨项目可见)
npx skills add watert/svg-infovis --list   # 只列仓里有什么 skill(应只出 svg-infovis 一个)
```

装出来是 11 项真身(`SKILL.md` + `QUICKREF.md` + 8 份 `refs/*.md` + `examples/`), 其中 `examples/` 带**八张参考 PNG + 逐字节一致的 TS 源码副本**, 让只装 skill、读不了 SVG 文本的 agent 也能看图校准。

## 四条不变的设计纪律

- **零运行时依赖** —— 本体与 barrel 不引第三方包; `lucide-static` 仅 optional, 只在 `./icons/lucide` 与 `svginfo icons` 读它。
- **字节确定性** —— 禁 `Date.now` / `Math.random`, 同输入必出逐字节相同 SVG, 回归对账直接 diff 文本。
- **fail-closed 门禁** —— 25 个诊断码(`DIAGNOSTIC_CODES`: audit 17 + cluster 4 + density 4)统一注册, `standard` / `showcase` 两档; `exportScene` 不过不出交付图, 诊断必带 `evidence` 与 `supportedFixes`。`<svg>` 自动带 `role="img"` / `<title>` 无障碍语义。
- **一处事实一处** —— 数字只有一个权威出处(`QUICKREF.md` / `PATTERNS_DEFAULTS` / `THRESHOLDS`), 代码与文档不互抄。

## 仓内开发与文档地图

```bash
git clone https://github.com/watert/svg-infovis.git && cd svg-infovis
bun install
bun run examples/start/full-chain.ts > /tmp/chain.svg   # 全链示例
bun run verify                                          # build + bun test + tsc --noEmit, 改源码必过
bun run --cwd website prerender && bun run --cwd website dev   # 本地画廊(端口 5180)
```

- 作者起手与契约: [QUICKREF](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/QUICKREF.md) · [SKILL.md](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/SKILL.md) · [Scene 契约](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/refs/contract.md) · [25 个门禁码全表](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/refs/diagnostics.md) · [配方](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/refs/recipes.md)
- 架构与公共面: [分层契约 `layering.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/layering.md) · [设计原则与事故出处 `principles.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/principles.md) · [公共面变更分级 `public-api.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/public-api.md) · [纪律全表 `policies.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/policies.md)
- 路线与协作: [`ROADMAP.md`](https://github.com/watert/svg-infovis/blob/main/ROADMAP.md) · [逻辑视觉模式路线图](https://github.com/watert/svg-infovis/blob/main/docs/visual-patterns-roadmap.md) · [`AGENTS.md`](https://github.com/watert/svg-infovis/blob/main/AGENTS.md) · [`contributing.md`](https://github.com/watert/svg-infovis/blob/main/docs/contributing.md)
- 发布与 npm 页说明: npm 包 `files` 只带 `dist` / `src` / `blocks` / `scripts` / `templates` / `assets` / `skills` 与 `README.md` / `LICENSE`; 本 README 中指向仓内文档与示例的链接均使用 GitHub 绝对地址, 因此在 npm 包页面上同样可点。发布 SOP 见 [`docs/npm-release.md`](https://github.com/watert/svg-infovis/blob/main/docs/npm-release.md)。

## License

MIT(见 [LICENSE](./LICENSE))。图标素材 `lucide-static` 为 ISC; `assets/embeds/` 底板为 Apache 2.0。
