// Fixture catalog for the offline layout review. Package resolution belongs to the v2 runner.
const catalog = [{name:'simplex-noise',version:'4.0.3'}, {name:'culori',version:'4.0.2'}];
const runtimeDraft = { version:'8.8.1', dependencies:[{type:'Catalog',...catalog[0]}] };
function showRuntime() {
  const staged = structuredClone(runtimeDraft);
  function overview() {
    const rows = staged.dependencies.map((dep,i)=>{
      const script = dep.type === 'Classic script';
      const order = staged.dependencies.filter(d=>d.type==='Classic script');
      const position = order.indexOf(dep);
      const move = script && order.length>1 ? '<button data-move="-1" '+(position===0?'disabled':'')+'>↑</button><button data-move="1" '+(position===order.length-1?'disabled':'')+'>↓</button>' : '';
      return '<div class="dependency" data-index="'+i+'"><div><strong>'+safe(dep.name)+'</strong><small>'+safe([dep.type,dep.version,dep.url?new URL(dep.url).hostname:'',script?'Order '+(position+1):''].filter(Boolean).join(' · '))+'</small></div>'+move+'<button class="square" data-drop aria-label="Remove dependency">'+icon('trash-2')+'</button></div>';
    }).join('');
    showPanel('Runtime & packages','<p><strong>PixiJS '+safe(staged.version)+'</strong></p><p class="tool-note">Module project · Matching editor types included</p><div class="deps-heading"><h3>Dependencies</h3><button data-add>'+icon('plus')+'Add dependency</button></div><div class="dependency-list">'+(rows||'<p>No dependencies added.</p>')+'</div><div class="actions"><button data-cancel>Cancel</button><button class="primary" data-apply>Apply to draft</button></div>');
    panel.querySelector('[data-add]').onclick=()=>addForm('Catalog');
    panel.querySelector('[data-cancel]').onclick=()=>panel.close();
    panel.querySelector('[data-apply]').onclick=()=>{
      Object.assign(runtimeDraft,staged);
      const status=document.querySelector('.status span');
      if(status) status.textContent='PixiJS '+staged.version+' · TypeScript';
      panel.close();
    };
    for (const row of panel.querySelectorAll('[data-index]')) {
      const i=Number(row.dataset.index);
      row.querySelector('[data-drop]').onclick=()=>{staged.dependencies.splice(i,1);overview();};
      for(const button of row.querySelectorAll('[data-move]')) button.onclick=()=>{
        const indices=staged.dependencies.flatMap((d,j)=>d.type==='Classic script'?[j]:[]);
        const j=indices[indices.indexOf(i)+Number(button.dataset.move)];
        [staged.dependencies[i],staged.dependencies[j]]=[staged.dependencies[j],staged.dependencies[i]];
        overview();
      };
    }
  }
  function addForm(source) {
    const catalogMode=source==='Catalog', npm=source==='npm';
    const options=['Catalog','npm','External URL'].map(x=>'<option>'+x+'</option>').join('');
    const fields=catalogMode?'<label for="pack">Tested package</label><select id="pack">'+catalog.map((x,i)=>'<option value="'+i+'" '+(staged.dependencies.some(d=>d.name===x.name)?'disabled':'')+'>'+x.name+' · '+x.version+'</option>').join('')+'</select><p class="tool-note">Tested with PixiJS. Includes editor types.</p>'
      :npm?'<label for="dep-name">npm package name</label><input id="dep-name" placeholder="e.g. canvas-confetti" required><label for="dep-version">Exact version</label><input id="dep-version" placeholder="e.g. 1.9.3" required><p class="tool-note">Loads a browser build from esm.sh. Compatibility varies by package.</p>'
      :'<label for="dep-format">Load as</label><select id="dep-format"><option>ES module</option><option>Classic script</option></select><label for="dep-url">HTTPS URL</label><input id="dep-url" type="url" placeholder="https://…" required><div id="alias-field"><label for="dep-name">Import name</label><input id="dep-name" placeholder="e.g. orbit-tools" required></div><p class="tool-note" id="format-note">Import this module by its chosen name.</p>';
    showPanel('Add dependency','<form class="dep-form"><label for="dep-source">Source</label><select id="dep-source">'+options+'</select>'+fields+'<p role="alert"></p><div class="actions"><button type="button" data-back>Back</button><button class="primary" type="submit">Add</button></div></form>');
    const sourceInput=panel.querySelector('#dep-source');
    sourceInput.value=source;
    sourceInput.onchange=()=>addForm(sourceInput.value);
    panel.querySelector('[data-back]').onclick=overview;
    const format=panel.querySelector('#dep-format');
    if(format) format.onchange=()=>{
      const classic=format.value==='Classic script';
      panel.querySelector('#alias-field').hidden=classic;
      panel.querySelector('#dep-name').required=!classic;
      panel.querySelector('#format-note').textContent=classic?'Runs in list order before project code.':'Import this module by its chosen name.';
    };
    panel.querySelector('form').onsubmit=event=>{
      event.preventDefault();
      const fail=message=>{panel.querySelector('[role=alert]').textContent=message;};
      let dep;
      if(catalogMode){
        const pack=panel.querySelector('#pack');
        if(pack.selectedIndex<0)return fail('All catalog packages have been added. Choose another source.');
        dep={type:'Catalog',...catalog[Number(pack.value)]};
      }
      else {
        const name=panel.querySelector('#dep-name').value.trim();
        if((npm||format.value==='ES module')&&!/^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name))return fail('Enter a package or import name.');
        if(npm){
          const version=panel.querySelector('#dep-version').value.trim();
          if(!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version))return fail('Use an exact version such as 1.9.3.');
          dep={type:'npm',name,version,url:'https://esm.sh/'+name+'@'+version};
        } else {
          let url;
          try {url=new URL(panel.querySelector('#dep-url').value);}catch{return fail('Enter an HTTPS URL.');}
          if(url.protocol!=='https:'||url.username||url.password)return fail('Use an HTTPS URL without embedded credentials.');
          dep={type:format.value,url:url.href,name:format.value==='Classic script'?url.pathname.split('/').pop()||url.hostname:name};
        }
      }
      if(dep.name==='pixi.js'||dep.name==='@playground/assets'||staged.dependencies.some(d=>d.name===dep.name || (dep.url && d.url===dep.url)))return fail('This dependency or import name is already in use.');
      staged.dependencies.push(dep);
      overview();
    };
  }
  overview();
}
