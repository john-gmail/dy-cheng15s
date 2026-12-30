# 救命！替我撑住这 15 秒（抖音小站双端互动内容）

一款面向抖音移动端（外竖里竖）与抖音 PC 端（横屏三栏）的 15 秒极限替班救场 Canvas 2D 互动内容，采用单视觉中心设计与 17 种离线 44.1 kHz MP3 音效（零运行时音频合成）。

## 三大核心场景

1. **九宫格沸腾急救（火锅救锅）**：聚焦 C 位雕花铜铸九宫格红油锅，按住锅面压下木质锅盖控火，直接戳破锅面爆浆辣油泡、拍飞偷捞毛肚的长筷子。
2. **高能直播间撑场（直播救场）**：聚焦歪斜倾斜的金属手机直播支架，点击画面扶正稳住人气；顶部巡房警灯亮起时按住底部「合规牌」挡屏。
3. **班主任闪人 15 秒（考场镇压）**：第一人称暖阳教室讲台视角，按住盯死举小抄的 Q 版学生抓现行，教室喧哗时猛拍讲台红木黑板擦全场肃静。

## 目录结构

- `mobile/`：抖音移动端源码（拆分 `scenes/feed.js` 与 `scenes/detail.js`，独立详情分包 `detail/`）
- `pc/`：抖音 PC 端源码（横屏三栏布局，键鼠双操，底部动态安全区硬避让宿主连播/清屏控件）
- `covers/`：配套移动端竖版（1080×1920）与 PC 端横版（1920×1080）主题封面

## 本地校验与打包（抖音小站 CLI）

```bash
# 移动端校验与打包
douyin-interact-bridge-cli pack mobile --json
douyin-interact-bridge-cli preview mobile --scene feed

# PC 端校验与打包
douyin-interact-bridge-cli pack-pc pc --out ./cheng15s-pc.zip --json
douyin-interact-bridge-cli preview-pc ./cheng15s-pc.zip
```
