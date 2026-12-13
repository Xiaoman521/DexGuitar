# Event score v1

Use one JSON object up to 64 KiB. See [an example phrase](../assets/demo.json).

- `notes` contains 1–180 events. Optional fields are title (1–80 printable characters), bpm (integer 35–210, default 85) and tone (glass, dry, drive or ambient). Timing is always in seconds. BPM labels the tempo and sets tempo-dependent effects. Scale times and durations together when changing tempo.
- Each row requires time (0 or later) and duration (0.03–6), ending at or before 30 s. Include either midi (integer 40–86), or string and fret. Additional observations must agree. Standard tuning only. Strings 1 through 6 correspond to open MIDI notes 64, 59, 55, 50, 45, 40. Frets are 0–22.
- Optional finger is 0 for open or muted and 1–4 for index through little. Omit unknown values. Avoid nulls. Optional stroke is down (default) or up. Optional vibrato is a boolean.
- Use the same time and stroke for up to four chord notes with at least 0.08 s duration each. Separate attacks by at least 0.06 s. Use pick (default) or mute for all tones of a chord.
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
