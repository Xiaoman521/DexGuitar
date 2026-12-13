# DexGuitar 吉他练习室

用一段吉他演奏视频生成能旋转视角、变速和循环播放的 3D 吉他课。

[打开练习室](https://dexguitar-b75da6e13d.web.app/) · [English](README.md) · [下载](https://github.com/Xiaoman521/DexGuitar/releases) · [数据与隐私](PRIVACY.md)

[下载 Mac 测试版](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.2.1/DexGuitar-macOS-arm64.dmg) · [下载离线示例](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.2.1/Driftwood.html) · [下载 Skill 和 CPU 引擎](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.2.1/DexGuitar-Setup.zip)

## 登录前先试试和弦

拖动首页的 3D 左手切换视角，点击暂停观察指法，也可以选择 **Cmaj7、Dm、G**。机械手指节上的数字是指号，右下角按六弦到一弦依次列出品位，× 表示不弹。演示无声，使用真实的 Shadow Hand 网格和[预先拟合的关节姿态](tools/bake_showcase.py)。设备不支持 WebGL 时显示同场景静帧。

## 从演奏视频开始

1. Mac 测试版适用于 Apple Silicon 和 macOS 14 及以上，内置 Python 和 MuJoCo。使用本地签名，尚未通过 Apple 公证，系统可能拦截下载版。也可使用网页版和 Skill。桌面版用邮箱密码登录，另需在本机登录有 GPT-6.3-Astra 权限的 Codex。
2. 选择有吉他原声的视频，最长 30 秒，最大 250 MiB，推荐 H.264 MP4。点击「用我的 Astra 生成」并确认后，应用会调用你自己的 Codex 额度。本机先提取采样画面和音频特征，模型推断演奏事件，再由本机 CPU 仿真两只 Shadow Hand。每次确认启动一个模型任务。
3. 打开「练习提示」，点选想练的片段看手型。展开「演奏细节」可查看推测指法和未完整呈现的动作。
4. 切换机位、拖动视角、循环练习，跟着六线谱听原声或合成音。可以调节五个效果器，导出 WAV 和 MIDI。课程保存到私人曲库。下载互动网页后，使用支持 WebGL 2 的现代浏览器即可离线播放。原片可以重新选择，也可以勾选「包含视频」一起导出，收件人可提取内嵌视频。

## 网页版与 Skill

安装 [Skill 和 CPU 引擎](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.2.1/DexGuitar-Setup.zip)，详见[安装说明](desktop/README.md)。在新建的本地 Codex 对话中附上演奏视频，发送「请用 $dexguitar 做成双手互动课，把看不清和推测的地方列出来」。

[网页版](https://dexguitar-b75da6e13d.web.app/)支持邮箱、Google 和 GitHub 登录。选视频后点「在 Codex 中继续」，还需在 Codex 里附上同一段视频。保持网页打开等待回传，也可以用「打开课程」导入生成的 `.dglesson`。独立使用 Skill 生成离线文件无需练习室账号。

## 分享和搜索课程

- 从私人曲库打开已保存的课程，点「分享」。检查公开标题、昵称和自动填入的关键词。旧谱会先按技法提取关键词，点击「用 Astra 生成关键词」可以请模型重新配词。这一步只发送音乐特征，支持手动导入 `.dgtags`。
- 可以另选一段从第一拍开始的演奏视频。请检查本机压缩后的画面和声音，确认拥有分享所需的权利后再发布。片段不超过课程时长，最长 30 秒，最大 900 KiB。也可以只分享 3D 课程。
- 登录后在「社区广场」按标题、昵称或关键词搜索，例如「滑音」或「Slide」。打开即可旋转视角、看六线谱和变速练习。有视频的课程可点「加载演奏视频」，切换原声与合成音。分享链接也需要登录才能打开。
- 「下架作品」保留私人课程，移除社区中的课程和视频。「研究授权」按课单独选择，默认关闭，可随时撤回。详见[数据与隐私](PRIVACY.md)。

## 本地开发与独立导出

需要 Python 3.12 和 Node.js 22 以上版本。运行 `./Studio.command` 可启动本机练习室。要构建 Mac 应用，另需 Xcode 命令行工具和 uv，运行 `desktop/macos/build.sh`。在仓库根目录可用以下命令检查本机仿真及离线导出。

```sh
npm ci
npm run build
core/ops/setup.sh
client=skills/dexguitar/scripts/studio.py
python3 "$client" --doctor
python3 "$client" skills/dexguitar/assets/demo.json --out out/example.dglesson
python3 "$client" --deliver out/example.dglesson --html out/example.html
```

`out/example.review.md` 最多列出三个练习要点。加上 `--diagnostics` 可在终端查看完整检查记录。引擎会比较按弦深度和横按候选，保留弦品和节奏，只在按弦改善且不损失拨片命中时采用新方案。回看原片依赖当前会话的媒体工具。只看到采样帧和音频特征时应保留推断标记。

当前支持标准调弦、22 品、同时最多 4 根弦，每段最多 180 个演奏事件。详见[Skill 说明](docs/skill.zh.md)、[部署](docs/hosting.md)、[第三方许可](THIRD_PARTY.md)和 [AGPL-3.0](LICENSE)。
