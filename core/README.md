# DexGuitar simulation engine

The same bounded Python search supplies the local physics engine and browser planner. The browser computes fingering and planned attacks. Local execution additionally fits both Shadow Hands and measures string contact in MuJoCo.

From this directory, run `ops/setup.sh` and `ops/serve.sh`. The local Skill client uses `http://127.0.0.1:8765` by default. Studio users should run `../Studio.command` instead.

| Endpoint | Access | Output |
|---|---|---|
| GET /healthz | Local loopback or Cloud Run Invoker | Worker version and readiness |
| POST /v1/lessons | Local loopback or Cloud Run Invoker | Score events, aggregate contact checks and base64 stereo PCM WAV |

The API accepts [JSON scores](../skills/dexguitar/references/input.md) up to 64 KiB with Content-Length. Requests run in independent temporary directories. The simulation uses a short time window around the requested attack to check finger contact. A missing pick contact triggers scheduled synthesis. The private Cloud Run deployment script is optional and can incur charges.

To inspect the minimal deployment bundle offline use `python3 ops/cloud.py --stage-only out/inspect`. To create only a Google Cloud project, run `python3 ops/cloud.py --create --project-only`. It records the new ID in the ignored .state directory. Run `python3 ops/cloud.py --help` for region and project flags. Configuring billing and deploying are separate operations.

Use `python3 ops/import_legacy.py INPUT.json OUTPUT.json` to extract timed notes from an older standard-tuned DexGuitar performance. See the [root README](../README.md) for installation and scope.
