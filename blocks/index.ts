// blocks · 组合块层聚合出口(0.4.0 公共面收口, L3 破坏性变更)
// 原 `./blocks/progress` 与 `./blocks/pictogram` 两条 exports 子路径合并为唯一入口 `./blocks`;
// 新增块只在本文件 `export *` 汇入, 不再按文件开子路径(白名单防公共面膨胀)。
// 两份块无同名导出: progress 的 Block/Progress*/StackedBar* 与 pictogram 的 Pictogram* 各归各。
export * from './progress.js';
export * from './pictogram.js';
