import {useEffect,useRef,useState} from 'preact/hooks';
import {httpsUrl,validateDocument,type ProjectDocument,type Dependency} from '@pixi-playground/shared';
import {pixiVersions,pinPixi} from './pixi-versions';
import {Modal} from './ui';
import {Plus} from 'lucide-preact';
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
  function choose(kind:string){setName('');setVersion('');setUrl('');setError('');setPage(kind);}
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
      const runtime=selected==='current'?doc.runtime:await pinPixi(selected,doc.mode,lifetime.current.signal);
      validateDocument({...doc,runtime,packages:deps},{allowOversized:true});
      await resolveNpm(npmChecks.map(p=>p.url),lifetime.current.signal);
      if(lifetime.current.signal.aborted)return;
      apply(deps.map(d=>d.kind==='npm'&&moduleInfo(d.url)?.typesUrl?{...d,typesUrl:moduleInfo(d.url)!.typesUrl}:d),runtime);close();
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  function move(i:number,j:number){const next=[...deps];[next[i],next[j]]=[next[j],next[i]];setDeps(next);}
  return <Modal title={page==='list'?'Runtime & packages':'Add external script'} close={close}>
    {page==='list'?<><label>PixiJS version<select value={selected} disabled={busy} onChange={e=>{setSelected(e.currentTarget.value);setError('');}}>
        <option value="current">{currentLabel} · Current</option>
        {versions.filter(v=>(includePre||!v.includes('-'))&&v!==currentLabel).map(v=><option key={v} value={v}>{v}</option>)}
      </select></label>
      <label class="checkbox"><input type="checkbox" checked={includePre} disabled={busy} onChange={e=>{setIncludePre(e.currentTarget.checked);if(selected.includes('-'))setSelected('current');}}/> Include prereleases</label>
      {versionError?<p role="status">{versionError} <button onClick={()=>setRetry(retry+1)}>Retry versions</button></p>:!versions.length&&<p>Loading PixiJS releases…</p>}
      {deps.map((dep,i)=><div class="dependency" key={i}><div><strong>{'name'in dep?dep.name:'Classic script '+(i+1)}</strong><small>{dep.url}</small>{dep.kind!=='catalog'&&<small>{dep.kind==='npm'&&dep.typesUrl?'Editor types available':'Editor types unavailable'}</small>}</div>
        {dep.kind==='classic'&&<><button disabled={!i} onClick={()=>move(i,i-1)}>Up</button><button disabled={i===deps.length-1} onClick={()=>move(i,i+1)}>Down</button></>}
        <button onClick={()=>setDeps(deps.filter((_,n)=>n!==i))}>Remove</button></div>)}
      <button onClick={()=>setPage('source')}><Plus size={16}/>Add external script</button>
      <div class="actions"><button onClick={close}>Cancel</button><button class="primary" disabled={busy} onClick={finish}>{busy?'Checking packages…':'Apply'}</button></div></>:
      page==='source'?<>
        <div class="choices">
          {doc.mode==='module'&&<><button onClick={()=>choose('npm')}>npm</button><button onClick={()=>choose('module')}>External ES module</button></>}
          <button onClick={()=>choose('classic')}>External classic script</button>
        </div>
        <div class="actions"><button onClick={()=>setPage('list')}>Back</button></div>
      </>:
      <form onSubmit={e=>{e.preventDefault();add();}}>
        {page!=='classic'&&<label>{page==='npm'?'Package name':'Import name'}<input required autoFocus value={name} onInput={e=>setName(e.currentTarget.value.trim())}/></label>}
        {page==='npm'?<label>Exact version<input required placeholder="1.2.3" value={version} onInput={e=>setVersion(e.currentTarget.value.trim())}/></label>:<label>HTTPS URL<input type="url" required value={url} onInput={e=>setUrl(e.currentTarget.value.trim())}/></label>}
        {page!=='npm'&&<p>Editor types unavailable.</p>}
        <div class="actions"><button type="button" onClick={()=>{setError('');setPage('source');}}>Back</button><button class="primary">Add</button></div>
      </form>}
    {error&&<p role="alert">{error}</p>}
  </Modal>;
}
