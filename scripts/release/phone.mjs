import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';

const [commit,slug,network]=process.argv.slice(2);
assert.match(commit||'',/^[0-9a-f]{40}$/,'Supply the staged commit SHA');
assert.match(slug||'',/^[a-zA-Z0-9_-]+$/,'Supply the saved synthetic starter slug');
assert.ok(network,'Describe the phone connection, for example home Wi-Fi');
const adb=(args)=>execFileSync(process.env.ADB||'adb',args,{encoding:'utf8'}).trim();
const model=adb(['-d','shell','getprop','ro.product.model']);
assert.equal(model,'Pixel 10 Pro XL');
const origin='https://staging.pixiplayground.com',url=origin+'/p/'+slug;
const port=adb(['-d','forward','tcp:0','localabstract:chrome_devtools_remote']);
const receipt={commit,slug,model,network,android:adb(['-d','shell','getprop','ro.build.version.release']),
    measuredAt:new Date().toISOString(),cold:[],warm:[],edit:[],medians:{}};
const output='.local/phone-'+commit.slice(0,12)+'-'+Date.now()+'.json';
let browser, context;
try {
    browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);
    receipt.chrome=browser.version();
    // A separate context keeps the tester's drafts, tabs, session and caches intact.
    context=await browser.newContext({viewport:null});
    const config=await context.request.get(origin+'/environment.json');
    assert.equal((await config.json()).release,commit);
    const waitFrame=(page,kind,n)=>page.waitForFunction(({name,n})=>performance.getEntriesByName(name).length>=n,
        {name:'pixi:'+kind+'-to-frame',n},{timeout:60000});
    async function open(warm) {
        const page=await context.newPage();
        const cdp=await context.newCDPSession(page);
        if (!warm) {
            await cdp.send('Network.enable');
            await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
            await cdp.send('Storage.clearDataForOrigin',{origin,storageTypes:'cache_storage,indexeddb'});
        }
        await page.goto(url);await waitFrame(page,'navigation',1);
        const duration=await page.evaluate(()=>performance.getEntriesByName('pixi:navigation-to-frame')[0].duration);
        return {page,duration};
    }
    for(let i=0;i<3;i++){
        const {page,duration}=await open(false);receipt.cold.push(duration);await page.close();
    }
    const prime=await open(true);await prime.page.close();
    let editPage;
    for(let i=0;i<3;i++){
        const {page,duration}=await open(true);receipt.warm.push(duration);
        if(i===2)editPage=page;else await page.close();
    }
    receipt.viewport=await editPage.evaluate(()=>({width:globalThis.innerWidth,height:globalThis.innerHeight,dpr:globalThis.devicePixelRatio,
        connection:navigator.connection?.effectiveType||null}));
    const colors=['ff5050','50ff50','5050ff'];
    for (const [i,color] of colors.entries()) {
        await editPage.getByRole('button',{name:'Files',exact:true}).click();
        await editPage.getByRole('button',{name:'Open src/orbit.ts',exact:true}).click();
        const input=editPage.getByRole('textbox',{name:'Source editor'});
        const text=await input.inputValue();
        assert.match(text,/0x[0-9a-f]{6}/i);
        await input.fill(text.replace(/0x[0-9a-f]{6}/i,'0x'+color));
        await editPage.getByRole('button',{name:'Preview',exact:true}).click();
        await waitFrame(editPage,'edit',i+1);
        const entry=await editPage.evaluate(()=>{const last=performance.getEntriesByName('pixi:edit-to-frame').at(-1);return {ms:last.duration,generation:last.detail.generation};});
        const image=PNG.sync.read(await editPage.frameLocator('iframe[title="Playground preview"]').locator('canvas').first().screenshot());
        const rgb=[0,2,4].map(n=>parseInt(color.slice(n,n+2),16));
        let matching=0;
        for(let j=0;j<image.data.length;j+=4)if(rgb.every((v,k)=>Math.abs(image.data[j+k]-v)<25))matching++;
        assert.ok(matching>10,'Updated helper color missing from the rendered canvas');
        receipt.edit.push({...entry,matchingPixels:matching});
    }
    const median=values=>[...values].sort((a,b)=>a-b)[1];
    receipt.medians={cold:median(receipt.cold),warm:median(receipt.warm),edit:median(receipt.edit.map(e=>e.ms))};
    receipt.status='pass';
} finally {
    await mkdir('.local',{recursive:true});
    await writeFile(output,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
    await context?.close();await browser?.close();adb(['-d','forward','--remove','tcp:'+port]);
    console.log(output);
}
