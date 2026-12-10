// Local review interactions. The examples use in-memory data and make no API calls.
const panel = document.createElement('dialog');
panel.className = 'control-panel';
panel.setAttribute('aria-labelledby', 'panel-heading');
document.body.append(panel);
function showPanel(heading, body) {
  panel.innerHTML = '<header><h2 id="panel-heading"></h2><button class="square" aria-label="Close" data-close>'+icon('x')+'</button></header>'+body;
  panel.querySelector('h2').textContent = heading;
  panel.querySelector('[data-close]').onclick = () => panel.close();
  if (!panel.open) panel.showModal();
}
function safe(text) {
  const node = document.createElement('span');
  node.textContent = text;
  return node.innerHTML;
}
const toolsRow = document.querySelector('.tree-tools');
if (toolsRow) toolsRow.addEventListener('click', event => {
  const tool = event.target.closest('button')?.dataset.tool;
  if (tool === 'uploads') {
    const trigger = event.target.closest('button');
    panel.addEventListener('close', () => trigger.focus(), {once:true});
    showUploads();
  }
  if (tool === 'runtime') showRuntime();
});

document.querySelectorAll('[data-claim]').forEach(trigger => {
  trigger.addEventListener('click', () => {
    const index = Number(trigger.dataset.claim);
    showPanel('Claim '+titles[index]+'?', '<p>This playground has no owner. Claim it to save changes at its existing link.</p><div class="actions"><button data-cancel>Cancel</button>'+go('owner','Claim playground','primary','&project='+index)+'</div>');
    panel.querySelector('[data-cancel]').onclick = () => panel.close();
  });
});

const titleBox = document.querySelector('.project');
const editTitle = titleBox?.querySelector('.edit-title');
if (editTitle) editTitle.onclick = () => {
  const old = editTitle.textContent.trim();
  titleBox.innerHTML = '<form class="title-form"><input aria-label="Playground title" required><button type="submit" class="square" aria-label="Save title">'+icon('check')+'</button><button type="button" class="square" aria-label="Cancel title edit">'+icon('x')+'</button></form>';
  const form = titleBox.querySelector('form');
  const field = form.querySelector('input');
  field.value = old;
  field.select();
  const finish = title => {
    editTitle.firstChild.textContent = title;
    titleBox.replaceChildren(editTitle);
    editTitle.focus();
  };
  form.onsubmit = event => {
    event.preventDefault();
    const title = field.value.trim();
    if (!title || [...title].length > 120) {
      field.setCustomValidity('Enter a title of 1–120 characters.');
      field.reportValidity();
      return;
    }
    finish(title);
  };
  field.oninput = () => field.setCustomValidity('');
  form.querySelector('[type=button]').onclick = () => finish(old);
  field.onkeydown = event => { if (event.key === 'Escape') finish(old); };
};

const consoleToggle = document.querySelector('.console-toggle');
if (consoleToggle) consoleToggle.onclick = () => {
  const open = consoleToggle.getAttribute('aria-expanded') === 'false';
  consoleToggle.setAttribute('aria-expanded', String(open));
  document.querySelector('#console-body').hidden = !open;
  document.querySelector('.console-filters').hidden = !open;
};

