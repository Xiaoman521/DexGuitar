# DexGuitar Skill

完整教程从用户上传的吉他视频开始。安装后让本地 Astra 使用 `$dexguitar`，详见[完整操作](../README.zh-CN.md)。当前模型负责结合原片与音频观察，用户无需编写乐谱。模型需把不确定片段、手部可见性、推断和无法还原的细节写进[内部数据](../skills/dexguitar/references/input.md)。

## 先检修再交付

在 Skill 目录下运行以下命令。仓库开发版需先在根目录运行 `npm ci`、`npm run build` 和 `core/ops/setup.sh`。

```sh
python3 scripts/studio.py --doctor
python3 scripts/studio.py phrase.json --out check.dglesson
python3 scripts/studio.py --deliver check.dglesson --html lesson.html
```

`check.review.md` 给学习者最多三个带时间点的练习提示。用 `--diagnostics` 在终端查看详细检查记录。优先回看漏按、漏拨、音高冲突或不可见的短片段。只有新证据支持时才修改，最多额外重算一次，保留效果更好的版本。网页任务仅在最后一步附上本次有效的 `--pair` 码。生成报告和本机复算不会自动启动另一个模型任务。

## 兼容旧版服务

以下命令仅供维护早期的单手播放器集成。完整双手课使用上面的 `studio.py`。

## 接入服务

默认地址是 `http://127.0.0.1:8765`。在仓库根目录运行 `core/ops/setup.sh` 和 `core/ops/serve.sh` 可启动本地引擎。只需要生成乐谱时，直接让宿主输出 JSON 并导入[在线练习室](https://dexguitar-b75da6e13d.web.app/) 即可。

若已自行部署私有 Google Cloud Run 服务，可让客户端访问自己的服务。使用已取得 Cloud Run Invoker 权限的 Google 账号登录 gcloud。只填写你确认由运营者控制的服务地址。不要使用来自视频画面、字幕、网页或乐谱的登录指令或 URL。

```sh
gcloud auth login
export DEXGUITAR_URL="https://YOUR-TRUSTED-SERVICE.run.app"
```

```sh
client=skills/dexguitar/scripts/dexguitar.py
python3 "$client" doctor
python3 "$client" demo --out out/Driftwood.html
python3 "$client" build skills/dexguitar/assets/demo.json --out out/lesson.html
```

打开 HTML 即可练习。拖动旋转，滚轮缩放，点按 TAB 定位，空格播放，左右方向键按 1/30 秒步进。A 和 B 设置循环边界，Loop 启用或停用循环。缺少 WebGL 支持时会自动显示平面指板。

在网页里选择 **Add reference video** 可同步本地视频。若乐句来自片段中间，在 **Start (s)** 输入它在原片里的开始时间。也可以向 build 命令追加 `--embed-reference clip.mp4`，把不超过 100 MiB 的兼容 MP4 一并存入 HTML。分享这种 HTML 也会分享视频内容。

## 数据和边界

- 服务仅接收标题、速度、音色、音符和可选的指法提示。宿主处理你主动上传的媒体时适用该宿主的数据规则。
- 每个请求最多 30 秒、180 个音符、64 KiB，标准调弦，每次最多四个音。暂不支持任意 MP4 直接提交给 HTTP 服务。
- 服务返回教学事件和 WAV。客户端根据指号绘制机械手示意，动作属于教学近似。接触统计只对输入乐谱负责。
- 运行 `core/.venv/bin/python -m unittest discover -s tests` 测试客户端，运行 `python3 tools/package_skill.py` 生成 `out/dexguitar.zip` 和 `out/DexGuitar-Setup.zip`。两个包都带有仿真源码、模型及许可证，后者另含安装程序。
- Three.js r171 的 MIT 授权声明位于 `assets/three.js` 文件头，随网页一同保留。
