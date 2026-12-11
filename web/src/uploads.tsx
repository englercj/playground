import {useRef,useState} from 'preact/hooks';
import {api,projectPath,publicationNotice,type Library,type Snapshot,type Mutation} from './client';
import {Modal} from './ui';
import {validateDocument,type ProjectDocument} from '@pixi-playground/shared';
export function Uploads({snapshot,draft,library,onChange,close}:{snapshot:Snapshot;draft:ProjectDocument;library:Library;onChange:(snap:Snapshot)=>void;close:()=>void}){
  const [file,setFile]=useState<File|null>(null),[remove,setRemove]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[copy,setCopy]=useState('');
  const input=useRef<HTMLInputElement>(null),used=library.usage.dbBytes+library.usage.uploadBytes;
  function select(f?:File){setFile(null);setError('');if(!f)return;
    if(!/\.(?:png|jpe?g|webp|json)$/i.test(f.name)||f.size>5*1048576){setError('Choose a PNG, JPEG, WebP or JSON file up to 5 MiB.');return;}
    const path='assets/'+f.name;
    try{
      if(Object.hasOwn(draft.assets,path))throw Error('An upload already uses '+path+'.');
      validateDocument({...draft,assets:{...draft.assets,[path]:{url:'https://pending.invalid/'}}},{allowOversized:true});
      setFile(f);
    }catch(e){setError(String(e));}
  }
  async function commit(path?:string){
    try{setBusy(true);setError('');
      const base=projectPath(snapshot.slug)+'/attachments';
      const result=path?await api<Mutation>(base+'/'+encodeURIComponent(snapshot.document.assets[path].id!)+'?path='+encodeURIComponent(path),'DELETE'):
        await api<Mutation>(base+'?path='+encodeURIComponent('assets/'+file!.name),'POST',file);
      onChange(result.snapshot);setError(publicationNotice(result));setFile(null);setRemove('');if(input.current)input.current.value='';
    }catch(e){setError(String(e));}finally{setBusy(false);}
  }
  return <Modal title="Uploads" close={close}><p>Anyone with a file’s URL can read it, including files on unlisted playgrounds.</p>
    <p>Account storage • {(used/1048576).toFixed(2)} / {library.limits.bytes/1048576} MiB</p>
    {Object.entries(snapshot.document.assets).filter(([,asset])=>asset.id).map(([path,a])=><div class="dependency"><div><strong>{path}</strong><small>{a.mime}</small></div><button onClick={()=>navigator.clipboard.writeText(a.url).catch(()=>setCopy(a.url))}>Copy URL</button><button onClick={()=>setRemove(path)}>Remove</button></div>)}
    {copy&&<input aria-label="File URL" readOnly value={copy} onFocus={e=>e.currentTarget.select()}/>}
    {remove&&<p>Remove {remove}? <button onClick={()=>setRemove('')}>Cancel</button> <button class="destructive" disabled={busy} onClick={()=>commit(remove)}>Confirm removal</button></p>}
    <input type="file" hidden ref={input} accept=".png,.jpg,.jpeg,.webp,.json" onChange={e=>select(e.currentTarget.files?.[0])}/>
    <div class="actions"><button onClick={()=>input.current?.click()}>Choose file</button>{file&&<button class="primary" disabled={busy||used+file.size>library.limits.bytes} onClick={()=>commit()}>Upload</button>}</div>
    {file&&<p>{file.name} • Projected storage {((used+file.size)/1048576).toFixed(2)} MiB</p>}{error&&<p role="alert">{error}</p>}
  </Modal>;
}
