import {useEffect,useRef,useState} from 'preact/hooks';
import {Play} from 'lucide-preact';
import {validateDocument} from '@pixi-playground/shared';
import {api,projectPath,type Snapshot,type Summary} from './client';
import type {Preview} from './preview';

const delay=1500;
const canPreview='(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)';

export function Art({p,interactive}:{p:Summary;interactive:boolean}){
    const hue=Array.from(p.slug).reduce((n,c)=>(n*31+c.charCodeAt(0))%360,0);
    const [state,setState]=useState<'idle'|'waiting'|'loading'|'playing'|'unavailable'>('idle');
    const stage=useRef<HTMLDivElement>(null);
    const active=state!=='idle';

    useEffect(()=>{
        if(!active)return;
        const controller=new AbortController();
        const {signal}=controller;
        const close=()=>setState('idle');
        let player:Preview|undefined;
        let timeout=0;
        function stop(){
            clearTimeout(timeout);
            controller.abort();
            player?.dispose();
        }
        function unavailable(){
            if(signal.aborted)return;
            stop();
            setState('unavailable');
        }
        async function play(){
            setState('loading');
            timeout=window.setTimeout(unavailable,12000);
            try{
                const {document:doc}=await api<Snapshot>(projectPath(p.slug),'GET',undefined,false,signal);
                if(signal.aborted)return;
                validateDocument(doc,{allowOversized:true});
                // Hover only runs self-contained code with a pinned Pixi build.
                if(doc.packages.length || (doc.runtime.kind==='classic'&&!doc.runtime.artifact))return unavailable();
                const {Preview}=await import('./preview');
                if(signal.aborted || !stage.current)return;
                player=new Preview(stage.current,{
                    state(message){
                        if(signal.aborted)return;
                        if(message==='Running'){
                            clearTimeout(timeout);
                            setState('playing');
                        }else if(message==='Build failed'||message==='Preview failed')unavailable();
                    },
                    logs(rows){if(rows.some(row=>row.level==='error'))unavailable();},
                    reset(){},fps(){},
                },true);
                player.update(doc,'open');
            }catch{unavailable();}
        }
        const timer=window.setTimeout(play,delay);
        window.addEventListener('blur',close);
        window.addEventListener('scroll',close);
        document.addEventListener('visibilitychange',close);
        const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};
        document.addEventListener('keydown',escape);
        return ()=>{
            clearTimeout(timer);
            stop();
            window.removeEventListener('blur',close);
            window.removeEventListener('scroll',close);
            document.removeEventListener('visibilitychange',close);
            document.removeEventListener('keydown',escape);
        };
    },[active,p.slug]);

    return <div class="art" style={{'--hue':hue,'--delay':delay+'ms'}}
        onPointerEnter={e=>{
            if(interactive&&e.pointerType==='mouse'&&matchMedia(canPreview).matches&&!document.hidden)setState('waiting');
        }} onPointerLeave={()=>setState('idle')} onPointerCancel={()=>setState('idle')}>
        {p.stillUrl&&<img loading="lazy" src={p.stillUrl} alt="" onError={e=>e.currentTarget.hidden=true}/>}
        {active&&<div class={'tile-stage '+state} ref={stage} inert aria-hidden="true"/>}
        {active&&state!=='playing'&&<span class={'tile-hint '+state} aria-hidden="true">
            <Play size={13} fill="currentColor"/>{state==='waiting'?'Preview':state==='loading'?'Loading…':'Open to run'}
        </span>}
    </div>;
}
