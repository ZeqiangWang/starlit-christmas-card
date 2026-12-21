# 🎄 星光圣诞贺卡 · 银河与记忆手势互动模板

融合两个开源项目优点重制的浪漫手势互动圣诞贺卡网页，支持 **电脑摄像头 + 手机前置摄像头** 实时手势操控，也支持触屏左右滑动与鼠标完整体验。

- **在线体验（HTTPS，手机与电脑通用）**：<https://zeqiangwang.github.io/starlit-christmas-card/>

## 三重场景与专属轻音乐

| 触发方式 | 视觉场景 | 背景轻音乐 |
| --- | --- | --- |
| **主界面 / 🖐 张手静止** | 38,000 颗粒子圣诞树 + 双螺旋光带 + 横向光晕 + 飘雪 | **《天空之城》** |
| **✊ 握紧拳头** | 璀璨旋转的 3D 四旋臂 **星光银河系** + 宇宙星云 + 银核星芒 | **《卡农》** |
| **💗 单手 / 双手比心** | 盛大浪漫 **心形与柳枝烟花** + 弧形 3D **记忆照片画廊** | **赵海洋《瞬间的永恒》** |
| **✌️ 两个手指张开** | 一张一张翻看我们的回忆照片（保持可连续翻页） | **赵海洋《瞬间的永恒》** |
| **👋 手掌左滑（或右滑）** | 记忆照片丝滑向左滑切下一张（右滑回上一张，手机触屏也支持左右滑） | **赵海洋《瞬间的永恒》** |

> 所有三首轻音乐均内置了高质感 Web Audio 乐器演奏（八音盒/竖琴/柔焦钢琴 + 温暖弦乐铺底 + 音乐厅回声混响），零配置开箱即听；也可在 `js/card-config.js` 或页面右下角「⚙️ 定制」中一键替换为你自己的 MP3！

## 核心视觉与光效
- **GPU 顶点着色器多态粒子**：桌面 38,000 / 手机 18,000 颗星芒粒子，单 `THREE.Points` 完成 **圣诞树 ⇄ 旋转 3D 银河系 ⇄ 星海背景** 平滑插值。
- **加法混合（AdditiveBlending）+ 辉光（UnrealBloomPass）+ 横向光晕（Anamorphic Flare）+ 双螺旋光带**。
- **3 套可切换主题**：`鎏金玫瑰`、`星夜翠绿`、`午夜香槟`。

## 快速换素材定制（给不同的人做一张）
1. **可视化定制**：打开网页 → 点击右下角 `⚙️ 定制`，直接改收卡人、祝福语、信件、上传你们的照片、替换三首轻音乐 MP3，点击「导出配置 JSON」。
2. **文件定制**：将照片放入 `assets/photos/`、音频放入 `assets/audio/`，编辑 `js/card-config.js` 即可。

## 本地运行
- **Windows**：双击 `start.bat` 后浏览器打开 `http://127.0.0.1:8788`。
- **手机端摄像头手势**：直接访问 HTTPS 网址（GitHub Pages / Cloudflare Pages / Vercel）。

## 参考项目与开源协议
- 参考自 [Timo8848/gesture-Christmas_tree-3d_with_photo](https://github.com/Timo8848/gesture-Christmas_tree-3d_with_photo) 与 [wangxj26/starlit-christmas-tree](https://github.com/wangxj26/starlit-christmas-tree)。
- 本项目遵循 **Apache License 2.0**（见 `LICENSE` 与 `NOTICE`）。
