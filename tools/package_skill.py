"""Create the portable public ZIP from an explicit set of files."""
from pathlib import Path
import zipfile

ROOT=Path(__file__).resolve().parents[1]
SKILL=ROOT/"skills/dexguitar"
FILES=["SKILL.md","agents/openai.yaml","references/input.md","scripts/dexguitar.py",
       "assets/player.html","assets/three.js","assets/demo.json"]
out=ROOT/"out/dexguitar.zip"
out.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(out,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as bundle:
    bundle.write(ROOT/"LICENSE","dexguitar/LICENSE")
    for name in FILES:
        f=SKILL/name
        if not f.is_file() or f.resolve()!=f:
            raise SystemExit(f"Bad package member: {name}")
        bundle.write(f,"dexguitar/"+name)
print(out)
