// =====================================================================
// patterns/index · `./patterns` 单聚合公共入口(高层声明式场景 Builder + 插画组装)
//
// 纪律(见 docs/visual-patterns-roadmap.md 第二节):
//   · 这是 0.4.0 收口后的 6 个公共入口之一; **不进 `src/index.ts` barrel**, 预留未来整块迁出伴生包
//   · 所有 Builder 共享 `BuiltDiagram<TPlan> = { scene, options, plan }` 契约
//   · 底层拆分文件(contract / panels / chevron / value-chain / embed/illustration)保持仓内私有模块,
//     不单独进 `package.json` exports; 重构零 L3 破坏债
// =====================================================================

export {
  PATTERNS_DEFAULTS,
  type BuiltDiagram, type DiagramChrome, type ResolvedChrome,
  readDiagramChrome, resolvePatternBase,
} from './contract.js';
export {
  buildPanelsScene,
  type PanelsSceneSpec, type PatternPanelSpec, type PatternPanelRowSpec, type PatternPanelCardSpec,
  type PanelPortSpec, type PanelInnerEdgeSpec, type PanelCorridorRef, type PanelCrossEdgeGroupSpec,
} from './panels.js';
export {
  CHEVRON_LAYOUT, chevronRowGeometry,
  type ChevronStage, type ChevronLayoutOptions, type ChevronCell, type ChevronRowGeometry,
} from './chevron.js';
export {
  VALUE_CHAIN_DEFAULTS, buildValueChainScene,
  type ValueChainStageSpec, type ValueChainCardSpec, type ValueChainSceneSpec,
  type ValueChainStagePlan, type ValueChainColumnPlan, type ValueChainChromePlan, type ValueChainPlan,
} from './value-chain.js';
// 腿二: 静态无字 SVG + meta.json + guide.md 资产包协议(实现住在 embed/, 经本聚合入口对外暴露)
export {
  embedIllustration, buildIllustrationScene,
  type IllustrationSide, type IllustrationAlign, type IllustrationAnchor, type IllustrationSlot,
  type IllustrationMeta, type EmbedIllustrationOptions, type ProjectedAnchor, type ProjectedSlot,
  type IllustrationResult, type IllustrationCallout, type IllustrationSceneSpec, type IllustrationPlan,
  type BuiltIllustrationScene,
} from '../embed/illustration.js';
