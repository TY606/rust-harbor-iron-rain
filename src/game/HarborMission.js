import * as THREE from 'three';
import { DIFFICULTY } from './bots/Bot.js';
import { tt, STR, langOf } from '../ui/i18n.js';

/**
 * Harbor Operation — the Rust Harbor mission chain.
 * Cut three uplink relays (hold F), then reach the extraction boat.
 * Owns the harbor dressing (containers / cranes / ship / Chinese signage),
 * rain + radio audio, the bot difficulty curve and the first-run tutorial.
 */

const RELAYS = [
  { id: 'A', name: 'Relay A · West Yard', pos: new THREE.Vector3(-45, 0, -30) },
  { id: 'B', name: 'Relay B · Mid Connector', pos: new THREE.Vector3(8, 0, 13) },
  { id: 'C', name: 'Relay C · B Yard', pos: new THREE.Vector3(23, 0, 24) },
];
const EXTRACTION = new THREE.Vector3(48, 0, -32);
const CUT_TIME = 3;
const DIFF_CURVE = [
  ['recruit', 'regular'],
  ['regular', 'hardened'],
  ['hardened', 'veteran'],
  ['veteran', 'veteran'],
];

function signTexture(text, sub, bg, fg) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 128);
  x.strokeStyle = fg; x.lineWidth = 4; x.strokeRect(8, 8, 496, 112);
  x.fillStyle = fg; x.textAlign = 'center';
  x.font = 'bold 54px sans-serif'; x.fillText(text, 256, 62);
  x.font = '24px monospace'; x.fillText(sub, 256, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function containerTexture(text, sub, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 512; i += 32) {
    const g = x.createLinearGradient(i, 0, i + 32, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(0.5, 'rgba(255,255,255,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
    x.fillStyle = g; x.fillRect(i, 0, 32, 256);
  }
  for (let i = 0; i < 40; i++) {
    x.fillStyle = `rgba(90,45,20,${0.05 + Math.random() * 0.18})`;
    x.fillRect(Math.random() * 512, Math.random() * 120, 3 + Math.random() * 8, 60 + Math.random() * 160);
  }
  x.fillStyle = 'rgba(255,255,255,0.92)'; x.textAlign = 'center';
  x.font = 'bold 64px sans-serif'; x.fillText(text, 256, 110);
  x.font = '28px monospace'; x.fillText(sub, 256, 160);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function labelSprite(text, color = '#ffc83d') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.translate(128, 128); x.rotate(Math.PI / 4);
  x.fillStyle = 'rgba(10,14,18,0.72)'; x.fillRect(-62, -62, 124, 124);
  x.strokeStyle = color; x.lineWidth = 7; x.strokeRect(-62, -62, 124, 124);
  x.rotate(-Math.PI / 4);
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 92px sans-serif'; x.fillText(text, 0, 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(2.4, 2.4, 1); s.renderOrder = 30;
  return s;
}

export class HarborMission {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.visible = false;
    game.renderer.scene.add(this.group);
    this.relays = RELAYS.map((r) => ({ ...r, cut: false, progress: 0 }));
    this.stage = 0;
    this.tutorialStep = 0;
    this.tutorialT = 0;
    this._built = false;
    this._rain = null;
    this._radioT = 0;
    this._done = false;
    // HUD objective line (own element, no HUD.js surgery).
    const el = document.createElement('div');
    el.id = 'harborObjective';
    el.style.cssText = 'position:fixed;top:86px;left:50%;transform:translateX(-50%);z-index:40;'
      + 'font:600 17px Rajdhani,sans-serif;letter-spacing:.14em;color:#ffd98a;text-align:center;'
      + 'text-shadow:0 1px 6px #000,0 0 18px rgba(255,180,60,.35);pointer-events:none;display:none';
    document.body.appendChild(el);
    this.objectiveEl = el;
    const tut = document.createElement('div');
    tut.style.cssText = 'position:fixed;bottom:19%;left:50%;transform:translateX(-50%);z-index:40;'
      + 'font:600 16px Rajdhani,sans-serif;letter-spacing:.1em;color:#cfe8ff;background:rgba(8,14,20,.62);'
      + 'border:1px solid rgba(120,200,255,.45);border-radius:8px;padding:8px 18px;pointer-events:none;display:none';
    document.body.appendChild(tut);
    this.tutorialEl = tut;
  }

  // ---------------------------------------------------------- harbor dressing
  build() {
    if (this._built) return;
    this._built = true;
    const g = this.group;
    const box = (w, h, d, mat, x, y, z, ry = 0, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.rotation.y = ry;
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m); return m;
    };
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a4148, roughness: 0.55, metalness: 0.7 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x23282e, roughness: 0.6, metalness: 0.6 });

    const brands = [
      ['锈港物流', 'RUSTLINE 655791 45G1', '#1d5c4d'],
      ['青屿航运', 'RHBU 251487 45G1', '#175263'],
      ['金桥贸易', 'RHBU 514665 45G1', '#5c4a1d'],
      ['北港重工', 'NORTHPORT 220114', '#4d2a1d'],
    ];
    const stacks = [
      [-38, -46, 0.1], [-12, -46, 0], [14, -46, -0.06], [40, -46, 0.12],
      [-55, -20, Math.PI / 2], [-55, 20, Math.PI / 2], [55, -18, Math.PI / 2],
      [-16, 46, 0.05], [18, 46, -0.04], [40, 46, 0.2],
    ];
    stacks.forEach(([x, z, ry], i) => {
      const [name, sub, color] = brands[i % brands.length];
      const side = new THREE.MeshStandardMaterial({ map: containerTexture(name, sub, color), roughness: 0.65, metalness: 0.35 });
      const plain = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.7, metalness: 0.3 });
      const mats = [plain, plain, plain, plain, side, side];
      const levels = 2 + (i % 2);
      for (let l = 0; l < levels; l++) box(12.2, 2.6, 2.44, mats, x, 1.3 + l * 2.62, z, ry);
    });

    // Gantry cranes with lit cabs and hanging spreaders.
    for (const [x, z, ry] of [[-34, -52, 0.15], [6, -54, -0.1], [42, 54, Math.PI + 0.2]]) {
      const crane = new THREE.Group(); crane.position.set(x, 0, z); crane.rotation.y = ry; g.add(crane);
      for (const [lx, lz] of [[-6, -3], [6, -3], [-6, 3], [6, 3]]) box(0.7, 22, 0.7, steel, lx, 11, lz, 0, crane);
      box(32, 1.1, 1.4, steel, 4, 22.4, 0, 0, crane);
      box(2.2, 2.2, 2.2, new THREE.MeshStandardMaterial({
        color: 0x2c343c, roughness: 0.4, metalness: 0.5, emissive: 0xffb45e, emissiveIntensity: 0.55,
      }), 12, 20.6, 0, 0, crane);
      box(0.08, 9, 0.08, darkSteel, 16, 17.5, 0, 0, crane);
      box(6.1, 0.5, 2.44, darkSteel, 16, 12.8, 0, 0, crane);
      const warn = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
      warn.position.set(19.5, 23.3, 0); crane.add(warn);
      (this._beacons ??= []).push(warn);
    }

    // Extraction ship beyond the north-east corner: hull, bridge, mast, lit portholes.
    const ship = new THREE.Group(); ship.position.set(66, 0, 62); ship.rotation.y = -0.7; g.add(ship);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x27313a, roughness: 0.5, metalness: 0.65 });
    box(46, 5, 9, hullMat, 0, 2.5, 0, 0, ship);
    box(10, 3.4, 8.4, hullMat, 26, 3.4, 0, 0, ship).rotation.z = 0.18;
    box(8, 9, 8, new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.6, metalness: 0.2 }), -16, 9.5, 0, 0, ship);
    box(8.4, 1.6, 8.4, new THREE.MeshStandardMaterial({
      color: 0x10161c, roughness: 0.3, metalness: 0.4, emissive: 0x9fd8ff, emissiveIntensity: 0.8,
    }), -16, 13.4, 0, 0, ship);
    box(0.35, 12, 0.35, steel, -16, 19, 0, 0, ship);
    const shipSign = new THREE.Mesh(new THREE.PlaneGeometry(16, 4),
      new THREE.MeshBasicMaterial({ map: signTexture('黑雨号', 'BLACK RAIN · 锈港', '#10161c', '#ffd98a') }));
    shipSign.position.set(2, 3.2, 4.56); ship.add(shipSign);
    for (let i = 0; i < 9; i++) {
      const port = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12),
        new THREE.MeshBasicMaterial({ color: 0xffd98a }));
      port.position.set(-8 + i * 3.4, 3.6, 4.53); ship.add(port);
    }

    // Relay towers: mast, dish, blinking beacon, ground ring, letter marker.
    for (const r of this.relays) {
      const t = new THREE.Group(); t.position.copy(r.pos); g.add(t);
      box(1.6, 1.1, 1.6, darkSteel, 0, 0.55, 0, 0, t);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, 7.5, 8), steel);
      mast.position.y = 4.8; mast.castShadow = true; t.add(mast);
      const dish = new THREE.Mesh(new THREE.SphereGeometry(1.05, 18, 10, 0, Math.PI * 2, 0, 1.05),
        new THREE.MeshStandardMaterial({ color: 0xb9c2ca, roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide }));
      dish.position.set(0, 7.6, 0); dish.rotation.x = Math.PI * 0.72; t.add(dish);
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
      beacon.position.y = 8.75; t.add(beacon);
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.1, 3.5, 48),
        new THREE.MeshBasicMaterial({ color: 0xffc83d, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07; t.add(ring);
      const label = labelSprite(r.id); label.position.y = 10.6; t.add(label);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65),
        new THREE.MeshBasicMaterial({ map: signTexture(`中继 ${r.id}`, 'UPLINK RELAY', '#141a20', '#ffc83d') }));
      sign.position.set(0, 1.7, 0.83); t.add(sign);
      Object.assign(r, { beacon, ring, label });
    }

    // Extraction marker.
    const ex = new THREE.Group(); ex.position.copy(EXTRACTION); g.add(ex);
    const exRing = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.9, 48),
      new THREE.MeshBasicMaterial({ color: 0x4ce0a0, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    exRing.rotation.x = -Math.PI / 2; exRing.position.y = 0.07; ex.add(exRing);
    const exLabel = labelSprite('船', '#4ce0a0'); exLabel.position.y = 7; ex.add(exLabel);
    const exSign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1),
      new THREE.MeshBasicMaterial({ map: signTexture('撤离点', 'EXTRACTION · 登船', '#0d1a14', '#4ce0a0') }));
    exSign.position.set(0, 2.2, 0); exSign.rotation.y = -0.8; ex.add(exSign);
    this._exRing = exRing; this._exLabel = exLabel;
  }

  // ---------------------------------------------------------- lifecycle
  start() {
    this.build();
    this.group.visible = true;
    this.stage = 0; this._done = false;
    for (const r of this.relays) {
      r.cut = false; r.progress = 0;
      r.beacon.material.color.set(0xff3b30);
      r.ring.material.color.set(0xffc83d); r.ring.visible = true;
      r.label.visible = true;
    }
    this._exRing.visible = false; this._exLabel.visible = false;
    this.tutorialStep = 0; this.tutorialT = 0;
    this.applyDifficulty();
    this.startRain();
    this.radio(tt(this.game, 'radioStart'));
    this._objective();
  }

  stop() {
    this.group.visible = false;
    this.objectiveEl.style.display = 'none';
    this.tutorialEl.style.display = 'none';
    this.stopRain();
  }

  applyDifficulty() {
    const [lo, hi] = DIFF_CURVE[Math.min(3, this.stage)];
    let i = 0;
    for (const b of this.game.bots) {
      if (b.team === 0) continue;
      const key = i++ % 2 ? hi : lo;
      b.diffKey = key; b.diff = DIFFICULTY[key];
    }
  }

  _objective() {
    const left = this.relays.filter((r) => !r.cut);
    this.objectiveEl.style.display = 'block';
    this.objectiveEl.innerHTML = left.length
      ? tt(this.game, 'harborObj', left.map((r) => r.id).join(' · '), 3 - left.length)
      : tt(this.game, 'harborExtractObj');
  }

  // ---------------------------------------------------------- audio: rain + radio
  startRain() {
    const a = this.game.audio;
    if (!a?.ctx || this._rain) return;
    const ctx = a.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.03 * w) / 1.03; d[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
    const gain = ctx.createGain(); gain.gain.value = 0.055;
    src.connect(hp).connect(lp).connect(gain).connect(a.master);
    src.start();
    this._rain = { src, gain };
  }

  stopRain() {
    if (!this._rain) return;
    try { this._rain.src.stop(); } catch { /* already stopped */ }
    this._rain = null;
  }

  radio(text) {
    const a = this.game.audio;
    if (a?.ctx) {
      const ctx = a.ctx, t = ctx.currentTime;
      for (const [dt, f] of [[0, 1180], [0.11, 880]]) {
        const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.035, t + dt);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.09);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 2.5;
        o.connect(bp).connect(gn).connect(a.master);
        o.start(t + dt); o.stop(t + dt + 0.1);
      }
    }
    this.game.hud?.banner(tt(this.game, 'radio'), text, 3.2, 'ally');
  }

  // ---------------------------------------------------------- per-frame
  update(dt) {
    const g = this.game, p = g.player;
    if (!p?.alive || this._done) return;
    const t = g.time;
    // Beacon blink + marker bob.
    const blink = (Math.sin(t * 4.2) > 0.25);
    for (const r of this.relays) {
      if (!r.cut) r.beacon.material.color.set(blink ? 0xff3b30 : 0x661512);
      r.label.position.y = 10.6 + Math.sin(t * 1.6 + r.pos.x) * 0.35;
    }
    for (const b of this._beacons ?? []) b.material.color.set(blink ? 0xff3b30 : 0x551210);
    this._exLabel.position.y = 7 + Math.sin(t * 1.6) * 0.35;

    // Tutorial: advance on a timer, hide after the last step.
    const tut = STR[langOf(g)].tut;
    if (this.tutorialStep < tut.length) {
      this.tutorialT += dt;
      this.tutorialEl.style.display = 'block';
      this.tutorialEl.textContent = tt(g, 'tutLabel', this.tutorialStep + 1, tut.length, tut[this.tutorialStep]);
      if (this.tutorialT > 6) { this.tutorialT = 0; this.tutorialStep++; }
    } else this.tutorialEl.style.display = 'none';

    const holding = g.input.is('interact');
    let prompt = '';
    for (const r of this.relays) {
      if (r.cut) continue;
      const d = Math.hypot(p.position.x - r.pos.x, p.position.z - r.pos.z);
      if (d < 3.6 && Math.abs(p.position.y - r.pos.y) < 2.5) {
        if (holding) {
          r.progress += dt / CUT_TIME;
          prompt = tt(g, 'harborCutting', r.id, Math.min(100, Math.round(r.progress * 100)));
          if (r.progress >= 1) this._cut(r);
        } else {
          r.progress = Math.max(0, r.progress - dt / CUT_TIME);
          prompt = tt(g, 'harborHoldF', r.id);
        }
      } else r.progress = Math.max(0, r.progress - dt / (CUT_TIME * 2));
    }

    if (this.stage >= 3) {
      const d = Math.hypot(p.position.x - EXTRACTION.x, p.position.z - EXTRACTION.z);
      if (d < 4 && Math.abs(p.position.y) < 2.5) {
        this._done = true;
        g.mode.score[0] = 3;
        this.radio(tt(g, 'radioExtract'));
        g.match.end();
        return;
      }
      prompt = prompt || tt(g, 'harborExtractDist', Math.round(d));
    }
    if (prompt || this._promptShown) g.hud.prompt(prompt);
    this._promptShown = !!prompt;
  }

  _cut(r) {
    r.cut = true; r.progress = 1;
    this.stage++;
    r.beacon.material.color.set(0x4ce0a0);
    r.ring.material.color.set(0x4ce0a0);
    r.label.visible = false;
    const g = this.game;
    g.mode.score[0] = this.stage;
    // Reward: heal + resupply, then the next wave of defenders gets sharper.
    g.player.health = Math.min(g.player.maxHealth, g.player.health + 40);
    const w = g.currentWeapon;
    if (w) w.reserve = Math.max(w.reserve, w.stats.reserve);
    this.applyDifficulty();
    this._objective();
    if (this.stage >= 3) {
      this._exRing.visible = true; this._exLabel.visible = true;
      this.radio(tt(g, 'radioAllCut'));
    } else {
      this.radio(tt(g, 'radioCut', r.id, this.stage));
    }
  }
}
