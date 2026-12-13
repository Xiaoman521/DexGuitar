"""Bake the login demo's Shadow Hand joint rotations. No user recordings are used."""
import json
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET
import numpy as np
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / 'core/engine'
sys.path[:0] = [str(ENGINE), str(ENGINE.parent)]
# An A minor study. Time is in eighth notes, two bars per technique.
# Each hand shape lists the strings under index through little finger, one
# fret per finger starting at "base". Zero means lifted. Only the indicated
# fingers sound, so a lower fret can stay planted through a hammer or pull.
BPM = 128
BARS = [
    # E–F–G ornament over A, then an answer on the high E string.
    [
        (0, 5, [2, 0, 4, 0], [3, 1]),
        (1, 5, [2, 2, 4, 0], [2]),
        (2, 5, [2, 2, 0, 2], [4]),
        (2.75, 5, [2, 2, 0, 0], [2]),
        (3.5, 5, [2, 0, 0, 0], [1]),
        (4.5, 5, [0, 0, 5, 0], [3]),
        (5.5, 5, [1, 0, 5, 0], [1]),
        (6.5, 5, [1, 0, 0, 1], [4]),
        (7.25, 5, [1, 0, 0, 0], [1]),
    ],
    [
        (0, 5, [3, 0, 0, 6], [4, 1]),
        (1, 5, [3, 0, 3, 6], [3]),
        (1.75, 5, [3, 0, 0, 0], [1]),
        (2.5, 5, [0, 0, 4, 0], [3]),
        (3.5, 5, [4, 0, 0, 0], [1]),
        (4.5, 5, [4, 0, 4, 0], [3]),
        (5.5, 5, [0, 0, 0, 2], [4]),
        (6.5, 5, [2, 2, 0, 0], [2]),
        (7.25, 5, [2, 0, 0, 0], [1]),
    ],
    # Climb in two shifts, first on G and then on the high E.
    [
        (0, 5, [0, 0, 3, 0], [3]),
        (1.5, 7, [0, 0, 3, 0], [3]),
        (2.5, 7, [0, 2, 3, 0], [2]),
        (3.5, 7, [0, 2, 0, 2], [4]),
        (4.25, 7, [0, 2, 0, 0], [2]),
        (5, 7, [0, 1, 0, 0], [2]),
        (6.5, 11, [0, 1, 0, 0], [2]),
        (7.25, 11, [0, 1, 0, 3], [4]),
    ],
    [
        (0, 11, [0, 1, 1, 0], [3]),
        (1, 11, [0, 1, 0, 0], [2]),
        (2.75, 7, [0, 1, 0, 0], [2]),
        (3.75, 7, [0, 0, 0, 2], [4]),
        (4.75, 7, [0, 0, 3, 0], [3]),
        (6, 5, [0, 0, 3, 0], [3]),
        (7, 5, [3, 0, 0, 0], [1]),
    ],
    # Bass and melody alternate across the neck, resolving into the first pinch.
    [
        (0, 5, [6, 0, 0, 2], [1, 4]),
        (1, 5, [6, 0, 4, 0], [3]),
        (2, 5, [6, 2, 4, 0], [2]),
        (3, 5, [1, 2, 0, 0], [1]),
        (4, 5, [1, 0, 5, 0], [3]),
        (5.25, 5, [0, 0, 5, 1], [4]),
        (6, 5, [0, 2, 5, 0], [2]),
        (7, 5, [3, 0, 0, 0], [1]),
    ],
    [
        (0, 5, [5, 0, 0, 1], [1, 4]),
        (1, 5, [5, 0, 3, 0], [3]),
        (2, 5, [5, 2, 3, 0], [2]),
        (3, 5, [1, 2, 0, 0], [1]),
        (4, 5, [0, 0, 5, 0], [3]),
        (5, 5, [0, 0, 5, 2], [4]),
        (5.75, 5, [0, 2, 0, 0], [2]),
        (6.5, 5, [3, 0, 0, 0], [1]),
        (7.25, 5, [3, 0, 3, 0], [3]),
    ],
]


