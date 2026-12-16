// Top-level modules: Arena （个人竞技） / Extraction （撤离） / Sandbox （沙盒） / Profile （个人）.
// Showcase viewers render CC0 map packs and the operator model with plain three.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import {
  buildTarkovMap, heightAt, CITY_WALLS, CITY_FLOORS, CITY_RAMPS,
  CITY_ENTERABLE, CITY_TARGETS, CITY_SPAWN,
} from '../world/TarkovMap.js';

export const MODULES = ['arena', 'extraction', 'sandbox', 'profile'];

const MAPS = {
  extraction: [
    { big: true, key: 'mapTarkov' },
    { file: './assets/maps/extraction-outpost.glb', key: 'mapOutpost' },
    { file: './assets/maps/extraction-pad.glb', key: 'mapPad' },
  ],
  sandbox: [{ file: './assets/maps/sandbox-island.glb', key: 'mapIsland' }],
};

export const OUTFITS = [
  { id: 'olive', color: 0x5a6148 }, { id: 'desert', color: 0xb59a6a }, { id: 'black', color: 0x23262a },
  { id: 'navy', color: 0x2c3e57 }, { id: 'rust', color: 0x8a4a2b }, { id: 'snow', color: 0xd8dde2 },
];
export const SKINS = [
  { id: 'factory', color: null }, { id: 'gold', color: 0xd4af37 }, { id: 'crimson', color: 0x9e1b1b },
  { id: 'azure', color: 0x1f5fa8 }, { id: 'violet', color: 0x6a3fa0 }, { id: 'camo', color: 0x4a5d3a },
];

