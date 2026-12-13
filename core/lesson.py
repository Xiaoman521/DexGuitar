"""Data-only exports for the web player. Compatible with CPython and Pyodide."""
from planner import plan

PRESETS = {"glass":[8,72,75,19,66],"drive":[58,52,7,19,22],
           "ambient":[12,62,59,61,72],"dry":[0,0,0,0,0]}


def lesson_data(score, checks=None):
    events = []
    for e in score["events"]:
        item = {k:e[k] for k in ("string","fret","finger","midi","end","technique")}
        item.update(time=round(e["time"]+e["rakeOffset"],4), onset=e["time"],
                    stroke={1:"up",-1:"down",0:None}[e["stroke"]], vibrato=bool(e.get("vibrato")))
        if e["technique"]=="slide":
            events[-1].update(slide_to=e["fret"],slide_start=e["slide"][0][0],slide_end=e["time"])
        elif "slide" in e:
            item.update(slide_to=e["slide"][-1][1],slide_start=e["slide"][0][0],
                        slide_end=e["slide"][-1][0])
        events.append(item)
    doc = {k:score[k] for k in ("title","bpm","tone")}
    if 'instrument' in score:doc['instrument']=score['instrument']
    doc.update(duration=score["sourceClip"]["durationSeconds"],events=events,checks=checks)
    return doc


def portable_lesson(body, score=None, impact=None):
    """Store the exact audio control events. No video, mesh or raw joint trajectory."""
    if score is None:
        score=plan(body)
    hits=impact["attacks"] if impact else {}
    lesson=lesson_data(score,impact["summary"] if impact else None)
    events=[]
    for i,e in enumerate(score["events"]):
        hit=hits.get(str(i),{})
        c=hit.get("contact")
        start=c[2] if c else hit.get("at",e["time"]+e["rakeOffset"])
        events.append(dict(s=e["string"],f=e["fret"],pitch=e["midi"],start=max(0,start),
                           end=e["end"],slide=e.get("slide"),vibrato=e.get("vibrato"),
                           muted=e["muted"],pick=bool(e["stroke"]),stroke=e["stroke"],
                           deflection=c[3] if c else 0,glide=e["technique"]=="slide"))
    tone=score["tone"]
    sound=dict(length=lesson["duration"],bpm=score["bpm"],events=events,pickup=1,
               fx=dict(off=tone=="dry",params=PRESETS[tone]))
    if 'instrument' in score:sound['instrument']=score['instrument']
    return {"score":body,"lesson":lesson,"sound":sound,"mode":"mujoco" if impact else "browser"}
