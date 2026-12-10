import {useEffect,useRef,useState} from 'preact/hooks';
import {httpsUrl,validateDocument,type ProjectDocument,type Dependency,packRoot,pixiPack} from '@pixi-playground/shared';
import {Modal} from './ui';
import {packBytes} from './preview';
import {resolveNpm,moduleInfo} from './resolve-npm';
export function Packages({doc,apply,close}:{doc:ProjectDocument;apply:(deps:Dependency[])=>void;close:()=>void}){
  const [deps,setDeps]=useState(doc.packages),[page,setPage]=useState('list'),[name,setName]=useState(''),[url,setUrl]=useState(''),[version,setVersion]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const lifetime=useRef(new AbortController());
  useEffect(()=>()=>lifetime.current.abort(),[]);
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
      if(doc.mode==='module')await Promise.all([packBytes(packRoot+'pixi.mjs',pixiPack.digest),packBytes(packRoot+'pixi.d.ts',pixiPack.typesDigest)]);
      await Promise.all(deps.flatMap(d=>d.kind==='catalog'?[packBytes(d.url,d.digest),packBytes(d.typesUrl,d.typesDigest)]:[]));
      await resolveNpm(npmChecks.map(p=>p.url),lifetime.current.signal);
      if(lifetime.current.signal.aborted)return;
      apply(deps.map(d=>d.kind==='npm'&&moduleInfo(d.url)?.typesUrl?{...d,typesUrl:moduleInfo(d.url)!.typesUrl}:d));close();
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  function move(i:number,j:number){const next=[...deps];[next[i],next[j]]=[next[j],next[i]];setDeps(next);}
  return <Modal title={page==='list'?'Runtime & packages':'Add dependency'} close={close}>
    {page==='list'?<><div class="pack"><strong>PixiJS</strong> <span class="chip">{doc.runtime.kind==='catalog'?'v'+doc.runtime.version:doc.runtime.selector}</span></div>
      {deps.map((dep,i)=><div class="dependency" key={i}><div><strong>{'name'in dep?dep.name:'Classic script '+(i+1)}</strong><small>{dep.url}</small>{dep.kind==='npm'&&<small>{dep.typesUrl?'Declarations: '+dep.typesUrl:'Editor types unavailable'}</small>}</div>
        {dep.kind==='classic'&&<><button disabled={!i} onClick={()=>move(i,i-1)}>Up</button><button disabled={i===deps.length-1} onClick={()=>move(i,i+1)}>Down</button></>}
        <button onClick={()=>setDeps(deps.filter((_,n)=>n!==i))}>Remove</button></div>)}
      <button onClick={()=>setPage('source')}>Add dependency</button>
      {!!npmChecks.length&&<p>Apply checks the new npm entries and available declarations on esm.sh.</p>}
      <div class="actions"><button onClick={close}>Cancel</button><button class="primary" disabled={busy} onClick={finish}>{busy?'Checking packages…':'Apply'}</button></div></>:
      page==='source'?<div class="choices">{['Catalog',...(doc.mode==='module'?['npm','External ES module']:[]),'External classic script'].map((n,i)=><button onClick={()=>{setName('');setVersion('');setUrl('');setError('');setPage(n==='Catalog'?'catalog':n==='npm'?'npm':n.includes('module')?'module':'classic');}}>{n}</button>)}<button onClick={()=>setPage('list')}>Back</button></div>:
      page==='catalog'?<><p>PixiJS {pixiPack.version} · {doc.mode==='module'?'Included':'Module projects only'}</p><button onClick={()=>setPage('source')}>Back</button></>:
      <form onSubmit={e=>{e.preventDefault();add();}}>
        {page!=='classic'&&<label>{page==='npm'?'Package name':'Import name'}<input required autoFocus value={name} onInput={e=>setName(e.currentTarget.value.trim())}/></label>}
        {page==='npm'?<label>Exact version<input required placeholder="1.2.3" value={version} onInput={e=>setVersion(e.currentTarget.value.trim())}/></label>:<label>HTTPS URL<input type="url" required value={url} onInput={e=>setUrl(e.currentTarget.value.trim())}/></label>}
        <p>{page==='npm'?'Resolved by esm.sh. The module graph requires network access.':'External resources require the viewer’s permission. Editor types unavailable.'}</p>
        <div class="actions"><button type="button" onClick={()=>setPage('source')}>Back</button><button class="primary">Add</button></div>
      </form>}
    {error&&<p role="alert">{error}</p>}
  </Modal>;
}
