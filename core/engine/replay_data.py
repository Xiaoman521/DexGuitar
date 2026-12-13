"""A static MuJoCo rig and compact 100 Hz replay for the dual-hand JS player."""
import base64
import json
from pathlib import Path
import zlib

import numpy as np


def export_rig(m, directory, fingers):
    # Positions in this file are millimeters. MuJoCo uses wxyz, Three uses xyzw.
    def position(v): return np.round(v*1000,7).tolist()
    def quat(v): return np.roll(v,-1).tolist()
    def item(i):
        joints=[]
        for j in range(m.body_jntadr[i],m.body_jntadr[i]+m.body_jntnum[i]):
            assert m.jnt_type[j]==3 and m.qpos0[m.jnt_qposadr[j]]==0
            joints.append([int(m.jnt_qposadr[j]),m.jnt_axis[j].tolist(),position(m.jnt_pos[j])])
        return [int(m.body_parentid[i]),int(m.body_mocapid[i]),position(m.body_pos[i]),quat(m.body_quat[i]),joints]
    bodies={i:item(i) for i in range(1,m.nbody) if m.body(i).name.startswith(('lh_','rh_'))}
    geom=[]; meshes=[]; used={}; binary=bytearray()
    for i in range(m.ngeom):
        idx=int(m.geom_dataid[i])
        if m.geom_group[i]!=2 or idx<0:continue
        body=int(m.geom_bodyid[i])
        assert body in bodies
        mm=m.mesh(idx)
        if idx not in used:
            used[idx]=len(meshes)
            a=int(m.mesh_vertadr[idx]);b=int(m.mesh_faceadr[idx])
            vertices=m.mesh_vert[a:a+m.mesh_vertnum[idx]]*1000
            faces=m.mesh_face[b:b+m.mesh_facenum[idx]]
            assert faces.max()<65536
            meshes.append([mm.name,len(binary),len(vertices),faces.size])
            binary+=vertices.astype('<f4').tobytes()+faces.astype('<u2').tobytes()
            binary+=bytes((-len(binary))%4)
        geom.append([body,used[idx],mm.name,position(m.geom_pos[i]),quat(m.geom_quat[i])])
    tip=m.geom('pick_tip').id
    rig=dict(geometry=geom,meshes=meshes,bodies=bodies,fingers=fingers.tolist(),
             tip=[int(m.geom_bodyid[tip]),position(m.geom_pos[tip])],fps=100,stride=7*len(geom)+30)
    Path(directory,'shadow.b64').write_bytes(base64.b64encode(binary))
    Path(directory,'rig.json').write_text(json.dumps(rig,separators=(',',':')))


def pack(rows):
    # Store the simulated joint angles, both wrist frames and actual string deflection.
    # First differences along time make the channels compressible without resampling.
    x=np.array(rows)
    scale=np.repeat([5000,100000,30000,25000],[48,12,6,8])
    assert x.shape[1]==len(scale) and np.isfinite(x).all()
    a=np.rint(x*scale)
    assert np.abs(a).max()<=32767
    delta=np.diff(a,axis=0,prepend=0).astype('<i2')
    return base64.b64encode(zlib.compress(delta.T.tobytes(),6)).decode()
