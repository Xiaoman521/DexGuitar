"""Bake original practice studies with the same CPU path as an imported performance."""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'core'))
from inspection import audited_render


def phrase(title, bpm, tone, steps):
    notes, beat = [], 0
    for length, *voicing in steps:
        for string, fret, *extras in voicing:
            notes.append(dict(time=round(.1+beat*60/bpm, 3), duration=round(length*55/bpm, 3),
                              string=string, fret=fret, **(extras[0] if extras else {})))
        beat += length
    return dict(title=title, bpm=bpm, tone=tone, notes=notes)


up = dict(stroke='up')
vib = dict(vibrato=True)
mute = dict(technique='mute')
hammer, pull = dict(technique='hammer'), dict(technique='pull')
studies = [
    json.loads((ROOT / 'skills/dexguitar/assets/demo.json').read_text()),
    phrase('Afterglow', 72, 'ambient', [
        (1, (4, 5), (3, 4), (2, 3)), (.5, (1, 5)), (.5, (1, 3, up)),
        (1, (2, 5, dict(slide_to=8))), (1, (1, 7, vib)),
        (1, (4, 7), (3, 5), (2, 5)), (.5, (2, 7)), (.5, (1, 5, up)), (2, (2, 8, vib))]),
    phrase('Copper Wire', 118, 'drive', [
        (.5, (6, 5), (5, 7)), (.5, (6, 5, mute)), (.5, (6, 5, mute)), (.5, (5, 5, up)),
        (1, (5, 7, dict(slide_to=9))), (.5, (4, 7)), (.5, (4, 9, up)),
        (.5, (5, 7)), (.5, (5, 7, mute)), (.5, (6, 8)), (.5, (6, 5, up)), (2, (5, 7, vib))]),
    phrase('Open Skies', 94, 'glass', [
        (.5, (4, 7)), (.5, (3, 6)), (.5, (2, 5)), (.5, (1, 5, up)),
        (1, (2, 7)), (1, (1, 7, up)), (.5, (4, 9)), (.5, (3, 7)), (.5, (2, 7)), (.5, (1, 7)),
        (2, (4, 7), (3, 6), (2, 5))]),
    phrase('Half Light', 65, 'ambient', [
        (.5, (2, 5)), (.5, (2, 7, hammer)), (.5, (2, 5, pull)), (.5, (3, 7)),
        (2, (3, 6, vib)), (.5, (1, 5)), (.5, (1, 7, hammer)), (1, (1, 9, hammer)), (2, (1, 7, vib))]),
    phrase('Sixteenth Street', 132, 'dry', [
        (.5, (3, 5)), (.5, (3, 7, up)), (.5, (2, 5)), (.5, (2, 8, up)),
        (.5, (1, 5)), (.5, (1, 8, up)), (.5, (1, 5)), (.5, (2, 8, up)),
        (.5, (2, 5)), (.5, (3, 7, up)), (.5, (3, 5)), (.5, (4, 7, up)),
        (.5, (4, 5)), (.5, (4, 7, up)), (1, (3, 5))]),
]

if __name__ == '__main__':
    output = ROOT / 'studio/studies'
    output.mkdir(exist_ok=True)
    for score in studies:
        slug = score['title'].lower().replace(' ', '-')
        performance = audited_render(score)
        print(slug, performance['lesson']['checks'], flush=True)
        # Keep only playback data. Never bundle a source video or a private lesson.
        data = {k: performance[k] for k in ('mode', 'lesson', 'sound', 'replay')}
        (output / (slug+'.json')).write_text(json.dumps(data, allow_nan=False, separators=(',', ':'))+'\n')
