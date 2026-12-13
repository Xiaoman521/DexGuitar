import {encodeBacking,decodeBacking} from './backing-codec.js';
self.onmessage=async({data})=>{
  try{
    if(data.bytes){
      const audio=await decodeBacking(data);
      self.postMessage(audio,[audio]);
    }else{
      const result=await encodeBacking(data.left,data.right);
      self.postMessage(result,[result.bytes.buffer]);
    }
  }catch{self.postMessage({error:true})}
};
