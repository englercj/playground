type Start = {
  tile?:boolean|'capture'; mode:'module'|'classic'; code:string; css:string; pixi?:ArrayBuffer; globalBuild?:boolean;
  imports:Record<string,string | ArrayBuffer>; scripts:string[]; runtime?:string|null;
};
function externalUrl(target:string) {
  const url=new URL(target);
  if(url.protocol!=='https:'||url.username||url.password)throw Error('External scripts require HTTPS URLs without credentials.');
  return url.href;
}
function bounded(value:unknown,depth=0,seen=new WeakSet<object>()):string {
  if(typeof value==='string') return value.slice(0,1400);
  if(!value || typeof value!=='object') return typeof value==='function'?'[function]':String(value).slice(0,200);
  if(depth===2 || seen.has(value)) return '[…]';
  seen.add(value);
  try {
    const list=[];
    for(const key in value) {
      if(list.length===8) break;
      const d=Object.getOwnPropertyDescriptor(value,key);
      if(d) list.push(key.slice(0,100)+': '+('value' in d?bounded(d.value,depth+1,seen):'[accessor]'));
    }
    return '{'+list.join(', ')+'}';
  } catch {return '[object]';}
}
function run(port:MessagePort,id:string) {
  let received=false, sequence=0, omitted=0, capture=false;
  let pending:object[]=[];
  let entryUrl='';
  const started=performance.now();
  const send=(type:string,data:object={})=>port.postMessage({id,type,...data});
  const report=(level:string,message:string,stack?:string)=>{
    if(pending.length>=40) {omitted++;return;}
    const location=entryUrl && stack?.split('\n').map(line=>line.slice(line.indexOf(entryUrl)+entryUrl.length)).find(line=>/^:\d+:\d+/.test(line));
    const [,line,column]=location?.match(/^:(\d+):(\d+)/)??[];
    pending.push({seq:++sequence,ms:Math.round(performance.now()-started),level,message:message.slice(0,2500),
      stack:stack?.slice(0,1800),line:Number(line)||undefined,column:Number(column)||undefined});
  };
  function flush() {
    if(pending.length || omitted) send('logs',{rows:pending,omitted});
    pending=[];omitted=0;
  }
  const timer=setInterval(flush,200);
  window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
  for(const level of ['log','info','debug','warn','error'] as const) {
    const original=console[level].bind(console);
    console[level]=(...args:unknown[])=>{
      original(...args);
      if(pending.length>=40) {omitted++;return;}
      report(level,args.slice(0,8).map(arg=>bounded(arg)).join(' '),new Error().stack);
    };
  }
  window.addEventListener('error',(event:Event)=>{
    if(event instanceof ErrorEvent) report('error',event.message,event.error instanceof Error?event.error.stack:undefined);
    else {const target=event.target as HTMLImageElement;report('error','Resource failed: '+(target?.src||'unknown'));}
  },true);
  window.addEventListener('unhandledrejection',event=>report('error',event.reason instanceof Error?event.reason.message:bounded(event.reason),event.reason?.stack));
  window.addEventListener('securitypolicyviolation',event=>report('error','Blocked by browser policy: '+event.blockedURI));
  async function start(data:Start) {
    if(data.tile){
      // The first sandbox navigation can finish before its parent lays out the
      // iframe. Some playgrounds read innerWidth/innerHeight only at startup.
      do {await new Promise(requestAnimationFrame);} while(!innerWidth||!innerHeight);
    }
    if(data.tile===true){
      const fail=()=>send('failed');
      window.addEventListener('error',fail,{once:true});
      window.addEventListener('unhandledrejection',fail,{once:true});
    }
    const nonce=crypto.randomUUID().replaceAll('-','');
    const policy=document.createElement('meta');
    policy.httpEquiv='Content-Security-Policy';
    // The edge policy limits loopback media to the configured local test server.
    const resources=location.hostname==='127.0.0.1'?'https: http://127.0.0.1:*':'https:';
    policy.content=[
      "default-src 'none'", "script-src 'nonce-"+nonce+"' 'unsafe-eval' blob: https:",
      "connect-src blob: wss: "+resources, "style-src 'unsafe-inline'", "img-src data: blob: "+resources,
      "media-src data: blob: https:", "font-src data: blob: https:", "base-uri 'none'", "form-action 'none'"
    ].join('; ');
    document.head.append(policy);
    if(data.code.length>16*1024*1024) throw Error('Preview program is too large.');
    const css=document.createElement('style');
    css.textContent=data.css;
    if(data.tile)css.textContent+=`
      html,body{background:#17181c!important;overflow:hidden!important}
      body *{visibility:hidden!important}
      body canvas[data-tile-canvas]{
        visibility:visible!important;position:fixed!important;inset:0!important;margin:auto!important;
        width:min(100vw, 1600vh / 9)!important;height:min(100vh, 900vw / 16)!important;
        max-width:none!important;max-height:none!important;transform:none!important;
        object-fit:contain!important;object-position:center!important;
      }
    `;
    document.head.append(css);
    const asBlob=(bytes:string|ArrayBuffer)=>URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
    async function classic(src:string) {
      await new Promise<void>((resolve,reject)=>{
        const script=document.createElement('script');script.crossOrigin='anonymous';script.referrerPolicy='no-referrer';
        script.src=src;script.onload=()=>resolve();script.onerror=()=>reject(Error('Could not load script: '+src));document.head.append(script);
      });
    }
    let interval=0,lastDraw=-1,observed=false;
    let samples:number[]=[],sampleStart=performance.now(),lastSend=sampleStart;
    function tick(now:number) {
      interval++;
      if(now-lastSend>=250) {
        samples=samples.filter(time=>time>now-1000);
        const elapsed=Math.min(now-sampleStart,1000);
        if(observed && elapsed>=800 && !document.hidden)send('fps',{value:Math.round(samples.length*1000/elapsed)});
        lastSend=now;
      }
      requestAnimationFrame(tick);
    }
    if(!data.tile){
      document.addEventListener('visibilitychange',()=>{
        samples=[];sampleStart=performance.now();
        if(observed)send('fps',{value:null,hidden:document.hidden});
      });
      requestAnimationFrame(tick);
    }
    const captureCanvas=(canvas:HTMLCanvasElement|null)=>{
      capture=false;
      try {
        if(!canvas?.width||!canvas.height) throw Error();
        const still=document.createElement('canvas');still.width=640;still.height=360;
        const ctx=still.getContext('2d')!;
        const scale=Math.min(still.width/canvas.width,still.height/canvas.height);
        const width=Math.round(canvas.width*scale),height=Math.round(canvas.height*scale);
        ctx.fillStyle='#17181c';ctx.fillRect(0,0,still.width,still.height);
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(canvas,Math.floor((still.width-width)/2),Math.floor((still.height-height)/2),width,height);
        send('still',{url:still.toDataURL('image/png')});
      } catch {send('still',{url:null});}
    };
    function showTile(canvas:HTMLCanvasElement){
      canvas.setAttribute('data-tile-canvas','');
    }
    function rendered(canvas:HTMLCanvasElement) {
      if(!canvas || canvas!==document.querySelector('canvas') || !canvas.isConnected) return;
      if(!observed){observed=true;if(data.tile)showTile(canvas);send('frame');}
      if(capture) captureCanvas(canvas);
      if(data.tile)return;
      if(lastDraw!==interval && !document.hidden){lastDraw=interval;samples.push(performance.now());}
    }
    // v4–7 use a view and a positional render texture or options. v8 uses a canvas and target.
    // Global and module builds can expose the same render method through several classes.
    type PixiExports=Record<string,{prototype:object}>;
    function observeRenderers(pack:PixiExports){
      const patched=new Set();
      for(const name of ['WebGLRenderer','WebGPURenderer','CanvasRenderer','Renderer']){
        let proto=pack[name]?.prototype;
        while(proto && !Object.hasOwn(proto,'render'))proto=Object.getPrototypeOf(proto);
        if(!proto || patched.has(proto))continue;
        const descriptor=Object.getOwnPropertyDescriptor(proto,'render');
        if(!descriptor?.writable || typeof descriptor.value!=='function')continue;
        patched.add(proto);
        const original=descriptor.value;
        type Renderer={canvas?:HTMLCanvasElement;view?:HTMLCanvasElement;renderingToScreen?:boolean};
        type Scene={visible?:boolean;container?:{visible:boolean};target?:unknown};
        type Destination={renderTexture?:unknown;baseTexture?:unknown};
        Object.defineProperty(proto,'render',{...descriptor,value:function(this:Renderer,...args:[Scene,Destination?]){
          const [scene,destination]=args;
          const offscreen=scene?.target || destination?.renderTexture || destination?.baseTexture;
          const result=original.apply(this,args);
          if(!offscreen && this.renderingToScreen!==false && (scene?.container??scene)?.visible!==false){
            const canvas=this.canvas??this.view;
            if(canvas)rendered(canvas);
          }
          return result;
        }});
      }
    }
    if(data.mode==='module') {
      if(!(data.pixi instanceof ArrayBuffer)) throw Error('Pixi runtime unavailable.');
      let pixi=asBlob(data.pixi);
      if(data.globalBuild){
        await classic(pixi);
        const library=(globalThis as typeof globalThis & {PIXI?:object}).PIXI;
        if(!library)throw Error('PixiJS browser build did not expose PIXI.');
        const names=Object.keys(library).filter(name=>/^[A-Za-z_$][\w$]*$/.test(name)&&name!=='default');
        pixi=asBlob('export default globalThis.PIXI;\n'+names.map((name,i)=>
          'const e'+i+'=globalThis.PIXI['+JSON.stringify(name)+'];export {e'+i+' as '+name+'};').join('\n'));
      }
      const imports:Record<string,string>={'pixi.js':pixi};
      for(const [name,url] of Object.entries(data.imports)) imports[name]=typeof url==='string'?externalUrl(url):asBlob(url);
      const map=document.createElement('script');map.type='importmap';map.nonce=nonce;map.textContent=JSON.stringify({imports});document.head.append(map);
      observeRenderers(await import(/* @vite-ignore */pixi));
    } else {
      try {
        if(data.pixi instanceof ArrayBuffer) await classic(asBlob(data.pixi));
        else if(data.runtime) await classic(externalUrl(data.runtime));
        else throw Error('The original Pixi runtime could not be resolved.');
        const library=(globalThis as typeof globalThis & {PIXI?:PixiExports}).PIXI;
        if(library)observeRenderers(library);
      } catch(error) {
        if(data.tile===true)throw error;
        report('error',String(error));
      }
    }
    for(const script of data.scripts) {
      try{await classic(externalUrl(script));}
      catch(error){if(data.tile===true||data.mode!=='classic')throw error;report('error',String(error));}
    }
    entryUrl=asBlob(data.code);
    if(data.mode==='module') await import(/* @vite-ignore */entryUrl); else await classic(entryUrl);
    if(data.tile && !observed){
      // Script load can finish before an asynchronous application adds its canvas.
      while(!document.querySelector('canvas'))await new Promise(requestAnimationFrame);
      showTile(document.querySelector('canvas')!);
      await new Promise(requestAnimationFrame);
    }
    send('ready');
    port.addEventListener('message',event=>{
      if(event.data?.id!==id || event.data?.type!=='capture') return;
      // Read WebGL during rendering, before the browser clears the drawing buffer.
      capture=true;
      if(data.mode==='classic'||data.tile==='capture')setTimeout(()=>{if(capture)captureCanvas(document.querySelector('canvas'));},220);
    });
  }
  port.onmessage=event=>{
    if(received || event.data?.id!==id)return;
    if(event.data.type==='resolve-npm'){
      received=true;
      const policy=document.createElement('meta');policy.httpEquiv='Content-Security-Policy';
      policy.content="default-src 'none'; connect-src https://esm.sh; base-uri 'none'; form-action 'none'";
      document.head.append(policy);
      void Promise.all((event.data.urls as string[]).map(async target=>{
        const url=new URL(target);if(url.origin!=='https://esm.sh'||url.username||url.password)throw Error('Invalid npm resolver.');
        const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
        await r.body?.cancel();
        if(!r.ok||!/(?:javascript|ecmascript)/i.test(r.headers.get('content-type')??''))throw Error('Could not resolve '+url.pathname+' ('+r.status+').');
        const header=r.headers.get('x-typescript-types');
        const types=header?new URL(header,url):null;
        if(!types||types.origin!==url.origin||types.username||types.password)return {url:target};
        return {url:target,typesUrl:types.href,declarations:await readDeclarations(types).catch(()=>undefined)};
      })).then(results=>send('resolution',{results}),error=>send('resolution',{error:String(error)}));
      return;
    }
    if(event.data.type!=='start')return;
    received=true;
    start(event.data.payload).catch(error=>{report('error',String(error),error?.stack);flush();send('failed');});
  };
  send('connected',{width:innerWidth,height:innerHeight});
}
async function readDeclarations(url:URL){
  const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4000)});
  if(!r.ok||!r.body||/text\/html/i.test(r.headers.get('content-type')??'')){await r.body?.cancel();return;}
  const reader=r.body.getReader(),decoder=new TextDecoder();let total=0,text='';
  while(true){
    const part=await reader.read();if(part.done)return text+decoder.decode();
    total+=part.value.byteLength;if(total>262144){await reader.cancel();return;}
    text+=decoder.decode(part.value,{stream:true});
  }
}
if(parent!==window && location.hash!=='#offline-host') {
  const connect=(event:MessageEvent)=>{
    if(event.source!==parent || event.origin!==location.origin || event.data?.type!=='connect' ||
       typeof event.data.id!=='string' || !/^[a-f0-9-]{36}$/.test(event.data.id) || event.ports.length!==1) return;
    window.removeEventListener('message',connect);run(event.ports[0],event.data.id);
  };
  window.addEventListener('message',connect);
}
