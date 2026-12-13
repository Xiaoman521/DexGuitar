<div align="center">

<h1><img src="studio/mark.svg" width="34" height="34" alt=""> DexGuitar</h1>

<p><strong>我们一直在教灵巧手演奏乐器。如果反过来，让灵巧手教我们呢？🤔</strong></p>

<p><img src="docs/dexguitar.png" alt="戴着耳机的 DexGuitar 小机器人坐在音箱上弹蓝色电吉他" width="270"></p>

[![Release](https://img.shields.io/github/v/release/Xiaoman521/DexGuitar?label=release&labelColor=202a26&color=bff578)](https://github.com/Xiaoman521/DexGuitar/releases/latest)
[![MuJoCo](https://img.shields.io/badge/MuJoCo-CPU-98e2ce?labelColor=202a26)](core/README.md)
[![License](https://img.shields.io/badge/license-AGPL--3.0-b5d7ff?labelColor=202a26)](LICENSE)

**[打开练习室](https://dexguitar-b75da6e13d.web.app/) · [社区广场](https://dexguitar-b75da6e13d.web.app/#community) · [设计理念](#设计理念) · [试弹示例](#先试试这六秒) · [下载应用](https://dexguitar-b75da6e13d.web.app/download/?lang=zh) · [使用文档](#开发与文档) · [English](README.en.md)**

</div>

## 用一句话安装

把吉他视频变成可旋转、可慢放的 **3D 互动教程**。

安装和制作教程时，请在 Codex 中选择 **GPT-6.3-Astra**，建议将推理强度设为 **xhigh** 或更高。首次使用时，在本地对话中发送下面这句话。

```text
请安装或更新 https://github.com/Xiaoman521/DexGuitar 的最新正式版，配好依赖并测试示例。
```

安装完成后新建本地对话。每次想学一段演奏，附上视频，再发这一句。

```text
请用DexGuitar，给我这段视频的教程
```

打开返回的 **HTML** 就能离线练习，无需登录。视频分析使用当前对话的额度，双手仿真在本机运行。

## 设计理念

想象一下，你在 Instagram 上刷到一段特别喜欢的吉他 Riff。来回看了十几遍，偏偏换把的那一瞬间，按弦的指尖被琴颈挡住了。要是能把画面转到自己弹琴时的视角，再放慢一半，会怎样？🎶

我一直在关注灵巧手弹钢琴的研究，尤其是怎样把仿真里学会的动作搬到真实的琴键上（Sim-to-Real）。有了触觉反馈，或许有一天，灵巧手也能复现钢琴家落指时的轻重缓急。

但就算每一次触键都能复现，我最珍惜的依然是人把情绪传给另一个人的那一刻。于是我更想试试 **Teaching（教学）** 这个方向。让灵巧手把难看清的动作演给我们看。至于这一句要怎么弹，留给拿着琴的人。❤️‍🔥

**能不能把一段吉他演奏视频，变成一节可以自由转动视角的 3D 课？**

我希望初中级琴友能把原本花在反复拖动进度条、琢磨指法上的几个小时，留给真正的弹奏。自己扒谱时，最费时间的常常是把听到的音放回指板。比如标准调弦下，**一弦空弦和二弦五品都是 E4**。即使 Audio-to-MIDI 准确识别出这个音，选哪根弦、用哪根手指，还是会改变下一拍的手型。这就是弦品歧义（String-Fret Ambiguity）。

| 线索 | 我们想弄清的问题 |
| --- | --- |
| 🎧 听声音 · Audio | 哪一拍起音？音高怎么变？两个音之间有新的拨弦声，还是连着滑过去的？ |
| 📷 看画面 · Vision | 琴颈在哪里？品丝落在哪儿？换把前后，哪根手指还留在弦上？ |
| 🔗 对齐音画 · Audio-Visual Alignment | 把听见的起音和看见的动作对到同一时间，推断每个音的弦号、品位、用指和接触时刻。 |

DexGuitar 把这些线索整理成按时间排列的演奏事件，再用 MuJoCo 模拟双手动作，让 3D 回放和六线谱指向同一拍。画面看不清的地方会标为推测。你可以对着原片核实，也可以试试另一种更顺手的按法。

## 先试试这六秒

<a href="https://github.com/Xiaoman521/DexGuitar/releases/latest/download/Driftwood.html"><img src="docs/preview.png" alt="Driftwood 实机画面，左右机械手正在同时演奏，下面是时间轴、六线谱和效果器" width="100%"></a>

**[下载 Driftwood 互动示例 ↓](https://github.com/Xiaoman521/DexGuitar/releases/latest/download/Driftwood.html)**　·　85 BPM　·　标准调弦　·　支持 WebGL 2 的浏览器

在六线谱上点第一弦的第一个 **7**，切到 **0.5×**。试着让食指留在第 7 品，无名指击到第 9 品，再勾回第 7 品。接着看 **2.92 秒**的滑音，手指从第 9 品一直滑到第 14 品。

| 你想看清什么 | 在练习室里试试 |
| --- | --- |
| 换把时，哪根手指先落下？ | 切到按弦手视角，拖动旋转指板，逐音看手型。 |
| 这个音是拨出来的，还是击出来的？ | 切到拨弦手视角，对照原声与合成音，循环听这一小节。 |
| 画面刚好挡住手指，怎么练？ | 打开「练习提示」，点击时间点查看建议。展开「演奏细节」核对推测的指法。 |

## 选一种练习方式

| 入口 | 适合你的用法 |
| --- | --- |
| **Astra 对话** | 直接发送视频和上面的短句。保留 HTML 离线练习，保存 `.dglesson` 以便日后导入。 |
| **[网页练习室](https://dexguitar-b75da6e13d.web.app/)** | 用 Google、GitHub 或邮箱登录，点「在 Codex 中继续」。在对话里附上视频，保留原标签页，收到教程后确认「存入私人曲库」。 |
| **[Mac 测试版](https://dexguitar-b75da6e13d.web.app/download/?lang=zh)** | 把视频拖进应用，点「用我的 Astra 生成」。每次确认会使用当前 Codex 账号发起一次模型任务。 |

拍摄时尽量让指板和双手都在画面里，保留吉他原声。每个乐句最长 30 秒，支持标准调弦、22 品、最多 180 个演奏事件和四音同时起奏。仿真展示的是可练习的指法，实际指法请对照原片核实。

<details>
<summary><strong>安装、更新与手动导入</strong></summary>

- 初次安装或更新时，从 [GitHub 最新正式版](https://github.com/Xiaoman521/DexGuitar/releases/latest) 下载 [DexGuitar-Setup.zip](https://github.com/Xiaoman521/DexGuitar/releases/latest/download/DexGuitar-Setup.zip)，完整解压。按[安装说明](desktop/README.md)运行安装程序、检查引擎并用自带示例验证导出。版本相同且检查通过时可直接复用。
- 安装程序需要 Python 3.9 以上和 pip，会在用户目录配置 Python 3.12 和 MuJoCo。支持 macOS、Linux，Windows 为实验性支持。
- Mac 应用内置运行环境，适用于 Apple Silicon 和 macOS 14 及以上。可用 Google、GitHub 或邮箱密码登录。选择 Google 或 GitHub 后，在系统浏览器完成授权，应用会自动登录。请使用和网页版相同的账号访问私人曲库。视频分析另需本机 Codex 已登录且可用 Astra。选择不超过 250 MiB 的视频，推荐 H.264 MP4。应用使用本地签名，尚未通过 Apple 公证，系统可能拦截。
- **Mac 更新**　v1.2.3 及更早版本请先[手动下载新版](https://dexguitar-b75da6e13d.web.app/download/?lang=zh)。从 v1.2.4 起，应用会在启动时检查 GitHub 最新正式版。选择「立即更新」会在浏览器中下载 DMG。退出应用后，打开 DMG 并将新版拖入「应用程序」替换旧版。「稍后提醒」会在下次启动时再问，「跳过此版本」只忽略这一版。随时可在菜单栏选择「DexGuitar → 检查更新…」。
- 如果多个标签页同时等待、默认浏览器不同或本机连接被拦截，在网页点「打开课程」导入 `.dglesson`。

</details>

<details>
<summary><strong>保存、分享与隐私</strong></summary>

- 私人曲库同步课程、乐谱和练习信息，原片留在设备上。导出 HTML 时可勾选「包含视频」，收到文件的人可以提取内嵌视频。
- 在「我的曲库」中打开课程，点「分享」，核对标题、昵称和中英文关键词。可以用「生成关键词」补词或导入 `.dgtags`。仅补词时只发送音乐特征。
- 登录后进入[社区广场](https://dexguitar-b75da6e13d.web.app/#community)，可以从六段官方示范开始。点作品上的 BPM 设置节拍器，点「练习」打开双手示范。收藏仅保存在当前浏览器或 Mac 客户端。
- 搜索可查找作品、作者和关键词。筛选和排序作用于已加载的作品，点「加载更多」可扩大范围。旧版发布的作品没有音色索引，在「全部音色」下仍然可见。
- 社区分享需另行确认。发布框默认勾选「附上原片和原声」，本机会准备一段最长 30 秒、最大 900 KiB 的压缩视频并自动选取封面。缺少原片时可重新选择文件。取消勾选即可只分享课程。可点击「使用当前画面」换图，或点「恢复自动」。移除视频也会清除截图。登录用户可搜索、查看和复制课程。「下架作品」会保留私人课程，已被他人保存的副本仍可使用。研究授权单独选择，默认关闭。
- 所有投稿都须先审核。点击「提交审核」后，可重新打开「分享」查看状态或撤回。通过后作品才会出现在广场。退回时会删除送审的课程副本和媒体，作者可查看意见并再次提交。
- 自行部署时，先部署 `firestore.rules`。项目所有者通过受信任的管理工具，仅为自己的已验证登录账号写入 `reviewers/{Firebase Auth UID}` 文档，字段 `enabled` 为布尔值 `true`。客户端无权设置角色。进入「社区广场 → 审核投稿」或 `/#review` 预览后决定通过或退回。待审内容占用 Firestore 配额，通过时沿用同一份课程和视频。

</details>

## 从视频识别琴型

在练习室选取演奏视频，琴型默认 **根据视频自动识别**。Mac 版会在本机检查多帧画面，首次使用从 Apple 下载约 12 MiB 模型。查看结果后可改选 **木吉他** 或 **电吉他**。点击生成并确认后才调用 Astra。网页通过 Codex 和配套的 DexGuitar 技能，在转谱前判断主奏琴型。只拍到琴颈或画面里有多把琴时，建议手动指定。

木吉他使用钢弦缺角琴身、琴桥和共鸣箱合成音色，可解析五弦或六弦扫弦。电吉他保留原有的拾音器和效果器。两种琴共用标准调弦和指板接触模型。识别不明确时，系统会结合转谱证据再次判断，仍无法判断时沿用电吉他并提示。旧课程继续按电吉他播放。

## 用自己的录音跟练

登录网页版或 Apple Silicon Mac 版练习室，点 **去吉他，生成伴奏**，选择视频或音频（最长 5 分钟、250 MiB）。也可以先拖入视频，再点同名按钮。分离在本机完成，无需调用 Astra。首次生成需下载模型，网页版约 39 MiB，Mac 版约 105 MiB。网页可用的音视频格式取决于浏览器的解码支持。

1. 点 **播放**。切换 **伴奏** 和 **原声** 听对比。节拍器默认开启，变速时跟着录音走。
2. 如果节拍不准，填写原曲的 BPM，暂停在重拍处，点 **此处对拍**。可用毫秒偏移微调。速度不稳定的现场录音建议分段练习。
3. 在起点点 **A**，在终点点 **B**，播放器会循环该段。点 **保存伴奏 WAV** 可保留原速、无节拍声的立体声伴奏。

社区 3D 课程加载原片后，也可以点 **去吉他，生成伴奏**。使用自己的视频时，可以先分离，再另行确认用 Astra 制作课程，在本次会话的 3D 播放器里选择 **伴奏**。播放器会根据课程速度校正可能的双倍或半速拍点。

### 长视频分段生成 3D 课程

选择最长 5 分钟、250 MiB 以内的视频。点文件名旁的 **选择 3D 片段**，可选 **单段自选**、**按 30 秒分段** 或 **整首**。分段模式可设起点和段数，例如从第 15 秒开始处理 3 段，覆盖第 15 至 105 秒。末段按剩余时长截取。也可以直接从播放处开始或选用 A/B 区间。

网页版请先安装或更新到 DexGuitar 1.3.4 及以上版本的技能，打开新的 Codex 对话并附上原视频，发送网页生成的分段要求。保持页面打开，检查并保存返回的合并课程，或手动导入合并后的 `.dglesson`。

Mac 客户端在确认前会显示范围和最多调用 Astra 的次数。每段最多 180 个音，使用原视频的声音转谱。暂停或失败后，保留当前窗口和文件，选择相同范围、琴型并点继续即可复用成功片段。关闭窗口、移除文件或退出登录会清除未完成的进度。

完整课程在私人曲库里显示为一个条目，播放和离线 HTML 共用连续时间轴。分段记录按原有短课格式存储，旧版客户端可能逐段列出。原视频和伴奏只在本次会话中关联。社区投稿仍使用不超过 30 秒的单段课程。

部分官方示范已附带伴奏，例如 [Take 02](https://dexguitar-b75da6e13d.web.app/#learn/Take0285e4199159d3e3)。打开课程后直接选 **伴奏** 即可练习，无需下载模型。

自己生成的伴奏不会写入云曲库、公开作品或常规 HTML 导出。模型从混音中识别吉他，多把吉他可能一起被减弱，也可能有残留。独奏原片没有其他乐器时，伴奏可能接近静音。

## 开发与文档

[安装说明](desktop/README.md) · [本地生成](docs/skill.zh.md) · [乐谱格式](skills/dexguitar/references/input.md) · [仿真引擎](core/README.md) · [自行部署](docs/hosting.md) · [数据与隐私](PRIVACY.md)

<details>
<summary><strong>从源码生成第一份离线教程</strong></summary>

需要 Python 3.12、Node.js 22 以上和 npm。在仓库根目录执行以下命令，输出文件名需要尚未使用。

```sh
npm ci
npm run build
core/ops/setup.sh
client=skills/dexguitar/scripts/studio.py
python3 "$client" --doctor
python3 "$client" skills/dexguitar/assets/demo.json --out out/example.dglesson --language zh
python3 "$client" --deliver out/example.dglesson --html out/example.html --language zh
```

打开 `out/example.html` 即可练习。查看 `out/example.review.md` 里的练习要点。加上 `--diagnostics` 可以在终端查看详细检查记录。

运行 `./Studio.command` 启动本机练习室。用 `desktop/macos/build.sh` 打包 Mac 版还需要 Xcode 命令行工具和 uv。更多实现与测试请看[开发指南](README.en.md#development)。

</details>

DexGuitar 采用 [AGPL-3.0-only](LICENSE)。模型与依赖保留各自的[第三方许可](THIRD_PARTY.md)。你的演奏和乐谱仍归你所有。
