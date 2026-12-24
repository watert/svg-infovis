# svg-infovis

**Diagramming 几何内核** —— 把"几何"从"渲染"里拆出来的那一层: 盒宽反算、正交折点、几何谓词、门禁审计, 以及 descriptor → 字节确定的 SVG 字符串。

ESM-only · 纯 TypeScript · 零运行时依赖(唯一例外: `./icons/lucide` 入口读 optional 依赖 `lucide-static`)

[![npm](https://img.shields.io/npm/v/@watert/svg-infovis.svg)](https://www.npmjs.com/package/@watert/svg-infovis)
[![pages](https://github.com/watert/svg-infovis/actions/workflows/pages.yml/badge.svg)](https://watert.github.io/svg-infovis/)

![full chain](assets/hero.svg)

*上图由本仓自己生成: 它就是仓里的 `assets/hero.svg`, 是 `bun run examples/start/full-chain.ts` 的产物(showcase 档门禁)。`test/hero-svg.test.ts` 断言它与该示例的当前导出**逐字节一致** —— 内核改了字节而这张图没重出, 测试当场红。*

## 是什么 / 不是什么

- **是**: 把"几何"从"渲染"里拆出来的那一层 —— 盒宽反算、正交折点、几何谓词、门禁审计、descriptor → 字节确定的 SVG。
- **不是**: data visualization 库(不绑比例尺 / 数据)、不是 layout 引擎(排布是作者的决策, core 不猜意图)、不是渲染器(产物是自包含 SVG)。

## 装

```bash
bun add @watert/svg-infovis        # 首选 —— 运行时推荐 bun
npm i @watert/svg-infovis          # 或 pnpm add / yarn add
```

```ts
import { THEMES, nodeFit, tryExport } from '@watert/svg-infovis';   // 主 barrel: 绝大多数消费方只用这一条
```

- 公共面收口为 **6 个硬边界入口**(见下节), 原 53 条业务子路径(逐文件映射)不再逐个承诺。

- **运行时优先 bun**: 场景文件是 `.ts` —— `bun run scene.ts` / `svginfo run scene.ts` 直跑, 零配置零 flag, 产物即 SVG。没有 bun 时 `svginfo` 退到 node ≥22.6 的类型剥离跑同一个文件(实测产物逐字节相同)。
- **ESM-only**(不发 CJS); `moduleResolution` 用 `bundler` 或 `nodenext`, 老式的 `node`(node10 档)不支持。
- 完整起手代码(可直接跑的一段)在 [`QUICKREF.md`](./QUICKREF.md) 的「30 秒起手」。
- 消费侧其余须知(engines 低线 / 可选依赖 / CLI / 已知不支持)→ [`docs/consuming.md`](./docs/consuming.md)

## 三条口吻

- **零运行时依赖** —— 库本体与 barrel 不引任何第三方包; 唯一第三方 `lucide-static`(图标素材)声明为 optional, 只在 `./icons/lucide` 与 CLI 的 `icons` 档被读到。
- **字节确定性** —— 禁 `Date.now` / `Math.random`, 同输入 → 逐字节相同输出; 于是回归对账走 SVG **文本** diff(比 PNG 像素准), 仓库里也不囤图片快照。
- **一处事实一处** —— 每个数字只有一个权威出处, 文档不互相抄一份。

## 6 个公共入口(`package.json` `exports` 为最终权威)

| 入口 | 放什么 | 何时用 |
|---|---|---|
| `.` | **主 barrel**: 浏览器安全、零 `node:fs`; 含几何原语 / 描述符与序列化 / 主题 / 守卫 / 形状与排版件 / 路由·布局·审计等刀刃 / `scene` 与 `export` / `isMainModule`(原 `./runtime` 已并掉) | 绝大多数消费方 `import { ... } from '@watert/svg-infovis'` 即可 |
| `./patterns` | **高层声明式场景 Builder / 插画组装**: `buildPanelsScene` · `buildValueChainScene` / `chevronRowGeometry` · `embedIllustration` / `buildIllustrationScene` + `BuiltDiagram` / `DiagramChrome`(0.4.0 起公开; 不进 barrel, 预留未来整块迁出伴生包, 路线见 [`docs/visual-patterns-roadmap.md`](./docs/visual-patterns-roadmap.md)) | 要用声明式 Builder 组装整图 / 拼具象隐喻插画资产时(种子资产见 `assets/illustrations/`) |
| `./blocks` | **带数值语义的组合块**: 单值进度条 / 100% 堆叠条 / 图标阵列(合并原 `blocks/progress` 与 `blocks/pictogram`); 契约 `{ shape, bounds }`, 不进 barrel | 需要按作者声明的比例 / 计数出块时 |
| `./icons/lucide` | **唯一含 `node:fs` 的入口**: 图标素材读盘(optional 依赖 `lucide-static`), 与浏览器入口隔离 | 需要图标素材 `iconAsset` / 图标名查询时 |
| `./geometry` | **纯几何原语**聚合(合并原 10 条 `geometry/*`: 向量 · 圆角路径 · 几何谓词 · 行块 / 行内标记 · 端口与盒 · 均匀格子 · 行列摆放 · 锚点摆放) | 只想拿纯几何、不要形状 / 审计侧时 |
| `./package.json` | npm 惯例 | 读版本 / 元信息 |

- 原 53 条业务子路径(`shapes/*` · `knives/*` · `descriptor` · `serialize` · `scene` · `export` · `theme` · `guard` · `embed/*` · `icons/svg-parse` / `icons/path-data` · `geometry/*` 逐条 · `blocks/*` 逐条 · `runtime`)全部收口进上述入口, 不再逐个承诺; 旧路径不再解析(0.4.0 一次性迁移, 不留过渡层)。
- 零运行时依赖 —— 库本体与主 barrel 不引任何第三方包; 唯一第三方 `lucide-static`(图标素材)声明为 optional, 只在 `./icons/lucide` 与 CLI 的 `icons` 档被读到。

函数级索引(哪个符号在哪个入口 / 哪个领域)→ [`docs/api-index.md`](./docs/api-index.md)

## 给 coding agent 装 skill

本仓自带一份 Agent Skill(`skills/svg-infovis/SKILL.md`, 同时随包发布), 装了它 agent 就知道何时该拿这个内核画图、画的时候守什么。

```bash
npx skills add watert/svg-infovis        # 装到当前项目(认得的 agent 各装一份)
npx skills add watert/svg-infovis -g     # 装到全局(跨项目可见)
npx skills add watert/svg-infovis --list # 只看看仓里有什么 skill
```

装出来是**十一项真身**: `SKILL.md` + `QUICKREF.md` + `refs/{recipes,contract,diagnostics,aesthetics,pitfalls,styling,layout,motion}.md` + `examples/`(八张参考图 + 源码副本 —— 给"只装了 skill、没有源码"的 agent 对着**图 + 代码**校准: 序列 / 阶段带 / 学术风 / 判定流 / 四象限 / 九宫格 / 双栏信息图 / 纯缺省观感各一张)。为什么是这几份、动仓结构时有哪些坑 → [`AGENTS.md`](./AGENTS.md) 的「skill 与文档的真身在哪」。

## 仓内开发

```bash
git clone https://github.com/watert/svg-infovis.git && cd svg-infovis
bun install
bun run examples/start/full-chain.ts > /tmp/chain.svg   # scene → route → audit → export 全链
bun run verify                                          # 改完源码的唯一验收动作
```

起手细节、常用入口表、会咬人的两个坑(出图别加 `2>&1` / 外来 SVG 的 `var()` 展平)→ [`docs/contributing.md`](./docs/contributing.md)

## 文档

- [`QUICKREF.md`](./QUICKREF.md) —— **画图只读这一页**: 起手代码 / 缺省值表 / 误用 / 动手前七问(数字只在它手里)
- [`skills/svg-infovis/SKILL.md`](./skills/svg-infovis/SKILL.md) —— 何时用 / 怎么用(coding agent 视角)与改内核的纪律; 同装的还有 [`refs/contract.md`](./skills/svg-infovis/refs/contract.md)(三层入口 / `Scene` 逐字段契约 / 出口三件套)、[`refs/diagnostics.md`](./skills/svg-infovis/refs/diagnostics.md)(24 个门禁码全表: 档位 / 含义 / 往哪修)与 [`examples/`](./skills/svg-infovis/examples/README.md)(八张参考图 + 源码副本)
- [`docs/internals/layering.md`](docs/internals/layering.md) · [`docs/internals/principles.md`](docs/internals/principles.md) · [`docs/internals/public-api.md`](docs/internals/public-api.md) —— 分层契约与边界规则 · 设计意图与逼它出来的事故 · 公共承诺面与破坏性改动四步
- [`docs/`](./docs/) —— 主题研究(`theme` · `mermaid-geometry` · `infograph-roadmap` · `animation-*` · `avatar-lab-parity`)、发布 SOP(`npm-release`)、本 README 抽出的三份(`api-index` · `consuming` · `contributing`)
- [`ROADMAP.md`](./ROADMAP.md) —— 立项依据与后续方向; [`AGENTS.md`](./AGENTS.md) —— 仓库结构、产物纪律与协作须知

> ⚠ 包内没有 `docs/` 与 `ROADMAP.md`, 也没有**仓根**的 `examples/`(出图示例 + `manifest.ts`)—— 上面指向它们的链接只在**仓库**里有效。
> 包内**有**的是: `dist/` `src/` `blocks/` `scripts/` `templates/` `assets/` `skills/` + `README.md`(`files` 白名单见 `package.json`)。所以"怎么引、能引什么"要分三档看 —— [`skills/svg-infovis/SKILL.md`](./skills/svg-infovis/SKILL.md) 的「三条路」表。
> 仓根的 `QUICKREF.md` 与 `refs/{aesthetics,contract,diagnostics,layout,motion,pitfalls,recipes,styling}.md` 是**软链**(真身在 `skills/svg-infovis/`; 仓根 `refs/` 是 skill `refs/` 的完整 8 份映射), 改内核那几份文档(含纪律全表)的真身在 [`docs/internals/`](./docs/internals/), skill 内的 `examples/` 同样是真身 —— 改内容一律改真身, 详见 `AGENTS.md`。

## License

MIT(见 [LICENSE](./LICENSE))。图标素材 `lucide-static` 为 ISC; `assets/embeds/` 底板为 Apache 2.0。
