import {test,expect} from '@playwright/test';
import {starterDocument} from '@pixi-playground/shared';
import {createHash} from 'node:crypto';

const createdAt='2025-01-24T00:25:00.000Z';
async function discover(page){
    const items=[null,'Untitled playground','Rose garden'].map((title,i)=>({
        id:String(i),slug:'Art'+i,title,createdAt,updatedAt:'2026-03-01T16:00:00Z',owner:null,
    }));
    await page.route('**/api/v2/playgrounds',route=>route.fulfill({json:{items,total:items.length}}));
    await page.goto('/');
    await expect(page.locator('.card')).toHaveCount(3);
}

test('Discover dates use local creation time and search fits beside its heading when space allows',async({page},info)=>{
    await discover(page);
    await expect(page.locator('.top [aria-current=page]')).toHaveText('Discover');
    await expect(page.getByText('Untitled playground')).toHaveCount(0);
    const stamp=await page.evaluate(value=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)),createdAt);
    const detailed=await page.evaluate(value=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'medium'}).format(new Date(value)),createdAt);
    await expect(page.locator('.card time')).toHaveText([detailed,detailed,stamp]);
    await expect(page.locator('.card h2')).toHaveText([detailed,detailed,'Rose garden']);
    const heading=await page.locator('h1').boundingBox();
    const search=await page.getByRole('searchbox').boundingBox();
    if(!info.project.use.hasTouch)expect(Math.abs(heading.y+heading.height/2-search.y-search.height/2)).toBeLessThan(3);
    else expect(search.y).toBeGreaterThanOrEqual(heading.y+heading.height);
    await page.getByRole('link',{name:'My playgrounds',exact:true}).click();
    await expect(page.locator('.top [aria-current=page]')).toHaveText('My playgrounds');
});

test('starter menu opens working scenes and keeps separate drafts',async({page})=>{
    for(const [id,name] of [['','Spiral galaxy'],['blank','Blank canvas'],['hello','Hello PixiJS'],['bounce','Bouncing ball'],['paint','Pointer painting']]){
        await discover(page);
        await expect(page.getByRole('link',{name:'New playground'})).toHaveAttribute('href','/new');
        const arrow=page.getByRole('button',{name:'Choose a starter'});
        const primary=page.getByRole('link',{name:'New playground'});
        expect((await arrow.boundingBox()).height).toBe((await primary.boundingBox()).height);
        await arrow.click();
        await page.getByRole('menuitem',{name}).click();
        await expect(page).toHaveURL(url=>url.pathname==='/new' && (url.searchParams.get('starter')||'')===id);
        await expect.poll(()=>page.evaluate(()=>performance.getEntriesByName('pixi:navigation-to-frame').length),{timeout:30000}).toBe(1);
        await expect(page.frameLocator('iframe[title="Playground preview"]').locator('canvas')).toBeVisible();
    }
    const files=await page.evaluate(async()=>{
        const db=await new Promise(resolve=>{const open=indexedDB.open('pixi-playground-v2');open.onsuccess=()=>resolve(open.result);});
        return new Promise(resolve=>{
            const all=db.transaction('drafts').objectStore('drafts').getAll();
            all.onsuccess=()=>resolve(all.result.map(row=>row.document.files['src/main.ts']));
        });
    });
    expect(new Set(files).size).toBe(5);
});

