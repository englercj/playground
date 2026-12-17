import {PNG} from 'pngjs';
import {test,expect} from '@playwright/test';
import '../../web/browser-checks.mjs';
import {starterDocument} from '@pixi-playground/shared';

test('owners confirm forks from the menu and only see a link back to the parent',async({page})=>{
    const owner=await signedInFixture(page);
    const parent={id:'parent',slug:'Parent',title:'My artwork',document:starterDocument(),tags:[],visibility:'public',owner};
    await page.route('**/api/v2/playgrounds/Parent',route=>route.fulfill({json:parent}));
    await page.route('**/api/v2/playgrounds/*/lineage',route=>route.fulfill({json:{
        parent:route.request().url().includes('/Child/')?parent:null,children:[{slug:'Hidden',title:'Another fork'}]
    }}));
    await page.route('**/api/v2/playgrounds/Parent/forks',route=>{
        const body=route.request().postDataJSON();
        expect(body).not.toHaveProperty('tags');
        return route.fulfill({json:{slug:'Child',snapshot:{...parent,...body,slug:'Child'},published:true,feedPublished:true}});
    });
    await page.goto('/p/Parent');
    await expect(page.getByRole('button',{name:'Save',exact:true})).toBeEnabled();
    await expect(page.getByRole('button',{name:'Fork',exact:true})).toHaveCount(0);
    const menu=page.getByRole('button',{name:'Playground actions'});
    const details=page.getByRole('menuitem',{name:'Project details'});
    await menu.click();await details.click();
    await expect(page.getByLabel('Tags',{exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Network permissions'})).toHaveCount(0);
    await page.getByRole('button',{name:'Close dialog'}).click();
    await menu.click();await page.getByRole('menuitem',{name:'Fork'}).click();
    await expect(page.getByRole('dialog')).toContainText('new playground');
    await page.getByRole('button',{name:'Cancel'}).click();
    await expect(page).toHaveURL(/\/p\/Parent$/);
    await menu.click();await page.getByRole('menuitem',{name:'Fork'}).click();
    await page.getByRole('button',{name:'Fork playground'}).click();
    await expect(page).toHaveURL(/\/p\/Child$/);
    await menu.click();await details.click();
    await expect(page.getByRole('link',{name:'My artwork'})).toHaveAttribute('href','/p/Parent');
    await expect(page.getByText('Another fork')).toHaveCount(0);
});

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
        const dialog=page.getByRole('dialog',{name:'Sign in to Pixi Playground'});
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

test('a fixed canvas has no gallery thumbnail behind it, even while loading',async({page,baseURL})=>{
    const doc=starterDocument();
    doc.files[doc.entry]=`
        const canvas=document.createElement('canvas');
        canvas.width=640;
        canvas.height=240;
        document.body.append(canvas);
    `;
    const stillUrl=new URL('/saved-thumbnail.png',baseURL).href;
    let requests=0;
    await page.route(stillUrl,route=>{requests++;return route.abort();});
    await page.route('**/api/v2/playgrounds/FixedCanvas',route=>route.fulfill({json:{
        id:'fixed',slug:'FixedCanvas',title:'Fixed canvas',visibility:'public',owner:null,document:doc,stillUrl
    }}));
    const gate=Promise.withResolvers();
    await page.route('**/preview.html',async route=>{await gate.promise;await route.continue();});
    const box=page.locator('.stage-box');
    try{
        await page.goto('/p/FixedCanvas',{waitUntil:'domcontentloaded'});
        await expect(box.locator('iframe[title="Playground preview"]')).toBeVisible();
        await expect(box).toHaveCSS('background-image','none');
    }finally{gate.resolve();}
    await expect(box.frameLocator('iframe[title="Playground preview"]').locator('canvas')).toBeVisible();
    await expect(box).toHaveCSS('background-image','none');
    expect(requests).toBe(0);
});

test('sandbox permits secure WebSocket attempts and inline media',async({page})=>{
    const doc=starterDocument();
    doc.files[doc.entry]=`
        const result=document.body.appendChild(document.createElement('output'));
        document.addEventListener('securitypolicyviolation',e=>{ result.dataset.blocked=e.effectiveDirective; });
        const audio=new Audio();
        audio.onloadedmetadata=()=>{ result.dataset.audio='loaded'; };
        audio.preload='metadata';
        audio.src='data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
        // A reserved hostname fails after CSP allows the connection attempt.
        const socket=new WebSocket('wss://socket.invalid/ws');
        socket.onerror=()=>{ result.dataset.socket='attempted'; };
    `;
    await page.route('**/api/v2/playgrounds/MediaPolicy',r=>r.fulfill({json:{
        id:'media',slug:'MediaPolicy',title:'Media policy',visibility:'public',owner:null,document:doc
    }}));
    await page.goto('/p/MediaPolicy');
    const result=page.frameLocator('iframe[title="Playground preview"]').locator('output');
    await expect(result).toHaveAttribute('data-audio','loaded');
    await expect(result).toHaveAttribute('data-socket','attempted');
    await expect(result).not.toHaveAttribute('data-blocked',/.+/);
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

async function signedInFixture(page,dbBytes=0,items=[],signedIn=true){
    const account={id:'layout-fixture',displayName:'Layout fixture'};
    if(signedIn)await page.addInitScript(()=>{
        if(!sessionStorage.getItem('fixtureStarted')){
            sessionStorage.setItem('fixtureStarted','1');localStorage.setItem('pixi.sessionExpected','1');
        }
    });
    await page.route('**/environment.json',route=>route.fulfill({json:{authUrl:new URL('/fixture-auth',route.request().url()).href,mediaOrigin:null}}));
    await page.route('**/fixture-auth/**',route=>route.fulfill({json:{session:{token:'layout.fixture.only',expiresAt:'2099-01-01T00:00:00Z'},user:account}}));
    await page.route('**/api/v2/me/playgrounds',route=>route.fulfill({json:{account,usage:{projects:items.length,dbBytes,uploadBytes:0},
        limits:{projects:200,bytes:52428800,uploadBytes:5242880},items,total:items.length,nextCursor:null}}));
    return account;
}
test('gallery hover and saved still fit the full primary canvas without distortion',async({page},info)=>{
    const owner=await signedInFixture(page);
    const doc=starterDocument();
    doc.files[doc.entry]=`
        import {Application,Graphics} from 'pixi.js';
        const app=new Application();
        await app.init({width:800,height:800,background:0x0077ff});
        document.body.append(app.canvas,document.createElement('canvas'));
        app.stage.addChild(new Graphics().rect(0,0,800,100).fill(0xff0000).rect(0,700,800,100).fill(0x00ff00));
    `;
    const item={slug:'CanvasFit',id:'fit',title:'Canvas fit',owner,visibility:'public',createdAt:'2026-01-24T12:00:00Z',document:doc};
    let still;
    await page.route('**/api/v2/playgrounds/CanvasFit',r=>{
        if(r.request().method()==='GET')return r.fulfill({json:item});
        still=r.request().postDataJSON().still;
        return r.fulfill({json:{slug:item.slug,snapshot:item,published:true,feedPublished:true}});
    });
    await page.goto('/p/CanvasFit');
    await page.waitForFunction(()=>performance.getEntriesByName('pixi:navigation-to-frame').length>0);
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await expect.poll(()=>!!still).toBe(true);
    const pixels=PNG.sync.read(Buffer.from(still.split(',')[1],'base64'));
    expect([pixels.width,pixels.height]).toEqual([640,360]);
    function checkFit(img){
        const sample=(x,y)=>img.data.readUInt32BE(4*(Math.floor(y*img.height)*img.width+Math.floor(x*img.width)))>>>8;
        // A square inside a 16:9 tile spans 21.875% to 78.125% horizontally.
        expect(sample(.19,.5)).toBe(0x17181c);
        expect(sample(.25,.5)).toBe(0x0077ff);
        expect(sample(.75,.5)).toBe(0x0077ff);
        expect(sample(.81,.5)).toBe(0x17181c);
        expect(sample(.5,.05)).toBe(0xff0000);
        expect(sample(.5,.95)).toBe(0x00ff00);
    }
    checkFit(pixels);
    if(info.project.use.hasTouch)return;
    await page.route('**/api/v2/playgrounds',r=>r.fulfill({json:{items:[item],total:1}}));
    await page.goto('/');
    const art=page.locator('.art');
    await art.hover();
    await expect(art.locator('.playing')).toHaveCount(1);
    await expect(art.frameLocator('iframe[title="Playground preview"]').locator('canvas:visible')).toHaveCount(1);
    checkFit(PNG.sync.read(await art.screenshot()));
    await page.setViewportSize({width:1100,height:800});
    await art.hover();
    await expect(art.locator('.playing')).toHaveCount(1);
    checkFit(PNG.sync.read(await art.screenshot()));
});
test('responsive saves and hover previews start wide without resizing the editor',async({page},info)=>{
    const owner=await signedInFixture(page);
    const doc=starterDocument();
    doc.files[doc.entry]=`
        import {Application} from 'pixi.js';
        const app=new Application();
        const wide=innerWidth===1280&&innerHeight===720;
        await app.init({width:innerWidth,height:innerHeight,background:wide?0x00ff00:0xff0000});
        document.body.append(app.canvas);
    `;
    const item={slug:'Wide',id:'wide',title:'Wide',owner,visibility:'public',createdAt:'2026-01-24T12:00:00Z',document:doc};
    let still;
    await page.route('**/api/v2/playgrounds/Wide',r=>{
        if(r.request().method()==='GET')return r.fulfill({json:item});
        still=r.request().postDataJSON().still;
        return r.fulfill({json:{slug:item.slug,snapshot:item,published:true,feedPublished:true}});
    });
    await page.goto('/p/Wide');
    await page.waitForFunction(()=>performance.getEntriesByName('pixi:navigation-to-frame').length>0);
    const live=page.frameLocator('iframe[title="Playground preview"]').locator('canvas');
    const canvas=await live.elementHandle();
    await page.getByRole('button',{name:'Save',exact:true}).click();
    await expect.poll(()=>!!still,{timeout:8000}).toBe(true);
    expect(await canvas.evaluate(c=>c.isConnected)).toBe(true);
    await expect(page.locator('iframe[title="Thumbnail preview"]')).toHaveCount(0);
    function checkWide(img){
        for(const x of [4,img.width-5]){
            expect(img.data.readUInt32BE(4*(Math.floor(img.height/2)*img.width+x))>>>8).toBe(0x00ff00);
        }
    }
    checkWide(PNG.sync.read(Buffer.from(still.split(',')[1],'base64')));
    if(info.project.use.hasTouch)return;
    await page.route('**/api/v2/playgrounds',r=>r.fulfill({json:{items:[item],total:1}}));
    await page.goto('/');
    const art=page.locator('.art');
    await art.hover();
    await expect(art.locator('.playing')).toHaveCount(1);
    checkWide(PNG.sync.read(await art.screenshot()));
});
test('owners discard local changes using their saved copy without a write',async({page})=>{
    const owner=await signedInFixture(page);
    const snapshot={slug:'RestoreOwner',title:'Owned',visibility:'unlisted',owner,document:starterDocument()};
    const reads=[];
    await page.route('**/api/v2/**/RestoreOwner',r=>{
        const req=r.request();
        reads.push([req.method(),new URL(req.url()).pathname,!!req.headers().authorization]);
        return r.fulfill({json:snapshot});
    });
    await page.goto('/p/RestoreOwner?owner=1');
    await expect(page.getByRole('button',{name:'Save',exact:true})).toBeEnabled();
    const live=page.getByRole('button',{name:'Live',exact:true});
    await live.click();
    await expect(live).toHaveAttribute('aria-pressed','false');
    await page.getByRole('button',{name:'Playground actions'}).click();
    await page.getByRole('menuitem',{name:'Discard local changes'}).click();
    await page.getByRole('button',{name:'Discard changes'}).click();
    await expect(live).toHaveAttribute('aria-pressed','true');
    expect(reads).toEqual(Array(2).fill(['GET','/api/v2/me/playgrounds/RestoreOwner',true]));
});
test('sign out replaces My playgrounds with Discover without a new login prompt',async({page})=>{
    await signedInFixture(page);
    await page.route('**/fixture-auth/sign-out',r=>r.fulfill({json:{success:true}}));
    await page.goto('/me');
    await page.getByRole('button',{name:'Sign out'}).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading',{name:'Recent playgrounds'})).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(()=>localStorage.getItem('pixi.sessionExpected'))).toBeNull();
});

test('a signed-in user claims directly after confirming on Discover',async({page})=>{
    const account=await signedInFixture(page);
    const item={id:'claim',slug:'ClaimDirect',title:'Direct claim',visibility:'public',owner:null,document:starterDocument()};
    let claims=0;
    await page.route('**/api/v2/playgrounds',r=>r.fulfill({json:{items:[item],total:1,nextCursor:null}}));
    await page.route('**/api/v2/playgrounds/ClaimDirect',r=>r.fulfill({json:item}));
    await page.route('**/api/v2/playgrounds/ClaimDirect/claim',r=>{
        claims++;item.owner=account;
        return r.fulfill({json:{snapshot:item,slug:item.slug,published:true,feedPublished:true}});
    });
    await page.goto('/');
    await page.getByRole('button',{name:'Unclaimed'}).click();
    await page.getByRole('button',{name:'Claim playground'}).click();
    await expect(page.getByRole('link',{name:account.displayName})).toBeVisible();
    await expect(page).toHaveURL(/\/p\/ClaimDirect$/);
    expect(claims).toBe(1);
});

test('returning to the account prompt after a failed login allows retry',async({page})=>{
    await signedInFixture(page,0,[],false);
    await page.route('**/fixture-auth/sign-in/social',route=>route.fulfill({status:400,json:{message:'Try again.'}}));
    await page.goto('/new');
    await page.getByRole('button',{name:'Playground actions'}).click();
    await page.getByRole('menuitem',{name:'Sign in'}).click();
    const dialog=page.getByRole('dialog',{name:'Sign in to Pixi Playground'});
    const start=dialog.getByRole('button',{name:'Continue with GitHub'});
    await start.click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(start).toBeEnabled();
    expect(await page.evaluate(()=>sessionStorage.getItem('pixi.authAction'))).toBeNull();
});

for(const source of ['Discover','editor']){
    test(source+' confirms a claim before sign-in and resumes it once after GitHub',async({page})=>{
        const account=await signedInFixture(page,0,[],false);
        const item={id:'claim',slug:'ClaimTest',title:'Test artwork',visibility:'public',owner:null,document:starterDocument()};
        let starts=0,claims=0;
        await page.route('**/api/v2/playgrounds',r=>r.fulfill({json:{items:[item],total:1,nextCursor:null}}));
        await page.route('**/api/v2/playgrounds/ClaimTest',r=>r.fulfill({json:item}));
        await page.route('**/api/v2/playgrounds/ClaimTest/claim',r=>{
            claims++;
            expect(r.request().method()).toBe('POST');
            expect(r.request().headers().authorization).toBe('Bearer layout.fixture.only');
            item.owner=account;
            return r.fulfill({json:{snapshot:item,slug:item.slug,published:true,feedPublished:true}});
        });
        await page.route('**/fixture-auth/sign-in/social',r=>{
            starts++;
            const {provider,callbackURL}=r.request().postDataJSON();
            expect(provider).toBe('github');
            expect(new URL(callbackURL).searchParams.get('auth_return')).toBe('1');
            return r.fulfill({json:{url:callbackURL,redirect:true}});
        });
        await page.goto(source==='Discover'?'/':'/p/ClaimTest');
        const byline=page.getByRole('button',{name:'Unclaimed',exact:true});
        const claim=page.getByRole('dialog',{name:'Claim playground'});
        const signIn=page.getByRole('dialog',{name:'Sign in to Pixi Playground'});
        await byline.click();
        await expect(claim).toContainText('Test artwork');
        await claim.getByRole('button',{name:'Cancel'}).click();
        await byline.click();
        await claim.getByRole('button',{name:'Claim playground'}).click();
        await expect(signIn).toContainText('Sign in to claim this playground.');
        await signIn.getByRole('button',{name:'Close dialog'}).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        expect([starts,claims]).toEqual([0,0]);
        await byline.click();
        await claim.getByRole('button',{name:'Claim playground'}).click();
        await signIn.getByRole('button',{name:'Continue with GitHub'}).click();
        await expect(page.getByRole('link',{name:account.displayName})).toBeVisible();
        await expect(page).toHaveURL(/\/p\/ClaimTest$/);
        await page.reload();
        await expect(page.getByRole('link',{name:account.displayName})).toBeVisible();
        expect([starts,claims]).toEqual([1,1]);
    });
}

test('one-step uploads check limits, show progress, copy the URL and confirm removal',async({page,context},info)=>{
    await context.grantPermissions(['clipboard-read','clipboard-write']);
    const owner=await signedInFixture(page,52428800-100);
    const snapshot={slug:'UploadOwner',title:'My files',document:starterDocument(),visibility:'public',owner};
    const path='assets/data.json',url='https://media.example.org/test.json';
    const finish=Promise.withResolvers();
    let posts=0,deletes=0;
    await page.route('**/api/v2/playgrounds/UploadOwner',route=>route.fulfill({json:snapshot}));
    await page.route('**/api/v2/playgrounds/UploadOwner/lineage',route=>route.fulfill({json:{parent:null}}));
    await page.route('**/api/v2/playgrounds/UploadOwner/attachments**',async route=>{
        const request=route.request();
        expect(new URL(request.url()).searchParams.get('path')).toBe(path);
        expect(request.headers().authorization).toBe('Bearer layout.fixture.only');
        if(request.method()==='POST'){
            posts++;
            expect(request.postData()).toBe('{}');
            await finish.promise;
            snapshot.document.assets[path]={id:'upload',mime:'application/json',digest:'a'.repeat(64),url};
        }else{
            expect(request.method()).toBe('DELETE');
            deletes++;
            delete snapshot.document.assets[path];
        }
        return route.fulfill({json:{snapshot,published:true,feedPublished:true}});
    });
    await page.goto('/p/UploadOwner');
    await expect(page.getByRole('button',{name:'Save',exact:true})).toBeEnabled();
    if(info.project.use.hasTouch)await page.getByRole('button',{name:'Files',exact:true}).click();
    const uploads=page.getByRole('button',{name:'Uploads',exact:true});
    await uploads.click();
    async function select(buffer){
        const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Upload',exact:true}).click()]);
        await chooser.setFiles({name:'data.json',mimeType:'application/json',buffer});
    }
    await expect(page.locator('input[type=file]')).toHaveAttribute('accept',/\.ktx2/);
    await page.getByText('Supported formats',{exact:false}).click();
    await expect(page.locator('dialog details')).toContainText('.woff2');
    await select(Buffer.alloc(5242881));
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('5 MiB');
    await select(Buffer.alloc(101));
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('storage quota');
    expect(posts).toBe(0);
    await select(Buffer.from('{}'));
    await expect(page.getByRole('progressbar',{name:'Uploading '+path})).toBeVisible();
    finish.resolve();
    const copy=page.getByRole('button',{name:'Copy '+path+' URL'});
    await copy.click();
    await expect(copy).toHaveText('Copied');
    await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe(url);
    await page.getByRole('button',{name:'Close dialog'}).click();
    await expect(page.getByRole('button',{name:'Actions for assets',exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'Actions for '+path}).click();
    await expect(page.getByRole('menuitem',{name:'Rename'})).toHaveCount(0);
    await page.evaluate(()=>navigator.clipboard.writeText(''));
    await page.getByRole('menuitem',{name:'Copy URL'}).click();
    await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe(url);
    await uploads.click();
    const remove=page.getByRole('button',{name:'Remove '+path});
    await remove.click();
    await expect(page.getByRole('dialog')).toContainText('cannot be undone');
    await page.getByRole('button',{name:'Cancel'}).click();
    expect(deletes).toBe(0);
    await remove.click();
    await page.getByRole('button',{name:'Remove',exact:true}).click();
    await expect(page.getByRole('dialog',{name:'Uploads'})).toBeVisible();
    await expect(remove).toHaveCount(0);
    expect([posts,deletes]).toEqual([1,1]);
    await select(Buffer.from('{}'));await expect(remove).toBeVisible();
    await page.getByRole('button',{name:'Close dialog'}).click();
    const actions=page.getByRole('button',{name:'Actions for '+path});
    await actions.click();await page.getByRole('menuitem',{name:'Delete'}).click();
    await expect(page.getByRole('dialog',{name:/Remove .*data.json/})).toContainText('cannot be undone');
    await page.getByRole('button',{name:'Cancel'}).click();
    expect(deletes).toBe(1);
    await actions.click();await page.getByRole('menuitem',{name:'Delete'}).click();
    await page.getByRole('button',{name:'Remove',exact:true}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(actions).toHaveCount(0);
    await uploads.click();await expect(remove).toHaveCount(0);
    expect([posts,deletes]).toEqual([2,2]);
});

test('My playgrounds shows storage and sorts by exact bytes while filtering',async({page})=>{
    const items=[['Tiny',620],['Orbit',8192],['Orbit II',8193],['Atlas',1572864]].map(([title,storageBytes],i)=>({
        id:String(i),slug:'Example'+i,title,storageBytes,visibility:i?'unlisted':'public',updatedAt:'2026-03-0'+(4-i)+'T12:00:00Z'
    }));
    await signedInFixture(page,items.reduce((n,item)=>n+item.storageBytes,0),items);
    await page.goto('/me');
    const titles=page.locator('.library-row h2'),sizes=page.locator('.library-size');
    await expect(titles).toHaveText(['Tiny','Orbit','Orbit II','Atlas']);
    await expect(sizes).toHaveText(['620 B','8.0 KiB','8.0 KiB','1.50 MiB']);
    const sort=page.getByRole('combobox',{name:'Sort playgrounds'});
    await sort.selectOption({label:'Largest first'});
    await expect(titles).toHaveText(['Atlas','Orbit II','Orbit','Tiny']);
    await expect(sizes.first()).toBeVisible();
    expect(await page.locator('body').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
    await page.getByRole('searchbox').fill('orbit');
    await expect(titles).toHaveText(['Orbit II','Orbit']);
    await sort.selectOption('title');
    await expect(titles).toHaveText(['Orbit','Orbit II']);
});

test('the signed-in library header leaves space for Sign out',async({page})=>{
    const account=await signedInFixture(page);
    await page.route('**/api/v2/me/profile',route=>{
        expect(route.request().method()).toBe('PATCH');
        account.displayName=route.request().postDataJSON().displayName;
        return route.fulfill({json:{account,published:true,feedPublished:true}});
    });
    await page.goto('/me');
    const button=page.getByRole('button',{name:'Sign out'});
    await expect(button).toBeVisible();
    const heading=await page.getByRole('heading',{name:'My playgrounds'}).boundingBox(),action=await button.boundingBox();
    expect(action.x>=heading.x+heading.width+12||action.y>=heading.y+heading.height+12).toBe(true);
    expect(action.x+action.width).toBeLessThanOrEqual(page.viewportSize().width);
    await page.getByRole('button',{name:'Edit display name'}).click();
    const name=page.getByRole('textbox',{name:'Display name'});
    await expect(name).toBeFocused();
    await name.fill('New author');
    await page.getByRole('button',{name:'Save display name'}).click();
    await expect(page.getByText('New author')).toBeVisible();
    await page.reload();
    await expect(page.getByText('New author')).toBeVisible();
});
