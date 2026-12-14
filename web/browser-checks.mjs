import {test,expect} from '@playwright/test';
import './browser-editor-fixtures.mjs';
import {starterDocument} from '@pixi-playground/shared';
const helper=starterDocument().files['src/orbit.ts'];

async function openFiles(page){
  await expect(page.getByRole('button',{name:/^(Save|Fork)$/})).toBeEnabled();
  const files=page.getByRole('button',{name:'Files',exact:true});
  if(await files.isVisible()){
    await files.tap();
    await expect(files).toHaveAttribute('aria-pressed','true');
  }
}
async function openFile(page,path){
  await openFiles(page);
  const file=page.getByRole('button',{name:'Open '+path,exact:true});
  if(test.info().project.use.hasTouch)await file.tap();
  else await file.click();
  await expect(page.locator('.code-pane')).toHaveAttribute('data-active-file',path);
  await expect(page.getByTitle(path,{exact:true})).toHaveAttribute('aria-pressed','true');
}
async function source(page,text){
  const editor=page.getByRole('textbox',{name:'Source editor',exact:true});
  await editor.waitFor({state:'visible'});
  if(await editor.evaluate(element=>element.classList.contains('source-input')))await editor.fill(text);
  else{
    await editor.focus();await page.keyboard.press('ControlOrMeta+a');await page.keyboard.insertText(text);
  }
}
async function preview(page){
  const btn=page.getByRole('button',{name:'Preview',exact:true});
  if(await btn.isVisible())await btn.tap();
}
const timing=(page,name)=>page.evaluate(n=>performance.getEntriesByName('pixi:'+n+'-to-frame').map(e=>({ms:e.duration,generation:e.detail.generation})),name);
async function discardDialog(page){
  await page.getByRole('button',{name:'Playground actions'}).click();
  await page.getByRole('menuitem',{name:'Discard local changes'}).click();
  const dialog=page.getByRole('dialog',{name:'Discard local changes?'});
  await expect(dialog).toContainText('This cannot be undone.');
  return dialog;
}
async function storedDraft(page,key){
  return page.evaluate(async name=>{
    const db=await new Promise(resolve=>{const req=indexedDB.open('pixi-playground-v2');req.onsuccess=()=>resolve(req.result);});
    return new Promise(resolve=>{
      const req=db.transaction('drafts').objectStore('drafts').get(name);
      req.onsuccess=()=>{db.close();resolve(req.result);};
    });
  },key);
}
test('discard local changes restores the latest shared version only after a successful read',async({page})=>{
  const item={slug:'RestoreTest',title:'Saved playground',owner:null,visibility:'public',document:starterDocument()};
  const methods=[];
  let offline=false;
  await page.route('**/api/v2/playgrounds/RestoreTest',r=>{
    methods.push(r.request().method());
    return offline?r.abort():r.fulfill({json:item});
  });
  await page.goto('/p/RestoreTest');
  await openFile(page,'src/orbit.ts');
  await source(page,helper+'\nconsole.info("local only");');
  await expect.poll(async()=>(await storedDraft(page,'p:RestoreTest'))?.dirty).toBe(true);
  page.once('dialog',dialog=>dialog.accept());
  await page.reload();
  await expect(page.locator('.status')).toContainText('Edited');
  await (await discardDialog(page)).getByRole('button',{name:'Cancel'}).click();
  expect(methods).toHaveLength(2);
  offline=true;
  const dialog=await discardDialog(page);
  const confirm=dialog.getByRole('button',{name:'Discard changes'});
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('Your local changes are still here');
  expect((await storedDraft(page,'p:RestoreTest')).document.files['src/orbit.ts']).toContain('local only');
  offline=false;
  item.title='Updated elsewhere';
  item.document.files['src/orbit.ts']=helper+'\nconsole.info("latest saved version");';
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.identity')).toContainText(item.title);
  await expect(page.locator('.status')).toContainText('Saved');
  await expect(page.locator('.code-pane')).toHaveAttribute('data-active-file','src/main.ts');
  expect(await storedDraft(page,'p:RestoreTest')).toBeUndefined();
  await preview(page);
  await page.getByRole('button',{name:/^Console/}).click();
  await expect(page.locator('#logs')).toContainText('latest saved version');
  await expect(page.locator('#logs')).not.toContainText('local only');
  await page.getByRole('button',{name:'Playground actions'}).click();
  await expect(page.getByRole('menuitem',{name:'Discard local changes'})).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('.status')).toContainText('Saved');
  expect(methods).toEqual(Array(5).fill('GET'));
});
test('discard local changes resets only the selected starter including its editor history',async({page})=>{
  for(const id of ['hello','blank']){
    await page.goto('/new?starter='+id);
    await openFile(page,'src/main.ts');
    await source(page,'// local '+id);
    await expect.poll(async()=>(await storedDraft(page,'new:'+id))?.dirty).toBe(true);
    if(id==='hello')page.once('dialog',dialog=>dialog.accept());
  }
  const dialog=await discardDialog(page);
  await expect(dialog).toContainText('Restore the original starter?');
  await dialog.getByRole('button',{name:'Discard changes'}).click();
  await expect(dialog).toHaveCount(0);
  const editor=page.getByRole('textbox',{name:'Source editor',exact:true});
  await expect(editor).toBeVisible();
  await editor.focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.status')).toContainText('Local draft');
  expect(await storedDraft(page,'new:blank')).toBeUndefined();
  expect((await storedDraft(page,'new:hello')).document.files['src/main.ts']).toBe('// local hello');
  await preview(page);
  await expect(page.frameLocator('iframe[title="Playground preview"]').locator('canvas')).toBeVisible();
});
test('discard local changes preserves newer work in another tab',async({page,context})=>{
  await page.goto('/new?starter=blank');
  await openFile(page,'src/main.ts');
  await source(page,'// original tab');
  await expect.poll(async()=>(await storedDraft(page,'new:blank'))?.dirty).toBe(true);
  const dialog=await discardDialog(page);
  const other=await context.newPage();
  await other.goto('/new?starter=blank');
  await openFile(other,'src/main.ts');
  await source(other,'// newer tab');
  await expect.poll(async()=>(await storedDraft(other,'new:blank'))?.document.files['src/main.ts']).toBe('// newer tab');
  await page.bringToFront();
  await dialog.getByRole('button',{name:'Discard changes'}).click();
  await expect(dialog.getByRole('alert')).toContainText('Another tab');
  expect((await storedDraft(page,'new:blank')).document.files['src/main.ts']).toBe('// newer tab');
});
test('sign in fills the phone sheet and centers on wide screens',async({page},info)=>{
  await page.goto('/new');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Sign in to Pixi Playground'});
  await expect(dialog).toBeVisible();
  for(const width of info.project.use.hasTouch?[320,412,600,759]:[760,1440]){
    await page.setViewportSize({width,height:860});
    const box=await dialog.boundingBox();
    expect(box.width).toBe(width<760?width:390);
    expect(box.x).toBe((width-box.width)/2);
    if(width<760)expect(box.y+box.height).toBeCloseTo(860);
    expect(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth)).toBe(true);
  }
});

