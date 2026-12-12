import {useEffect,useRef,useState} from 'preact/hooks';
import {httpsUrl,validateDocument,type ProjectDocument,type Dependency} from '@pixi-playground/shared';
import {ArrowDown,ArrowUp,Plus,Trash2} from 'lucide-preact';
import {pixiVersions,pinPixi} from './pixi-versions';
import {Modal} from './ui';

interface Props {
    doc:ProjectDocument;
    apply:(deps:Dependency[],runtime:ProjectDocument['runtime'])=>void;
    close:()=>void;
}
export function Packages({doc,apply,close}:Props){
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
    function addScript(){
        setError('');
        try{
            const href=httpsUrl(url.trim());
            const next:Dependency[]=[...deps,{kind:'classic',url:href}];
            validateDocument({...doc,packages:next},{allowOversized:true});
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
            const runtime=selected==='current'?doc.runtime:await pinPixi(selected,doc.mode,lifetime.current.signal);
            validateDocument({...doc,runtime,packages:deps},{allowOversized:true});
            if(!lifetime.current.signal.aborted){apply(deps,runtime);close();}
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
        <p class="hint">Editor types unavailable.</p>
        {!!deps.length&&<div class="script-list">{deps.map((dep,i)=><div class="script-row" key={i}>
            <input readOnly aria-label={'Script '+(i+1)+' URL'} title={dep.url} value={dep.url} onFocus={e=>e.currentTarget.select()}/>
            <button class="tool" title="Move up" aria-label={'Move script '+(i+1)+' up'} disabled={busy||!i} onClick={()=>move(i,i-1)}><ArrowUp size={16}/></button>
            <button class="tool" title="Move down" aria-label={'Move script '+(i+1)+' down'} disabled={busy||i===deps.length-1} onClick={()=>move(i,i+1)}><ArrowDown size={16}/></button>
            <button class="tool" title="Remove" aria-label={'Remove script '+(i+1)} disabled={busy} onClick={()=>setDeps(deps.filter((_,index)=>index!==i))}><Trash2 size={16}/></button>
        </div>)}</div>}
        <form class="script-row" onSubmit={e=>{e.preventDefault();addScript();}}>
            <input ref={scriptInput} type="url" aria-label="External script URL" placeholder="https://site.com/lib.js"
                required disabled={busy} value={url} onInput={e=>{setUrl(e.currentTarget.value);setScriptError('');}}/>
            <button disabled={busy}><Plus size={16}/>Add script</button>
        </form>
        {scriptError&&<p role="alert">{scriptError}</p>}
        {error&&<p role="alert">{error}</p>}
        <div class="actions"><button onClick={close}>Cancel</button><button class="primary" disabled={busy} onClick={finish}>{busy?'Checking runtime…':'Apply'}</button></div>
    </Modal>;
}
