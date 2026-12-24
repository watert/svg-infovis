# iceberg · 冰山隐喻插画资产

适用: 讲"看得见的显性面 vs 水面下的大块隐性主体" —— 能力被低估、成本藏在交付之后、问题只露一角。
反例: 要按真实百分比编码面积/高度(走数据图表或 `blocks/`); 要 4 组以上并列对照(走 `panels` / `quadrant`)。
- 图形语义: 水线上小尖 = 显性层, 水线下大块 = 隐性层, 水线 = 两层分界; 占位色 `primary` / `accent` / `muted` 可经 `palette` 确定性替换。
- 资产是**无字底图**: 不要往 SVG 里塞 `<text>` / `<tspan>` 或 CSS `var()`, 文案一律由宿主 `Scene` 托管。

## anchors

- `tip`: 冰尖顶点(side `top`), 适合"可见成果"短标注(建议 ≤8 字)。
- `surface_right`: 水线上冰体右缘(side `right`), 适合显性层短语(建议 ≤10 字)。
- `waterline_right`: 水线右端(side `right`), 适合分界线注(建议 ≤6 字)。
- `submerged_right`: 水下主体右缘(side `right`), 适合隐性层点名(建议 ≤10 字)。
- `deep`: 水下底部(side `bottom`), 适合"最深处"补充注(建议 ≤12 字)。

## slots

- `above_label`: 右上留白文字槽(建议 ≤3 行, 每行 ≤8 字), 放显性层说明。
- `below_label`: 右下留白文字槽(建议 ≤4 行, 每行 ≤9 字), 放隐性层说明。

## 组合示例(≤15 行, 路径按仓根调整)

```ts
import { readFileSync } from 'node:fs';
import { buildIllustrationScene } from '@watert/svg-infovis/patterns';
import { runScene } from './scripts/runner';
const svg = readFileSync('assets/illustrations/iceberg/iceberg.svg', 'utf8');
const meta = JSON.parse(readFileSync('assets/illustrations/iceberg/iceberg.meta.json', 'utf8'));
const { scene, options } = buildIllustrationScene(svg, meta, {
  title: 'AI 能力值被低估的冰山模型',
  callouts: [
    { slot: 'above_label', text: '显性能力\n只占 20%' },
    { slot: 'below_label', text: '隐性成本与阻力\n才是水下主体' },
  ],
  footer: '水线之上是演示, 水线之下是组织与算力',
});
runScene(scene, options);
```
