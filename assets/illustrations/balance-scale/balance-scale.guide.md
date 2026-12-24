# balance-scale · 天平隐喻插画资产

适用: 讲"两侧取舍 / 对照权衡" —— 投入 vs 回报、确定 vs 可能、短期 vs 长期。
反例: 要表达精确权重或真实数值差(走数据图表 / 数值型框图); 要 3 个以上并列选项(走 `quadrant` / 卡片墙)。
- 图形语义: 横梁 + 立柱 + 底座 = 衡量框架, 左右托盘用两档色(tint)区分对照对象; 占位色 `primary` / `accent` / `muted` 可经 `palette` 确定性替换。
- 资产是**无字底图**: 不要往 SVG 里塞 `<text>` / `<tspan>` 或 CSS `var()`, 文案一律由宿主 `Scene` 托管。
## anchors

- `beam_center`: 横梁中点(side `top`), 适合命题总标题(建议 ≤10 字)。
- `left_beam`: 横梁左段(side `top`), 适合给左盘加短标签(建议 ≤8 字)。
- `right_beam`: 横梁右段(side `top`), 适合给右盘加短标签(建议 ≤8 字)。
- `left_pan`: 左托盘外侧(side `left`), 适合左项名称(建议 ≤8 字)。
- `right_pan`: 右托盘外侧(side `right`), 适合右项名称(建议 ≤8 字)。
- `base`: 底座底边(side `bottom`), 适合口径注(建议 ≤14 字)。
## slots

- `top_caption`: 横梁上方居中文字槽(建议 ≤2 行, 每行 ≤12 字), 放命题。
- `left_caption`: 左下文字槽(建议 ≤3 行, 每行 ≤9 字), 放左盘理由。
- `right_caption`: 右下右对齐文字槽(建议 ≤3 行, 每行 ≤9 字), 放右盘理由。
## 组合示例(≤15 行, 路径按仓根调整)

```ts
import { readFileSync } from 'node:fs';
import { buildIllustrationScene } from '@watert/svg-infovis/patterns';
import { runScene } from './scripts/runner';
const svg = readFileSync('assets/illustrations/balance-scale/balance-scale.svg', 'utf8');
const meta = JSON.parse(readFileSync('assets/illustrations/balance-scale/balance-scale.meta.json', 'utf8'));
const { scene, options } = buildIllustrationScene(svg, meta, {
  title: '自建还是采购: 天平上的两笔账',
  callouts: [
    { slot: 'top_caption', text: '一次取舍, 两套代价' },
    { slot: 'left_caption', text: '自建\n可控但慢' },
    { slot: 'right_caption', text: '采购\n快但有锁定' },
  ],
  footer: '横梁水平 = 当下尚未分出轻重',
});
runScene(scene, options);
```
