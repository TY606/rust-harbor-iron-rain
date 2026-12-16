import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const server = spawn('python3', ['-m', 'http.server', '8992'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 2000));
const browser = await chromium.launch({
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--no-proxy-server'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
await page.goto('http://127.0.0.1:8992/harness-walk.html', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForFunction(() => window.__ready, null, { timeout: 420000 }).catch(() => errors.push('timeout'));
console.log(JSON.stringify(await page.evaluate(() => window.__result), null, 1));
console.log('errors:', errors.slice(0, 8));
await browser.close(); server.kill();
