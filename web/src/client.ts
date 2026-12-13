import type {ProjectDocument} from '@pixi-playground/shared';
export interface Account {id:string;displayName:string}
export type Visibility='public'|'unlisted';
export interface Summary {
  id:string;slug:string;title:string|null;description:string|null;visibility:Visibility;owner:Account|null;
  createdAt:string;updatedAt:string;stillUrl:string|null;
  storageBytes?:number; // Only returned by the owner’s library.
}
export interface Snapshot extends Summary {document:ProjectDocument}
export interface List {items:Summary[];total:number;nextCursor:string|null;creator?:Account}
export interface Library extends List {
  account:Account;usage:{projects:number;dbBytes:number;uploadBytes:number};
  limits:{projects:number;bytes:number;uploadBytes:number};
}
export interface Mutation {slug:string;snapshot:Snapshot;etag:string;published:boolean;feedPublished:boolean;pendingMedia?:{url:string;originDeleted:boolean;cachePurged:boolean}[]}
export function publicationNotice(result:Pick<Mutation,'published'|'feedPublished'|'pendingMedia'>) {
  const notices=[];
  if(!result.published)notices.push('The shared link is unavailable.');
  if(!result.feedPublished)notices.push('Discover has not refreshed yet.');
  if(result.pendingMedia?.length)notices.push('Some removed file URLs may still be readable.');
  return notices.join(' ');
}
type Environment={authUrl:string|null;mediaOrigin:string|null};
let config:Promise<Environment>|undefined;
export function environment() {
  return config??=fetch('/environment.json',{credentials:'omit',cache:'no-cache'}).then(async r=>{
    if(!r.ok) throw Error('Environment configuration unavailable.');
    return r.json();
  });
}
async function createAuth() {
  const {authUrl}=await environment();
  if(!authUrl) return null;
  const {createAuthClient}=await import('@neon/auth');
  return createAuthClient(authUrl);
}
let client:ReturnType<typeof createAuth>|undefined;
function auth(){return client??=createAuth();}
export async function signedIn() {
  if (!localStorage.getItem('pixi.sessionExpected') && !new URLSearchParams(location.search).has('auth_return')) return false;
  const sdk=await auth();
  return !!(await sdk?.getSession())?.data?.session;
}
export async function signIn(action:string){
  const sdk=await auth();
  if(!sdk) throw Error('GitHub sign-in is unavailable in this environment.');
  const returnURL=new URL(location.href);
  localStorage.setItem('pixi.sessionExpected','1');
  returnURL.searchParams.set('auth_return','1');
  sessionStorage.setItem('pixi.authAction',JSON.stringify({action,path:location.pathname,time:Date.now()}));
  try{
    const result=await sdk.signIn.social({provider:'github',callbackURL:returnURL.href});
    if(result.error)throw Error(result.error.message||'Sign-in failed.');
  }catch(error){
    sessionStorage.removeItem('pixi.authAction');
    localStorage.removeItem('pixi.sessionExpected');
    throw error;
  }
}
export function consumeReturn() {
  const params=new URL(location.href);
  if(!params.searchParams.has('auth_return')) return null;
  const state=sessionStorage.getItem('pixi.authAction');sessionStorage.removeItem('pixi.authAction');
  params.searchParams.delete('auth_return');history.replaceState(null,'',params);
  if(!state) return null;
  const item=JSON.parse(state);
  return item.path===location.pathname && Date.now()-item.time<15*60000?String(item.action):null;
}
export async function signOut(){
  const sdk=await auth();
  const result=await sdk?.signOut();
  if(result?.error) throw Error(result.error.message||'Sign-out failed.');
  sessionStorage.removeItem('pixi.authAction');localStorage.removeItem('pixi.sessionExpected');location.replace('/');
}
export class ApiError extends Error {constructor(public status:number,message:string,public code?:string){super(message)}}
async function authorization(){
    const sdk=await auth();const token=(await sdk?.getSession())?.data?.session?.token;
    if(!token)throw new ApiError(401,'Sign in with GitHub to continue.');
    if(!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))throw new ApiError(401,'GitHub sign-in did not return an access token. Sign in again.','jwt_unavailable');
    return 'Bearer '+token;
}
export async function upload(path:string,file:File,progress:(percent:number)=>void):Promise<Mutation>{
  const token=await authorization();
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    xhr.open('POST','/api/v2'+path);
    xhr.setRequestHeader('Authorization',token);
    xhr.responseType='json';
    xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.floor(100*e.loaded/e.total));};
    xhr.upload.onload=()=>progress(100);
    xhr.onerror=xhr.onabort=()=>reject(Error('Upload interrupted. Check your uploads before retrying.'));
    xhr.onload=()=>{
      if(xhr.status>=200&&xhr.status<300&&xhr.response?.snapshot)resolve(xhr.response);
      else reject(new ApiError(xhr.status,xhr.response?.error||'Upload failed ('+xhr.status+').',xhr.response?.code));
    };
    xhr.send(file);
  });
}
export async function api<T>(path:string,method='GET',body?:unknown,privateRead=false,signal?:AbortSignal):Promise<T>{
  const headers=new Headers();
  if(method!=='GET'||privateRead)headers.set('Authorization',await authorization());
  const binary=body instanceof Blob;
  if(body!==undefined&&!binary)headers.set('Content-Type','application/json');
  let res:Response;
  try{res=await fetch('/api/v2'+path,{method,headers,signal,body:binary?body:JSON.stringify(body),credentials:'omit'});}
  catch{throw Error(method==='GET'?'Connection failed. Check your network and retry.':'The server has not confirmed the change. Check My playgrounds before trying again.');}
  const data=await res.json().catch(()=>null);
  if(!res.ok)throw new ApiError(res.status,data?.error||'Request failed ('+res.status+').',data?.code);
  return data;
}
export const projectPath=(slug:string)=>'/playgrounds/'+encodeURIComponent(slug);
