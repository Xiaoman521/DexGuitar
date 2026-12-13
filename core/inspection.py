"""Evidence, physically checked contacts and unresolved details are distinct."""
from itertools import groupby
from math import isfinite
from pathlib import Path
import json

DETAILS=('pitch','timing','string','fret','finger','stroke','technique','slide','vibrato','mute','missing','rightHand','pluck','motion','bend')
LABELS=dict(zip(DETAILS,('音高','节奏','弦号','品位','指号','拨弦方向','技法','滑音终点','揉弦幅度','闷音','遗漏音符','右手奏法','拨弦手指','拨弦动作','推弦幅度')))
VISIBILITY={'both':'双手可见','fret':'仅按弦手可见','pick':'仅拨弦手可见','neither':'手部遮挡或出画','unknown':'可见性未确认'}
INPUTS={'audio_video':'有画面和原声','frames_features':'仅有采样画面与音频特征','unknown':'未提供直接视听证据'}


def coverage(raw,duration,*,normalized=False):
    """Normalize a model's evidence log. Missing coverage remains unknown."""
    if not isinstance(raw,list) or len(raw)>(201 if normalized else 100):raise ValueError('Invalid visibility report.')
    rows=[]
    for src in raw:
        if not isinstance(src,dict):raise ValueError('Invalid observation.')
        when=src.get('start'),src.get('end')
        if not all(type(x) in (float,int) and isfinite(x) for x in when):raise ValueError('Invalid inspection time.')
        start,end=max(0,when[0]),min(duration,when[1])
        if round(end,3)<=round(start,3):continue
        view=src.get('visibility','unknown')
        if not isinstance(view,str) or view not in VISIBILITY:view='unknown'
        def fields(k):
            values=src.get(k,[])
            if not isinstance(values,list):raise ValueError('Expected a list of musical details.')
            return [v for v in DETAILS if v in values]
        guesses=fields('estimated')
        if view not in ('both','fret'):guesses+=['string','fret','finger']
        if view not in ('both','pick'):guesses+=['stroke']
        cue=src.get('handCue','unclear')
        if not isinstance(cue,str) or cue not in HAND_CUES:raise ValueError('Invalid right hand evidence.')
        rows.append(dict(start=round(start,3),end=round(end,3),visibility=view,estimated=list(dict.fromkeys(guesses)),
                         unresolved=fields('unresolved'),corrected=fields('corrected'),
                         **({'handCue':cue} if 'handCue' in src else {})))
    rows.sort(key=lambda row:row['start'])
    out=[];last=0
    def unknown(a,b):
        return {'start':a,'end':b,'visibility':'unknown','estimated':['string','fret','finger','stroke'],'unresolved':[],'corrected':[]}
    for r in rows:
        if r['start']>last:out.append(unknown(last,r['start']))
        out.append(r);last=max(last,r['end'])
    if not out or duration>last:out.append(unknown(last,duration))
    return out


HAND_CUES={'pick_edge':'pick','free_fingers':'fingerstyle','pick_and_fingers':'hybrid',
           'thumb_pick':'hybrid','unclear':None}


