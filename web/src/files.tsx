import {useState} from 'preact/hooks';
import {validateDocument,validatePath,type ProjectDocument} from '@pixi-playground/shared';
import {ChevronDown,ChevronRight,Folder,Plus,Upload,Package,PanelLeftClose,FilePlus,FolderPlus,Pencil,Trash2,Copy} from 'lucide-preact';
import {Menu,Modal,NameEdit,CopyLink,type MenuItem} from './ui';
const parent=(path:string)=>path.split('/').slice(0,-1).join('/');
const below=(path:string,root:string)=>path===root||path.startsWith(root+'/');
type Operation='file'|'folder'|'rename'|'delete';
export function Files({doc,active,open,change,panel,collapse,removeUpload}:{doc:ProjectDocument;active:string;open:(p:string)=>void;change:(d:ProjectDocument,moved?:(p:string)=>string)=>void;panel:(p:string)=>void;collapse:()=>void;removeUpload?:(path:string)=>void}){
    const [selection,setSelection]=useState(active),[hidden,setHidden]=useState<string[]>([]);
    const [form,setForm]=useState<{op:Operation;path:string}|null>(null),[name,setName]=useState(''),[error,setError]=useState('');
    const [copy,setCopy]=useState(''),[notice,setNotice]=useState('');
    async function copyUrl(url:string){
        try{await navigator.clipboard.writeText(url);setNotice('URL copied');setTimeout(()=>setNotice(''),2000);}
        catch{setCopy(url);}
    }
    const folders=new Set(doc.directories??[]),paths=[...Object.keys(doc.files),...Object.keys(doc.assets)];
    for(const p of [...folders,...paths]){let dir=parent(p);while(dir){folders.add(dir);dir=parent(dir);}}
    const rows=[...folders,...paths].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
    const target=folders.has(selection)?selection:folders.has(parent(selection))?parent(selection):'';
    const locked=(path:string)=>(folders.has(path)&&(path==='src'||path==='assets'))||
        Object.entries(doc.assets).some(([p,a])=>a.id&&below(p,path));
    function start(op:Operation,path:string){
        setForm({op,path});setError('');
        if(op==='rename')setName(path.split('/').at(-1)!);
        if(op==='file'||op==='folder'){
            const existing=new Set(rows.map(p=>p.toLowerCase()));
            let i=1,proposed;
            do {
                const suffix=i===1?'':' '+i;
                proposed=op==='folder'?'New folder'+suffix:'untitled'+suffix+(doc.entry.endsWith('.ts')?'.ts':'.js');
                i++;
            }while(existing.has([path,proposed].filter(Boolean).join('/').toLowerCase()));
            setName(proposed);setHidden(h=>h.filter(p=>!below(path,p)));
        }
    }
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
                if(locked(path))throw Error('Manage uploaded files in Uploads.');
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
            setForm(null);
            if(op!=='file')requestAnimationFrame(()=>document.getElementById('tree-'+(op==='delete'?parent(path):dst))?.focus());
        }catch(err){setError((err as Error).message);}
    }
    const rename=form?.op==='rename';
    const field=form&&form.op!=='delete'&&<div key={form.op+form.path} class="tree-form">
        <NameEdit label="Name" value={name} onInput={setName} save={submit}
            confirmLabel={rename?'Rename':'Create'} cancelLabel={rename?'Cancel rename':'Cancel creation'}
            cancel={()=>{setForm(null);requestAnimationFrame(()=>document.getElementById('tree-'+form.path)?.focus());}}/>
        {error&&<small role="alert">{error}</small>}
    </div>;
    const creation=!rename&&field;
    return <>
        <div class="bar"><button id="tree-" class="root-folder" aria-label="Select project root" onClick={()=>setSelection('')}>Files</button><span class="grow"/>
            <Menu label="Add file or folder" items={[['New file',()=>start('file',target),FilePlus],['New folder',()=>start('folder',target),FolderPlus]]}><Plus size={17}/></Menu>
            <button class="tool collapse" onClick={collapse} aria-label="Collapse Files"><PanelLeftClose size={15}/></button>
        </div>
        <div class="tree-scroll">{form?.path===''&&creation}{rows.filter(path=>!hidden.some(p=>path!==p&&below(path,p))).map(path=>{
            const folder=folders.has(path),asset=Object.hasOwn(doc.assets,path);
            const actions:MenuItem[]=asset?[['Copy URL',()=>copyUrl(doc.assets[path].url),Copy]]:[];
            if(asset&&doc.assets[path].id&&removeUpload)actions.push(['Delete',()=>removeUpload(path),Trash2,'danger']);
            if(!locked(path))actions.push(['Rename',()=>start('rename',path),Pencil],['Delete',()=>start('delete',path),Trash2,'danger']);
            return <div key={path}>{rename&&form.path===path?field:<div class={'tree-row '+(active===path?'active':'')} style={{paddingLeft:8+(path.split('/').length-1)*14}}>
                <button id={'tree-'+path} class="file" aria-label={'Open '+path} onClick={()=>{setSelection(path);if(folder)setHidden(hidden.includes(path)?hidden.filter(p=>p!==path):[...hidden,path]);else if(asset)panel('Uploads');else open(path);}}>
                    {folder?(hidden.includes(path)?<ChevronRight size={13}/>:<ChevronDown size={13}/>):<small>{path.split('.').at(-1)?.toUpperCase()}</small>}{folder&&<Folder size={13}/>} {path.split('/').at(-1)}</button>
                {!!actions.length&&<Menu label={'Actions for '+path} items={actions}/>}</div>}{form?.path===path&&creation}</div>;
        })}</div>
        {notice&&<p role="status">{notice}</p>}
        {copy&&<Modal title="File URL" close={()=>setCopy('')}><CopyLink url={copy} label="file URL"/></Modal>}
        <div class="tree-tools"><button onClick={()=>panel('Uploads')}><Upload size={16}/> Uploads</button><button onClick={()=>panel('Runtime & scripts')}><Package size={16}/> Runtime &amp; scripts</button></div>
        {form?.op==='delete'&&<Modal title={'Delete '+(folders.has(form.path)?'folder':'file')+' “'+form.path.split('/').at(-1)+'”?'} close={()=>setForm(null)}>
            <p>This action cannot be undone.</p>{error&&<p role="alert">{error}</p>}
            <div class="actions"><button onClick={()=>setForm(null)}>Cancel</button><button class="destructive" onClick={submit}>Delete</button></div></Modal>}
    </>;
}
