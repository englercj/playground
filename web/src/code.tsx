import {useEffect,useLayoutEffect,useRef,useState} from 'preact/hooks';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/language/typescript/monaco.contribution';
import 'monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution';
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution';
import 'monaco-editor/esm/vs/editor/contrib/suggest/browser/suggestController';
import 'monaco-editor/esm/vs/editor/contrib/gotoSymbol/browser/goToCommands';
import 'monaco-editor/esm/vs/editor/contrib/hover/browser/hoverContribution';
import 'monaco-editor/esm/vs/editor/contrib/toggleTabFocusMode/browser/toggleTabFocusMode';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import {packRoot,pixiPack,type ProjectDocument} from '@pixi-playground/shared';
import {packBytes} from './preview';
import {Modal} from './ui';
(window as typeof window & {MonacoEnvironment:unknown}).MonacoEnvironment={getWorker:(_:string,label:string)=>label==='typescript'||label==='javascript'?new TsWorker():new EditorWorker()};
type API=typeof import('monaco-editor');
const ts=(monaco as unknown as API).languages.typescript;
for(const service of [ts.typescriptDefaults,ts.javascriptDefaults]){
  service.setCompilerOptions({target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.NodeJs,allowJs:true,allowNonTsExtensions:true,resolveJsonModule:true,esModuleInterop:true,strict:true,skipLibCheck:true});
  service.setEagerModelSync(true);
}
export default function Code(props:{doc:ProjectDocument;active:string;reveal:{path:string;line:number;tick:number};edit:(path:string,value:string,start:number)=>void;cursor:(line:number)=>void;open:(p:string,line?:number)=>void}){
  const ref=useRef<HTMLDivElement>(null),editor=useRef<monaco.editor.IStandaloneCodeEditor|null>(null);
  const models=useRef(new Map<string,monaco.editor.ITextModel>()),views=useRef(new Map<string,monaco.editor.ICodeEditorViewState|null>());
  const current=useRef(props);current.current=props;
  const syncing=useRef(false);
  const [definition,setDefinition]=useState<{model:monaco.editor.ITextModel;line:number}|null>(null);
  const declarationHost=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!definition||!declarationHost.current)return;
    const view=monaco.editor.create(declarationHost.current,{model:definition.model,automaticLayout:true,readOnly:true,minimap:{enabled:false},theme:'vs-dark',ariaLabel:'Declaration source'});
    view.setPosition({lineNumber:definition.line,column:1});view.revealLineInCenter(definition.line);
    return()=>view.dispose();
  },[definition]);
  useLayoutEffect(()=>{
    const ed=monaco.editor.create(ref.current!,{model:null,theme:'vs-dark',automaticLayout:true,minimap:{enabled:false},fontSize:14,tabSize:2,scrollBeyondLastLine:false,ariaLabel:'Source editor',fixedOverflowWidgets:true});
    editor.current=ed;
    ed.onDidChangeModelContent(()=>{
      const model=ed.getModel(),path=model?.uri.path.slice('/project/'.length);
      if(syncing.current||!model||!path||!Object.hasOwn(current.current.doc.files,path))return;
      current.current.edit(path,model.getValue(),performance.now());
    });
    ed.onDidChangeCursorPosition(e=>current.current.cursor(e.position.lineNumber));
    const opener=monaco.editor.registerEditorOpener({openCodeEditor:(_,resource,position)=>{
      const path=resource.path.slice('/project/'.length);
      const line=position?('lineNumber' in position?position.lineNumber:position.startLineNumber):1;
      if(!models.current.has(path)){
        const model=monaco.editor.getModel(resource);
        if(!model||!resource.path.endsWith('.d.ts'))return false;
        setDefinition({model,line});return true;
      }
      current.current.open(path,line);ed.focus();return true;
    }});
    performance.mark('pixi:editor-ready');
    return()=>{opener.dispose();ed.dispose();for(const model of models.current.values())model.dispose();models.current.clear();};
  },[]);
  useEffect(()=>{
    let active=true;const disposables:monaco.IDisposable[]=[];
    const legacy=props.doc.runtime.kind==='classic'?props.doc.runtime.declarations:null;
    if(legacy&&legacy.url==='/legacy/pixi/'+legacy.sha256+'.d.ts')void packBytes(legacy.url,legacy.sha256).then(bytes=>{
      if(!active)return;
      for(const service of [ts.typescriptDefaults,ts.javascriptDefaults])disposables.push(service.addExtraLib(new TextDecoder().decode(bytes),'file:///project/legacy/pixi.d.ts'));
    }).catch(()=>{});
    if(props.doc.mode==='module')void Promise.all([[packRoot+'pixi.d.ts',pixiPack.typesDigest,'pixi.js'],...props.doc.packages.flatMap(p=>p.kind==='catalog'?[[p.typesUrl,p.typesDigest,p.name]]:[])].map(async([url,digest,name])=>{
      const text=new TextDecoder().decode(await packBytes(url,digest));if(!active)return;
      const uri='file:///project/node_modules/'+name+'/index.d.ts';
      for(const service of [ts.typescriptDefaults,ts.javascriptDefaults])disposables.push(service.addExtraLib(text,uri));
    })).then(()=>{if(active)performance.mark('pixi:types-ready');}).catch(()=>{});
    return()=>{active=false;for(const d of disposables)d.dispose();for(const model of monaco.editor.getModels()){
      if(model.uri.path.startsWith('/project/node_modules/')||model.uri.path==='/project/legacy/pixi.d.ts')model.dispose();
    }};
  },[props.doc.mode,JSON.stringify(props.doc.runtime),JSON.stringify(props.doc.packages)]);
  useLayoutEffect(()=>{
    const ed=editor.current!;
    syncing.current=true;
    for(const [path,source] of Object.entries(props.doc.files)){
      const uri=monaco.Uri.from({scheme:'file',path:'/project/'+path});
      let model=models.current.get(path);
      const lang=path.endsWith('.ts')?'typescript':path.endsWith('.js')?'javascript':path.endsWith('.json')?'json':'css';
      if(!model){model=monaco.editor.createModel(source,lang,uri);models.current.set(path,model);}
      else if(source!==model.getValue())model.setValue(source);
    }
    const next=models.current.get(props.active)!;
    if(next&&ed.getModel()!==next){
      const old=ed.getModel();if(old)views.current.set(old.uri.toString(),ed.saveViewState());
      ed.setModel(next);ed.restoreViewState(views.current.get(next.uri.toString())??null);
    }
    for(const [p,m] of models.current)if(!Object.hasOwn(props.doc.files,p)){m.dispose();models.current.delete(p);views.current.delete(m.uri.toString());}
    syncing.current=false;
  },[props.doc,props.active]);
  useEffect(()=>{const ed=editor.current;if(ed&&props.reveal.path===props.active){ed.setPosition({lineNumber:props.reveal.line,column:1});ed.revealLineInCenterIfOutsideViewport(props.reveal.line);}},[props.reveal]);
  return <><div class="monaco-host" ref={ref}/>{definition&&<Modal title={'Declaration · '+definition.model.uri.path.split('/').at(-1)} close={()=>setDefinition(null)}><p>{definition.model.uri.path} · Line {definition.line}</p><div ref={declarationHost} style={{height:'55dvh'}}/></Modal>}</>;
}
