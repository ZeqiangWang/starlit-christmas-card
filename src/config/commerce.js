/**
 * ============================================================================
 * 💼 商业化收款配置中心（支持 3 币种定价：¥4.99 人民币 / €1.99 欧元 / $1.99 美元）
 * ============================================================================
 * ★ 你只需要修改下方 3 个收款链接（CN_PAY_URL / EUR_PAY_URL / USD_PAY_URL），
 *   即可直接开始面向中国区、欧洲区与全球美元区收款！
 *
 * 【发货方式二选一（两者同时支持）】
 * 方式 A（自动发卡密 · 推荐）：
 *   把本机根目录 codes-private-DO-NOT-COMMIT.txt 中的 50 个卡密导入
 *   爱发电 / 面包多 / 闲鱼 / Lemon Squeezy / Gumroad，买家付款后拿到卡密输入即可解锁。
 * 方式 B（付款成功自动跳回免输码 · Stripe Payment Link / Lemon Squeezy 极简方案）：
 *   在收款平台的 Success Redirect URL 填入：
 *     https://zeqiangwang.github.io/starlit-christmas-card/?unlock=你的任意有效卡密
 *   买家付完款跳回网页后，系统会自动校验哈希并直接解锁，且自动清除地址栏参数！
 */

export const COMMERCE_CONFIG = {
  // ★ 部署上线后的正式 HTTPS 域名（末尾不要加斜杠）
  SITE_BASE_URL: 'https://zeqiangwang.github.io/starlit-christmas-card',

  // ── 1. 中国区收款（¥4.99 人民币 · 微信 / 支付宝 · 爱发电官方商品直链）──────
  CN_PAY_URL: 'https://ifdian.net/item/ea55966efdd311f1b92a52540083324c',
  CN_PRICE: '¥4.99',
  CN_ORIGINAL_PRICE: '¥19.9',
  CN_PRICE_NOTE: '圣诞特惠 · 一次解锁永久有效 · 含 12 张照片与微信/邮件分享',
  CN_PAY_PLATFORM: '立即支付 ¥4.99 获取兑换码（微信 / 支付宝）',

  // ── 2. 欧洲区收款（€1.99 欧元 · 银行卡 / Apple Pay / SEPA / PayPal）──
  // 替换为你自己的 Stripe Payment Link / Lemon Squeezy / Gumroad 欧元收款链接：
  EUR_PAY_URL: 'https://www.lemonsqueezy.com/',
  EUR_PRICE: '€1.99',
  EUR_ORIGINAL_PRICE: '€5.99',
  EUR_PRICE_NOTE: 'Holiday Launch Offer · One-Time Unlock · Permanent Link',
  EUR_PAY_PLATFORM: 'Pay €1.99 · Unlock Instantly',

  // ── 3. 美元/全球区收款（$1.99 美元 · Card / Apple Pay / Google Pay）──
  // 替换为你自己的 Stripe Payment Link / Lemon Squeezy / Gumroad 美元收款链接：
  USD_PAY_URL: 'https://www.lemonsqueezy.com/',
  USD_PRICE: '$1.99',
  USD_ORIGINAL_PRICE: '$5.99',
  USD_PRICE_NOTE: 'Holiday Launch Offer · One-Time Unlock · Permanent Link',
  USD_PAY_PLATFORM: 'Pay $1.99 · Unlock Instantly',

  // 兼容旧字段别名
  EN_PAY_URL: 'https://www.lemonsqueezy.com/',
  EN_PRICE: '$1.99',
  EN_ORIGINAL_PRICE: '$5.99',
  EN_PRICE_NOTE: 'Holiday Launch Offer · One-Time Unlock · Permanent Link',
  EN_PAY_PLATFORM: 'Pay $1.99 · Unlock Instantly',

  // 统一三币种定价表（供解锁弹窗自由切换）
  PRICING: {
    CNY: {
      code: 'CNY',
      tabLabel: '¥4.99 人民币',
      price: '¥4.99',
      origPrice: '¥19.9',
      payUrlKey: 'CN_PAY_URL',
      noteKey: 'CN_PRICE_NOTE',
      cta: {
        zh: '前往爱发电支付 ¥4.99（微信 / 支付宝）',
        en: 'Pay ¥4.99 CNY (Alipay / WeChat)',
        fr: 'Payer ¥4.99 CNY',
        es: 'Pagar ¥4.99 CNY',
      },
      methods: {
        zh: '支持 微信支付 · 支付宝 · 自动发码',
        en: 'WeChat Pay · Alipay · Instant Access Code',
        fr: 'WeChat Pay · Alipay · Code instantané',
        es: 'WeChat Pay · Alipay · Código instantáneo',
      },
    },
    EUR: {
      code: 'EUR',
      tabLabel: '€1.99 EUR',
      price: '€1.99',
      origPrice: '€5.99',
      payUrlKey: 'EUR_PAY_URL',
      noteKey: 'EUR_PRICE_NOTE',
      cta: {
        zh: '支付 €1.99 欧元获取兑换码',
        en: 'Pay €1.99 · Get Access Code',
        fr: 'Payer 1,99 € · Débloquer',
        es: 'Pagar 1,99 € · Desbloquear',
      },
      methods: {
        zh: '支持 Apple Pay · 信用卡 · PayPal · SEPA',
        en: 'Apple Pay · Card · PayPal · Instant Unlock',
        fr: 'Apple Pay · Carte · PayPal · Accès immédiat',
        es: 'Apple Pay · Tarjeta · PayPal · Acceso inmediato',
      },
    },
    USD: {
      code: 'USD',
      tabLabel: '$1.99 USD',
      price: '$1.99',
      origPrice: '$5.99',
      payUrlKey: 'USD_PAY_URL',
      noteKey: 'USD_PRICE_NOTE',
      cta: {
        zh: '支付 $1.99 美元获取兑换码',
        en: 'Pay $1.99 · Get Access Code',
        fr: 'Payer 1,99 $ · Débloquer',
        es: 'Pagar $1.99 · Desbloquear',
      },
      methods: {
        zh: '支持 Apple Pay · Google Pay · 信用卡 · PayPal',
        en: 'Apple Pay · Google Pay · Card · Instant Unlock',
        fr: 'Apple Pay · Google Pay · Carte · Accès immédiat',
        es: 'Apple Pay · Google Pay · Tarjeta · Acceso inmediato',
      },
    },
  },

  // 解锁状态本地持久化 Key
  UNLOCK_STORAGE_KEY: 'starlit-xmas-commerce-unlocked-v1',

  // 单张贺卡支持的最大照片数量
  MAX_PHOTOS: 12,

  // Cloudinary 免费无签名图床配置（可选，配置后 12 张自定义图跨设备秒同步）
  CLOUDINARY_CLOUD_NAME: '',
  CLOUDINARY_UPLOAD_PRESET: '',

  // Email 直接发送信封配置（可选，不配置也可直接一键唤起系统邮箱 / Gmail 发信）
  EMAILJS_SERVICE_ID: '',
  EMAILJS_TEMPLATE_ID: '',
  EMAILJS_PUBLIC_KEY: '',
  EMAIL_API_ENDPOINT: '',

  /**
   * 合法兑换码的 SHA-256 哈希列表（全小写 64 位十六进制，源码绝不暴露明文卡密）
   * 需要追加更多卡密时运行：
   *   powershell -ExecutionPolicy Bypass -File .\scripts\generate-codes.ps1 -Count 100
   */
  VALID_CODE_HASHES: [
    // 测试演示码（上线正式售卖前可删去这两行）
    '358def33cd68875e5804bc40261661d662986cd2f9790983312a6ec194fa33b0',
    '65f9221775381730b7b09b9c790c9c5518c05d08d863cc399713a97e947ada6d',
    // 50 个正式售卖卡密的 SHA-256 哈希（对应明文仅保存在本机 gitignored 的 codes-private-DO-NOT-COMMIT.txt）
    'c18549546b25776d69f1286daa40ca38b599cd3ba2f457c4b247e6105cb4f39d',
    'ab2c7e6cb57113349d3c950c365353ab6c855c0fbbf9d95a89ac0309ea43b61e',
    '87f1edb3008512cd9619ca429ad768f11877710987b7f30354e77aa76ac3b129',
    '86a270f9c67b2ee81df470bc653830bdb058ac38274873d323075236ad9aa9d4',
    '47feaaacad9f7a0055f7af9de6cf172377c944b994454796991b75a0eeb06f01',
    '2a5c8d269a42ce48c144b6ba3d933232f352b96a99fdbca34f100230e2846394',
    'ddc861541d4d95ad12bf6f15a810562ed96064b8680eb0738f8365a676efe399',
    '3ae6cf4436b4d378a1a1234781cf9e1a3491b81b9ea983b0d8151b9784794dfb',
    'efb2b0d0dec5ea3aa1d28446ec063b4cd8ccc8c60f867e92aba4a03af47e9576',
    '412c076e336653ae6b232fe12fce5a88e704dcca639a869cef41cf445988dc95',
    '801093a30011f6bd4ce36234d05e4b8d74bd9b02054e2c7e25eb3fd77b663d28',
    'af2187878ae8e773139b32c7fe8dd1be289652012c52b20da46ca4e2658bb63c',
    '43d46ca10878b1da7231cac4a91764b7db13885d676eb6cca588cd0cdf6c6ed2',
    '3536c9f7b6b024a7b9580180d70d2e39c4bd74c662e210c657227737b8158340',
    '6dee24c19a29a8365e6e948c0ebf563edda160f8e09d522f47afc53d1783aa97',
    'b479904bde58749dc94338a9610fe92b3fb18989c732d3386764d74945f7b19a',
    '00ae3e087f6da55d41aa4b1a64892cede003c87fb819ef316400e55258429b7e',
    '3a854bbc5c62b1bf97cb7d2128d890130e26d1834374f17a4f28523596d43f02',
    '8aa1760cca7fde24419ed8f874a7085a7d9ec8c027d7967bbc89055e99aeda8d',
    '62f24eb4d33f4db4a8e881221e5c729bf6613cb5766aae12c64d545222378029',
    'e35ba8fde9235754abe61c46b1dfdfaf58631c35e3041a84d25a0e8ed32787d6',
    'e5744af1e1c0a33f624aca06710b4bc66e90f6ad94eed1201e69525840f8511e',
    'da02c0c9b0ededf47ae0717b4c12728958dca72f8f3a3a15d291f5d9cbfb4dd4',
    'a550970f732f1f98433fe62c75cd2937d051c17d23d4f1dccef25b92c6452dc4',
    '7a13037253a7c8693e5301a3beb625cb9480514ae4479c4159984fa43156b329',
    'aa04229c0569feb2473f518d010a6f26b4c9bc8a22218f107a645a0a647daff9',
    '8128ec74beb16688c2d270016cfa83e13f32279aeca85120219d1dcee5451235',
    'd0733416ffb4b1d1f5f623a4fd0b02c04c8654cca6e0c8f2f20f8ada3d322b99',
    'a786a51ca96e4b2d51643e0c7b270d666cfeb5863931ac2e62f67740fda35e97',
    '13dc51610278c34847d38090557c1ce4ca31b0ab6476c944c472b4f8f635f008',
    '665b4dfcf320812c6e30faf0f7c034a80ed86058489c1da7d83df1cd2b514de2',
    'bde2b1d10b87483fe95a62858b59948e42bf3e7e1cadda43831e4951e4a40e88',
    '934f79655ac08106e5cee39a08df98dd62c5442ed1806e6248cabe876e01d0fd',
    '6fcdb39e9cba0b3174ad6a5d06d240d084d607efb6baa9b2c425f92c4cf6a1b7',
    '98f1d602b179e80a70cd6823956c772f86e50f004a3b95b2381d215dad340d82',
    'c6783b2c369e5864de02bedb61e335360fcbf36ad0e9fcf43a7b7a591511e695',
    '686a3cd05056c581ccbe30cfa09a5541118e5e6d386191c134d53dd5d5e890fe',
    'be06d4d02d182360374ed61d91b898cfcac4fff589b1f60c884e157076fa70ff',
    '9b4b5d16dcc4edfdd0619c36e0ada6dcd68904cb6d298b777714d7580b4ea042',
    'de89da183d5aba1cfa78138a949d2524f8b448d4f19c5cfd225da2fa03e8c86d',
    '205f19009fcf1afba425cd18cc116ac0cd71320fe72ce4dea268a68a50637806',
    'a5712c5e562dd7d962da9ef978afbfd69c1c1e7cb0da12abffdec3ee1cbe8d42',
    'cee362732901f564173f4ce5359c3c968e568ebfc5997d6d05f40e6c1fc4fdea',
    'a623f14ebabeeb9177f37c80a9621f06ae77e48ed531cca03b0ba505b8bbe05a',
    '385a0bcc74e87beccf3d9a40e1ac2afb9727f750df53d628e68e8bcfb981b736',
    '3bf5d86d3d73093529a78d2caa91a5508dbaea7895a4459ff849694c278ced46',
    'cd6fa2a902e13b0fb61622a1502229b51004a85924d3eca6afed98f5e2a05a4d',
    'e1ebd606516f7ceeb1067c44e25bc12c0b47c75e3354193d9d2e1c9f1167f0f9',
    'a5b2782bf85003e19f5ff19d7ce8f12c3b4e0f37f5379924571e7508ad1a72ab',
    'c0b7fc65f4f8dd390b6db6c9d30869d8c566bf1c16dea45443d3f0b3d0173fa2',
  ],
};
