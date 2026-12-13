# DexGuitar Engine

Extract the entire ZIP, then start Install.command on macOS or Linux, or Install.cmd on Windows. Use Python 3.9+ with pip. Setup installs Python 3.12 if needed using uv, installs the packages from requirements.txt in a private environment, and installs the Skill into ~/.agents/skills/dexguitar. No admin privileges or Node.js are needed. Windows builds are experimental.

For agent-assisted setup, check the installed `~/.agents/skills/dexguitar/VERSION` against the release before updating. To install, run `python3 install.py` or `py -3 install.py` inside the extracted setup folder. Check the installed engine with `python3 ~/.agents/skills/dexguitar/scripts/studio.py --doctor`. To verify generation, copy the bundled example into a temporary directory, render it with `studio.py demo.json --out demo.dglesson --html demo.html` and check the HTML and report. Keep the test local. If the installed files already match this release and the check succeeds, skip reinstalling.

From Studio, select a video once, send the draft in local Codex and keep the original tab open for progress and delivery. Allow local network access if prompted. For direct use, open a new local chat, attach a guitar clip and send “Please use DexGuitar to make a lesson from this video.” Open the returned HTML to practice or import the .dglesson into Studio.

解压后在安装包目录运行 `python3 install.py`，Windows 使用 `py -3 install.py`。验证成功后，网页版只需选取一次视频，在本机 Codex 发送请求，保留网页查看进度和接收课程。如果直接在 Codex 制作，请新建本地对话，附上演奏视频并发送「请用DexGuitar，给我这段视频的教程」。双击返回的 HTML 开始练习，或将 .dglesson 导入私人曲库。

To uninstall, remove the installed dexguitar Skill directory and the cpu-v1 and uv-bootstrap directories under ~/.local/share/dexguitar. Keep your own scores and lessons. If setup replaced an existing installation, its backup is in the same data directory.
