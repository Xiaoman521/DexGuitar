# DexGuitar Engine

Extract the entire ZIP, then start Install.command on macOS or Linux, or Install.cmd on Windows. Use Python 3.9+ with pip. Setup installs Python 3.12 if needed using uv, installs the packages from requirements.txt in a private environment, and installs the Skill into ~/.agents/skills/dexguitar. No admin privileges or Node.js are needed. Windows builds are experimental.

Open a fresh local Codex chat with Astra. From Studio, choose “Use my Astra”, then attach the clip in Codex and send the prepared request. Keep the Studio tab open. The score, simulation parameters and suggested keywords go to your private library. A saved .dglesson file also works through Import. Research and community publishing are separate choices.

解压整个文件夹，macOS 或 Linux 运行 Install.command，Windows 运行 Install.cmd（实验性支持）。需要带 pip 的 Python 3.9 或更新版本。安装程序将在用户目录下单独配置 Python 3.12、MuJoCo 与 Skill。打开新的本地 Codex 对话，选择 Astra。从练习室点击「用我的 Astra」，在 Codex 中附上片段并发送。保持原网页打开。若本机连接受限，可导入生成的 .dglesson 文件。

To uninstall, remove the installed dexguitar Skill directory and the cpu-v1 and uv-bootstrap directories under ~/.local/share/dexguitar. Keep your own scores and lessons. If setup replaced an existing installation, its backup is in the same data directory.