def resolve_hand(score,src,duration,*,video=False):
    """Resolve each observed passage before chunking. Never classify from guitar type."""
    from planner import PLUCKERS,validate
    raw=src.get('coverage',[])
    windows=coverage(raw,duration)
    if not video and not any('handCue' in w for w in raw):
        return score,src  # older transcriptions or manual scores
    validate(score)
    notes=[dict(n) for n in score['notes']]
    visible=src.get('input') in ('frames_features','audio_video')
    def mark(row,key,unresolved=False):
        if key not in row['estimated']:row['estimated'].append(key)
        if unresolved and key not in row['unresolved']:row['unresolved'].append(key)
    modes={}
    for j,w in enumerate(windows):
        if not visible or w['visibility'] not in ('both','pick') or 'rightHand' in w['unresolved']:
            w['handCue']='unclear'
        cue=w.get('handCue','unclear')
        mode=HAND_CUES[cue]
        if mode in ('pick','fingerstyle'):
            # A player can alternate the pick and free fingers without ever
            # sounding them together. Do not toggle the grip on each note.
            tools={n['pluck'] for n in notes if 'pluck' in n and w['start']<=n['time']<w['end']}
            if 'pick' in tools and tools.intersection(('m','a','c')):
                mode='hybrid'
                mark(w,'rightHand')
        modes[j]=mode
    for t,rows in groupby(sorted(notes,key=lambda n:n['time']),lambda n:round(n['time'],3)):
        grip=[n for n in rows if n.get('technique','pick') in ('pick','mute')]
        if not grip:continue
        j=next((i for i,w in enumerate(windows) if w['start']<=t<w['end']),None)
        if j is None:continue
        w=windows[j]
        cue=w.get('handCue','unclear')
        mode=modes[j]
        seen={n['pluck'] for n in grip if 'pluck' in n}
        motion=next((n['motion'] for n in grip if 'motion' in n),None)
        if not mode:
            # Bridge a brief occlusion only when surrounding evidence agrees.
            close={(modes[i],r.get('handCue')) for i,r in enumerate(windows)
                   if modes[i] and max(r['start']-t,t-r['end'])<=.8}
            if len(close)==1:
                mode,cue=next(iter(close))
            elif motion in ('pinch','roll') or seen-{'pick'}:
                mode='hybrid' if 'pick' in seen else 'fingerstyle'
            else:
                mode='pick'
            mark(w,'rightHand',True)
            mark(w,'pluck')
        thumb=cue=='thumb_pick'
        if (mode=='pick' and (motion in ('pinch','roll') or seen-{'pick'})) or (
                mode=='fingerstyle' and 'pick' in seen and len(seen)>1):
            # A visible pick and separate finger releases imply a hybrid grip.
            mode='hybrid'
            mark(w,'rightHand')
        allowed=PLUCKERS['thumb_pick' if thumb else mode]
        used=set()
        for n in grip:
            n['rightHand']=mode
            if thumb:n['thumbPick']=True
            else:n.pop('thumbPick',None)
            p=n.get('pluck')
            if p and (p not in allowed or ((motion in ('roll','pinch') or len(seen)>1) and p in used)):
                n.pop('pluck')
                mark(w,'pluck',True)
            if 'pluck' not in n and mode!='pick':mark(w,'pluck')
            if 'pluck' in n:used.add(p)
        if len(grip)>1 and not motion:mark(w,'motion')
        if len(grip)==1:motion='single'
        elif len(grip)>len(allowed):
            if motion in ('roll','pinch') or len(used)>1:mark(w,'motion',True)
            motion='strum'
            if len(used)>1:
                for n in grip:n.pop('pluck',None)
                mark(w,'pluck',True)
        elif motion=='single' or (motion=='strum' and len(used)>1):
            motion='roll' if len(used)>1 else None
            mark(w,'motion',True)
        for n in grip:
            if motion=='single' and 'stroke' in w['estimated']+w['unresolved']:
                n.pop('stroke',None)
            if motion:n['motion']=motion
            else:n.pop('motion',None)
    return dict(score,notes=notes),dict(src,coverage=windows)


def diagnostic(impact):
    return dict(uncertain=[],markers=[],wave=[.04]*420,missed=[list(x) for x in impact.get('missed',[])],
                noPick=[a['at'] for a in impact['attacks'].values() if a.get('contact') is None],
                before=impact.get('initial',impact['summary'])['fretted'])


