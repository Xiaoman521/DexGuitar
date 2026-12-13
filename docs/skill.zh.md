# DexGuitar Skill

按 [README 开头](../README.md)的第一句话完成本机安装。新建本地 Astra 对话，附上演奏视频，发送下面这句话。

```text
请用DexGuitar，给我这段视频的教程
```

本次对话负责识别画面与声音。本机引擎负责指法仿真和导出。直接打开返回的 HTML 即可练习，无需启动服务或登录练习室。请对照原片检查报告里标出的音符和指法。

## 连接在线练习室

也可以在网页选择「在 Codex 中继续」。发送同一句话并附上视频，保留练习室标签页。收到结果后核对标题与时长，点「存入私人曲库」。如果浏览器拦截本机连接、默认浏览器不同或多个页面同时等待，可手动导入 `.dglesson`。仅补关键词时，在分享弹窗选「生成关键词」并确认建议，或导入 `.dgtags`。这两种操作都不会自动公开作品或授权研究。

## 本机生成与检查

开发者可在已安装的 `dexguitar` 目录中执行以下命令。乐谱 JSON 遵循[输入格式](../skills/dexguitar/references/input.md)。仅补词时，输入文件只包含 `keywords`，例如 `{"keywords":["滑音","Slide","揉弦","Vibrato"]}`。每项不超过 24 个字符，最多 10 项。

```sh
python3 scripts/studio.py --doctor
python3 scripts/studio.py score.json --out lesson.dglesson
python3 scripts/studio.py --deliver lesson.dglesson --html lesson.html
python3 scripts/studio.py tags.json --keywords-only --out lesson.dgtags
```

`lesson.review.md` 给学习者最多三个带时间点的练习提示。用 `--diagnostics` 在终端查看详细检查记录。优先回看漏按、漏拨、音高冲突或不可见的短片段。只有新证据支持时才修改，最多额外重算一次，保留效果更好的版本。生成报告和本机复算不会自动启动另一个模型任务。

以上命令只输出本地文件。需要回传时，在最后的导出命令或关键词命令中加 `--offer`。旧版任务仍可用原来的配对方式。

## 旧版 HTTP 客户端

以下选项供单独使用 HTTP 服务的开发者参考。常规视频教程不需要此服务。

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
- HTTP 请求上限为 30 秒和 64 KiB。配套技能可读取 512 KiB 以内的 JSON，超过 360 个音符时会在本地自动拆分模拟，保留同一和弦的全部音符。暂不支持任意 MP4 直接提交给 HTTP 服务。
- 服务返回教学事件和 WAV。客户端根据指号绘制机械手示意，动作属于教学近似。接触统计只对输入乐谱负责。
- 运行 `python3 -m unittest discover -s tests` 测试客户端，运行 `python3 tools/package_skill.py` 生成 `out/dexguitar.zip` 和 `out/DexGuitar-Setup.zip`。两个包都带有仿真源码、模型及许可证，后者另含安装程序。
- Three.js r171 的 MIT 授权声明位于 `assets/three.js` 文件头，随网页一同保留。
