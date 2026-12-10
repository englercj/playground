import {createHash} from 'node:crypto';
import {test,expect} from '@playwright/test';
import {starterDocument} from '@pixi-playground/shared';

async function fixture(page,document,slug){
  const urls=[];
  await page.route('**/api/v2/playgrounds/'+slug,route=>{
    urls.push(route.request().url());
    return route.fulfill({json:{id:'fixture-'+slug,slug,title:'Editor contract fixture',description:'',visibility:'unlisted',owner:{id:'fixture',displayName:'Fixture creator'},tags:[],stillUrl:null,document,createdAt:'2026-01-01',updatedAt:'2026-01-01'}});
  });
  return urls;
}
test('manual render FPS counts completed display intervals and falls to zero on idle',async({page})=>{
  const doc=starterDocument();
  doc.files[doc.entry]=[
    "import {Application, Graphics} from 'pixi.js';",
    "const app = new Application(); await app.init({autoStart:false,width:64,height:64});",
    "document.body.append(app.canvas); app.stage.addChild(new Graphics().rect(0,0,32,32).fill('red'));",
    "let ticks=0; function draw(){for(let i=0;i<4;i++)app.renderer.render(app.stage); if(++ticks<54)setTimeout(draw,65);} draw();"
  ].join('\n');
  await fixture(page,doc,'ManualRenderer');await page.goto('/p/ManualRenderer');
  const meter=page.getByTitle('Preview FPS',{exact:true});
  await expect(meter).toContainText(/\b(?:1[0-9]|20) FPS/);
  await expect(meter).toContainText(/^0 FPS/);
  await page.getByRole('button',{name:'Stop',exact:true}).click();
  await expect(meter).toContainText('Paused');
});
test('a saved nested file link places the real cursor on its line and reuses the bare snapshot',async({page,context},info)=>{
  const doc=starterDocument(),path='src/linked file é.ts';
  doc.files[path]='// one\n// two\n// three\n// four\n';
  const urls=await fixture(page,doc,'SourceLink');
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.goto('/p/SourceLink#file='+encodeURIComponent(path)+'&line=2');
  await expect(page.locator('.crumb')).toHaveText(path);
  const input=page.getByRole('textbox',{name:'Source editor',exact:true});
  await input.focus();
  if(info.project.name==='phone-viewport'){
    await expect(page.getByRole('button',{name:'Code',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect.poll(()=>input.evaluate(el=>el.value.slice(0,el.selectionStart).split('\n').length)).toBe(2);
  }
  await page.keyboard.press('ArrowDown');
  if(info.project.name==='phone-viewport')await page.getByRole('button',{name:'Playground actions'}).click();
  const share=info.project.name==='phone-viewport'?page.getByRole('menuitem',{name:'Share'}):page.getByRole('button',{name:'Share',exact:true});
  await share.click();
  await page.getByRole('button',{name:'Copy link to file and line'}).click();
  const copied=new URL(await page.evaluate(()=>navigator.clipboard.readText()));
  expect(new URLSearchParams(copied.hash.slice(1)).get('line')).toBe('3');
  expect(new URLSearchParams(copied.hash.slice(1)).get('file')).toBe(path);
  if(info.project.use.hasTouch){
    await page.getByRole('button',{name:'Close dialog'}).tap();
    const pane=page.locator('section.preview');
    const frame=pane.locator('iframe[title="Sketch preview"]');
    await expect(pane).toBeHidden();
    await expect(pane).toHaveJSProperty('inert',true);
    await expect(frame).toBeAttached();
    const initial=await frame.elementHandle();
    await page.getByRole('button',{name:'Preview',exact:true}).tap();
    await expect(pane).toBeVisible();
    await expect(pane).toHaveJSProperty('inert',false);
    expect(await frame.evaluate((node,original)=>node===original,initial)).toBe(true);
    await expect(page.frameLocator('iframe[title="Sketch preview"]').locator('canvas')).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>performance.getEntriesByName('pixi:navigation-to-frame').length)).toBe(1);
  }
  await page.goto('about:blank');await page.goto('/p/SourceLink');
  await expect.poll(()=>urls.length).toBe(2);expect(urls[0]).toBe(urls[1]);
});
test('Monaco opens the helper definition and the pinned Pixi declaration',async({page},info)=>{
  test.skip(info.project.name==='phone-viewport','Touch editing uses the plain-text fallback.');
  const doc=starterDocument();await fixture(page,doc,'MonacoDefinitions');
  for(const [line,symbol] of [[2,'drawOrbit'],[1,'Application']]){
    await page.goto('/p/MonacoDefinitions#file=src%2Fmain.ts&line='+line);
    const input=page.locator('.monaco-editor textarea.inputarea').first();
    await input.focus();
    await expect.poll(()=>page.evaluate(()=>performance.getEntriesByName('pixi:types-ready').length)).toBeGreaterThan(0);
    await page.keyboard.press('Home');
    for(let i=0;i<doc.files[doc.entry].split('\n')[line-1].indexOf(symbol)+2;i++)await page.keyboard.press('ArrowRight');
    await page.keyboard.press('F12');
    if(symbol==='drawOrbit')await expect(page.locator('.crumb')).toHaveText('src/orbit.ts');
    else await expect(page.getByRole('dialog',{name:'Declaration · index.d.ts'})).toBeVisible();
  }
});
test('a test-only catalog dependency shares the starter Pixi instance',async({page})=>{
  const doc=starterDocument(),name='test-pixi-peer',url='/packs/test-peer/1.0.0/pack.mjs',typesUrl='/packs/test-peer/1.0.0/index.d.ts';
  const js='import {Graphics} from "pixi.js"; export const graphic=()=>new Graphics();';
  const types='import {Graphics} from "pixi.js"; export declare function graphic():Graphics;';
  const hash=text=>createHash('sha256').update(text).digest('hex');
  doc.packages.push({kind:'catalog',name,version:'1.0.0',requiresPixi:doc.runtime.version,url,typesUrl,digest:hash(js),typesDigest:hash(types)});
  doc.files[doc.entry]+='\nimport {Graphics} from "pixi.js";\nimport {graphic} from "test-pixi-peer";\nconsole.log(graphic() instanceof Graphics ? "Shared Pixi instance" : "Unexpected second runtime");\n';
  await fixture(page,doc,'FutureCatalog');
  await page.route('**'+url,r=>r.fulfill({contentType:'text/javascript',body:js}));
  await page.route('**'+typesUrl,r=>r.fulfill({contentType:'text/plain',body:types}));
  await page.goto('/p/FutureCatalog');
  await expect.poll(()=>page.evaluate(()=>performance.getEntriesByName('pixi:navigation-to-frame').length)).toBe(1);
  await page.getByRole('button',{name:/^Console/}).click();await expect(page.locator('#logs')).toContainText('Shared Pixi instance');
});
test('ordered HTTPS scripts and a relative module load only after origin approval',async({page})=>{
  const doc=starterDocument(),origin='https://dependency-fixture.example';
  doc.packages=[{kind:'classic',url:origin+'/first.js'},{kind:'classic',url:origin+'/second.js'},{kind:'module',name:'fixture-module',url:origin+'/module.mjs'}];
  doc.files[doc.entry]+='\nimport {answer} from "fixture-module";\nconsole.log("Fixture total",answer+globalThis.fixtureOrder);\n';
  await fixture(page,doc,'ExternalDeps');
  const bytes={'/first.js':'globalThis.fixtureOrder=11;','/second.js':'globalThis.fixtureOrder*=2;','/module.mjs':'export {answer} from "./helper.mjs";','/helper.mjs':'export const answer=20;'};
  const requested=[];
  await page.route(origin+'/**',r=>{
    const path=new URL(r.request().url()).pathname;requested.push(path);
    return r.fulfill({body:bytes[path],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}});
  });
  await page.goto('/p/ExternalDeps');await expect(page.getByText('Preview failed',{exact:true})).toBeVisible();
  expect(requested).toEqual([]);
  await page.getByRole('button',{name:/Review external resources/}).click();
  await page.getByRole('button',{name:'Allow '+origin,exact:true}).click();
  await page.getByRole('button',{name:'Close dialog'}).click();await page.getByRole('button',{name:/^Console/}).click();
  await expect(page.locator('#logs')).toContainText('Fixture total 42');
  expect(requested.indexOf('/first.js')).toBeLessThan(requested.indexOf('/second.js'));
});
