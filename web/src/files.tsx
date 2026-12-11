import {useState} from 'preact/hooks';
import {validateDocument,validatePath,type ProjectDocument} from '@pixi-playground/shared';
import {ChevronDown,ChevronRight,Folder,Plus,Upload,Package,PanelLeftClose,FilePlus,FolderPlus,Pencil,Trash2} from 'lucide-preact';
import {Menu,Modal,NameEdit} from './ui';
const parent=(path:string)=>path.split('/').slice(0,-1).join('/');
const below=(path:string,root:string)=>path===root||path.startsWith(root+'/');
export function Files({doc,active,phone,open,change,panel,collapse}:{doc:ProjectDocument;active:string;phone:boolean;open:(p:string)=>void;change:(d:ProjectDocument,moved?:(p:string)=>string)=>void;panel:(p:string)=>void;collapse:()=>void}){
  const [selection,setSelection]=useState(active),[hidden,setHidden]=useState<string[]>([]);
  const [form,setForm]=useState<{op:string;path:string}|null>(null),[name,setName]=useState(''),[error,setError]=useState('');
  const [undo,setUndo]=useState<{before:ProjectDocument;after:ProjectDocument}|null>(null);
  const folders=new Set(doc.directories??[]),paths=[...Object.keys(doc.files),...Object.keys(doc.assets)];
  for(const p of [...folders,...paths]){let dir=parent(p);while(dir){folders.add(dir);dir=parent(dir);}}
  const rows=[...folders,...paths].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  const target=folders.has(selection)?selection:parent(selection);
  const start=(op:string,path:string)=>{setForm({op,path});setName(op==='rename'?path.split('/').at(-1)!:'');setError('');if(op==='file'||op==='folder')setHidden(h=>h.filter(p=>!below(path,p)));};
  function submit(){
    if(!form)return;
    try{
      const {op,path}=form;
      const next=structuredClone(doc);
      const dst=[op==='rename'?parent(path):path,name].filter(Boolean).join('/');
      if(op!=='delete'){
        if(name.includes('/'))throw Error('Enter one file or folder name.');
        validatePath(name);
        if(dst!==path&&rows.some(p=>p.toLowerCase()===dst.toLowerCase()))throw Error('A file or folder already uses that name.');
      }
      let move:((p:string)=>string)|undefined;
      if(op==='file')next.files[dst]='';
      if(op==='folder')next.directories=[...(doc.directories??[]),dst];
      if(op==='rename'||op==='delete'){
        if(op==='delete'&&below(next.entry,path))throw Error('Select another entry in Project details first.');
        move=p=>below(p,path)?(op==='delete'?'':dst+p.slice(path.length)):p;
        const remap=(obj:Record<string,unknown>)=>Object.fromEntries(Object.entries(obj).map(([p,v])=>[move!(p),v]).filter(([p])=>p));
        next.files=remap(next.files);next.assets=remap(next.assets);
        next.directories=next.directories?.map(move).filter(Boolean);next.entry=move(next.entry);
      }
      validateDocument(next,{allowOversized:true});
      change(next,move);setSelection(op==='delete'?parent(path):dst);
      if(op==='file')open(dst);
      if(op==='folder'||op==='file')setHidden(hidden.filter(p=>!below(dst,p)));
      if(op==='delete')setUndo({before:doc,after:next});
      setForm(null);
      if(op!=='file')requestAnimationFrame(()=>document.getElementById('tree-'+(op==='delete'?parent(path):dst))?.focus());
    }catch(err){setError((err as Error).message);}
  }
  function field(){
    if(form?.op==='rename')return <div class="tree-form"><NameEdit label="Name" value={name} onInput={setName} save={submit} confirmLabel="Rename" cancelLabel="Cancel rename"
      cancel={()=>{setForm(null);requestAnimationFrame(()=>document.getElementById('tree-'+form.path)?.focus());}}/>{error&&<small role="alert">{error}</small>}</div>;
    return <form class="tree-form" onSubmit={e=>{e.preventDefault();submit();}}>
    <input aria-label="Name" autoFocus value={name} placeholder={form?.op==='folder'?'Folder name':'File name'} onInput={e=>setName(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Escape')setForm(null);}}/>
    {error&&<small role="alert">{error}</small>}<div><button type="submit">Create</button><button type="button" onClick={()=>setForm(null)}>Cancel</button></div></form>;}
  const creating=form?.op==='file'||form?.op==='folder';
  const creation=creating&&<><small class="destination">In /{form.path}</small>{field()}</>;
  return <><div class="bar"><button id="tree-" class="root-folder" aria-label="Select project root" onClick={()=>setSelection('')}>Files</button><span class="grow"/><Menu label="Add file or folder" items={[['New file',()=>start('file',target),FilePlus],['New folder',()=>start('folder',target),FolderPlus]]}><Plus size={17}/></Menu><button class="tool collapse" onClick={collapse} aria-label="Collapse Files"><PanelLeftClose size={15}/></button></div>
    <div class="tree-scroll">{!phone&&form?.path===''&&creation}{rows.filter(path=>!hidden.some(p=>path!==p&&below(path,p))).map(path=>{
      const folder=folders.has(path),asset=Object.hasOwn(doc.assets,path);
      return <div key={path}>{form?.op==='rename'&&form.path===path?field():<div class={'tree-row '+(active===path?'active':'')} style={{paddingLeft:8+(path.split('/').length-1)*14}}>
        <button id={'tree-'+path} class="file" aria-label={'Open '+path} onClick={()=>{setSelection(path);if(folder)setHidden(hidden.includes(path)?hidden.filter(p=>p!==path):[...hidden,path]);else if(asset)panel('Uploads');else open(path);}}>
          {folder?(hidden.includes(path)?<ChevronRight size={13}/>:<ChevronDown size={13}/>):<small>{path.split('.').at(-1)?.toUpperCase()}</small>}{folder&&<Folder size={13}/>} {path.split('/').at(-1)}</button>
        <Menu label={'Actions for '+path} items={[['Rename',()=>start('rename',path),Pencil],['Delete',()=>start('delete',path),Trash2,'danger']]}/></div>}{!phone&&form?.path===path&&creation}</div>;
    })}
    {phone&&creating&&<Modal title={form.op==='file'?'New file':'New folder'} close={()=>setForm(null)}>{creation}</Modal>}
    {undo?.after===doc&&<button onClick={()=>{change(undo.before);setUndo(null);}}>Undo removal</button>}</div>
    <div class="tree-tools"><button onClick={()=>panel('Uploads')}><Upload size={16}/> Uploads</button><button onClick={()=>panel('Runtime & packages')}><Package size={16}/> Runtime &amp; packages</button></div>
    {form?.op==='delete'&&<Modal title={'Delete '+(folders.has(form.path)?'folder':'file')+'?'} close={()=>setForm(null)}><p><strong>{form.path}</strong> · {paths.filter(p=>below(p,form.path)).length} files</p>{error&&<p role="alert">{error}</p>}<div class="actions"><button onClick={()=>setForm(null)}>Cancel</button><button class="destructive" onClick={submit}>Delete {form.path}</button></div></Modal>}
  </>;
}
