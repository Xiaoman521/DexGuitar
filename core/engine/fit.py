from model import *
from scipy.interpolate import PchipInterpolator
def palm(a):
    return Rot.from_euler('xyz',a).as_matrix()@B0
def raw_pose(h,v):
    R=palm(v[3:6])
    return v[:3]-95*R[:,2],R,np.r_[0.,0.,v[6:]]
def left_fit(h,anchors,last=None):
    a=np.asarray(anchors,dtype=float)
    f,s,l,span=a.T
    b=np.minimum(1.,span)
    xx=slot(f)
    for i in range(3):
        need=max(0,(17 if abs(s[i+1]-s[i])<2.1 else 12)-(xx[i]-xx[i+1]))
        share=.85 if l[i]>3 else (.15 if l[i+1]>3 else .5)
        xx[i]+=share*need;xx[i+1]-=(1-share)*need
    if abs(f[1]-f[2])<.05 and l[1]+l[2]<1:
        xx[1:3]+=2.8
    center=xx[:4].mean()+6.
    hook=max(0,1.-l[4]/5)
    barre=b[0]
    aims=np.array([xx,ys(s,xx),8.6+l*1.24]).T
    aims[4]=[xx[4],(1-hook)*(17-max(0,l[4]-8)*2)+hook*18,-28+hook*34]
    aims[:4,2]-=b[:4]*.7
    if l[4]==2:
        aims[4]=[xx[4],37,-9]
    # thumb pad rests behind the neck unless a fretted thumb target is set.
    target=np.r_[center,-62+hook*20,3+hook*11,1.19+hook*.21,.04,-.085,
          [0,.23,1.24,1.18]*3,[.07,0,.25,1.19,1.05],[-.22,1.,0,.26,.55]]
    weights=np.r_[.105,.14,.14,6,9,7,[3,2,1.8,1.7]*3,[5,4,2,1.8,1.7],[2,2,3,2,2]]
    qbounds=h.lim[2:]
    lo=np.r_[center-28,-82,-18,.68,-.5,-.56,qbounds[:,0]]
    hi=np.r_[center+37,-31,32,2.36,.74,.88,qbounds[:,1]]
    if hook<.8:
        hi[0]=center+29
        hi[3:6]=[1.93,.61,.73]
    w=np.where(l<.75,2.15,.27)[:,None]*np.ones((5,3))
    w[4,:]=[1.55,1.5,1.5] if hook>.98 or l[4]==2 else [.095,.15,.32]
    w[0,2]*=1+barre
    last0=target.copy() if last is None else last.copy()
    last0[0]+=center-last0[0]
    # Separate fingertips and intermediate links, clear the front of the neck.
    m=h.m
    ids=[i for i in range(m.ngeom) if m.geom_group[i]==3 and m.body(m.geom_bodyid[i]).name.startswith('lh_')]
    group=lambda i:m.body(m.geom_bodyid[i]).name[3:]
    distal=[next(i for i in ids if group(i)==f+'distal') for f in FINGERS]
    strings=[m.geom('fretstring_%d'%s).id for s in range(1,7)]
    pairs=[]
    for i in ids:
        n=group(i)
        if n.startswith('th') or n=='palm':
            pairs+= [(i,m.geom(g).id) for g in ['neck','fingerboard']]
        if n[:2] in FINGERS[:3] and n[2:] in ['middle','distal','proximal']:
            f=FINGERS[FINGERS.index(n[:2])+1]
            pairs.extend((i,j) for j in ids if group(j) in (f+'middle',f+'distal',f+'proximal'))
    pairs=list(set(pairs))
    pads=[(distal[j],strings[int(round(s[j]))-1]) for j in range(5) if l[j]<.45]
    mid=[next(i for i in ids if group(i)==f+'middle') for f in FINGERS[:4]]
    across=[(distal[j],mid[j],strings[int(s[j]-span[j])-1]) for j in range(4)
            if l[j]<.45 and span[j]>0]
    def residual(v):
        tips,dips,pips,knuckles=h.set(*raw_pose(h,v))
        mj.mj_fwdPosition(h.m,h.d)
        dist=mj.mj_geomDistance
        gaps=np.array([dist(m,h.d,i,j,.002,None)*1e3 for i,j in pairs])
        dep=np.array([dist(m,h.d,i,j,.012,None)*1e3 for i,j in pads])
        if across:
            far=[min(dist(m,h.d,i,k,.012,None),dist(m,h.d,j,k,.012,None))*1e3 for i,j,k in across]
            dep=np.r_[dep,far]
        closest=np.minimum(dips[:4,2],pips[:4,2])
        zerr=np.minimum(0,closest-10.35)*np.clip((40+dips[:4,1])/12,0,1)
        mask=1-barre
        btarget=aims[0]+[0,-24.9,.6]
        rot=dips[:4]-tips[:4]
        flat=((dips[:4]-tips[:4]-[0,-24.9,1.05])*b[:4,None]*1.2).ravel()
        # thumb middle and end must pass around the wooden back
        around=np.minimum(0,np.maximum(-dips[4,2]-28,dips[4,1]-33))
        lower=np.minimum(0,np.maximum(-pips[4,2]-30,-pips[4,1]-35))
        top=0. if hook<.8 else min(0,dips[4,1]-32)
        links=np.array([tips[:4],dips[:4],pips[:4]])
        gap=np.diff(links,axis=1)
        spaces=np.minimum(0,np.sqrt(np.sum(gap**2,axis=2))-[ [15.7],[17.8],[18.2] ])
        if hook>.98:dep[-1]=2.1*(dep[-1]+1.88)-1.12
        reg=(v-target)*weights
        return np.concatenate([np.minimum(gaps-.27,0)*3.45,(dep+1.12)*4.4,(w*(tips-aims)).ravel(),reg,(v-last0)*weights*.68,
            flat,zerr*1.8,np.array([around,lower,top])*1.4,spaces.ravel()*1.32,
            np.minimum(0,-gap[:,:,0]-6).ravel()*.38,
            .085*(rot[:,1]+[9+14*barre,9,10,11]),.08*rot[:,0],
            np.minimum(0,-knuckles[:4,1]-35)*1.5])
    start=np.clip(last0,lo+1e-6,hi-1e-6)
    if hook>.75 and last0[1]<-54:start=target
    fit=least_squares(residual,start,bounds=(lo,hi),max_nfev=23,ftol=1e-5,xtol=1e-6)
    if hook>.98 and fit.cost>70:
        for a0 in [[1.64,-.35,.38],[1.7,.16,-.36],[2.15,-.13,.32],[1.76,.23,.42]]:
            alt=target.copy()
            alt[3:6]=a0
            alt[-5:]=[.05,1.1,.05,.1,.83]
            p0=least_squares(residual,alt,bounds=(lo,hi),max_nfev=45,ftol=1e-5)
            if p0.cost<fit.cost:fit=p0
            if fit.cost<55:break
    v=fit.x
    p=h.set(*raw_pose(h,v))
    return v,aims,p,fit.cost

