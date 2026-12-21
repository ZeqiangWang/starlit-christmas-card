把照片放到这个文件夹（如 01.jpg、02.jpg、03.png），
然后在项目根目录的 card-config.js 中的 photos 数组里取消注释并填入文件名即可：

photos: [
    { src: './assets/photos/01.jpg', caption: '照片标题或回忆', date: '2025.12.24' },
    { src: './assets/photos/02.jpg', caption: '又一个温柔的冬天', date: '2026.12.25' },
],

留空时页面会自动生成 6 张内置的冬日浪漫插画拍立得卡。
