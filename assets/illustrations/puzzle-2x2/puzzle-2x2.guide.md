# puzzle-2x2 · 四块拼图隐喻插画资产

适用: 讲"四要素缺一不可、严丝合缝拼成整体" —— 产品四要素、团队四职能、系统四模块、闭环四条件。
反例: 顺序流程(走价值链/箭形); 3 或 5 个以上并列模块(走 `panels` / `quadrant`); 精确占比(走数据图表)。
- 图形语义: 2×2 风车咬合(每块一榫一口, 相邻块共用同一三次贝塞尔边界); 四块颜色对应四个象限组件。
- 占位色 `primary`(左上蓝) / `secondary`(右上青) / `tertiary`(左下紫) / `accent`(右下琥珀) 可经 `palette` 单独换色, 白缝固定 `#ffffff`。
- 资产是**无字底图**: 禁 `<text>` / `<tspan>` / CSS `var()`, 文案由宿主 `Scene` 托管。槽位与同侧外缘锚点二选一。
## anchors
- `top_seam`: 顶边中缝交点(400,80), side `top`, 在左上/右上槽之间居中落字(建议 ≤8 字)。
- `bottom_seam`: 底边中缝交点(400,380), side `bottom`, 在左下/右下槽之间居中落字(建议 ≤8 字)。
- `left_tl_edge`: 左上块左外缘中点(250,155), side `left`, 未启用 `left_top` 槽时替换使用(建议 ≤8 字)。
- `left_bl_edge`: 左下块左外缘中点(250,305), side `left`, 未启用 `left_bottom` 槽时替换使用(建议 ≤8 字)。
- `right_tr_edge`: 右上块右外缘中点(550,155), side `right`, 未启用 `right_top` 槽时替换使用(建议 ≤8 字)。
- `right_br_edge`: 右下块右外缘中点(550,305), side `right`, 未启用 `right_bottom` 槽时替换使用(建议 ≤8 字)。

## slots
- `left_top`: 左上留白文字槽(align `end`, 建议 ≤3 行, 每行 ≤9 字), 对应左上 `primary` 拼图块。
- `left_bottom`: 左下留白文字槽(align `end`, 建议 ≤3 行, 每行 ≤9 字), 对应左下 `tertiary` 拼图块。
- `right_top`: 右上留白文字槽(align `start`, 建议 ≤3 行, 每行 ≤9 字), 对应右上 `secondary` 拼图块。
- `right_bottom`: 右下留白文字槽(align `start`, 建议 ≤3 行, 每行 ≤9 字), 对应右下 `accent` 拼图块。

## 组合示例(≤15 行, 路径按仓根调整)
```ts
import { readFileSync } from 'node:fs';
import { buildIllustrationScene } from '@watert/svg-infovis/patterns';
import { runScene } from './scripts/runner';
const svg = readFileSync('assets/illustrations/puzzle-2x2/puzzle-2x2.svg', 'utf8');
const meta = JSON.parse(readFileSync('assets/illustrations/puzzle-2x2/puzzle-2x2.meta.json', 'utf8'));
const { scene, options } = buildIllustrationScene(svg, meta, {
  title: '好产品的四块拼图',
  callouts: [
    { slot: 'left_top', text: '用户洞察\n找准真痛点' },
    { slot: 'right_top', text: '技术可行\n工程能落地' },
    { slot: 'left_bottom', text: '商业闭环\n价值能定价' },
    { slot: 'right_bottom', text: '体验细节\n留存有口碑' },
  ],
});
runScene(scene, options);
```
