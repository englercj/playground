// Static design review. Each URL represents a state in the design document.
const params = new URLSearchParams(location.search);
const view = params.get('view') || 'discover';
const phone = view.startsWith('mobile');
function icon(name) {
  return '<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+iconPaths[name]+'</svg>';
}
const pathTo = (name, extra = '') => '?view=' + name + extra;
const go = (name, label, style = '', extra = '') => '<a class="action '+style+'" href="'+pathTo(name, extra)+'">'+label+'</a>';
const brand = '<a class="brand" href="?view=discover"><img src="../brand/pixel-bunny.png" alt="Pixi Playground">'+(phone ? '' : 'Pixi Playground')+'</a>';
const titles = ['Orbit loom','Moonlit tide','Bounce study','Golden blocks','Violet terrain','Particle stream'];
const creators = [
  { id: 'c01', name: 'mira' }, { id: 'c02', name: 'Kai' },
  { id: 'c03', name: 'Amara' }, { id: 'c04', name: 'noa' }
];
const owners = [creators[0], creators[1], null, creators[2], creators[3], creators[0]];
const selected = Number(params.get('project'));
const project = Number.isInteger(selected) && selected >= 0 && selected < titles.length ? selected : 0;
const isOwner = view === "owner" || view === "mobile-owner" || params.get("owner") === "1";
function byline(owner, index = project) {
  return owner ? '<a class="byline" href="'+pathTo('creator','&id='+owner.id)+'">'+owner.name+'</a>' : '<button class="byline claim-link" data-claim="'+index+'">Unclaimed</button>';
}
function galleryCard(i) {
  return '<article class="card"><a class="project-link" href="'+pathTo('editor','&project='+i)+'">'+art(i)+'<h2>'+titles[i]+'</h2></a><p>'+byline(owners[i], i)+'</p></article>';
}
function art(i) {
  return '<div class="art" style="--x:'+((i%3)*50)+'%;--y:'+(Math.floor(i/3)*100)+'%"></div>';
}
function siteHeader() {
  return '<header class="top">'+brand+'<a class="navlink" href="?view=discover">Discover</a><a class="navlink" href="?view=library">My playgrounds</a><span class="grow"></span>'+go('new',icon('plus')+'New playground','primary')+'</header>';
}
function page() {
  if (view === 'creator') {
    const owner = creators.find(creator => creator.id === (params.get('id') || 'c01'));
    if (owner) {
      const cards = titles.flatMap((_, i) => owners[i] === owner ? [galleryCard(i)] : []);
      return siteHeader()+'<section class="page"><a class="back-link" href="?view=discover">Discover</a><h1>Playgrounds by '+owner.name+'</h1><p class="result-count">'+cards.length+' public '+(cards.length === 1 ? 'playground' : 'playgrounds')+'</p><div class="gallery">'+cards.join('')+'</div></section>';
    }
    return siteHeader()+'<section class="page"><h1>Creator unavailable</h1></section>';
  }
  if (view === 'missing') return siteHeader()+'<section class="missing"><span class="mark" aria-hidden="true">◌</span><div><h1>Playground unavailable</h1><p>This link may be out of date, or the playground was removed.</p>'+go('discover','Back to Discover','primary')+'</div></section>';
  if (view === 'library') {
    const meter = (name,value,pc,note) => '<div><h3>'+name+'<span>'+value+'</span></h3><div class="track"><i style="width:'+pc+'%"></i></div><p>'+note+'</p></div>';
    return siteHeader()+'<section class="page"><h1>My playgrounds</h1><div class="meters">'+meter('Playgrounds','3 / 200',1.5,'Saved to your account')+meter('Storage','8 / 50 MiB',16,'Project data 2 MiB · Uploads 6 MiB')+'</div><div class="filters"><span class="search">⌕　Find a playground</span><span class="grow"></span><button>Last saved ↓</button></div>'+[0,3,5].map((i,j)=>'<div class="row"><a class="title project-link" href="'+pathTo('owner','&project='+i)+'">'+art(i)+titles[i]+'</a><span class="pill">'+(j===1?'Unlisted':'Public')+'</span><span class="sub">'+['2 hours ago','Yesterday','Last week'][j]+'</span><button data-library-menu="'+i+'" aria-label="Actions for '+titles[i]+'">···</button></div>').join('')+'</section>';
  }
  return siteHeader()+'<section class="page"><h1>Recent playgrounds</h1><div class="filters"><span class="search">⌕　Search playgrounds</span><button class="primary">All</button><button>Animation</button><button>Particles</button><button>Shaders</button></div><div class="gallery">'+titles.map((_,i)=>galleryCard(i)).join('')+'</div></section>';
}
const codeLines = [
  '<b class="kw">import</b> { Application } <b class="kw">from</b> <em class="str">"pixi.js"</em>;',
  '<b class="kw">import</b> { drawOrbit } <b class="kw">from</b> <em class="str">"./orbit"</em>;','',
  '<span class="cm">// Change the speed or the number of rings.</span>',
  '<b class="kw">const</b> speed = <span class="str">0.16</span>;',
  '<b class="kw">const</b> rings = <span class="str">72</span>;','',
  '<b class="kw">const</b> app = <b class="kw">new</b> <span class="fn">Application</span>();',
  '<b class="kw">await</b> app.<span class="fn">init</span>({',
  '  resizeTo: window,','  background: <em class="str">"#21091e"</em>,','  antialias: <b class="kw">true</b>','});',
  'document.body.<span class="fn">append</span>(app.canvas);','',
  '<b class="kw">let</b> phase = <span class="str">0</span>;',
  'app.ticker.<span class="fn">add</span>((timer) =&gt; {','  phase += speed * timer.deltaTime;',
  '  <span class="fn">drawOrbit</span>(app, rings, phase);','});'
];
const folderIcon = icon('folder');
const refreshIcon = icon('rotate-cw');
const fullIcon = icon('maximize');
const resultState = params.get('result');
const createdFile = resultState === 'file-added';
const baseView = phone ? 'mobile-files' : 'editor';
const addingFolder = params.get('type') === 'folder';
function fileTree() {
  const add = phone ? 'mobile-add' : 'desktop-add-menu';
  const row = (path,folder,child,active) => {
    const name = path.split('/').pop();
    return '<div data-path="'+path+'" data-kind="'+(folder?'folder':'file')+'" class="item '+(child?'child ':'')+(active?'active':'')+'">'+(folder ? folderIcon : '<span class="ext">TS</span>')+'<a class="path-label" href="?view='+(folder?baseView:phone?'mobile-code':'editor')+'">'+name+'</a><button class="dots" aria-haspopup="menu" aria-label="Actions for '+path+'">···</button></div>';
  };
  const nameInput = '<div class="item child"><input aria-label="Name" value="'+(addingFolder?'shaders':'palette.ts')+'"></div>';
  const addMenu = go('desktop-add',icon('file-plus')+'New file','','&type=file')+go('desktop-add',icon('folder-plus')+'New folder','','&type=folder');
  const result = params.get('result');
  const fileGone = result==='file-removed', folderGone=result==='folder-removed';
  return '<aside class="tree"><div class="bar">Files <span class="grow"></span>'+go(add,phone?'+ Add':'+','tool')+'</div>'+row('src',true,false,false)+row('src/main.ts',false,true,!createdFile)+(fileGone?'':row('src/orbit.ts',false,true,false))+(view==='desktop-add'?nameInput+'<div class="inline-actions">'+go('editor','Create','',addingFolder?'&result=folder-added':'&result=file-added')+go('editor','Cancel')+'</div>':'')+(result==='file-added'?row('src/palette.ts',false,true,true):result==='folder-added'?row('src/shaders',true,true,true):'')+(folderGone?'':row('experiments',true,false,false)+row('experiments/pulse.ts',false,true,false)+row('experiments/wave.ts',false,true,false))+'<div class="tree-tools"><button data-tool="uploads">'+icon('upload')+'Uploads</button><button data-tool="runtime">'+icon('package')+'Runtime &amp; packages</button></div>'+(view==='desktop-add-menu'?'<div class="pop">'+addMenu+'</div>':'')+'</aside>';
}
function codePane() {
  if (createdFile) return '<section class="codepane"><div class="bar tabs"><span>main.ts</span><span class="sel">palette.ts</span></div><div class="crumb">src　/　palette.ts</div><div class="source"><div></div></div></section>';
  return '<section class="codepane"><div class="bar tabs"><span class="sel">main.ts</span><span>orbit.ts</span></div><div class="crumb">src　/　main.ts</div><div class="source">'+codeLines.map(line=>'<div>'+line+'</div>').join('')+'</div></section>';
}
function preview() {
  return '<section class="preview"><div class="bar previewbar">'+(phone?'':'Preview')+'<button class="state live-toggle" aria-pressed="true">Live</button>'+(phone?'':'<span class="size">Auto size</span>')+'<span class="grow"></span><span class="fps" title="Preview FPS">60 FPS <canvas width="156" height="50" aria-label="Recent preview frame rate"></canvas></span><button class="tool" aria-label="Refresh preview" title="Refresh">'+refreshIcon+'</button><button class="tool" aria-label="Fullscreen preview" title="Fullscreen">'+fullIcon+'</button></div><div class="stage">'+art(project)+'</div></section>';
}
function consolePanel() {
  const expanded = view.endsWith('console');
  const toggle = '<button class="console-toggle" aria-expanded="'+expanded+'" aria-controls="console-body">'+icon('terminal')+'Console</button>';
  const rows = [['SYSTEM','00:00','Run started',''],['INFO','00:01','Scene ready','main.ts:14'],['WARN','00:02','Texture unavailable: ring.png','orbit.ts:8'],['ERROR','00:03','TypeError: radius is undefined','orbit.ts:24']];
  return '<section class="console dark"><div class="consolehead">'+toggle+'<span class="grow"></span><div class="console-filters" '+(expanded?'':'hidden')+'><button>All levels</button><button>Filter messages</button><button>Clear</button></div></div><div id="console-body" '+(expanded?'':'hidden')+'>'+rows.map(([level,time,message,source])=>'<div class="log '+level.toLowerCase()+'"><small>'+level+'</small><time>'+time+'</time> '+message+' <a href="?view='+(phone?'mobile-code':'editor')+'">'+source+'</a></div>').join('')+'</div></section>';
}
function dialog(title,msg,controls) {
  return '<div class="shade"><section class="dialog '+(phone?'sheet':'')+'"><h2>'+title+'</h2><p>'+msg+'</p>'+controls+'</section></div>';
}
function overlay() {
  const cancel = go(baseView,'Cancel');
  if (view==='signin') return dialog('Save your playground','Your draft and files stay on this device until you save them to your account.','<div class="actions">'+go('new','Keep editing')+'<button class="primary">Continue with GitHub</button></div>');
  if (view==='mobile-add') return dialog('Add to src/','Choose what to create in this folder.',go('mobile-name',icon('file-plus')+'New file','choice','&type=file')+go('mobile-name',icon('folder-plus')+'New folder','choice','&type=folder')+'<div class="actions">'+cancel+'</div>');
  if (view==='mobile-name') return dialog(addingFolder?'New folder':'New file','Location　 src/','<label for="name">Name</label><input id="name" value="'+(addingFolder?'shaders':'palette.ts')+'"><div class="actions">'+cancel+go(addingFolder?baseView:'mobile-code','Create','primary',addingFolder?'&result=folder-added':'&result=file-added')+'</div>');
  return '';
}
function editor() {
  const isNew = view==='new'||view==='signin';
  const tab = !phone?'':view==='mobile-code'?'Code':view==='mobile'||view==='mobile-owner'||view==='mobile-console'?'Preview':'Files';
  const tabs = '<nav class="mobiletabs">'+[['Preview','mobile'],['Code','mobile-code'],['Files','mobile-files']].map(([name,target])=>go(target,name,name===tab?'here':'','&project='+project+(isOwner?'&owner=1':''))).join('')+'</nav>';
  const displayTitle = isNew ? 'Untitled playground' : titles[project];
  const title = isOwner ? '<button class="edit-title" aria-label="Edit playground title">'+displayTitle+icon('pencil')+'</button>' : '<span>'+displayTitle+'</span>';
  const identity = isNew ? 'On this device' : isOwner ? 'Your playground' : (owners[project]?'by ':'')+byline(owners[project]);
  const primary = isNew || isOwner ? icon('save')+'Save' : icon('git-fork')+'Fork';
  const header = '<header class="top">'+brand+'<div class="project">'+title+'</div><span class="sub">'+identity+'</span><span class="grow"></span>'+(phone?'<button aria-label="More actions">···</button>':(isNew?'':'<button>'+icon('share-2')+'Share</button>')+go(isNew?'signin':view,primary,'primary')+'<button aria-label="Project menu">···</button>')+'</header>';
  const contents = phone ? (tab==='Preview'?preview():tab==='Files'?fileTree():codePane()) : '<div class="left">'+fileTree()+codePane()+'</div>'+preview();
  return '<div class="editor">'+header+(phone?tabs:'')+'<div class="work dark">'+contents+'</div>'+(tab==='Files'?'':consolePanel())+(phone?'<footer class="phonefoot"><button class="primary">'+primary+'</button></footer>':'<div class="status"><span>PixiJS 8 · TypeScript</span><span class="grow"></span><span>'+ (isNew?'On this device':'Public playground')+'</span></div>')+overlay()+'</div>';
}
document.querySelector('#screen').innerHTML = ['discover','creator','library','missing'].includes(view) ? page() : editor();
const canvas = document.querySelector('.fps canvas');
if (canvas) {
  const ctx = canvas.getContext('2d');
  const values=[19,18,20,17,19,18,16,18,17,19,18,29,40,23,20,18,16,18,17,19,18,17,18,16];
  const plot = () => { ctx.beginPath(); values.forEach((v,i)=>i?ctx.lineTo(i*156/(values.length-1),v):ctx.moveTo(0,v)); };
  const fill = ctx.createLinearGradient(0,15,0,50);
  fill.addColorStop(0,'rgba(111,245,186,.55)'); fill.addColorStop(1,'rgba(111,245,186,0)');
  plot(); ctx.lineTo(156,50); ctx.lineTo(0,50); ctx.fillStyle=fill; ctx.fill();
  plot(); ctx.strokeStyle='#88efba'; ctx.lineWidth=2.6; ctx.stroke();
}
