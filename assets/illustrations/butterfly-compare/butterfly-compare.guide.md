# butterfly-compare · 对称双翼对比插画资产

适用: 讲"一体两面 / 同源双分支 / 左右对照又共享同一中轴" —— 深度与广度、苦与香、理想与现实、A 面与 B 面。
反例: 非对称强弱权衡(走天平 `balance-scale`); 3 项以上并列清单(走 `panels`); 精确数值比例(走数据图表)。
- 图形语义: 左右燕尾双翼严格镜像对称, 左翼 `primary`(靛蓝) 代表 A 面、右翼 `accent`(陶土橘) 代表 B 面, 中轴 `#334155` 代表共同基准。
- 占位色 `primary` / `accent` 控制左右主翼色, `muted`(`#ffffff`, 含翼内浅斑纹/翅脉与前翅分隔白线)控制浅斑纹色; 均可经 `palette` 替换。
- 资产是**无字底图**: 禁 `<text>` / `<tspan>` / CSS `var()`, 文案由宿主 `Scene` 托管。推荐 `left_caption` + `right_caption` 配 `axis_top` / `axis_bottom`。
## anchors
- `axis_top`: 中轴头部顶点(400,108), side `top`, 适合"共同基准/同一目标"短注(建议 ≤8 字)。
- `axis_bottom`: 腹部末端点(400,338), side `bottom`, 适合"同源收束/底层共识"短注(建议 ≤8 字)。
- `left_fore_outer`: 左前翅外缘(216,105), side `left`, 未启用 `left_caption` 时改用(建议 ≤8 字)。
- `left_hind_outer`: 左后翅外缘(252,270), side `left`, 可与 `left_fore_outer` 分上下使用(建议 ≤8 字)。
- `right_fore_outer`: 右前翅外缘(584,105), side `right`, 未启用 `right_caption` 时改用(建议 ≤8 字)。
- `right_hind_outer`: 右后翅外缘(548,270), side `right`, 可与 `right_fore_outer` 分上下使用(建议 ≤8 字)。

## slots
- `left_caption`: 左侧留白文字槽(align `end` 朝向左翼, 建议 ≤3 行, 每行 ≤8 字), 放 A 面主张与理由。
- `right_caption`: 右侧留白文字槽(align `start` 朝向右翼, 建议 ≤3 行, 每行 ≤8 字), 放 B 面主张与理由。
- 外缘锚点与左右槽位占用同一侧留白, 同侧不要同时启用(中轴 `axis_top` / `axis_bottom` 不受此限)。

## 组合示例(≤15 行, 路径按仓根调整)
```ts
import { readFileSync } from 'node:fs';
import { buildIllustrationScene } from '@watert/svg-infovis/patterns';
import { runScene } from './scripts/runner';
const svg = readFileSync('assets/illustrations/butterfly-compare/butterfly-compare.svg', 'utf8');
const meta = JSON.parse(readFileSync('assets/illustrations/butterfly-compare/butterfly-compare.meta.json', 'utf8'));
const { scene, options } = buildIllustrationScene(svg, meta, {
  title: '工程师的双翼: 深度与广度',
  palette: { primary: '#7c3aed', accent: '#059669' },
  callouts: [
    { slot: 'left_caption', text: '深度\n钻透底层原理\n建立技术壁垒' },
    { slot: 'right_caption', text: '广度\n理解业务全局\n跨界协同落地' },
    { anchor: 'axis_top', text: '共同的问题解决力' },
  ],
});
runScene(scene, options);
```
