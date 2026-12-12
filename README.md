# 保持理智

一间李志音乐的个人听歌室。唱片架收录 23 张专辑，曲库保留 291 个录音版本。支持黑胶播放器、同曲异版切换和逐句歌词。

[访问已发布的网站](https://baochilizhi.com/)

## KR-01 黑胶听歌室

本分支默认进入 3D 唱机。启用「减少动态效果」的设备默认打开列表页，也可以在首页手动进入唱机。

[![KR-01 播放《热河》](docs/preview/kr01.jpg)](docs/preview/kr01.jpg)

| 在架上选片 | 从纸套抽盘 |
| --- | --- |
| ![唱片架](docs/preview/kr-rack.jpg) | ![装片](docs/preview/kr-changing.jpg) |

- 点唱片封套查看曲目或内页，向下抽出则播放整张。翻架支持左右方向键和滑动。
- 从唱头、指托或臂管抬针，左右移到目标圈，松手按预览进度落针。向下拉住再左右移动可微调。移出外缘松手，唱臂回座，进度归零。
- 空格播放或暂停。机身的五个按键依次为上一首、播放、暂停、停止、下一首。拖动旋钮调音，点按静音。
- 点机身歌名看歌词，点时间调进度。「音乐库」内可搜索、播放歌单、查看收藏。更多菜单可切换机械音效、收片或回到列表模式。
- 每张专辑在一个虚拟盘面连续播放。程序按录音时长分配音轨，给短曲保留最小宽度。盘纹、预览与进度共用同一套半径映射。封面从曲库原图本地转码，音频仍由原站点流式提供。

### 重建模型

网页直接加载 `public/deck` 中的 GLB。修改建模脚本后，在仓库根目录运行以下命令即可生成未压缩 GLB 和附带贴图的 Blender 工程。网页也可读取未压缩模型。

```sh
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
"$BLENDER" --background --factory-startup --python-exit-code 1 -P scripts/deck/build.py -- /tmp/KR-01.blend
"$BLENDER" --background --factory-startup --python-exit-code 1 -P scripts/deck/rack.py -- /tmp/KR-Library.blend
```

`TubeCentre` 和 `RestCentre` 标定臂管与托槽的配合位置。修改支架角度时同步调整 `src/deck/motion.ts` 的 `rest`。用 `npm test -- tests/deck.spec.ts --workers=2` 复测运行状态。完整联网验证使用 `npm run test:live`。

## 列表模式


[![听歌室首页，从《1701》开始听](docs/preview/listening-room.webp)](docs/preview/listening-room.webp)

| 桌面歌词 | 手机播放器 |
| :---: | :---: |
| [<img src="docs/preview/synced-lyrics.webp" width="600" alt="桌面播放器，当前歌词随播放高亮">](docs/preview/synced-lyrics.webp) | [<img src="docs/preview/mobile-player.webp" width="174" alt="手机全屏播放器和播放控制">](docs/preview/mobile-player.webp) |

<sub>以上为实际运行截图。</sub>

## 本地运行

使用 Node.js 20.19+ 或 22.12+。

```sh
npm ci
npm run dev
```

用浏览器打开终端显示的地址。播放时点击「歌词」可查看同步歌词，也可导入自己的 LRC 或文本。

构建用 `npm run build`。测试前运行 `npx playwright install chromium webkit`，再运行 `npm test`。

## 内容来源

非官方个人项目。音源和封面来自 [nj-lizhi/song](https://github.com/nj-lizhi/song)，歌词按录音版本从 [LRCLIB](https://lrclib.net/) 在线读取。
