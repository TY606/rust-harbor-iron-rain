import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const root = process.env.HOME + '/workspace/company/opengame-fps3';
mkdirSync(root + '/screenshots/weapons', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8951', '--directory', root]);
await new Promise(r => setTimeout(r, 1000));
const browser = await chromium.launch({
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--no-proxy-server'],
});
for (const view of ['side', 'fp']) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('ERR', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('CON', m.text()); });
  await page.goto(`http://127.0.0.1:8951/harness-weapons.html?view=${view}`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__ready, { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${root}/screenshots/weapons/extra-${view}.png` });
  console.log('shot', view);
  await page.close();
}
await browser.close(); server.kill();
