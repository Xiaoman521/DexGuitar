# DexGuitar simulation engine

### Guitar selection

Scores accept optional `instrument` values `acoustic` and `electric`. An absent field keeps the old electric behavior. Tone is a separate effects setting. The acoustic default is `dry`. For acoustic chords of five or six notes, specify each distinct string to bound fingering search. Both instruments use the existing 648 mm contact geometry.

The authenticated loopback host accepts `POST /api/instrument` with `X-DexGuitar-Submit: instrument`, `X-Video-Format` and a raw video body. It returns only an `instrument` value, including `unknown` for ambiguous or unavailable observations. This preview runs without Codex. `POST /api/astra` accepts `X-Guitar-Type` set to `auto` (default), `acoustic` or `electric`. Automatic mode rechecks the submitted video independently of preview state. Manual choices bypass classification. The existing single Astra request includes the instrument-specific analysis instructions.

### Picking hand

The same transcription request reads short frame sequences around transients and records a visual cue for each passage. See the [input reference](../skills/dexguitar/references/input.md) for coverage and per-string fields. A missing cue is unresolved. For playback the planner can borrow one consistent grip within 0.8 s or use a marked fallback. Instrument and tone do not determine grip.

The planner assigns effectors after choosing strings. Independent fingers can release together or in a roll. A brush uses one effector across a bounded string range. The local engine fits individual distal contacts against the compliant plucking sections and verifies the expected effector and string. Left-hand legato has no new attack. Browser scores use the same plan without the contact test.

### Local Studio backing worker

The Mac Studio host (`tools/studio.py`) exposes `POST /api/backing` only when the native decoder and `demucs-mlx` are available. This is separate from the WSGI service and the portable tutorial engine. Use `./Studio.command` from the repository root on Apple Silicon. To prefetch weights, run `core/.venv/bin/python -m demucs_mlx.hub download htdemucs_6s --output-dir ~/.cache/demucs-mlx`.

Studio sends the raw file body (250 MiB maximum) using the existing same-origin and bearer checks, `X-DexGuitar-Submit: backing` and `X-Media-Format` set to the lowercase extension. The decoder reads at most five minutes of media at 44.1 kHz stereo. The worker sums drums, bass, vocals, piano and other sources. The response is a PCM16 WAV with JSON in `X-DexGuitar-Beats`. Its `grid` contains `bpm` and `offsetMs` relative to media time, or is null for uncertain tempo. The `warning` is empty, `quiet` (little accompaniment) or `weak` (little guitar).

### Simulation service

The same bounded Python search supplies the local physics engine and browser planner. The browser computes fingering and planned attacks. Local execution additionally fits both Shadow Hands and measures string contact in MuJoCo.

From this directory, run `ops/setup.sh` and `ops/serve.sh`. The local Skill client uses `http://127.0.0.1:8765` by default. Studio users should run `../Studio.command` instead.

| Endpoint | Access | Output |
|---|---|---|
| GET /healthz | Local loopback or Cloud Run Invoker | Worker version and readiness |
| POST /v1/lessons | Local loopback or Cloud Run Invoker | Score events, aggregate contact checks and base64 stereo PCM WAV |

The API accepts [JSON scores](../skills/dexguitar/references/input.md) up to 64 KiB with Content-Length. Requests run in independent temporary directories. The simulation uses a short time window around the requested attack to check finger contact. A missing pick contact triggers scheduled synthesis. The private Cloud Run deployment script is optional and can incur charges.

To inspect the minimal deployment bundle offline use `python3 ops/cloud.py --stage-only out/inspect`. To create only a Google Cloud project, run `python3 ops/cloud.py --create --project-only`. It records the new ID in the ignored .state directory. Run `python3 ops/cloud.py --help` for region and project flags. Configuring billing and deploying are separate operations.

Use `python3 ops/import_legacy.py INPUT.json OUTPUT.json` to extract timed notes from an older standard-tuned DexGuitar performance. See the [root README](../README.md) for installation and scope.
