// Top-level modules: Arena （个人竞技） / Extraction （撤离） / Sandbox （沙盒） / Profile （个人）.
// Showcase viewers render CC0 map packs and the operator model with plain three.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { buildTarkovMap } from '../world/TarkovMap.js';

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
  _resize() {
    const w = this.canvas.clientWidth || 800, h = this.canvas.clientHeight || 450;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  _loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this._loop);
    if (this.auto) this.theta += 0.0016;
    const sp = Math.sin(this.phi);
    this.camera.position.set(
      this.target.x + this.radius * sp * Math.sin(this.theta),
      this.target.y + this.radius * Math.cos(this.phi),
      this.target.z + this.radius * sp * Math.cos(this.theta));
    this.camera.lookAt(this.target);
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
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}

export function mapPageHtml(T, mod) {
  const maps = MAPS[mod];
  return `<div class="card hero"><h3>${T('mod_' + mod)}<span class="gfxbadge">${T('modShowcase')}</span></h3>
    <div class="moddesc">${T('mod_' + mod + '_desc')}</div>
    <div class="seg mapseg">${maps.map((m, i) => `<button data-map="${mod}:${i}" class="${i === 0 ? 'on' : ''}">${T(m.key)}</button>`).join('')}</div>
    <canvas class="showcase" id="mapCanvas"></canvas>
    <div class="modhint">${T('modHint')} · ${T('modCredit')}</div></div>`;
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
    menu.main.querySelectorAll('[data-map]').forEach((b) => b.addEventListener('click', () => {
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
