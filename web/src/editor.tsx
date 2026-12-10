import {useEffect,useLayoutEffect,useRef,useState} from 'preact/hooks';
import {lazy,Suspense} from 'preact/compat';
import {starterDocument,validateDocument,validateTitle,type ProjectDocument} from '@pixi-playground/shared';
import {RefreshCw,Maximize,Terminal,PanelLeftOpen,Pencil,Check,X,Share2} from 'lucide-preact';
import {api,ApiError,consumeReturn,environment,projectPath,publicationNotice,signIn,signedIn,signOut,type Library,type Mutation,type Snapshot,type Summary} from './client';
import {Brand,Menu,Missing,Modal} from './ui';
import {loadDraft,saveDraft,type Draft} from './drafts';
import {linkedLine} from './routes';
import {Preview,externalOrigins,type Log,type Meter} from './preview';
import {Files} from './files';
import {Packages} from './packages';
import {Uploads} from './uploads';
const Code=lazy(()=>import('./code'));
const starter=():Draft=>({document:starterDocument(),active:'src/main.ts',line:1,title:'Untitled playground',description:'',visibility:'public',tags:[],dirty:false});
const label=(e:unknown)=>e instanceof Error?e.message:String(e);
function mergeRows(old:Log[],next:Log[]):Log[]{
  const rows=[...old];
  for(const row of next){
    const prev=rows.at(-1);
    if(prev&&prev.message===row.message&&prev.level===row.level&&prev.file===row.file&&prev.line===row.line)
      rows[rows.length-1]={...prev,count:(prev.count??1)+1};
    else rows.push(row);
  }
  if(rows.length>500)rows.splice(0,rows.length-499,{level:'warn',ms:0,message:(rows.length-499)+' messages omitted'});
  return rows;
}
const phoneQuery='(max-width: 759px)';
export function Editor({slug:initialSlug}:{slug?:string}){
  const [slug,setSlug]=useState(initialSlug),[saved,setSaved]=useState<Snapshot|null>(null),[draft,setDraft]=useState<Draft|null>(null);
  const [lib,setLib]=useState<Library|null>(null),[sessionReady,setSessionReady]=useState(false);
  const [published,setPublished]=useState(true),[status,setStatus]=useState(''),[error,setError]=useState(''),[loadError,setLoadError]=useState(''),[missing,setMissing]=useState(false),[retry,setRetry]=useState(0);
  const [panel,setPanel]=useState(''),[intent,setIntent]=useState(''),[busy,setBusy]=useState(false);
  const [phone,setPhone]=useState(matchMedia(phoneQuery).matches),[tab,setTab]=useState('Preview'),[codeMounted,mountCode]=useState(!phone);
  const [tree,setTree]=useState(true),[tabs,setTabs]=useState<string[]>([]),[split,setSplit]=useState(Number(localStorage.getItem('pixi.split'))||51);
  const [titleEdit,setTitleEdit]=useState<string|null>(null),titleButton=useRef<HTMLButtonElement>(null),[titleBusy,setTitleBusy]=useState(false);
  const [reveal,setReveal]=useState({path:'',line:1,tick:0}),[clipboard,setClipboard]=useState('');
  const [run,setRun]=useState('Opening…'),[logs,setLogs]=useState<Log[]>([]),[meters,setMeters]=useState<Meter[]>([]),[consoleOpen,setConsoleOpen]=useState(false),[severity,setSeverity]=useState('all'),[search,setSearch]=useState('');
  const [knownOrigins,setKnownOrigins]=useState<string[]>([]),[media,setMedia]=useState(''),[extraOrigin,setExtraOrigin]=useState('');
  const [lineage,setLineage]=useState<{parent:Summary|null;children:Summary[];sourceUnavailable:boolean}|null>(null);
  const [stale,setStale]=useState(false),[pendingReturn,setPendingReturn]=useState<string|null>(null);
  const moved=useRef(new Map<string,string>());
  const inputKeys=useRef(new Map<string,string>());
  const stage=useRef<HTMLDivElement>(null),preview=useRef<Preview|null>(null),view=useRef<HTMLElement>(null),fallback=useRef<HTMLTextAreaElement>(null);
  const consoleButton=useRef<HTMLButtonElement>(null),cursor=useRef(1);
  function cursorLine(){
    const input=fallback.current;
    return input?input.value.slice(0,input.selectionStart).split('\n').length:cursor.current;
  }
  const draftRef=useRef(draft),slugRef=useRef(slug);draftRef.current=draft;slugRef.current=slug;
  const key=()=>slugRef.current?'p:'+slugRef.current:'new';
  const owner=!!lib&&saved?.owner?.id===lib.account.id;
  const close=()=>{setPanel('');setError('');setClipboard('');};
  const fail=(err:unknown)=>setError(label(err));
  function chooseTab(t:string){setTab(t);if(t==='Code')mountCode(true);}
  function persist(d:Draft){
    setStatus('Saving on this device…');
    const stored={...d,line:cursor.current};
    void saveDraft(key(),stored).then(()=>{if(draftRef.current===d)setStatus(d.dirty?'Edited · On this device':slugRef.current?'Saved':'On this device');}).catch(()=>setStatus('Device storage unavailable'));
  }
  const value=(d:Draft)=>{draftRef.current=d;setDraft(d);};
  function change(patch:Partial<Draft>,editTime=performance.now()){
    const d=draftRef.current;if(!d)return;
    const next={...d,...patch,dirty:true};value(next);persist(next);
    if(patch.document)preview.current?.update(next.document,knownOrigins,'edit',editTime);
  }
  function file(path:string,line?:number){
    const d=draftRef.current;if(!d||!Object.hasOwn(d.document.files,path))return;
    const next={...d,active:path};value(next);cursor.current=line??1;persist(next);
    setTabs(list=>list.includes(path)?list:[...list,path]);if(phone)chooseTab('Code');
    if(line!==undefined)setReveal({path,line,tick:performance.now()});
  }
  async function refreshLibrary(){const list=await api<Library>('/me/playgrounds','GET',undefined,true);setLib(list);return list;}
  useEffect(()=>{
    const mq=matchMedia(phoneQuery);function adapt(){setPhone(mq.matches);if(!mq.matches)mountCode(true);}
    mq.addEventListener('change',adapt);return()=>mq.removeEventListener('change',adapt);
  },[]);
  useLayoutEffect(()=>{
    if(!stage.current)return;
    const controller=new Preview(stage.current,{state:setRun,logs:rows=>setLogs(old=>mergeRows(old,rows)),reset:()=>{setLogs([]);setMeters([]);},fps:m=>{setMeters(old=>[...old.filter(e=>e.time>=m.time-10000),m].slice(-42));setStale(false);}});
    preview.current=controller;return()=>{controller.dispose();preview.current=null;};
  },[retry,missing]);
  useEffect(()=>{
    let active=true;
    const session=(async()=>{if(await signedIn())await refreshLibrary();if(active)setPendingReturn(consumeReturn());})()
      .catch(fail).finally(()=>{if(active)setSessionReady(true);});
    void session;
    void environment().then(c=>{if(active)setMedia(c.mediaOrigin??'');}).catch(fail);
    async function load(){
      setLoadError('');
      const local=loadDraft(initialSlug?'p:'+initialSlug:'new').catch(()=>undefined);
      let snapshot:Snapshot|null=null;
      if(initialSlug){
        const privateRead=new URLSearchParams(location.search).has('owner');
        try{snapshot=await api<Snapshot>((privateRead?'/me':'')+projectPath(initialSlug),'GET',undefined,privateRead);}
        catch(e){if(!active)return;if(e instanceof ApiError&&e.status===404){setMissing(true);return;}
          const cached=await local;if(!cached)throw e;
          setError(label(e)+' · Opened the draft on this device.');
        }
      }
      const cached=await local;if(!active)return;
      const baseline=snapshot?{...starter(),document:snapshot.document,active:snapshot.document.entry,title:snapshot.title||'Untitled playground',description:snapshot.description??'',tags:snapshot.tags,visibility:snapshot.visibility}:starter();
      const d=cached&&(!initialSlug||cached.dirty||!snapshot)?cached:baseline;
      validateDocument(d.document,{allowOversized:true});
      if(!Object.hasOwn(d.document.files,d.active))d.active=d.document.entry;
      const link=linkedLine(location.hash,d.document.files);
      if(link&&'missing' in link)setStatus('Linked file unavailable');
      else if(link?.path){d.active=link.path;d.line=link.line;chooseTab('Code');}
      setSaved(snapshot);value(d);setTabs([...new Set([d.document.entry,d.active])]);
      cursor.current=d.line;setReveal({path:d.active,line:d.line,tick:performance.now()});
      if(!(link&&'missing'in link))setStatus(initialSlug?(d.dirty?'Edited · On this device':'Saved'):'');
      if(!initialSlug)persist(d);
      preview.current?.update(d.document,[],'open');
    }
    void load().catch(e=>{if(active)setLoadError(label(e));});
    return()=>{active=false;};
  },[retry]);
  useEffect(()=>{if(draft)document.title=draft.title+' · Pixi Playground';},[draft?.title]);
  useEffect(()=>{
    function visitLine(){
      const d=draftRef.current;if(!d)return;
      const link=linkedLine(location.hash,d.document.files);
      if(link?.path)file(link.path,link.line);
      else if(link&&'missing' in link)setStatus('Linked file unavailable');
    }
    addEventListener('hashchange',visitLine);return()=>removeEventListener('hashchange',visitLine);
  },[phone]);
  useEffect(()=>{
    if(draft&&sessionReady&&pendingReturn){
      const action=pendingReturn;setPendingReturn(null);
      if(!lib){setError('Sign-in did not complete. Your draft is still here.');return;}
      if(action==='Uploads')setPanel('Uploads');
      else if(['Save','Fork','Claim'].includes(action))void mutate(action);
    }
  },[pendingReturn,sessionReady,!!draft,lib]);
  useEffect(()=>{const timer=setInterval(()=>{const m=meters.at(-1);if(m&&performance.now()-m.time>1800)setStale(true);},1000);return()=>clearInterval(timer);},[meters.at(-1)?.time]);
  useEffect(()=>{
    const keyboard=(e:KeyboardEvent)=>{if(!(e.metaKey||e.ctrlKey)||!draft)return;
      if(e.key.toLowerCase()==='s'){e.preventDefault();if(!busy)void mutate(!slug||owner?'Save':'Fork');}
      if(e.key==='Enter'){e.preventDefault();preview.current?.update(draft.document,knownOrigins,'refresh');}};
    addEventListener('keydown',keyboard);return()=>removeEventListener('keydown',keyboard);
  });
  useEffect(()=>{
    if(!fallback.current||!draft||reveal.path!==draft.active)return;
    const offset=draft.document.files[draft.active].split('\n').slice(0,reveal.line-1).reduce((n,l)=>n+l.length+1,0);
    fallback.current.setSelectionRange(offset,offset);fallback.current.scrollTop=Math.max(0,(reveal.line-3)*21);
  },[reveal,tab,codeMounted]);
  useEffect(()=>{if(panel==='Project details'&&slug){let active=true;setLineage(null);api<typeof lineage>(projectPath(slug)+'/lineage').then(v=>{if(active)setLineage(v);}).catch(fail);return()=>{active=false;};}},[panel,slug]);
  async function beginLogin(action:string){
    try{
      if(draftRef.current)await saveDraft(key(),{...draftRef.current,line:cursor.current});
      await signIn(action);
    }catch(e){fail(e);}
  }
  async function mutate(action:string){
    const d=draftRef.current;if(!d||busy)return;
    const resumeUploads=panel==='Uploads';
    setError('');
    if(!sessionReady)return;
    if(!lib){setIntent(action);setPanel('Sign in');return;}
    setBusy(true);
    try{
      const url=slug?projectPath(slug):'/playgrounds';
      const body=action==='Claim'?{}:{document:d.document,title:d.title,description:d.description,tags:d.tags,visibility:d.visibility,still:await preview.current?.capture()??undefined};
      const result=await api<Mutation>(url+(action==='Claim'?'/claim':action==='Fork'?'/forks':''),slug&&action==='Save'?'PUT':'POST',body);
      setSaved(result.snapshot);setPublished(result.published);
      const current=draftRef.current!;
      const next={...current,dirty:action==='Claim'?current.dirty:current!==d};
      if(result.slug!==slug){
        const oldKey=key();await saveDraft('p:'+result.slug,next);
        if(!slug)await saveDraft(oldKey,null);
        setSlug(result.slug);slugRef.current=result.slug;history.replaceState(null,'','/p/'+encodeURIComponent(result.slug));
      }
      value(next);persist(next);close();
      const pending=publicationNotice(result);if(pending)setError('Saved to My playgrounds. '+pending);
      await refreshLibrary();
      if(resumeUploads)setPanel('Uploads');
    }catch(e){fail(e);
      if(action==='Claim'&&slug&&e instanceof ApiError&&e.status===409)setSaved(await api<Snapshot>(projectPath(slug)));
    }finally{setBusy(false);}
  }
  async function metadata(kind:'title'|'visibility',v:string){
    try{
      const text=kind==='title'?validateTitle(v):v;
      if(kind==='title'&&text===draft?.title){setTitleEdit(null);titleButton.current?.focus();return;}
      setTitleBusy(true);
      setError('');
      if(slug){const result=await api<Mutation>(projectPath(slug)+'/'+kind,'PATCH',{[kind]:text});setSaved(result.snapshot);setPublished(result.published);setError(publicationNotice(result));}
      const d={...draftRef.current!,[kind]:text,dirty:!slug||draftRef.current!.dirty};value(d);persist(d);setTitleEdit(null);queueMicrotask(()=>titleButton.current?.focus());
    }catch(e){fail(e);}finally{setTitleBusy(false);}
  }
  const show=(p:string)=>{close();setPanel(p);};
  const copy=async(url:string)=>{try{await navigator.clipboard.writeText(url);setStatus('Copied link');}catch{setClipboard(url);}};
  const touch=phone||matchMedia('(pointer:coarse)').matches;
  const rerun=()=>{if(draft)preview.current?.update(draft.document,knownOrigins,'refresh');};
  const updateSplit=(n:number)=>{const width=Math.max(28,Math.min(75,n));setSplit(width);localStorage.setItem('pixi.split',String(width));};
  if(missing)return <Missing/>;
  const doc=draft?.document,active=draft?.active??'',src=doc?.files[active]??'',meter=meters.at(-1);
  const ceiling=Math.max(60,...meters.map(m=>m.value??0));
  const graph=meters.map(m=>(80-80*((meter?.time??m.time)-m.time)/10000).toFixed(1)+','+(23-22*(m.value??0)/ceiling).toFixed(1)).join(' ');
  if(doc)for(const path of tabs){
    if(!inputKeys.current.has(path))inputKeys.current.set(path,crypto.randomUUID());
  }
  const canUpload=!!(lib&&saved&&owner);
  const shareURL=slug?new URL('/p/'+encodeURIComponent(slug),location.origin).href:'';
  const errors=logs.filter(row=>row.level==='error').length;
  const requested=doc?externalOrigins(doc).filter(o=>o!==media&&!knownOrigins.includes(o)):[];
  return <main class={'editor '+(phone?'phone':'')} data-view={tab}
    onDragOver={e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();}}
    onDrop={e=>{if(e.dataTransfer?.files.length){e.preventDefault();show('Uploads');}}}
    onPaste={e=>{if(e.clipboardData?.files.length){e.preventDefault();show('Uploads');}}}>
    <header class="top"><Brand/><div class="identity">
      {titleEdit!==null?<form class="inline-title" onSubmit={e=>{e.preventDefault();void metadata('title',titleEdit);}}>
        <input value={titleEdit} aria-label="Playground title" autoFocus disabled={titleBusy} onInput={e=>setTitleEdit(e.currentTarget.value)} onKeyDown={e=>{if(e.isComposing&&e.key==='Enter')e.preventDefault();if(e.key==='Escape'){setTitleEdit(null);queueMicrotask(()=>titleButton.current?.focus());}}}/>
        <button class="tool" aria-label="Save title" disabled={titleBusy}><Check size={17}/></button><button type="button" class="tool" aria-label="Cancel title edit" onClick={()=>{setTitleEdit(null);queueMicrotask(()=>titleButton.current?.focus());}}><X size={17}/></button></form>:
      (!slug||owner)?<button class="title-button" ref={titleButton} onClick={()=>setTitleEdit(draft?.title??'')} disabled={!draft}>{draft?.title??'Opening playground…'} <Pencil size={13}/></button>:<strong>{draft?.title??'Opening playground…'}</strong>}
      <div class="sub">{saved?.owner?<a href={'/u/'+saved.owner.id}>{saved.owner.displayName}</a>:saved?<button class="byline" onClick={()=>show('Claim')}>Unclaimed</button>:status||'Local draft'}</div>
    </div><span class="grow"/><button class="share" onClick={()=>show('Share')}><Share2 size={15}/>Share</button>
    <button class="primary" disabled={!sessionReady||!doc||busy} onClick={()=>mutate(!slug||owner?'Save':'Fork')}>{busy?'Saving…':!slug||owner?'Save':'Fork'}</button>
    <Menu label="Playground actions" items={[['Project details',()=>show('Project details')],['Share',()=>show('Share')],['My playgrounds',()=>location.assign('/me')],['Keyboard shortcuts',()=>show('Keyboard shortcuts')],['Stop preview',()=>preview.current?.stop()],...(owner?[['Delete playground',()=>show('Delete')] as [string,()=>void]]:[]),[lib?'Sign out':'Sign in',()=>lib?void signOut().catch(fail):(setIntent('account'),show('Sign in'))]]}/>
    </header>
    <div class="mobile-tabs">{['Preview','Code','Files'].map(t=><button aria-pressed={t===tab} onClick={()=>chooseTab(t)}>{t}</button>)}</div>
    {loadError&&<p role="alert">{loadError} <button onClick={()=>setRetry(n=>n+1)}>Retry</button></p>}
    {error&&!panel&&<div class="notice" role="alert">{error}<button class="tool" aria-label="Dismiss error" onClick={()=>setError('')}><X size={14}/></button></div>}
    <div class="work" style={{'--split':split+'%'} as Record<string,string>}>
      <div class="left">{doc&&<aside class={'tree '+(!tree?'collapsed':'')}>
        <Files doc={doc} phone={phone} active={active} open={p=>file(p)} collapse={()=>setTree(false)} panel={show} change={(document,move)=>{
          const current=draftRef.current!,path=move?.(current.active)??current.active;
          const selected=Object.hasOwn(document.files,path)?path:document.entry;
          moved.current=new Map(move?Object.keys(current.document.files).filter(p=>move(p)&&move(p)!==p).map(p=>[move(p),p]):[]);
          for(const [next,old] of moved.current){const id=inputKeys.current.get(old);if(id)inputKeys.current.set(next,id);}
          for(const old of inputKeys.current.keys())if(!Object.hasOwn(document.files,old))inputKeys.current.delete(old);
          change({document,active:selected});setTabs(t=>[...new Set([...t.map(p=>move?.(p)??p).filter(p=>Object.hasOwn(document.files,p)),selected])]);
        }}/></aside>}
        <section class="code-pane"><div class="tabs">{!tree&&<button class="tool" aria-label="Show Files" onClick={()=>setTree(true)}><PanelLeftOpen size={17}/></button>}
          {tabs.map(path=><button title={path} class={path===active?'selected':''} onClick={()=>file(path)}>{path.split('/').at(-1)}</button>)}</div>
          <div class="crumb">{active}</div>
          {doc&&codeMounted&&(touch?<><select aria-label="Active file" value={active} onChange={e=>file(e.currentTarget.value)}>{Object.keys(doc.files).map(p=><option>{p}</option>)}</select>
            {tabs.filter(path=>Object.hasOwn(doc.files,path)).map(path=><textarea key={inputKeys.current.get(path)} hidden={path!==active} class="source-input" aria-label="Source editor" ref={path===active?fallback:undefined} spellcheck={false} autocapitalize="off" autocorrect="off" value={doc.files[path]} onSelect={e=>{cursor.current=e.currentTarget.value.slice(0,e.currentTarget.selectionStart).split('\n').length;}}
              onInput={e=>{const input=e.currentTarget;cursor.current=input.value.slice(0,input.selectionStart).split('\n').length;change({document:{...doc,files:{...doc.files,[path]:input.value}}},performance.now());}}/>)}</>:
              <Suspense fallback={<p>Loading editor…</p>}><Code doc={doc} allowNpm={knownOrigins.includes('https://esm.sh')} moved={moved.current} active={active} reveal={reveal} cursor={l=>{cursor.current=l;}} open={file} edit={(path,text,time)=>{const latest=draftRef.current!.document;change({document:{...latest,files:{...latest.files,[path]:text}}},time);}}/></Suspense>)}
        </section>
      </div>
      <div class="divider" role="separator" aria-label="Resize editor panes" aria-orientation="vertical" aria-valuenow={Math.round(split)} tabIndex={0}
        onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();updateSplit(split+(e.key==='ArrowRight'?2:-2));}}} onDblClick={()=>updateSplit(51)}
        onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))updateSplit(100*e.clientX/innerWidth);}}/>
      <section class="preview" ref={view} inert={phone&&tab!=='Preview'}><div class="bar preview-bar"><b>Preview</b><button class="live" aria-pressed={doc?.settings.live??false} onClick={()=>doc&&change({document:{...doc,settings:{...doc.settings,live:!doc.settings.live}}})}>Live</button><small>{doc?.settings.width&&doc?.settings.height?doc.settings.width+' × '+doc.settings.height:'Auto size'}</small><span class="grow"/>
        <span class="fps" tabIndex={0} title="Preview FPS">{run==='Stopped'||meter?.hidden?'Paused':stale?'Stale':meter?.value??'—'} {meter?.measure??'FPS'}
          <svg viewBox="0 0 80 24" aria-hidden="true"><defs><linearGradient id="fps-fill" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#80efbc" stop-opacity=".5"/><stop offset="1" stop-color="#80efbc" stop-opacity="0"/></linearGradient></defs>
            {graph&&<polygon points={graph+' 80,24 '+graph.split(',')[0]+',24'} fill="url(#fps-fill)"/>}<polyline points={graph} fill="none" stroke="#80efbc" stroke-width="1.6"/></svg></span>
        <button class="tool" aria-label="Refresh preview" title="Refresh preview" onClick={rerun}><RefreshCw size={16}/></button><button class="tool" aria-label="Fullscreen preview" onClick={()=>{void (document.fullscreenElement?document.exitFullscreen():view.current!.requestFullscreen()).catch(fail);}}><Maximize size={17}/></button></div>
        {!!requested.length&&<button class="permission" onClick={()=>show('Network permissions')}>Review external resources ({requested.length})</button>}
        <div class="stage-box" style={saved?.stillUrl?{backgroundImage:'url("'+encodeURI(saved.stillUrl)+'")'}:{}}><div class="stage" ref={stage} style={{width:doc?.settings.width||'100%',height:doc?.settings.height||'100%'}}/></div>
      </section>
    </div>
    <section class="console"><div class="console-head"><button ref={consoleButton} aria-expanded={consoleOpen} aria-controls="logs" onClick={()=>setConsoleOpen(!consoleOpen)}><Terminal size={15}/>Console {errors>0&&<em>{errors}</em>}</button><span>{run}</span><span class="grow"/><button onClick={()=>preview.current?.stop()}>Stop</button></div>
      <div hidden={!consoleOpen} id="logs" onKeyDown={e=>{if(e.key==='Escape'){setConsoleOpen(false);consoleButton.current?.focus();}}}><div class="log-filters"><select aria-label="Console severity" value={severity} onChange={e=>setSeverity(e.currentTarget.value)}>{['all','log','info','debug','warn','error'].map(v=><option>{v}</option>)}</select>
        <input aria-label="Filter console" placeholder="Filter messages" value={search} onInput={e=>setSearch(e.currentTarget.value)}/><button onClick={()=>setLogs([])}>Clear</button></div>
        {logs.filter(l=>(severity==='all'||severity===l.level)&&l.message.toLowerCase().includes(search.toLowerCase())).map(l=><div class={'log '+l.level}><small>{l.level} · {(l.ms/1000).toFixed(1)}s</small>
          {l.stack?<details><summary>{l.message}{l.count?' ×'+l.count:''}</summary><pre>{l.stack}</pre></details>:<span>{l.message}{l.count?' ×'+l.count:''}</span>}{l.file&&<button onClick={()=>file(l.file!,l.line??1)}>{l.file}:{l.line}</button>}</div>)}
        {!logs.some(l=>(severity==='all'||severity===l.level)&&l.message.toLowerCase().includes(search.toLowerCase()))&&<p>{logs.length?'No matching messages':'No messages yet'}</p>}
      </div></section><footer class="status" role="status">{status} <span>{active}</span></footer>
    {doc&&draft&&panel==='Runtime & packages'&&<Packages doc={doc} close={close} apply={packages=>change({document:{...doc,packages}})}/>}
    {panel==='Uploads'&&canUpload&&<Uploads snapshot={saved!} draft={doc!} library={lib!} close={close} onChange={snapshot=>{
      const prior=saved!.document.assets,updated=snapshot.document.assets,d=draftRef.current!,assets={...d.document.assets};
      for(const [path,asset] of Object.entries(prior)){
        if(updated[path])continue;
        if(assets[path]?.id===asset.id)delete assets[path];
        else if(!Object.values(updated).some(a=>a.id===asset.id))for(const [p,a] of Object.entries(assets))if(a.id===asset.id)delete assets[p];
      }
      for(const [path,asset] of Object.entries(updated))if(prior[path]?.id!==asset.id)assets[path]=asset;
      setSaved(snapshot);const next={...d,document:{...d.document,assets}};value(next);persist(next);void refreshLibrary().catch(fail);
    }}/>}
    {!!panel&&panel!=='Runtime & packages'&&!(panel==='Uploads'&&canUpload)&&<Modal title={panel==='Uploads'&&!lib?'Sign in to use Uploads':panel==='Sign in'?'Sign in with GitHub':panel==='Delete'?'Delete playground?':panel==='Claim'?'Claim playground':panel} close={close}>
      {panel==='Sign in'&&<><p>Continue with GitHub to {intent==='Fork'?'fork this playground':intent==='Claim'?'claim this playground':intent==='Save'?'save your playground':'sign in'}. Your draft stays on this device.</p><button class="primary" onClick={()=>beginLogin(intent)}>Continue with GitHub</button></>}
      {panel==='Uploads'&&!canUpload&&<><p>{!lib?'Sign in before choosing a file.':!slug?'Save this playground before adding an upload.':'Fork this playground to upload your own files.'}</p><button class="primary" onClick={()=>!lib?beginLogin('Uploads'):mutate(slug?'Fork':'Save')}>{!lib?'Continue with GitHub':slug?'Fork playground':'Save playground'}</button></>}
      {panel==='Claim'&&<><p>Claim “{draft?.title}” to become its owner at this link.</p><div class="actions"><button onClick={close}>Cancel</button><button class="primary" onClick={()=>mutate('Claim')}>Claim playground</button></div></>}
      {panel==='Delete'&&<><p>Remove “{draft?.title}” and its shared link?</p><div class="actions"><button onClick={close}>Cancel</button><button class="primary" onClick={async()=>{try{const res=await api<Mutation>(projectPath(slug!),'DELETE');sessionStorage.setItem('pixi.publicationNotice',publicationNotice(res));await saveDraft(key(),null);location.assign('/me');}catch(e){fail(e);}}}>Delete playground</button></div></>}
      {panel==='Share'&&<>{slug&&published?<><p>{saved?.visibility==='unlisted'?'Unlisted · Anyone with the link':'Public playground'}</p><div class="choices"><button onClick={()=>copy(shareURL)}>Copy playground link</button><button disabled={src!==saved?.document.files[active]} onClick={()=>copy(shareURL+'#'+new URLSearchParams({file:active,line:String(cursorLine())}))}>Copy link to file and line</button></div>
      {src!==saved?.document.files[active]&&<p>Save or fork this file to share its location.</p>}{clipboard&&<input readOnly value={clipboard} onFocus={e=>e.currentTarget.select()}/>}</>:<><p>{slug?'The shared snapshot is unavailable.':'Save to create a shared link.'}</p><button onClick={()=>mutate('Save')}>Save playground</button></>}</>}
      {panel==='Project details'&&draft&&doc&&<><label>Visibility<select disabled={!!slug&&!owner||titleBusy} value={draft.visibility} onChange={e=>metadata('visibility',e.currentTarget.value)}><option value="public">Public</option><option value="unlisted">Unlisted</option></select></label>
        <label>Description<textarea value={draft.description} onInput={e=>change({description:e.currentTarget.value})}/></label><label>Tags<input value={draft.tags.join(', ')} onChange={e=>change({tags:e.currentTarget.value.split(',').map(t=>t.trim()).filter(Boolean)})}/></label>
        <label>Entry file<select value={doc.entry} onChange={e=>change({document:{...doc,entry:e.currentTarget.value}})}>{Object.keys(doc.files).filter(p=>/\.[jt]s$/i.test(p)).map(p=><option>{p}</option>)}</select></label>
        <p>Runtime • {doc.runtime.kind==='catalog'?'PixiJS '+doc.runtime.version:doc.runtime.selector}</p>
        {lineage?.sourceUnavailable&&<p>Source unavailable</p>}{lineage?.parent&&<p>Forked from <a href={'/p/'+encodeURIComponent(lineage.parent.slug)}>{lineage.parent.title||'Untitled playground'}</a></p>}
        {lineage?.children.map(x=><p>Fork • <a href={'/p/'+encodeURIComponent(x.slug)}>{x.title||'Untitled playground'}</a></p>)}
        <button onClick={()=>show('Network permissions')}>Network permissions</button></>}
      {panel==='Network permissions'&&doc&&<><p>Allow a host for this open playground. Scripts and images may contact the selected host.</p>{requested.map(o=><button class="choice" onClick={()=>{const next=[...knownOrigins,o];setKnownOrigins(next);preview.current?.update(doc,next,'refresh');}} >Allow {o}</button>)}
        <form onSubmit={e=>{e.preventDefault();try{const u=new URL(extraOrigin);if(u.protocol!=='https:'||u.username||u.password)throw Error('Enter an HTTPS origin.');const next=[...new Set([...knownOrigins,u.origin])];setKnownOrigins(next);setExtraOrigin('');preview.current?.update(doc,next,'refresh');}catch(err){fail(err);}}}><label>Additional HTTPS origin<input type="url" value={extraOrigin} onInput={e=>setExtraOrigin(e.currentTarget.value)}/></label><button>Allow origin</button></form>{knownOrigins.map(o=><p>{o} <button onClick={()=>{const next=knownOrigins.filter(x=>x!==o);setKnownOrigins(next);preview.current?.update(doc,next,'refresh');}}>Revoke</button></p>)}</>}
      {panel==='Keyboard shortcuts'&&<p>Ctrl or ⌘ + S saves. Ctrl or ⌘ + Enter refreshes. Ctrl + M toggles Tab focus mode in the editor.</p>}
      {error&&<p role="alert">{error}</p>}
    </Modal>}
  </main>;
}
