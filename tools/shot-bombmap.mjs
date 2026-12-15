import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('screenshots/bombmap', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8929', '--directory', 'dist'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
await page.goto('http://localhost:8929/', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menu.on', { timeout: 180000 }).catch(() => errors.push('menu timeout'));
await page.waitForTimeout(3000);

const started = await page.evaluate(async () => {
  const g = window.__game;
  if (!g) return 'no game';
  g.menu?.el?.classList.remove('on');
  await g.startMatch('bomb');
  g.paused = false;
  return 'mode=' + g.mode.key + ' bots=' + g.bots.length + ' phase=' + g.mode.bomb.phase
    + ' sites=' + g.mode.bomb.sites.map(s => s.id + '@' + s.pos.x + ',' + s.pos.z).join(' ');
}).catch(e => 'start error: ' + e.message);
console.log(started);
await page.waitForTimeout(4000);

// Navmesh connectivity: path from T spawn to every key route node.
const navCheck = await page.evaluate(() => {
  const g = window.__game;
  const q = g.nav.query;
  const from = { x: -47, y: 0, z: 0 };
  const targets = {
    A_site: [35, 0, -28], A_dock: [40.5, 1.2, -28], B_site: [36, 0, 28], B_mezz: [36, 3, 20.5],
    mid_doors: [6, 0, 0], skybridge: [0, 4.4, 0], catwalk: [13, 2.6, -15], sniper: [24, 3.2, -8.5],
    tunnel_mid: [-1, 0, 32.5], long_doors: [16, 0, -32.5], CT_lane: [48, 0, 0],
    A_long: [-20, 0, -32.5], B_connector: [2, 0, 21], west_conn_N: [-20, 0, -17],
  };
  const out = {};
  for (const [k, [x, y, z]] of Object.entries(targets)) {
    try {
      const r = q.computePath(from, { x, y, z });
      const pts = r.path ?? r.points ?? [];
      out[k] = (r.success ? 'OK' : 'FAIL') + ' pts=' + pts.length;
    } catch (e) { out[k] = 'ERR ' + e.message; }
  }
  return out;
}).catch(e => ({ error: e.message }));
console.log('NAV', JSON.stringify(navCheck, null, 1));

async function shot(name, x, y, z, yaw, pitch = -0.05, wait = 2200) {
  await page.evaluate(([x, y, z, yaw, pitch]) => {
    const g = window.__game;
    g.player.position.set(x, y, z);
    g.player.yaw = yaw; g.player.pitch = pitch;
    if (g.player.velocity) g.player.velocity.set(0, 0, 0);
  }, [x, y, z, yaw, pitch]);
  await page.waitForTimeout(wait);
  await page.screenshot({ timeout: 240000, path: 'screenshots/bombmap/' + name });
  console.log('shot', name);
}
// yaw: -PI/2 faces +x (east), PI/2 faces -x, 0 faces -z (north), PI faces +z (south)
await shot('07-sniper-mid.png', 24, 4.9, -8.5, Math.PI / 2, -0.1);
await shot('08-A-long.png', -30, 1.7, -32.5, -Math.PI / 2, 0);

// Bot movement sanity: let the round run, report bot spread.
await page.waitForTimeout(15000);
const bots = await page.evaluate(() => {
  const g = window.__game;
  return g.bots.map(b => 't' + b.team + '@' + b.position.x.toFixed(0) + ',' + b.position.z.toFixed(0) + (b.alive ? '' : ' DEAD')).join(' ');
}).catch(e => 'bots error ' + e.message);
console.log('BOTS', bots);
console.log('ERRORS', errors.length ? errors.join('\n') : 'none');
await browser.close();
server.kill();
