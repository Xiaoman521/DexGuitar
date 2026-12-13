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
# String, fret, finger. The roots of the three voicings are C, D and G.
GRIPS = [
    ('Cmaj7', [(4, 10, 4), (3, 9, 3), (2, 8, 2), (1, 7, 1)]),
    ('Dm', [(3, 7, 3), (2, 6, 2), (1, 5, 1)]),
    ('G', [(4, 9, 3), (3, 7, 1), (2, 8, 2)]),
]


def bake():
    from fit import Hand, compile_scene, left_fit, raw_pose, slot, ys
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

    chords = []
    for label, grip in GRIPS:
        targets = anchors(min(f for _,f,_ in grip),grip)
        pose, aim, points, cost = left_fit(hand, targets)
        pressed = [k-1 for s,f,k in grip]
        error = np.linalg.norm(points[0][pressed]-aim[pressed],axis=1).max()
        if error>1: raise ValueError(f'Unexpected fingertip error for {label}')
        down = frame(pose)
        for i in pressed: targets[i][2] = 11 + i*.6
        hover = left_fit(hand, targets, pose)[0]
        dots = [[round(slot(f),3),round(ys(s,slot(f)),3),k] for s,f,k in grip]
        chords.append(dict(name=label, grip=grip, dots=dots, down=down, up=frame(hover)))
        print(f'{label} · maximum target error {error:.2f} mm')
    return {'bones':bones, 'mirror':reverse, 'chords':chords}


if __name__=='__main__':
    with TemporaryDirectory() as tmp:
        os.environ['DG_WORK']=tmp
        Path(tmp,'score.json').write_text('{"events":[],"sourceClip":{"durationSeconds":15}}')
        result=bake()
    (ROOT/'studio/poses.json').write_text(json.dumps(result,separators=(',',':'))+'\n')
