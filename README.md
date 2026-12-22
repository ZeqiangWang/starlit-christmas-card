# 🎄 星光圣诞手势互动贺卡 · 商业化中英双语版

可商业化售卖的中英双语 3D 圣诞手势互动贺卡 Web 应用，**零构建纯静态架构**，支持一键部署到 **GitHub Pages** 与 **Vercel**，适配 iOS Safari、Android Chrome 及桌面端摄像头。

- **海外英文直达**：<https://zeqiangwang.github.io/starlit-christmas-card/>
- **国内中文直达**：<https://zeqiangwang.github.io/starlit-christmas-card/zh/>
- **创作者官方爱发电主页（星光贺卡工坊）**：<https://ifdian.net/a/starlitcard>（原作者本人官方入驻）

---

## 核心功能亮点

### 1. 双视图路由架构（制作售卖页 vs 收件人沉浸贺卡页）
- **默认首页（无 `?card=` 参数）**：
  - 自动按浏览器语言切换 **中文 / English**，支持顶部一键切换。
  - **免费演示区**：一键预览「3D 火漆信封 → 弹出卡片 → 手势圣诞树」全流程。
  - **专属贺卡定制表单**：填写 `To`、`From`、多行 `Message`、贺卡语言（中/英）以及 3 套高级圣诞主题（**经典红金 / 松绿香槟金 / 午夜蓝银**，实时联动 3D 树光效）。
  - **商业付费解锁**：支持中区（爱发电/面包多等）与海外区（Lemon Squeezy / Gumroad）双支付链接配置，**SHA-256 哈希比对校验卡密**（源码不暴露明文卡密），解锁后将贺卡数据压缩编码为 `?card=...` 专属链接，支持一键复制、WhatsApp 转发与微信转发文案复制。
- **收件人模式（带 `?card=<payload>` 参数）**：
  1. **第一幕 · 3D 火漆信封**：深色微光飘雪 + 纸纹立体圣诞信封 + 浮雕雪花火漆印章，点击触发光尘消散与 3D 翻盖。
  2. **第二幕 · 弹出复古圣诞卡片**：优雅排版展示专属 `To` / `Message` / `From`（英文配 `Playfair Display` & `Great Vibes`）。
  3. **第三幕 · 无缝切入 3D 手势圣诞树**：点击按钮同一用户手势同步触发背景轻音乐与摄像头授权，角落悬浮「💌 查看贺卡」随时回看。

### 2. 三重 3D 场景、五大手势与纯净三首轻音乐
| 场景 / 手势 | 视觉特效 | 背景轻音乐 |
| --- | --- | --- |
| **主界面 / 🖐 张手静止** | 38,000 颗粒子圣诞树 + 双螺旋光带 + 横向光晕 + 流星 | **《天空之城》** |
| **✊ 握紧拳头** | 3D 四旋臂旋转 **星光银河系** + 宇宙星云 + 银核星芒 | **《卡农》** |
| **💗 单手 / 双手比心** | 盛大心形与柳枝烟花 + 弧形 3D **记忆照片画廊** | **赵海洋《瞬间的永恒》（纯钢琴）** |
| **✌️ 两指张开 / 👋 手掌左滑** | 一张一张翻看 / 左滑切图（支持手机触屏左右滑） | 无叮咚系统音 |

### 3. 微信 / WhatsApp 转发卡片与内置浏览器容错
- 内置规范 OpenGraph + Twitter Card 元标签与 `1200×630px` 圣诞火漆封面图 [`public/og-cover.jpg`](./public/og-cover.jpg)。
- 检测到微信 / WhatsApp 等内置浏览器或摄像头权限受限时，弹出优雅的双语引导遮罩（引导在 Safari / Chrome 打开），同时完整保留触屏点击/滑动降级模式。

---

## 商业化配置指南（上线必改 3 处）

1. **修改支付链接、价格与卡密哈希**：编辑 [`src/config/commerce.js`](./src/config/commerce.js)
   - 修改 `CN_PAY_URL` / `EN_PAY_URL` 及价格文案；
   - 运行批量卡密生成脚本生成你的正式卡密与 SHA-256 哈希数组，替换 `VALID_CODE_HASHES`：
     ```powershell
     # Windows（零依赖 PowerShell）
     powershell -ExecutionPolicy Bypass -File .\scripts\generate-codes.ps1 -Count 50 -Prefix XMAS26

     # 或 Node.js
     node scripts/generate-codes.mjs 50 XMAS26
     ```
   - 默认预置的测试兑换码：`XMAS-2026-VIP`、`STAR-DEMO-8888`（正式售卖前请移除）。
2. **替换 OpenGraph 绝对域名**：如果你部署到 **Vercel** 或绑定了自定义域名，请把 [`index.html`](./index.html) 中 `og:url`、`og:image`、`twitter:image` 的域名前缀替换成你的正式 HTTPS 域名（WhatsApp 必须抓取完整绝对 URL）。
3. **部署**：
   - **GitHub Pages**：推送到 `main` 分支根目录即可自动发布。
   - **Vercel**：在 Vercel 导入本仓库，Framework Preset 选 `Other`（无需构建命令），项目自带 [`vercel.json`](./vercel.json) 自动配置 `.wasm`/`.mjs`/`.task` 响应头。

---

## 本地启动预览
- **Windows**：双击 `start.bat`（自动运行 `serve.ps1` 并打开 `http://127.0.0.1:8788/`）
- **其他系统**：`python3 serve.py` 后访问 `http://127.0.0.1:8788/`

## 开源协议与致谢
- 遵循 **Apache License 2.0**（见 [`LICENSE`](./LICENSE) 与 [`NOTICE`](./NOTICE)）。
