# 坠星 Fallstar

三维弹球网页游戏。点亮八颗星，再把第九颗打进中央，天就换一夜。

**在线玩：[spark.charbos.com/fallstar](https://spark.charbos.com/fallstar/?utm_source=github)** 手机、平板、电脑都行，不用登录。

坠星是「[火花](https://spark.charbos.com/?utm_source=github)」里的一盒。火花是我做的网页小游戏平台，一盒火柴装一个游戏，还有《玩具滑雪队》和《圣诞木头人》，打开就能玩。

宣传片：[坠星](https://www.bilibili.com/video/BV1TdSYzmEPq) · [火花](https://www.bilibili.com/video/BV12wSszQEnM)

有建议或遇到问题，可以提 Issue，也可以写信到 [spark@charbos.com](mailto:spark@charbos.com)。

![电脑上的第一夜](docs/images/desk-play.jpg)

> A 3D pinball game for the browser, built with TypeScript and three.js. No image, model or audio files: the table art, meshes, music and sound effects are all generated in code, and the physics is hand-written. Code comments are in Chinese. Most of the code was written by Claude Opus 5.6, directed and playtested by Charbo. Part of [Huohua](https://spark.charbos.com/?utm_source=github), a small collection of browser games. Feedback is welcome in Issues or at spark@charbos.com.

## 有意思的地方

- **没有素材文件。** 桌面图案、模型、音乐和音效都由代码生成，除了三个裁剪过的字体，没有图片、模型和音频。脚本压缩后约 190 KB。
- **物理自己写。** 没用物理引擎，每秒固定算 1000 步，在 `src/physics.ts`。
- **用自动玩家调难度。** 几种水平的自动玩家各打很多局，看成绩拉不拉得开，在 `tests/players.ts`。
- **一颗球照亮整张桌子。** 影子是以球为圆心的一维影子图，在 `src/shadow.ts`。

| 第 2 夜，两颗球 | 第 3 夜，星会动 | 第 4 夜，有流星 | 三道门全亮，得分加倍 |
|---|---|---|---|
| ![两颗球](docs/images/twin.jpg) | ![星会动](docs/images/slide.jpg) | ![流星](docs/images/meteor.jpg) | ![得分加倍](docs/images/double.jpg) |

## 怎么玩

| | 手机 | 电脑 |
|---|---|---|
| 发射 | 按住屏幕蓄力，松开 | 按住空格蓄力，松开 |
| 挡板 | 按左半边、右半边 | ← →，或 Z 和 / |
| 暂停 | 右上角按钮 | 右上角按钮，或 Esc |

八颗星全亮后，把球打进中央就进入下一夜。每局 3 颗球，都掉完就结束。第 1、3、5 夜过后，可以从两个祝福里挑一个，带到这局结束。

## 运行

```bash
npm install
npm run build
npm run serve   # 本机打开
npm run phone   # 同一 Wi-Fi 的手机打开，会打印地址
```

地址后加 `?theme=名称` 从指定主题开始：`nacre`、`kingfisher`、`vermilion`、`bronze`。

地址后加 `?debug` 显示帧率和画质档位，`?level=0` 到 `?level=4` 固定档位，数字越大越省。

## 检查

| 命令 | 内容 |
|---|---|
| `npm test` | 物理、规则、每夜花样、进度保存、自适应画质，加四种水平的自动玩家各 16 局 |
| `npm run e2e` | 真实按键和触摸走完整流程；前面加 `ENGINE=webkit` 换 Safari 内核，`ONLY=options,music` 只跑几组，`ONLY=texts` 逐条量祝福和提示有没有冲出卡片、剩单字、断词，`DIST=out/next` 测别的构建目录 |
| `npm run bench` | 帧率、加载、延迟、连续试玩；后面加 `-- fps`、`load`、`input`、`soak` 只跑一项 |
| `node scripts/meteor.mjs [截图目录]` | 流星刺不刺眼：同一帧藏掉流星再画一遍，相减就是它自己带来的光 |
| `node scripts/glare.mjs` | 刺眼程度，含双球加流星同时在场，以及球和它旁边地面的色差 |
| `node scripts/listen.mjs out/sound` | 录一局自动玩的声音和四夜音乐，量响度；`ONLY=局,曲,效,花,单` 选着跑，「花」是每夜花样的新声音，「门」是三道门和连星，「序」是序曲，加旧版 `audio.ts` 的路径可以对比 |
| `node scripts/device.mjs open load touch buzz home themes sound close` | 安卓真机实测，手机连数据线、解锁亮屏；`soak` 连玩 10 分钟。最后一定跑 `close`：关掉标签页，并把手机上原来的存档和最高分还原。 |
| `npm run walk` | 五种屏幕各自动玩 45 秒，查文字重叠、出屏、折行剩字、两条提示同时出现；`BREAK=1` 故意弄坏，确认查得出来 |
| `node scripts/versus.mjs <旧版目录> <新版目录>` | 新旧两版交替量整帧耗时和多久能玩，旧版放两份当误差 |
| `node scripts/single.mjs` | 把 `dist/` 打成一个双击就能玩的网页 `out/坠星.html`，脚本和字体都写在里面 |
| `npm run shots` | 各种屏幕截图到 `shots/`，自己检查用；说明文档的图用 `docs/build/shots.mjs` |

改了界面文案或桌面上的字，要重跑 `scripts/fonts.mjs`（用法在文件开头），否则新字会显示成系统字体。

## 代码

都在 `src/`，注释是中文的。想先挑着看，从 `physics.ts`（弹球物理）、`shadow.ts`（一颗球照亮整张桌子）和 `tests/players.ts`（自动玩家）开始。

| 文件 | 内容 |
|---|---|
| `theme.ts` | 每夜的颜色和灯光，以及换夜时的过渡 |
| `table.ts` | 桌面布局，碰撞、影子、模型都读它 |
| `physics.ts` | 每秒 1000 步的固定步长物理。第一颗球是主球，只有它发光、投影子；它掉了，第二颗接替 |
| `game.ts` | 规则、计分、阶段、存档的内容和校验；每夜有哪些花样在 `TWISTS` |
| `shading.ts`、`shadow.ts` | 共用光照；以球为圆心的一维影子图 |
| `art.ts`、`models.ts`、`backdrop.ts` | 桌面图案、模型、背景，全部由代码生成 |
| `view.ts`、`post.ts` | 画面组织、泛光 |
| `pacer.ts` | 按帧率调清晰度 |
| `ui.ts` | 目标、得分、贴着桌面位置的操作提示 |
| `prelude.ts` | 序曲。加载时和每一局第一次蓄力前播放：八个音往上走，第九个音每次都空着，发球时才补上 |
| `tone.ts` | 算音色的基本工具，序曲和 `bank.ts` 共用 |
| `bank.ts`、`bank.worker.ts` | 音色，加载时在后台线程算好，连余音一起；玩的时候只播放 |
| `songs.ts` | 四夜的曲子：主音、调式、快慢、旋律、低音 |
| `audio.ts` | 什么时候放、多响、偏左还是偏右；星亮得越多，乐器越多。星星和弹力柱的音取自当夜调式，和音乐合得上 |
| `haptics.ts` | 哪件事震多久、谁能打断谁 |
| `input.ts`、`main.ts` | 操作；加载、设置、主循环 |

## 改之前先看

- **挪了左上角的挡柱、顶部四根柱子，或改了发射速度，要重量 `table.ts` 里的 `AIM`。** 它是力度条上标的格子，测试会按六夜逐档核对。柱子弹性要低，否则球在柱顶乱弹，力度和落点对不上；发射速度要跟着重力一起变，否则越往后球飞得越近，第二、三道门打不到。
- **存档加字段：** 写成可选，`parseRun` 逐项校验，再给 `tests/save.test.ts` 的「任何时候关掉再打开」加一行，各时刻存了再读要和原来一样。
- **要让人看完的话用 `ui.ts` 的 `hold`**，普通的 `toast` 会被后来的顶掉。
- **行尾注释后面不能再写代码。** 一行写了好几句，中间插一句 `//`，后面的就不执行了，类型检查和画面都看不出来。`tests/source.test.ts` 会查。
- **界面上看得懂的不写字**。加一句提示前先问：去掉它，第一次玩的人会不会不知道怎么做。
- **`GIFTS` 只能往后加，不能改顺序**，存档里记的是序号。每个祝福、整套祝福都要用自动玩家单独量：每夜都挑一个时，普通水平从第 7 夜变成第 12 夜，太松，所以只在第 1、3、5 夜过后给。护球多 8 秒时，普通水平只带它平均到第 9.5 夜，什么都不带是第 7.6 夜。
- **刚发射就掉的球还一次**，时间第一夜 10 秒，逐夜减到 5 秒（`pace` 里的 `save`）；祝福「护球」再多 8 秒。试过三种别的：第一夜更长，偏容易；每夜一样长，高手一局太久；只还没碰到挡板的，玩起来不如按时间。
- **挡板不能加长。** 两块落下时中间的缝只比球宽 0.07，加长 4% 就堵死，球会停在中间。
- **人只能控制往哪片打，指不到具体哪颗星。** 一列里相邻两颗，出手只差 10～30 毫秒。加「打中指定的那颗」这类玩法前先想好这一点。
- **挪动桌面物件后重跑全部测试。** 弹弓力道太大又每次一样，球会在两边无限循环；没有左上角的挡柱，发射的球会绕顶一圈直接掉下去；回弹靠弹力把球射出去试过 24～62 的所有力度，总有一两成掉回侧道，所以现在是托过隔条送进回球道。
- **面板的 `visibility` 打开时不能做过渡**，否则按钮拿不到焦点，回车没反应。
- **声音环境在加载时建好**，第一次建可能要几百毫秒，不要挪到第一次按下。
- **序曲和游戏打成一个文件。** 试过拆成单独的小入口，没有更快，还多一次请求。
- **同一个动作只有一个叫法**，表在 `tests/words.test.ts`，加按钮、提示先在那里写一行。改了字要重裁字体。
- **加载画面那行字写在 `index.html` 里**，主程序下不来时只有它能说话：超过 6 秒说网速慢，断网给「重新加载」。
- **加载动画的停顿改动要重量加载时间。** 起点晚几毫秒就可能错过一帧，降速时能玩的时间会整帧整帧地多。
- **量性能、跑端到端前先看 `uptime`。** 负载高时，新旧两版会随机差几十毫秒，要把旧版放两份当对照；端到端会误报「等不到」，闲下来重跑一遍再下结论。
- **只有主球发光、投影子**，第二颗球和流星各借一盏小灯；主球掉了，第二颗用约 0.3 秒接过光。

## 实测

2026-12-24，MacBook Air M5，无头 Chromium，手机尺寸是用电脑模拟的。和加三道门之前的版本交替量，差别都在误差以内：

| 项目 | 结果 |
|---|---|
| 每帧耗时，电脑 2880×1800，花样全开 | 4.6 ms |
| 每帧耗时，手机尺寸 780×1688，花样全开 | 1.9 ms |
| 多久能玩，手机尺寸，CPU 1/4、9 Mbps | 2.1 秒 |
| 画面最亮处（满值 255） | 平时 174～193，双球加流星 177～190，只剩一颗星 178～198，归位 185～200 |
| 流星自己（四套颜色） | 划过时画面最亮处 175～187，和没有流星时几乎一样；被打中后用 0.35 秒淡出，一帧变化不超过 0.5 |
| 球和旁边地面的最小色差（Lab ΔE） | 四夜 39～44 |

小米 14，Chrome，插着数据线：

| 项目 | 结果 |
|---|---|
| 线上版，2026-12-24 | 1204 帧没有慢帧；没有缓存时约 3.6 秒能玩 |
| 第四夜一直有流星，新旧两版交替各量 3 次、每次 12 秒，2026-12-24 | 都是 60 帧，没有掉帧 |
| 线上版连续自动玩 10.2 分钟，2026-12-24 | 一直 60 帧，没有降清晰度，最长一帧 33 ms；脚本每帧 1.6～3.2 ms；电池 31.8 → 33.2℃ |
| 触摸按下到挡板画出，2026-12-23，加三道门之前 | 中位 43 ms，95% 53 ms |

真机上没有慢帧，所以自动画质只当兜底：帧率跟不上时先降清晰度，降到第 3 档再关掉桌面倒影；规则和提示不变。

## 许可

代码、图案、音乐和文档用 [MIT](LICENSE)。`public/fonts/` 里的字体裁剪自思源宋体（Noto Serif SC）、思源黑体（Noto Sans SC）和 Cinzel，用 [SIL Open Font License 1.1](public/fonts/LICENSE.txt)。

拿去改没问题，发布时最好换一个名字，别让人以为是同一个游戏。
