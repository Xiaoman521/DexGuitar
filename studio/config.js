// Firebase Hosting serves the public SDK configuration at a reserved URL.
// The local Python host and other static hosts serve their own config file.
export async function webConfig(host,request=fetch){
  const hosted=host.endsWith('.web.app')||host.endsWith('.firebaseapp.com');
  const init='/__/firebase/init.json';
  const options={cache:'no-store'};
  let response=await request(hosted?init:'./config.json',options);
  if(!hosted&&!response.ok)response=await request(init,options);
  if(!response.ok)throw new Error('Missing Firebase web configuration. Check the setup guide.');
  const settings=await response.json();
  const {apiKey,projectId,appId,authDomain}=settings;
  const local=host==='127.0.0.1';
  if(!apiKey||!projectId||!appId||!authDomain||(!local&&(settings.emulators||settings.localEngine)))
    throw new Error('Invalid project configuration.');
  if(settings.emulators&&projectId!=='demo-dexguitar')
    throw new Error('Emulators require an isolated demo project.');
  return {...settings,socialLogin:!local||!!settings.emulators||settings.localOAuth===true};
}
