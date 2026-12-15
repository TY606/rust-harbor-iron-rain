import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const server = spawn('python3', ['-m', 'http.server', '8917', '--directory', 'dist'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
await page.goto('http://localhost:8917/', { waitUntil: 'load', timeout: 60000 });
// Wait for menu
await page.waitForSelector('#menu.on', { timeout: 180000 }).catch(() => errors.push('menu timeout'));
await page.waitForTimeout(3000);
await page.screenshot({ timeout: 120000, path: 'screenshots/clarity-v2/01-menu.png' });
console.log('menu shot, title:', await page.title());
// Start Harbor Operation via game API (pointer lock unavailable headless; drive directly)
const started = await page.evaluate(async () => {
  const g = window.__game;
  if (!g) return 'no game';
  g.menu?.el?.classList.remove('on');
  await g.startMatch('harbor');
  g.paused = false;
  return 'started mode=' + g.mode.key + ' bots=' + g.bots.length;
}).catch(e => 'start error: ' + e.message);
console.log(started);
await page.waitForTimeout(6000);
await page.screenshot({ timeout: 120000, path: 'screenshots/clarity-v2/02-spawn.png' });
// Teleport near relay B and look at it; force tutorial/objective visible
await page.evaluate(() => {
  const g = window.__game;
  g.player.position.set(-6, 0, 12);
  g.player.yaw = -Math.PI / 2; // face +x toward relay B at (0,12)? forward=(-sin,-cos)
  g.player.yaw = Math.atan2(-(0 - -6), -(12 - 12));
});
await page.waitForTimeout(2500);
await page.screenshot({ timeout: 120000, path: 'screenshots/clarity-v2/03-relay.png' });
// Extraction / ship view
await page.evaluate(() => {
  const g = window.__game;
  const h = g.mode.harbor;
  g.mode.harbor?.relays.forEach(r => { if (!r.cut) h._cut(r); });
  g.player.position.set(40, 0, 40);
  g.player.yaw = Math.atan2(-(50 - 40), -(48 - 40));
});
await page.waitForTimeout(2500);
await page.screenshot({ timeout: 120000, path: 'screenshots/clarity-v2/04-extraction.png' });
const state = await page.evaluate(() => {
  const g = window.__game, h = g.mode.harbor;
  return { mode: g.mode.key, stage: h?.stage, score: g.mode.score, bots: g.bots.length,
    enemyDiff: g.bots.filter(b => b.team === 1).map(b => b.diffKey),
    objective: document.getElementById('harborObjective')?.textContent };
});
console.log(JSON.stringify(state));
console.log('ERRORS:', errors.slice(0, 10).join('\n') || 'none');
await browser.close();
server.kill();
