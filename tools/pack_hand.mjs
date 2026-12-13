// Build an indexed left Shadow Hand from the repository's Apache-2.0 OBJ assets.
// Round millimetres to 1/100 mm for transfer. Mirroring is applied in the scene.
import {readFile,writeFile,copyFile} from 'node:fs/promises';
export async function packHand(){
  const root='core/engine/shadow_hand/';
  const model=JSON.parse(await readFile('studio/poses.json','utf8'));
  const meshes={};
  for(const {meshes:parts} of model.bones)for(const [name] of parts){
    if(meshes[name])continue;
    if(!/^[a-z0-9_]+$/.test(name))throw new Error('Invalid mesh name');
    const text=await readFile(root+'assets/'+name+'.obj','utf8');
    const positions=[],indices=[];
    for(const row of text.split('\n')){
      if(row.startsWith('v '))positions.push(...row.trim().split(/\s+/).slice(1).map(x=>Math.round(Number(x)*100)));
      if(row.startsWith('f ')){
        const v=row.trim().split(/\s+/).slice(1).map(x=>Number(x.split('/')[0])-1);
        if(v.length!==3)throw new Error('Expected triangle mesh');
        indices.push(...v);
      }
    }
    if(!positions.length||positions.length%3||!positions.every(Number.isFinite)||
        !indices.length||!indices.every(i=>Number.isInteger(i)&&i>=0&&3*i<positions.length))
      throw new Error('Invalid hand geometry');
    meshes[name]=[positions,indices];
  }
  await writeFile('dist/hand.json',JSON.stringify({...model,meshes,license:'./shadow-hand-LICENSE.txt'}));
  await copyFile(root+'LICENSE','dist/shadow-hand-LICENSE.txt');
}
