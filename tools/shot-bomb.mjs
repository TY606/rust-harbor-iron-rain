import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('screenshots/bomb-v1', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8919', '--directory', 'dist'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
await page.goto('http://localhost:8919/', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menu.on', { timeout: 180000 }).catch(() => errors.push('menu timeout'));
await page.waitForTimeout(3000);
await page.screenshot({ timeout: 120000, path: 'screenshots/bomb-v1/01-menu.png' });
console.log('menu shot');

const started = await page.evaluate(async () => {
  const g = window.__game;
  if (!g) return 'no game';
  g.menu?.el?.classList.remove('on');
  await g.startMatch('bomb');
  g.paused = false;
  return 'started mode=' + g.mode.key + ' bots=' + g.bots.length
    + ' atk=' + g.bots.filter(b => b.team === 0).length
    + ' def=' + g.bots.filter(b => b.team === 1).length
    + ' phase=' + g.mode.bomb.phase + ' round=' + g.mode.bomb.round;
}).catch(e => 'start error: ' + e.message);
console.log(started);
await page.waitForTimeout(5000);
await page.screenshot({ timeout: 120000, path: 'screenshots/bomb-v1/02-bomb-spawn.png' });

// Skybridge high ground view: stand on deck looking west over the road.
await page.evaluate(() => {
  const g = window.__game;
  g.player.position.set(24, 4.4, 4);
  g.player.yaw = Math.PI / 2; // face -x
  g.player.pitch = -0.12;
});
await page.waitForTimeout(2500);
await page.screenshot({ timeout: 120000, path: 'screenshots/bomb-v1/03-skybridge.png' });

// Knife equipped.
await page.evaluate(() => {
  const g = window.__game;
  g.player.position.set(0, 0, 4);
  g.player.yaw = -Math.PI / 2;
  g.player.pitch = 0;
  g.knifeEquipped = true;
  g.knifeView.equip(true);
});
await page.waitForTimeout(1800);
await page.screenshot({ timeout: 120000, path: 'screenshots/bomb-v1/04-knife.png' });

// Smoke burst in front + flash check + plant simulation.
const sim = await page.evaluate(() => {
  const g = window.__game;
  g.knifeEquipped = false; g.knifeView.equip(false);
  g._smokeBurst(g.player.position.clone().add(new (g.player.position.constructor)(6, 0.5, 0)), g.player);
  const smoke = g.smokeZones.length;
  const blocks = g.smokeBlocks(g.player.position.clone(), g.player.position.clone().add(new (g.player.position.constructor)(12, 1, 0)));
  // Force live phase and plant at A to verify round flow.
  const bomb = g.mode.bomb;
  bomb.phase = 'live'; bomb.timer = 90;
  bomb._plant(bomb.sites[0], true);
  return { smoke, blocks, phase: bomb.phase, bombTimer: Math.round(bomb.bombTimer) };
}).catch(e => 'sim error: ' + e.message);
console.log('sim', JSON.stringify(sim));
await page.waitForTimeout(2500);
await page.screenshot({ timeout: 120000, path: 'screenshots/bomb-v1/05-smoke.png' });

const state = await page.evaluate(() => {
  const g = window.__game;
  return { mode: g.mode.key, score: g.mode.score, phase: g.mode.bomb.phase,
    objective: document.getElementById('bombObjective')?.textContent,
    throwables: g.throwables, aliveAtk: g.mode.bomb.aliveCount(0), aliveDef: g.mode.bomb.aliveCount(1) };
});
console.log(JSON.stringify(state));
console.log('ERRORS:', errors.slice(0, 10).join('\n') || 'none');
await browser.close();
server.kill();
