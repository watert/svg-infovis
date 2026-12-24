# svg-infovis

声明式结构图库: 用 TypeScript 描述业务结构, 由内核计算盒宽、正交连线和多栏排版, 输出自包含 SVG。
本体零运行时依赖, 同一输入生成逐字节相同的 SVG 文本, 回归可直接 diff(optional 依赖 `lucide-static` 仅供图标功能使用)。

[![npm](https://img.shields.io/npm/v/@watert/svg-infovis.svg)](https://www.npmjs.com/package/@watert/svg-infovis)
[![pages](https://github.com/watert/svg-infovis/actions/workflows/pages.yml/badge.svg)](https://watert.github.io/svg-infovis/)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

[在线画廊](https://watert.github.io/svg-infovis/) · [函数索引](https://github.com/watert/svg-infovis/blob/main/docs/api-index.md) · [QUICKREF](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/QUICKREF.md)

![svg-infovis 能力总览](assets/hero.svg)

> 首图是以下 4 个示例导出结果的等比拼版(重出脚本 `bun run examples/gallery/readme-hero.ts`, `test/hero-svg.test.ts` 负责比对字节):
> 左上 [`infographic-panels`](https://github.com/watert/svg-infovis/blob/main/examples/gallery/infographic-panels.ts)(双栏信息图) · 右上 [`lifecycle-agent-run`](https://github.com/watert/svg-infovis/blob/main/examples/gallery/lifecycle-agent-run.ts)(状态机) · 左下 [`sequence-archify-style`](https://github.com/watert/svg-infovis/blob/main/templates/sequence-archify-style.ts)(时序泳道) · 右下 [`value-chain`](https://github.com/watert/svg-infovis/blob/main/examples/gallery/value-chain.ts)(价值链)。点击链接可查看对应源码。

## 适用范围

- 适合画结构与逻辑图: 提供文字量测盒宽(`nodeFit`)、正交路由(`routeOrthogonal` / `routeCorridor`)、多栏布局(`layoutPanels`)、整图 Builder(`./patterns`)和导出前的几何检查。
- 不画数据图表: 不绑定数据与比例尺。柱线图、饼图、桑基图等可先用 ECharts 生成 SVG, 再通过 `embedAsset` 嵌入场景加标注。
- 不做自动拓扑推断: 节点关系和排布由调用方指定; `./patterns` 提供的是固定版式的 Builder, 不根据文字猜测业务结构。
- 输出静态 SVG: 不带交互 viewer 或动画播放器; 需要动效时只能用 SMIL 或内嵌 CSS 让 `.svg` 在无 JS 环境下播放。

## 安装

```bash
bun add @watert/svg-infovis        # 运行时首选 bun, .ts 场景文件可直接执行
npm i @watert/svg-infovis          # 或 pnpm / yarn
```

- ESM-only, `tsconfig` 的 `moduleResolution` 需设为 `bundler` 或 `nodenext`(不支持 `node` / node10)。
- 只调库接口时 Node 版本要求 `>= 20.16`(对应 `package.json` 的 `engines`)。
- 用 `svginfo` CLI 跑 `.ts` 场景文件时优先调用 PATH 中的 `bun`; 没有 `bun` 时改用 Node 类型剥离, 要求 Node `>= 22.6`, 建议 `>= 22.18`(22.18 起默认开启类型剥离; 22.6–22.17 需给 `svginfo` 命令本身也带上 `--experimental-strip-types`)。两种方式导出的 SVG 字节一致。
- 图标入口 `./icons/lucide` 与 `svginfo icons` 需要可选依赖 `lucide-static`。其它消费限制见 [`docs/consuming.md`](https://github.com/watert/svg-infovis/blob/main/docs/consuming.md)。

## 快速开始

### 方式 A: 用 `./patterns` 生成整图

传入业务参数, Builder 返回 `{ scene, options, plan }`。`plan` 里有计算好的坐标和锚点, 需要追加自定义连线或旁注时可在导出前直接修改 `scene`。

```ts
// pattern.ts —— 导出 scene / options 的场景模块, 可直接交给 svginfo
import { buildValueChainScene } from '@watert/svg-infovis/patterns';

export const { scene, options } = buildValueChainScene({
  title: '春茶加工流程',
  stages: [
    { id: 'pick', label: '采摘', sub: '鲜叶采摘与分级', tone: 'emerald', variant: 'tint' },
    { id: 'wither', label: '萎凋', sub: '摊青与失水控制', tone: 'amber', variant: 'tint' },
    { id: 'fix', label: '杀青', sub: '高温终止酶促氧化', tone: 'slate', variant: 'solid' },
  ],
});

export default scene;
```

```bash
npx svginfo run pattern.ts -o pattern.svg              # 导出 SVG; 退出码 0=过门禁 / 1=门禁未过(仍输出草稿) / 2=用法或环境错误
npx svginfo render pattern.ts --png pattern.png        # 栅格化为 PNG(中间 SVG 放临时目录, 跑完即删)
npx svginfo inspect pattern.ts --fit --showcase        # 不导出文件, 打印几何审计读数
```

通过 `svginfo` 运行或预览时, CLI 会把场景里的 `@watert/svg-infovis` 及其子路径映射到已安装的包, 因此场景文件所在目录没有 `node_modules` 也能跑。若绕过 CLI 直接 `bun run` 执行 `.ts` 文件, 则仍需在当前项目安装该包。

### 方式 B: 用几何内核排节点和边

```ts
// core.ts —— nodeFit 计算盒宽, routeOrthogonal 生成正交折点
import { THEMES, nodeFit, routeOrthogonal, type ExportOptions } from '@watert/svg-infovis';

const f = nodeFit({ label: '提取几何', sub: 'nodeFit 反算盒宽', level: 'showcase' });
const a = { x: 60, y: 40, w: f.w, h: f.h };
const b = { x: 60, y: 200, w: f.w, h: f.h };
const r = routeOrthogonal({ from: a, fromPort: { side: 'bottom' }, to: b, toPort: { side: 'top' } });

export const scene = {
  width: 0, height: 0,   // 0×0 配合 options.fit: 导出时按内容确定画布尺寸
  nodes: [{ id: 'a', rect: a, label: '提取几何', sub: 'nodeFit 反算盒宽' }, { id: 'b', rect: b, label: '正交路由' }],
  edges: [{ id: 'e', from: 'a', to: 'b', points: r.points }],
};
export const options: ExportOptions = { level: 'showcase', theme: THEMES.light, fit: { padding: 24 } };
export default scene;
```

同样执行 `npx svginfo run core.ts -o core.svg` 出图。在自己的脚本里导出时:

- `exportScene(scene, options)`(不传 `force`): 门禁未通过会抛 `ExportBlockedError`, 不会返回交付用 SVG。
- `tryExport(scene, options)`: 不抛门禁异常, 返回 `{ svg, report, draft }`; 其中 `draft === true` 表示这是门禁未通过(或含估算值、缓存陈旧)的草稿图, 调用方需自行判断能否使用。`report` 里有完整诊断。
- 更多模板和缺省值见 [QUICKREF](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/QUICKREF.md)。

## 图型与入口对照

完整示例见仓库的 [`examples/`](https://github.com/watert/svg-infovis/tree/main/examples) 目录和[在线画廊](https://watert.github.io/svg-infovis/)。表中「仓内参考」路径均相对于仓库根目录。

| 图型 | 入口 / Builder | 仓内参考 |
|---|---|---|
| 多栏卡片墙、双栏信息图、跨栏连线 | `./patterns` 的 `buildPanelsScene`, 或主入口 `layoutPanels` + `routeCorridor` | `templates/panels.ts` · `examples/gallery/infographic-panels.ts` |
| 价值链(阶段箭形带 + 下方子卡片) | `./patterns` 的 `buildValueChainScene` | `examples/gallery/value-chain.ts` |
| 金字塔、漏斗(不按数值比例缩放) | `./patterns` 的 `buildTrapezoidScene` | `examples/gallery/trapezoid-pyramid.ts` · `trapezoid-funnel.ts` |
| 屋顶-支柱-底座结构图 | `./patterns` 的 `buildHouseScene` | `examples/gallery/house.ts` |
| 阶梯(成熟度、阶段演进) | `./patterns` 的 `buildStaircaseScene` | `examples/gallery/staircase.ts` |
| 同心圆、飞轮(飞轮标注缺省 `labelLayout` 为 `'orbit'`) | `./patterns` 的 `buildConcentricScene` · `buildFlywheelScene` | `examples/gallery/concentric-rings.ts` · `flywheel.ts` |
| 四象限(SWOT)、九宫格 | `./patterns` 的 `buildQuadrantScene` 或主入口 `quadrantShape` | `examples/gallery/quadrant-builder.ts` · `swot.ts` |
| 具象插画 + 文字引出标注(冰山、天平、拼图、双翼等) | `./patterns` 的 `embedIllustration` · `buildIllustrationScene`, 配合 `assets/illustrations/` | `examples/gallery/illustration-*.ts` |
| 时序泳道、分层架构、生命周期阶段带 | 模板 `templates/{sequence,layered,lifecycle}.ts`, 或用 `npx svginfo new <name>` 生成起手文件 | `templates/` 目录 |
| 图标说明卡、数值块、进度条、图标阵列 | 主入口 `iconShape` 等 + `./blocks` 的 `progressBlock` / `stackedBarBlock` / `pictogramShape` | `examples/gallery/ontology-icons.ts` · `examples/infograph/` |
| 在 ECharts 等外部 SVG 上叠加标注 | 主入口 `embedAsset` + `scene.embeds` | `examples/gallery/embed-panel.ts` |

## 公共入口

0.4.0 起只提供 `package.json` `exports` 中的 6 个公共入口, 原 0.3.x 的 53 条业务子路径不再导出。`./patterns`、`./blocks` 和 `./icons/lucide` 都不从主入口 `.` 转发(不进 barrel)。

| 入口 | 包含内容 | 依赖与限制 |
|---|---|---|
| `.` | 主入口: 几何原语、shapes / descriptor / serialize、7 tone × 3 variant 主题、`nodeFit` / `routeOrthogonal` / `routeCorridor` / `layoutPanels`、`audit` / `exportScene` / `tryExport`、`embedAsset`、SMIL / CSS 动效 descriptor | 可在浏览器运行; 不含 `node:fs`, 无第三方运行时依赖 |
| `./patterns` | 场景 Builder 与插画组装: `buildPanelsScene` · `buildValueChainScene` · `buildTrapezoidScene` · `buildHouseScene` · `buildConcentricScene` · `buildFlywheelScene` · `buildStaircaseScene` · `buildQuadrantScene` · `embedIllustration` · `buildIllustrationScene` | 不从 `.` 导出 |
| `./blocks` | 带数值语义的组合块: 进度条、堆叠条、图标阵列, 返回契约 `{ shape, bounds }` | 数值由调用方声明, 不从 `.` 导出 |
| `./icons/lucide` | `iconAsset` / `findIcon` 从磁盘读取图标素材 | 需安装 optional 依赖 `lucide-static`; 唯一含 `node:fs` 的入口, 不从 `.` 导出 |
| `./geometry` | 纯几何函数: 向量、圆角路径、几何谓词、端口、格子、行列与锚点摆放 | 不含形状 descriptor 与门禁审计 |
| `./package.json` | npm 包元信息 | — |

从 `0.3.x` 迁移请看 [`docs/internals/public-api.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/public-api.md) 的 exports 变更说明; 具体函数属于哪个入口可查 [`docs/api-index.md`](https://github.com/watert/svg-infovis/blob/main/docs/api-index.md)。

## 给 coding agent 安装 skill

仓库自带 Agent Skill, 内容涵盖图型选型、最小阅读包路径、按诊断码修几何的步骤, 以及交付前调用 `exportScene` 的要求:

```bash
npx skills add watert/svg-infovis          # 装到当前项目
npx skills add watert/svg-infovis -g       # 装到全局(跨项目可用)
npx skills add watert/svg-infovis --list   # 只列出仓库里的 skill(应只列出 svg-infovis)
```

安装得到的文件包括 `SKILL.md`、`QUICKREF.md`、`refs/` 下的 8 份文档, 以及 `examples/` 目录。`examples/` 里有 8 张参考 PNG 和逐字节一致的 TS 源码副本, 只支持读图、读不了 SVG 文本的 agent 可以用 PNG 对照版式。

## 几何门禁与输出约定

- 门禁分 `standard` 和 `showcase` 两档, 诊断码统一注册在 `DIAGNOSTIC_CODES`(共 25 个: audit 17 + cluster 4 + density 4)。每条诊断附带 `evidence`(触发数据)和 `supportedFixes`(可选修法)。
- 无障碍属性缺省不输出(不影响既有字节); 在 options 里传了 `title` 或 `desc` 时, 根 `<svg>` 才会带 `role="img"`, `title` 同时写成 `aria-label` 和 `<title>`, `desc` 写成 `<desc>`。
- 内核不使用 `Date.now` 和 `Math.random`, 保证相同输入产生相同字节, 便于 git diff 和快照比对。

## 本地开发与文档索引

```bash
git clone https://github.com/watert/svg-infovis.git && cd svg-infovis
bun install
bun run examples/start/full-chain.ts > /tmp/chain.svg   # 全链示例
bun run verify                                          # build + bun test + tsc --noEmit, 改源码后需通过
bun run --cwd website prerender && bun run --cwd website dev   # 本地画廊(端口 5180)
```

- 起手与契约: [QUICKREF](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/QUICKREF.md) · [SKILL.md](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/SKILL.md) · [Scene 契约](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/refs/contract.md) · [25 个门禁码全表](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/refs/diagnostics.md) · [配方](https://github.com/watert/svg-infovis/blob/main/skills/svg-infovis/refs/recipes.md)
- 架构与公共面: [`layering.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/layering.md) · [`principles.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/principles.md) · [`public-api.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/public-api.md) · [`policies.md`](https://github.com/watert/svg-infovis/blob/main/docs/internals/policies.md)
- 路线与协作: [`ROADMAP.md`](https://github.com/watert/svg-infovis/blob/main/ROADMAP.md) · [逻辑视觉模式路线图](https://github.com/watert/svg-infovis/blob/main/docs/visual-patterns-roadmap.md) · [`AGENTS.md`](https://github.com/watert/svg-infovis/blob/main/AGENTS.md) · [`contributing.md`](https://github.com/watert/svg-infovis/blob/main/docs/contributing.md)
- npm 包内容与发布: `package.json` 的 `files` 只包含 `dist` / `src` / `blocks` / `scripts` / `templates` / `assets` / `skills` 以及 `README.md` / `LICENSE`; `docs/`、`examples/` 和 `ROADMAP.md` 不随包发布, 只在 GitHub 仓库中提供。发布步骤见 [`docs/npm-release.md`](https://github.com/watert/svg-infovis/blob/main/docs/npm-release.md)。

## License

MIT(见 [LICENSE](./LICENSE))。图标素材 `lucide-static` 为 ISC 许可; `assets/embeds/` 底板为 Apache 2.0。
