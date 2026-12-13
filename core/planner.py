"""Finite, bounded guitar search. Inputs are observations, never paths or meshes."""
from itertools import groupby, product, permutations
import math

OPEN = (64,59,55,50,45,40)
TONES = ("glass","dry","drive","ambient")
FIELDS = {"time","duration","midi","string","fret","finger","slide_to","vibrato","stroke","technique","spread","bend","bend_type"}
BENDS = ("bend","release","prebend","prebend_release")
RIGHT_FIELDS = {'rightHand':('pick','fingerstyle','hybrid'),'pluck':('pick','p','i','m','a','c'),
                'motion':('single','pinch','roll','strum'),'thumbPick':(True,)}
FIELDS.update(RIGHT_FIELDS)
PLUCKERS = {'fingerstyle':('p','i','m','a','c'),'hybrid':('pick','m','a','c'),
            'pick':('pick',),'thumb_pick':('pick','i','m','a','c')}


class Invalid(ValueError):
    pass


def check(cond, msg):
    if not cond:
        raise Invalid(msg)


def number(v,lo,hi,field,whole=False):
    check(type(v) in (int,float) and lo<=v<=hi and (not whole or type(v) is int),
          f"{field} must be {'an integer' if whole else 'a number'} in [{lo},{hi}]")
    return v


def validate(body):
    check(type(body) is dict and not set(body)-{"notes","bpm","tone","title","instrument"}, "Use only notes, bpm, tone, instrument and title")
    instrument=body.get("instrument","electric")
    check(instrument in ("acoustic","electric"),"Unknown guitar type")
    title=body.get('title','Practice session')
    check(type(title) is str and 0<len(title.strip()) and len(title)<=80 and title.isprintable(), 'Invalid title')
    bpm=number(body.get('bpm',85),35,210,'bpm',True)
    tone=body.get('tone','dry' if instrument=='acoustic' else 'glass')
    check(tone in TONES,'Unknown tone')
    raw=body.get("notes")
    # Duration, attack spacing and the number of strings bound a playable
    # phrase. The simulation budget applies to chunks, not the user's score.
    check(type(raw) is list and raw,"Supply at least one note")
    notes=[]
    for i,row in enumerate(raw):
        msg=f"note {i+1}"
        check(type(row) is dict and not set(row)-FIELDS, msg+' has unsupported fields')
        t=round(number(row.get('time'),0,30,'time'),3)
        d=round(number(row.get('duration'),.03,6,'duration'),3)
        check(t+d<=30.00001,"Use a clip of at most 30 s")
        s,f,k=row.get('string'),row.get('fret'),row.get('finger')
        if s is not None:number(s,1,6,'string',True)
        if f is not None:number(f,0,22,'fret',True)
        if k is not None:number(k,0,4,'finger',True)
        p=row.get('midi')
        if p is None:
            check(s is not None and f is not None,msg+" requires midi or string and fret")
            p=OPEN[s-1]+f
        number(p,40,86,'midi',True)
        to=row.get('slide_to')
        if to is not None:
            number(to,1,22,'slide_to',True)
            check(s is not None and d>=.2, msg+' slide requires string and at least 0.20 s')
        vib=row.get('vibrato',False)
        check(type(vib) is bool,'vibrato must be boolean')
        stroke=row.get('stroke','down')
        check(stroke in ('down','up'),'Use down or up')
        tech=row.get('technique','pick')
        check(tech in ('pick','hammer','pull','mute','slide'),'Unsupported technique')
        if tech=='mute':
            check(s and f is not None and not k and not to and not vib,msg+' mute needs string and fret without finger')
        if tech=='slide':
            check(not to,msg+' use one slide format at a time')
        # A bend raises the fretted pitch in half steps. midi, string and fret
        # always describe the unbent note.
        bend=row.get('bend');kind=row.get('bend_type')
        if bend is not None:
            check(type(bend) in (int,float) and .5<=bend<=4 and float(bend*2).is_integer(),msg+' bend must be 0.5 to 4 semitones in half steps')
            check(tech in ('pick','hammer','pull') and not to and f!=0 and d>=.1,msg+' bend needs a fretted note of at least 0.10 s without slide or mute')
            check(kind in (None,)+BENDS,msg+' unknown bend_type')
        else:
            check(kind is None,msg+' bend_type requires bend')
        rh={key:row[key] for key in RIGHT_FIELDS if key in row}
        if 'thumbPick' in rh:check(rh['thumbPick'] is True,msg+' invalid thumb pick')
        for key,value in rh.items():check(value in RIGHT_FIELDS[key],msg+' invalid '+key)
        check(tech in ('pick','mute') or not rh,msg+' legato has no right hand attack')
        spread=number(row['spread'],.005,.25,'spread') if 'spread' in row else None
        if spread:check(row.get('motion') in ('strum','roll'),msg+' spread requires a roll or strum')
        notes.append(dict(spread=spread,rh=rh,directed='stroke' in row,time=t,end=round(t+d,3),midi=p,s=s,f=f,k=k,to=to,vib=vib,
                          stroke=-1 if stroke=='down' else 1,tech=tech,bend=bend,kind=kind or 'bend'))
    groups=[list(g) for _,g in groupby(sorted(notes,key=lambda e:e['time']),lambda e:e['time'])]
    prev=-1
    for group in groups:
        n=group[0]
        if len(group)>4:
            sweep=all(x['rh'].get('motion')=='strum' for x in group)
            check((instrument=='acoustic' or sweep) and len(group)<=6 and all(x['s'] for x in group),
                  'Specify each string and use strum for a five or six string electric chord.')
            check(len({x['s'] for x in group})==len(group),'Use different strings for a chord.')
        check(n['time']-prev>=.05999,'Separate attacks by at least 60 ms or use the same time for a chord')
        check(len({x['stroke'] for x in group})==1,'Use one stroke direction per chord')
        if len(group)>1:
            check(all(x['end']-x['time']>=.07999 for x in group),'Chord durations must be at least 80 ms')
            check(n['tech'] in ('pick','mute') and all(x['to'] is None and x['tech']==n['tech'] for x in group),'Choose a picked or muted chord')
        if n['tech'] not in ('pick','mute'):check(prev>=0,'Begin with a picked note')
        prev=n['time']
    return title,bpm,tone,groups


