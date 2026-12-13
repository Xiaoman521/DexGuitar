# DexGuitar 吉他练习室

用一段带时间的乐谱生成能旋转视角、变速和循环播放的 3D 吉他课。

[打开练习室](https://dexguitar-b75da6e13d.web.app/) · [English](README.md) · [下载](https://github.com/Xiaoman521/DexGuitar/releases) · [数据与隐私](PRIVACY.md)

![练习界面示例](docs/preview.png)

## 登录前先试试和弦

拖动首页的 3D 左手切换视角，点击暂停观察指法，也可以选择 **Cmaj7、Dm、G**。机械手指节上的数字是指号，右下角按六弦到一弦依次列出品位，× 表示不弹。演示无声，使用真实的 Shadow Hand 网格和[预先拟合的关节姿态](tools/bake_showcase.py)。设备不支持 WebGL 时显示同场景静帧。

## 先试一段

1. 在[网页版](https://dexguitar-b75da6e13d.web.app/)右上角选择简体中文或 English。用 **Google** 或 **GitHub** 登录，也可以点击「注册账号」创建邮箱密码账号。
2. 使用自带的 Driftwood 练习曲，或导入[带时间的 JSON 乐谱](skills/dexguitar/assets/demo.json)。可以逐音修改弦品、指号、击勾弦、滑音、闷音和揉弦。
3. 点击「生成并保存」。乐谱、指法和声音合成参数会同步到当前账号，参考视频留在本机。
4. 拖动旋转视角，滚轮缩放，点击六线谱定位。用 A/B 设置循环范围，按空格播放，左右方向键按 1/30 秒步进。
5. 可导出 JSON、WAV 或离线 HTML。已经下载的网页无需账号即可播放，请留意分享范围。

想先看看播放器，可以下载 [Driftwood.html](https://github.com/Xiaoman521/DexGuitar/releases/latest/download/Driftwood.html)，用支持 WebGL 的浏览器打开。这段 6.16 秒的练习由本地 MuJoCo 引擎生成。

## 用自己的 Astra 和电脑制作课程

1. 下载并完整解压 [Skill 与 CPU 引擎安装包](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.1.0/DexGuitar-Setup.zip)。macOS 或 Linux 运行 `Install.command`，Windows 运行 `Install.cmd`（实验性支持）。首次安装需要联网，电脑上需要有 Python 3.9 以上版本和 pip。安装程序会在用户目录里配置独立的 Python 3.12、MuJoCo 和 Skill。
2. 登录练习室，点击「用我的 Astra → 在 Codex 打开」。如果没有唤起客户端，点「复制指令」，粘贴到新的本地 Codex 对话。在账号支持的情况下选择 Astra，附上演奏视频，核对后发送。使用你自己的账号和额度。
3. 保持练习室标签页打开。Astra 在扒谱时一并生成 2–4 组中英文关键词。电脑用本机 CPU 完成 MuJoCo 仿真，网页收到结果后自动存入私人曲库。请对照原片核对换把、滑音和遮挡处的指法。
4. 本机回传窗口为三分钟。浏览器限制本地连接或错过回传时，可手动导入 `.dglesson`。只有乐谱时，可导入 JSON 进行浏览器预览。

## 分享和搜索课程

- 从私人曲库打开已保存的课程，点「分享」。检查公开标题、昵称和自动填入的关键词。旧谱会先按技法提取关键词，点击「用 Astra 生成关键词」可以请模型重新配词。这一步只发送音乐特征，支持手动导入 `.dgtags`。
- 可以另选一段从第一拍开始的演奏视频。请检查本机压缩后的画面和声音，确认拥有分享所需的权利后再发布。片段不超过课程时长，最长 30 秒，最大 900 KiB。也可以只分享 3D 课程。
- 登录后在「社区广场」按标题、昵称或关键词搜索，例如「滑音」或「Slide」。打开即可旋转视角、看六线谱和变速练习。有视频的课程可点「加载演奏视频」，切换原声与合成音。分享链接也需要登录才能打开。
- 「下架作品」保留私人课程，移除社区中的课程和视频。「研究授权」按课单独选择，默认关闭，可随时撤回。详见[数据与隐私](PRIVACY.md)。

## 浏览器预览和本地开发版

网页直接用 Pyodide 运行 Python 指法规划器，在本机合成声音。要让网页直接运行本机 MuJoCo，也可以安装开发版。需要在两个版本之间同步曲库时，请统一使用同一个邮箱密码账号。官方项目的 Google 和 GitHub 登录仅在网页版开放。

macOS 或 Linux 需要 Python 3.12、Node.js 22 或更新版本及 npm。

```sh
git clone https://github.com/Xiaoman521/DexGuitar.git
cd DexGuitar
./Studio.command
```

## 独立生成离线 HTML

安装 [Skill 压缩包](https://github.com/Xiaoman521/DexGuitar/releases/latest/download/dexguitar.zip)。已安装上述引擎的用户可复用同一个 Skill。在仓库目录运行以下命令启动本地服务，然后请支持音视频理解的 Agent 用 `$dexguitar` 生成离线 3D 课程。

```sh
core/ops/setup.sh
core/ops/serve.sh
```

开发者可以独立使用开源引擎和 CLI，不依赖练习室账号，也不会自动上传到曲库。详见 [Skill 指南](docs/skill.zh.md)、[核心说明](core/README.md)和[自行部署](docs/hosting.md)。

目前支持标准调弦、22 品、最多四音同时起奏、每段最多 180 个事件。视觉手型属于教学示意。仿真接触只衡量机械手是否在给定时间内触到目标弦品。录音转谱和真实指法仍需人工检查。

自研代码按 [AGPL-3.0-only](LICENSE) 开源。第三方模型和依赖保留原有授权，详见[第三方声明](THIRD_PARTY.md)。
