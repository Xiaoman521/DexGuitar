"""Two-handed Shadow E3M5 guitar scene. SI units in MJCF, mm in the pose fitter."""
from pathlib import Path
import xml.etree.ElementTree as E
import json, numpy as np, mujoco as mj
from scipy.spatial.transform import Rotation as Rot
from scipy.optimize import least_squares
import os
SOURCE=Path(__file__).resolve().parent
ROOT=Path(os.environ["DG_WORK"])
data=json.loads((ROOT/'score.json').read_text())
notes=data['events']; length=data['sourceClip']['durationSeconds']
MESH=SOURCE/'shadow_hand'/'assets'
svec=lambda v:' '.join('%.10g'%float(x) for x in np.array(v).ravel())
quat=lambda r: np.roll(Rot.from_matrix(r).as_quat(),1)
wire=lambda f:648*2**(-f/12)-324
slot=lambda f:.60*wire(f)+.40*wire(f-1)
PICK_X=-252.
# Approximate E-to-E spacing of 34.8 mm at the 42 mm nut, 52 mm at the saddles.
def ys(s,x=PICK_X): return (s-3.5)*(6.96+(324-x)*(10.4-6.96)/648)
def neck_radius(x): return min(28.,21+(324-x)*.0146)
def scene(save=True):
    doc=E.Element('mujoco',model='DexGuitar / Shadow E3M5')
    E.SubElement(doc,'compiler',angle='radian',meshdir=str(MESH),autolimits='true')
    E.SubElement(doc,'option',integrator='implicitfast',gravity='0 -9.81 0',timestep='0.001',cone='elliptic',impratio='10',iterations='22')
    default=E.SubElement(doc,'default')
    assets=E.SubElement(doc,'asset')
    world=E.SubElement(doc,'worldbody')
    cont=E.SubElement(doc,'contact')
    tendon=E.SubElement(doc,'tendon')
    actu=E.SubElement(doc,'actuator')
    E.SubElement(world,'light',pos='-0.1 .4 .4',dir='0 -1 -1')
    E.SubElement(world,'camera',name='both_hands',pos='-.11 -.02 .51',fovy='41')
    for side in ['left','right']:
        prefix=side[0]+'h_'
        tree=E.parse(SOURCE/'shadow_hand'/(side+'_hand.xml')).getroot()
        # Prefix all defaults/material/mesh keys, keeping the original joint and body IDs.
        for el in tree.iter():
            for a in ['class','childclass','material','mesh']:
                if a in el.attrib:el.set(a,prefix+el.get(a))
            if el.tag=='material' and el.get('name'):el.set('name',prefix+el.get('name'))
            if el.tag=='mesh' and el.get('file'):el.set('name',prefix+Path(el.get('file')).stem)
        for elem in tree.find('default'):default.append(elem)
        for elem in tree.find('asset'):assets.append(elem)
        arm=tree.find('worldbody/body')
        arm.set('mocap','true')
        arm.set('pos',('.025 -.10 -.31' if side=='left' else '-.46 .14 .07'))
        world.append(arm)
        for elem in tree.find('contact'):cont.append(elem)
        for elem in tree.find('tendon'):tendon.append(elem)
        for geom in arm.iter('geom'):
            if 'collision' in geom.get('class',''):
                geom.set('contype','1')
                geom.set('conaffinity','7')
                geom.set('friction','.9 .002 .0001')
        for j in arm.iter('joint'):
            name=j.get('name')
            # Use independent tracking servos for retargeting the distal joints.
            wrist='WR' in name
            kp,kd=(245,2.3) if wrist else ((34,.24) if name.endswith(('3','4','5')) else (18,.132))
            E.SubElement(actu,'position',name='track_'+name,joint=name,kp=str(kp),kv=str(kd),
                         forcerange=('-12 12' if wrist else '-2 2'))
        if side=='right':
            b=arm.find(".//body[@name='rh_ffdistal']")
            E.SubElement(b,'geom',type='sphere',name='pick_tip',pos='.009 -.023 .023',size='.00115',contype='8',conaffinity='16',
                         rgba='1 .52 .18 1',friction='.2 .001 .0001',solref='.002 1',mass='.00045')
    # Neck and 22 fret wires. +x is toward the nut, +y toward the bass strings, +z toward the audience.
    def collider(parent,name,kind,params,mask=2,aff=1,color='.22 .13 .085 1'):
        return E.SubElement(parent,'geom',name=name,type=kind,contype=str(mask),conaffinity=str(aff),
                    rgba=color,solref='.003 1',friction='.55 .001 .0001',**params)
    end=wire(22)-5
    collider(world,'fingerboard','box',{'pos':svec([(324+end)/2000,0,-.003]),'size':svec([(324-end)/2000,.0256,.003])})
    collider(world,'neck','box',{'pos':svec([(324+end)/2000,0,-.013]),'size':svec([(324-end)/2000,.020,.007])})
    for f in range(1,23):
        x=wire(f)*.001; w=.001*(neck_radius(x*1000)-.45)
        collider(world,'fret_%d'%f,'capsule',dict(fromto=svec([x,-w,.00021,x,w,.00021]),size='.00102'),color='.7 .7 .68 1')
    for s in range(1,7):
        r=[0,.19,.23,.28,.39,.49,.60][s]*.001
        # A compliant section depresses to the fret stop. The plucking section is separate.
        b=E.Element('body',name='under_fingers_%d'%s,pos='0 0 0')
        E.SubElement(b,'joint',name='down_%d'%s,type='slide',axis='0 0 1',range='-.00086 .00020',damping='.90',stiffness='1150',solreflimit='.002 1')
        collider(b,'fretstring_%d'%s,'capsule',dict(fromto=svec([end/1000,ys(s,end)*.001,.0021,.324,ys(s,324)*.001,.0021]),size=str(r),mass='.001'),4,1,'.9 .85 .77 1')
        if s==1: fingerSections=[]
        fingerSections.append(b)
    # The pick zone uses a compliant, damped two-axis section of each string.
    for s in range(1,7):
        b=E.SubElement(world,'body',name='string_%d'%s,pos=svec([PICK_X*.001,ys(s)*.001,.0021]))
        for a,axis in [('y','0 1 0'),('z','0 0 1')]:
            E.SubElement(b,'joint',name='s%d%s'%(s,a),type='slide',axis=axis,range='-.003 .003',
                         damping='.22',stiffness=str(520+42*s))
        r=[0,.19,.23,.28,.39,.49,.60][s]*.001
        collider(b,'pluckstring_%d'%s,'capsule',dict(fromto=svec([-.045,(ys(s,PICK_X-45)-ys(s))*.001,0,.045,(ys(s,PICK_X+45)-ys(s))*.001,0]),size=str(r),mass='.00125'),16,8,'.93 .86 .74 1')
    for b in fingerSections:world.append(b)
    if save:E.ElementTree(doc).write(ROOT/'dexguitar.xml',encoding='unicode')
    return doc