/** Orbit showcase viewer bound to a canvas; call dispose() when leaving the page. */
export class Showcase {
  constructor(canvas, { sky = 0x0d141b, fog = true } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(sky);
    if (fog) this.scene.fog = new THREE.Fog(sky, 260, 2400);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 5000);
    const sun = new THREE.DirectionalLight(0xfff2dd, 3.2);
    sun.position.set(40, 60, 25); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = sun.shadow.camera.bottom = -850;
    sun.shadow.camera.right = sun.shadow.camera.top = 850;
    sun.shadow.camera.far = 2600; sun.position.set(700, 950, 420);
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 1.6;
    this.sun = sun;
    this.hemi = new THREE.HemisphereLight(0xbfd4e6, 0x3a352c, 1.35);
    this.scene.add(sun, this.hemi);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1600, 48),
      new THREE.MeshStandardMaterial({ color: 0x2e332a, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true;
    ground.name = '__ground'; this.scene.add(ground);
    this.theta = 0.6; this.phi = 1.18; this.radius = 60; this.target = new THREE.Vector3(0, 2, 0);
    this.auto = true; this.raf = 0; this.disposed = false;
    this.walk = null; this.onWalkHud = null; this._lastT = performance.now();
    this._onKey = (e) => this._key(e, true);
    this._onKeyUp = (e) => this._key(e, false);
    this._onMouse = (e) => {
      if (!this.walk || document.pointerLockElement !== this.canvas) return;
      this.walk.yaw -= e.movementX * 0.0021;
      this.walk.pitch = THREE.MathUtils.clamp(this.walk.pitch - e.movementY * 0.0021, -1.45, 1.45);
    };
    window.addEventListener('keydown', this._onKey);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouse);
    canvas.addEventListener('mousedown', () => {
      if (!this.walk) return;
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock();
      else this._fire();
    });
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; this.auto = false; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.theta -= (e.clientX - drag[0]) * 0.005;
      this.phi = THREE.MathUtils.clamp(this.phi - (e.clientY - drag[1]) * 0.005, 0.15, 1.5);
      drag = [e.clientX, e.clientY];
    });
    canvas.addEventListener('pointerup', () => { drag = null; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.radius = THREE.MathUtils.clamp(this.radius * (e.deltaY > 0 ? 1.1 : 0.9), 2, 2600);
    }, { passive: false });
    this._resize();
    this._loop();
  }
  // ---------- first-person walk / combat inside enterable towers ----------
  _key(e, down) {
    const wk = this.walk; if (!wk) return;
    const k = e.key.toLowerCase();
    if ([' ', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
    wk.keys[k] = down;
    if (!down) return;
    if (k === 'r') wk.ammo = 30;
    if (k === 'f' && wk.lamp) wk.lamp.visible = !wk.lamp.visible;
    if (k === 't' && CITY_ENTERABLE.length) { // cycle tower entrances
      wk.towerIdx = ((wk.towerIdx ?? -1) + 1) % CITY_ENTERABLE.length;
      const t = CITY_ENTERABLE[wk.towerIdx];
      wk.pos.set(t.doorX, 0, t.doorZ + t.front * 4);
      wk.pos.y = this._groundY(wk.pos.x, wk.pos.z, 60);
      wk.yaw = t.front > 0 ? 0 : Math.PI; wk.vy = 0;
      this._hud(`${t.name} · ${t.floors}层可进入 · ${(t.floorTypes || []).map((n, i2) => `${i2 + 1}F${n}`).join(' ')}`);
    }
  }
  _hud(extra = '') {
    const wk = this.walk; if (!wk || !this.onWalkHud) return;
    this.onWalkHud(`弹药 ${wk.ammo}/30 · 靶 ${wk.hits}/${CITY_TARGETS.length}${extra ? ' · ' + extra : ''}`);
  }
  _grid() {
    if (this._wallGrid) return this._wallGrid;
    const g = new Map(), cell = 24;
    CITY_WALLS.forEach((w, i) => {
      for (let gx = Math.floor(w.minX / cell); gx <= Math.floor(w.maxX / cell); gx++)
        for (let gz = Math.floor(w.minZ / cell); gz <= Math.floor(w.maxZ / cell); gz++) {
          const key = gx + ',' + gz;
          if (!g.has(key)) g.set(key, []);
          g.get(key).push(i);
        }
    });
    return (this._wallGrid = { g, cell });
  }
  _nearWalls(x, z) {
    const { g, cell } = this._grid();
    return (g.get(Math.floor(x / cell) + ',' + Math.floor(z / cell)) || []).map(i => CITY_WALLS[i]);
  }
  _groundY(x, z, feetY) {
    let best = heightAt(x, z);
    const cap = feetY + 0.56;
    for (const f of CITY_FLOORS)
      if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ && f.y <= cap && f.y > best) best = f.y;
    for (const r of CITY_RAMPS) {
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const c = r.axis === 'x' ? x : z;
      const y = r.y0 + (r.y1 - r.y0) * THREE.MathUtils.clamp((c - r.from) / (r.to - r.from), 0, 1);
      if (y <= cap && y > best) best = y;
    }
    for (const w of this._nearWalls(x, z)) // stand on crates/desks/cars/cover
      if (x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ && w.maxY <= cap && w.maxY > best) best = w.maxY;
    return best;
  }
  startWalk() {
    this.auto = false;
    const pos = new THREE.Vector3(CITY_SPAWN.x, 0, CITY_SPAWN.z);
    pos.y = this._groundY(pos.x, pos.z, 60);
    const lamp = new THREE.SpotLight(0xffe6c0, 260, 55, 0.62, 0.45, 1.6);
    this.scene.add(lamp, lamp.target);
    this.walk = {
      pos, vy: 0, yaw: 0, pitch: 0, keys: {}, ammo: 30, hits: 0, lamp, towerIdx: -1, grounded: true,
    };
    this._addTargets();
    this.canvas.requestPointerLock?.();
    this._hud('WASD移动 · Shift疾跑 · 空格跳 · 点击开枪 · R换弹 · F手电 · T换楼');
  }
  stopWalk() {
    if (this.walk?.lamp) { this.scene.remove(this.walk.lamp, this.walk.lamp.target); }
    this.walk = null; this.auto = true;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }
  _addTargets() {
    if (this._targets) return;
    this._targets = CITY_TARGETS.map((t) => {
      const g = new THREE.Group();
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.07),
        new THREE.MeshStandardMaterial({ color: 0x2e3236, roughness: .8 }));
      const ring = new THREE.Mesh(new THREE.CircleGeometry(0.21, 24),
        new THREE.MeshBasicMaterial({ color: 0xd83a2a }));
      ring.position.z = 0.045;
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.08, 16),
        new THREE.MeshBasicMaterial({ color: 0xf2ead8 }));
      dot.position.z = 0.05;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x555a5e, roughness: .7, metalness: .5 }));
      post.position.y = -0.95;
      g.add(board, ring, dot, post);
      g.position.set(t.x, t.y, t.z);
      g.lookAt(CITY_SPAWN.x, t.y, CITY_SPAWN.z);
      this.scene.add(g);
      return { g, t, down: false };
    });
  }
  _fire() {
    const wk = this.walk; if (!wk) return;
    if (wk.ammo <= 0) { wk.ammo = 30; this._hud('换弹'); return; }
    wk.ammo--;
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const origin = this.camera.position.clone();
    // nearest wall AABB hit (slab method over nearby + far towers via grid ray march)
    let bestT = 220, bestPoint = origin.clone().addScaledVector(dir, 220);
    const seen = new Set();
    for (let s = 0; s <= 220; s += 12) {
      const px = origin.x + dir.x * s, pz = origin.z + dir.z * s;
      for (const w of this._nearWalls(px, pz)) {
        if (seen.has(w)) continue; seen.add(w);
        let tmin = 0, tmax = bestT, ok = true;
        for (const [o, dd, lo, hi] of [
          [origin.x, dir.x, w.minX, w.maxX], [origin.y, dir.y, w.minY, w.maxY], [origin.z, dir.z, w.minZ, w.maxZ]]) {
          if (Math.abs(dd) < 1e-8) { if (o < lo || o > hi) { ok = false; break; } }
          else {
            let t1 = (lo - o) / dd, t2 = (hi - o) / dd;
            if (t1 > t2) [t1, t2] = [t2, t1];
            tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
            if (tmin > tmax) { ok = false; break; }
          }
        }
        if (ok && tmin > 0.1 && tmin < bestT) { bestT = tmin; bestPoint = origin.clone().addScaledVector(dir, tmin); }
      }
    }
    // practice targets
    for (const tg of this._targets || []) {
      if (tg.down) continue;
      const c = new THREE.Vector3(tg.t.x, tg.t.y, tg.t.z);
      const tc = c.clone().sub(origin).dot(dir);
      if (tc > 0 && tc < bestT && origin.clone().addScaledVector(dir, tc).distanceTo(c) < 0.42) {
        tg.down = true; tg.g.rotation.x = -1.35; wk.hits++;
        bestT = tc; bestPoint = c;
        this._hud('命中靶');
      }
    }
    // tracer + impact flash
    const from = origin.clone().add(new THREE.Vector3(0.18, -0.16, 0).applyQuaternion(this.camera.quaternion));
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([from, bestPoint]),
      new THREE.LineBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.9 }));
    this.scene.add(line);
    const flash = new THREE.PointLight(0xffc37a, 60, 14, 1.8);
    flash.position.copy(bestPoint); this.scene.add(flash);
    setTimeout(() => { this.scene.remove(line, flash); line.geometry.dispose(); }, 70);
    this._hud();
  }
  _stepWalk(dt) {
    const wk = this.walk, k = wk.keys;
    const fwd = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0);
    const strafe = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0);
    const speed = (k.shift ? 8.6 : 5.2);
    const sin = Math.sin(wk.yaw), cos = Math.cos(wk.yaw);
    let mx = (-sin * fwd + cos * strafe), mz = (-cos * fwd - sin * strafe);
    const ml = Math.hypot(mx, mz) || 1;
    mx = mx / ml * speed * dt * (fwd || strafe ? 1 : 0);
    mz = mz / ml * speed * dt * (fwd || strafe ? 1 : 0);
    const R = 0.36;
    const collide = (axis) => {
      if ((axis === 'x' && !mx) || (axis === 'z' && !mz)) return;
      for (const w of this._nearWalls(wk.pos.x, wk.pos.z)) {
        if (w.maxY <= wk.pos.y + 0.62 || w.minY >= wk.pos.y + 1.45) continue; // step-over / overhead
        if (wk.pos.x + R <= w.minX || wk.pos.x - R >= w.maxX ||
            wk.pos.z + R <= w.minZ || wk.pos.z - R >= w.maxZ) continue;
        // push out the nearest side (movement-direction push can teleport
        // the player across a long wall segment when clipping a corner)
        if (axis === 'x') {
          const west = w.minX - R, east = w.maxX + R, before = wk.pos.x;
          wk.pos.x = Math.abs(wk.pos.x - west) < Math.abs(wk.pos.x - east) ? west : east;
          if (Math.abs(wk.pos.x - before) > 1.2) console.warn('collideX jump', before, wk.pos.x, wk.pos.y, wk.pos.z, w);
        } else {
          const north = w.minZ - R, south = w.maxZ + R, before = wk.pos.z;
          wk.pos.z = Math.abs(wk.pos.z - north) < Math.abs(wk.pos.z - south) ? north : south;
          if (Math.abs(wk.pos.z - before) > 1.2) console.warn('collideZ jump', before, wk.pos.z, wk.pos.x, wk.pos.y, w);
        }
      }
    };
    wk.pos.x += mx; collide('x');
    wk.pos.z += mz; collide('z');
    // gravity / ground (terrain, slabs, stair ramps, cover tops)
    const gh = this._groundY(wk.pos.x, wk.pos.z, wk.pos.y);
    if (wk.grounded && k[' ']) { wk.vy = 6.4; wk.grounded = false; }
    if (!wk.grounded || wk.pos.y > gh + 0.02) {
      wk.vy -= 21 * dt;
      wk.pos.y += wk.vy * dt;
      if (wk.pos.y <= gh) { wk.pos.y = gh; wk.vy = 0; wk.grounded = true; }
    } else { wk.pos.y = gh; wk.vy = 0; wk.grounded = true; }
    this.camera.position.set(wk.pos.x, wk.pos.y + 1.62, wk.pos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(wk.pitch, wk.yaw, 0);
    if (wk.lamp) {
      wk.lamp.position.copy(this.camera.position);
      const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
      wk.lamp.target.position.copy(this.camera.position).addScaledVector(dir, 24);
    }
  }
  _resize() {
    const w = this.canvas.clientWidth || 800, h = this.canvas.clientHeight || 450;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  _loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this._loop);
    const now = performance.now();
    const dt = Math.min((now - this._lastT) / 1000, 0.05); this._lastT = now;
    if (this.walk) this._stepWalk(dt);
    else {
      if (this.auto) this.theta += 0.0016;
      const sp = Math.sin(this.phi);
      this.camera.position.set(
        this.target.x + this.radius * sp * Math.sin(this.theta),
        this.target.y + this.radius * Math.cos(this.phi),
        this.target.z + this.radius * sp * Math.cos(this.theta));
      this.camera.lookAt(this.target);
    }
    if (this.mixer) this.mixer.update(1 / 60);
    this.renderer.render(this.scene, this.camera);
  };
  async load(file, { fit = true } = {}) {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(file);
    if (this.disposed) return null;
    const root = gltf.scene;
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.scene.add(root);
    if (gltf.animations?.length) {
      this.mixer = new THREE.AnimationMixer(root);
      const idle = gltf.animations.find((a) => /idle/i.test(a.name)) || gltf.animations[0];
      this.mixer.clipAction(idle).play();
    }
    if (fit) this.frame(root);
    return root;
  }
  frame(root) {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    this.target.copy(box.getCenter(new THREE.Vector3()));
    this.radius = Math.max(size.x, size.y, size.z) * 0.78; this.phi = Math.min(this.phi, 1.02);
  }
  clear() {
    for (const o of [...this.scene.children]) {
      if (o.isLight || o.name === '__ground') continue;
      this.scene.remove(o);
    }
    this.mixer = null;
  }
  dispose() {
    this.disposed = true;
    this.stopWalk();
    window.removeEventListener('keydown', this._onKey);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouse);
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}

