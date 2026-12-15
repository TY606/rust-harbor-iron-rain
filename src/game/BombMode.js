import * as THREE from 'three';
import { tt } from '../ui/i18n.js';

/**
 * 5v5 Bomb / 爆破模式 — round-based plant & defuse on Rust Harbor Depot.
 * Player team (0, west spawn) attacks; defenders (1, east spawn) hold
 * A site (container yard, NE) and B site (warehouse, SE) on the bomb-yard
 * map (HarborBombMap). No respawn inside a
 * round. First to 7 rounds. Attackers win by elimination or detonation;
 * defenders win by elimination, defuse, or round time expiring.
 */
export const BOMB_SITES = [
  { id: 'A', nameKey: 'bombSiteA', pos: new THREE.Vector3(35, 0, -28), radius: 6 },
  { id: 'B', nameKey: 'bombSiteB', pos: new THREE.Vector3(36, 0, 28), radius: 6 },
];
const ROUND_TIME = 100;
const BOMB_TIME = 40;
const PLANT_TIME = 3.2;
const DEFUSE_TIME = 5;
const FREEZE_TIME = 3;
const INTERMISSION = 4.5;

function labelSprite(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.translate(128, 128); x.rotate(Math.PI / 4);
  x.fillStyle = 'rgba(10,14,18,0.72)'; x.fillRect(-62, -62, 124, 124);
  x.strokeStyle = color; x.lineWidth = 7; x.strokeRect(-62, -62, 124, 124);
  x.rotate(-Math.PI / 4);
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 104px sans-serif'; x.fillText(text, 0, 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(2.6, 2.6, 1); s.renderOrder = 30;
  return s;
}

