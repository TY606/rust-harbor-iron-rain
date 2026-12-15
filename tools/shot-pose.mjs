import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('screenshots/pose-hd', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8923', '--directory', 'dist'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox','--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
await page.addInitScript(() => localStorage.setItem('rustharbor.settings', JSON.stringify({quality:0, renderScale:0.6, botCount:1, qualityAuto:false, upscaling:'performance'})));
await page.goto('http://localhost:8923/', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menu.on', { timeout: 180000 }).catch(() => errors.push('menu timeout'));
await page.waitForTimeout(2000);
const started = await page.evaluate(async () => {
  const g = window.__game;
  if (!g) return 'no game';
  g.menu?.el?.classList.remove('on');
  await g.startMatch('range');
  g.paused = false;
  return 'started ' + g.mode.key;
}).catch(e => 'start error: ' + e.message);
console.log(started);
await page.waitForTimeout(4000);

// Bright open spot, level view.
await page.evaluate(() => {
  const g = window.__game;
  g.player.position.set(0, 0, 10);
  g.player.yaw = Math.PI;
  g.player.pitch = -0.02;
});
await page.waitForTimeout(1500);
await page.screenshot({ timeout: 120000, path: 'screenshots/pose-hd/01-gun.png' });

// Knife equipped, idle rest pose.
await page.evaluate(() => {
  const g = window.__game;
  g.knifeEquipped = true;
  g.knifeView.equip(true);
  if (g.viewmodel.rig) g.viewmodel.rig.root.visible = false;
});
await page.waitForTimeout(2000);
await page.screenshot({ timeout: 120000, path: 'screenshots/pose-hd/02-knife-idle.png' });

// Knife slash mid-swing.
await page.evaluate(() => { window.__game.knifeView.swing(false); });
await page.waitForTimeout(350);
await page.screenshot({ timeout: 120000, path: 'screenshots/pose-hd/03-knife-slash.png' });

// Grenade cooking hold (pin pulled, low natural hold).
await page.evaluate(() => {
  const g = window.__game;
  g.knifeEquipped = false; g.knifeView.equip(false);
  if (g.viewmodel.rig) g.viewmodel.rig.root.visible = true;
  window.__cookHold = setInterval(() => { g.cook = 0.4; }, 40);
});
await page.waitForTimeout(2500);
await page.screenshot({ timeout: 120000, path: 'screenshots/pose-hd/04-grenade-cook.png' });
await page.evaluate(() => { clearInterval(window.__cookHold); window.__game.cook = null; });
console.log('ERRORS:', errors.slice(0, 10).join('\n') || 'none');
await browser.close();
server.kill();