export function mapPageHtml(T, mod) {
  const maps = MAPS[mod];
  return `<div class="card hero"><h3>${T('mod_' + mod)}<span class="gfxbadge">${T('modShowcase')}</span></h3>
    <div class="moddesc">${T('mod_' + mod + '_desc')}</div>
    <div class="seg mapseg">${maps.map((m, i) => `<button data-map="${mod}:${i}" class="${i === 0 ? 'on' : ''}">${T(m.key)}</button>`).join('')}
    ${mod === 'extraction' ? `<button id="walkBtn">${T('walkEnter')}</button>` : ''}</div>
    <div class="mapwrap"><canvas class="showcase" id="mapCanvas"></canvas><div class="crosshair" id="crosshair" hidden>+</div></div>
    <div class="modhint" id="mapHint">${T('modHint')} · ${T('modCredit')}</div></div>`;
}

export function profilePageHtml(T, s) {
  const p = s.profile || {};
  const sw = (list, attr, cur) => list.map((o) =>
    `<button class="swatch ${cur === o.id ? 'on' : ''}" data-${attr}="${o.id}" title="${T(attr + '_' + o.id)}" style="--c:${o.color ? '#' + o.color.toString(16).padStart(6, '0') : '#888'}"></button>`).join('');
  const slider = (key, label, v) => `<label>${label}</label><div class="rng"><input type="range" data-face="${key}" min="0.8" max="1.25" step="0.01" value="${v ?? 1}"></div><span class="val">${Math.round((v ?? 1) * 100)}</span>`;
  return `<div class="card hero"><h3>${T('mod_profile')}<span class="gfxbadge">${T('modShowcase')}</span></h3>
    <div class="profilegrid">
      <div><canvas class="showcase tall" id="charCanvas"></canvas><div class="modhint">${T('modHint')}</div></div>
      <div class="profilectl">
        <h4>${T('outfit')}</h4><div class="swatches">${sw(OUTFITS, 'outfit', p.outfit || 'olive')}</div>
        <h4>${T('face')}</h4><div class="opts">
          ${slider('headW', T('faceHeadW'), p.headW)}${slider('headH', T('faceHeadH'), p.headH)}${slider('jaw', T('faceJaw'), p.jaw)}
        </div>
        <h4>${T('weaponSkin')}</h4><canvas class="showcase short" id="skinCanvas"></canvas>
        <div class="swatches">${sw(SKINS, 'skin', p.skin || 'factory')}</div>
      </div>
    </div></div>`;
}

