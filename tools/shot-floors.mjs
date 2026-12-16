import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('screenshots/tarkov', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8993'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 2500));
const browser = await chromium.launch({
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 680 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://127.0.0.1:8993/harness-floors.html', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__ready, null, { timeout: 420000 }).catch(() => errors.push('timeout'));
console.log(JSON.stringify(await page.evaluate(() => ({ info: window.__towerInfo, floors: window.__floors })), null, 1));
const shots = process.env.SHOTS ? process.env.SHOTS.split(',') : ['1:aisle:floor2-office','2:aisle:floor3-dorm','3:aisle:floor4-warehouse','6:aisle:floor7-canteen','7:aisle:floor8-archive','1:room:floor2-officeroom','3:sign:floor4-sign'];
for (const s of shots) {
  const [f, mode, name] = s.split(':');
  const data = await page.evaluate(([f, mode]) => window.__shoot(+f, mode), [f, mode]);
  writeFileSync(`screenshots/tarkov/${name}.png`, Buffer.from(data.split(',')[1], 'base64'));
  console.log(name, 'done');
}
console.log('errors:', errors.slice(0, 8));
await browser.close(); server.kill();
