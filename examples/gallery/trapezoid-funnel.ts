// =====================================================================
// gallery/trapezoid-funnel · 逻辑筛选漏斗(虚构题材: 内容选题筛选漏斗)
//   bun run examples/gallery/trapezoid-funnel.ts > /tmp/trapezoid-funnel.svg
//
// 这张图证明什么: `./patterns` 的 M2 梯形叠层 Builder(`buildTrapezoidScene`, mode='funnel') ——
//   · 同一梯形叠层原语反用即得漏斗: index 0 最宽在上, 逐层向窄端收束, 层宽只按版式插值均分,
//     绝不从百分比 / value 推宽度(文案也不写转化率数值, 带真实比例语义请走 echarts)
//   · 每层文字落在最窄截面内缩槽内; 右侧 4 条 callout 自动折行并用同色正交引线挂回对应层
// 门禁: showcase 档 0 error / 0 warning。题材与任何真实媒体 / 公司无关。
// =====================================================================

import { buildTrapezoidScene } from '../../src/patterns/index.js';
import { runScene } from '../../scripts/runner';
import { isMainModule } from '../../src/runtime';

export const built = buildTrapezoidScene({
  title: '内容选题筛选漏斗',
  sub: '无比例尺逻辑筛选：从候选问题池逐层收敛到值得写的题(虚构题材示例)',
  footer: [
    '漏斗宽度由窄端 minTopWidth 与宽端 maxBottomWidth 线性均分, 不代表转化率或流量占比',
    '四层共用同一梯形原语(mode=funnel 反用) · 右侧引线与文字块进同一套 text_clearance / text_overlap 审计',
  ],
  mode: 'funnel',
  minTopWidth: 230,
  maxBottomWidth: 520,
  layerH: 72,
  layerGap: 8,
  calloutWidth: 230,
  layers: [
    { id: 'pool', label: '候选池', sub: '社区问题与一线反馈', tone: 'blue', variant: 'tint' },
    { id: 'value', label: '价值初筛', sub: '读者收益是否具体', tone: 'teal', variant: 'tint' },
    { id: 'proof', label: '证据复核', sub: '素材与出处可核查', tone: 'emerald', variant: 'tint' },
    { id: 'write', label: '成稿立项', sub: '能写出独特判断', tone: 'amber', variant: 'solid' },
  ],
  callouts: {
    pool: '先广撒网收集社区里反复出现的真实问题, 不急着立题',
    value: '说不清读者能带走什么的自嗨题, 在这一步直接出局',
    proof: '缺一手材料或可信出处的选题降级备选, 不硬凑篇幅',
    write: '只留下证据扎实、角度独特的题进入写作排期',
  },
});

export const scene = built.scene;
export const options = built.options;
export const plan = built.plan;
export default scene;

if (isMainModule(import.meta.url)) {
  runScene(scene, options);
}
