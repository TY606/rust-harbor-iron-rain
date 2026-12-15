import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const server = spawn('python3', ['-m','http.server','8941','--directory','dist'], {cwd: process.cwd()});
await new Promise(r=>setTimeout(r,1000));
const browser = await chromium.launch({executablePath: process.env.HOME+'/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const page = await browser.newPage({viewport:{width:1440,height:900}});
const errors=[]; page.on('pageerror',e=>errors.push(e.message));
await page.goto('http://localhost:8941/',{waitUntil:'load',timeout:60000});
await page.waitForSelector('#menu.on',{timeout:180000}).catch(()=>errors.push('menu timeout'));
await page.waitForTimeout(2000);
await page.screenshot({timeout:120000,path:'screenshots/modules/01-arena.png'});
for (const [mod, wait] of [['extraction',9000],['sandbox',9000],['profile',9000]]) {
  await page.evaluate((m)=>document.querySelector('[data-module="'+m+'"]').click(), mod);
  await page.waitForTimeout(wait);
  await page.screenshot({timeout:120000,path:`screenshots/modules/02-${mod}.png`});
}
await page.evaluate(()=>document.querySelector('[data-module="arena"]').click()); await page.waitForTimeout(800);
await page.screenshot({timeout:120000,path:'screenshots/modules/03-arena-back.png'});
console.log('errors:', errors);
await browser.close(); server.kill();
