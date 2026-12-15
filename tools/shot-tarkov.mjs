import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('screenshots/tarkov', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8953', '--directory', 'dist'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 1000));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox','--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
await page.goto('http://localhost:8953/', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menu.on', { timeout: 180000 }).catch(() => errors.push('menu timeout'));
await page.waitForTimeout(1500);
await page.evaluate(() => document.querySelector('[data-module="extraction"]').click());
await page.waitForTimeout(12000);
await page.screenshot({ timeout: 120000, path: 'screenshots/tarkov/01-bigmap-overview.png' });
// zoom in via wheel on canvas for ground-level detail
const box = await page.evaluate(() => { const r = document.querySelector('#mapCanvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await page.mouse.move(box.x, box.y);
for (let i = 0; i < 14; i++) { await page.mouse.wheel(0, -600); await page.waitForTimeout(250); }
await page.waitForTimeout(2500);
await page.screenshot({ timeout: 120000, path: 'screenshots/tarkov/02-bigmap-zoom.png' });
console.log('errors:', errors);
await browser.close(); server.kill();
