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

## 两种运行模式

网页直接用 Pyodide 运行 Python 指法规划器，在本机合成声音。完整 MuJoCo 仿真需要在电脑上安装本地版。需要在两个版本之间同步曲库时，请统一使用同一个邮箱密码账号。官方项目的 Google 和 GitHub 登录仅在网页版开放。

macOS 或 Linux 需要 Python 3.12、Node.js 22 或更新版本及 npm。

```sh
git clone https://github.com/Xiaoman521/DexGuitar.git
cd DexGuitar
./Studio.command
```

## 从视频开始

下载 [Skill 压缩包](https://github.com/Xiaoman521/DexGuitar/releases/latest/download/dexguitar.zip)，或使用下方命令把 [Skill](skills/dexguitar/SKILL.md) 安装到支持音视频理解的 Agent。附上演奏视频，请它使用 `$dexguitar` 输出一段不超过 30 秒的带时间乐谱。检查不确定的弦品和指号，将 JSON 导入练习室。进入播放器后可以选入本地原片，同步对照。

```sh
mkdir -p "$HOME/.codex/skills"
cp -R skills/dexguitar "$HOME/.codex/skills/"
core/ops/setup.sh
core/ops/serve.sh
```

开发者可以独立使用开源引擎和 CLI，不依赖练习室账号，也不会自动上传到曲库。详见 [Skill 指南](docs/skill.zh.md)、[核心说明](core/README.md)和[自行部署](docs/hosting.md)。

目前支持标准调弦、22 品、最多四音同时起奏、每段最多 180 个事件。视觉手型属于教学示意。仿真接触只衡量机械手是否在给定时间内触到目标弦品。录音转谱和真实指法仍需人工检查。

自研代码按 [AGPL-3.0-only](LICENSE) 开源。第三方模型和依赖保留原有授权，详见[第三方声明](THIRD_PARTY.md)。