def shapes(group,acoustic=False):
    layers=[]
    for n in group:
        options=[]
        for s,tune in enumerate(OPEN,1):
            f=n['midi']-tune
            if n['s'] not in (None,s) or n['f'] not in (None,f) or not 0<=f<=22:continue
            if n['to'] is not None and (not f or f==n['to']):continue
            if n['bend'] and not f:continue
            for k in (range(1,5) if f and n['tech']!='mute' else (0,)):
                if n['k'] in (None,k):options.append((s,f,k))
        layers.append(options)
    # A single finger may cover several adjacent strings at the same fret.
    found=[]
    for grip in product(*layers):
        if len(set(s for s,f,k in grip))!=len(grip):continue
        fretted=[x for x in grip if x[2]]
        if any((f!=g and (f-g)*(k-h)<=0) for s,f,k in fretted for t,g,h in fretted):continue
        if any( min(others)<s<max(others) and f<bar
                for _,bar,i in fretted for others in [[x for x,y,z in fretted if z==i]]
                for s,f,k in grip):continue
        fret=[f for _,f,k in fretted] or [1]
        if max(fret)-min(fret)>5:continue
        bases=[f-k+1 for s,f,k in fretted] or [grip[0][1] or 1]
        base=max(1,round(sum(bases)/len(bases)))
        outbase=base+(group[0]['to']-grip[0][1] if group[0]['to'] else 0)
        barre=len(fretted)-len(set(k for s,f,k in fretted))
        cost=sum(abs(a-base) for a in bases)*.68+.17*(max(fret)-min(fret))+.65*barre
        cost+=sum(.12*(k==4)+.04*(k==3) for s,f,k in fretted)+base*.019
        if acoustic:
            # Prefer resonant open voicings on ambiguous pitches. Never
            # manufacture a new string or fret when a position was observed.
            cost+=sum(.15*max(0,f-12)+.07*max(0,f-5)-.48*(f==0) for s,f,k in grip)
        found.append((cost,base,max(1,outbase),grip))
    check(found, f"No compatible hand shape at {group[0]['time']} s. Check tuning and hints.")
    return sorted(found)[:64]