def audited_render(score,*,observations=None,duration=None,uncertain=(),markers=(),wave=(),onsets=(),removed=(),peaks=()):
    from service import render_studio
    from planner import Invalid
    src=observations or {}
    result=render_studio(score,duration=duration)
    length=result['lesson']['duration']
    windows=coverage(src.get('coverage',[]),length,normalized=True)
    def observed_hand(t):
        return any(r['start']<=t<r['end'] and r['visibility'] in ('fret','both')
                   and 'finger' not in r['estimated']+r['unresolved'] for r in windows)
    first=result['review']['before']
    changed=set()
    if result['lesson']['checks']['fretted']<result['lesson']['checks']['targets']:
        # Preserve the pitches, strings, techniques and timing. Only compare different grips.
        alternative=dict(score,notes=[dict(n) for n in score['notes']])
        for t,grip in groupby(sorted(alternative['notes'],key=lambda x:x['time']),lambda n:n['time']):
            g=list(grip)
            if observed_hand(t) and any(n.get('finger') for n in g):continue
            frets=[n['fret'] for n in g if n.get('fret') and n.get('technique')!='mute']
            if frets and frets.count(min(frets))>=2:
                for n in g:
                    if n.get('fret')==min(frets):n['finger']=1
                    else:n.pop('finger',None)
        if alternative!=score:
            try:
                second=render_studio(alternative,duration=duration)
                a,b=[r['lesson']['checks'] for r in (result,second)]
                pairs=list(zip(result['lesson']['events'],second['lesson']['events']))
                same=(len(pairs)==len(result['lesson']['events'])==len(second['lesson']['events']) and
                      all({k:v for k,v in o.items() if k!='finger'}=={k:v for k,v in n.items() if k!='finger'}
                          and (o['finger']==n['finger'] or not observed_hand(o['onset'])) for o,n in pairs))
                if same and a['targets']==b['targets'] and b['fretted']>a['fretted'] and b['releases']>=a['releases']:
                    changed={o['onset'] for o,n in pairs if o['finger']!=n['finger']}
                    result=second
            except Invalid:
                pass
    length=result['lesson']['duration']
    review=result['review']
    # A spectral onset can come from the backing track. Never infer a pitch match from it.
    offbeat=set()
    if onsets:
        for note in result['lesson']['events']:
            t=note['onset']
            if t>.09 and note['technique']=='pick' and not any(abs(t-p)<.09 for p in onsets):
                offbeat.add(t)
    # Only flag single picked tones. Chords and harmonics make a peak match ambiguous.
    pitch_check=set()
    if peaks:
        for t,group in groupby(result['lesson']['events'],key=lambda e:e['onset']):
            notes=list(group)
            if len(notes)!=1 or notes[0]['technique']!='pick' or 'slide_to' in notes[0]:continue
            tones=[m for row in peaks if abs(row[0]-t)<.09 for m in row[2:]]
            if tones and not any(abs(notes[0]['midi']-m-o)<=1 for m in tones for o in (0,12,-12,24,-24)):
                pitch_check.add(t)
    uncertain=set(uncertain)|pitch_check|{t for t,_ in removed}|set(v for v in src.get('uncertain',[]) if type(v) in (int,float) and 0<=v<=length)
    review.update(before=first,changed=sorted(changed),uncertain=sorted(uncertain|changed|offbeat),
                  offbeat=sorted(offbeat),markers=list(markers),wave=list(wave) or [.04]*420,
                  input=src.get('input') if src.get('input') in INPUTS else 'unknown',
                  coverage=windows,removed=[list(x) for x in sorted(set(removed))],pitchCheck=sorted(pitch_check))
    return result


def audited_sections(score,*,observations=None,duration=None,keywords=(),**evidence):
    """Keep every observation on the same clock as its local notes."""
    from lesson import render_sections
    src=observations or {}
    span=duration or 30
    def render(piece,start,stop,length):
        obs=src
        local=evidence
        if piece is not score:
            def inside(t):return start<=t<stop
            def shift(t):return round(t-start,3)
            obs=dict(src,duration=length,
                     coverage=[dict(w,start=max(0,shift(w['start'])),end=min(length,shift(w['end'])))
                               for w in src.get('coverage',[]) if w['start']<stop and w['end']>start],
                     uncertain=[shift(t) for t in src.get('uncertain',[]) if inside(t)])
            local={k:[shift(t) for t in evidence.get(k,[]) if inside(t)] for k in ('onsets','uncertain')}
            for key in ('removed','peaks'):
                local[key]=[(shift(t),*rest) for t,*rest in evidence.get(key,[]) if inside(t)]
            local['markers']=[dict(m,time=shift(m['time'])) for m in evidence.get('markers',[]) if inside(m['time'])]
            wave=evidence.get('wave',[])
            if wave:local['wave']=[wave[min(len(wave)-1,int((start+(i+.5)*length/420)*len(wave)/span))] for i in range(420)]
        result=audited_render(piece,observations=obs,duration=length,**local)
        if src.get('instrumentSource'):result['review']['instrumentSource']=src['instrumentSource']
        return result
    return render_sections(score,render,duration,keywords)


