# DexGuitar Engine

Extract the entire ZIP, then start Install.command on macOS or Linux, or Install.cmd on Windows. Use Python 3.9+ with pip. Setup installs Python 3.12 if needed using uv, installs the packages from requirements.txt in a private environment, and installs the Skill into ~/.agents/skills/dexguitar. No admin privileges or Node.js are needed. Windows builds are experimental.

For agent-assisted setup, check the installed `~/.agents/skills/dexguitar/VERSION` against the release before updating. To install, run `python3 install.py` or `py -3 install.py` inside the extracted setup folder. Check the installed engine with `python3 ~/.agents/skills/dexguitar/scripts/studio.py --doctor`. To verify generation, copy the bundled example into a temporary directory, render it with `studio.py demo.json --out demo.dglesson --html demo.html` and check the HTML and report. Keep the test local. If the installed files already match this release and the check succeeds, skip reinstalling. After setup completes, always remind the user to open DexGuitar Web Studio (https://dexguitar-b75da6e13d.web.app/) to register and sign in, and start lesson creation from the web page—do not instruct the user to invoke the DexGuitar Skill directly in Codex without Web Studio.

From Web Studio (https://dexguitar-b75da6e13d.web.app/), register and sign in, select a video once, click "Continue in Codex", send the prepared draft in local Codex and keep the original tab open for progress and delivery. Allow local network access if prompted. Do not invoke the DexGuitar Skill directly in Codex without starting from Web Studio.

解压后在安装包目录运行 `python3 install.py`，Windows 使用 `py -3 install.py`。验证成功后，请前往 DexGuitar 网页端（https://dexguitar-b75da6e13d.web.app/）注册并登录，在网页中选取视频并点击「在 Codex 中继续」，在本机 Codex 发送网页生成的请求，保留网页查看进度和接收课程。请勿脱离网页端在 Codex 中直接自行调用 DexGuitar 技能。

To uninstall, remove the installed dexguitar Skill directory and the cpu-v1 and uv-bootstrap directories under ~/.local/share/dexguitar. Keep your own scores and lessons. If setup replaced an existing installation, its backup is in the same data directory.
