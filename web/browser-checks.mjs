import {test,expect} from '@playwright/test';
import {starterDocument} from '@pixi-playground/shared';
const helper=starterDocument().files['src/orbit.ts'];

async function openFiles(page){
  const files=page.getByRole('button',{name:'Files',exact:true});
  if(await files.isVisible())await files.click();
}
async function openFile(page,path){
  await openFiles(page);
  await page.getByRole('button',{name:'Open '+path,exact:true}).click();
}
async function source(page,text){
  const fallback=page.locator('textarea.source-input');
  if(await fallback.isVisible())await fallback.fill(text);
  else{
    const editor=page.locator('.monaco-editor textarea.inputarea');
    await editor.focus();await page.keyboard.press('ControlOrMeta+a');await page.keyboard.insertText(text);
  }
}
async function preview(page){
  const btn=page.getByRole('button',{name:'Preview',exact:true});
  if(await btn.isVisible())await btn.click();
}
const timing=(page,name)=>page.evaluate(n=>performance.getEntriesByName('pixi:'+n+'-to-frame').map(e=>({ms:e.duration,generation:e.detail.generation})),name);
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
      await expect(page.frameLocator('iframe[title="Offline runner host"]').frameLocator('iframe[title="Offline sketch"]').locator('canvas')).toBeVisible();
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
  const sandbox=page.frameLocator('iframe[title="Sketch preview"]');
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
  await expect(page.getByRole('dialog',{name:'Sign in to use Uploads'})).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await page.getByRole('button',{name:'Close dialog'}).click();
  await page.getByRole('button',{name:'Add file or folder'}).click();await page.getByRole('menuitem',{name:'New folder'}).click();
  await page.getByRole('textbox',{name:'Name',exact:true}).fill('experiment');await page.getByRole('button',{name:'Create',exact:true}).click();
  await expect(page.getByRole('button',{name:'Open src/experiment',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Actions for src/experiment',exact:true}).click();await page.getByRole('menuitem',{name:'Rename'}).click();
  await page.getByRole('textbox',{name:'Name',exact:true}).fill('draft');await page.getByRole('button',{name:'Rename',exact:true}).click();
  await page.getByRole('button',{name:'Actions for src/draft',exact:true}).click();await page.getByRole('menuitem',{name:'Delete'}).click();
  await page.getByRole('button',{name:'Delete src/draft',exact:true}).click();
  await page.getByRole('button',{name:'Undo removal'}).click();
  await expect(page.getByRole('button',{name:'Open src/draft',exact:true})).toBeVisible();
  await expect(page.getByRole('status')).toContainText('On this device');
  await page.reload();await openFiles(page);
  await expect(page.getByRole('button',{name:'Open src/draft',exact:true})).toBeVisible();expect(writes).toEqual([]);
});
test('the dependency dialog validates exact pins and discards cancelled changes',async({page})=>{
  await page.goto('/new');await openFiles(page);
  await page.getByRole('button',{name:'Runtime & packages'}).click();await page.getByRole('button',{name:'Add dependency'}).click();
  await page.getByRole('button',{name:'npm',exact:true}).click();
  await page.getByRole('textbox',{name:'Package name'}).fill('@example/fixture');await page.getByRole('textbox',{name:'Exact version'}).fill('latest');
  await page.getByRole('button',{name:'Add',exact:true}).click();await expect(page.getByRole('dialog').getByRole('alert')).toContainText('exact npm version');
  await page.getByRole('textbox',{name:'Exact version'}).fill('1.2.3');await page.getByRole('button',{name:'Add',exact:true}).click();
  await expect(page.getByText('@example/fixture',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('button',{name:'Runtime & packages'}).click();await expect(page.getByText('@example/fixture',{exact:true})).toHaveCount(0);
});
