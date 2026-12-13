"""Data-only exports for the web player. Compatible with CPython and Pyodide."""
import json
from itertools import groupby
from planner import plan, validate, Invalid

# A budget for a single simulation / private record. A 30 s selection may
# contain multiple records. Always choose boundaries between complete attacks.
PART_NOTES = 360
PART_BYTES = 390000


def render_sections(body, render, duration=None, keywords=()):
    """Render a score once per local piece. Never ask the model for another pass."""
    validate(body)
    notes=sorted(body['notes'],key=lambda n:n['time'])
    end=max(n['time']+n['duration'] for n in notes)
    total=round(min(30,max(end,duration if duration is not None else end+.22))*1000)
    groups=[(t,list(g)) for t,g in groupby(notes,lambda n:round(n['time']*1000))]
    parts=[];lengths=[]

    def split(rows,start,stop):
        count=sum(len(g) for t,g in rows)
        if count<=PART_NOTES:
            local=[]
            for t,grip in rows:
                for n in grip:
                    # At continuous fast strums the final chord can ring into
                    # the next attack. Retain the minimum playable note length.
                    minimum=.08 if len(grip)>1 else .03
                    length=min(n['duration'],max(minimum,(stop-t)/1000))
                    local.append(dict(n,time=(t-start)/1000,duration=round(length,3)))
            whole=start==0 and stop==total
            piece=body if whole else dict(body,notes=local)
            result=render(piece,start/1000,stop/1000,duration if whole else (stop-start)/1000)
            packet={'format':'dexguitar-lesson-v1','keywords':list(keywords),'result':result}
            size=len(json.dumps(packet,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode())
            if size<=PART_BYTES and len(result.get('replay',''))<=340000:
                lengths.append(stop-start)
                parts.append(packet)
                return

        # Balance by individual notes, not attack count. Prefer a nearby
        # release, never split a chord or start on a legato continuation.
        choices=[];used=0;release=start
        for i,(t,grip) in enumerate(rows):
            if i and grip[0].get('technique','pick') in ('pick','mute'):
                gap=t-release
                cut=t-min(100,max(0,gap//2))
                imbalance=abs(2*used-count)/count
                choices.append((imbalance+(0 if gap>=0 else .22)-min(max(gap,0),200)/2000,cut,i))
            used+=len(grip)
            release=max(release,t+max(round(n['duration']*1000) for n in grip))
        if not choices:raise Invalid('Cannot separate this connected phrase without losing a technique.')
        _,cut,index=min(choices)
        split(rows[:index],start,cut)
        split(rows[index:],cut,stop)

    split(groups,0,total)
    if len(parts)==1:return parts[0]['result']
    return {'format':'dexguitar-sections-v1','totalMs':total,'lengths':lengths,'parts':parts}


def browser_render(body):
    def render(piece,start,stop,length):
        score=plan(piece)
        if length is not None:
            score['sourceClip']['durationSeconds']=max(length,max(e['end'] for e in score['events']))
        return portable_lesson(piece,score)
    return render_sections(body,render)

PRESETS = {"glass":[8,72,75,19,66],"drive":[58,52,7,19,22],
           "ambient":[12,62,59,61,72],"dry":[0,0,0,0,0]}


def lesson_data(score, checks=None):
    events = []
    for e in score["events"]:
        item = {k:e[k] for k in ("string","fret","finger","midi","end","technique")}
        if 'pluck' in e:
            if e.get('thumbPick'):item['thumbPick']=True
            item.update(rightHand=e['rightHand'],motion=e['motion'],pluck=e['pluck'])
        item.update(time=round(e["time"]+e["rakeOffset"],4), onset=e["time"],
                    stroke={1:"up",-1:"down",0:None}[e["stroke"]], vibrato=bool(e.get("vibrato")))
        if "bend" in e:item.update(bend=e["bendAmount"],bend_type=e["bendType"])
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
                           muted=e["muted"],pick=bool(e["stroke"]) and e.get("pluck","pick")=="pick",stroke=e["stroke"],
                           **({"pluck":e["pluck"]} if "pluck" in e else {}),
                           **({"bend":e["bend"]} if "bend" in e else {}),
                           deflection=c[3] if c else 0,glide=e["technique"]=="slide"))
    tone=score["tone"]
    sound=dict(length=lesson["duration"],bpm=score["bpm"],events=events,pickup=1,
               fx=dict(off=tone=="dry",params=PRESETS[tone]))
    if 'instrument' in score:sound['instrument']=score['instrument']
    return {"score":body,"lesson":lesson,"sound":sound,"mode":"mujoco" if impact else "browser"}
