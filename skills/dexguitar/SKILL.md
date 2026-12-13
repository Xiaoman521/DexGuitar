---
name: dexguitar
description: >-
  Connect DexGuitar Web Studio (studio.py --connect) to the official DexGuitar
  local simulation package. Use for “请用DexGuitar，给我这段视频的教程” and
  “Please use DexGuitar to make a lesson from this video.”.
---

# DexGuitar

This public repository holds the open-core interface and setup shell. The full
multi-modal transcription prompt and tuned local engine are distributed through
official DexGuitar releases.

## Web Studio requirement

All DexGuitar lesson generation must be started from DexGuitar Web Studio
(`https://dexguitar-b75da6e13d.web.app/`) with an active `--connect <JOB>` session.

- If invoked directly in Codex without a Web Studio `--connect <32-hex-id>` job
  (outside setup or update), do not generate a lesson. Remind the user to register
  and sign in at `https://dexguitar-b75da6e13d.web.app/` and start from the web
  page, then stop.
- After setup or update, remind the user to open `https://dexguitar-b75da6e13d.web.app/`
  to register, sign in, and start lesson generation from Web Studio.
