"""Convert a private DexGuitar v0 performance into an event-only v1 score."""
import json
import sys
from pathlib import Path

def convert(source,title="Practice take"):
    if source.get("tuningMidiString1To6") != [64,59,55,50,45,40]:
        raise ValueError("Standard tuning required")
    result={"title":title[:80],"bpm":int(source["bpm"]),"tone":"glass","notes":[]}
    for e in source["events"]:
        technique="mute" if e.get("muted") else "slide" if e.get("slide") else {
            "Pull-off":"pull","Hammer-on":"hammer"}.get(e.get("technique"),"pick")
        result["notes"].append(dict(time=e["time"],duration=round(e["end"]-e["time"],4),
            string=e["string"],fret=e["fret"],finger=e["finger"],vibrato=bool(e.get("vibrato")),
            technique=technique,stroke="up" if e["stroke"]==1 else "down"))
    return result

if __name__=="__main__":
    src=json.loads(Path(sys.argv[1]).read_bytes())
    Path(sys.argv[2]).write_text(json.dumps(convert(src,sys.argv[3] if len(sys.argv)>3 else "Practice take"),ensure_ascii=False,indent=2)+"\n")
