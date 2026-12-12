import {useRef,useState} from 'preact/hooks';
import {Trash2,Upload} from 'lucide-preact';
import {api,upload,projectPath,publicationNotice,type Library,type Snapshot,type Mutation} from './client';
import {CopyLink,Modal} from './ui';
import {validateDocument,uploadExtensions,uploadType,type ProjectDocument} from '@pixi-playground/shared';

export function Uploads({snapshot,draft,library,onChange,close,initialRemove}:{initialRemove:string;snapshot:Snapshot;draft:ProjectDocument;library:Library;onChange:(snap:Snapshot)=>Promise<void>;close:()=>void}){
    const [pending,setPending]=useState(''),[progress,setProgress]=useState(0);
    const [remove,setRemove]=useState(initialRemove),[error,setError]=useState(''),[busy,setBusy]=useState(false);
    const input=useRef<HTMLInputElement>(null),used=library.usage.dbBytes+library.usage.uploadBytes;
    const base=projectPath(snapshot.slug)+'/attachments';
    const assets=Object.entries(snapshot.document.assets).filter(([,a])=>a.id);
    async function select(file:File){
        setError('');
        try{
            if(!uploadType(file.name))throw Error('Unsupported file type. See supported formats below.');
            if(!file.size||file.size>library.limits.uploadBytes)
                throw Error('Choose a nonempty file up to 5 MiB.');
            if(used+file.size>library.limits.bytes)throw Error('This file would exceed your storage quota. Remove an upload or choose a smaller file.');
            const path='assets/'+file.name;
            if(Object.hasOwn(draft.assets,path)||Object.hasOwn(snapshot.document.assets,path))throw Error('An upload already uses '+path+'.');
            validateDocument({...draft,assets:{...draft.assets,[path]:{url:'https://pending.invalid/'}}},{allowOversized:true});
            setBusy(true);setPending(path);setProgress(0);
            const result=await upload(base+'?path='+encodeURIComponent(path),file,setProgress);
            await onChange(result.snapshot);
            setError(publicationNotice(result));
        }catch(e){setError((e as Error).message);}finally{setBusy(false);setPending('');}
    }
    function cancelRemoval(){if(!busy){if(initialRemove)close();else setRemove('');}}
    async function detach(){
        try{
            setBusy(true);setError('');
            const id=snapshot.document.assets[remove]?.id;
            if(!id||(initialRemove&&draft.assets[remove]?.id!==id))throw Error('The saved upload has changed. Check Uploads before removing it.');
            const result=await api<Mutation>(base+'/'+encodeURIComponent(id)+'?path='+encodeURIComponent(remove),'DELETE');
            await onChange(result.snapshot);
            const notice=publicationNotice(result);
            if(initialRemove&&!notice)close();
            else{setError(notice);setRemove('');}
        }catch(e){setError((e as Error).message);}finally{setBusy(false);}
    }
    if(remove)return <Modal key="remove" title={'Remove “'+remove.split('/').at(-1)+'”?'} close={cancelRemoval}>
        <p>This removes the file from this playground and cannot be undone.</p>
        {error&&<p role="alert">{error}</p>}
        <div class="actions"><button disabled={busy} onClick={cancelRemoval}>Cancel</button><button class="destructive" disabled={busy} onClick={detach}>Remove</button></div>
    </Modal>;
    return <Modal key="uploads" title="Uploads" close={()=>{if(!busy)close();}}>
        <p>Anyone with a file’s URL can read it, including files on unlisted playgrounds.</p>
        <p>Account storage • {(used/1048576).toFixed(2)} / {library.limits.bytes/1048576} MiB</p>
        <div class="upload-list">
            {pending&&<div class="upload-item" role="status"><div class="upload-title"><strong>{pending}</strong><small>{progress===100?'Saving…':progress+'%'}</small></div>
                <progress aria-label={'Uploading '+pending} value={progress} max={100}/></div>}
            {assets.filter(([path])=>path!==pending).map(([path,a])=><div class="upload-item" key={path}>
                <div class="upload-title"><strong>{path}</strong>
                    <button class="tool" title="Remove" aria-label={'Remove '+path} disabled={busy} onClick={()=>{setError('');setRemove(path);}}><Trash2 size={16}/></button></div>
                <CopyLink label={path+' URL'} url={a.url}/>
            </div>)}
        </div>
        <input type="file" hidden ref={input} accept={uploadExtensions.join(',')} onChange={e=>{
            const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file&&!busy)void select(file);
        }}/>
        {error&&<p role="alert">{error}</p>}
        <details class="hint"><summary>Supported formats · 5 MiB per file</summary><p>{uploadExtensions.join(', ')}</p></details>
        <div class="actions"><button class="primary" disabled={busy} onClick={()=>input.current?.click()}><Upload size={16}/>Upload</button></div>
    </Modal>;
}
