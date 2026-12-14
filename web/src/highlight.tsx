import type {RefObject} from 'preact';
import {useLayoutEffect,useMemo,useRef,useState} from 'preact/hooks';

type Range=[number,number,string];
type Result={source:string;path:string;ranges:Range[]};

// One non-interactive mirror for the active textarea. The browser still owns
// composition, text selection, undo and the scroll position of each open file.
export function Highlight({input,path,text}:{input:RefObject<HTMLTextAreaElement>;path:string;text:string}){
    const source=useMemo(()=>text.replace(/\r\n?/g,'\n'),[text]);
    const language=path.split('.').at(-1)!.toLowerCase();
    const worker=useRef<Worker>();
    const request=useRef(0);
    const mirror=useRef<HTMLPreElement>(null);
    const [result,setResult]=useState<Result>();
    const [block,setBlock]=useState(0);
    useLayoutEffect(()=>{
        const tokenizer=new Worker(new URL('./highlight.worker.ts',import.meta.url),{type:'module'});
        worker.current=tokenizer;
        return ()=>tokenizer.terminate();
    },[]);
    useLayoutEffect(()=>{
        const id=++request.current;
        const tokenizer=worker.current!;
        tokenizer.onmessage=({data})=>{
            if(data.id===id)setResult({source,path,ranges:data.ranges});
        };
        tokenizer.postMessage({id,source,language});
    },[source,path,language]);

    useLayoutEffect(()=>{
        const el=input.current,layer=mirror.current;
        if(!el||!layer)return;
        const lineHeight=parseFloat(getComputedStyle(el).lineHeight);
        const follow=()=>{
            layer.style.transform=`translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;
            setBlock(Math.floor(el.scrollTop/lineHeight/100));
        };
        follow();
        el.addEventListener('scroll',follow);
        return ()=>el.removeEventListener('scroll',follow);
    },[path,input]);

    const ready=result?.path===path;
    const content=useMemo(()=>{
        if(!ready)return null;
        // Limit the number of spans in long imports, retaining plain text above
        // and below the visible lines so the two scroll geometries stay identical.
        const nodes=[];
        let start=0,end=source.length;
        if(result.ranges.length>3000){
            for(let line=0,offset=0;offset<source.length;line++){
                if(line===(block-1)*100)start=offset;
                if(line===(block+2)*100){end=offset;break;}
                const next=source.indexOf('\n',offset);
                if(next<0)break;
                offset=next+1;
            }
        }
        // While the worker catches up, keep unchanged text colored instead
        // of flashing the entire file back to plain text on every keystroke.
        const old=result.source,delta=source.length-old.length;
        let left=old.length,right=old.length;
        if(old!==source){
            left=0;
            while(left<old.length&&old[left]===source[left])left++;
            while(right>left&&right+delta>left&&old[right-1]===source[right+delta-1])right--;
        }
        let cursor=0;
        for(const [a,b,type] of result.ranges){
            if(a<right&&b>left)continue;
            const shift=a>=right?delta:0;
            const from=a+shift,to=b+shift;
            if(to<=start)continue;
            // Bound DOM work even for a minified file on a single line.
            if(from>=end||nodes.length>=10000)break;
            if(from>cursor)nodes.push(source.slice(cursor,from));
            nodes.push(<span class={'syntax-'+type}>{source.slice(from,to)}</span>);
            cursor=to;
        }
        nodes.push(source.slice(cursor));
        return nodes;
    },[ready,result,source,block]);
    return <pre ref={mirror} class={'source-colors'+(ready?' ready':'')} aria-hidden="true">{content}</pre>;
}