export class BombMode {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.visible = false;
    game.renderer.scene.add(this.group);
    this._built = false;
    this.sites = BOMB_SITES;
    this.phase = 'idle'; // freeze | live | planted | intermission
    this.round = 0;
    this.timer = 0;
    this.bombTimer = 0;
    this.plantedSite = null;
    this.plantProgress = 0;
    this.defuseProgress = 0;
    this._botPlantT = 0;
    this._botDefuseT = 0;
    this._beepT = 0;
    const el = document.createElement('div');
    el.id = 'bombObjective';
    el.style.cssText = 'position:fixed;top:86px;left:50%;transform:translateX(-50%);z-index:40;'
      + 'font:600 18px Rajdhani,sans-serif;letter-spacing:.14em;color:#ffd98a;text-align:center;'
      + 'text-shadow:0 1px 6px #000,0 0 18px rgba(255,180,60,.35);pointer-events:none;display:none';
    document.body.appendChild(el);
    this.objectiveEl = el;
  }

  build() {
    if (this._built) return;
    this._built = true;
    for (const site of BOMB_SITES) {
      const g = new THREE.Group(); g.position.copy(site.pos); this.group.add(g);
      const ring = new THREE.Mesh(new THREE.RingGeometry(site.radius - 0.45, site.radius, 56),
        new THREE.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; g.add(ring);
      const label = labelSprite(site.id, '#ff7a5c'); label.position.y = 10; label.scale.set(4.2, 4.2, 1); g.add(label);
      // Crate stack marking the plant spot.
      const crateMat = new THREE.MeshStandardMaterial({ color: 0x5a4a30, roughness: 0.85 });
      for (const [x, y, z, s] of [[0, 0.45, 0, 0.9], [0.15, 1.3, -0.1, 0.75]]) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
        crate.position.set(x, y, z); crate.rotation.y = 0.3; crate.castShadow = true; g.add(crate);
      }
      Object.assign(site, { ring, label });
    }
    // Planted bomb device: a real C4 charge — case, three explosive
    // blocks, detonator wires, keypad + live countdown screen, blinking
    // arming light. Big enough to read at a glance (was a tiny dark box).
    const bomb = new THREE.Group();
    const caseMat = new THREE.MeshStandardMaterial({ color: 0x2b2f26, roughness: 0.55, metalness: 0.35 });
    const c4Mat = new THREE.MeshStandardMaterial({ color: 0xb8a888, roughness: 0.9 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x14171b, roughness: 0.45, metalness: 0.6 });
    const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 0.52), caseMat);
    caseMesh.position.y = 0.09; caseMesh.castShadow = true; bomb.add(caseMesh);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.05, 0.56), darkMat);
    lid.position.y = 0.025; bomb.add(lid);
    for (let i = 0; i < 3; i++) {
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.4), c4Mat);
      block.position.set(-0.24 + i * 0.24, 0.22, 0.02); block.castShadow = true; bomb.add(block);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.12, 0.07),
        new THREE.MeshStandardMaterial({ color: 0x6b2020, roughness: 0.7 }));
      strap.position.set(-0.24 + i * 0.24, 0.225, 0.02); bomb.add(strap);
    }
    // Detonator caps + coloured wires into the timer unit.
    const wireCols = [0xd43a2a, 0x2a6ad4, 0xe8c832];
    for (let i = 0; i < 3; i++) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.09, 8),
        new THREE.MeshStandardMaterial({ color: 0xc0c4c8, roughness: 0.3, metalness: 0.9 }));
      cap.position.set(-0.24 + i * 0.24, 0.3, -0.1); bomb.add(cap);
      const pts = [new THREE.Vector3(-0.24 + i * 0.24, 0.34, -0.1),
        new THREE.Vector3(-0.1 + i * 0.08, 0.42, -0.24), new THREE.Vector3(0.22, 0.34, -0.2)];
      const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.008, 5),
        new THREE.MeshStandardMaterial({ color: wireCols[i], roughness: 0.6 }));
      bomb.add(wire);
    }
    // Timer unit with live countdown screen + keypad.
    const timer = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.24), darkMat);
    timer.position.set(0.18, 0.3, -0.14); timer.rotation.x = -0.35; bomb.add(timer);
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 96;
    this._bombScreenCtx = sc.getContext('2d');
    this._bombScreenTex = new THREE.CanvasTexture(sc);
    this._bombScreenTex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.1),
      new THREE.MeshBasicMaterial({ map: this._bombScreenTex }));
    screen.position.set(0.18, 0.352, -0.155); screen.rotation.x = -Math.PI / 2 - 0.35; bomb.add(screen);
    this._drawBombScreen(40);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
      const key = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.5 }));
      key.position.set(-0.28 + c * 0.05, 0.185, -0.19 + r * 0.045); bomb.add(key);
    }
    this._bombLight = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    this._bombLight.position.set(0.34, 0.36, -0.22); bomb.add(this._bombLight);
    this._bombGlow = new THREE.PointLight(0xff4030, 0, 6, 2);
    this._bombGlow.position.set(0, 0.5, 0); bomb.add(this._bombGlow);
    // Pulsing danger ring so the planted charge reads from across the site.
    this._bombRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 40),
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false }));
    this._bombRing.rotation.x = -Math.PI / 2; this._bombRing.position.y = 0.05; bomb.add(this._bombRing);
    bomb.visible = false;
    this.group.add(bomb);
    this.bombMesh = bomb;
  }

  start() {
    this.build();
    this.group.visible = true;
    this.round = 0;
    this.game.mode.score = [0, 0];
    this._startRound();
  }

  stop() {
    this.group.visible = false;
    this.objectiveEl.style.display = 'none';
    this.phase = 'idle';
  }

  _startRound() {
    const g = this.game;
    this.round++;
    this.phase = 'freeze';
    this.timer = FREEZE_TIME;
    this.plantedSite = null;
    this.plantProgress = 0;
    this.defuseProgress = 0;
    this._botPlantT = 0;
    this._botDefuseT = 0;
    if (this.bombMesh) this.bombMesh.visible = false;
    for (const s of BOMB_SITES) s.ring.material.color.set(0xff5a3c);
    // Respawn everyone at team spawns with full kit.
    for (const b of g.bots) g.spawnBot(b);
    if (!g.player.alive || this.round > 1) g.spawnPlayer();
    else { g.player.health = g.player.maxHealth; }
    g.grenades = 2;
    this._objective(tt(g, 'bombReadyObj', this.round, FREEZE_TIME));
    g.hud.banner(tt(g, 'bombRoundBanner', this.round), tt(g, 'bombScoreSub', g.mode.score[0], g.mode.score[1]), 3, 'ally');
  }

  _objective(text) {
    this.objectiveEl.style.display = 'block';
    this.objectiveEl.textContent = text;
  }

  aliveCount(team) {
    return this.game.actors.filter((a) => a.alive && a.team === team).length;
  }

  siteAt(pos) {
    return BOMB_SITES.find((s) => Math.hypot(pos.x - s.pos.x, pos.z - s.pos.z) < s.radius && Math.abs(pos.y - s.pos.y) < 3) ?? null;
  }

  /** Where a bot should head when it has no contact (called from Bot). */
  botObjective(bot) {
    const g = this.game;
    if (this.phase === 'planted' && this.plantedSite) {
      // Defenders retake the planted site; attackers hold around it.
      const c = this.plantedSite.pos;
      const spread = bot.team === 1 ? 2.5 : 7;
      const a = (bot._bombSlot ??= Math.random() * Math.PI * 2);
      return g.nav?.closest(new THREE.Vector3(c.x + Math.cos(a) * spread, 0, c.z + Math.sin(a) * spread)) ?? c.clone();
    }
    if (bot.team === 0) {
      // Attackers split: most to the chosen site, rest probe the other.
      const site = BOMB_SITES[bot._bombSite ?? 0];
      const a = (bot._bombSlot ??= Math.random() * Math.PI * 2);
      return g.nav?.closest(new THREE.Vector3(site.pos.x + Math.cos(a) * 3.5, 0, site.pos.z + Math.sin(a) * 3.5)) ?? site.pos.clone();
    }
    // Defenders hold their assigned site.
    const site = BOMB_SITES[bot._bombSite ?? 0];
    const a = (bot._bombSlot ??= Math.random() * Math.PI * 2);
    return g.nav?.closest(new THREE.Vector3(site.pos.x + Math.cos(a) * 5, 0, site.pos.z + Math.sin(a) * 5)) ?? site.pos.clone();
  }

  _assignSites() {
    // Attackers commit to one site per round (random), 3+player main, 1 probe.
    const main = Math.random() < 0.5 ? 0 : 1;
    let atk = 0, def = 0;
    for (const b of this.game.bots) {
      b._bombSlot = Math.random() * Math.PI * 2;
      if (b.team === 0) b._bombSite = atk++ < 3 ? main : 1 - main;
      else b._bombSite = def++ % 2; // 3/2 split across sites (5 defenders)
    }
    this._mainSite = main;
  }

  _endRound(winner, reason) {
    const g = this.game;
    if (this.phase === 'intermission') return;
    g.mode.score[winner]++;
    this.phase = 'intermission';
    this.timer = INTERMISSION;
    const won = winner === g.player.team;
    g.hud.banner(tt(g, won ? 'bombRoundWin' : 'bombRoundLose'), `${tt(g, reason)} · ${tt(g, 'bombScoreSub', g.mode.score[0], g.mode.score[1])}`, 3.5, won ? 'ally' : 'enemy');
    this._objective(`${tt(g, reason)} — ${tt(g, 'bombScoreSub', g.mode.score[0], g.mode.score[1])}`);
    if (g.mode.score[winner] >= 7) {
      this.phase = 'idle';
      g.match.end();
    }
  }

  _drawBombScreen(t) {
    const x = this._bombScreenCtx; if (!x) return;
    x.fillStyle = '#160404'; x.fillRect(0, 0, 256, 96);
    x.fillStyle = '#ff2a1a'; x.font = 'bold 64px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('0:' + String(Math.max(0, Math.ceil(t))).padStart(2, '0'), 128, 50);
    this._bombScreenTex.needsUpdate = true;
  }

  _detonate() {
    const g = this.game, pos = this.plantedSite.pos.clone().setY(0.6);
    // Mega explosion: 3.2x grenade scale + expanding shockwave ring.
    g.explode(pos, null, 'frag', 3.2);
    g.effects.explosion(pos.clone().setY(2.2), 2.2);
    g.fpcam.addTrauma(0.9);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64),
      new THREE.MeshBasicMaterial({ color: 0xffc080, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(pos).setY(0.4);
    g.renderer.scene.add(ring);
    this._shock = { ring, t: 0 };
    if (this.bombMesh) this.bombMesh.visible = false;
  }

  _plant(site, byPlayer) {
    this.plantedSite = site;
    this.phase = 'planted';
    this.bombTimer = BOMB_TIME;
    this._beepT = 0;
    site.ring.material.color.set(0xff3b30);
    this.bombMesh.position.copy(site.pos).add(new THREE.Vector3(-1.7, 0, 1.7)); this.bombMesh.rotation.y = 0.6; this.bombMesh.scale.setScalar(1.7);
    this.bombMesh.visible = true;
    this.game.hud.banner(tt(this.game, 'bombPlanted'), tt(this.game, 'bombPlantedSub', tt(this.game, site.nameKey), BOMB_TIME), 3, 'ally');
    this.game.audio?.ui?.('streak');
  }

  update(dt) {
    const g = this.game, p = g.player;
    if (this.phase === 'idle') return;
    const atkAlive = this.aliveCount(0), defAlive = this.aliveCount(1);
    if (this._shock) {
      this._shock.t += dt;
      const k = this._shock.t / 0.9;
      if (k >= 1) { this._shock.ring.removeFromParent(); this._shock = null; }
      else { const r = 2 + k * 30; this._shock.ring.scale.set(r, r, 1); this._shock.ring.material.opacity = 0.9 * (1 - k); }
    }

    if (this.phase === 'freeze') {
      this.timer -= dt;
      this._objective(tt(g, 'bombFreezeObj', this.round, Math.max(0, this.timer).toFixed(0)));
      if (this.timer <= 0) {
        this.phase = 'live';
        this.timer = ROUND_TIME;
        this._assignSites();
        g.hud.banner(tt(g, 'bombRoundStart'), tt(g, 'bombRoundStartSub'), 2.5, 'ally');
      }
      return;
    }
    if (this.phase === 'intermission') {
      this.timer -= dt;
      if (this.timer <= 0) this._startRound();
      return;
    }

    // Elimination checks.
    if (this.phase === 'live') {
      if (defAlive === 0) return this._endRound(0, 'bombDefEliminated');
      if (atkAlive === 0) return this._endRound(1, 'bombAtkEliminated');
      this.timer -= dt;
      if (this.timer <= 0) return this._endRound(1, 'bombTimeUp');
      this._objective(tt(g, 'bombLiveObj', Math.ceil(this.timer), atkAlive, defAlive));
    } else if (this.phase === 'planted') {
      if (defAlive === 0) return this._endRound(0, 'bombDefEliminated');
      this.bombTimer -= dt;
      this._beepT -= dt;
      const interval = this.bombTimer < 10 ? 0.25 : this.bombTimer < 20 ? 0.5 : 1;
      if (this._beepT <= 0) {
        this._beepT = interval;
        this._bombLight.material.color.set(0xff3b30); if (this._bombGlow) this._bombGlow.intensity = 14;
        g.audio?.click?.('switch', this.plantedSite.pos, 0.7);
      } else if (this._beepT < interval - 0.12) { this._bombLight.material.color.set(0x551210); if (this._bombGlow) this._bombGlow.intensity = 0; }
      this._objective(tt(g, 'bombPlantedObj', tt(g, this.plantedSite.nameKey), Math.max(0, this.bombTimer).toFixed(0), atkAlive, defAlive));
      this._drawBombScreen(this.bombTimer);
      if (this._bombRing) { const k = 1 + 0.18 * Math.sin(g.time * 6); this._bombRing.scale.set(k, k, 1); }
      if (this.bombTimer <= 0) {
        this._detonate();
        return this._endRound(0, 'bombDetonated');
      }
    }

    // Player plant (hold F inside a site).
    let prompt = '';
    if (this.phase === 'live' && p.alive) {
      const site = this.siteAt(p.position);
      if (site) {
        if (g.input.is('interact')) {
          this.plantProgress += dt / PLANT_TIME;
          prompt = tt(g, 'bombPlanting', site.id, Math.min(100, Math.round(this.plantProgress * 100)));
          if (this.plantProgress >= 1) { this.plantProgress = 0; this._plant(site, true); }
        } else {
          this.plantProgress = Math.max(0, this.plantProgress - dt / PLANT_TIME);
          prompt = tt(g, 'bombHoldF', tt(g, site.nameKey));
        }
      } else this.plantProgress = Math.max(0, this.plantProgress - dt / PLANT_TIME);
    }

    // Bot plant: an attacker bot standing in a site plants if the player
    // is dead or far away, so rounds resolve without the player.
    if (this.phase === 'live') {
      const planter = g.bots.find((b) => b.alive && b.team === 0 && this.siteAt(b.position));
      if (planter && (!p.alive || p.position.distanceTo(planter.position) > 18)) {
        this._botPlantT += dt;
        if (this._botPlantT >= PLANT_TIME) { this._botPlantT = 0; this._plant(this.siteAt(planter.position), false); }
      } else this._botPlantT = Math.max(0, this._botPlantT - dt);
    }
    // Bot defuse: a defender standing at the planted bomb defuses.
    if (this.phase === 'planted') {
      const defuser = g.bots.find((b) => b.alive && b.team === 1
        && Math.hypot(b.position.x - this.plantedSite.pos.x, b.position.z - this.plantedSite.pos.z) < 2.2);
      if (defuser) {
        this._botDefuseT += dt;
        if (this._botDefuseT >= DEFUSE_TIME) return this._endRound(1, 'bombDefused');
      } else this._botDefuseT = Math.max(0, this._botDefuseT - dt);
    }

    if (prompt || this._promptShown) g.hud.prompt(prompt);
    this._promptShown = !!prompt;
  }
}