B0=np.array([[-1.,0,0],[0,0,1],[0,1,0]])
BR=np.array([[0.,0,1],[1,0,0],[0,1,0]])
FINGERS=['ff','mf','rf','lf','th']
class Hand:
    """Map a palm frame and joint vector to the fixed Shadow wrist transform."""
    def __init__(self,m,side):
        p=side[0]+'h_'
        self.m=m; self.d=d=mj.MjData(m); self.p=p
        self.sl=slice(0,24) if side=='left' else slice(24,48)
        self.idx=m.body(p+'forearm').mocapid[0]
        self.base=m.body(p+'palm').id
        self.fids=np.array([m.body(p+i+'distal').id for i in FINGERS])
        self.mids=np.array([m.body(p+i+'middle').id for i in FINGERS])
        self.mcps=np.array([m.body(p+i+'proximal').id for i in FINGERS])
        d.mocap_pos[self.idx]=0;d.mocap_quat[self.idx]=[1,0,0,0];mj.mj_kinematics(m,d)
        self.pre=d.xmat[self.base].reshape(3,3).copy().T
        self.arm=d.xpos[self.base].copy()
        self.lim=m.jnt_range[self.sl]
    def transform(self,x,R):
        A=R@self.pre
        return x*.001-A@self.arm,quat(A)
    def set(self,x,R,q):
        m,d=self.m,self.d
        d.mocap_pos[self.idx],d.mocap_quat[self.idx]=self.transform(x,R)
        d.qpos[self.sl]=q
        mj.mj_kinematics(m,d)
        return self.points(d)
    def points(self,d):
        dip=1000*d.xpos[self.fids]
        axes=d.xmat[self.fids].reshape(-1,3,3)
        tips=dip+axes[:,:,2]*np.array([25,25,25,25,27])[:,None]
        return tips,dip,1000*d.xpos[self.mids],1000*d.xpos[self.mcps]
def compile_scene():
    scene()
    return mj.MjModel.from_xml_path(str(ROOT/'dexguitar.xml'))
