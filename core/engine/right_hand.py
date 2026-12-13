"""Right-hand inverse kinematics. Coordinates in mm, angles in radians."""
from functools import lru_cache
from itertools import groupby

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation

from model import BR, PICK_X, ys

DIGITS='imacp'  # Shadow distal body order
THUMB_PICK_MM=39.
PAD_MM=np.array([31.,31.,31.,31.,34.])


def effector(note):
    tool=note.get('pluck','pick')
    return 'thumb' if note.get('thumbPick') and tool=='pick' else tool


# Hold the same palm orientation for adjacent attacks. Finger flexion
# supplies short strokes; a strum transports the whole brush across strings.
ROTATION=Rotation.from_euler('z',-1.07).as_matrix()@BR


def trajectory(hand,z,notes,attacks,ts):
    pick=z['right']
    pick_point=ROTATION@z['point']
    neutral=pick.copy()
    neutral[2:14]=[0.,.52,1.20,1.05]*3
    neutral[19:]=[.15,.80,0,.36,.59]
    joints=[slice(2,6),slice(6,10),slice(10,14),slice(14,19),slice(19,24)]

    @lru_cache(None)
    def pose(held,targets):
        # Each target is (effector, string, lateral travel, depth). Fit
        # simultaneous contacts together, keeping the plectrum pinch rigid.
        active={k for k,s,y,z in targets}
        q=pick.copy() if held else neutral.copy()
        indices=[]
        for i,k in enumerate(DIGITS):
            if k in active or k=='p' and 'thumb' in active:
                sl=joints[i]
                indices.extend(range(sl.start,sl.stop))
                if i<4:q[sl.stop-3:sl.stop]=[.57,.94,.59]
        root=np.array([PICK_X,19. if held else 28.,6.])-pick_point
        if 'pick' in active:
            s=next(s for k,s,y,z in targets if k=='pick')
            root[1:]=[ys(s)-pick_point[1],3.-pick_point[2]]
        base=np.r_[root[1:],q[indices]]
        def residual(v):
            root[1:]=v[:2]
            q[indices]=v[2:]
            _,dip,_,_=hand.set(root,ROTATION,q)
            axes=hand.d.xmat[hand.fids].reshape(-1,3,3)[:,:,2]
            tips=dip+axes*PAD_MM[:,None]
            points=dict(zip(DIGITS,tips))
            points['pick']=root+pick_point
            points['thumb']=dip[4]+axes[4]*THUMB_PICK_MM
            errors=[]
            for k,s,travel,depth in targets:
                x,y,height=points[k]
                errors.extend([y-ys(s,x)-travel,height-depth,max(0,abs(x-PICK_X)-40)])
            # Keep the resting fingertips clear, and avoid crossing neighboring pads.
            clear=[min(0,points[k][2]-9) for k in DIGITS if k not in active and not (k=='p' and 'thumb' in active)]
            if held and 'pick' not in active:clear.append(min(0,points['pick'][2]-9))
            gaps=np.linalg.norm(np.diff(tips[:4],axis=0),axis=1)
            return np.r_[np.array(errors)*9,np.array(clear)*2,np.minimum(0,gaps-17),
                         np.minimum(0,dip[:,2]-11),.16*(v[:2]-base[:2]),4*(v[2:]-base[2:])]
        low,high=hand.lim[indices].T
        result=least_squares(residual,base,bounds=(np.r_[-90.,45.,low],np.r_[145.,120.,high]),
                             max_nfev=18,ftol=1.e-5)
        residual(result.x)
        return np.r_[root,q]

    keys={}
    groups=[list(g) for _,g in groupby(attacks,lambda a:notes[a[3]]['time'])]
    for j,group in enumerate(groups):
        first=notes[group[0][3]]
        held=first.get('rightHand','pick')!='fingerstyle' and not first.get('thumbPick')
        passage={}
        start,end=group[0][0],group[-1][0]
        before=start-groups[j-1][-1][0] if j else .25
        after=groups[j+1][0][0]-end if j+1<len(groups) else .25
        width=min(.017,.24*before,.24*after)
        brush=first.get('motion')=='strum' or 'pluck' not in first
        if brush:
            tool=effector(first)
            center=3.5 if len(group)>1 else first['string']
            anchor=pose(held,((tool,center,0.,2.75),))
            for i,(t,s,d,_) in enumerate(group):
                span=min(width,.28*(group[i+1][0]-t) if i+1<len(group) else width,
                         .28*(t-group[i-1][0]) if i else width)
                for a in (-1,0,1):
                    v=anchor.copy()
                    v[1]+=ys(s)-ys(center)+a*d*2.9
                    v[2]+=.25*abs(a)
                    passage[t+span*a]=v
                if i+1<len(group) and abs(group[i+1][1]-s)>1:
                    v=anchor.copy()
                    v[1]+=ys((s+group[i+1][1])/2)-ys(center)
                    v[2]+=7
                    passage[(t+group[i+1][0])/2]=v
        else:
            # A roll staggers only the releasing digits. Fit a contact pose
            # then move each digit independently through its own time window.
            for t in sorted({t+a*width for t,_,_,_ in group for a in (-1,0,1)}):
                goals=[]
                for at,s,d,i in group:
                    phase=round(max(-1.,min(1.,(t-at)/width)),3)
                    lift=round(min(8.,max(0.,abs(t-at)-width)*340),2)
                    goals.append((effector(notes[i]),s,phase*d*3.6,2.8+.3*abs(phase)+lift))
                passage[round(t,7)]=pose(held,tuple(goals))
        # Withdraw between attacks so repositioning cannot rake other strings.
        keys.update(passage)
        for sign,gap,at,edge in [(-1,before,start,min(passage)),(1,after,end,max(passage))]:
            v=passage[edge].copy()
            v[2]+=10 if brush or effector(first)=='pick' else 5
            keys[at+sign*min(.085,gap*.41)]=v
    times=sorted(keys)
    spline=PchipInterpolator(times,[keys[t] for t in times])
    values=spline(np.clip(ts,times[0],times[-1]))
    return values[:,:3],values[:,3:]