def stamp(t):
    return f'{int(t//60):02d}:{t%60:05.2f}'


def diagnostic_markdown(result):
    doc=result['lesson'];c=doc['checks'];r=result['review']
    counts=len(set(e['onset'] for e in doc['events']))
    def times(v):return '、'.join(stamp(t) for t in v) or '无'
    def describe(v):return '、'.join(LABELS[x] for x in v) or '无单独标注'
    rows=['# DexGuitar 演奏核对报告','',
          f"时长 {doc['duration']:.2f} 秒 · {doc['bpm']} BPM · {counts} 组起音 · {len(doc['events'])} 个演奏事件（含闷音）",
          '',f"本次{INPUTS[r['input']]}。仿真接触只检验机械手是否碰到目标，无法证明演奏者使用了同一指法。",
          '',f"按弦目标命中 {c['fretted']}/{c['targets']}，初次为 {r['before']}。右手离弦命中 {c['releases']}/{c['strokes']}。",
          '', '## 建议先听这几处','']
    for t,k,s,f in r['missed']:rows.append(f'- {stamp(t)}　{s} 弦 {f} 品，指号 {k}。未检测到目标按弦接触，合成音仍可能响起。')
    for t in r['noPick']:rows.append(f'- {stamp(t)}　未检测到右手离弦，合成音采用估计时刻。')
    if not r['missed'] and not r['noPick']:rows.append('本次仿真没有漏掉目标接触。')
    for t,field in r['removed']:
        rows.append(f'- {stamp(t)}　{LABELS[field]}无法按原估计实现，已改用可播放的方案。')
    if r['pitchCheck']:rows.append('- 单音与附近的频谱峰值不吻合，请听原声核对 '+times(r['pitchCheck'])+'。')
    rows+=['','## 哪些细节来自推断','']
    for v in r['coverage']:
        rows+=[f"- {stamp(v['start'])}–{stamp(v['end'])}　{VISIBILITY[v['visibility']]}。推断项为{describe(v['estimated'])}。"]
        if v['unresolved']:rows.append('  - 仍未还原的细节包括'+describe(v['unresolved'])+'。')
        if v['corrected']:rows.append('  - 回看后修订了'+describe(v['corrected'])+'。')
    rows+=['','## 本机检查与修复','',
           '程序保留起音和弦品，必要时尝试调整按弦深度或横按。只有按弦命中改善且拨弦命中不降低时才采用。']
    if r['changed']:rows.append('- 调整了指号的时间点为 '+times(r['changed'])+'。')
    if r['offbeat']:rows.append('- 附近未检测到起音的时间点为 '+times(r['offbeat'])+'。伴奏与连奏可能影响检测。')
    rows+=['','滑音曲线、揉弦幅度、拨弦力度和手腕轨迹是教学模拟。建议用原声半速复核。']
    if r['uncertain']:
        rows+=['','<details>',f"<summary>展开查看另外标记的 {len(r['uncertain'])} 组起音（可能与上面重合）</summary>",'',
               times(r['uncertain']),'','</details>']
    return '\n'.join(rows)+'\n'


