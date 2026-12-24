// geometry · 纯几何原语聚合出口(0.4.0 公共面收口, L3 破坏性变更)
// 原 exports 里 10 条 `./geometry/<文件>` 子路径合并为唯一入口 `./geometry`;
// 模块仍按文件拆分(内部搬家不再动公共面), 对外只认这一条聚合入口。
// 本文件只做同层相对再导出: geometry 不碰 shapes/blocks/knives(判据见 test/layering.test.ts)。
export * from './vec.js';
export * from './rounded-path.js';
export * from './predicates.js';
export * from './text-rows.js';
export * from './inline-text.js';
export * from './port.js';
export * from './box.js';
export * from './grid.js';
export * from './pack.js';
export * from './place.js';
export * from './measure.js';
