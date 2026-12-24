// =====================================================================
// gallery/layered-builder · 分层架构 Builder 收口(虚构题材: 社区咖啡工坊的点单履约链)
//   bun run examples/gallery/layered-builder.ts > /tmp/layered-builder.svg
//
// 这张图证明什么: `./patterns` 的 `buildLayeredScene` 把分层骨架收成纯业务声明 ——
// 只写 3 层 / 各行节点 / 谁连谁 + 页眉页脚, 不碰盒宽反算、行内居中、层距账本、层框派生、
// 走廊腰线分配或 route 胶水(同等规模手写 SceneNode/Group/Edge 胶水通常要 150+ 行)。
//   · 相邻层末行 → 首行的竖直通道自动选面(bottom → top), 其余边显式给端口面
//   · 边可以直接指向**层 id**(整带锚点), 端口落在层框线上; `plan` 吐出全部盒 / 框 / 层距读数
//
// 门禁: showcase 档 0 error / 0 warning(`BuiltDiagram.options` 直出)。题材与任何真实品牌无关。
// =====================================================================

import { buildLayeredScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

export const built = buildLayeredScene({
  title: '社区咖啡工坊的点单履约链',
  sub: '触点 → 订单与调度 → 门店履约(虚构题材; 层序与行序全由声明顺序决定)',
  footer: [
    'buildLayeredScene 声明式直出 · 节点宽走 nodeFit 反算, 层距走内容 + 走廊腰线账本',
    '细线 = 相邻层竖直自动选面 / 层框锚点 · 显式端口面用于同层与层内跨行',
  ],
  level: 'showcase',
  nodeH: 50,
  layers: [
    {
      id: 'touch', label: '点单触点', tone: 'slate',
      rows: [[
        { id: 'app', label: '小程序点单' },
        { id: 'pos', label: '门店收银台' },
        { id: 'api', label: '企业团餐接口' },
      ]],
    },
    {
      id: 'core', label: '订单与调度层', tone: 'blue',
      rows: [
        [
          { id: 'order', label: '订单中心', sub: '状态机与改单' },
          { id: 'pay', label: '支付网关', sub: '收单 / 原路退款' },
          { id: 'menu', label: '菜单库存同步', sub: '售罄即时下架' },
        ],
        [
          { id: 'dispatch', label: '门店产能路由', sub: '按忙闲与距离分派', tone: 'blue', variant: 'tint' },
          { id: 'stock', label: '原料预占', sub: '咖啡豆 / 奶 / 杯量', tone: 'blue', variant: 'tint' },
        ],
      ],
    },
    {
      id: 'store', label: '门店履约层', tone: 'emerald',
      rows: [
        [
          { id: 'bar', label: '吧台出杯屏', sub: '接单并打印杯贴', tone: 'emerald', variant: 'tint' },
          { id: 'pickup', label: '取餐核销', sub: '出杯叫号与交付', tone: 'emerald', variant: 'tint' },
        ],
        [
          { id: 'ledger', label: '门店履约流水', tone: 'amber', variant: 'tint' },
        ],
      ],
    },
  ],
  edges: [
    // 相邻层: 指整带层框锚点(落点 toT 避开左上角层框标题) + 两条节点竖直直连(自动 bottom → top)
    { id: 'e-entry', from: 'app', to: 'core', label: '小程序下单', tone: 'blue', toT: 0.16 },
    { id: 'e-pos', from: 'pos', to: 'pay', tone: 'slate' },
    { id: 'e-api', from: 'api', to: 'menu', tone: 'slate' },
    // 同层跨行: 显式端口面
    { id: 'e-sched', from: 'order', to: 'dispatch', fromSide: 'bottom', toSide: 'top', tone: 'blue' },
    { id: 'e-reserve', from: 'menu', to: 'stock', fromSide: 'bottom', toSide: 'top', tone: 'blue' },
    // 跨层指向整带层框 + 门店内流转
    { id: 'e-dispatch', from: 'dispatch', to: 'store', label: '派单到门店', tone: 'violet', toT: 0.65 },
    { id: 'e-bar', from: 'bar', to: 'pickup', fromSide: 'right', toSide: 'left', tone: 'emerald' },
    { id: 'e-log', from: 'pickup', to: 'ledger', fromSide: 'bottom', toSide: 'left', tone: 'amber' },
  ],
});

export const scene = built.scene;
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
