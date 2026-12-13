"""Compute contacts and optionally record the measured two-hand trajectory."""
from fit import *
from right_hand import trajectory, DIGITS, PAD_MM, ROTATION, THUMB_PICK_MM, effector
from replay_data import pack,export_rig
from collections import defaultdict
DT=.001; FPS=100
# Rakes retain per-string offsets and order; legato has no pick attack.
ACTIONS={i:e['stroke'] for i,e in enumerate(notes) if e['stroke']}
OFF={i:e['rakeOffset'] for i,e in enumerate(notes) if e['stroke']}
ARTICULATED=any(effector(e)!='pick' or e.get('motion')=='strum' for e in notes)
def strokes():
    at=[]
    for i,sgn in ACTIONS.items():
        e=notes[i]
        at.append((e['time']+OFF.get(i,0),e['string'],sgn,i))
    if ARTICULATED:return None,at
    # Each pick crosses slightly below the string, continuing in the direction
    # of the attack. Withdraw on string changes rather than striking muted strings.
    keys=[]
    for j,(t,s,direction,i) in enumerate(at):
        y=ys(s)
        before=(t-at[j-1][0]) if j else .18
        after=(at[j+1][0]-t) if j+1<len(at) else .36
        dur=min(.019,before*.29,after*.29)
        sweep=before<.023 or after<.023
        for k in (-1,0,1):
            travel=2.55 if sweep else 3.45
            keys.append([t+dur*k,y+k*direction*travel,2.72+.21*abs(k)])
        # Clear an unplayed inner string in the 6–4–3–2 rake.
        if after<=.023 and j+1<len(at) and abs(s-at[j+1][1])>1:
            keys.append([t+.5*after,(y+ys(at[j+1][1]))/2.,7.5])
        if after>.023:
            end=at[j+1] if j+1<len(at) else (t+after,s,direction,i)
            y2=ys(end[1])-end[2]*3.7
            ext=8 if after<.075 else 10
            keys.append([t+after*.34,y+direction*4.8,ext])
            if after>.135:
                keys.append([t+min(.095,after*.43),y+direction*6,13])
                keys.append([t+after-.06,y2-end[2]*2.7,10.8])
            else:keys.append([t+after*.66,y2,ext])
    keys=sorted([[-.1,0,12],[-.042,ys(5)+6,9]]+keys+[[length+.01,-8,12]])
    k=np.array([[t,*coords] for t,coords in {round(x[0],8):x[1:] for x in keys}.items()])
    return PchipInterpolator(k[:,0],k[:,1:]),at

