import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('screenshots/weapons', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8953', '--directory', 'dist'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--no-proxy-server'] });
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
await page.addInitScript(() => localStorage.setItem('rustharbor.settings', JSON.stringify({ quality: 0, renderScale: 0.6, botCount: 1, qualityAuto: false, upscaling: 'performance', loadout: { primary: 'mg7', secondary: 'p226', attachments: {} } })));
await page.goto('http://localhost:8953/', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menu.on', { timeout: 180000 }).catch(() => errors.push('menu timeout'));
await page.waitForTimeout(2000);
console.log(await page.evaluate(async () => {
  const g = window.__game;
  if (!g) return 'no game';
  g.menu?.el?.classList.remove('on');
  await g.startMatch('range');
  g.paused = false;
  return 'started ' + g.mode.key + ' weapon ' + g.currentWeapon.id;
}).catch(e => 'start error: ' + e.message));
await page.waitForTimeout(3000);
await page.evaluate(() => { const g = window.__game; g.player.position.set(0, 0, 10); g.player.yaw = Math.PI; g.player.pitch = -0.02; });
for (const id of ['mg7', 'drumsmg', 'amr', 'crossbow']) {
  const r = await page.evaluate((wid) => {
    const g = window.__game;
    g.settings.loadout.primary = wid;
    g.buildLoadout();
    return g.currentWeapon.id + ' mag ' + g.currentWeapon.mag + '/' + g.currentWeapon.stats.mag;
  }, id).catch(e => 'err ' + e.message);
  console.log(id, r);
  await page.waitForTimeout(2500);
  await page.screenshot({ timeout: 120000, path: `screenshots/weapons/ingame-${id}.png` });
}
console.log('ERRORS:', errors.slice(0, 10).join('\n') || 'none');
await browser.close(); server.kill();