def choose(groups,acoustic=False):
    # Layered shortest path over candidate hand positions. Preserve explicit observations.
    frontier=[(0.,None,())]
    for i,g in enumerate(groups):
        next_layer=[]
        for cost,base,out,grip in shapes(g,acoustic):
            best=None
            for score,last,path in frontier:
                total=score+cost
                if last is not None:
                    _,_,old,prev=last
                    dt=g[0]['time']-groups[i-1][0]['time']
                    total+=abs(base-old)*min(1.8,.46/dt)
                    if len(grip)==len(prev)==1:
                        s,f,k=grip[0];ps,pf,pk=prev[0]
                        pf=groups[i-1][0]['to'] or pf
                        total+=abs(s-ps)*.31+.31*(k==pk and (s,f)!=(ps,pf))
                        if g[0]['tech']=='slide':
                            if s!=ps or not k or k!=pk or f==pf: continue
                        if g[0]['tech'] in ('hammer','pull'):
                            if groups[i-1][0]['tech']=='mute':continue
                            direction=1 if g[0]['tech']=='hammer' else -1
                            if s!=ps or (f-pf)*direction<=0 or (k-pk)*direction<=0:continue
                    elif g[0]['tech'] not in ('pick','mute'):continue
                if best is None or total<best[0]:best=(total,path)
            if best:
                item=(cost,base,out,grip)
                next_layer.append((best[0],item,best[1]+(item,)))
        check(next_layer,f"Incompatible legato at {g[0]['time']} s")
        frontier=next_layer
    return min(frontier,key=lambda row:row[0])[2]


def anchors(base,grip):
    target=next((s for s,f,k in grip if k),3)
    hand=[[max(1,min(22,base+i)),max(1,min(6,target+1-i)),7+i*.45,0] for i in range(4)]
    for k in range(1,5):
        pressed=[(s,f) for s,f,i in grip if i==k]
        if pressed:
            hand[k-1]=[pressed[0][1],max(s for s,f in pressed),0,max(s for s,f in pressed)-min(s for s,f in pressed)]
    for j,(f,s,l,span) in enumerate(hand):
        if span:
            for i in range(j+1,4):
                if hand[i][2]>0:
                    hand[i]=[min(22,f+i-j+.32),max(1,s-i+j),9.0,0]
    return hand+[[max(1,base-.3),6,9,0]]


