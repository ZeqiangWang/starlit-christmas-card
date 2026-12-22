/**
 * ============================================================================
 * 🎵 圣诞与经典轻音乐配置中心（原版三曲 + 圣诞三曲 + 静音，均可随时替换为 .mp3）
 * ============================================================================
 * 完整保留原版三首经典场景配乐：
 *   1. skyCity       《天空之城》       （圣诞树主曲 · 自动模式随场景切卡农/瞬间的永恒）
 *   2. canon         《卡农》           （星光银河系经典配乐）
 *   3. eternalMoment 《瞬间的永恒》     （赵海洋纯钢琴独奏 · 记忆照片配乐）
 * 同时提供三首圣诞氛围新曲：
 *   4. musicBox      温暖八音盒
 *   5. winterPiano   静谧冬夜钢琴
 *   6. cozyBells     欢快圣诞铃音
 *   7. off           静音
 * 如需替换为你自己的 MP3 文件，只需把对应曲目的 `src` 填入本地路径或 HTTPS 地址即可！
 */

export const AUDIO_TRACKS = {
  skyCity: {
    id: 'skyCity',
    shortCode: 'sc',
    src: '',
    label: {
      en: 'Castle in the Sky (Auto Scene)',
      zh: '《天空之城》（经典自动切歌）',
      fr: 'Le Château dans le Ciel',
      es: 'El Castillo en el Cielo',
    },
  },
  canon: {
    id: 'canon',
    shortCode: 'cn',
    src: '',
    label: {
      en: 'Canon in D (Milky Way)',
      zh: '《卡农》（星光银河）',
      fr: 'Canon en Ré',
      es: 'Canon en Re',
    },
  },
  eternalMoment: {
    id: 'eternalMoment',
    shortCode: 'em',
    src: '',
    label: {
      en: 'Eternal Moment (Grand Piano)',
      zh: '《瞬间的永恒》（赵海洋钢琴）',
      fr: 'Instant Éternel (Piano)',
      es: 'Momento Eterno (Piano)',
    },
  },
  musicBox: {
    id: 'musicBox',
    shortCode: 'mb',
    src: '',
    label: {
      en: 'Warm Music Box',
      zh: '温暖圣诞八音盒',
      fr: 'Boîte à Musique',
      es: 'Caja de Música',
    },
  },
  winterPiano: {
    id: 'winterPiano',
    shortCode: 'wp',
    src: '',
    label: {
      en: 'Winter Piano',
      zh: '静谧冬夜钢琴',
      fr: 'Piano d’Hiver',
      es: 'Piano Invernal',
    },
  },
  cozyBells: {
    id: 'cozyBells',
    shortCode: 'cb',
    src: '',
    label: {
      en: 'Cozy Bells',
      zh: '欢快圣诞铃音',
      fr: 'Cloches de Noël',
      es: 'Campanas Navideñas',
    },
  },
  off: {
    id: 'off',
    shortCode: 'off',
    src: '',
    label: {
      en: 'Silent',
      zh: '静音',
      fr: 'Silencieux',
      es: 'Silencio',
    },
  },
};

export const AUDIO_TRACK_IDS = ['skyCity', 'canon', 'eternalMoment', 'musicBox', 'winterPiano', 'cozyBells', 'off'];

export function resolveTrackId(raw) {
  const map = {
    sc: 'skyCity',
    auto: 'skyCity',
    cn: 'canon',
    em: 'eternalMoment',
    mb: 'musicBox',
    wp: 'winterPiano',
    cb: 'cozyBells',
    off: 'off',
    mute: 'off',
    nightingale: 'skyCity',
    nightPiano: 'eternalMoment',
  };
  const id = map[raw] || raw;
  return AUDIO_TRACKS[id] ? id : 'skyCity';
}

export function trackToShortCode(id) {
  return AUDIO_TRACKS[resolveTrackId(id)]?.shortCode || 'sc';
}
