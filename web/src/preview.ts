import {cdnRuntimeUrl,defaultRuntime,isPixiCdnScript,type ProjectDocument} from '@pixi-playground/shared';
import {TraceMap,originalPositionFor} from '@jridgewell/trace-mapping';

export interface Log {level:string;message:string;ms:number;file?:string;line?:number;stack?:string;count?:number}
export interface Meter {value:number|null;hidden?:boolean;time:number}
export interface PreviewEvents {
  state:(message:string)=>void;logs:(rows:Log[])=>void;reset:()=>void;fps:(data:Meter)=>void;
}
const downloads=new Map<string,Promise<ArrayBuffer>>();
export function packBytes(path:string,digest:string) {
  let request=downloads.get(digest);
  if(!request) {
    request=(async()=>{
      const cache=await window.caches?.open('pixi-packs-v1').catch(()=>null);
      const cached=await cache?.match(path);
      const response=cached??await fetch(path,{credentials:'omit',referrerPolicy:'no-referrer'});
      if(!response.ok) throw Error('Pack unavailable: '+path);
      const bytes=await response.arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
      if(hash!==digest) {await cache?.delete(path);throw Error('Pack integrity check failed: '+path);}
      if(!cached) await cache?.put(path,new Response(bytes)).catch(()=>{});
      return bytes;
    })().catch(error=>{downloads.delete(digest);throw error;});
    downloads.set(digest,request);
  }
  return request;
}
async function legacyBytes(artifact:{url:string;sha256:string}){
  if(isPixiCdnScript(artifact.url))return packBytes(artifact.url,artifact.sha256);
  // Read pre-migration draft locks without requesting local mirrors.
  const {default:pins}=await import('../../migration/legacy-cdn.json');
  const path=(pins as Record<string,string>)[artifact.sha256];
  if(!path)return null;
  const {default:changes}=await import('../../migration/legacy-changes.json');
  const change=(changes as Record<string,{sha256?:string}>)[artifact.sha256];
  return packBytes('https://cdn.jsdelivr.net/npm/pixi.js@'+path,change?.sha256??artifact.sha256);
}
function classicUrl(url:string){
  const clean=url.trim();
  return clean.startsWith('//')?'https:'+clean:clean;
}
export class Preview {
  private generation=0;
  private worker=new Worker(new URL('./compiler.worker.ts',import.meta.url),{type:'module'});
  private timer=0;
  private rendered=-1;
  private port?:MessagePort;
  private id='';
  private started=0;
  private document?:ProjectDocument;
  private timeout=0;
  private still?:(url:string|null)=>void;
  private map?:TraceMap;
  private offlineHost=document.createElement('iframe');
  private offlineReady:Promise<void>;
  private onlineFrame?:HTMLIFrameElement;
  private tileSize?:ResizeObserver;
  constructor(private stage:HTMLElement,private events:PreviewEvents,private tile=false){
    this.offlineHost.title='Offline runner host';
    this.offlineHost.setAttribute('sandbox','allow-scripts');
    this.offlineHost.setAttribute('credentialless','');
    this.offlineHost.referrerPolicy='no-referrer';
    this.offlineHost.style.display='none';
    this.offlineReady=new Promise(resolve=>this.offlineHost.addEventListener('load',()=>resolve(),{once:true}));
    this.offlineHost.src='/preview.html#offline-host';
    this.stage.append(this.offlineHost);
    this.worker.onmessage=({data})=>{
      if(data.generation!==this.generation)return;
      if(data.error){this.fail(data.error,data.file,data.line);return;}
      void this.launch(data.generation,data.code,data.css,data.map).catch(error=>{if(data.generation===this.generation)this.fail(String(error));});
    };
    this.worker.onerror=event=>this.fail(event.message);
  }
  private fail(message:string,file?:string,line?:number){
    this.events.logs([{level:'error',ms:0,message,file,line}]);
    this.events.state(this.port?'Last successful run':'Build failed');
  }
  update(doc:ProjectDocument,mode:'open'|'edit'|'refresh',inputTime=performance.now()){
    const generation=++this.generation;
    this.document=doc;this.started=mode==='open'?0:inputTime;
    clearTimeout(this.timer);
    if(mode==='edit'&&!doc.settings.live){this.events.state('Live paused');return;}
    this.events.state('Building…');
    this.timer=window.setTimeout(()=>{
      if(doc.mode==='classic')void this.launch(generation,doc.files[doc.entry],'','').catch(error=>{if(generation===this.generation)this.fail(String(error));});
      else this.worker.postMessage({generation,document:doc});
    },mode==='edit'?300:0);
  }
  private async launch(gen:number,code:string,css:string,map:string){
    const doc=this.document!;
    const artifact=doc.runtime.kind==='classic'?doc.runtime.artifact:null;
    const pixi=await (doc.runtime.kind==='cdn' ? packBytes(cdnRuntimeUrl(doc.runtime),doc.runtime.digest)
      : doc.mode==='module' ? packBytes(cdnRuntimeUrl(defaultRuntime),defaultRuntime.digest)
      : artifact ? legacyBytes(artifact) : null);
    const imports:Record<string,string|ArrayBuffer>={};
    const scripts:string[]=[];
    for(const dep of doc.packages) {
      if(dep.kind==='classic') scripts.push(classicUrl(dep.url));
      else imports[dep.name]=dep.kind==='catalog'?await packBytes(dep.url,dep.digest):dep.url;
    }
    if(gen!==this.generation)return;
    this.release();
    this.map=map?new TraceMap(map):undefined;
    this.events.reset();this.events.state('Starting preview…');
    const frame=document.createElement('iframe');frame.title='Playground preview';
    frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('credentialless','');
    if(this.tile){
      frame.allow="autoplay 'none'";frame.tabIndex=-1;
      // Match the editor viewport used by the migration stills (1440 × 900 desktop).
      // The runner fits the whole primary canvas into the centered 16:9 area.
      const dimension=(n:unknown,fallback:number)=>typeof n==='number'&&n>0&&n<=4096?Math.round(n):fallback;
      const width=dimension(doc.settings.width,701),height=dimension(doc.settings.height,718);
      frame.style.width=width+'px';frame.style.height=height+'px';
      this.tileSize=new ResizeObserver(([entry])=>{
        const box=entry.contentRect;
        const scale=Math.max(640/width,360/height)*Math.min(box.width/640,box.height/360);
        frame.style.transform='translate(-50%, -50%) scale('+scale+')';
      });
      this.tileSize.observe(this.stage);
    }
    frame.referrerPolicy='no-referrer';frame.src='/preview.html';
    const id=crypto.randomUUID();this.id=id;
    const channel=new MessageChannel();this.port=channel.port1;
    let connected=false,measured=false;
    channel.port1.onmessage=({data})=>{
      if(this.id!==id || !data || data.id!==id)return;
      if(data.type==='connected'&&!connected){
        connected=true;
        channel.port1.postMessage({type:'start',id,payload:{tile:this.tile,mode:doc.mode,code,css,pixi,globalBuild:doc.runtime.kind==='cdn'&&doc.runtime.file.endsWith('.js'),imports,scripts,runtime:doc.runtime.kind==='classic'&&!artifact?doc.runtime.url:null}});
      }
      if(gen!==this.generation)return;
      if(data.type==='frame'&&!measured){
        measured=true;this.rendered=gen;
        const end=performance.now(),name=this.started===0?'pixi:navigation-to-frame':'pixi:edit-to-frame';
        if(!this.tile)performance.measure(name,{start:this.started,end,detail:{generation:gen}});
        this.events.state('Running');clearTimeout(this.timeout);
      }
      if(data.type==='ready'){if(doc.mode==='classic')this.rendered=gen;this.events.state('Running');clearTimeout(this.timeout);}
      if(data.type==='failed'){this.events.state('Preview failed');clearTimeout(this.timeout);}
      if(data.type==='still'){this.still?.(typeof data.url==='string'&&data.url.length<1_500_000&&data.url.startsWith('data:image/png;base64,')?data.url:null);}
      if(data.type==='fps'&&(data.value===null||Number.isFinite(data.value)&&data.value>=0&&data.value<2000))
        this.events.fps({value:data.value,hidden:data.hidden===true,time:performance.now()});
      if(data.type==='logs'&&Array.isArray(data.rows)&&data.rows.length<=40) {
        const rows:Log[]=[];
        for(const row of data.rows){
          if(!row||!['log','info','warn','error','debug'].includes(row.level)||typeof row.message!=='string'||!Number.isFinite(row.ms)) continue;
          const log:Log={level:row.level,message:row.message.slice(0,2500),ms:row.ms,stack:typeof row.stack==='string'?row.stack.slice(0,1800):undefined};
          if(Number.isSafeInteger(row.line)&&row.line>0 && row.line<10000000){
            const position=this.map?originalPositionFor(this.map,{line:row.line,column:Math.max(0,(row.column||1)-1)}):null;
            const file=position?.source?.replace(/^project:/,'')??(doc.mode==='classic'?doc.entry:'');
            if(Object.hasOwn(doc.files,file)){log.file=file;log.line=position?.line??row.line;}
          }
          rows.push(log);
        }
        if(Number.isSafeInteger(data.omitted)&&data.omitted>0)rows.push({level:'warn',ms:0,message:data.omitted+' messages omitted'});
        this.events.logs(rows);
      }
    };
    if(navigator.onLine){
      frame.addEventListener('load',()=>{if(this.id===id)frame.contentWindow?.postMessage({type:'connect',id},'*',[channel.port2]);},{once:true});
      this.onlineFrame=frame;this.stage.append(frame);
    }else{
      await this.offlineReady;
      if(this.id!==id)return;
      this.offlineHost.style.display='block';
      this.offlineHost.contentWindow?.postMessage({type:'offline-run',id},'*',[channel.port2]);
    }
    this.timeout=window.setTimeout(()=>{if(this.id===id)this.events.state('Preview timed out');},20000);
  }
  async capture() {
    if(!this.port||this.rendered!==this.generation)return null;
    const generation=this.generation;
    return new Promise<string|null>(resolve=>{
      const end=(url:string|null)=>{clearTimeout(timer);this.still=undefined;resolve(generation===this.generation?url:null);};
      const timer=setTimeout(()=>end(null),350);
      this.still=end;this.port!.postMessage({id:this.id,type:'capture'});
    });
  }
  private release(){
    clearTimeout(this.timeout);this.still?.(null);this.port?.close();this.port=undefined;
    this.tileSize?.disconnect();this.tileSize=undefined;
    this.id='';this.onlineFrame?.remove();this.onlineFrame=undefined;
    this.offlineHost.style.display='none';this.offlineHost.contentWindow?.postMessage({type:'clear'},'*');
    this.rendered=-1;
  }
  stop(){this.generation++;clearTimeout(this.timer);this.release();this.events.state('Stopped');}
  dispose(){this.stop();this.offlineHost.remove();this.worker.terminate();}
}
