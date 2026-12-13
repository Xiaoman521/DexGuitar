export const recoveryMessage={
  saving:'Saving a temporary copy on this device. Keep this tab open.',
  saved:'Encrypted on this device for up to 2 hours. Remove the file to clear the copy.',
  restoring:'Restoring this session…',
  restored:'Session restored on this device.',
  elsewhere:'This lesson is open in another tab. Continue there to keep your progress.',
  unavailable:'Temporary storage unavailable. Keep this tab open and save the .dglesson from Codex.',
  expired:'The temporary copy expired. Keep this tab open to finish.',
  partial:'Only part of this session could be restored. Check your backing and lesson before saving.',
  missing:'Could not restore this session. Choose the video again or import the finished .dglesson.'
};

// No background reloads. Check again at the moment of the click, since a
// transfer can start between rendering the notification and a user action.
export function watchUpdates({build,$,text,busy,local}){
  if(!build)return;
  let checking=false,available=false,refresh,last;
  function paint(){
    const blocked=busy(),keep=local();
    const state=[available,blocked,keep].join();
    if(state===last)return;
    last=state;
    $('updateNotice').hidden=!available;
    $('reloadBuild').hidden=!available||blocked;
    const later='An update is available. This tab will keep working on its current version.';
    text('jobUpdate',available?later:'');
    text('updateMessage',blocked?later:keep?
      'An update is available. You can keep practicing here and open the new version in a new tab.':
      'A new version of Studio is available.');
    text('reloadBuild',keep?'Open new version ↗':'Refresh to update');
  }
  $('reloadBuild').onclick=()=>{
    if(!available||busy()){paint();return}
    if(local())window.open(location.href,'_blank','noopener');
    else location.reload();
  };
  async function check(){
    if(document.hidden||checking)return;
    checking=true;
    try{
      const res=await fetch('/version.json',{cache:'no-store',credentials:'omit',redirect:'error'});
      if(!res.ok)return;
      const data=await res.json();
      if(data.schema!==1||!/^[a-f0-9]{24}$/.test(data.revision))return;
      available=data.revision!==build;
      clearInterval(refresh);
      if(available)refresh=setInterval(paint,1000);
      paint();
    }catch{/* Offline studios can finish without checking for an update. */}
    finally{checking=false}
  }
  document.addEventListener('visibilitychange',check);
  window.addEventListener('focus',check);
  setInterval(check,60000);
  check();
}