def bake():
    from fit import Hand, compile_scene, left_fit, raw_pose, slot
    from planner import anchors
    m = compile_scene()
    hand = Hand(m, 'left')
    d = hand.d
    source = ET.parse(ENGINE / 'shadow_hand/left_hand.xml')
    reverse = [Path(x.get('file')).stem for x in source.findall('asset/mesh')
               if x.get('scale', '').startswith('-')]
    # Pivot around the palm during a shift. The wrist stays locked in this exercise.
    names = ['lh_palm', 'lh_wrist', 'lh_forearm']
    names.extend(m.body(i).name for i in range(m.nbody)
                 if m.body(i).name.startswith('lh_') and m.body(i).name not in names)
    ids = [m.body(key).id for key in names]
    bones = []
    for n, (key, i) in enumerate(zip(names, ids)):
        parent = -1 if n == 0 else 0 if n < 3 else ids.index(m.body_parentid[i])
        assert parent < n
        item = dict(name=key[3:], parent=parent, meshes=[])
        for g in source.findall(f".//body[@name='{key}']/geom[@class='plastic_visual']"):
            offset = [float(f) * 1000 for f in g.get('pos','0 0 0').split()]
            item['meshes'].append([g.get('mesh'), offset])
        bones.append(item)

    def frame(pose):
        hand.set(*raw_pose(hand, pose))
        rotations = []
        for n, i in enumerate(ids):
            pos, matrix = d.xpos[i], d.xmat[i].reshape(3,3)
            if n:
                p = ids[bones[n]['parent']]
                inv = d.xmat[p].reshape(3,3).T
                pos, matrix = inv @ (pos-d.xpos[p]), inv @ matrix
                xyz = (1000*pos).round(4).tolist()
                if 'offset' in bones[n]:
                    assert np.allclose(bones[n]['offset'], xyz, atol=0.0002)
                bones[n]['offset'] = xyz
            rotations.append(Rotation.from_matrix(matrix).as_quat().round(7).tolist())
        return {'palm': (1000*d.xpos[hand.base]).round(4).tolist(), 'rotations': rotations}

    # Pre-position free fingers above the next string. Keep the wrist near
    # the middle strings so the hand does not rock with each alternating bass.
    score = [(bar * 8 + beat, base, strings, pluck)
             for bar, notes in enumerate(BARS) for beat, base, strings, pluck in notes]
    frames = []
    poses = []
    for index, (beat, base, strings, pluck) in enumerate(score):
        grip = [(string, base + i, i + 1) for i, string in enumerate(strings) if string]
        targets = anchors(base, grip)
        for i, string in enumerate(strings):
            if not string:
                ahead = [score[(index + j) % len(score)][2][i] for j in range(1, 4)]
                target = next((s for s in ahead if s), 3)
                targets[i][1] = (target + 2) / 2
                targets[i][2] = 15 if ahead[0] else 18
        pose, aim, points, _ = left_fit(hand, targets, poses[-1] if poses else None)
        pressed = [finger - 1 for _, _, finger in grip]
        error = np.linalg.norm(points[0][pressed] - aim[pressed], axis=1).max()
        if error > 1:
            raise ValueError(f'Unexpected fingertip error at {beat}: {error} mm')
        poses.append(pose)
        frames.append(dict(beat=beat, base=base, strings=strings, pluck=pluck, **frame(pose)))

    # Interrupt contact to cross strings, including at the loop boundary.
    # On a slide the fretting finger stays down for the entire shift.
    for index, end in enumerate(frames):
        start = frames[index - 1]
        pairs = list(zip(start['strings'], end['strings']))
        crossing = any(a and b and a != b for a, b in pairs)
        pulls = {high - 1 for high in start['pluck'] for low in end['pluck']
                 if low < high and pairs[high - 1][1] == 0
                 and pairs[low - 1] == (start['strings'][high - 1],) * 2}
        if not crossing and not pulls:
            continue
        targets = anchors(start['base'], [])
        for i, (a, b) in enumerate(pairs):
            if i in pulls:
                # A pull-off catches the string towards the treble edge before lifting.
                targets[i][1:3] = [a - .72, 1.6]
            elif a and a == b:
                targets[i][1:3] = [a, 0]
            else:
                targets[i][1:3] = [((a or 2) + (b or 2)) / 2, 9 if a or b else 16]
        transit = left_fit(hand, targets, poses[index - 1])[0]
        start['via'] = frame(transit)

    # Smooth the camera independently of the fast shifts, leaving the travel
    # of the slide visible against the frets.
    length = len(BARS) * 8
    times = [f['beat'] for f in frames]
    centers = [slot(f['base'] + 1.5) for f in frames]
    for f in frames:
        nearby = np.linspace(f['beat'] - 3, f['beat'] + 3, 25)
        positions = np.interp(nearby, times, centers, period=length)
        f['focus'] = round(float(np.average(positions, weights=np.hanning(len(nearby)))), 3)
    return dict(bones=bones, mirror=reverse, frames=frames, bpm=BPM, length=length)


if __name__=='__main__':
    with TemporaryDirectory() as tmp:
        os.environ['DG_WORK']=tmp
        Path(tmp,'score.json').write_text('{"events":[],"sourceClip":{"durationSeconds":15}}')
        result=bake()
    (ROOT/'studio/poses.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