function tint(root, color) {
  root?.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    for (const m of [].concat(o.material)) {
      if (!m.color) continue;
      if (m.userData.base === undefined) m.userData.base = m.color.getHex();
      m.color.setHex(color ?? m.userData.base);
      if (color === 0xd4af37) { m.metalness = 0.9; m.roughness = 0.3; }
    }
  });
}

/** Wire a module page after Menu renders it. Returns dispose fn. */
export function bindModulePage(menu, mod) {
  const T = menu.T, s = menu.s;
  const views = [];
  if (mod === 'extraction' || mod === 'sandbox') {
    const canvas = menu.main.querySelector('#mapCanvas');
    if (!canvas) return () => {};
    const view = new Showcase(canvas, { sky: mod === 'sandbox' ? 0x87b5d6 : 0x141a16 });
    views.push(view);
    const show = async (i) => {
      view.clear();
      canvas.dataset.loading = '1';
      try {
        if (MAPS[mod][i].big) {
          // photo grade for the 1400m map: Poly Haven CC0 HDRI sky + IBL, haze fog
          view.scene.fog = new THREE.Fog(0xb4b6ae, 480, 3100);
          view.sun.color.set(0xfff0da); view.sun.intensity = 2.3;
          view.sun.shadow.mapSize.set(4096, 4096);
          if (view.sun.shadow.map) { view.sun.shadow.map.dispose(); view.sun.shadow.map = null; }
          view.hemi.intensity = 0.32;
          view.renderer.toneMappingExposure = 1.02;
          const [m, hdri] = await Promise.all([
            buildTarkovMap(),
            new RGBELoader().loadAsync('./assets/hdri/autumn_field_puresky_2k.hdr').catch(() => null),
          ]);
          if (hdri) {
            hdri.mapping = THREE.EquirectangularReflectionMapping;
            view.scene.environment = hdri;
            view.scene.environmentIntensity = 0.55;
            view.scene.background = hdri;
            view.scene.backgroundIntensity = 0.85;
            view.scene.backgroundBlurriness = 0.22;
          } else view.scene.background = new THREE.Color(0xa9b1ae);
          view.scene.add(m); view.frame(m);
        }
        else {
          view.scene.environment = null;
          view.scene.background = new THREE.Color(mod === 'sandbox' ? 0x87b5d6 : 0x141a16);
          view.scene.fog = new THREE.Fog(mod === 'sandbox' ? 0x87b5d6 : 0x141a16, 260, 2400);
          view.sun.color.set(0xfff2dd); view.sun.intensity = 3.2;
          view.hemi.color.set(0xbfd4e6); view.hemi.groundColor.set(0x3a352c); view.hemi.intensity = 1.35;
          view.renderer.toneMappingExposure = 1.15;
          await view.load(MAPS[mod][i].file);
        }
      } catch (e) { console.error(e); }
      delete canvas.dataset.loading;
    };
    show(0);
    const walkBtn = menu.main.querySelector('#walkBtn');
    const crosshair = menu.main.querySelector('#crosshair');
    const hint = menu.main.querySelector('#mapHint');
    if (walkBtn) walkBtn.addEventListener('click', () => {
      if (view.walk) {
        view.stopWalk(); walkBtn.textContent = T('walkEnter'); walkBtn.classList.remove('on');
        if (crosshair) crosshair.hidden = true;
        if (hint) hint.textContent = `${T('modHint')} · ${T('modCredit')}`;
      } else {
        view.onWalkHud = (txt) => { if (hint) hint.textContent = txt; };
        view.startWalk(); walkBtn.textContent = T('walkExit'); walkBtn.classList.add('on');
        if (crosshair) crosshair.hidden = false;
      }
    });
    menu.main.querySelectorAll('[data-map]').forEach((b) => b.addEventListener('click', () => {
      if (view.walk) walkBtn?.click();
      menu.main.querySelectorAll('[data-map]').forEach((x) => x.classList.toggle('on', x === b));
      show(Number(b.dataset.map.split(':')[1]));
    }));
  }
  if (mod === 'profile') {
    s.profile ||= { outfit: 'olive', skin: 'factory', headW: 1, headH: 1, jaw: 1 };
    const charCanvas = menu.main.querySelector('#charCanvas');
    const skinCanvas = menu.main.querySelector('#skinCanvas');
    const charView = new Showcase(charCanvas, { sky: 0x10161d, fog: false });
    const skinView = new Showcase(skinCanvas, { sky: 0x10161d, fog: false });
    views.push(charView, skinView);
    let soldier = null, head = null, weapon = null;
    const applyFace = () => {
      if (!head) return;
      head.scale.set(s.profile.headW, s.profile.headH, s.profile.jaw);
    };
    charView.load('./assets/models/characters/soldier_tac.glb').then((root) => {
      soldier = root;
      root?.traverse((o) => { if (!head && /head/i.test(o.name)) head = o; });
      tint(soldier, OUTFITS.find((o) => o.id === s.profile.outfit)?.color);
      applyFace();
      charView.radius = 3.4; charView.target.y = 1.0; charView.phi = 1.35;
    }).catch(console.error);
    skinView.load('./assets/models/weapons/m4a1.glb').then((root) => {
      weapon = root;
      tint(weapon, SKINS.find((o) => o.id === s.profile.skin)?.color);
      skinView.phi = 1.35;
    }).catch(console.error);
    const save = () => menu.game && import('./Menu.js').then((m) => m.saveSettings(s));
    menu.main.querySelectorAll('[data-outfit]').forEach((b) => b.addEventListener('click', () => {
      s.profile.outfit = b.dataset.outfit;
      menu.main.querySelectorAll('[data-outfit]').forEach((x) => x.classList.toggle('on', x === b));
      tint(soldier, OUTFITS.find((o) => o.id === s.profile.outfit)?.color); save();
    }));
    menu.main.querySelectorAll('[data-skin]').forEach((b) => b.addEventListener('click', () => {
      s.profile.skin = b.dataset.skin;
      menu.main.querySelectorAll('[data-skin]').forEach((x) => x.classList.toggle('on', x === b));
      tint(weapon, SKINS.find((o) => o.id === s.profile.skin)?.color); save();
    }));
    menu.main.querySelectorAll('[data-face]').forEach((el) => el.addEventListener('input', () => {
      s.profile[el.dataset.face] = parseFloat(el.value);
      el.closest('.opts').querySelectorAll('.val')[['headW', 'headH', 'jaw'].indexOf(el.dataset.face)].textContent = Math.round(el.value * 100);
      applyFace(); save();
    }));
  }
  return () => views.forEach((v) => v.dispose());
}
