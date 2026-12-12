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
import 'monaco-editor/esm/vs/editor/contrib/find/browser/findController';
import 'monaco-editor/esm/vs/editor/contrib/comment/browser/comment';
import 'monaco-editor/esm/vs/editor/contrib/format/browser/formatActions';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import {pixiTypes} from './pixi-types';
import type {ProjectDocument} from '@pixi-playground/shared';
import {packBytes} from './preview';
import {Modal} from './ui';
import {resolveNpm} from './resolve-npm';
(window as typeof window & {MonacoEnvironment:unknown}).MonacoEnvironment={getWorker:(_:string,label:string)=>label==='typescript'||label==='javascript'?new TsWorker():new EditorWorker()};
type API=typeof import('monaco-editor');
const ts=(monaco as unknown as API).languages.typescript;
// Monaco model URIs are immutable. Replay its grouped text operations into the
// replacement model on rename, including the undone tail of the history.
type HistoryModel=monaco.editor.ITextModel & {canUndo():boolean;canRedo():boolean;undo():void;redo():void};
function renamedModel(previous:monaco.editor.ITextModel,language:string,uri:monaco.Uri){
  const old=previous as HistoryModel;
  let undoCount=0;
  while(old.canUndo()){
    const before=old.getAlternativeVersionId();old.undo();
    if(old.getAlternativeVersionId()===before)break;
    undoCount++;
  }
  const replacement=monaco.editor.createModel(old.getValue(),language,uri) as HistoryModel;
  const record=old.onDidChangeContent(event=>{
    replacement.pushEditOperations(null,event.changes.map(c=>({range:c.range,text:c.text})),()=>null);
    replacement.pushStackElement();
  });
  let operations=0;
  while(old.canRedo()){
    const before=old.getAlternativeVersionId();old.redo();
    if(old.getAlternativeVersionId()===before)break;
    operations++;
  }
  record.dispose();
  for(let i=undoCount;i<operations;i++)replacement.undo();
  return replacement;
}
for(const service of [ts.typescriptDefaults,ts.javascriptDefaults]){
  service.setCompilerOptions({target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.NodeJs,allowJs:true,allowNonTsExtensions:true,resolveJsonModule:true,esModuleInterop:true,strict:true,skipLibCheck:true});
  service.setEagerModelSync(true);
}
export default function Code(props:{doc:ProjectDocument;active:string;moved:Map<string,string>;allowNpm:boolean;reveal:{path:string;line:number;column:number;tick:number};edit:(path:string,value:string,start:number)=>void;cursor:(line:number,column:number)=>void;open:(p:string,line?:number,column?:number)=>void}){
  const ref=useRef<HTMLDivElement>(null),editor=useRef<monaco.editor.IStandaloneCodeEditor|null>(null);
  const models=useRef(new Map<string,monaco.editor.ITextModel>()),views=useRef(new Map<string,monaco.editor.ICodeEditorViewState|null>());
  const current=useRef(props);current.current=props;
  const syncing=useRef(false);
  const [typeError,setTypeError]=useState(false);
  const [definition,setDefinition]=useState<{model:monaco.editor.ITextModel;position:monaco.IPosition}|null>(null);
  const declarationHost=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!definition||!declarationHost.current)return;
    const view=monaco.editor.create(declarationHost.current,{model:definition.model,automaticLayout:true,readOnly:true,
      wordWrap:'on',fontSize:14,scrollBeyondLastLine:false,minimap:{enabled:false},theme:'vs-dark',ariaLabel:'Declaration source'});
    view.setPosition(definition.position);view.revealPositionInCenter(definition.position,monaco.editor.ScrollType.Immediate);
    return()=>view.dispose();
  },[definition]);
  useLayoutEffect(()=>{
    const ed=monaco.editor.create(ref.current!,{model:null,theme:'vs-dark',automaticLayout:true,minimap:{enabled:false},fontSize:14,tabSize:4,insertSpaces:true,detectIndentation:false,scrollBeyondLastLine:false,ariaLabel:'Source editor',gotoLocation:{multipleDefinitions:'goto'},fixedOverflowWidgets:true});
    editor.current=ed;
    ed.onDidChangeModelContent(()=>{
      const model=ed.getModel(),path=model?.uri.path.slice('/project/'.length);
      if(syncing.current||!model||!path||!Object.hasOwn(current.current.doc.files,path))return;
      current.current.edit(path,model.getValue(),performance.now());
    });
    ed.onDidChangeCursorPosition(e=>{if(!syncing.current)current.current.cursor(e.position.lineNumber,e.position.column);});
    const opener=monaco.editor.registerEditorOpener({openCodeEditor:(_,resource,position)=>{
      if(resource.scheme!=='file'||!resource.path.startsWith('/project/'))return false;
      const path=resource.path.slice('/project/'.length);
      const target=!position?{lineNumber:1,column:1}:'lineNumber' in position?position:{lineNumber:position.startLineNumber,column:position.startColumn};
      if(Object.hasOwn(current.current.doc.files,path)){
        setDefinition(null);
        current.current.open(path,target.lineNumber,target.column);
        ed.focus();return true;
      }
      const model=monaco.editor.getModel(resource);
      if(!model||!path.endsWith('.d.ts'))return false;
      setDefinition({model,position:target});return true;
    }});
    performance.mark('pixi:editor-ready');
    return()=>{opener.dispose();ed.dispose();for(const model of models.current.values())model.dispose();models.current.clear();};
  },[]);
  useEffect(()=>{
    let active=true;const lifetime=new AbortController(),disposables:monaco.IDisposable[]=[];
    if(props.allowNpm)for(const dep of props.doc.packages){
      if(dep.kind!=='npm'||!dep.typesUrl)continue;
      void resolveNpm([dep.url],lifetime.signal).then(([info])=>{
        if(!active||!info.declarations||info.typesUrl!==dep.typesUrl)return;
        for(const service of [ts.typescriptDefaults,ts.javascriptDefaults])disposables.push(service.addExtraLib(info.declarations,'file:///project/node_modules/'+dep.name+'/index.d.ts'));
      }).catch(()=>{});
    }
    setTypeError(false);setDefinition(null);
    void pixiTypes(props.doc.runtime,lifetime.signal).then(files=>{
      if(!active||!files.size)return;
      for(const [path,text] of files){
        const global=props.doc.mode==='classic'&&path==='pixi.js/index.d.ts'&&!/declare (?:namespace|module) PIXI|export as namespace PIXI/.test(text);
        const declaration=global?text+'\nexport as namespace PIXI;':text;
        for(const service of [ts.typescriptDefaults,ts.javascriptDefaults]){
          disposables.push(service.addExtraLib(declaration,'file:///project/node_modules/'+path));
        }
      }
      performance.mark('pixi:types-ready');
    }).catch(()=>{if(active)setTypeError(true);});
    for(const p of props.doc.packages){
      if(p.kind!=='catalog')continue;
      void packBytes(p.typesUrl,p.typesDigest).then(bytes=>{
        if(!active)return;
        for(const service of [ts.typescriptDefaults,ts.javascriptDefaults]){
          disposables.push(service.addExtraLib(new TextDecoder().decode(bytes),'file:///project/node_modules/'+p.name+'/index.d.ts'));
        }
      }).catch(()=>{});
    }
    return()=>{active=false;lifetime.abort();for(const d of disposables)d.dispose();for(const model of monaco.editor.getModels()){
      if(model.uri.path.startsWith('/project/node_modules/'))model.dispose();
    }};
  },[props.doc.mode,JSON.stringify(props.doc.runtime),JSON.stringify(props.doc.packages),props.allowNpm]);
  useLayoutEffect(()=>{
    const ed=editor.current!;
    syncing.current=true;
    for(const [path,source] of Object.entries(props.doc.files)){
      const uri=monaco.Uri.from({scheme:'file',path:'/project/'+path});
      let model=models.current.get(path);
      const lang=path.endsWith('.ts')?'typescript':path.endsWith('.js')?'javascript':path.endsWith('.json')?'json':'css';
      if(!model){
        const oldPath=props.moved.get(path),old=oldPath?models.current.get(oldPath):null;
        if(old&&!Object.hasOwn(props.doc.files,oldPath!)){
          const view=ed.getModel()===old?ed.saveViewState():views.current.get(old.uri.toString());
          model=renamedModel(old,lang,uri);views.current.set(uri.toString(),view??null);
        }else model=monaco.editor.createModel(source,lang,uri);
        model.updateOptions({tabSize:4,insertSpaces:true});models.current.set(path,model);
      }
      else if(source!==model.getValue())model.setValue(source);
    }
    const next=models.current.get(props.active)!;
    if(ed.getModel()!==(next??null)){
      const old=ed.getModel();if(old)views.current.set(old.uri.toString(),ed.saveViewState());
      ed.setModel(next??null);if(next)ed.restoreViewState(views.current.get(next.uri.toString())??null);
      const pos=ed.getPosition();if(pos)props.cursor(pos.lineNumber,pos.column);
    }
    for(const [p,m] of models.current)if(!Object.hasOwn(props.doc.files,p)){m.dispose();models.current.delete(p);views.current.delete(m.uri.toString());}
    syncing.current=false;
  },[props.doc,props.active]);
  useEffect(()=>{const ed=editor.current;if(ed&&props.reveal.path===props.active){ed.setPosition({lineNumber:props.reveal.line,column:props.reveal.column});ed.revealLineInCenterIfOutsideViewport(props.reveal.line);}},[props.reveal]);
  return <><div class="monaco-host" hidden={!props.active} ref={ref}/>{typeError&&<span class="type-warning" role="status">PixiJS editor types unavailable</span>}{definition&&<Modal className="declaration-reader" title={'Declaration · '+definition.model.uri.path.split('/').at(-1)} close={()=>setDefinition(null)}><p>{definition.model.uri.path} · Line {definition.position.lineNumber}</p><div class="declaration-source" ref={declarationHost}/></Modal>}</>;
}
