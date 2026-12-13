import {useEffect,useRef,useState} from 'preact/hooks';
import {Header,Missing,Modal,Menu,Meters,SiteFooter,NameEdit} from './ui';
import {api,ApiError,projectPath,publicationNotice,signIn,signedIn,signOut,consumeReturn,type List,type Library,type Summary,type Mutation} from './client';
import {ClaimDialog,SignInDialog,Unclaimed} from './account';
import {Art} from './art';
import {CalendarDays,Search,Eye,Trash2,LogOut,Pencil} from 'lucide-preact';
const title=(p:Summary)=>p.title||'Untitled playground';
function storageSize(bytes:number){
  if(bytes<1024)return bytes+' B';
  return bytes<1048576?(bytes/1024).toFixed(1)+' KiB':(bytes/1048576).toFixed(2)+' MiB';
}
const stamp=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
const detailedStamp=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'medium'});
function Published({p}:{p:Summary}){
  if(!p.createdAt)return null;
  const date=new Date(p.createdAt);
  return <time dateTime={p.createdAt} title={'Published '+date.toLocaleString()}><CalendarDays size={14} aria-hidden="true"/>{(named(p)?stamp:detailedStamp).format(date)}</time>;
}
function named(p:Summary){return p.title?.trim()&&!/^untitled( playground)?$/i.test(p.title.trim());}
export function Gallery({creator,privateList}:{creator?:string;privateList:boolean}){
  const initial=new URLSearchParams(location.search);
  initial.delete('tag');
  const [query,setQuery]=useState(initial.get('q')??''),[sort,setSort]=useState('recent');
  const [params,setParams]=useState(initial.toString()),[data,setData]=useState<List|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[missing,setMissing]=useState(false);
  const [action,setAction]=useState<{kind:string;item?:Summary}|null>(null),[notice,setNotice]=useState(()=>sessionStorage.getItem('pixi.publicationNotice')??'');
  useEffect(()=>{sessionStorage.removeItem('pixi.publicationNotice');},[]);
  const generation=useRef(0);
  const [editing,setEditing]=useState<string|null>(null);
  async function rename(){
    if(editing===null||!list||busy)return;
    setBusy(true);setNotice('');
    try{
      const result=await api<{account:Library['account'];published:boolean;feedPublished:boolean}>('/me/profile','PATCH',{displayName:editing});
      setData({...list,account:result.account,items:list.items.map(item=>({...item,owner:result.account}))} as Library);
      setEditing(null);
      if(!result.published||!result.feedPublished)setNotice('Name saved. Some bylines could not be refreshed. Save your display name again to retry.');
    }catch(err){setNotice(String(err));}finally{setBusy(false);}
  }
  function filter(q:string){
    const p=new URLSearchParams();if(q.trim())p.set('q',q.trim());
    history.pushState(null,'',location.pathname+(p.size?'?'+p:''));setParams(p.toString());setQuery(q);
  }
  async function load(append=false){
    const gen=++generation.current;
    setBusy(true);setError('');
    try{
      const p=new URLSearchParams(params),cursor=append&&data?.nextCursor;
      if(cursor)p.set('cursor',cursor);
      if(privateList&&!(await signedIn())){setAction({kind:'login'});return;}
      const endpoint=privateList?'/me/playgrounds':creator?'/creators/'+encodeURIComponent(creator)+'/playgrounds':'/playgrounds';
      const result=await api<List>(endpoint+(p.size?'?'+p:''),'GET',undefined,privateList);
      if(gen!==generation.current)return;
      setData(append&&data?{...result,items:[...data.items,...result.items]}:result);
      const resumed=consumeReturn();
      if(resumed?.startsWith('claim:')){
        const slug=resumed.slice(6);
        await api(projectPath(slug)+'/claim','POST',{});
        location.assign('/p/'+encodeURIComponent(slug));return;
      }
    }catch(err){if(gen===generation.current){if(err instanceof ApiError&&err.status===404)setMissing(true);else setError(String(err));}}
    finally{if(gen===generation.current)setBusy(false);}
  }
  useEffect(()=>{void load();return()=>{generation.current++;};},[params]);
  useEffect(()=>{const back=()=>{setParams(location.search.slice(1));setQuery(new URLSearchParams(location.search).get('q')??'');};addEventListener('popstate',back);return()=>removeEventListener('popstate',back);},[]);
  useEffect(()=>{document.title=(privateList?'My playgrounds':creator?'Creator gallery':'Discover')+' · Pixi Playground';},[]);
  function close(){setAction(null);setNotice('');}
  async function confirm(){
    if(!action)return;
    try{
      setBusy(true);setNotice('');
      const p=action.item!,url=projectPath(p.slug);
      if(action.kind==='claim'){
        if(!(await signedIn())){setAction({kind:'login',item:p});return;}
        await api(url+'/claim','POST',{});location.assign('/p/'+encodeURIComponent(p.slug));return;
      }
      const result=action.kind==='delete'?await api<Mutation>(url,'DELETE'):await api<Mutation>(url+'/visibility','PATCH',{visibility:p.visibility==='public'?'unlisted':'public'});
      setNotice(publicationNotice(result));
      setAction(null);await load();
    }catch(err){setNotice(String(err));}finally{setBusy(false);}
  }
  if(missing)return <Missing detail="This creator is unavailable."/>;
  const list=data as Library|null;
  let items=data?.items??[];
  if(privateList)items=items.filter(x=>title(x).toLocaleLowerCase().includes(query.toLocaleLowerCase())).sort((a,b)=>{
    if(sort==='title')return title(a).localeCompare(title(b))||a.id.localeCompare(b.id);
    const size=sort==='storage'?(b.storageBytes??0)-(a.storageBytes??0):0;
    return size||b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id);
  });
  const filters=<form class="filters" onSubmit={e=>{e.preventDefault();if(!privateList)filter(query);}}>
      <label class="search"><Search size={17}/><input type="search" aria-label="Search playgrounds" placeholder={privateList?'Filter by title':'Search playgrounds'} value={query} onInput={e=>setQuery(e.currentTarget.value)}/></label>
      {privateList?<select aria-label="Sort playgrounds" value={sort} onChange={e=>setSort(e.currentTarget.value)}>
        <option value="recent">Last saved</option><option value="title">Title A–Z</option><option value="storage">Largest first</option>
      </select>:<button>Search</button>}
    </form>;
  return <><Header/><main class="page">{privateList?<header class="library-heading"><h1>My playgrounds</h1>
    {list&&<button onClick={()=>signOut().catch(err=>setNotice(String(err)))}><LogOut size={16}/> Sign out</button>}</header>
    :creator?<h1>Playgrounds by {data?.creator?.displayName??'…'}</h1>
    :<header class="library-heading discover-heading"><h1>Recent playgrounds</h1>{filters}</header>}
    {privateList&&list&&<div class="profile">
      <span>Public display name</span>
      {editing!==null?<NameEdit label="Display name" value={editing} onInput={setEditing} busy={busy}
        save={rename} confirmLabel="Save display name" cancelLabel="Cancel display name edit"
        cancel={()=>{setEditing(null);setNotice('');}}/>:
        <button aria-label="Edit display name" onClick={()=>setEditing(list.account.displayName)}><span>{list.account.displayName}</span><Pencil size={14}/></button>}
    </div>}
    {privateList&&list&&<Meters used={list.usage.dbBytes+list.usage.uploadBytes} count={list.usage.projects} maxBytes={list.limits.bytes} maxProjects={list.limits.projects}/>}
    {privateList&&filters}
    {error&&<p role="alert">{error} <button onClick={()=>load()}>Retry</button></p>}
    {!action&&notice&&<p role="alert">{notice}</p>}
    {privateList&&!data&&!busy&&!action&&<button onClick={()=>setAction({kind:'login'})}>Sign in to My playgrounds</button>}
    {!data&&busy&&<p role="status">Loading playgrounds…</p>}
    {data&&!items.length&&<p>{creator?'No public playgrounds yet':privateList?'No matching playgrounds':'No playgrounds found'} {params&&<button onClick={()=>filter('')}>Clear filters</button>}</p>}
    <section class={privateList?'library':'gallery'}>{items.map(item=><article key={item.id} class={privateList?'library-row':'card'}>
      <a class="project-link" href={'/p/'+encodeURIComponent(item.slug)+(privateList?'?owner=1':'')}><Art p={item} interactive={!privateList}/>
        {privateList||named(item)||!item.createdAt?<h2>{title(item)}</h2>:<h2 class="date-title"><Published p={item}/></h2>}</a>
      {privateList?<><span class="chip">{item.visibility}</span>
        {item.storageBytes!==undefined&&<data class="library-size" value={item.storageBytes} title={'Storage used including uploads · '+item.storageBytes.toLocaleString()+' bytes'}>{storageSize(item.storageBytes)}</data>}
        <time>{new Date(item.updatedAt).toLocaleDateString()}</time><Menu label={'Actions for '+title(item)} items={[
        ['Change visibility',()=>setAction({kind:'visibility',item}),Eye],['Delete',()=>setAction({kind:'delete',item}),Trash2,'danger']
      ]}/></>:<div class="tile-info">
        {item.owner?<a class="byline" href={'/u/'+encodeURIComponent(item.owner.id)}>{item.owner.displayName}</a>:<Unclaimed open={()=>{setNotice('');setAction({kind:'claim',item});}}/>}
        {named(item)&&<Published p={item}/>}
      </div>}
    </article>)}</section>
    {data&&<footer>{items.length} of {data.total} playgrounds {data.nextCursor&&<button disabled={busy} onClick={()=>load(true)}>Load more</button>}</footer>}
  </main><SiteFooter/>
  {action?.kind==='login'&&<SignInDialog intent={action.item?'Claim':'library'} close={close}
    start={()=>signIn(action.item?'claim:'+action.item.slug:'library')}/>}
  {action?.kind==='claim'&&<ClaimDialog title={action.item?.title} busy={busy} error={notice} close={close} confirm={confirm}/>}
  {action?.item&&(action.kind==='delete'||action.kind==='visibility')&&<Modal title={action.kind==='delete'?'Delete playground?':'Change visibility'} close={close}>
    <p>{action.kind==='delete'?'Remove “'+title(action.item)+'” and its shared link?':'Make this playground '+(action.item.visibility==='public'?'unlisted':'public')+'?'}</p>
    {notice&&<p role="alert">{notice}</p>}<div class="actions"><button onClick={close}>Cancel</button><button class={action.kind==='delete'?'destructive':'primary'} disabled={busy} onClick={confirm}>{action.kind==='delete'?'Delete playground':'Apply'}</button></div>
  </Modal>}</>;
}
