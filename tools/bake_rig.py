"""Rebuild the static rig when updating the Shadow Hand model or MuJoCo."""
from pathlib import Path
import json, os, subprocess, sys, tempfile
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'core'))
from planner import plan
with tempfile.TemporaryDirectory() as wd:
    score=plan({'notes':[{'time':.1,'duration':.4,'string':2,'fret':8}]})
    Path(wd,'score.json').write_text(json.dumps(score))
    subprocess.run([sys.executable,ROOT/'core/engine/bake.py'],cwd=wd,check=True,
                   env=dict(os.environ,DG_WORK=wd,DG_BUILD_RIG=str(ROOT/'skills/dexguitar/assets/stage')))
