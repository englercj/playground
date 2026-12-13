import type {ComponentChildren} from 'preact';
import {useEffect,useLayoutEffect,useId,useRef,useState} from 'preact/hooks';
import {MoreHorizontal,X,Plus,Check,Copy,ChevronDown,Orbit,Square,Type,Circle,Paintbrush} from 'lucide-preact';

export function Brand(){return <a class="brand" href="/" aria-label="Pixi Playground, Discover"><img src="/bunny-64.png" alt=""/><span>Pixi Playground</span></a>;}
export function Header(){
    const path=location.pathname;
    const choose=(id:string)=>()=>location.assign('/new'+(id?'?starter='+id:''));
    return <header class="top"><Brand/><nav>
        <a href="/" aria-current={path==='/'||path==='/index.html'?'page':undefined}>Discover</a>
        <a href="/me" aria-current={path==='/me'?'page':undefined}>My playgrounds</a>
    </nav><span class="grow"/>
    <div class="new-playground">
        <a class="button primary" aria-label="New playground" href="/new"><Plus size={16}/> <span>New<span> playground</span></span></a>
        <Menu label="Choose a starter" items={[
            ['Spiral galaxy',choose(''),Orbit],
            ['Blank canvas',choose('blank'),Square,'group'],
            ['Hello PixiJS',choose('hello'),Type],
            ['Bouncing ball',choose('bounce'),Circle],
            ['Pointer painting',choose('paint'),Paintbrush],
        ]}><ChevronDown size={17}/></Menu>
    </div></header>;
}
export function PolicyLinks({newTab=false}:{newTab?:boolean}){
    return <nav class="policy-links" aria-label="Site information">{[['Terms','/terms'],['Privacy','/privacy']].map(([name,href])=><a key={href} href={href} target={newTab?'_blank':undefined} rel={newTab?'noopener':undefined}>{name}</a>)}</nav>;
}
export function SiteFooter(){return <footer class="site-footer"><PolicyLinks/></footer>;}
export function Missing({detail='This playground is unavailable.'}:{detail?:string}){return <><Header/><main class="page missing"><img src="/bunny-64.png" alt="" width="70"/><h1>Playground unavailable</h1><p>{detail}</p><a href="/">Discover playgrounds</a> · <a href="/new">Start a new playground</a></main><SiteFooter/></>;}
export function Modal({title,children,close,className}:{title:string;children:ComponentChildren;close:()=>void;className?:string}){
  const ref=useRef<HTMLDialogElement>(null),id=useId();
  useEffect(()=>{const dialog=ref.current!;const origin=document.activeElement as HTMLElement;dialog.showModal();return()=>{dialog.close();origin?.focus();};},[]);
  return <dialog ref={ref} class={className} aria-labelledby={id} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===ref.current){const b=ref.current!.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close();}}}>
    <div class="dialog-title"><h2 id={id}>{title}</h2><button class="tool" aria-label="Close dialog" onClick={close}><X size={18}/></button></div>{children}</dialog>;
}
export function CopyLink({label,url}:{label:string;url:string}){
    const input=useRef<HTMLInputElement>(null),[copied,setCopied]=useState(false);
    useEffect(()=>{setCopied(false);},[url]);
    useEffect(()=>{if(copied){const timer=setTimeout(()=>setCopied(false),2200);return()=>clearTimeout(timer);}},[copied]);
    async function copy(){
        try{await navigator.clipboard.writeText(url);setCopied(true);}
        catch{input.current?.focus();input.current?.select();}
    }
    return <div class="share-link"><input aria-label={label} ref={input} readOnly value={url} onFocus={e=>e.currentTarget.select()}/>
        <button aria-label={'Copy '+label} onClick={copy}>{copied?<Check size={16}/>:<Copy size={16}/>} {copied?'Copied':'Copy'}</button></div>;
}
export function NameEdit({label,value,onInput,save,cancel,busy=false,confirmLabel,cancelLabel}:{label:string;value:string;onInput:(v:string)=>void;save:()=>void;cancel:()=>void;busy?:boolean;confirmLabel:string;cancelLabel:string}){
    const field=useRef<HTMLInputElement>(null);
    useLayoutEffect(()=>{field.current?.focus();field.current?.select();},[]);
    return <form class="inline-name" onSubmit={e=>{e.preventDefault();if(!busy)save();}}>
        <input ref={field} aria-label={label} value={value} disabled={busy} onInput={e=>onInput(e.currentTarget.value)}
            onKeyDown={e=>{if(e.isComposing&&e.key==='Enter')e.preventDefault();if(!e.isComposing&&e.key==='Escape'){e.preventDefault();cancel();}}}/>
        <button class="tool" aria-label={confirmLabel} title={confirmLabel} disabled={busy}><Check size={16}/></button>
        <button type="button" class="tool" aria-label={cancelLabel} title={cancelLabel} disabled={busy} onClick={cancel}><X size={16}/></button>
    </form>;
}
export type MenuItem=[string,()=>void,typeof Plus,('group'|'danger')?];
export function Menu({label,items,children}:{label:string;items:MenuItem[];children?:ComponentChildren}){
  const [open,setOpen]=useState(false),anchor=useRef<HTMLButtonElement>(null),ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(!open)return;
    const a=anchor.current!,m=ref.current!,box=a.getBoundingClientRect();
    m.style.left=Math.max(5,Math.min(innerWidth-m.offsetWidth-5,box.right-m.offsetWidth))+'px';
    m.style.top=(box.bottom+m.offsetHeight+5>innerHeight?Math.max(5,box.top-m.offsetHeight-4):box.bottom+4)+'px';
    m.querySelector('button')?.focus();
    const outside=(e:Event)=>{if(!m.contains(e.target as Node)&&!a.contains(e.target as Node))setOpen(false);};
    document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);
  },[open]);
  return <><button ref={anchor} class="tool" aria-label={label} aria-haspopup="menu" aria-expanded={open} title={label} onClick={()=>setOpen(!open)}>{children??<MoreHorizontal size={20}/>}</button>
    {open&&<div class="popup" ref={ref} role="menu" onKeyDown={e=>{
      if(e.key==='Escape'){setOpen(false);anchor.current?.focus();}
      if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();const btns=Array.from(ref.current!.querySelectorAll('button'));const next=(btns.indexOf(document.activeElement as HTMLButtonElement)+(e.key==='ArrowDown'?1:-1)+btns.length)%btns.length;btns[next]?.focus();}
    }}>{items.map(([name,action,Icon,group])=><div key={name}>{group&&<hr/>}<button role="menuitem" class={group} onClick={()=>{setOpen(false);anchor.current?.focus();action();}}><Icon size={16} aria-hidden="true"/>{name}</button></div>)}</div>}</>;
}
export function Meters({used,count,maxBytes=50*1024*1024,maxProjects=200}:{used:number;count:number;maxBytes?:number;maxProjects?:number}){
  return <div class="meters"><label>Playgrounds <b>{count} / {maxProjects}</b><meter max={maxProjects} value={count}/></label>
    <label>Storage <b>{(used/1048576).toFixed(2)} / {maxBytes/1048576} MiB</b><meter max={maxBytes} value={used}/></label></div>;
}
