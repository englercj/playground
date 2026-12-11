import {useEffect,useRef,useState} from 'preact/hooks';
import {httpsUrl,validateDocument,type ProjectDocument,type Dependency,packRoot,pixiPack} from '@pixi-playground/shared';
import {pixiVersions,pinPixi} from './pixi-versions';
import {Modal} from './ui';
import {packBytes} from './preview';
import {resolveNpm,moduleInfo} from './resolve-npm';
export function Packages({doc,apply,close}:{doc:ProjectDocument;apply:(deps:Dependency[],runtime:ProjectDocument['runtime'])=>void;close:()=>void}){
  const [deps,setDeps]=useState(doc.packages),[page,setPage]=useState('list'),[name,setName]=useState(''),[url,setUrl]=useState(''),[version,setVersion]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const lifetime=useRef(new AbortController());
  useEffect(()=>()=>lifetime.current.abort(),[]);
  const [versions,setVersions]=useState<string[]>([]),[selected,setSelected]=useState('current'),[includePre,setIncludePre]=useState(false);
  const [versionError,setVersionError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setVersionError('');
    pixiVersions(controller.signal).then(setVersions).catch(e=>{if(!controller.signal.aborted)setVersionError(String(e));});
    return()=>controller.abort();
  },[retry]);
  const currentLabel=doc.runtime.kind==='classic'?doc.runtime.selector:doc.runtime.version;
  const npmChecks=deps.filter(d=>d.kind==='npm'&&!doc.packages.some(p=>p.url===d.url));
  function add(){
    try{
      const dep:Dependency=page==='npm'?{kind:'npm',name,version,url:'https://esm.sh/'+name+'@'+version+'?target=es2022&external=pixi.js'}:
        page==='module'?{kind:'module',name,url:httpsUrl(url)}:{kind:'classic',url:httpsUrl(url)};
      const next=[...deps,dep];validateDocument({...doc,packages:next},{allowOversized:true});setDeps(next);setPage('list');setError('');
    }catch(e){setError((e as Error).message);}
  }
  async function finish(){
    setBusy(true);
    try{
      const runtime=selected==='current'?doc.runtime:selected==='bundled'?{...pixiPack}:await pinPixi(selected,doc.mode,lifetime.current.signal);
      validateDocument({...doc,runtime,packages:deps},{allowOversized:true});
      if(runtime.kind==='catalog')await Promise.all([packBytes(packRoot+'pixi.mjs',pixiPack.digest),packBytes(packRoot+'pixi.d.ts',pixiPack.typesDigest)]);
      await Promise.all(deps.flatMap(d=>d.kind==='catalog'?[packBytes(d.url,d.digest),packBytes(d.typesUrl,d.typesDigest)]:[]));
      await resolveNpm(npmChecks.map(p=>p.url),lifetime.current.signal);
      if(lifetime.current.signal.aborted)return;
      apply(deps.map(d=>d.kind==='npm'&&moduleInfo(d.url)?.typesUrl?{...d,typesUrl:moduleInfo(d.url)!.typesUrl}:d),runtime);close();
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  function move(i:number,j:number){const next=[...deps];[next[i],next[j]]=[next[j],next[i]];setDeps(next);}
  return <Modal title={page==='list'?'Runtime & packages':'Add dependency'} close={close}>
    {page==='list'?<><label>PixiJS version<select value={selected} disabled={busy} onChange={e=>{setSelected(e.currentTarget.value);setError('');}}>
        <option value="current">{currentLabel} · Current</option>
        {doc.mode==='module'&&doc.runtime.kind!=='catalog'&&<option value="bundled">{pixiPack.version} · Bundled with editor types</option>}
        {versions.filter(v=>(includePre||!v.includes('-'))&&(doc.runtime.kind!=='cdn'||v!==currentLabel)).map(v=><option key={v} value={v}>{v}</option>)}
      </select></label>
      <label class="checkbox"><input type="checkbox" checked={includePre} disabled={busy} onChange={e=>{setIncludePre(e.currentTarget.checked);if(selected.includes('-'))setSelected('current');}}/> Include prereleases</label>
      {versionError?<p role="status">{versionError} <button onClick={()=>setRetry(retry+1)}>Retry versions</button></p>:!versions.length&&<p>Loading PixiJS releases…</p>}
      {!['current','bundled'].includes(selected)&&<p>Uses the exact browser build from jsDelivr. Changing major versions may require source changes. Editor declarations are available for the bundled runtime.</p>}
      {deps.map((dep,i)=><div class="dependency" key={i}><div><strong>{'name'in dep?dep.name:'Classic script '+(i+1)}</strong><small>{dep.url}</small>{dep.kind==='npm'&&<small>{dep.typesUrl?'Declarations: '+dep.typesUrl:'Editor types unavailable'}</small>}</div>
        {dep.kind==='classic'&&<><button disabled={!i} onClick={()=>move(i,i-1)}>Up</button><button disabled={i===deps.length-1} onClick={()=>move(i,i+1)}>Down</button></>}
        <button onClick={()=>setDeps(deps.filter((_,n)=>n!==i))}>Remove</button></div>)}
      <button onClick={()=>setPage('source')}>Add dependency</button>
      {!!npmChecks.length&&<p>Apply checks the new npm entries and available declarations on esm.sh.</p>}
      <div class="actions"><button onClick={close}>Cancel</button><button class="primary" disabled={busy} onClick={finish}>{busy?'Checking packages…':'Apply'}</button></div></>:
      page==='source'?<div class="choices">{['Catalog',...(doc.mode==='module'?['npm','External ES module']:[]),'External classic script'].map((n,i)=><button onClick={()=>{setName('');setVersion('');setUrl('');setError('');setPage(n==='Catalog'?'catalog':n==='npm'?'npm':n.includes('module')?'module':'classic');}}>{n}</button>)}<button onClick={()=>setPage('list')}>Back</button></div>:
      page==='catalog'?<><p>PixiJS {pixiPack.version} · {doc.mode==='classic'?'Module projects only':doc.runtime.kind==='catalog'?'Included':'Available in the PixiJS version picker'}</p><button onClick={()=>setPage('source')}>Back</button></>:
      <form onSubmit={e=>{e.preventDefault();add();}}>
        {page!=='classic'&&<label>{page==='npm'?'Package name':'Import name'}<input required autoFocus value={name} onInput={e=>setName(e.currentTarget.value.trim())}/></label>}
        {page==='npm'?<label>Exact version<input required placeholder="1.2.3" value={version} onInput={e=>setVersion(e.currentTarget.value.trim())}/></label>:<label>HTTPS URL<input type="url" required value={url} onInput={e=>setUrl(e.currentTarget.value.trim())}/></label>}
        <p>{page==='npm'?'Resolved by esm.sh. The module graph requires network access.':'External resources require the viewer’s permission. Editor types unavailable.'}</p>
        <div class="actions"><button type="button" onClick={()=>setPage('source')}>Back</button><button class="primary">Add</button></div>
      </form>}
    {error&&<p role="alert">{error}</p>}
  </Modal>;
}
