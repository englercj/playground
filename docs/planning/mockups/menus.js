// Shared nonmodal overflow menu for the design review.
const dropdown = document.createElement('div');
dropdown.className = 'overflow-menu';
dropdown.setAttribute('role','menu');
dropdown.hidden = true;
document.body.append(dropdown);
let anchor;
function dismissMenu(restoreFocus = true) {
  if (!anchor) return;
  anchor.setAttribute('aria-expanded','false');
  if (restoreFocus) anchor.focus();
  anchor = null;
  dropdown.hidden = true;
}
function bindMenu(trigger, entries) {
  trigger.setAttribute('aria-haspopup','menu');
  trigger.setAttribute('aria-expanded','false');
  trigger.onclick = () => {
    const repeat = anchor === trigger;
    dismissMenu(false);
    if (repeat) return;
    anchor = trigger;
    trigger.setAttribute('aria-expanded','true');
    dropdown.replaceChildren();
    dropdown.setAttribute('aria-label',trigger.getAttribute('aria-label') || 'Actions');
    for (const [label,glyph,action,disabled] of entries()) {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role','menuitem');
      item.innerHTML = (glyph ? icon(glyph) : '')+label;
      item.disabled = Boolean(disabled);
      if (label === 'Delete') item.className = 'destructive';
      item.onclick = () => { dismissMenu(); action?.(); };
      dropdown.append(item);
    }
    dropdown.hidden = false;
    const box = trigger.getBoundingClientRect();
    const w = dropdown.offsetWidth, h = dropdown.offsetHeight;
    const top = box.bottom + h + 10 <= innerHeight ? box.bottom+4 : box.top-h-4;
    dropdown.style.top = Math.max(6,top)+'px';
    dropdown.style.left = Math.max(6, Math.min(box.right-w,innerWidth-w-6))+'px';
    dropdown.querySelector('button:enabled')?.focus();
  };
  trigger.onkeydown = event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); trigger.click(); }
  };
}
document.addEventListener('pointerdown', event => {
  if (anchor && !dropdown.contains(event.target) && !anchor.contains(event.target)) dismissMenu(false);
});
dropdown.onkeydown = event => {
  const items = [...dropdown.querySelectorAll('button:enabled')];
  const index = items.indexOf(document.activeElement);
  if (event.key === 'Tab') { dismissMenu(); return; }
  if (event.key === 'Escape') { event.preventDefault(); dismissMenu(); return; }
  const targets = { ArrowDown:(index+1)%items.length, ArrowUp:(index+items.length-1)%items.length, Home:0, End:items.length-1 };
  if (event.key in targets) { event.preventDefault(); items[targets[event.key]].focus(); }
};
window.addEventListener('resize',()=>dismissMenu(false));
let entryPath = 'src/main.ts';
const treeRows = () => [...document.querySelectorAll('.tree [data-path]')];
const under = (path, root) => path === root || path.startsWith(root+'/');
function renameRow(row) {
  const label = row.querySelector('.path-label');
  const trigger = row.querySelector('button');
  const field = document.createElement('input');
  field.setAttribute('aria-label','New name');
  field.value = label.textContent;
  label.replaceWith(field);
  field.select();
  const finish = () => { field.replaceWith(label); trigger.focus(); };
  field.enterKeyHint = 'done';
  field.oninput = () => field.setCustomValidity('');
  field.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {finish();return;}
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const name = field.value.trim().normalize('NFC');
    const old = row.dataset.path, sep = old.lastIndexOf('/');
    const next = old.slice(0,sep+1)+name;
    if (['dist','node_modules','playground.json','runtime.lock.json'].includes(next.toLowerCase()) || !name || /[\\/]/.test(name) || name==='.' || name==='..' || treeRows().some(r=>r!==row && r.dataset.path.toLowerCase()===next.toLowerCase())) {
      field.setCustomValidity('Choose a unique file or folder name without slashes.');field.reportValidity();return;
    }
    if (under(entryPath,old)) entryPath=next+entryPath.slice(old.length);
    for (const r of treeRows().filter(r=>under(r.dataset.path,old))) {
      r.dataset.path = next+r.dataset.path.slice(old.length);
      r.querySelector('button').setAttribute('aria-label','Actions for '+r.dataset.path);
    }
    for (const tab of document.querySelectorAll('.tabs span')) {
      if (tab.textContent===label.textContent) tab.textContent=name;
    }
    const crumb=document.querySelector('.crumb');
    if (crumb) crumb.textContent=entryPath.split('/').join('　/　');
    label.textContent=name;
    finish();
  };
}
function confirmDelete(row) {
  const root = row.dataset.path;
  const affected = treeRows().filter(r=>under(r.dataset.path,root));
  const files = affected.filter(r=>r.dataset.kind==='file');
  const kind = row.dataset.kind;
  showPanel('Delete '+root+'?', '<p>'+ (kind==='folder'?'Delete this folder and '+files.length+' contained files from the draft.':'Delete this file from the draft.')+'</p><div class="paths">'+files.map(r=>safe(r.dataset.path)).join('<br>')+'</div><div class="actions"><button data-cancel>Cancel</button><button data-delete class="primary">Delete '+kind+'</button></div>');
  panel.querySelector('[data-cancel]').onclick = () => panel.close();
  panel.querySelector('[data-delete]').onclick = () => {
    panel.close();
    for(const file of files) for(const tab of document.querySelectorAll('.tabs span')) {
      if(tab.textContent===file.querySelector('.path-label').textContent)tab.remove();
    }
    affected.forEach(r=>r.remove());
    document.querySelector('.tree .path-label')?.focus();
  };
}
for (const row of treeRows()) bindMenu(row.querySelector('button'),()=>[
  ['Rename','pencil',()=>renameRow(row)],
  ['Delete','trash-2',()=>confirmDelete(row),under(entryPath,row.dataset.path)]
]);

