import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const server = spawn('python3',['-m','http.server','8953'],{cwd:process.env.HOME+'/workspace/company/opengame-fps3'});
await new Promise(r=>setTimeout(r,800));
const browser = await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell',args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const page = await browser.newPage({viewport:{width:1200,height:700}});
const errs=[]; page.on('pageerror',e=>errs.push(e.message));
for (const [name,url] of [
 ['extraction','/harness-modules.html?f=/public/assets/maps/extraction-outpost.glb'],
 ['sandbox','/harness-modules.html?f=/public/assets/maps/sandbox-island.glb&sky=0x87b5d6'],
 ['profile','/harness-modules.html?f=/public/assets/models/characters/soldier_tac.glb&r=3.4'],
]) {
  await page.goto('http://127.0.0.1:8953'+url,{waitUntil:'load',timeout:60000});
  await page.evaluate(()=>window.__ready).catch(e=>errs.push(name+':'+e.message));
  await page.waitForTimeout(2500);
  await page.screenshot({timeout:90000,path:`screenshots/modules/harness-${name}.png`});
  console.log(name,'done');
}
console.log('errors',errs);
await browser.close(); server.kill();
