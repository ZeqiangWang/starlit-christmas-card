把音频文件放到这个文件夹：
- 背景音乐：bgm.mp3
- 比心解锁的隐藏录音：voice.mp3（支持 mp3 / m4a / wav / ogg）

然后在项目根目录的 card-config.js 中填写：
audio: {
    bgmUrl: './assets/audio/bgm.mp3',
    voiceUrl: './assets/audio/voice.mp3',
    ...
}

留空时页面会自动使用内置 Web Audio 八音盒旋律作为温柔伴奏。
