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
// 腿一 Phase 3 (L0 增量): M2 梯形叠层 / 神庙支柱 · M4 阶梯演进
export {
  TRAPEZOID_DEFAULTS, buildTrapezoidScene, trapezoidPoints,
  type TrapezoidMode, type TrapezoidLayerSpec, type TrapezoidSceneSpec,
  type TrapezoidCalloutPlan, type TrapezoidLayerPlan, type TrapezoidChromePlan, type TrapezoidPlan,
} from './trapezoid.js';
export {
  HOUSE_DEFAULTS, buildHouseScene,
  type HouseSectionSpec, type HousePillarSpec, type HouseSceneSpec,
  type HouseRoofPlan, type HousePillarPlan, type HouseBasePlan, type HouseChromePlan, type HousePlan,
} from './house.js';
export {
  STAIRCASE_DEFAULTS, buildStaircaseScene,
  type StaircaseDirection, type StaircaseStepSpec, type StaircaseSceneSpec,
  type StaircaseStepPlan, type StaircaseChromePlan, type StaircasePlan,
} from './staircase.js';
// 腿一 Phase 3 (L0 增量): M3 同心圆 / 闭环飞轮 · 存量 quadrant Builder 收口
export {
  CONCENTRIC_DEFAULTS, FLYWHEEL_DEFAULTS,
  buildConcentricScene, buildFlywheelScene,
  polarPoint, annulusPath, arcSegmentPath,
  type RadialLabelSide, type FlywheelLabelLayout, type ConcentricRingSpec, type ConcentricSceneSpec,
  type FlywheelStepSpec, type FlywheelSceneSpec, type RadialChromePlan,
  type ConcentricRingPlan, type ConcentricCalloutPlan, type ConcentricPlan,
  type FlywheelStepPlan, type FlywheelPlan,
} from './radial.js';
export {
  QUADRANT_SCENE_DEFAULTS, buildQuadrantScene,
  type QuadrantCellSpec, type QuadrantSceneSpec, type QuadrantCellPlan, type QuadrantChromePlan, type QuadrantPlan,
} from './quadrant.js';
// 腿一 Phase 4 (L0 增量): 存量 sequence / lifecycle / layered 模板 Builder 收口
export {
  SEQUENCE_DEFAULTS, buildSequenceScene, sequenceLifelineStyle,
  type SequenceActorSpec, type SequenceMessageSpec, type SequenceActivationSpec,
  type SequenceSceneSpec, type SequenceMessagePlan, type SequenceChromePlan, type SequencePlan,
} from './sequence.js';
export {
  LIFECYCLE_DEFAULTS, buildLifecycleScene, lifecycleBandRuleStyle,
  type LifecycleBandSpec, type LifecycleStateSpec, type LifecycleTransitionSpec,
  type LifecycleSceneSpec, type LifecycleRouteFamily, type LifecycleChromePlan,
  type LifecyclePlan, type LifecycleSide,
} from './lifecycle.js';
export {
  LAYERED_SCENE_DEFAULTS, buildLayeredScene,
  type LayeredFrameMode, type LayeredSideBasis,
  type LayeredNodeSpec, type LayeredLayerSpec, type LayeredEdgeSpec,
  type LayeredSceneSpec, type LayeredLayerPlan, type LayeredGapPlan,
  type LayeredEdgePlan, type LayeredChromePlan, type LayeredPlan,
} from './layered.js';
