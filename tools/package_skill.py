"""Create a portable Skill and a desktop installer with an explicit asset manifest."""
from pathlib import Path
import json
import zipfile

ROOT=Path(__file__).resolve().parents[1]
SKILL=ROOT/"skills/dexguitar"
FILES=["SKILL.md","agents/openai.yaml","references/input.md","scripts/dexguitar.py",
       "scripts/studio.py","scripts/connector.py","scripts/handoff.py","assets/player.html","assets/three.js","assets/demo.json"]
out=ROOT/'out'
out.mkdir(exist_ok=True)
core=ROOT/'core'
engine=['practice.json','inspection.py','planner.py','lesson.py','service.py','engine/bake.py','engine/replay_data.py','engine/right_hand.py','engine/fit.py','engine/model.py']
engine += [str(p.relative_to(core)) for p in sorted((core/'engine/shadow_hand').rglob('*'))
           if p.suffix in ('.obj','.xml','.md') or p.name=='LICENSE']
for setup in (False,True):
    name='DexGuitar-Setup' if setup else 'dexguitar'
    prefix='DexGuitar-Setup/' if setup else ''
    with zipfile.ZipFile(out/(name+'.zip'),'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as bundle:
        version=json.loads((ROOT/'package.json').read_text())['version'].removesuffix('.0')
        bundle.writestr(prefix+'dexguitar/VERSION',version+'\n')
        def add(f,path):
            if not f.is_file() or f.resolve()!=f:raise SystemExit(f'Bad package member: {path}')
            bundle.write(f,prefix+path)
        for path in FILES:add(SKILL/path,'dexguitar/'+path)
        add(ROOT/'dist/player/performance.html','dexguitar/assets/performance.html')
        for path in ['LICENSE','THIRD_PARTY.md']:add(ROOT/path,'dexguitar/'+path)
        for path in engine:add(core/path,'dexguitar/scripts/core/'+path)
        deps=(core/'requirements.txt').read_text().splitlines()
        bundle.writestr(prefix+'dexguitar/scripts/core/requirements.txt','\n'.join(d for d in deps if not d.startswith('gunicorn'))+'\n')
        if setup:
            for path in ['Install.command','Install.cmd','install.py','README.md']:add(ROOT/'desktop'/path,path)
    print(out/(name+'.zip'))
