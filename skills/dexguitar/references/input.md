# Event score v1 (Public Schema Overview)

DexGuitar lessons represent timed guitar events as a UTF-8 JSON object:

```json
{
  "title": "Example study",
  "instrument": "electric",
  "bpm": 85,
  "tone": "glass",
  "notes": [
    {"time": 0.1, "duration": 0.5, "string": 1, "fret": 7, "finger": 1}
  ]
}
```

Core fields:
- `instrument`: `"electric"` or `"acoustic"`
- `bpm`: integer in `[35, 210]`
- `tone`: `"glass"`, `"dry"`, `"drive"`, or `"ambient"`
- `notes`: timed note objects with `time`, `duration`, and `midi` (40–86) or `string` (1–6) + `fret` (0–22)

Detailed annotation heuristics and multi-pass inspection rules are maintained in
the proprietary DexGuitar Core package shipped with official releases.
