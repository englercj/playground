import {useEffect,useMemo,useRef,useState} from 'preact/hooks';
import {httpsUrl,validateDocument,type ProjectDocument,type Dependency} from '@pixi-playground/shared';
import {ArrowDown,ArrowUp,Plus,Trash2} from 'lucide-preact';
import {pixiVersions,pinPixi} from './pixi-versions';
import {Modal} from './ui';
import {externalOrigins} from './preview';

// Permissions belong to this viewer and page only. Saved documents can suggest sites, never grant them.
export type Grants=Map<string,'script'|'manual'>;
function scriptOrigin(dep:Dependency){
    if(dep.kind!=='classic')return;
    try{return new URL(dep.url.trim().replace(/^\/\//,'https://')).origin;}catch{return;}
}
interface Props {
    doc:ProjectDocument;
    grants:Grants;
    media:string;
    apply:(deps:Dependency[],runtime:ProjectDocument['runtime'],permissions:Grants)=>void;
    close:()=>void;
}
export function Packages({doc,apply,close,grants,media}:Props){
    const [allowed,setAllowed]=useState(grants),[website,setWebsite]=useState('');
    const [deps,setDeps]=useState(doc.packages),[url,setUrl]=useState('');
    const scriptInput=useRef<HTMLInputElement>(null);
    const [scriptError,setScriptError]=useState('');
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
    const sites=useMemo(()=>externalOrigins({...doc,packages:deps}).filter(site=>site!==media),[doc,deps,media]);
    const rows=[...new Set([...sites,...allowed.keys()])];
    function toggle(site:string) {
        const next=new Map(allowed);
        if(!next.delete(site))next.set(site,deps.some(dep=>scriptOrigin(dep)===site)?'script':'manual');
        setAllowed(next);setError('');
    }
    function addWebsite() {
        try {
            const site=new URL(httpsUrl(website.trim())).origin;
            if(site===media||allowed.has(site))throw Error('This website is already allowed.');
            setAllowed(new Map(allowed).set(site,'manual'));setError('');setWebsite('');
        }catch(e){setError((e as Error).message);}
    }
    function remove(index:number){
        const next=deps.filter((_,n)=>n!==index);
        const site=scriptOrigin(deps[index]);
        if(site&&allowed.get(site)==='script'&&!next.some(dep=>scriptOrigin(dep)===site)){
            const filtered=new Map(allowed);filtered.delete(site);setAllowed(filtered);
        }
        setDeps(next);
    }
    function addScript(){
        setError('');
        try{
            const href=httpsUrl(url.trim());
            const next:Dependency[]=[...deps,{kind:'classic',url:href}];
            validateDocument({...doc,packages:next},{allowOversized:true});
            const site=new URL(href).origin;
            if(site!==media&&!allowed.has(site))setAllowed(new Map(allowed).set(site,'script'));
            setDeps(next);setUrl('');setScriptError('');
        }catch(e){setScriptError((e as Error).message);}
        scriptInput.current?.focus();
    }
    async function finish(){
        if(url.trim()){
            setScriptError('Add the script or clear the field before applying.');
            scriptInput.current?.focus();
            return;
        }
        setBusy(true);
        try{
            if(website.trim())throw Error('Add the website or clear the field before applying.');
            if(allowed.size>99)throw Error('Allow up to 99 websites.');
            const runtime=selected==='current'?doc.runtime:await pinPixi(selected,doc.mode,lifetime.current.signal);
            validateDocument({...doc,runtime,packages:deps},{allowOversized:true});
            if(!lifetime.current.signal.aborted){apply(deps,runtime,allowed);close();}
        }catch(e){setError(String(e));}finally{setBusy(false);}
    }
    function move(i:number,j:number){const next=[...deps];[next[i],next[j]]=[next[j],next[i]];setDeps(next);}
    return <Modal title="Runtime & scripts" close={close}>
        <label>PixiJS version<select value={selected} disabled={busy} onChange={e=>{setSelected(e.currentTarget.value);setError('');}}>
            <option value="current">{currentLabel} · Current</option>
            {versions.filter(v=>(includePre||!v.includes('-'))&&v!==currentLabel).map(v=><option key={v} value={v}>{v}</option>)}
        </select></label>
        <label class="checkbox"><input type="checkbox" checked={includePre} disabled={busy} onChange={e=>{setIncludePre(e.currentTarget.checked);if(selected.includes('-'))setSelected('current');}}/> Include prereleases</label>
        {versionError?<p role="status">{versionError} <button onClick={()=>setRetry(retry+1)}>Retry versions</button></p>:!versions.length&&<p>Loading PixiJS releases…</p>}
        <h3 class="field-title">External scripts</h3>
        <p class="hint">Adding a script allows access to its site when you apply changes. Editor types unavailable.</p>
        {!!deps.length&&<div class="script-list">{deps.map((dep,i)=><div class="script-row" key={i}>
            <input readOnly aria-label={'Script '+(i+1)+' URL'} title={dep.url} value={dep.url} onFocus={e=>e.currentTarget.select()}/>
            <button class="tool" title="Move up" aria-label={'Move script '+(i+1)+' up'} disabled={busy||!i} onClick={()=>move(i,i-1)}><ArrowUp size={16}/></button>
            <button class="tool" title="Move down" aria-label={'Move script '+(i+1)+' down'} disabled={busy||i===deps.length-1} onClick={()=>move(i,i+1)}><ArrowDown size={16}/></button>
            <button class="tool" title="Remove" aria-label={'Remove script '+(i+1)} disabled={busy} onClick={()=>remove(i)}><Trash2 size={16}/></button>
        </div>)}</div>}
        <form class="script-row" onSubmit={e=>{e.preventDefault();addScript();}}>
            <input ref={scriptInput} type="url" aria-label="External script URL" placeholder="https://site.com/lib.js"
                required disabled={busy} value={url} onInput={e=>{setUrl(e.currentTarget.value);setScriptError('');}}/>
            <button disabled={busy}><Plus size={16}/>Add script</button>
        </form>
        {scriptError&&<p role="alert">{scriptError}</p>}
        <h3 class="field-title">Network permissions</h3>
        <p class="hint">The preview can send data to allowed sites until you reload. Only allow sites you trust.</p>
        {!!rows.length&&<div class="script-list">{rows.map(site=><div class="script-row" key={site}>
            <input readOnly aria-label="Website" title={site} value={site} onFocus={e=>e.currentTarget.select()}/>
            {allowed.has(site)?<>
                <small>{allowed.get(site)==='script'?'Via script':'Allowed'}</small>
                <button class="tool" title="Revoke" aria-label={'Revoke '+site} disabled={busy} onClick={()=>toggle(site)}><Trash2 size={16}/></button>
            </>:<button aria-label={'Allow '+site} disabled={busy} onClick={()=>toggle(site)}>Allow</button>}
        </div>)}</div>}
        <form class="script-row" onSubmit={e=>{e.preventDefault();addWebsite();}}>
            <input type="url" aria-label="Other website" placeholder="https://example.com" required value={website} disabled={busy} onInput={e=>setWebsite(e.currentTarget.value)}/>
            <button disabled={busy}><Plus size={16}/>Add website</button>
        </form>
        {error&&<p role="alert">{error}</p>}
        <div class="actions"><button onClick={close}>Cancel</button><button class="primary" disabled={busy} onClick={finish}>{busy?'Checking runtime…':'Apply'}</button></div>
    </Modal>;
}
