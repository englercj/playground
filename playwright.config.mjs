import {defineConfig,devices} from '@playwright/test';
const baseURL=process.env.SMOKE_ORIGIN || 'http://127.0.0.1:4173';
export default defineConfig({
    testDir:'./tests/browser',timeout:90000,expect:{timeout:15000},workers:1,retries:0,
    reporter:[['list'],['json',{outputFile:'test-results/browser.json'}]],
    use:{baseURL,launchOptions:{channel:process.env.PLAYWRIGHT_CHANNEL || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']},screenshot:'only-on-failure'},
    projects:[{name:'desktop',use:{viewport:{width:1440,height:900}}},{name:'phone-viewport',use:{...devices['Pixel 7'],defaultBrowserType:'chromium'}}],
    webServer:process.env.SMOKE_ORIGIN?undefined:{command:'node scripts/local.mjs',url:baseURL+'/environment.json',reuseExistingServer:!process.env.CI,timeout:60000}
});
