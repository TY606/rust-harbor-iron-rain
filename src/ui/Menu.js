import { WEAPONS, ATTACHMENTS, SLOTS, PRIMARY_LIST, SECONDARY_LIST, computeStats, bodyTTK } from '../game/weapons/WeaponDefs.js';
import { DIFFICULTY } from '../game/bots/Bot.js';
import { MEDALS, medalSvg } from './HUD.js';
import { runBenchmark } from '../render/Benchmark.js';
import { settingsToSave, takeRetry, temporaryGraphics, useLowOnce } from '../core/GraphicsRetry.js';
import { PRESET_UPSCALING } from '../render/Fsr.js';
import { t, clsName, attName, slotName, diffName, rankName, qualityName, qualityNames, medalTitle, fireModeName, actorName } from './i18n.js';
import { MODULES, mapPageHtml, profilePageHtml, bindModulePage } from './Modules.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const DEFAULT_SETTINGS = {
  sensitivity: 3.2, adsSensMult: 1.0, invertY: false, fov: 100, viewmodelFov: 52, quality: 3, renderScale: 1, lang: 'zh',
  volume: 0.8, fpsCounter: true, dynamicRes: true, crosshairColor: '#ffffff', holdCrouch: false, toggleAds: false, reduceMotion: false,
  botDifficulty: 'regular', botCount: 6, godMode: false,
  qualityAuto: false, // director: default Ultra/native; player can pick Auto in settings // perf: first boot picks Medium on weak GPUs (Renderer.autoQuality); false once the player picks
  // Render: FSR 1 upscaling ('off' | 'quality' | 'balanced' | 'performance' | 'dynamic'), picked by GPU tier until the
  // player chooses (upscalingAuto). sharpness drives RCAS (FSR on) or CAS (Off). Adaptive quality steps features
  // down on slow machines while qualityAuto is still true (src/render/Adaptive.js); adaptiveLevel persists.
  upscaling: 'off', upscalingAuto: false, sharpness: 0.8, adaptiveQuality: false, adaptiveLevel: 0,
  loadout: { primary: 'm4', secondary: 'p226', attachments: {} },
  career: { xp: 0, matches: 0, wins: 0, kills: 0, deaths: 0 },
};