test('native syntax colors follow edits, scrolling and open file tabs',async({page},info)=>{
  if(!info.project.use.hasTouch)await page.setViewportSize({width:390,height:800});
  const doc=starterDocument();
  doc.files['src/data.json']='{"count":42}';
  doc.files['src/theme.css']='body { color: red; }';
  doc.files['src/helper.js']='const title = "<b>example</b>";';
  await page.route('**/api/v2/playgrounds/Colors',r=>r.fulfill({json:{
    slug:'Colors',owner:null,visibility:'public',title:'Colors',document:doc
  }}));
  await page.goto('/p/Colors');
  const field=page.getByRole('textbox',{name:'Source editor',exact:true});
  const colors=page.locator('.source-colors.ready');
  const tabs=page.locator('.tabs');
  await page.getByRole('button',{name:'Code',exact:true}).click();
  await expect(tabs.getByRole('combobox')).toHaveCount(0);
  await expect(colors.locator('.syntax-kwd').first()).toHaveText('import');
  expect(await colors.textContent()).toBe(await field.inputValue());
  expect(await colors.locator('span').evaluateAll(nodes=>new Set(nodes.map(n=>getComputedStyle(n).color)).size)).toBeGreaterThan(3);
  for(const [name,token] of [['helper.js','str'],['data.json','num'],['theme.css','var'],['orbit.ts','kwd']]){
    await page.getByRole('button',{name:'Files',exact:true}).click();
    await page.getByRole('button',{name:'Open src/'+name,exact:true}).click();
    await expect(colors.locator('.syntax-'+token).first()).toBeVisible();
    await expect(tabs.getByTitle('src/'+name)).toBeInViewport();
    expect(await colors.textContent()).toBe(await field.inputValue());
    await expect(colors.locator('b')).toHaveCount(0);
  }
  await expect(tabs.locator('.file-tab')).toHaveCount(5);
  const lines='// '+'x'.repeat(120)+'\n';
  const code=lines.repeat(80)+'const count = 12345;\n';
  await field.fill(code);
  await expect(colors.locator('.syntax-num')).toHaveText('12345');
  await field.evaluate(input=>{input.scrollTop=240;input.scrollLeft=130;});
  await expect.poll(()=>field.evaluate(input=>{
    const layer=input.parentElement.querySelector('pre').getBoundingClientRect(),box=input.getBoundingClientRect();
    return Math.max(Math.abs(layer.x-box.x+input.scrollLeft),Math.abs(layer.y-box.y+input.scrollTop));
  })).toBeLessThan(1);
  await field.focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText('// after');
  await expect(colors).toContainText('// after');
  await tabs.getByTitle('src/main.ts').click();
  await expect(colors.locator('.syntax-kwd').first()).toHaveText('import');
  await tabs.getByTitle('src/orbit.ts').click();
  await field.focus();await page.keyboard.press('ControlOrMeta+z');
  await expect(field).toHaveValue(code);
  await expect.poll(()=>colors.textContent()).toBe(code);
  await field.fill('draw(true, 1);\n'.repeat(1100)+'const last = 24680;');
  await field.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await expect(colors.locator('.syntax-num').last()).toHaveText('24680');
  await expect(colors.locator('.syntax-num').last()).toBeInViewport();
  expect(await colors.locator('span').count()).toBeLessThan(1000);
});

