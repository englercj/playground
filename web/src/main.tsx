import {render} from 'preact';
import {legacyLink} from './routes';
import {Missing} from './ui';
import './style.css';
function bridge(){const target=legacyLink(location.pathname,location.hash);if(target)location.replace(target);return target;}
async function mount(){
  if(bridge())return;
  window.addEventListener('hashchange',bridge);
  const app=document.getElementById('app')!;
  const path=location.pathname;
  const params=/^\/(p|u)\/([^/]+)\/?$/.exec(path);
  let slug:string|undefined;
  try{slug=params?decodeURIComponent(params[2]):undefined;}catch{render(<Missing/>,app);return;}
  if(path==='/new'||params?.[1]==='p'){
    const {Editor}=await import('./editor');render(<Editor slug={slug}/>,app);
  }else if(path==='/'||path==='/index.html'||path==='/me'||params?.[1]==='u'){
    const {Gallery}=await import('./gallery');render(<Gallery creator={slug} privateList={path==='/me'}/>,app);
  }else if(/^\/contact\/?$/.test(path)){
    location.replace('/terms#contact');
  }else if(/^\/(terms|privacy)\/?$/.test(path)){
    const {PolicyPage}=await import('./policies');render(<PolicyPage page={path.startsWith('/terms')?'terms':'privacy'}/>,app);
  }else render(<Missing/>,app);
}
void mount().catch(error=>render(<Missing detail={String(error)}/>,document.getElementById('app')!));
