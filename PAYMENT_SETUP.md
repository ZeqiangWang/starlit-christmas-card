# 💼 海外与国内商业收款配置指南（PAYMENT_SETUP.md）

本项目已在前端 [src/config/commerce.js](./src/config/commerce.js) 与 Vercel Serverless 接口（`api/`）中内置完整的**三币种圣诞限时折扣**（`EUR €7.99 → €1.99` / `USD $7.99 → $1.99` / `CNY ¥10.99 → ¥4.99`）与 **4 套免门槛收款模式**，无需单独架设数据库服务器。

> **关键提示**：所有海外收款接口（`/api/verify-gumroad`、`/api/verify-stripe`）及国内扫码查单接口（`/api/pay-create`、`/api/pay-status`）均以零依赖 Node.js 编写，直接将仓库导入 **[Vercel](https://vercel.com/new)**（免费版）一键部署即可运行！若前端继续使用 GitHub Pages，只需把部署好的 Vercel 域名填进 `commerce.js` 的 `AUTO_PAY_API_BASE` 即可跨域调用。

---

## 方案 A：Gumroad 一键结账 + 自动核销 License Key（海外个人最推荐，自动代扣全球 VAT 税）

1. **在 Gumroad 创建商品**：
   - 登录 [gumroad.com](https://gumroad.com/) → **Products → New product**（选 Digital Product）。
   - 定价设为 **`$1.99`**（或再建一个 **`€1.99`** 商品，也可单链接全球通用）。
   - 在商品编辑页 **Content** 中勾选 **Generate a unique license key per sale**（每笔订单自动生成唯一 License Key）。
   - 复制商品购买链接（如 `https://yourname.gumroad.com/l/christmas-card`）以及后台提供的 **`Product ID`**。
2. **填入 `src/config/commerce.js`**：
   ```js
   EN_PAY_URL_EUR: 'https://yourname.gumroad.com/l/christmas-card-eur', // 可与 USD 共用同一链接
   EN_PAY_URL_USD: 'https://yourname.gumroad.com/l/christmas-card',
   GUMROAD_PRODUCT_ID: '你的_Gumroad_Product_ID',
   GUMROAD_OVERLAY: true, // 可选：true 开启站内弹窗结账减少跳出；false 新窗口打开
   ```
3. **（可选）Vercel 环境变量**：
   - 在 Vercel 项目 **Settings → Environment Variables** 添加 `GUMROAD_PRODUCT_ID`，重新部署（Redeploy）。
4. **买家体验**：
   - 买家付款前草稿与 12 张照片自动保存到 `localStorage` → 付款拿到 Gumroad License Key → 填入解锁框 → `/api/verify-gumroad` 实时核验通过即解锁出图与链接！

---

## 方案 B：Stripe Payment Link 付款后自动跳回免输码解锁（海外转化率最高，支持 Apple Pay / Google Pay / 欧洲卡）

1. **在 Stripe 创建 Payment Link**：
   - 登录 [dashboard.stripe.com](https://dashboard.stripe.com/) → **Payment Links → + New**。
   - 分别创建 `€1.99 EUR` 与 `$1.99 USD` 两个一次性商品付款链接。
   - 在 **After payment（付款后行为）** 选择 **Don't show confirmation page → Redirect customers to your website**，填入你的网站地址并附带固定占位符：
     ```text
     https://你的域名/?checkout_session_id={CHECKOUT_SESSION_ID}
     ```
2. **填入支付链接到 `src/config/commerce.js`**：
   ```js
   EN_PAY_URL_EUR: 'https://buy.stripe.com/你的欧元链接',
   EN_PAY_URL_USD: 'https://buy.stripe.com/你的美元链接',
   ```
3. **在 Vercel 配置私密密钥（切勿写进前端代码！）**：
   - 进入 Vercel 项目 → **Settings → Environment Variables**，新增：
     - `STRIPE_SECRET_KEY` = `sk_live_...`（测试阶段可先用 `sk_test_...`）
   - 点击 **Redeploy** 使 `/api/verify-stripe` 生效。
4. **买家体验**：
   - 点击购买前自动保存全部文字与 12 张照片 → Stripe 付款完成自动跳回你的网站 → `/api/verify-stripe` 核验 `paid` → **自动恢复草稿与照片并直接生成专属链接与 1080×1440 火漆二维码信件图，零手动输码！**

---

## 方案 C：Ko-fi 正式主收款（推荐 · 零抽成 + 一键回跳自动解锁 + 可选 PayPal 折叠码）

1. **在 Ko-fi 创建商品（仅需 2 分钟）**：
   - 登录 [ko-fi.com](https://ko-fi.com/) → **Ko-fi Shop → Add Item → Digital Download / Digital Product**。
   - 售价设为 **`€1.99`** 或 **`$1.99`**（Ko-fi 同时支持 Visa / Mastercard / Apple Pay / PayPal）。
   - 在商品的 **Thank-You Message / Confirmation Message** 中粘贴以下英文模板（买家付完款点击链接即自动跳回你的网页、恢复草稿与 12 张照片、清除地址栏参数并自动解锁，原标签页也会同步解锁！）：
     ```text
     🎄 Thank you for your order! Your Starlit Christmas Card is unlocked.

     ✨ Tap this link to jump straight back with your draft restored & unlocked:
     https://zeqiangwang.github.io/starlit-christmas-card/?unlock=<你的兑换码>

     (Backup access code if needed: <你的兑换码>)
     ```
2. **填入 `src/config/commerce.js`**：
   - 把 Ko-fi 后台生成的商品链接填到 `KOFI_SHOP_URL`（替换 `'https://ko-fi.com/s/替换成我的Ko-fi商品ID'`）。
   - 下方折叠的 PayPal 个人收款码（`public/paypal-qr.jpg`）可通过 `SHOW_PAYPAL_QR: true / false` 一键显隐。

---

## 方案 D：国内人民币 ¥4.99 收款（已上线爱发电，支持扩展微信/支付宝 1 秒自动解锁）

- **当前已生效**：中文模式下已直接绑定你的爱发电 ¥4.99 商品直链（`CN_PAY_URL`），买家凭 `codes-private-CN-200.txt` 卡密即可解锁。
- **可选升级**：在 Vercel 填入蓝兔支付（`PAY_PROVIDER=ltzf`、`LTZF_MCH_ID`、`LTZF_KEY`）或虎皮椒（`PAY_PROVIDER=xunhupay`、`XUNHU_APPID`、`XUNHU_APPSECRET`）后，中文弹窗会自动出现「微信扫码 / 支付宝扫码 1 秒自动解锁」实时二维码。
