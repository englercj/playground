export const contactEmail = 'info@pixiplayground.com';

export function legacyLink(path:string,hash:string):string|null {
  if(path!=='/'&&path!=='/index.html'||!hash.startsWith('#/'))return null;
  if(hash==='#/edit')return '/new';
  if(hash==='#/search'||hash.startsWith('#/search?')) {
    const q=new URLSearchParams(hash.split('?')[1]).get('q');return q?'/?'+new URLSearchParams({q}):'/';
  }
  const match=/^#\/edit\/([^/?#]+)$/.exec(hash);
  try{
    const slug=match&&decodeURIComponent(match[1]);
    if(slug&&!['.','..'].includes(slug)&&!/[\\/\u0000-\u001f]/.test(slug))return '/p/'+encodeURIComponent(slug);
  }catch{/* Malformed bookmarks open the unavailable page. */}
  return '/unavailable';
}
export function linkedLine(hash:string,files:Record<string,string>){
  if(!hash.startsWith('#file='))return null;
  let path:string;
  try{path=decodeURIComponent(hash.slice(6).split('&')[0].replaceAll('+',' '));}catch{return {missing:true} as const;}
  if(!Object.hasOwn(files,path))return {missing:true} as const;
  const line=new URLSearchParams(hash.slice(1)).get('line')??'';
  return {path,line:/^[1-9]\d*$/.test(line)?Math.min(Number(line),files[path].split('\n').length):1};
}
