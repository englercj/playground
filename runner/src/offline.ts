// A credentialless navigation cannot reuse the app's service worker. Keep one inert
// document online so each disconnected build can still receive a brand-new sandbox.
declare const OFFLINE_DOCUMENT:string;
if(parent!==window && location.hash==='#offline-host'){
  window.addEventListener('message',event=>{
    if(event.source!==parent||event.origin!==location.origin)return;
    if(event.data?.type==='clear'){document.body.replaceChildren();return;}
    if(event.data?.type!=='offline-run'||typeof event.data.id!=='string'||
       !/^[a-f0-9-]{36}$/.test(event.data.id)||event.ports.length!==1)return;
    const frame=document.createElement('iframe');
    frame.title='Offline playground';
    frame.setAttribute('sandbox','allow-scripts');
    frame.style.cssText='width:100%;height:100%;border:0;display:block';
    frame.srcdoc=OFFLINE_DOCUMENT;
    frame.onload=()=>frame.contentWindow?.postMessage({type:'connect',id:event.data.id},'*',[event.ports[0]]);
    document.body.replaceChildren(frame);
  });
}
