import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('screenshots/bombfix', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8941', '--directory', 'dist'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 1000));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
await page.addInitScript(() => localStorage.setItem('rustharbor.settings', JSON.stringify({ quality: 0, renderScale: 0.6, botCount: 9, qualityAuto: false, upscaling: 'performance' })));
await page.goto('http://127.0.0.1:8941/', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menu.on', { timeout: 180000 }).catch(() => errors.push('menu timeout'));
await page.waitForTimeout(2000);
console.log(await page.evaluate(async () => {
  const g = window.__game; if (!g) return 'no game';
  g.menu?.el?.classList.remove('on');
  await g.startMatch('bomb'); g.paused = false;
  return 'mode=' + g.mode.key + ' bots=' + g.bots.length + ' phase=' + g.mode.bomb.phase;
}).catch(e => 'start error: ' + e.message));
await page.waitForTimeout(3500);
async function shot(name, x, y, z, yaw, pitch = -0.05, wait = 1800) {
  await page.evaluate(([x, y, z, yaw, pitch]) => {
    const g = window.__game;
    g.player.position.set(x, y, z); g.player.yaw = yaw; g.player.pitch = pitch;
    if (g.player.velocity) g.player.velocity.set(0, 0, 0);
  }, [x, y, z, yaw, pitch]);
  await page.waitForTimeout(wait);
  await page.screenshot({ timeout: 120000, path: 'screenshots/bombfix/' + name });
  console.log('shot', name);
}
// T spawn looking east at gates; mid skybridge; A site; B warehouse
// trimmed
//await shot('02-mid-skybridge.png', -16, 1.7, 0, -Math.PI / 2, 0.08);
// trimmed
//await shot('04-b-site.png', 22, 1.7, 28, -Math.PI / 2, 0.02);
// Plant bomb at A, close-up
await page.evaluate(() => {
  const g = window.__game, b = g.mode.bomb;
  b.phase = 'live'; b._plant(b.sites[0], true);
});
//await shot('05-bomb-planted.png', 31.2, 1.0, -23.4, -0.63, -0.38, 1500);
// Detonation mega explosion viewed from 14m
await page.evaluate(() => {
  const g = window.__game;
  g.player.position.set(40.5, 3.7, -35); g.player.yaw = 2.45; g.player.pitch = -0.12;
  g.mode.bomb.bombTimer = 0.01;
});
await page.waitForTimeout(700);
// explosion trimmed
console.log('shot 06-explosion');
// Grenade cook hold
await page.evaluate(() => {
  const g = window.__game;
  g.player.position.set(0, 1.7, 10); g.player.yaw = Math.PI; g.player.pitch = -0.02;
  g.input.down.add('KeyG'); g.cook = 0.4; g.throwables.frag = 2;
});
await page.waitForTimeout(2500);
await page.screenshot({ timeout: 120000, path: 'screenshots/bombfix/07-grenade-cook.png' });
console.log('shot 07-grenade');
console.log('NADEDBG', await page.evaluate(() => { const g = window.__game, vm = g.viewmodel;
  return JSON.stringify({ phase: vm.throwPhase, u: vm.throwU, k: vm.throwK, cook: g.cook,
    nadePos: vm.nade?.position.toArray(), nadeVis: vm.nade?.visible, target: vm._throwTarget?.toArray() }); }));
await page.evaluate(() => { window.__game.input.down.delete('KeyG'); window.__game.cook = null; });
console.log('ERRORS:', errors.slice(0, 10).join('\n') || 'none');
await browser.close(); server.kill();