def right_fit(h):
    q=np.array([0.,0.]+[0.,.77,1.38,1.12]+[.04,.50,1.42,1.36]+[0,.48,1.41,1.30]+[.09,-.13,.43,1.30,1.26]+[0,.7,0,.42,1.])
    def f(v):
        q[19:]=v
        t,d,p,_=h.set(np.zeros(3),np.eye(3),q)
        return np.r_[t[4]-t[0]-[18.65,-1,2.8],np.minimum(0,d[4,0]-41)*.47,(v-[0,.72,0,.43,1.2])*1.7]
    res=least_squares(f,q[19:].copy(),bounds=h.lim[19:].T)
    f(res.x)
    t,d,p,_=h.set(np.zeros(3),np.eye(3),q)
    grip=(t[0]+t[4])*.5
    point=grip+[.5,-22,1.]
    local=h.d.xmat[h.fids[0]].reshape(3,3).T
    pick=(local@(point-d[0]))*.001
    print('pinch mm',np.linalg.norm(t[0]-t[4]).round(2),'pick',pick.round(4),'grip',grip.round(2))
    return q,point,grip,pick,local
def fit_all():
    m=compile_scene()
    left=Hand(m,'left')
    values=[];times=[]
    poses=data['poses'].copy()
    for i,key in enumerate(poses):
        anchors=key['anchors']
        v,aim,p,cost=left_fit(left,anchors,values[-1] if values else None)
        values.append(v);times.append(key['time'])
        valid=(np.array(anchors)[:,2]==0)
        err=np.linalg.norm(p[0]-aim,axis=1)*valid
        if i%8==0 or err.max()>1.7:
            print('%2d %5.2f'%(i,times[-1]),'err',err.round(1),'wrist',v[:3].round(1),'thumb',p[0][-1].round(1),'cost',round(cost),flush=True)
    right=Hand(m,'right')
    q,point,grip,pick,local=right_fit(right)
    np.savez(ROOT/'poses.npz',times=times,v=values,right=q,point=point,grip=grip,tip=pick,local=local)
if __name__=='__main__':fit_all()
