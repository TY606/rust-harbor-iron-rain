import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('screenshots/tarkov', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8987'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 2500));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 750 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
for (const v of (process.env.VIEWS||'overview').split(',')) {
  await page.goto('http://127.0.0.1:8987/harness-tarkov.html?v=' + v, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__ready, null, { timeout: 90000 }).catch(() => errors.push(v + ' timeout'));
  await page.waitForTimeout(1200);
  await page.screenshot({ timeout: 240000, path: `screenshots/tarkov/${v}.png` });
  console.log(v, 'done');
}
console.log('errors:', errors);
await browser.close(); server.kill();
