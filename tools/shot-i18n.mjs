import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

mkdirSync('screenshots/i18n', { recursive: true });
const server = spawn('python3', ['-m', 'http.server', '8923', '--directory', 'dist'], { cwd: process.cwd() });
await new Promise(r => setTimeout(r, 1200));
const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
await page.goto('http://localhost:8923/', { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#menu.on', { timeout: 180000 }).catch(() => errors.push('menu timeout'));
await page.waitForTimeout(2500);

const shot = async (name) => { await page.waitForTimeout(700); await page.screenshot({ timeout: 120000, path: `screenshots/i18n/${name}.png` }); console.log('shot', name); };
const pageText = () => page.evaluate(() => document.querySelector('#menuMain')?.innerText || '');

for (const lang of ['zh', 'en']) {
  await page.evaluate((l) => {
    const g = window.__game;
    g.settings.lang = l;
    g.menu.applyLang(); g.hud.applyLang(); g.menu.page = 'home'; g.menu.renderPage();
  }, lang);
  await shot(`${lang}-01-home`);
  for (const [i, p] of ['settings', 'gunsmith', 'controls', 'credits'].entries()) {
    await page.evaluate((pg) => { const g = window.__game; g.menu.page = pg; g.menu.renderPage(); }, p);
    await shot(`${lang}-0${i + 2}-${p}`);
    console.log(lang, p, 'text-head:', (await pageText()).slice(0, 120).replace(/\n/g, ' | '));
  }
  // End screen with fake stats
  await page.evaluate(() => {
    const g = window.__game;
    g.mode.key = 'tdm'; g.mode.teams = true; g.mode.score = [50, 32];
    g.player.team = 0;
    g.player.stats = { kills: 18, deaths: 7, assists: 4, score: 2350 };
    g.matchStats = { ...g.matchStats, shots: 200, hits: 96, headshots: 6, bestStreak: 8, medals: { double: 2, headshot: 3 } };
    g.actors = [g.player, ...g.bots.slice(0, 5)];
    g.actors.forEach((a, i) => { if (a !== g.player) { a.stats = { kills: 10 - i, deaths: 9, assists: 2, score: 1500 - i * 100 }; a.team = i % 2; } });
    g.menu.showEnd('VICTORY');
  });
  await shot(`${lang}-06-end`);
  console.log(lang, 'end text-head:', (await pageText()).slice(0, 200).replace(/\n/g, ' | '));
  await page.evaluate(() => { const g = window.__game; g.menu.open(false); });
}
// HUD in a live match (zh then en labels via scoreboard + banner)
const started = await page.evaluate(async () => {
  const g = window.__game;
  g.settings.lang = 'zh'; g.menu.applyLang(); g.hud.applyLang();
  g.menu.el.classList.remove('on');
  await g.startMatch('tdm');
  g.paused = false; g.hud.show(true);
  g.hud.banner('团队死斗', '6v6 · 先到 50 杀', 30);
  g.hud.scoreboard(true);
  return 'started ' + g.mode.key;
}).catch(e => 'start error: ' + e.message);
console.log(started);
await page.waitForTimeout(3500);
await shot('zh-07-hud-scoreboard');
await page.evaluate(() => {
  const g = window.__game;
  g.settings.lang = 'en'; g.menu.applyLang(); g.hud.applyLang();
  g.hud.banner('TEAM DEATHMATCH', '6v6 · FIRST TO 50 KILLS', 30);
  g.hud.scoreboard(true);
});
await page.waitForTimeout(1200);
await shot('en-07-hud-scoreboard');
console.log('ERRORS:', errors.slice(0, 10).join('\n') || 'none');
await browser.close();
server.kill();