def build(adjust=None):
    z=np.load(ROOT/'poses.npz')
    tree=scene(False)
    tree.find(".//geom[@name='pick_tip']").set('pos',svec(z['tip']))
    # Visual pick is attached to the index distal body in the fitted pinch.
    basis=z['local']
    c=z['tip']*1000
    verts=np.array([[a,b,d] for a in [-.47,.47] for b,d in [(0,0),(18,-11),(25,-9),(28,0),(25,9),(18,11)]])
    verts=(verts@basis.T+c)/1000.
    E.SubElement(tree.find('asset'),'mesh',name='plectrum',vertex=svec(verts))
    finger=tree.find(".//body[@name='rh_ffdistal']")
    E.SubElement(finger,'geom',type='mesh',mesh='plectrum',name='plectrum_shape',contype='0',conaffinity='0',group='2',rgba='1 .52 .18 1',mass='.000001')
    if ARTICULATED:
        # Small contact patches fixed to the distal meshes. They have no
        # additional joints, so old and new replays share the same rig.
        for name,k,mm in [*zip(FINGERS,DIGITS,PAD_MM),('th','thumb',THUMB_PICK_MM)]:
            body=tree.find(".//body[@name='rh_"+name+"distal']")
            E.SubElement(body,'geom',name='pad_'+k,type='sphere',size='.00155',mass='.000001',
                         pos=svec([0,0,mm*.001]),contype='8',conaffinity='0',solref='.002 1',
                         friction='.32 .001 .0001',rgba='0 0 0 0')
        tree.find(".//geom[@name='pick_tip']").set('conaffinity','0')
    E.ElementTree(tree).write(ROOT/'dexguitar.xml',encoding='unicode')
    m=mj.MjModel.from_xml_path(str(ROOT/'dexguitar.xml'))
    d=mj.MjData(m)
    lh,rh=Hand(m,'left'),Hand(m,'right')
    f=PchipInterpolator(z['times'],z['v'])
    ts=np.arange(-240,int(length*1000)+8)*DT
    # A clip can continue after the last note. Hold the last fitted wrist
    # pose through that silence instead of extrapolating a cubic past it.
    v=f(np.clip(ts,z['times'][0],z['times'][-1]))
    # Refit only short intervals that missed a string, then repeat the same
    # contact test. The time window and force threshold stay fixed.
    if adjust is not None:
        depth=np.zeros_like(ts)
        for center in set(x[0] for x in adjust):
            k=np.clip((.095-np.abs(ts-center-.015))/.055,0.,1.)
            depth=np.maximum(depth,k*k*(3-2*k))
        v[:,2]-=depth*1.15
    g,at=strokes()
    if ARTICULATED:
        roots,right=trajectory(rh,z,notes,at,ts)
    else:
        yz=g(np.maximum(ts,-.1))
        right=np.tile(z['right'],(len(ts),1))
    q=np.column_stack([np.zeros((len(ts),2)),v[:,6:],right])
    # A flexed wrist keeps the forearm below the neck. Compensate its exact
    # fixed hinge angle at the mocap root, preserving the fitted palm frame.
    q[:,1]=-.64
    compensate=Rot.from_rotvec([.64,0,0]).as_matrix()
    vel=np.gradient(q,DT,axis=0)
    # Sum viscous drag and PD velocity feedback in a small tracking lead.
    lead=(m.dof_damping[:48]-m.actuator_biasprm[:,2])/m.actuator_gainprm[:,0]
    ctrl=np.clip(q+vel*lead,m.jnt_range[:48,0],m.jnt_range[:48,1])

    d.qpos[:48]=q[0]
    point=z['point']
    def command(k):
        d.ctrl[:]=ctrl[k]
        R=palm(v[k,3:6])
        d.mocap_pos[0],d.mocap_quat[0]=lh.transform(v[k,:3]-95*R[:,2],R@compensate)
        if ARTICULATED:
            d.mocap_pos[1],d.mocap_quat[1]=rh.transform(roots[k],ROTATION)
            return
        y,dep=yz[k]
        R=Rot.from_euler('zyx',[-.59+.004*y,.043*np.sin(ts[k]*6.5),.07*np.sin(ts[k]*5.2)]).as_matrix()@BR
        d.mocap_pos[1],d.mocap_quat[1]=rh.transform(np.array([PICK_X+1.8*np.sin(ts[k]*4.),y,dep])-R@point,R)
    command(0)
    mj.mj_forward(m,d)
    if os.environ.get('DG_BUILD_RIG'):
        export_rig(m,os.environ['DG_BUILD_RIG'],lh.fids)
    frames=[] if os.environ.get('DG_REPLAY') else None
    tools={m.geom('pick_tip').id:'pick'}
    if ARTICULATED:
        tools.update({m.geom('pad_'+k).id:k for k in (*DIGITS,'thumb')})
        # The pick is absent during bare-hand passages. Its collider is
        # still attached to the rig for switches back to a held grip.
        times=np.array([a[0] for a in at])
        grips=np.array([2 if notes[i].get('thumbPick') else int(notes[i].get('rightHand','pick')!='fingerstyle')
                        for t,s,dr,i in at])
        grip=grips[np.searchsorted((times[1:]+times[:-1])/2,ts)]
        pickid=m.geom('pick_tip').id
        thumbid=m.geom('pad_thumb').id
        padid=m.geom('pad_p').id
    plucks={m.geom('pluckstring_%d'%s).id:s for s in range(1,7)}
    strings={m.geom('fretstring_%d'%s).id:s for s in range(1,7)}
    pads={i:next((j+1 for j,f in enumerate(FINGERS) if m.body(m.geom_bodyid[i]).name.startswith('lh_'+f)),0) for i in range(m.ngeom)}
    tmp=np.empty(6);log=[];ongoing=defaultdict(list)
    def finish(key):
        s,tool=key
        group=ongoing.pop(key)
        if not group:return
        t,y,z,force=max(group,key=lambda row:row[1]**2+row[2]**2)
        log.append([s,round(group[0][0],4),round(group[-1][0],4),round(np.hypot(y,z)*1000,4),round(max(r[3] for r in group),4),tool])
    padlog=[]

    for k,t in enumerate(ts):
        command(k)
        if ARTICULATED:
            m.geom_contype[pickid]=8 if grip[k]==1 else 0
            m.geom_contype[thumbid]=8 if grip[k]==2 else 0
            m.geom_contype[padid]=8 if grip[k]==0 else 0
        mj.mj_step(m,d)
        if t<0:continue
        if frames is not None and k%10==0:
            frames.append(np.concatenate([d.qpos[:60],d.mocap_pos.ravel(),d.mocap_quat.ravel()]))
        hit=set()
        for j,c in enumerate(d.contact):
            a,b=c.geom
            if a in tools or b in tools:
                tip=a if a in tools else b
                s=plucks.get(b if a==tip else a)
                if s:
                    mj.mj_contactForce(m,d,j,tmp)
                    ongoing[s,tools[tip]].append((t,d.qpos[46+2*s],d.qpos[47+2*s],tmp[0]))
                    hit.add((s,tools[tip]))
            elif a in strings or b in strings:
                ix=a if a in strings else b; finger=pads[b if ix==a else a]
                if finger:
                    mj.mj_contactForce(m,d,j,tmp)

                    if tmp[0]>.001:padlog.append((round(t,4),finger,strings[ix],c.pos[0]*1e3,tmp[0]))
        for sid in list(ongoing):
            if sid not in hit:finish(sid)
    for sid in list(ongoing):finish(sid)
    # Merge contact chatter on the same string within 4 ms into a single release.
    merged=[]
    for row in log:
        if merged and merged[-1][0]==row[0] and merged[-1][5]==row[5] and row[1]-merged[-1][2]<.0041:
            prev=merged[-1]
            merged[-1]=[row[0],prev[1],row[2],max(prev[3],row[3]),max(prev[4],row[4]),row[5]]
        else:merged.append(row[:])
    hits={};review=[]
    for t,s,dr,i in at:
        nearby=[r for r in merged if abs(r[2]-t)<.031 and r[0]==s and r[5]==effector(notes[i])]
        event=max(nearby,key=lambda r:r[3]) if nearby else None
        hits[i]={'stroke':dr,'at':round(t,4),'contact':event[:5] if event else None}
        if event is None:review.append((i,t,s))
    fretted=0; verified=0; missed=[]
    for e in notes:
        if e["finger"] and not e["muted"]:
            fretted+=1
            f=e["fret"]
            ok=any(e['time']-.010<=t<=e['time']+.050 and di==e["finger"] and s==e["string"]
                and wire(f)<=x<=wire(f-1) for t,di,s,x,force in padlog)
            if ok:verified+=1
            else:missed.append([e['time'],e['finger'],e['string'],f])
    summary=dict(targets=fretted,fretted=verified,strokes=len(hits),releases=len(hits)-len(review))
    impact=dict(attacks=hits,summary=summary,missed=missed)
    if frames is not None:impact['replay']=pack(frames)
    return impact
if __name__=='__main__':
    fit_all()
    first=build()
    initial=first['summary']
    if first['missed']:
        refined=build(first['missed'])
        if len(refined['missed'])<len(first['missed']) and refined['summary']['releases']>=first['summary']['releases']:
            first=refined
    first['initial']=initial
    (ROOT/'impact.json').write_text(json.dumps(first))