def right_action(order,previous):
    """Assign effectors after voicing, preserving actual string/finger observations."""
    group=[n for n,_ in order]
    if group[0]['tech'] not in ('pick','mute') or not any(n['rh'] for n in group):
        return [{} for _ in order]
    def shared(key):
        values={n['rh'][key] for n in group if key in n['rh']}
        check(len(values)<=1,'Use one right hand mode and motion per attack')
        return next(iter(values),None)
    observed=[n['rh'].get('pluck') for n in group]
    given=set(observed)-{None}
    mode=shared('rightHand')
    thumb=shared('thumbPick')
    if not mode:
        if thumb or ('pick' in given and len(given)>1):mode='hybrid'
        elif given=={'pick'}:mode='pick'
        else:mode='fingerstyle'
    check(not thumb or mode=='hybrid','Use a thumb pick with a hybrid grip')
    allowed=PLUCKERS['thumb_pick' if thumb else mode]
    check(given.issubset(allowed),'Incompatible right hand grip and plucking finger')
    motion=shared('motion')
    count=len(order)
    if not motion:
        repeated=len(given)==1 and sum(p is not None for p in observed)>1
        motion='single' if count==1 else 'strum' if count>len(allowed) or repeated else 'pinch'
    check((count==1)==(motion=='single'),'Check the right hand motion and chord size')
    strings=[s for n,(s,_,_) in order]
    if motion=='strum':
        check(len(given)<=1,'Use a single brush for a strum, or roll for independent fingers')
        brush=next(iter(given),'i' if mode=='fingerstyle' else 'pick')
        tools=[brush]*count
    else:
        # A held pick occupies thumb and index. Prefer p on bass, i-m-a
        # across the melody; allow cross-string exceptions seen in the clip.
        candidates=[]
        for tools in permutations(allowed,count):
            if any(o and o!=p for o,p in zip(observed,tools)):continue
            cost=0
            for j,(s,p) in enumerate(zip(strings,tools)):
                rank=allowed.index(p)
                preferred=max(0,4-s)
                if mode=='hybrid' and not thumb:
                    preferred=0 if s>=4 else (2 if s==1 else 1)
                # Favor alternating i/m over crossing the thumb onto a fast
                # repeated melody note. Observed tremolo patterns take priority.
                if (count==1 and previous and previous['string']==s and s<=3
                        and previous.get('rightHand')==mode and group[0]['time']-previous['time']<.32
                        and 'i' in allowed):
                    preferred=allowed.index('m' if previous['pluck']=='i' else 'i')
                cost+=abs(rank-preferred)+3*(p=='c')
                for k in range(j):
                    if (s-strings[k])*(rank-allowed.index(tools[k]))>0:cost+=8
                if count==1 and previous and p in ('i','m','a') and previous['pluck']==p and (
                        group[0]['time']-previous['time']<.32 and previous['string']==s):
                    cost+=2.5
            candidates.append((cost,tools))
        check(candidates,'Use different fingers for a pinch or roll')
        tools=min(candidates,key=lambda x:x[0])[1]
    return [dict(rightHand=mode,motion=motion,pluck=p,**({'thumbPick':True} if thumb else {})) for p in tools]


def bend_curve(t,end,semitones,kind):
    """Cents above the fretted pitch. Times are absolute, like slide and vibrato."""
    cents=round(semitones*100);d=end-t;rise=min(.16,.4*d)
    if kind.startswith('prebend'):
        points=[[t,cents]]
        if kind=='prebend_release':
            hold=t+.35*d;points+=[[hold,cents],[hold+min(rise,.4*d),0]]
    else:
        lift=t+min(.03,.15*d);points=[[t,0],[lift,0],[lift+rise,cents]]
        if kind=='release':
            hold=max(lift+rise,t+.55*d);points+=[[hold,cents],[min(end,hold+min(rise,.35*d)),0]]
    points.append([end,points[-1][1]])
    return [[round(x,4),c] for x,c in points]


