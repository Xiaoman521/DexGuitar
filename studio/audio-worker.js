import synthesize from '../core/engine/strings.js';
import {wav} from './wav.js';
self.onmessage=({data})=>{
  try {
    const {rate,out,right}=synthesize(data);
    const audio=wav(rate,out,right);
    self.postMessage({audio},[audio]);
  } catch {
    self.postMessage({error:'Could not synthesize this lesson.'});
  }
};
