// =====================================================================
// patterns/index · 视觉模式 Phase 1 私有入口(仅内部相对 import 用)
//
// ⚠ 不进 `src/index.ts` barrel、不进 `package.json` exports —— 公开暴露与 exports 54→6 同车
// 在 0.4.0 做; 见 docs/visual-patterns-roadmap.md。仓内示例 / 测试用相对路径引本文件。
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
