# DexGuitar

**Turn a guitar phrase into an interactive 3D lesson.** Watch the fretting hand from another angle, read synchronized TAB and practice a difficult shift at half speed.

[Open Studio](https://dexguitar-b75da6e13d.web.app/) · [简体中文](README.zh-CN.md) · [Downloads](https://github.com/Xiaoman521/DexGuitar/releases) · [Score format](skills/dexguitar/references/input.md) · [Privacy](PRIVACY.md)

![DexGuitar showing Driftwood, a three-note grip, synchronized tablature and playback controls](docs/preview.png)

## Try the hand before signing in

On the sign-in screen, drag to orbit the left Shadow Hand, pause the movement or pick **Cmaj7**, **Dm** or **G**. The six numbers read from the lowest string to the highest, with × for a silent string. The demo is silent. It uses WebGL to replay [fitted poses](tools/bake_showcase.py) with the original Shadow Hand meshes. It does not run a physics solver in your browser. A still frame is available on devices without WebGL.

## Play your first phrase

1. [Open Studio](https://dexguitar-b75da6e13d.web.app/) and choose **English** or **简体中文**. Sign in with **Google** or **GitHub**, or choose **Create account** to register with an email address and password.
2. Try **Driftwood** or import a [timed JSON score](skills/dexguitar/assets/demo.json). Edit string, fret, fingering, stroke, hammer-ons, pull-offs, slides, mutes and vibrato.
3. Choose a tone and select **Generate & save**. Studio saves the result to your account. Reference videos stay local to the player.
4. Drag to rotate, scroll to zoom, select an attack on the TAB, and press **A** and **B** to define a loop. Use **Space** to play and **← / →** to step by 1/30 s.
5. Export the editable score, synthesized WAV or standalone HTML. The exported lesson plays offline without a login.

To see the player first, download [Driftwood.html](https://github.com/Xiaoman521/DexGuitar/releases/latest/download/Driftwood.html) and open it in a WebGL browser. The demo contains a 6.16-second exercise rendered with the local MuJoCo engine.

## Make a lesson with your own Astra account

1. Download the [Skill + CPU engine](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.1.0/DexGuitar-Setup.zip). Extract the whole archive. Run `Install.command` on macOS or Linux, or `Install.cmd` on Windows (experimental). Setup needs Python 3.9+ with pip and internet access. It installs a user-scoped Python 3.12 environment and the Skill. See the [installer notes](desktop/README.md).
2. Choose **Use my Astra → Open in Codex**. If the link does not open, use **Copy request** in a fresh local Codex chat. Select Astra if available to your account, attach the clip there, review the request and send it. Your agent handles the video and uses your quota. The website cannot select a model or submit a request for you.
3. Leave Studio open. The Skill asks for a timed score and 2–4 pairs of Chinese and English keywords in the same task. MuJoCo runs on your computer. Studio saves the returned lesson and keywords to your private library. Check the notes, particularly around occlusions and slides.
4. If your browser blocks loopback access or the three-minute return window closes, import the `.dglesson` file. You can also import a timed JSON score and generate a browser preview.

## Share, find and practice

- In **My lessons**, open a saved lesson and choose **Share**. Review the public title, alias and keywords. A lesson from Astra already has suggestions. For an older score, Studio proposes terms from the score and **Use Astra for keywords** requests a fresh bilingual set using musical facts only. Import a `.dgtags` file if automatic return is unavailable.
- Optionally choose a video that starts on the first beat. Check the locally compressed preview and its audio. Studio limits it to the lesson duration, 30 seconds and 900 KiB. A shorter clip or a video-free lesson also works. Confirm you have permission to publish the content.
- **Community** lets signed-in learners search by title, alias or keyword, including terms such as `Slide` or `滑音`. Open a lesson to rotate the hand and practice with TAB. Select **Play with video** to fetch the clip, then switch between synthesized and original sound. A shared link requires sign-in.
- **Unpublish** removes the shared lesson and video while keeping the private lesson. **Research permission** is a separate, per-lesson opt-in. It starts off and can be withdrawn. See [data and privacy](PRIVACY.md).

## Pick a runtime

| Runtime | Runs on | What it does |
|---|---|---|
| Studio + Astra | Your agent and CPU | Transcribes a clip, proposes keywords, simulates contacts locally and returns the result to Studio. |
| Browser Studio | Your browser | Runs the Python fingering planner in Pyodide and synthesizes audio locally. No physics contact test. |
| Local Studio | Your CPU | Fits two Shadow Hands in MuJoCo, measures contacts and pick release, and uses them for synthesis. Same cloud library as Studio. |
| Standalone HTML CLI | Your agent and the local engine | Creates an editable score and a portable HTML lesson. This developer path has no account dependency and no automatic cloud uploads. |

The app requires an account. Authentication protects the hosted library and the local Studio render endpoint. Anyone can run the open-source engine separately.

### Local Studio

Use Python 3.12, Node.js 22 or newer with npm, and a recent WebGL browser. The commands below work on macOS and Linux.

```sh
git clone https://github.com/Xiaoman521/DexGuitar.git
cd DexGuitar
./Studio.command
```

The launcher installs dependencies into `core/.venv` and `node_modules` on first use, builds the app and opens the loopback website. Set `PYTHON` to your Python 3.12 executable if needed. Use an email/password account to access the same cloud library from both local and hosted Studio. The official project accepts Google and GitHub sign-in on the hosted site only. For local-only test accounts or a separate Firebase project, see [Run your own Studio](docs/hosting.md).

### Standalone HTML with a local worker

For the separate offline HTML workflow, start the local worker with Python 3.12 and Node.js 22+. Install the [Skill ZIP](https://github.com/Xiaoman521/DexGuitar/releases/latest/download/dexguitar.zip) once, or use the repository copy if you already have the Studio Skill. The host agent inspects the audio and visible fretting hand, then writes timed events. The quality of that transcription depends on the host and source recording. Review uncertain notes before using the result. Studio imports the resulting JSON and can display a local video beside the player.

```sh
core/ops/setup.sh
core/ops/serve.sh
```

In a new agent session, attach a short performance and ask the agent to use `$dexguitar` to create an editable score and 3D lesson. To try the engine directly, run these commands from a second terminal at the repository root.

```sh
client=skills/dexguitar/scripts/dexguitar.py
python3 "$client" doctor
python3 "$client" demo --out out/Driftwood.html
python3 "$client" build skills/dexguitar/assets/demo.json --out out/lesson.html
```

The CLI also accepts `--embed-reference clip.mp4`. This puts a copy of the video in the exported HTML. Anyone with the file can recover it.

## How it works

| Stage | Implementation |
|---|---|
| Resolve string, fret and finger | [Planner](core/planner.py) searches a bounded set of candidate grips across the phrase. Explicit observations constrain the search. |
| Fit and simulate | [Pose fitter](core/engine/fit.py) uses bounded least squares. [MuJoCo simulation](core/engine/bake.py) evaluates hand–string and pick–string contacts. |
| Generate sound | [Synthesis](core/engine/strings.js) renders a damped string model at 32 kHz with four guitar tones. It falls back to scheduled events when contact is missing. |
| Teach and replay | [Studio](studio/) and the [portable player](skills/dexguitar/assets/player.html) render the fingering, synchronized TAB, speed controls and reference video. |

**Scope.** Standard tuning, 22 frets, up to four simultaneous notes, 180 events and 30 seconds per score. The mechanical hand in the player illustrates fingering. A contact match means a simulated finger touched its target within a time window. It does not establish that a transcription matches a filmed performance, that an entire note was sustained cleanly or that a particular hand shape is comfortable for a person.

## Development

```sh
npm ci
npm run build
npm test
python3 -m unittest discover -s tests
core/ops/setup.sh
(cd core && .venv/bin/python -m unittest discover -s tests)
python3 tools/package_skill.py
```

The front-page animation uses the checked-in `studio/poses.json`. To change its chords, edit `GRIPS` in `tools/bake_showcase.py`, run `core/.venv/bin/python tools/bake_showcase.py`, update the chord buttons and tests, then rebuild. The browser build reads the original left-hand OBJ assets and packages the display meshes with the precomputed joint poses.

See [deployment and account setup](docs/hosting.md), [the core service](core/README.md) and [the score specification](skills/dexguitar/references/input.md). Test account isolation with `node tests/firestore.mjs` while the local Firebase emulators are running.

## License

Original DexGuitar code is available under [GNU AGPL v3](LICENSE), AGPL-3.0-only. The Shadow Hand assets, Three.js and other dependencies retain their own licenses. See [third-party notices](THIRD_PARTY.md). You retain your rights to your own media and scores.
