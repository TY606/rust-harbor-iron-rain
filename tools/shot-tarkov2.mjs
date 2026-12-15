import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('screenshots/tarkov', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8973'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 900));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
for (const v of (process.env.VIEWS||'overview').split(',')) {
  await page.goto('http://127.0.0.1:8973/harness-tarkov.html?v=' + v, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__ready, null, { timeout: 90000 }).catch(() => errors.push(v + ' timeout'));
  await page.waitForTimeout(2500);
  await page.screenshot({ timeout: 90000, path: `screenshots/tarkov/${v}.png` });
  console.log(v, 'done');
}
console.log('errors:', errors);
await browser.close(); server.kill();