test('hover delays playback, leaves the link clickable, and stops on exit',async({page},info)=>{
    let requests=0;
    await page.route('**/api/v2/playgrounds/Art0',route=>{
        requests++;
        return route.fulfill({json:{document:starterDocument()}});
    });
    await discover(page);
    const art=page.locator('.art').first();
    await art.hover();
    if(info.project.use.hasTouch){
        await expect(page.locator('.tile-hint')).toHaveCount(0);
        return;
    }
    await expect(art.locator('.waiting.tile-hint')).toBeVisible();
    await page.mouse.move(0,0);
    await page.waitForTimeout(1600);
    expect(requests).toBe(0);
    await art.hover();
    const playing=page.locator('.tile-stage.playing');
    await expect(playing).toHaveCount(1,{timeout:20000});
    expect(requests).toBe(1);
    await expect(playing.locator('iframe[title="Playground preview"]')).toHaveAttribute('sandbox','allow-scripts');
    await expect(page.getByRole('link').filter({has:playing})).toHaveAttribute('href','/p/Art0');
    await page.mouse.move(0,0);
    await expect(page.locator('.tile-stage, iframe')).toHaveCount(0);
    await page.emulateMedia({reducedMotion:'reduce'});
    await art.hover();
    await expect(page.locator('.tile-hint')).toHaveCount(0);
});

test('hover runs external scripts and fetches data inside the same sandbox as the editor',async({page},info)=>{
    test.skip(info.project.use.hasTouch,'Hover is desktop only');
    const doc=starterDocument();
    doc.packages=[{kind:'classic',url:'https://script.example.org/setup.js'}];
    doc.files[doc.entry]=`
        const text=await (await fetch(globalThis.messageURL)).text();
        const canvas=document.body.appendChild(document.createElement('canvas'));
        canvas.dataset.message=text;
    `;
    const headers={'Access-Control-Allow-Origin':'*'};
    await page.route('https://script.example.org/setup.js',route=>route.fulfill({
        contentType:'text/javascript',headers,body:"window.messageURL='https://assets.example.org/data';"
    }));
    await page.route('https://assets.example.org/data',route=>route.fulfill({headers,body:'loaded'}));
    await page.route('**/api/v2/playgrounds/Art0',r=>r.fulfill({json:{document:doc}}));
    await discover(page);
    await page.locator('.art').first().hover();
    const frame=page.locator('.tile-stage.playing iframe[title="Playground preview"]');
    await expect(frame).toHaveAttribute('sandbox','allow-scripts');
    await expect(frame).toHaveAttribute('referrerpolicy','no-referrer');
    await expect(frame.contentFrame().locator('canvas')).toHaveAttribute('data-message','loaded');
});

test('unhandled errors quietly restore the still without starting another hover',async({page},info)=>{
    test.skip(info.project.use.hasTouch,'Hover is desktop only');
    const doc=starterDocument();
    doc.files[doc.entry]="throw Error('broken playground');";
    await page.route('**/api/v2/playgrounds/Art0',r=>r.fulfill({json:{document:doc}}));
    await discover(page);
    const art=page.locator('.art').first();
    await art.hover();
    await expect(art.locator('.tile-hint.waiting')).toBeVisible();
    await expect(art.locator('.tile-stage,.tile-hint,iframe')).toHaveCount(0);
    await expect(art).toBeVisible();
});

test('hover handles pinned classic builds without affecting editor timing',async({page},info)=>{
    test.skip(info.project.use.hasTouch,'Hover is desktop only');
    const src='globalThis.PIXI={canvas:document.createElement("canvas")}';
    const url='https://cdn.jsdelivr.net/npm/pixi.js@8.13.2/dist/pixi.js';
    const artifact={url,sha256:createHash('sha256').update(src).digest('hex')};
    const doc={...starterDocument(),mode:'classic',runtime:{kind:'classic',selector:'8.13.2',url,artifact},
        entry:'src/main.js',files:{'src/main.js':'document.body.append(PIXI.canvas)'}};
    await page.route(url,r=>r.fulfill({contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:src}));
    await page.route('**/api/v2/playgrounds/Art0',r=>r.fulfill({json:{document:doc}}));
    await discover(page);
    await page.locator('.art').first().hover();
    await expect(page.locator('.tile-stage.playing')).toBeVisible();
    await expect(page.frameLocator('iframe[title="Playground preview"]').locator('canvas')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.tile-stage,iframe')).toHaveCount(0);
    expect(await page.evaluate(()=>performance.getEntriesByName('pixi:navigation-to-frame').length)).toBe(0);
});
