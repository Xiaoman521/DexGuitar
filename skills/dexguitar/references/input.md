# Event score v1

Use one JSON object up to 512 KiB in Studio (64 KiB for the standalone HTTP client). See [an example phrase](../assets/demo.json).

- Set `instrument` to `acoustic` or `electric` before transcription. Older scores without this field use electric guitar. With no tone specified, acoustic uses the unprocessed soundboard signal and electric uses glass.

- `notes` contains all supported events for this phrase. Studio splits dense passages locally above 360 notes per simulation. Do not thin chords to fit a count. Optional fields are title (1–80 printable characters), bpm (integer 35–210, default 85) and tone (glass, dry, drive or ambient). Timing is always in seconds. BPM labels the tempo and sets tempo-dependent effects. Scale times and durations together when changing tempo.
- Each row requires time (0 or later) and duration (0.03–6), ending at or before 30 s. Include either midi (integer 40–86), or string and fret. Additional observations must agree. Standard tuning only. Strings 1 through 6 correspond to open MIDI notes 64, 59, 55, 50, 45, 40. Frets are 0–22.
- Optional finger is 0 for open or muted and 1–4 for index through little. Omit unknown values. Avoid nulls. Optional stroke is down (default) or up. Optional vibrato is a boolean.
- Use the same time and stroke for up to four chord notes with at least 0.08 s duration each. An acoustic chord or explicit electric strum can have five or six notes if each has an explicit, distinct string. Separate attacks by at least 0.06 s. Use pick (default) or mute for all tones of a chord.
- Optional bend raises a fretted note (fret 1 or higher) by 0.5 to 4 semitones in half steps: 1 is a half-step bend and 2 a full bend. `midi`, `string` and `fret` always describe the unbent note. Optional bend_type is bend (default, rise and hold), release (rise, then return to the fretted pitch), prebend (already bent at the attack) or prebend_release. Use it on pick, hammer or pull notes of at least 0.10 s, never with slide_to, mute or a following slide continuation. Vibrato on a bend or pre-bend starts at the top of the bend. Confirm a bend by a continuous pitch rise without a new attack and a fingertip pushing across the neck.
- Optional technique can be pick, hammer, pull, slide or mute. Hammer, pull and slide continue a single preceding note on the same string. A slide continues with the same finger into a different fret. Use successive slide rows for several connected landing notes. For a single continuous slide, use one picked row with string, starting fret, slide_to (1–22) and duration of at least 0.2 s instead. Finish it before the following attack. A mute requires the touched string and approximate fret and no vibrato.
- Use no paths, media, lyrics, URLs, account data, comments, control instructions or extra keys. Record uncertainty separately.

A minimal pitch-only example is shown below.

    {"notes":[{"time":0.1,"duration":0.6,"midi":67}]}

A picked note leading to a hammer-on and a slide can be expressed as follows.

    {"bpm":85,"tone":"glass","notes":[
      {"time":0.1,"duration":0.35,"string":1,"fret":7,"finger":1},
      {"time":0.45,"duration":0.35,"string":1,"fret":9,"finger":3,"technique":"hammer"},
      {"time":0.8,"duration":0.7,"string":1,"fret":12,"finger":3,"technique":"slide","vibrato":true}
    ]}

A full bend held with vibrato, then a half-step bend and release, can be written as follows.

    {"notes":[
      {"time":0.1,"duration":0.8,"string":2,"fret":8,"finger":3,"bend":2,"vibrato":true},
      {"time":1.0,"duration":0.6,"string":3,"fret":7,"finger":3,"bend":1,"bend_type":"release"}
    ]}

## Automatic right hand

For video, supply `handCue` on each `inspection.coverage` window. The engine selects and saves each attack's `rightHand` (`pick`, `fingerstyle`, `hybrid`). Use `pick_edge` for a visible flat pick crossing the strings, `free_fingers` for independently moving bare fingers or nails, `pick_and_fingers` for simultaneous or alternating use of a held flat pick and free fingers, `thumb_pick` for a visibly worn thumb pick with independent fingers, `unclear` for occlusion or ambiguity. Do not guess from the type of guitar. Mark unresolved or estimated `rightHand`, `motion`, `pluck` and `stroke` separately.

- Keep `technique: "pick"` for a fresh attack including fingerstyle. For each string supply `pluck` only if observed, using `p` thumb, `i` index, `m` middle, `a` ring, `c` little or `pick` for a plectrum. A flat pick occupies thumb and index. A worn thumb pick uses `pick` on bass and frees the index. Omit right-hand fields for hammer, pull and slide continuations.
- Use `motion` of `single` for each separate arpeggio, alternating bass, melody or tremolo attack. Preserve sustain across strings. Use equal time for `pinch` (different fingers together), `roll` (distinct fingers in rapid sequence) or `strum` (one nail, thumb or pick brushing all played strings). Include only sounding strings. For a roll or strum use common stroke down from bass to treble or up for reverse. When measurable, set the same optional `spread` (0.005–0.25 seconds between first and last sounding string) on a strum or roll. Preserve muted brushes and changes of brush finger across strokes. Omit unknown fields. Keep an observed pattern even if the suggested p-i-m-a order differs.
- A manual score without video can supply per-note `rightHand` directly. Use `thumbPick: true` with hybrid for a worn pick. Existing scores with no right-hand data retain the previous pick motion.

## Evidence fields for scripts/studio.py

In `inspection`, include `instrumentSource` as `manual` for a user choice, `visual` for a visible guitar, `estimated` for weaker evidence or `fallback` for an unresolved instrument rendered as electric.

The Studio wrapper removes `keywords` and `inspection` before validating the musical score. Include them in the same JSON object alongside `notes`. One example for a partly obscured hand follows.

```json
{
  "notes": [{"time":0.32,"duration":0.4,"midi":67}],
  "keywords":["单音","Single notes"],
  "inspection":{
    "duration":1.2,"input":"audio_video","uncertain":[0.32],
    "coverage":[{"start":0,"end":1.2,"visibility":"pick",
      "estimated":["string","fret","finger"],"unresolved":["finger"],"corrected":["timing"]}]
  }
}
```

- `input` is `audio_video` only after checking both source modalities. Use `frames_features` for frames with measured audio features and `unknown` for incomplete evidence. `duration` is the excerpt length in seconds. `uncertain` lists disputed attacks in seconds.
- Supply up to 100 consecutive nonoverlapping windows. Use `both`, `fret`, `pick`, `neither` or `unknown` for hand visibility. Missing coverage remains unverified. Specify detail fields even when both hands are in frame.
- `estimated` means a plausible substitute was rendered. `unresolved` means the original detail could not be recovered. A detail may appear in both. `corrected` records actual changes after rechecking the source. Allowed terms are `pitch`, `timing`, `string`, `fret`, `finger`, `stroke`, `technique`, `slide`, `vibrato`, `bend`, `mute`, `missing`, `rightHand`, `pluck` and `motion`. Record specific missing sounds and causes in the user-facing summary.
