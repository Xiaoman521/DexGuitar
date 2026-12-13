#!/usr/bin/env python3
"""Build a portable Studio lesson on this device and optionally return it to a waiting tab."""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

SCRIPTS=Path(__file__).resolve().parent
sys.path.insert(0,str(SCRIPTS))
import connector
import dexguitar

CORE=SCRIPTS/'core'
if not (CORE/'service.py').is_file() and len(SCRIPTS.parents)>2:
    CORE=SCRIPTS.parents[2]/'core'
RUNTIME=Path.home()/'.local/share/dexguitar/cpu-v1'
EXECUTABLE=Path('Scripts/python.exe' if os.name=='nt' else 'bin/python')


def tags(raw):
    if not isinstance(raw,list) or len(raw)>10:
        raise ValueError('Supply up to 10 short keywords.')
    out=[]
    for tag in raw:
        if not isinstance(tag,str) or not tag.isprintable() or not 1<=len(tag.strip())<=24 or any(c in tag for c in '@<>/,:，#\n'):
            raise ValueError('Use short, plain keywords without URLs or handles.')
        if tag.strip().casefold() not in [v.casefold() for v in out]:out.append(tag.strip())
    return out


def make_packet(path,only_tags=False):
    if path.suffix.lower()!='.json' or path.stat().st_size>65536:
        raise ValueError('Choose a JSON file up to 64 KiB.')
    raw=json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(raw,dict):raise ValueError('Expected an object.')
    keywords=tags(raw.pop('keywords',[]))
    if only_tags:
        if raw or not keywords:raise ValueError('Return only a keywords array.')
        return {'format':'dexguitar-tags-v1','keywords':keywords}
    # The same allowlist is applied to local and remote score inputs.
    body=json.loads(dexguitar.encode_score(raw))
    if not (CORE/'service.py').exists():raise ValueError('Install the DexGuitar Engine first.')
    sys.path.insert(0,str(CORE))
    from service import render_studio
    result=render_studio(body)
    return {'format':'dexguitar-lesson-v1','keywords':keywords,'result':result}


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('score',type=Path,nargs='?')
    ap.add_argument('--pair',help='Single-use task code supplied by the signed-in Studio tab.')
    ap.add_argument('--out',type=Path,help='New .dglesson file, or .dgtags for a tags-only task')
    ap.add_argument('--keywords-only',action='store_true')
    ap.add_argument('--doctor',action='store_true')
    args=ap.parse_args()
    if args.pair:connector.key_bytes(args.pair)
    if not args.keywords_only:
        bundled=(SCRIPTS/'core/service.py').is_file()
        options=[(CORE/'.venv')/EXECUTABLE,RUNTIME/EXECUTABLE]
        if bundled:options.reverse()
        python=next((p for p in options if p.is_file()),None)
        if python and Path(sys.prefix).resolve()!=python.parent.parent.resolve():
            return subprocess.call([str(python),'-I',str(Path(__file__).resolve()),*sys.argv[1:]])
    if args.doctor:
        import mujoco, scipy
        if not (CORE/'engine/bake.py').exists():raise ValueError('Incomplete engine.')
        print('DexGuitar local CPU ready · MuJoCo',mujoco.__version__,'· SciPy',scipy.__version__)
        return 0
    if not args.score:ap.error('Choose a timed score or keywords JSON.')
    suffix='.dgtags' if args.keywords_only else '.dglesson'
    out=args.out or args.score.with_suffix(suffix)
    if out.suffix.lower()!=suffix or out.exists():raise ValueError(f'Choose a new {suffix} file.')
    packet=make_packet(args.score,args.keywords_only)
    payload=json.dumps(packet,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
    if len(payload)>400000:raise ValueError('Split the phrase and retry.')
    out.parent.mkdir(parents=True,exist_ok=True)
    with out.open('xb') as f:f.write(payload)
    print('Local result:',out.resolve(),flush=True)
    if 'result' in packet:
        c=packet['result']['lesson']['checks']
        print(f"Contacts matched: {c['fretted']}/{c['targets']} fretted · {c['releases']}/{c['strokes']} picked",flush=True)
    if args.pair:
        print('Return to the original DexGuitar tab within 3 minutes.',flush=True)
        try:sent=connector.deliver(args.pair,payload)
        except OSError:sent=False
        print('Delivered locally. Check Studio for cloud save status.' if sent else
              'No delivery. Import the local result in Studio.')
    return 0


if __name__=='__main__':
    try:sys.exit(main())
    except ImportError:sys.exit('Run the DexGuitar Engine installer or core/ops/setup.sh before rendering.')
    except (OSError,ValueError,KeyError,TypeError,RecursionError,subprocess.SubprocessError) as err:
        sys.exit('DexGuitar · '+str(err))