def practice_points(doc,review,lang="zh"):
    """Select distinct musical actions. Keep every observation in the lesson packet."""
    copy=json.loads(Path(__file__).with_name('practice.json').read_text(encoding='utf-8'))
    notes=doc['events']
    offers={}
    def offer(key,t,spot=None):
        if key not in offers:offers[key]=(t,spot)
    for t in review.get('pitchCheck',[]):offer('pitch',t)
    for t in review.get('offbeat',[]):offer('timing',t)
    for t in review.get('noPick',[]):offer('pick',t)
    for t,_,s,f in review.get('missed',[]):
        chord=sum(abs(n['onset']-t)<.01 for n in notes)>1
        offer('grip' if chord else 'fret',t,(s,f))
    for w in review.get('coverage',[]):
        for n in notes:
            if not w['start']<=n['onset']<w['end']:continue
            if 'vibrato' in w['unresolved'] and n.get('vibrato'):offer('vibrato',n['onset'])
            if 'bend' in w['unresolved'] and n.get('bend'):offer('bend',n['onset'])
            if 'slide' in w['unresolved'] and 'slide_to' in n:offer('slide',n['onset'])
    for n in notes:
        t=n['onset']
        if n.get('rightHand')=='hybrid':offer('hybrid',t)
        if n.get('rightHand')=='fingerstyle' and n.get('motion')=='single':offer('fingerstyle',t)
        if n.get('motion') in ('strum','roll','pinch'):offer(n['motion'],t)
        if 'slide_to' in n or n['technique']=='slide':offer('slide',t)
        if n.get('bend'):offer('bend',t)
        if n.get('vibrato'):offer('vibrato',t)
        if n['technique'] in ('hammer','pull'):offer('legato',t)
        if n['technique']=='mute':offer('mute',t)
    if not offers:offer('phrase',notes[0]['onset'])
    chosen=[]
    for key in copy:
        if key not in offers:continue
        t,spot=offers[key]
        if any(abs(t-at)<.6 for at,_,_ in chosen):continue
        title,cue=copy[key][int(lang=='en')]
        if spot:
            position=f'string {spot[0]}, fret {spot[1]}' if lang=='en' else f'{spot[0]} 弦 {spot[1]} 品'
            cue=cue.replace('{spot}',position)
        chosen.append((t,title,cue))
        if len(chosen)==3:break
    return sorted(chosen)


def practice_note(doc,r,lang="zh"):
    zh=lang!='en'
    def tr(en,cn):return cn if zh else en
    def join(items):
        if len(items)<2:return ''.join(items)
        if zh:return '、'.join(items[:-1])+'和'+items[-1]
        return ', '.join(items[:-1])+(', and ' if len(items)>2 else ' and ')+items[-1]
    fields={v for w in r.get('coverage',[]) for v in w['estimated']+w['unresolved']}
    bits=[]
    if r.get('input','unknown')=='unknown':
        bits.append(tr('Hand positions are unverified. Use the fingering and pick direction as a guide.',
                       '手部细节未核实，指法和拨向供参考。'))
    elif r['input']=='frames_features':
        bits.append(tr('Fingering is estimated from sampled frames and audio features. Check the recording.',
                       '根据采样画面和音频特征推测指法，建议对照原声。'))
    elif fields or r.get('uncertain') or r.get('changed'):
        choices=[]
        if fields.intersection(('finger','string','fret')) or r.get('changed'):
            choices.append(tr('fingerings','指法'))
        if fields.intersection(('rightHand','pluck','motion')):choices.append(tr('right-hand actions','右手动作'))
        if 'stroke' in fields:choices.append(tr('pick directions','拨向'))
        if 'slide' in fields:choices.append(tr('slide targets','滑音落点'))
        if 'bend' in fields:choices.append(tr('bend amounts','推弦幅度'))
        if 'vibrato' in fields:choices.append(tr('vibrato depths','揉弦幅度'))
        names=join(choices[:3]) or tr('details','演奏细节')
        bits.append(tr(f'Some {names} are estimates.',f'部分{names}为推测。'))
    c=doc.get('checks') or {}
    gaps=[]
    if r.get('missed') or c.get('fretted',0)<c.get('targets',0):gaps.append(tr('fretting motions','按弦'))
    if r.get('noPick') or c.get('releases',0)<c.get('strokes',0):gaps.append(tr('pick strokes','拨弦'))
    if 'missing' in fields:gaps.append(tr('notes','音符'))
    if gaps:bits.append(tr(f'Some {join(gaps)} are incomplete.',f'有些{join(gaps)}未完整呈现。'))
    if r.get('removed') and not gaps:bits.append(tr('Some moves use an alternative technique.','部分动作采用替代示范。'))
    return ('' if zh else ' ').join(bits)


def markdown(result,lang="zh"):
    """Short learner copy. The Skill uses --diagnostics for its full inspection."""
    doc,r=result['lesson'],result['review']
    rows=['# Practice tips' if lang=='en' else '# 练习提示','']
    for t,title,cue in practice_points(doc,r,lang):
        rows.append(f'- **{stamp(t)}  {title}**  {cue}')
    note=practice_note(doc,r,lang)
    if note:rows+=['',note]
    return '\n'.join(rows)+'\n'