export function loadSettings() {
  try {
    const retry = takeRetry();
    const raw = retry ?? localStorage.getItem('rustharbor.settings');
    if (raw) {
      const s = JSON.parse(raw);
      const merged = {
        ...structuredClone(DEFAULT_SETTINGS), ...s,
        loadout: { ...DEFAULT_SETTINGS.loadout, ...(s.loadout || {}) },
        career: { ...DEFAULT_SETTINGS.career, ...(s.career || {}) },
      };
      // The game uses saved values before the settings sliders can constrain them.
      for (const [key, min, max] of [
        ['sensitivity', 0.2, 24], ['adsSensMult', 0.3, 4], ['fov', 70, 120], ['viewmodelFov', 40, 70], ['volume', 0, 1],
        ['renderScale', 0.5, 1], ['sharpness', 0, 1], ['botCount', 1, 8],
      ]) {
        const value = merged[key];
        merged[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : DEFAULT_SETTINGS[key];
      }
      merged.botCount = Math.round(merged.botCount);
      if (merged.upscaling !== 'dynamic' && !PRESET_UPSCALING.includes(merged.upscaling)) {
        merged.upscaling = DEFAULT_SETTINGS.upscaling;
      }
      if (!['zh','en'].includes(merged.lang)) merged.lang = 'zh';
      if (typeof merged.botDifficulty !== 'string' || !Object.hasOwn(DIFFICULTY, merged.botDifficulty)) {
        merged.botDifficulty = DEFAULT_SETTINGS.botDifficulty;
      }
      for (const key of ['invertY', 'toggleAds', 'holdCrouch']) {
        if (typeof merged[key] !== 'boolean') merged[key] = DEFAULT_SETTINGS[key];
      }
      if (!PRIMARY_LIST.includes(merged.loadout.primary)) merged.loadout.primary = DEFAULT_SETTINGS.loadout.primary;
      if (!SECONDARY_LIST.includes(merged.loadout.secondary)) merged.loadout.secondary = DEFAULT_SETTINGS.loadout.secondary;
      // A missing map needs its own writable object. Individual slots can intentionally be null.
      const attachments = s.loadout?.attachments;
      if (!attachments || typeof attachments !== 'object' || Array.isArray(attachments)) merged.loadout.attachments = {};
      return retry ? useLowOnce(merged) : merged;
    }
  } catch { /* ignore */ }
  return structuredClone(DEFAULT_SETTINGS);
}

export function saveSettings(s) {
  try { localStorage.setItem('rustharbor.settings', JSON.stringify(settingsToSave(s))); } catch { /* ignore */ }
}

// Career levels: each level needs a bit more XP than the last.
export function levelInfo(xp) {
  let lvl = 1, need = 1200, acc = 0;
  while (xp >= acc + need && lvl < 99) { acc += need; lvl++; need = Math.round(need * 1.12); }
  return { lvl, into: xp - acc, need, frac: (xp - acc) / need };
}

const NAV = [
  { act: 'harbor', play: true }, { act: 'bomb', play: true }, { act: 'tdm', play: true }, { act: 'control', play: true },
  { act: 'ffa', play: true }, { act: 'range', play: true }, { act: 'gunsmith' },
  { act: 'settings' }, { act: 'controls' }, { act: 'credits' },
];

/** All non-HUD screens: main menu, settings, controls, gunsmith, pause, end of match. */
export class Menu {
  constructor(game) {
    this.game = game;
    this.s = game.settings;
    this.module = 'arena';
    this.el = h(`<div class="menu" id="menu" tabindex="-1">
      <div class="bgfx"></div>
      <div class="topbar">${MODULES.map((m) => `<button class="modbtn" data-module="${m}"></button>`).join('')}</div>
      <div class="side">
        <div class="logo"><div class="mark"><i></i><i></i><i></i></div><div class="word">余烬<small>EMBER</small></div></div>
        <div class="langtog"><button data-lang="zh">中文</button><button data-lang="en">EN</button></div>
        <div class="sub" id="menuSub"></div>
        <nav>
          <button class="btn resume primary" data-act="resume" style="display:none"><span class="lbl"></span><span class="desc"></span></button>
          <button class="btn inspect" data-act="inspect" style="display:none"><span class="idx"><kbd>I</kbd></span><span class="lbl"></span><span class="desc"></span></button>
          ${NAV.map((n, i) => `<button class="btn ${n.play ? 'play' : ''}" data-act="${n.act}" style="--i:${i}"><span class="idx">0${i + 1}</span><span class="lbl"></span><span class="desc"></span></button>`).join('')}
          <button class="btn leave" data-act="leave" style="display:none"><span class="lbl"></span><span class="desc"></span></button>
        </nav>
        <div class="profile" id="menuProfile"></div>
        <div class="foot" id="menuFoot"></div>
      </div>
      <div class="main" id="menuMain" tabindex="0" aria-label=""></div>
    </div>`);
    document.body.appendChild(this.el);
    this.main = this.el.querySelector('#menuMain');
    this.inspectButton = this.el.querySelector('[data-act=inspect]');
    this.el.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyI' || e.repeat || e.isComposing || e.defaultPrevented ||
          e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const b = this.inspectButton;
      if (!this.isOpen || !this.paused || document.hidden || b.disabled || b.closest('[hidden], [inert]') ||
          !b.getClientRects().length || getComputedStyle(b).visibility !== 'visible' ||
          e.target.isContentEditable || e.target.matches('input, textarea, select')) return;
      e.preventDefault();
      e.stopPropagation(); // Don't pass the same press to the newly locked game.
      b.click();
    });
    this.el.addEventListener('click', (e) => {
      const mb = e.target.closest('[data-module]');
      if (mb && !this.paused) { game.audio.init(); game.audio.ui('click'); this.setModule(mb.dataset.module); return; }
      const lb = e.target.closest('[data-lang]');
      if (lb) { this.s.lang = lb.dataset.lang; saveSettings(this.s); this.applyLang(); this.game.hud?.applyLang?.(); this.renderPage(); return; }
      const b = e.target.closest('[data-act]');
      if (!b) return;
      game.audio.init(); game.audio.resume();
      game.audio.ui('click');
      this.action(b.dataset.act);
    });
    this.el.addEventListener('pointerover', (e) => {
      const b = e.target.closest('.btn, .wbtn, .att');
      if (b && b !== this._hovered) { this._hovered = b; game.audio.ui('hover'); }
    });
    this.page = 'home';
    this.applyLang();
    this.renderPage();
  }

  applyLang() {
    const L = this.s.lang || 'zh', T = (k, ...a) => t(L, k, ...a);
    this.T = T;
    document.documentElement.lang = L === 'zh' ? 'zh-CN' : 'en';
    this.el.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === L));
    NAV.forEach((n) => {
      const b = this.el.querySelector(`nav [data-act="${n.act}"]`);
      if (b) { b.querySelector('.lbl').textContent = T('nav_' + n.act); b.querySelector('.desc').textContent = T('nav_' + n.act + '_sub'); }
    });
    this.el.querySelectorAll('[data-module]').forEach((b) => {
      b.textContent = T('mod_' + b.dataset.module);
      b.classList.toggle('on', b.dataset.module === this.module);
    });
    const set = (sel, lbl, desc) => { const b = this.el.querySelector(sel); if (b) { b.querySelector('.lbl').textContent = lbl; b.querySelector('.desc').textContent = desc; } };
    set('[data-act=resume]', T('resume'), T('backFight'));
    set('[data-act=leave]', T('leave'), T('leaveSub'));
    this.el.querySelector('#menuFoot').innerHTML = `<span><kbd>ESC</kbd> ${T('pause')}</span><span><kbd>T</kbd> ${T('gsDead')}</span>`;
    if (!this.paused) this.el.querySelector('#menuSub').textContent = T('selectMode');
    this.main.setAttribute('aria-label', T('menuDetails'));
    if (this.paused) this._updateInspectButton();
  }

  open(paused = false, page = 'home') {
    this.paused = paused;
    if (paused && this.module !== 'arena') { this.module = 'arena'; this.el.querySelector('nav').style.display = ''; }
    this.page = page;
    this.el.classList.add('on');
    this.el.classList.toggle('paused', paused);
    this.el.querySelector('[data-act=resume]').style.display = paused ? '' : 'none';
    this._updateInspectButton();
    this.el.querySelector('[data-act=leave]').style.display = paused ? '' : 'none';
    this.el.querySelectorAll('.btn.play').forEach((b) => (b.style.display = paused ? 'none' : ''));
    this.el.querySelector('#menuSub').textContent = paused ? `${this.T('paused')} · ${this.T('mode_' + (this.game.mode.key || 'tdm'))}` : this.T('selectMode');
    this.renderPage();
    this._enter();
  }

  _updateInspectButton() {
    const inspect = this.inspectButton;
    const { currentWeapon: w, player, viewmodel, input, cook } = this.game;
    const available = this.paused && player?.alive && w && !viewmodel?.holstering && cook == null;
    inspect.style.display = available ? '' : 'none';
    if (!available) return;
    const stop = w.state === 'inspect' || input.inspectWeapon === w;
    inspect.querySelector('.lbl').textContent = stop ? this.T('endInspect') : this.T('inspect');
    inspect.querySelector('.desc').textContent = this.T('resume') + ' · ' + w.stats.name;
  }

  _applyLoadoutChange(changed) {
    const g = this.game;
    g.audio.ui('click');
    if (changed) saveSettings(this.s);
    // The saved choice can differ from the live pair after a failed download.
    else if (this._loadingSelection || g.hasCurrentLoadout()) return;
    return this._loadSelection();
  }

  async _loadSelection() {
    const request = this._loadingSelection = this.game.applyLoadoutChange();
    try {
      const applied = await request;
      if (applied !== false && this.isOpen) this._updateInspectButton();
    } finally {
      if (this._loadingSelection === request) this._loadingSelection = null;
    }
  }

  _enter() {
    // Both pause and the end-of-match menu are safe places to apply a late edit.
    if (this._deferredSelection) {
      this._deferredSelection = false;
      this._loadSelection();
    }
    // Start Tab navigation at the first visible action, even after a mode button disappears.
    this.el.querySelector('.side').scrollTop = 0;
    this.el.focus({ preventScroll: true });
    this.el.classList.remove('enter'); void this.el.offsetWidth; this.el.classList.add('enter');
  }

  close() {
    this._disposeModule?.(); this._disposeModule = null;
    this.el.classList.remove('on');
    this.game.renderer.onResolutionChange = null;
  }
  get isOpen() { return this.el.classList.contains('on'); }

  async play(act) {
    const g = this.game;
    if (this.el.inert) return;
    this.el.inert = true;
    g.paused = true;
    const status = this.el.querySelector('#menuSub');
    let launch;
    try {
      // Request mouse control within the button gesture, before awaiting any assets.
      if (!await g.input.lock()) {
        status.textContent = this.T('mouseLockFail');
        return;
      }
      const resuming = act === 'resume' || act === 'inspect';
      if (!resuming) {
        status.textContent = this.T('preparing');
        launch = new AbortController();
        const { signal } = launch;
        const check = () => {
          if (document.hidden || document.pointerLockElement !== g.canvas) launch.abort();
        };
        document.addEventListener('pointerlockchange', check, { signal });
        document.addEventListener('visibilitychange', check, { signal });
        g.canvas?.addEventListener?.('webglcontextlost', () => launch.abort(), { signal });
        addEventListener('pagehide', () => launch.abort(), { signal });
        addEventListener('keydown', e => { if (e.key === 'Escape' || e.code === 'Escape') launch.abort(); }, { signal });
        check();
        const pending = g.startMatch(act, signal);
        // On short screens the player may have scrolled past the cancel hint.
        if (pending) status.scrollIntoView?.({ block: 'nearest' });
        await pending;
      }
      // Esc can release the mouse while the match is still loading.
      if (document.pointerLockElement !== g.canvas) { this.open(true); return; }
      // Keep the current pair in play. The shared download can finish in
      // the background, but must not replace a live or inspected model.
      if (resuming && this._loadingSelection) {
        g.cancelLoadoutChange();
        this._deferredSelection = true;
      }
      if (act === 'inspect') g.requestInspect();
      this.close();
      g.paused = false;
      g.perf?.timing?.watchFirstFrame?.();
    } catch (error) {
      if (document.pointerLockElement === g.canvas) g.input.unlock();
      if (error?.name === 'AbortError') status.textContent = this.T('cancelled');
      else if (error?.name === 'TimeoutError') status.textContent = this.T('stillLoading');
      else {
        status.textContent = this.T('matchFail');
        console.error(error);
      }
    } finally {
      launch?.abort();
      this.el.inert = false;
      const retry = this.paused && act !== 'inspect' ? 'resume' : act;
      if (this.isOpen) this.el.querySelector(`[data-act="${retry}"]`)?.focus();
    }
  }

  action(act) {
    const g = this.game;
    if (NAV.some((entry) => entry.play && entry.act === act) || act === 'resume' || act === 'inspect') return this.play(act);
    if (act === 'leave') {
      g.started = false; g.hud.show(false); g.match.abandon();
      this.open(false);
    } else if (['settings', 'controls', 'gunsmith', 'credits', 'home'].includes(act)) {
      this.page = this.page === act && act !== 'home' ? 'home' : act;
      this.renderPage();
    }
  }

  setModule(mod) {
    this.module = mod;
    this.page = mod === 'arena' ? 'home' : mod;
    this.el.querySelectorAll('[data-module]').forEach((b) => b.classList.toggle('on', b.dataset.module === mod));
    this.el.querySelector('nav').style.display = mod === 'arena' ? '' : 'none';
    this.el.querySelector('#menuSub').textContent = mod === 'arena' ? this.T('selectMode') : this.T('mod_' + mod);
    this.renderPage();
  }

  renderPage() {
    const m = this.main;
    this._disposeModule?.(); this._disposeModule = null;
    const pages = { settings: this.settingsHtml, gunsmith: this.gunsmithHtml, controls: this.controlsHtml, credits: this.creditsHtml, home: this.homeHtml,
      extraction: () => mapPageHtml(this.T, 'extraction'), sandbox: () => mapPageHtml(this.T, 'sandbox'),
      profile: () => profilePageHtml(this.T, this.s) };
    m.innerHTML = (pages[this.page] || this.homeHtml).call(this);
    m.scrollTop = 0;
    m.dataset.page = this.page;
    m.classList.remove('swap'); void m.offsetWidth; m.classList.add('swap');
    this.el.querySelectorAll('nav .btn').forEach((b) => b.classList.toggle('sel', b.dataset.act === this.page));
    this.renderProfile();
    this.bindPage();
    if (['extraction', 'sandbox', 'profile'].includes(this.page)) {
      requestAnimationFrame(() => { this._disposeModule = bindModulePage(this, this.page); });
    }
  }

  renderProfile() {
    const c = this.s.career;
    const L = levelInfo(c.xp);
    this.el.querySelector('#menuProfile').innerHTML = `
      <div class="lvl"><b>${L.lvl}</b><span>${this.T('lvl')}</span></div>
      <div class="pinfo"><div class="rank">${rankName(this.s.lang, L.lvl)}</div>
        <div class="xpbar"><i style="transform:scaleX(${L.frac.toFixed(3)})"></i></div>
        <div class="xptxt">${L.into.toLocaleString()} / ${L.need.toLocaleString()} XP · ${c.matches} ${this.T('matches')} · ${c.kills} ${this.T('kills')}</div></div>`;
  }

  // ---------------------------------------------------------------- pages
  homeHtml() {
    const range = this.paused && this.game.mode?.range;
    const lo = this.s.loadout;
    const wcard = (id, slotLabel) => {
      const def = WEAPONS[id];
      const { att } = computeStats(id, { ...def.defaults, ...lo.attachments[id] });
      const list = SLOTS.filter((sl) => att[sl]).map((sl) => `<span>${esc(attName(this.s.lang, att[sl], ATTACHMENTS[att[sl]]?.name ?? ''))}</span>`).join('');
      return `<div class="wcard" data-act="gunsmith"><div class="slotlbl">${slotLabel}</div><div class="wn">${esc(def.name)}</div><div class="wc">${esc(clsName(this.s.lang, def.cls))}</div><div class="atts">${list || `<span class="dim">${this.T('noAtt')}</span>`}</div></div>`;
    };
    const d = diffName(this.s.lang, this.s.botDifficulty, DIFFICULTY[this.s.botDifficulty]?.label ?? '');
    const T = this.T;
    return `<div class="card hero"><h3>${T('loadout')}<span class="gfxbadge">${T('gfx')} · ${qualityName(this.s.lang, this.s.quality)} · ${this.s.upscaling === 'off' ? T('native') : 'FSR ' + this.s.upscaling}</span></h3><div class="loadout">${wcard(lo.primary, T('primary'))}${wcard(lo.secondary, T('secondary'))}
        <div class="wcard eq"><div class="slotlbl">${T('lethal')}</div><div class="wn">${T('frag')}</div><div class="wc">${T('fragSub')}</div>${range ? '' : `<div class="atts"><span>${T('uav')}</span></div>`}</div></div></div>
      <div class="card"><h3>${T('briefing')}</h3><div class="brief">
        <div><b>${T('briefTitle')}</b><span>${T('briefBody')}</span></div><div><b>${T('route')}</b><span>${T('routeBody')}</span></div>
        ${range
          ? `<div><b>${this.T('range')}</b><span>${this.T('rangeBrief', esc(range.resetKey))}</span></div>`
          : `<div><b>${this.T('bots')} · ${esc(d)}</b><span>${this.T('botsBody', this.s.botCount)}</span></div>`}
        <div><b>${this.T('movement')}</b><span>${this.T('moveBody')}</span></div>
      </div></div>`;
  }

  controlsHtml() {
    const k = (key, label) => `<div class="krow"><span class="keys">${key.split(' ').map((x) => x === '/' ? this.T('or') : `<kbd>${x}</kbd>`).join('')}</span><span>${label}</span></div>`;
    return `<div class="card"><h3>${this.T('controls')}</h3><div class="kgrid">
      <div>${k('W A S D', this.T('ctl_move'))}${k('Mouse', this.T('ctl_look'))}${k('LMB', this.T('ctl_fire'))}${k('RMB', this.T('ctl_ads'))}
      ${k('Shift', this.T('ctl_sprint'))}${k('Space', this.T('ctl_jump'))}
      ${k('C / Ctrl', this.T('ctl_crouch'))}${k('Z', this.T('ctl_prone'))}${k('L-Alt', this.T('ctl_walk'))}${k('Q E', this.T('ctl_lean'))}</div>
      <div>${k('R', this.T('ctl_reload'))}${k('B', this.T('ctl_mode'))}${k('1 2 3', this.T('ctl_slots'))}
      ${k('V', this.T('ctl_melee'))}${k('3', this.T('ctl_knife'))}${k('G', this.T('ctl_grenade'))}${k('X', this.T('ctl_cycle'))}${k('I', this.T('ctl_inspect'))}${k('L', this.T('ctl_laser'))}
      ${k('M', this.T('ctl_map'))}${k('Tab', this.T('ctl_score'))}
      ${k('F', this.T('ctl_rangeReset'))}${k('T', this.T('ctl_gs'))}${k('Esc', this.T('ctl_pause'))}</div>
    </div></div>
    <div class="card"><h3>${this.T('fieldNotes')}</h3><div class="notes">
      <p>${this.T('note1')}</p>
      <p>${this.T('note2')}</p>
      <p>${this.T('note3')}</p>
    </div></div>`;
  }

  creditsHtml() {
    const c = (what, who) => `<div class="cr"><b>${what}</b><span>${who}</span></div>`;
    return `<div class="card"><h3>${this.T('credits')}</h3><div class="credits">
      ${c(this.T('cr_guns'), 'Sketchfab CC BY 4.0: Firewarden (M4A1), Hitansh_3DArtist (SCAR-L), Rotuma (MP5), Naudaff3D (M24), erhanmatur (AWM), Alexcanot (P226), egorbelous (M1911); ArmsMuseum (VSS, CC0); tris09 (870)')}
      ${c(this.T('cr_optics'), 'valterjherson1, Argentavisss, ense7en — CC BY 4.0')}
      ${c(this.T('cr_arms'), 'DJMaesen, ccransh — CC BY 4.0')}
      ${c(this.T('cr_anim'), this.T('cr_animWho'))}
      ${c(this.T('cr_fallback'), 'Operation Steel Tide (MIT) · meshes CC0 by nisu, taradavies, Quaternius')}
      ${c(this.T('cr_soldiers'), this.s.lang === 'zh' ? '1799danly（战术服）、BAMEN — CC BY 4.0' : '1799danly (tactical suit), BAMEN — CC BY 4.0')}
      ${c(this.T('cr_mocap'), '100STYLE (Mason, Starke, Komura) — CC BY 4.0 · Quaternius UAL 1 & 2 — CC0')}
      ${c(this.T('cr_gunshots'), 'The Free Firearm Sound Library — CC0')}
      ${c(this.T('cr_impacts'), 'Kenney (Impact, Interface, Sci-Fi Sounds) — CC0')}
      ${c(this.T('cr_textures'), 'ambientCG & Poly Haven — CC0')}
      ${c(this.T('cr_upscaling'), 'AMD FidelityFX FSR 1 (EASU/RCAS) — MIT')}
      ${c(this.T('cr_fonts'), 'Rajdhani, Barlow Condensed — SIL OFL')}
      ${c(this.T('cr_full'), this.T('cr_fullWho'))}
    </div></div>`;
  }

  settingsHtml() {
    const s = this.s;
    const range = (key, label, min, max, step, fmt = (v) => v) => `<label>${label}</label><div class="rng"><input type="range" data-set="${key}" aria-label="${label}" min="${min}" max="${max}" step="${step}" value="${s[key]}" style="--p:${((s[key] - min) / (max - min)) * 100}%"></div><span class="val" data-val="${key}">${fmt(s[key])}</span>`;
    const check = (key, label, hint = '') => `<label>${label}</label><label class="tog"><input type="checkbox" data-set="${key}" aria-label="${label}" ${s[key] ? 'checked' : ''}><i></i>${hint && `<span>${hint}</span>`}</label><span></span>`;
    const sel = (key, label, opts, value = s[key]) => `<label>${label}</label><div class="seg">${opts.map(([v, t]) => `<button class="${String(value) === String(v) ? 'on' : ''}" data-seg="${key}" data-v="${v}">${t}</button>`).join('')}</div><span></span>`;
    return `<div class="card"><h3>${this.T('language')}</h3><div class="opts">${sel('lang', this.T('language'), [['zh','中文'],['en','English']])}</div></div>
    <div class="card"><h3>${this.T('mouse')}</h3><div class="opts">
      ${range('sensitivity', this.T('sensitivity'), 0.2, 24, 0.05)}${range('adsSensMult', this.T('adsSens'), 0.3, 4, 0.05)}
      ${check('invertY', this.T('invertY'))}${check('toggleAds', this.T('toggleAds'))}${check('holdCrouch', this.T('holdCrouch'))}
    </div></div>
    <div class="card"><h3>${this.T('video')}</h3><div class="opts">
      ${range('fov', this.T('worldFov'), 70, 120, 1)}${range('viewmodelFov', this.T('vmFov'), 40, 70, 1)}
      ${sel('quality', this.T('quality'), [['auto', this.T('auto')], ...qualityNames(this.s.lang).map((name, i) => [i, name])], s.qualityAuto === false ? s.quality : 'auto')}
      ${temporaryGraphics(s)
        ? `<span style="grid-column:1/-1;color:var(--dim);font-size:14px">${this.T('tempGfx')}</span>`
        : `<span data-texture-notice hidden style="grid-column:1/-1;color:var(--dim);font-size:14px">${this.T('texNotice')}</span>`}
      ${sel('upscaling', this.T('upscaling'), [['off', this.T('upOff')], ['quality', this.T('upQuality')], ['balanced', this.T('upBalanced')], ['performance', this.T('upPerformance')], ['dynamic', this.T('upDynamic')]])}
      ${range('sharpness', this.T('sharpness'), 0, 1, 0.05, (v) => Math.round(v * 100) + '%')}
      <label>${this.T('renderRes')}</label><span class="val resinfo" data-resinfo>${this.resInfo()}</span><span></span>
      ${range('renderScale', this.T('renderScale'), 0.5, 1, 0.05, (v) => Math.round(v * 100) + '%')}
      ${check('fpsCounter', this.T('showFps'))}${check('dynamicRes', this.T('dynRes'), this.T('dynResHint'))}${check('adaptiveQuality', this.T('adaptQ'), this.T('adaptHint'))}${check('reduceMotion', this.T('reduceMotion'))}
      <label>${this.T('bench')}</label><div class="seg">${this.game.started
        ? `<button data-bench disabled style="pointer-events:none">${this.T('benchBetween')}</button>`
        : `<button data-bench>${this.T('benchRun')}</button>`}</div><span></span>
      <template id="timingControls">
        <label id="timingLabel"></label>
        <div class="seg matchTiming">
          <button id="saveTiming" title="${this.T('saveReportTitle')}" aria-describedby="timingLabel timingSummary">${this.T('saveReport')}</button>
          <span id="timingSummary" role="status"></span>
        </div>
      </template>
      <label>${this.T('crosshairColor')}</label><div class="swatches">${['#ffffff', '#7dff6a', '#3fe0ff', '#ffd23f', '#ff4df0'].map((c) => `<button class="${s.crosshairColor === c ? 'on' : ''}" data-color="${c}" style="--c:${c}"></button>`).join('')}</div><span></span>
    </div></div>
    <div class="card"><h3>${this.T('audio')}</h3><div class="opts">${range('volume', this.T('masterVol'), 0, 1, 0.01, (v) => Math.round(v * 100))}</div></div>
    <div class="card"><h3>${this.T('match')}</h3><div class="opts">
      ${sel('botDifficulty', this.T('botDiff'), Object.entries(DIFFICULTY).map(([k, d]) => [k, diffName(this.s.lang, k, d.label)]))}
      ${range('botCount', this.T('teamSize'), 1, 8, 1)}
      ${check('godMode', this.T('godMode'))}
    </div></div>`;
  }

  gunsmithHtml() {
    const lo = this.s.loadout;
    const cur = this.gsWeapon || lo.primary;
    this.gsWeapon = cur;
    const def = WEAPONS[cur];
    // Older saves can request no optic even on a model with a fixed one.
    const st = computeStats(cur, { ...def.defaults, ...lo.attachments[cur] });
    const { att } = st;
    const list = (ids, slotName) => ids.map((id) => {
      const w = WEAPONS[id];
      const eq = (slotName === 'primary' ? lo.primary : lo.secondary) === id;
      return `<button class="wbtn ${id === cur ? 'sel' : ''} ${eq ? 'eq' : ''}" data-gs-weapon="${id}" data-gs-slot="${slotName}"><span class="wn">${esc(w.name)}</span><small>${esc(clsName(this.s.lang, w.cls))}</small>${eq ? `<em>${this.T('equipped')}</em>` : ''}</button>`;
    }).join('');
    const slotsHtml = SLOTS.map((slot) => {
      const opts = def.attachments.filter((a) => ATTACHMENTS[a].slot === slot);
      if (!opts.length) return '';
      return `<div class="slot"><h4>${slotName(this.s.lang, slot)}</h4>
        ${slot === 'optic' && def.fixedOptic ? '' : `<button class="att ${!att[slot] ? 'sel' : ''}" data-gs-att="${slot}" data-gs-val="">${this.T('none')}</button>`}
        ${opts.map((a) => `<button class="att ${att[slot] === a ? 'sel' : ''}" data-gs-att="${slot}" data-gs-val="${a}">${esc(attName(this.s.lang, a, ATTACHMENTS[a].name))}</button>`).join('')}
      </div>`;
    }).join('');
    const base = computeStats(cur, {});
    const bar = (label, v, b, max, invert = false, fmt = (x) => x) => {
      const pct = Math.min(100, (v / max) * 100), bp = Math.min(100, (b / max) * 100);
      const better = invert ? v < b : v > b;
      const cls = Math.abs(v - b) < 1e-6 ? '' : better ? 'delta-up' : 'delta-down';
      return `<span>${label}</span><div class="barbg"><i style="width:${Math.min(pct, bp)}%"></i>${cls ? `<i class="${cls}" style="left:${Math.min(pct, bp)}%;width:${Math.abs(pct - bp)}%"></i>` : ''}</div><span class="sv ${cls}">${fmt(v)}</span>`;
    };
    const burst = st.modes[0] === 'burst';
    const seconds = (x) => x.toFixed(2) + 's';
    const ttk = [8, 25, 50].map(distance => {
      const { shots, ms } = bodyTTK(st, distance);
      return `<div class="ttk-point"><span>${distance} m</span><span><b>${ms}</b>ms</span><span>${shots} ${this.T(shots === 1 ? 'shot' : 'shots')}</span></div>`;
    }).join('');
    return `<div class="gs">
      <div class="card"><h3>${this.T('primary')}</h3><div class="wlist">${list(PRIMARY_LIST, 'primary')}</div>
        <h3 style="margin-top:14px">${this.T('secondary')}</h3><div class="wlist">${list(SECONDARY_LIST, 'secondary')}</div></div>
      <div class="card"><h3>${esc(def.name)} <span class="dim">· ${esc(clsName(this.s.lang, def.cls))}</span></h3><div class="slots">${slotsHtml}</div></div>
      <div class="card"><h3>${this.T('performance')}</h3><div class="stats">
        ${bar(st.pellets > 1 ? this.T('st_pellet') : this.T('st_damage'), st.damage[0], base.damage[0], 130, false, () => st.damage.join('→'))}
        ${bar(this.T('st_falloff'), st.range[1], base.range[1], 160, false, () => st.range.map(Math.round).join('–') + 'm')}
        ${bar(burst ? this.T('st_burstRate') : this.T('st_fireRate'), burst ? st.burstRpm : st.rpm, burst ? base.burstRpm : base.rpm, 1100, false, (x) => x + ' rpm')}
        ${bar(this.T('st_adsTime'), st.ads, base.ads, 0.6, true, (x) => Math.round(x * 1000) + 'ms')}
        ${bar(this.T('st_recoil'), 2 - st.vRecoilMul, 2 - base.vRecoilMul, 1.4, false, (x) => Math.round(x * 100) + '%')}
        ${bar(this.T('st_mobility'), st.mobility, base.mobility, 1.1, false, (x) => Math.round(x * 100) + '%')}
        ${bar(this.T('st_magazine'), st.mag, base.mag, 100)}
        ${bar(st.tube ? this.T('st_perShell') : this.T('st_tacReload'), st.tacReload || st.shellReload, base.tacReload || base.shellReload, 6, true, seconds)}
        ${st.tube ? '' : bar(this.T('st_emptyReload'), st.emptyReload, base.emptyReload, 6, true, seconds)}
        ${bar(st.pellets > 1 ? this.T('st_pelletSpread') : this.T('st_hipSpread'), st.hipSpread, base.hipSpread, 7, true, (x) => x.toFixed(1) + '°')}
        ${bar(this.T('st_adsSpread'), st.adsSpread, base.adsSpread, st.pellets > 1 ? 7 : 1, true, (x) => x.toFixed(2) + '°')}
      </div><div class="ttk">
        <div class="ttk-label"><span>${this.T('ttkLabel', fireModeName(this.s.lang, st.modes[0]), st.pellets > 1)}</span>
          ${st.modes.length > 1 ? `<span>${this.T('ttkAlso', st.modes.slice(1).map((m) => fireModeName(this.s.lang, m)).join(' / '))}</span>` : ''}${st.suppressed ? `<span class="sup">${this.T('suppressed')}</span>` : ''}</div>
        ${ttk}
      </div></div>
    </div>`;
  }

  /** "1232×693 → 1600×900 (FSR Quality)" for the settings page (render owner). */
  resInfo() {
    const R = this.game.renderer, i = R?.internalSize, o = R?.outputSize;
    if (!i || !o) return '';
    const up = i.w !== o.w || i.h !== o.h;
    const mode = { off: R.dynScale < 1 ? this.T('resDyn') : this.T('resUpscaled'), quality: 'FSR ' + this.T('upQuality'), balanced: 'FSR ' + this.T('upBalanced'), performance: 'FSR ' + this.T('upPerformance'), dynamic: 'FSR ' + this.T('upDynamic') }[R.upscaling] || '';
    const resolution = up ? `${i.w}×${i.h} → ${o.w}×${o.h} · ${mode}` : `${o.w}×${o.h} · ${R.upscaling === 'off' ? 'FSR ' + this.T('upOff') : mode + ' (100%)'}`;
    return R.softwareDprLimited ? resolution + ' · ' + this.T('resSoftware') : resolution;
  }

  // The worker may finish reading a previous hang after Settings has opened.
  // Update only the report row, keeping focus and edits on the current page.
  refreshTiming() {
    const timing = this.game.perf?.timing;
    if (!timing?.frames && !timing?.lastHang) return;
    const template = this.main.querySelector('#timingControls');
    if (template) template.replaceWith(template.content);
    const label = this.main.querySelector('#timingLabel');
    if (!label) return;
    const PHASE_ZH = { simulation: '模拟', worldPhysics: '物理', cameraAndEffects: '镜头与特效',
      render: '渲染', waitingForFrame: '等待帧', loadoutCompile: '准备配装',
      shaderUniforms: '读取着色器数据', rosterSetup: '准备对局' };
    const PHASE_EN = { simulation: 'Simulation', worldPhysics: 'Physics', cameraAndEffects: 'Camera and effects',
      render: 'Rendering', waitingForFrame: 'Waiting for frame', loadoutCompile: 'Preparing loadout',
      shaderUniforms: 'Reading shader data', rosterSetup: 'Preparing match' };
    const phase = (this.s.lang === 'zh' ? PHASE_ZH : PHASE_EN)[timing.lastHang?.phase] || (this.s.lang === 'zh' ? '游戏循环' : 'Game loop');
    const response = timing.lastHang?.responseAfterMs;
    label.textContent = response ? this.T('timingLastStall') : timing.lastHang ? this.T('timingUnresponsive') : this.T('timingFrameTimes');
    const gap = this.T('timingGap', response ? (response / 1000).toFixed(1) : '5+');
    const pace = timing.pacing?.();
    const info = timing.lastHang ? phase + ' · ' + gap :
      this.T('timingAvg', (timing.elapsed / timing.frames).toFixed(1), timing.peak.toFixed(1));
    this.main.querySelector('#timingSummary').textContent = info +
      (pace?.p10Fps != null ? ` · ${pace.p10Fps} FPS P10 (last ${pace.frames})` : '');
  }

  bindPage() {
    const m = this.main, s = this.s, g = this.game;
    const autoTier = g.renderer?.gpuInfo?.tier ?? DEFAULT_SETTINGS.quality;
    const refreshGraphics = () => {
      const scale = m.querySelector('[data-set="renderScale"]');
      if (scale) scale.disabled = s.upscaling !== 'off';
      const dynamic = m.querySelector('[data-set="dynamicRes"]');
      if (dynamic) {
        // Dynamic upscaling always scales. Keep the fixed-mode preference intact.
        dynamic.disabled = s.upscaling === 'dynamic';
        dynamic.checked = dynamic.disabled || s.dynamicRes !== false;
      }
      const auto = s.qualityAuto !== false;
      const adaptive = m.querySelector('[data-set="adaptiveQuality"]');
      if (!adaptive) return;
      // Preserve the player's preference while a fixed preset disables adaptation.
      adaptive.disabled = !auto;
      adaptive.checked = auto && s.adaptiveQuality !== false;
      m.querySelectorAll('[data-seg="quality"]').forEach((button) => {
        if (button.dataset.v === 'auto') button.textContent = `${this.T('auto')} (${qualityName(s.lang, auto ? s.quality : autoTier)})`;
        button.setAttribute('aria-pressed', button.classList.contains('on'));
      });
      const note = m.querySelector('[data-texture-notice]');
      if (!note || !g.assets) return;
      const scenery = s.quality === 0 ? 512 : auto && s.quality === 1 ? 1024 : undefined;
      note.hidden = g.assets.textureBudget?.scenery === scenery;
    };
    refreshGraphics();
    const refreshRes = () => {
      const el = m.querySelector('[data-resinfo]');
      if (!el) return;
      const text = this.resInfo();
      if (el.textContent !== text) el.textContent = text;
    };
    if (g.renderer) g.renderer.onResolutionChange = this.page === 'settings' ? refreshRes : null;
    m.querySelectorAll('input[data-set]').forEach((el) => {
      const key = el.dataset.set;
      el.addEventListener('input', () => {
        let v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
        s[key] = v;
        if (el.type === 'range') el.style.setProperty('--p', `${((v - el.min) / (el.max - el.min)) * 100}%`);
        const lbl = m.querySelector(`[data-val="${key}"]`);
        if (lbl) lbl.textContent = key === 'volume' ? Math.round(v * 100) : key === 'renderScale' || key === 'sharpness' ? Math.round(v * 100) + '%' : v;
        if (key === 'volume') g.audio.setVolume(v);
        if (key === 'adaptiveQuality' && !v) s.adaptiveLevel = 0;
        if (['renderScale', 'sharpness', 'dynamicRes', 'adaptiveQuality'].includes(key)) { g.renderer.applySettings(); refreshRes(); }
        if (el.type === 'checkbox') g.audio.ui('click');
        saveSettings(s);
      });
    });
    m.querySelectorAll('[data-seg]').forEach((el) => el.addEventListener('click', () => {
      const key = el.dataset.seg;
      if (key === 'quality') {
        if (el.classList.contains('on')) return;
        s.qualityAuto = el.dataset.v === 'auto';
        s.quality = s.qualityAuto ? autoTier : Number(el.dataset.v);
        s.adaptiveLevel = 0;
        g.adaptive?.reset();
        if (s.upscalingAuto !== false) s.upscaling = PRESET_UPSCALING[s.quality];
      } else {
        s[key] = el.dataset.v;
        if (key === 'upscaling') s.upscalingAuto = false;
        if (key === 'lang') { saveSettings(s); this.applyLang(); g.hud?.applyLang?.(); this.renderPage(); return; }
      }
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      if (key === 'quality' || key === 'upscaling') {
        refreshGraphics();
        g.renderer.applySettings();
        m.querySelectorAll('[data-seg="upscaling"]').forEach((b) => b.classList.toggle('on', b.dataset.v === s.upscaling));
        refreshRes();
      }
      g.audio.ui('click');
      saveSettings(s);
    }));
    m.querySelector('[data-bench]')?.addEventListener('click', () => {
      if (g.started) return;
      g.audio.ui('click');
      runBenchmark(g);
    });
    m.querySelector('#timingControls')?.content.querySelector('#saveTiming').addEventListener('click', () => {
      const data = JSON.stringify(g.perf.timing.report(), null, 2);
      const file = new Blob([data], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = 'rustharbor-match-timings.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
    this.refreshTiming();
    m.querySelectorAll('[data-color]').forEach((el) => el.addEventListener('click', () => {
      s.crosshairColor = el.dataset.color;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      g.audio.ui('click'); saveSettings(s);
    }));
    m.querySelectorAll('[data-gs-weapon]').forEach((el) => el.addEventListener('click', () => {
      const id = el.dataset.gsWeapon, slot = el.dataset.gsSlot;
      const changed = s.loadout[slot] !== id;
      const browsing = this.gsWeapon !== id;
      if (changed) s.loadout[slot] = id;
      this.gsWeapon = id;
      this._applyLoadoutChange(changed);
      if (changed || browsing) this._rerender(`[data-gs-weapon="${id}"]`);
    }));
    m.querySelectorAll('[data-gs-att]').forEach((el) => el.addEventListener('click', () => {
      const cur = this.gsWeapon;
      const att = { ...(WEAPONS[cur].defaults || {}), ...(s.loadout.attachments[cur] || {}) };
      const slot = el.dataset.gsAtt, val = el.dataset.gsVal;
      if ((att[slot] ?? '') === val) return this._applyLoadoutChange(false);
      if (val) att[slot] = val; else delete att[slot];
      // Store explicit nulls so removing a default attachment sticks.
      const store = { ...att };
      for (const sl of SLOTS) if (!(sl in store)) store[sl] = null;
      s.loadout.attachments[cur] = store;
      this._applyLoadoutChange(true);
      this._rerender(`[data-gs-att="${slot}"][data-gs-val="${val}"]`);
    }));
  }

  // A selection rebuilds the buttons. Keep the active option and scroll position.
  _rerender(selector) {
    const st = this.main.scrollTop;
    this.main.innerHTML = this.gunsmithHtml();
    this.main.scrollTop = st;
    this.main.querySelector(selector)?.focus({ preventScroll: true });
    this.bindPage();
  }

  // ---------------------------------------------------------------- end of match
  showEnd(result) {
    const g = this.game, p = g.player, ms = g.matchStats, c = this.s.career;
    g.hud.scoreboard(false);
    g.hud.show(false);
    const before = levelInfo(c.xp);
    const winBonus = result === 'VICTORY' ? 500 : result === 'DRAW' ? 250 : 100;
    const xpGain = Math.round(p.stats.score + winBonus);
    c.xp += xpGain; c.matches++; if (result === 'VICTORY') c.wins++;
    c.kills += p.stats.kills; c.deaths += p.stats.deaths;
    saveSettings(this.s);
    const after = levelInfo(c.xp);
    const sorted = [...g.actors].sort((a, b) => b.stats.score - a.stats.score);
    const place = sorted.indexOf(p) + 1;
    const acc = ms.shots ? Math.round((ms.hits / ms.shots) * 100) : 0;
    const kd = (p.stats.kills / Math.max(1, p.stats.deaths)).toFixed(2);
    const medals = Object.entries(ms.medals).sort((a, b) => (MEDALS[b[0]]?.tier ?? 0) - (MEDALS[a[0]]?.tier ?? 0));
    const resCls = result === 'VICTORY' ? 'win' : result === 'DRAW' ? 'draw' : 'loss';
    const stat = (lbl, val, i) => `<div class="st" style="--i:${i}"><b>${val}</b><span>${lbl}</span></div>`;
    const teamRows = (list) => list.map((a, i) => `<tr class="${a === p ? 'me' : ''}"><td class="rk">${i + 1}</td><td>${esc(actorName(this.s.lang, a.name))}</td><td class="n">${a.stats.score}</td><td class="n">${a.stats.kills}</td><td class="n">${a.stats.deaths}</td><td class="n">${a.stats.assists}</td></tr>`).join('');
    const thead = `<tr><th></th><th>${this.T('operator')}</th><th class="n">${this.T('e_score')}</th><th class="n">K</th><th class="n">D</th><th class="n">A</th></tr>`;
    const boards = g.mode.teams
      ? `<div class="eboards"><div class="ta"><h4><span>${this.T('friendly')}</span><b>${g.mode.score[p.team]}</b></h4><table>${thead}${teamRows(sorted.filter((a) => a.team === p.team))}</table></div><div class="tb"><h4><span>${this.T('enemy')}</span><b>${g.mode.score[1 - p.team]}</b></h4><table>${thead}${teamRows(sorted.filter((a) => a.team !== p.team))}</table></div></div>`
      : `<div class="eboards one"><div><table>${thead}${teamRows(sorted)}</table></div></div>`;
    this.main.innerHTML = `<div class="endscreen ${resCls}">
      <div class="result"><div class="rtxt">${this.T(result === 'VICTORY' ? 'victory' : result === 'DRAW' ? 'draw' : 'defeat')}</div><div class="rsub">${esc(this.T('mode_' + (g.mode.key || 'tdm')))} · ${g.mode.teams ? `${g.mode.score[p.team]} — ${g.mode.score[1 - p.team]}` : this.T('placed', place, sorted.length)}</div></div>
      <div class="card"><h3>${this.T('yourMatch')}</h3><div class="estats">
        ${stat(this.T('e_score'), p.stats.score, 0)}${stat(this.T('e_kills'), p.stats.kills, 1)}${stat(this.T('e_deaths'), p.stats.deaths, 2)}${stat('K/D', kd, 3)}
        ${stat(this.T('e_accuracy'), acc + '%', 4)}${stat(this.T('e_headshots'), ms.headshots, 5)}${stat(this.T('e_bestStreak'), ms.bestStreak, 6)}${stat(this.T('e_assists'), p.stats.assists, 7)}
      </div>
      ${medals.length ? `<div class="emedals">${medals.map(([k, n], i) => `<div class="em" style="--i:${i}">${medalSvg(k, 52)}<span>${medalTitle(this.s.lang, k, MEDALS[k].title)}</span>${n > 1 ? `<b>×${n}</b>` : ''}</div>`).join('')}</div>` : `<div class="emedals none">${this.T('noMedals')}</div>`}
      <div class="exp"><div class="xl"><b class="lv">${before.lvl}</b><span>${this.T('lvl')}</span></div><div class="xb"><div class="xpbar big"><i class="prev" style="transform:scaleX(${before.frac.toFixed(3)})"></i><i class="gain"></i></div>
        <div class="xptxt"><span>+${xpGain.toLocaleString()} XP</span><span class="dim">${this.T('xpMatch')} ${p.stats.score} · ${result === 'VICTORY' ? this.T('xpWin') : result === 'DRAW' ? this.T('xpDraw') : this.T('xpCompletion')} +${winBonus}</span></div></div></div>
      </div>
      <div class="card"><h3>${this.T('scoreboard')}</h3>${boards}</div>
    </div>`;
    this.page = 'end';
    this.paused = false;
    this.main.dataset.page = 'end';
    this.main.scrollTop = 0;
    this.el.classList.add('on');
    this.el.classList.remove('paused');
    this.el.querySelector('[data-act=resume]').style.display = 'none';
    this.el.querySelector('[data-act=inspect]').style.display = 'none';
    this.el.querySelector('[data-act=leave]').style.display = 'none';
    this.el.querySelectorAll('.btn.play').forEach((b) => (b.style.display = ''));
    this.el.querySelectorAll('nav .btn').forEach((b) => b.classList.remove('sel'));
    this.el.querySelector('#menuSub').textContent = this.T('matchComplete');
    this._enter();
    this.main.classList.remove('swap'); void this.main.offsetWidth; this.main.classList.add('swap');
    this.renderProfile();
    // Animate XP bar: fill from previous to new (wrapping on level up).
    const gain = this.main.querySelector('.xpbar .gain'), lvEl = this.main.querySelector('.exp .lv');
    const startF = before.frac, levels = after.lvl - before.lvl;
    gain.style.left = `${startF * 100}%`;
    setTimeout(() => {
      if (levels === 0) { gain.style.width = `${(after.frac - startF) * 100}%`; return; }
      gain.style.width = `${(1 - startF) * 100}%`;
      setTimeout(() => {
        lvEl.textContent = after.lvl; lvEl.parentElement.classList.add('up');
        this.game.audio.ui('streak');
        gain.style.transition = 'none'; gain.style.left = '0'; gain.style.width = '0';
        this.main.querySelector('.xpbar .prev').style.transform = 'scaleX(0)';
        void gain.offsetWidth; gain.style.transition = '';
        gain.style.width = `${after.frac * 100}%`;
      }, 1000);
    }, 900);
  }
}