let draftVisibility = !isNewDraft && project === 3 ? 'Unlisted' : 'Public';
function showVisibility(title, value, apply) {
  if (!apply) {
    showPanel(title, '<p>Visibility · '+value+'</p>');
    return;
  }
  showPanel(title, '<label for="project-visibility">Visibility</label><select id="project-visibility"><option value="Public">Public · appears in Discover</option><option value="Unlisted">Unlisted · anyone with the link can open it</option></select><div class="actions"><button data-cancel>Cancel</button><button class="primary" data-apply>Apply</button></div>');
  const select = panel.querySelector('#project-visibility');
  select.value = value;
  panel.querySelector('[data-cancel]').onclick = () => panel.close();
  panel.querySelector('[data-apply]').onclick = () => {
    apply(select.value);
    panel.close();
  };
}
const projectTrigger = document.querySelector('[aria-label="Project menu"],[aria-label="More actions"]');
if (projectTrigger) bindMenu(projectTrigger,()=>[
  ['Project details','folder',()=>showVisibility(isNewDraft?'Untitled playground':titles[project], draftVisibility, isNewDraft || isOwner ? value => {
    draftVisibility = value;
    const status = document.querySelector('.status span:last-child');
    if (status && !isNewDraft) status.textContent = value+' playground';
  } : null)],
  ...(phone&&!isNewDraft ? [['Share','share-2']] : []),
  ['Stop preview',null],
  ['My playgrounds','folder',()=>location.assign(pathTo('library'))],[isOwner?'Sign out':'Sign in',null]
]);
for(const trigger of document.querySelectorAll('[data-library-menu]')) bindMenu(trigger,()=>[
  ['Open','folder',()=>location.assign(pathTo('owner','&project='+trigger.dataset.libraryMenu))],
  ['Copy link','copy'],['Change visibility',null,()=>{
    const badge = trigger.closest('.row').querySelector('.pill');
    showVisibility(titles[Number(trigger.dataset.libraryMenu)], badge.textContent, value => { badge.textContent = value; });
  }],
  ['Delete','trash-2',()=>showPanel('Delete '+titles[Number(trigger.dataset.libraryMenu)]+'?', '<p>Its shared link will stop opening this playground.</p><div class="actions"><button data-dismiss>Cancel</button><button data-confirm class="primary">Delete playground</button></div>')]
]);
panel.addEventListener('click',event=>{
  if(event.target.matches('[data-dismiss]'))panel.close();
  if(event.target.matches('[data-confirm]') && panel.querySelector('[data-dismiss]')) {
    panel.close();
    document.activeElement.closest('.row')?.remove();
  }
});