def plan(body):
    title,bpm,tone,groups=validate(body)
    acoustic=body.get('instrument')=='acoustic'
    path=choose(groups,acoustic)
    frames={};events=[];previous_pluck=None
    def frame(t,a):frames[round(max(0,t),5)]=a
    for j,(g,(_,base,exitbase,grip)) in enumerate(zip(groups,path)):
        t=g[0]['time']; end=max(x['end'] for x in g)
        next_t=groups[j+1][0]['time'] if j+1<len(groups) else end+.08
        # Use short hold intervals, with a small lead for changing position.
        hold=min(end-.012,next_t-min(.07,(next_t-t)*.35))
        a=anchors(base,grip)
        # For a partial strum, avoid releasing fingers from a chord unnecessarily.
        if j and len(grip)>=2 and len(path[j-1][3])>=2 and g[0]['tech']=='pick':
            prior=path[j-1][3]
            if set(grip).issubset(prior) and t-max(e['end'] for e in groups[j-1])<.25:
                a=anchors(path[j-1][1],prior)
            elif len(grip)==2:
                for s,f,k in grip:
                    if k==1 and (s+1,f,k) in prior:
                        a[0]=[f,s+1,0,1]
                        for ps,pf,pk in prior:
                            if pk>1 and a[pk-1][2]>0 and ps>s and abs(pf-f)<=1:
                                a[pk-1]=[pf,ps,0,0]
        if g[0]['tech']=='mute':
            a[0]=[max(1,base),max(s for s,_,_ in grip),2.2,1]
        if g[0]['tech']=='slide':
            previous=events[-1]
            start=round(previous['time']+.50*(t-previous['time']),4)
            # Hold the first position, then move without a second pick attack.
            pred=frames[max(frames)]
            for key in list(frames):
                if key>start: del frames[key]
            frame(start,pred)
        if g[0]['tech']=='hammer' and path[j-1][3][0][2]:
            ps,pf,pk=path[j-1][3][0]
            a[pk-1]=[groups[j-1][0]['to'] or pf,ps,0,0]
        if j==0:frame(0,a)
        frame(t-.008,a)
        order=sorted(zip(g,grip),key=lambda x:x[0]['stroke']*x[1][0])
        actions=right_action(order,previous_pluck)
        motion=actions[0].get('motion')
        # A pinch is simultaneous. A rolled chord releases each finger
        # separately. Bound sweeps by the next onset and shortest sustain.
        window=min(next_t,min(n['end'] for n in g))-t-.01
        spans={n['spread'] for n in g if n['spread']}
        check(len(spans)<=1,'Use one spread per roll or strum')
        gaps=max(1,len(order)-1)
        span=next(iter(spans),gaps*(.026 if motion=='roll' else .014))
        spacing=0 if motion=='pinch' else min(span,window)/gaps
        for i,(n,(s,f,k)) in enumerate(order):
            # An active string's earlier note ends on re-attack.
            for e in reversed(events):
                if e['string']==s:
                    e['end']=min(e['end'],t)
                    break
            ev=dict(time=t,end=n['end'],string=s,fret=f,finger=k,midi=n['midi'],
                    technique=n['tech'],stroke=n['stroke'] if n['tech'] in ('pick','mute') else 0,
                    rakeOffset=round(i*spacing,4),muted=n['tech']=='mute',**actions[i])
            if actions[i]:
                previous_pluck=ev
                if motion!='strum' and ev['pluck']!='pick' and not (motion=='single' and n['directed']):
                    ev['stroke']=-1 if ev['pluck']=='p' else 1
            vibstart=t
            if n['tech']=='slide':
                check(not previous.get('bend'),'A slide cannot continue a bent note')
                ev['slide']=[[start,previous.get('slide',[[0,previous['fret']]])[-1][1]],[t,f]]
            if n['to'] is not None:
                check(next_t>=n['end']-.0001,"Finish the slide before the next attack")
                start=round(t+.16*(end-t),4)
                arrival=round(t+.66*(end-t),4)
                ev['slide']=[[start,f],[arrival,n['to']]]
                frame(start,a);a=anchors(exitbase,[(s,n['to'],k)])
                frame(arrival,a)
                vibstart=arrival
            if n['bend']:
                ev.update(bend=bend_curve(t,n['end'],n['bend'],n['kind']),bendAmount=n['bend'],bendType=n['kind'])
                # Vibrato on a held bend starts at the top of the bend.
                if n['kind'] in ('bend','prebend'):vibstart=ev['bend'][-2][0]
            if n['vib']:
                count=max(1,math.ceil((n['end']-vibstart)*32))
                ev['vibrato']=[[round(vibstart+x*(n['end']-vibstart)/count,5),
                               round(14*math.sin(33*x*(n['end']-vibstart)/count),2)] for x in range(count+1)]
            events.append(ev)
        frame(hold,a)
        if next_t-end>.20:
            relaxed=[[f,s,6+i*.3,0] for i,(f,s,_,_) in enumerate(a[:4])]+a[4:]
            frame(end+.06,relaxed);frame(next_t-.085,relaxed)
    length=round(max(e['end'] for e in events)+.22,3)
    frame(length,frames[max(frames)])
    return dict(title=title,bpm=bpm,tone=tone,events=events,
                **({'instrument':body['instrument']} if 'instrument' in body else {}),
                poses=[dict(time=t,anchors=frames[t]) for t in sorted(frames)],
                sourceClip=dict(durationSeconds=length))
