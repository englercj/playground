import {test,expect} from '@playwright/test';
import '../../web/browser-checks.mjs';

test('policy pages and GitHub sign-in are connected from the footer',async({page})=>{
    await page.goto('/');
    const nav=page.getByRole('navigation',{name:'Site information'});
    await expect(nav.getByRole('link')).toHaveCount(2);
    for(const [link,heading] of [['Terms','Terms of Service'],['Privacy','Privacy Policy']]){
        await nav.getByRole('link',{name:link,exact:true}).click();
        await expect(page.getByRole('heading',{name:heading,level:1})).toBeVisible();
        expect(await page.locator('html').evaluate(root=>root.scrollWidth<=root.clientWidth)).toBe(true);
    }
    await expect(page.getByRole('link',{name:'info@pixiplayground.com'})).toHaveAttribute('href','mailto:info@pixiplayground.com');
    await page.goto('/contact');
    await expect(page).toHaveURL(/\/terms#contact$/);
    await expect(page.getByRole('link',{name:'info@pixiplayground.com'})).toHaveAttribute('href','mailto:info@pixiplayground.com');
    for(const path of ['/me','/new']){
        await page.goto(path);
        if(path==='/new')await page.getByRole('button',{name:'Save',exact:true}).click();
        const dialog=page.getByRole('dialog');
        await expect(dialog.getByRole('button',{name:'Continue with GitHub'})).toBeVisible();
        for(const [name,url] of [['Terms of Service','/terms'],['Privacy Policy','/privacy']]){
            await expect(dialog.getByRole('link',{name})).toHaveAttribute('href',url);
            await expect(dialog.getByRole('link',{name})).toHaveAttribute('target','_blank');
        }
    }
});

test('signed-out report prepares an email with the clean playground link and selected reason',async({page})=>{
    await page.goto('/p/SyntheticUnlistedV2#file=src%2Fmain.ts&line=2');
    await page.getByRole('button',{name:'Playground actions'}).click();
    await page.getByRole('menuitem',{name:'Report playground'}).click();
    const report=page.getByRole('dialog',{name:'Report playground'});
    await expect(report.getByText(/Reports are sent by email/)).toBeVisible();
    await expect(report.getByText(/info@pixiplayground\.com/)).toBeVisible();
    const expected=new URL('/p/SyntheticUnlistedV2',page.url()).href;
    await report.getByLabel('Reason for report').selectOption('Copyright infringement');
    const draft=new URL(await report.getByRole('link',{name:'Open email draft'}).getAttribute('href'));
    expect(draft.protocol).toBe('mailto:');
    expect(draft.pathname).toBe('info@pixiplayground.com');
    expect(draft.searchParams.get('body')).toContain('Playground URL: '+expected+'\r\nReason: Copyright infringement');
});

test('Discover submits search explicitly and excludes editor resources',async({page},info)=>{
    const resources=[];
    page.on('request',req=>resources.push(req.url()));
    await page.goto('/');
    await expect(page.getByRole('link',{name:'Synthetic · other owner',exact:false}).first()).toBeVisible();
    const search=page.getByRole('searchbox').or(page.getByPlaceholder(/search/i)).first();
    const requests=resources.filter(url=>url.includes('/api/v2/playgrounds')).length;
    await search.fill('Synthetic');
    await page.waitForTimeout(450);
    expect(resources.filter(url=>url.includes('/api/v2/playgrounds')).length).toBe(requests);
    await search.press('Enter');
    await expect.poll(()=>resources.some(url=>url.includes('q=Synthetic'))).toBe(true);
    expect(resources.filter(url=>/monaco|esbuild|\.wasm|\/packs\/pixi|compiler\.worker/i.test(url))).toEqual([]);
    await info.attach('discover',{body:await page.screenshot(),contentType:'image/png'});
});

test('two-file starter runs Pixi inside a scripts-only frame',async({page},info)=>{
    const writes=[];
    page.on('request',req=>{if(req.url().includes('/api/v2/') && req.method()!=='GET')writes.push(req.method());});
    await page.goto('/new');
    const frame=page.frameLocator('iframe[title="Playground preview"]');
    await expect(frame.locator('canvas').first()).toBeVisible({timeout:60000});
    await expect.poll(()=>page.evaluate(()=>performance.getEntriesByName('pixi:navigation-to-frame').length)).toBeGreaterThan(0);
    expect(await page.locator('iframe[title="Playground preview"]').getAttribute('sandbox')).toBe('allow-scripts');
    expect(writes).toEqual([]);
    await info.attach('editor',{body:await page.screenshot(),contentType:'image/png'});
});

test('signed-out legacy share resolves the exact slug and renders the saved playground',async({page})=>{
    await page.goto('/index.html#/edit/SyntheticUnlistedV2');
    await expect(page).toHaveURL(/\/p\/SyntheticUnlistedV2$/);
    await expect(page.frameLocator('iframe[title="Playground preview"]').locator('canvas').first()).toBeVisible({timeout:60000});
    await page.reload();
    await expect.poll(()=>page.evaluate(()=>performance.getEntriesByName('pixi:navigation-to-frame').length)).toBeGreaterThan(0);
});

test('creator heading clears the first playground image',async({page})=>{
    await page.route('**/api/v2/creators/spacing-fixture/playgrounds',r=>r.fulfill({json:{
        creator:{displayName:'Example creator'},items:[{id:'one',slug:'Example',title:'Drawing',tags:[],owner:{id:'spacing-fixture',displayName:'Example creator'}}],total:1
    }}));
    await page.goto('/u/spacing-fixture');
    const heading=page.getByRole('heading',{level:1});
    const image=page.locator('.gallery .art').first();
    await expect(image).toBeVisible();
    const [header,art]=await Promise.all([heading.boundingBox(),image.boundingBox()]);
    expect(art.y-(header.y+header.height)).toBeGreaterThanOrEqual(16);
});

test('the signed-in library header leaves space for Sign out',async({page})=>{
    const account={id:'layout-fixture',displayName:'Layout fixture'};
    await page.addInitScript(()=>localStorage.setItem('pixi.sessionExpected','1'));
    await page.route('**/environment.json',route=>route.fulfill({json:{authUrl:new URL('/fixture-auth',route.request().url()).href,mediaOrigin:null}}));
    await page.route('**/fixture-auth/**',route=>route.fulfill({json:{session:{token:'layout.fixture.only',expiresAt:'2099-01-01T00:00:00Z'},user:account}}));
    await page.route('**/api/v2/me/playgrounds',route=>route.fulfill({json:{account,usage:{projects:0,dbBytes:0,uploadBytes:0},
        limits:{projects:200,bytes:52428800,uploadBytes:52428800},items:[],total:0,nextCursor:null}}));
    await page.goto('/me');
    const button=page.getByRole('button',{name:'Sign out'});
    await expect(button).toBeVisible();
    const heading=await page.getByRole('heading',{name:'My playgrounds'}).boundingBox(),action=await button.boundingBox();
    expect(action.x>=heading.x+heading.width+12||action.y>=heading.y+heading.height+12).toBe(true);
    expect(action.x+action.width).toBeLessThanOrEqual(page.viewportSize().width);
});