const media = [{name:'halo.png', size:65536, status:'Saved', url:'https://media.pixiplayground.com/v1/94bd3e3e-3011-4579-be18-b58a0ae25392.png'}];
const isNewDraft = view === 'new' || view === 'signin';
if (isNewDraft || params.get('empty') === '1') media.length = 0;
let accountBytes = 8 * 1048576;
let uploadSignedIn = isOwner || params.get('signedIn') === '1';
const mib = bytes => (bytes / 1048576).toLocaleString('en-US',{maximumFractionDigits:2});
function showUploads() {
  if (!uploadSignedIn || !isOwner) {
    const first = !uploadSignedIn;
    const action = first ? 'Continue with GitHub' : isNewDraft ? 'Save' : 'Fork';
    const heading = first ? 'Sign in to use Uploads' : action + ' before uploading';
    const help = first ? 'Sign in with GitHub to attach images and JSON files to a playground you own.'
      : isNewDraft ? 'Save this playground to your account to add files.' : 'Create your own fork to add files.';
    showPanel(heading, '<p>'+help+'</p><div class="actions"><button data-cancel>Cancel</button><button class="primary" data-continue>'+action+'</button></div>');
    panel.querySelector('[data-cancel]').onclick = () => panel.close();
    panel.querySelector('[data-continue]').onclick = () => {
      if (first) {
        uploadSignedIn = true;
        showUploads();
      } else {
        location.href = pathTo(phone ? 'mobile-files' : 'owner', '&owner=1&uploads=1&project='+project+(isNewDraft ? '&empty=1' : ''));
      }
    };
    return;
  }
  const rows = media.map((file,i) => {
    return '<div class="resource-row"><span class="asset-icon">'+icon('image')+'</span><div><strong>'+safe(file.name)+'</strong><small>'+Math.ceil(file.size/1024)+' KiB · '+file.status+'</small></div><button data-copy="'+i+'">'+icon('copy')+'Copy URL' +'</button><button class="square" aria-label="Remove attachment" data-remove="'+i+'">'+icon('trash-2')+'</button></div>';
  }).join('');
  showPanel('Uploads', '<p>Attach images and JSON files to this playground.</p><div class="resource-list">'+(rows || '<p>No files attached yet.</p>')+'</div><button class="primary" data-choose>'+icon('plus')+'Choose file</button><input id="upload-file" type="file" accept=".png,.jpg,.jpeg,.webp,.json" hidden><p class="tool-note" role="status"></p>');
  const note = panel.querySelector('[role=status]');
  const picker = panel.querySelector('#upload-file');
  panel.querySelector('[data-choose]').onclick = () => picker.click();
  picker.onchange = () => {
    const file = picker.files[0];
    if (!file) return;
    if (file.size > 5*1048576 || !/\.(png|jpe?g|webp|json)$/i.test(file.name)) {
      note.textContent = 'Choose a PNG, JPEG, WebP or JSON file up to 5 MiB.';
      return;
    }
    if (media.some(item=>item.name.toLowerCase()===file.name.toLowerCase())) {
      note.textContent = 'A file with this name already exists. Choose a different name.';
      return;
    }
    reviewFile(file);
  };
  panel.querySelectorAll('[data-remove]').forEach(button => button.onclick = () => {
    const index = Number(button.dataset.remove);
    showPanel('Remove '+media[index].name+'?', '<p>This removes the attachment from the saved playground. Code that uses it will need updating.</p><div class="actions"><button data-cancel>Cancel</button><button class="primary" data-confirm>Remove</button></div>');
    panel.querySelector('[data-cancel]').onclick = showUploads;
    panel.querySelector('[data-confirm]').onclick = () => {
      accountBytes -= media[index].size;
      media.splice(index, 1);
      showUploads();
    };
  });
  panel.querySelectorAll('[data-copy]').forEach(button => button.onclick = async () => {
    const file = media[Number(button.dataset.copy)];
    const expression = file.url;
    try { await navigator.clipboard.writeText(expression); note.textContent = 'URL copied.'; }
    catch { note.textContent = expression; }
  });
}
function reviewFile(file) {
  const used = accountBytes;
  const quota = '<div class="meters upload-meter"><div><h3>Account storage<span>'+mib(used)+' / 50 MiB</span></h3><div class="track"><i style="width:'+100*used/(50*1048576)+'%"></i></div><p>Project data 2 MiB · Uploads '+mib(used-2*1048576)+' MiB</p></div></div><p>Projected after upload: '+mib(used+file.size)+' / 50 MiB</p><p class="tool-note">Anyone with the file link can view it.</p>';
  showPanel('Upload file', '<div class="upload-choice"><b>'+safe(file.name)+'</b><span>'+mib(file.size)+' MiB</span></div>'+quota+'<div class="actions"><button data-cancel>Cancel</button><button class="primary" data-attach>'+icon('upload')+'Upload</button></div>');
  panel.querySelector('[data-cancel]').onclick = showUploads;
  panel.querySelector('[data-attach]').onclick = () => { accountBytes += file.size; media.push({name:file.name,size:file.size,status:'Saved',url:'https://media.pixiplayground.com/v1/'+crypto.randomUUID()+'.'+file.name.split('.').pop().toLowerCase()}); showUploads(); };
}
for (const eventName of ['dragover', 'drop', 'paste']) {
  document.querySelector('.work')?.addEventListener(eventName, event => {
    const transfer = event.clipboardData || event.dataTransfer;
    if (!Array.from(transfer?.items || []).some(item => item.kind === 'file')) return;
    event.preventDefault();
    if (eventName !== 'dragover') toolsRow?.querySelector('[data-tool=uploads]')?.click();
  });
}
if (params.get('uploads') === '1') showUploads();
const live = document.querySelector('.live-toggle');
if (live) live.onclick = () => {
  const paused = live.getAttribute('aria-pressed') === 'true';
  live.setAttribute('aria-pressed', String(!paused));
  live.textContent = paused ? 'Live paused' : 'Live';
};

