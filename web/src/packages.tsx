import {useEffect,useRef,useState} from 'preact/hooks';
import {httpsUrl,validateDocument,type ProjectDocument,type Dependency} from '@pixi-playground/shared';
import {ArrowDown,ArrowUp,Plus,Trash2,Globe} from 'lucide-preact';
import {pixiVersions,pinPixi} from './pixi-versions';
import {Modal} from './ui';

export function Packages({doc,apply,close,permissions}:{doc:ProjectDocument;apply:(deps:Dependency[],runtime:ProjectDocument['runtime'])=>void;close:()=>void;permissions:(deps:Dependency[])=>void}){
    const [deps,setDeps]=useState(doc.packages),[adding,setAdding]=useState(false),[url,setUrl]=useState('');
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
    function back(){setAdding(false);setError('');setUrl('');}
    function add(){
        try{
            const next:Dependency[]=[...deps,{kind:'classic',url:httpsUrl(url)}];
            validateDocument({...doc,packages:next},{allowOversized:true});
            setDeps(next);back();
        }catch(e){setError((e as Error).message);}
    }
    async function finish(){
        setBusy(true);
        try{
            const runtime=selected==='current'?doc.runtime:await pinPixi(selected,doc.mode,lifetime.current.signal);
            validateDocument({...doc,runtime,packages:deps},{allowOversized:true});
            if(!lifetime.current.signal.aborted){apply(deps,runtime);close();}
        }catch(e){setError(String(e));}finally{setBusy(false);}
    }
    function move(i:number,j:number){const next=[...deps];[next[i],next[j]]=[next[j],next[i]];setDeps(next);}
    if(adding)return <Modal key="add" title="Add external script" close={back}>
        <form onSubmit={e=>{e.preventDefault();add();}}>
            <label>HTTPS URL<input type="url" required autoFocus placeholder="https://example.com/script.js" value={url} onInput={e=>setUrl(e.currentTarget.value.trim())}/></label>
            <p class="hint">Editor types unavailable.</p>
            {error&&<p role="alert">{error}</p>}
            <div class="actions"><button type="button" onClick={back}>Back</button><button class="primary">Add</button></div>
        </form>
    </Modal>;
    return <Modal key="list" title="Runtime & scripts" close={close}>
        <label>PixiJS version<select value={selected} disabled={busy} onChange={e=>{setSelected(e.currentTarget.value);setError('');}}>
            <option value="current">{currentLabel} · Current</option>
            {versions.filter(v=>(includePre||!v.includes('-'))&&v!==currentLabel).map(v=><option key={v} value={v}>{v}</option>)}
        </select></label>
        <label class="checkbox"><input type="checkbox" checked={includePre} disabled={busy} onChange={e=>{setIncludePre(e.currentTarget.checked);if(selected.includes('-'))setSelected('current');}}/> Include prereleases</label>
        {versionError?<p role="status">{versionError} <button onClick={()=>setRetry(retry+1)}>Retry versions</button></p>:!versions.length&&<p>Loading PixiJS releases…</p>}
        <h3 class="field-title">External scripts</h3>
        {!!deps.length&&<div class="script-list">{deps.map((dep,i)=><div class="script-row" key={i}>
            <input readOnly aria-label={'Script '+(i+1)+' URL'} title={dep.url} value={dep.url} onFocus={e=>e.currentTarget.select()}/>
            <button class="tool" title="Move up" aria-label={'Move script '+(i+1)+' up'} disabled={busy||!i} onClick={()=>move(i,i-1)}><ArrowUp size={16}/></button>
            <button class="tool" title="Move down" aria-label={'Move script '+(i+1)+' down'} disabled={busy||i===deps.length-1} onClick={()=>move(i,i+1)}><ArrowDown size={16}/></button>
            <button class="tool" title="Remove" aria-label={'Remove script '+(i+1)} disabled={busy} onClick={()=>setDeps(deps.filter((_,n)=>n!==i))}><Trash2 size={16}/></button>
        </div>)}</div>}
        <div class="script-tools">
            <button disabled={busy} onClick={()=>{setError('');setAdding(true);}}><Plus size={16}/>Add external script</button>
            <button disabled={busy} onClick={()=>permissions(deps)}><Globe size={16}/>Network permissions</button>
        </div>
        {error&&<p role="alert">{error}</p>}
        <div class="actions"><button onClick={close}>Cancel</button><button class="primary" disabled={busy} onClick={finish}>{busy?'Checking runtime…':'Apply'}</button></div>
    </Modal>;
}
