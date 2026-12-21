把你喜欢的原曲 MP3 放到这个文件夹：
- 主界面圣诞树：《天空之城》 → sky-city.mp3
- 握拳银河系：《卡农》       → canon.mp3
- 照片页及其他页面：赵海洋《瞬间的永恒》 → eternal-moment.mp3

然后在 js/card-config.js 中填写对应路径即可自动播放原版录音：
audio: {
  tracks: {
    skyCity: './assets/audio/sky-city.mp3',
    canon: './assets/audio/canon.mp3',
    eternalMoment: './assets/audio/eternal-moment.mp3',
  },
}

也可以直接打开网页点右下角「⚙️ 定制」现场上传 MP3 试听；留空时会自动播放内置纯钢琴 / 轻音乐演奏版。