test('name editing, file closing and the unsaved navigation warning',async({page},info)=>{
  await page.goto('/new');
  await page.getByRole('button',{name:'Untitled playground'}).click();
  const title=page.getByLabel('Playground title');
  await expect(title).toBeFocused();
  await title.fill('Local edits');await title.press('Enter');
  await expect(page.getByRole('button',{name:'Local edits'})).toBeVisible();
  await openFile(page,'src/orbit.ts');
  if(info.project.use.hasTouch)await page.getByRole('button',{name:'Close src/orbit.ts'}).tap();
  else await page.getByTitle('src/orbit.ts',{exact:true}).click({button:'middle'});
  await expect(page.locator('.code-pane')).toHaveAttribute('data-active-file','src/main.ts');
  await page.getByRole('button',{name:'Close src/main.ts'}).click();
  await expect(page.getByText('Open a file to edit it.')).toBeVisible();
  await openFile(page,'src/orbit.ts');
  await expect(page.getByRole('textbox',{name:'Source editor',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Playground actions'}).click();
  await expect(page.getByRole('menuitem',{name:'My playgrounds'})).toHaveCount(0);
  await page.getByRole('menuitem',{name:'Keyboard shortcuts'}).click();
  await expect(page.getByRole('table')).toContainText('Save or fork');
  if(!info.project.use.hasTouch)await expect(page.getByRole('table')).toContainText('Go to definition');
  await page.getByRole('button',{name:'Close dialog'}).click();
  const warning=page.waitForEvent('dialog').then(async dialog=>{expect(dialog.type()).toBe('beforeunload');await dialog.dismiss();});
  await Promise.all([warning,page.getByRole('link',{name:'Pixi Playground, Discover'}).click()]);
  await expect(page).toHaveURL(/\/new$/);
});
test('a warm guest can edit and draw in fresh frames while disconnected',async({page,context})=>{
  await page.goto('/new');
  await expect.poll(()=>timing(page,'navigation')).toHaveLength(1);
  await openFile(page,'src/orbit.ts');
  await context.setOffline(true);
  try {
    for(const [index,color] of ['0xff1122','0x9955ff'].entries()){
      await source(page,helper.replace(/0x[0-9a-f]{6}/,color));
      await preview(page);
      await expect.poll(()=>timing(page,'edit')).toHaveLength(index+1);
      await expect(page.frameLocator('iframe[title="Offline runner host"]').frameLocator('iframe[title="Offline playground"]').locator('canvas')).toBeVisible();
      await openFile(page,'src/orbit.ts');
    }
  }finally{await context.setOffline(false);}
});
test('editing an imported helper keeps a failed build recoverable and records the new frame',async({page},info)=>{
  await page.goto('/new');
  await expect.poll(()=>timing(page,'navigation')).toHaveLength(1);
  await openFile(page,'src/orbit.ts');
  await source(page,helper.replace(/0x[0-9a-f]{6}/,'0xff00ff')+'\nconsole.info("Color changed");');
  await preview(page);
  await expect.poll(()=>timing(page,'edit')).toHaveLength(1);
  const first=(await timing(page,'edit'))[0];expect(first.ms).toBeGreaterThanOrEqual(300);
  const sandbox=page.frameLocator('iframe[title="Playground preview"]');
  await expect(sandbox.locator('canvas')).toBeVisible();
  await openFile(page,'src/orbit.ts');await source(page,'export const invalid = ;');await preview(page);
  await expect(page.getByText('Last successful run',{exact:true})).toBeVisible();
  await expect(sandbox.locator('canvas')).toBeVisible();
  await openFile(page,'src/orbit.ts');await source(page,helper.replace(/0x[0-9a-f]{6}/,'0xffff00')+'\nconsole.info("Ready again");');await preview(page);
  await expect.poll(()=>timing(page,'edit')).toHaveLength(2);
  await page.getByRole('button',{name:/^Console/}).click();
  await page.getByRole('textbox',{name:'Filter console'}).fill('ready again');
  await expect(page.locator('#logs').getByText(/Ready again/i).first()).toBeVisible();
  const rows=await timing(page,'edit');
  await info.attach('edit-render-timings',{body:JSON.stringify(rows),contentType:'application/json'});
});
test('guest file operations stay local and Uploads gates the file picker',async({page})=>{
  const writes=[];
  page.on('request',r=>{if(r.url().includes('/api/v2/')&&r.method()!=='GET')writes.push(r.method());});
  await page.goto('/new');await openFiles(page);
  await page.getByRole('button',{name:'Uploads',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Sign in to Pixi Playground'})).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await page.getByRole('button',{name:'Close dialog'}).click();
  await page.getByRole('button',{name:'Add file or folder'}).click();await page.getByRole('menuitem',{name:'New folder'}).click();
  await expect(page.getByRole('textbox',{name:'Name',exact:true})).toBeFocused();
  await expect(page.getByRole('textbox',{name:'Name',exact:true})).toHaveValue('New folder');
  await page.getByRole('textbox',{name:'Name',exact:true}).fill('experiment');await page.getByRole('button',{name:'Create',exact:true}).click();
  await expect(page.getByRole('button',{name:'Open src/experiment',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Actions for src/experiment',exact:true}).click();await page.getByRole('menuitem',{name:'Rename'}).click();
  await expect(page.getByRole('textbox',{name:'Name',exact:true})).toBeFocused();
  await page.getByRole('textbox',{name:'Name',exact:true}).fill('draft');await page.getByRole('button',{name:'Rename',exact:true}).click();
  // The tree updates before the IndexedDB transaction commits. Verify both sides of the deletion across reloads.
  const saved=page.locator('footer.status [role="status"]');
  await expect(saved).toHaveText('Edited · On this device');
  await page.reload();await openFiles(page);
  await page.getByRole('button',{name:'Actions for src/draft',exact:true}).click();await page.getByRole('menuitem',{name:'Delete'}).click();
  await expect(page.getByRole('dialog')).toContainText('cannot be undone');
  const confirmDelete=page.getByRole('button',{name:'Delete',exact:true});
  await expect(confirmDelete).toHaveCSS('color','rgb(255, 255, 255)');
  await confirmDelete.click();
  await expect(page.getByRole('button',{name:'Undo removal'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Open src/draft',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Actions for src',exact:true})).toHaveCount(0);
  await expect(saved).toHaveText('Edited · On this device');
  await page.reload();await openFiles(page);
  await expect(page.getByRole('button',{name:'Open src/main.ts',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Open src/draft',exact:true})).toHaveCount(0);
  expect(writes).toEqual([]);
});
test('new file names are selected and avoid existing files',async({page})=>{
  await page.goto('/new');
  for(const proposed of ['untitled.ts','untitled 2.ts']){
    await openFiles(page);
    await page.getByRole('button',{name:'Add file or folder'}).click();
    await page.getByRole('menuitem',{name:'New file'}).click();
    const input=page.getByRole('textbox',{name:'Name',exact:true});
    await expect(input).toBeFocused();await expect(input).toHaveValue(proposed);
    expect(await input.evaluate(x=>x.value.slice(x.selectionStart,x.selectionEnd))).toBe(proposed);
    await input.press('Enter');await expect(input).toHaveCount(0);
  }
});
test('external scripts are ordered, read-only and staged until Apply',async({page})=>{
  await page.goto('/new');await openFiles(page);
  const runtime=page.getByRole('button',{name:'Runtime & scripts'});
  await runtime.click();
  const input=page.getByLabel('External script URL');
  const add=page.getByRole('button',{name:'Add script',exact:true});
  const dialog=page.getByRole('dialog',{name:'Runtime & scripts'});
  await expect(input).toBeEditable();
  await expect(dialog.getByText('Network permissions')).toHaveCount(0);
  await expect(dialog.getByLabel('Other website')).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:'Add website'})).toHaveCount(0);
  await input.fill('http://example.org/a.js');
  await add.click();
  await expect(dialog.getByRole('alert')).toContainText('HTTPS');
  await expect(page.getByLabel('Script 1 URL')).toHaveCount(0);
  await input.fill('https://example.org/a.js');
  await page.getByRole('button',{name:'Apply',exact:true}).click();
  await expect(dialog.getByRole('alert')).toContainText('Add the script');
  await expect(input).toBeFocused();
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(dialog).toBeVisible();
  await input.fill('https://example.org/b.js');
  await add.click();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await page.getByLabel('Move script 2 up').click();
  await expect(page.getByLabel('Script 1 URL')).toHaveValue('https://example.org/b.js');
  await expect(page.getByLabel('Script 1 URL')).not.toBeEditable();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.getByLabel('Remove script 1').click();
  await expect(page.getByLabel('Script 1 URL')).toHaveValue('https://example.org/a.js');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await runtime.click();
  await expect(page.getByLabel('Script 1 URL')).toHaveCount(0);
});
test('a draft script can load HTTPS data from a different host after Apply and on reload',async({page})=>{
  const calls=[];
  await page.route('https://scripts.example/test.js',r=>{
    calls.push('script');
    return r.fulfill({contentType:'text/javascript',body:"fetch('https://data.example/test')",headers:{'access-control-allow-origin':'*'}});
  });
  await page.route('https://data.example/test',r=>{
    calls.push('data');
    return r.fulfill({body:'ok',headers:{'access-control-allow-origin':'*'}});
  });
  await page.goto('/new');await openFiles(page);
  const runtime=page.getByRole('button',{name:'Runtime & scripts'});
  await runtime.click();
  await page.getByLabel('External script URL').fill('https://scripts.example/test.js');
  await page.getByRole('button',{name:'Add script',exact:true}).click();
  expect(calls).toEqual([]);
  await page.getByRole('button',{name:'Apply',exact:true}).click();
  await expect.poll(()=>calls).toEqual(['script','data']);
  await preview(page);
  await expect(page.getByText(/Review external resources/)).toHaveCount(0);
  await page.reload();
  await expect.poll(()=>calls).toEqual(['script','data','script','data']);
  await expect(page.getByText(/Review external resources/)).toHaveCount(0);
});
test('renaming an edited file keeps its text undo history',async({page,context},info)=>{
  test.skip(info.project.name==='phone-viewport','Check the Monaco undo stack on desktop.');
  await context.grantPermissions(['clipboard-read','clipboard-write']);await page.goto('/new');
  await expect.poll(()=>timing(page,'navigation')).toHaveLength(1);await openFile(page,'src/orbit.ts');
  const input=page.locator('.monaco-editor textarea.inputarea');await input.focus();await page.keyboard.press('ControlOrMeta+End');
  await page.evaluate(()=>navigator.clipboard.writeText('\n// rename undo marker'));
  await page.keyboard.press('ControlOrMeta+v');
  await page.getByRole('button',{name:'Actions for src/orbit.ts',exact:true}).click();await page.getByRole('menuitem',{name:'Rename'}).click();
  await page.getByRole('textbox',{name:'Name',exact:true}).fill('mesh.ts');await page.getByRole('button',{name:'Rename',exact:true}).click();
  await expect(page.locator('.code-pane')).toHaveAttribute('data-active-file','src/mesh.ts');await expect(page.getByText('Last successful run',{exact:true})).toBeVisible();
  await input.focus();await page.keyboard.press('ControlOrMeta+z');await page.keyboard.press('ControlOrMeta+a');await page.keyboard.press('ControlOrMeta+c');
  await expect.poll(()=>page.evaluate(async()=>(await navigator.clipboard.readText()).replace(/\r\n/g,'\n'))).toBe(helper);
});

test('Monaco inserts four spaces and reports the cursor column',async({page,context},info)=>{
  test.skip(info.project.use.hasTouch,'The touch editor uses the native text area.');
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.goto('/new');await openFile(page,'src/main.ts');
  await page.getByRole('textbox',{name:'Source editor',exact:true}).focus();
  await page.keyboard.press('ControlOrMeta+Home');await page.keyboard.press('Tab');
  await expect(page.locator('.status')).toContainText('Ln 1, Col 5');
  for(let i=0;i<4;i++)await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('ControlOrMeta+c');
  await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe('    ');
});
