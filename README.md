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

安装完成后，如直接使用 Codex，请新建本地对话，附上视频，再发这一句。

```text
请用DexGuitar，给我这段视频的教程
```

打开返回的 **HTML** 就能离线练习，无需登录。视频分析使用当前对话的额度，双手仿真在本机运行。

也可以从[网页练习室](https://dexguitar-b75da6e13d.web.app/)开始。选择视频和范围，在本机 Codex 发送网页准备的请求。草稿只显示文字，发送后技能自动接收原片，无需再次选择。保留页面查看进度，收到课程后确认存入私人曲库。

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
| **[网页练习室](https://dexguitar-b75da6e13d.web.app/)** | 登录，选择视频和范围，点「在 Codex 中继续」。在本机 Codex 点「发送」，如有提示请允许访问本地网络。保留原标签页查看进度，收到教程后确认「存入私人曲库」。 |
| **macOS · Coming soon** | 暂停提供桌面安装包，可使用[网页版练习室](https://dexguitar-b75da6e13d.web.app/)。 |

拍摄时尽量让指板和双手都在画面里，保留吉他原声。每个乐句最长 30 秒，支持标准调弦、22 品、最多四音同时起奏，标明弦号的木吉他和弦和两种琴的扫弦可弹六根弦。仿真展示的是可练习的指法，实际指法请对照原片核实。

<details>
<summary><strong>安装、更新与手动导入</strong></summary>

- 初次安装或更新时，从 [GitHub 最新正式版](https://github.com/Xiaoman521/DexGuitar/releases/latest) 下载 [DexGuitar-Setup.zip](https://github.com/Xiaoman521/DexGuitar/releases/latest/download/DexGuitar-Setup.zip)，完整解压。按[安装说明](desktop/README.md)运行安装程序、检查引擎并用自带示例验证导出。版本相同且检查通过时可直接复用。
- 安装程序需要 Python 3.9 以上和 pip，会在用户目录配置 Python 3.12 和 MuJoCo。支持 macOS、Linux，Windows 为实验性支持。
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

生成课程时，转谱模型会对比起音前后的画面，按乐段判断指弹、拨片或混合拨弦。点 **Pluck** 查看右手。p、i、m、a、c 分别表示拇指、食指、中指、无名指和小指。加号表示同时捏弦，滚奏逐根离弦，扫弦箭头表示方向。夹持拨片时留出中指和无名指，戴拇指拨片时食指也可拨弦。画面不清时，≈ 表示教学推测。旧谱保留原来的拨片示范，重新分析原视频才会识别右手。

木吉他使用钢弦缺角琴身、琴桥和共鸣箱合成音色，可解析五弦或六弦扫弦。电吉他保留原有的拾音器和效果器。两种琴共用标准调弦和指板接触模型。识别不明确时，系统会结合转谱证据再次判断，仍无法判断时沿用电吉他并提示。旧课程继续按电吉他播放。

## 用自己的录音跟练

登录网页版或 Apple Silicon Mac 版练习室，点 **去吉他，生成伴奏**，选择视频或音频（最长 5 分钟、250 MiB）。也可以先拖入视频，再点同名按钮。分离在本机完成，无需调用 Astra。网页版首次生成会下载约 44 MiB 的模型和配套运行库，优先使用 WebGPU，也支持较慢的 CPU 处理。Mac 版模型约 105 MiB。网页可用的音视频格式取决于浏览器的解码支持。

1. 点 **播放**。切换 **伴奏** 和 **原声** 听对比。节拍器默认开启，变速时跟着录音走。
2. 如果节拍不准，填写原曲的 BPM，暂停在重拍处，点 **此处对拍**。可用毫秒偏移微调。速度不稳定的现场录音建议分段练习。
3. 在起点点 **A**，在终点点 **B**，播放器会循环该段。点 **保存伴奏 WAV** 可保留原速、无节拍声的立体声伴奏。

社区 3D 课程加载原片后，也可以点 **去吉他，生成伴奏**。使用自己的视频时，可以先分离，再另行确认用 Astra 制作课程，生成后 3D 播放器会自动对齐所选片段，并沿用已选中的 **伴奏**。播放器会根据课程速度校正可能的双倍或半速拍点。

### 长视频分段生成 3D 课程

选择最长 5 分钟、250 MiB 以内的视频。点文件名旁的 **选择 3D 片段**，可选 **单段自选**、**按 30 秒分段** 或 **整首**。分段模式可设起点和段数，例如从第 15 秒开始处理 3 段，覆盖第 15 至 105 秒。末段按剩余时长截取。也可以直接从播放处开始或选用 A/B 区间。

网页版请先更新到 DexGuitar 1.0.1 或更高版本。使用同一台电脑上的浏览器和本地 Codex，在 Codex 发送网页生成的分段请求。技能通过本机临时连接接收完整原片，只制作指定范围。网页显示传输进度、当前段号、转谱、双手仿真和结果。若连接中断，在原弹窗用「导入 .dglesson」保留选段和伴奏。首页「导入课程（.dglesson）」用于打开单独保存的课程文件。

每段根据起音时间和弦数自动分配模拟任务。单次模拟可处理 360 个音符，超出时从完整和弦之间再切分，优先在休止处切开。无需重新转谱，也不会删减和弦内音。比如 408 个音符的片段只占一个 30 秒选段。

完整课程在私人曲库里显示为一个条目，播放和离线 HTML 共用连续时间轴。分段记录按原有短课格式存储，旧版客户端可能逐段列出。原视频和伴奏只在本次会话中关联。社区投稿仍使用不超过 30 秒的单段课程。

部分官方示范已附带伴奏，例如 [Take 02](https://dexguitar-b75da6e13d.web.app/#learn/Take0285e4199159d3e3)。打开课程后直接选 **伴奏** 即可练习，无需下载模型。

自己生成的伴奏只在本次会话中保留。要离线保存，下载互动网页前勾选 **包含伴奏**。导出的 HTML 包含可提取的选段音频。伴奏不会写入私人曲库、社区或 Codex 返回的独立文件。模型从混音中识别吉他，多把吉他可能一起被减弱，也可能有残留。独奏原片没有其他乐器时，伴奏可能接近静音。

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
