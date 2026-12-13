# DexGuitar

**Turn a guitar performance video into an interactive 3D lesson.** Watch the fretting hand from another angle, read synchronized TAB and practice a difficult shift at half speed.

[Open Studio](https://dexguitar-b75da6e13d.web.app/) · [简体中文](README.zh-CN.md) · [Downloads](https://github.com/Xiaoman521/DexGuitar/releases) · [Score format](skills/dexguitar/references/input.md) · [Privacy](PRIVACY.md)

[Download the Mac beta](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.2.1/DexGuitar-macOS-arm64.dmg) · [Try an offline exercise](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.2.1/Driftwood.html) · [Get the local Skill](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.2.1/DexGuitar-Setup.zip)

## Try the hand before signing in

On the sign-in screen, drag to orbit the left Shadow Hand, pause the movement or pick **Cmaj7**, **Dm** or **G**. The six numbers read from the lowest string to the highest, with × for a silent string. The demo is silent. It uses WebGL to replay [fitted poses](tools/bake_showcase.py) with the original Shadow Hand meshes. It does not run a physics solver in your browser. A still frame is available on devices without WebGL.

## Make a lesson from a video

1. On Apple Silicon with macOS 14 or newer, use the desktop beta. It includes Python and MuJoCo. It has a local ad hoc signature and is not notarized by Apple. Gatekeeper may block the downloaded build. The browser and Skill are also available. Sign in to Studio with email and password. Set up a separate local Codex login with access to GPT-6.3-Astra.
2. Drop a clip with audible guitar into Studio, up to 30 seconds and 250 MiB. H.264 MP4 is recommended. Confirm **Generate with my Astra** to submit the selected media under your Codex account. The Mac app starts one model task per submission. It extracts frames and audio features locally, fits both Shadow Hands on your CPU, and saves a lesson to your private library.
3. Open **Practice tips** and tap a passage to see the hand position. Expand **Performance details** for estimated or incomplete movements. Compare Original and Synth at half speed. Orbit either hand, switch cameras, loop a phrase, read TAB, adjust the five effects and export WAV or MIDI.
4. Download an interactive HTML for offline playback in a current WebGL 2 browser. The lesson carries the hands, instrument, player, synthesizer and report. Reattach your source or explicitly select **Include video**. Anyone with an embedded copy can extract the video.

## Browser and Skill

Use the [Skill + CPU installer](https://github.com/Xiaoman521/DexGuitar/releases/download/v1.2.1/DexGuitar-Setup.zip) on macOS or Linux. Windows support is experimental. See [setup instructions](desktop/README.md). Open a fresh local Codex chat, attach your clip and ask `Use $dexguitar to make a 3D lesson from this video and flag uncertain details.`

[Web Studio](https://dexguitar-b75da6e13d.web.app/) supports email, Google and GitHub login. Use **Continue in Codex** and attach the same video in Codex. The browser cannot submit the file automatically. Keep the tab open for local return, or select **Open lesson** to import the resulting `.dglesson`. The returned lesson syncs to your account. A standalone Skill export works without a Studio account.

## Share, find and practice

- In **My lessons**, open a saved lesson and choose **Share**. Review the public title, alias and keywords. A lesson from Astra already has suggestions. For an older score, Studio proposes terms from the score and **Use Astra for keywords** requests a fresh bilingual set using musical facts only. Import a `.dgtags` file if automatic return is unavailable.
- Optionally choose a video that starts on the first beat. Check the locally compressed preview and its audio. Studio limits it to the lesson duration, 30 seconds and 900 KiB. A shorter clip or a video-free lesson also works. Confirm you have permission to publish the content.
- **Community** lets signed-in learners search by title, alias or keyword, including terms such as `Slide` or `滑音`. Open a lesson to rotate the hand and practice with TAB. Select **Play with video** to fetch the clip, then switch between synthesized and original sound. A shared link requires sign-in.
- **Unpublish** removes the shared lesson and video while keeping the private lesson. **Research permission** is a separate, per-lesson opt-in. It starts off and can be withdrawn. See [data and privacy](PRIVACY.md).

## Verify a source build

Use Python 3.12 and Node.js 22+. Run `./Studio.command` for the local app in your browser. To build the macOS app from source, install Xcode command line tools and uv, then run `desktop/macos/build.sh`. For a local example, choose fresh output names.

```sh
npm ci
npm run build
core/ops/setup.sh
client=skills/dexguitar/scripts/studio.py
python3 "$client" --doctor
python3 "$client" skills/dexguitar/assets/demo.json --out out/example.dglesson --language en
python3 "$client" --deliver out/example.dglesson --html out/example.html --language en
```

The first pass writes brief practice tips to `out/example.review.md`. Use `--language en` for English tips and `--diagnostics` for a full technical review. The legacy worker and `scripts/dexguitar.py` remain available for earlier score-only integrations. Use `scripts/studio.py` for full two-hand playback.

## How it works

| Stage | Implementation |
|---|---|
| Analyze video | [Astra adapter](tools/astra.py) aligns sampled frames, attacks and frequency peaks. The prompt asks for a closer look at up to four disputed passages in the same task. |
| Resolve string, fret and finger | [Planner](core/planner.py) searches a bounded set of candidate grips across the phrase. Explicit observations constrain the search. |
| Fit and simulate | [Pose fitter](core/engine/fit.py) uses bounded least squares. [MuJoCo simulation](core/engine/bake.py) evaluates hand–string and pick–string contacts. |
| Check and repair | [Inspection](core/inspection.py) marks unobserved details and weak audio support. A new grip must keep the notes and timing, improve fretting and preserve pick releases. Video rechecks depend on the media tools available in the session. |
| Generate sound | [Synthesis](core/engine/strings.js) renders a damped string model at 32 kHz with four guitar tones. It falls back to scheduled events when contact is missing. |
| Teach and replay | [Studio](studio/) and the [portable player](skills/dexguitar/assets/stage/) render the fingering, synchronized TAB, speed controls and reference video. |

**Scope.** Standard tuning, 22 frets, up to four simultaneous notes, 180 events and 30 seconds per score. The mechanical hand in the player illustrates fingering. A contact match means a simulated finger touched its target within a time window. It does not establish that a transcription matches a filmed performance, that an entire note was sustained cleanly or that a particular hand shape is comfortable for a person.

## Development

```sh
npm ci
npm run build
npm test
core/ops/setup.sh
core/.venv/bin/python -m unittest discover -s tests
(cd core && .venv/bin/python -m unittest discover -s tests)
python3 tools/package_skill.py
```

The front-page animation uses the checked-in `studio/poses.json`. To change its chords, edit `GRIPS` in `tools/bake_showcase.py`, run `core/.venv/bin/python tools/bake_showcase.py`, update the chord buttons and tests, then rebuild. The browser build reads the original left-hand OBJ assets and packages the display meshes with the precomputed joint poses.

See [deployment and account setup](docs/hosting.md), [the core service](core/README.md) and [the score specification](skills/dexguitar/references/input.md). Test account isolation with `node tests/firestore.mjs` while the local Firebase emulators are running.

## License

Original DexGuitar code is available under [GNU AGPL v3](LICENSE), AGPL-3.0-only. The Shadow Hand assets, Three.js and other dependencies retain their own licenses. See [third-party notices](THIRD_PARTY.md). You retain your rights to your own media and scores.
