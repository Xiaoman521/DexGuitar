// This worker shares the Python planner with the desktop engine.
import {loadPyodide} from './__PYODIDE__/pyodide.mjs';
let ready;
async function initialize() {
  const root = new URL('__PYODIDE__/',self.location.href).href;
  const py = await loadPyodide({indexURL:root});
  for (const f of ['planner.py','lesson.py']) {
    const res=await fetch(new URL('./python/'+f,self.location.href).href+self.location.search);
    if (!res.ok) throw new Error('Planner assets unavailable.');
    py.FS.writeFile(f,await res.text());
  }
  py.runPython('import json\nfrom lesson import portable_lesson\nfrom planner import Invalid');
  return py;
}
self.onmessage=async ({data})=>{
  try {
    const py=await (ready ||= initialize());
    py.globals.set('score_json',JSON.stringify(data));
    const text=py.runPython('try:\n    result=json.dumps(portable_lesson(json.loads(score_json)), allow_nan=False)\nexcept Invalid as error:\n    result=json.dumps({"error": str(error)})\nresult');
    self.postMessage(JSON.parse(text));
  } catch(error) {
    console.error('Could not load planner',error);
    self.postMessage({error:'Unable to start the browser planner. Reload the app and try again.'});
  }
};
