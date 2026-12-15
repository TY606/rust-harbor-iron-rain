// Tarkov-style super-large extraction map: 1400x1400m heightmap terrain,
// 6 zones (dorms / factory / village / depot / sawmill / checkpoint), forest,
// road network, river, extraction points.
//
// Realism pass: Poly Haven CC0 scanned textures (public/assets/textures/ph/)
// + ambientCG CC0 sets already in the repo (facades, brick, corrugated iron),
// terrain 4-layer triplanar splat, alpha-needle pine canopies, autumn
// broadleaf, building/prop detail, overcast grade. No cartoon vertex colors.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MAP_SIZE = 1400;
const HALF = MAP_SIZE / 2;

// deterministic rng + value noise fbm
let seed = 1337;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return hash(xi, yi) * (1 - u) * (1 - v) + hash(xi + 1, yi) * u * (1 - v) +
    hash(xi, yi + 1) * (1 - u) * v + hash(xi + 1, yi + 1) * u * v;
}
const fbm = (x, y, o = 4) => { let a = 0, amp = .5, f = 1; for (let i = 0; i < o; i++) { a += amp * noise(x * f, y * f); amp *= .5; f *= 2.1; } return a; };

// flattened pads for zones: [x,z,radius,height]
export const ZONES = [
  { id: 'dorms', name: '宿舍楼群', x: -320, z: -260, r: 150 },
  { id: 'factory', name: '工厂区', x: 300, z: -320, r: 170 },
  { id: 'village', name: '村庄', x: -380, z: 280, r: 150 },
  { id: 'depot', name: '仓库枢纽', x: 80, z: 60, r: 160 },
  { id: 'sawmill', name: '伐木场', x: 420, z: 340, r: 140 },
  { id: 'checkpoint', name: '检查站', x: -60, z: -520, r: 110 },
];
export const EXTRACTS = [
  { name: '撤离点·北桥', x: -40, z: -640 }, { name: '撤离点·东林道', x: 640, z: 120 },
  { name: '撤离点·南码头', x: 180, z: 640 }, { name: '撤离点·西哨所', x: -640, z: -80 },
];
const pads = [...ZONES.map(z => [z.x, z.z, z.r]), ...EXTRACTS.map(e => [e.x, e.z, 70])];

export function heightAt(x, z) {
  let h = fbm(x * 0.0016 + 7, z * 0.0016 + 3, 5) * 85 - 22;
  h += Math.pow(fbm(x * 0.0007 + 20, z * 0.0007, 3), 2) * 90; // mountain rim mass
  const edge = Math.max(Math.abs(x), Math.abs(z)) / HALF;
  h += Math.pow(Math.max(0, edge - 0.80) / 0.20, 2) * 95; // border mountains
  // river valley running NW->SE: distance to line z = 0.55x + 180
  const rd = Math.abs(z - 0.55 * x - 180) / Math.hypot(1, 0.55);
  h = THREE.MathUtils.lerp(-6, h, THREE.MathUtils.smoothstep(rd, 18, 95));
  for (const [px, pz, pr] of pads) {
    const d = Math.hypot(x - px, z - pz);
    if (d < pr) h = THREE.MathUtils.lerp(6, h, THREE.MathUtils.smoothstep(d, pr * 0.45, pr));
  }
  return h;
}

// ---------- textures ----------
let BASE = './assets/';
const loader = new THREE.TextureLoader();
function tex(path, srgb = true) {
  const t = loader.load(BASE + path);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const ph = (id, kind = 'diff') => tex(`textures/ph/${id}_${kind}.webp`, kind === 'diff');
const acg = (id, kind = 'Color') => tex(`textures/${id}/${kind}.webp`, kind === 'Color');

function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// pine needle spray alpha texture: ragged silhouette, dark desaturated greens
const needleTex = () => canvasTex(256, (g, s) => {
  g.clearRect(0, 0, s, s);
  const cols = ['#2c3a26', '#36452c', '#222e1e', '#42502f', '#4d5535', '#3a4028'];
  for (let i = 0; i < 520; i++) {
    const x = rnd() * s, y = rnd() * s, len = 14 + rnd() * 26;
    g.strokeStyle = cols[(rnd() * cols.length) | 0];
    g.lineWidth = 1.6 + rnd() * 1.6;
    for (let j = 0; j < 9; j++) { // spray of needles fanning downward-out
      const a = Math.PI * (0.15 + rnd() * 0.7);
      g.globalAlpha = 0.75 + rnd() * 0.25;
      g.beginPath(); g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * len * (rnd() > .5 ? 1 : -1), y + Math.sin(a) * len * 0.55);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
}, 3);
// autumn broadleaf alpha texture
const leafTex = () => canvasTex(256, (g, s) => {
  g.clearRect(0, 0, s, s);
  const cols = ['#9a7a3c', '#b08a42', '#8a6c34', '#c09a4e', '#a3803e', '#7d6c36', '#c89c52'];
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = cols[(rnd() * cols.length) | 0];
    g.globalAlpha = 0.8 + rnd() * 0.2;
    const x = rnd() * s, y = rnd() * s, r = 2.5 + rnd() * 5;
    g.beginPath(); g.ellipse(x, y, r, r * 0.62, rnd() * 3, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}, 3);
// grass tuft alpha (cross planes near zones)
const grassTex = () => canvasTex(128, (g, s) => {
  g.clearRect(0, 0, s, s);
  const cols = ['#6d7a44', '#7d8a4e', '#5c6c3c', '#8d9058', '#9a945e'];
  for (let i = 0; i < 240; i++) {
    const x = s * 0.5 + (rnd() - .5) * s * 0.85, h = s * (0.45 + rnd() * 0.55);
    g.strokeStyle = cols[(rnd() * cols.length) | 0]; g.lineWidth = 1.6 + rnd();
    g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(x, s);
    g.quadraticCurveTo(x + (rnd() - .5) * 14, s - h * 0.6, x + (rnd() - .5) * 34, s - h);
    g.stroke();
  }
  g.globalAlpha = 1;
});
// large-scale macro variation to break tiling / autumn tint patches
const macroTex = () => canvasTex(512, (g, s) => {
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const n = fbm(x * 0.012, y * 0.012, 4), m = fbm(x * 0.03 + 40, y * 0.03, 3);
    const i = (y * s + x) * 4;
    img.data[i] = 212 + n * 48; img.data[i + 1] = 214 + m * 42; img.data[i + 2] = 208 + n * 40;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}, 5);

// ---------- terrain: 4-layer triplanar splat over scanned textures ----------
function terrain() {
  const seg = 256;
  const geo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const splat = new Float32Array(pos.count * 4); // grass, dirt, rock, mud
  const tint = new Float32Array(pos.count * 3);
  const cAutumn = new THREE.Color(0xc2aa7e), cPale = new THREE.Color(0xffffff), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    const slope = Math.abs(heightAt(x + 7, z) - h) + Math.abs(heightAt(x, z + 7) - h);
    const n = fbm(x * 0.008 + 9, z * 0.008, 3);
    const forest = fbm(x * 0.0035 + 31, z * 0.0035, 3); // forest-floor patches
    let grass = 1.0, dirt = 0.05 + Math.max(0, n - .62) * 1.3, rock = 0, mud = 0;
    dirt += Math.max(0, forest - .58) * 1.1;              // leaf-litter under trees
    if (h < 2.2) { mud = THREE.MathUtils.clamp((2.2 - h) / 4, 0, 1); grass *= 1 - mud; }
    rock = THREE.MathUtils.clamp((slope - 4.4) / 5.5, 0, 1);
    if (h > 95) rock = Math.max(rock, THREE.MathUtils.clamp((h - 95) / 45, 0, .9));
    grass *= 1 - rock; dirt *= 1 - rock;
    const sum = grass + dirt + rock + mud || 1;
    splat.set([grass / sum, dirt / sum, rock / sum, mud / sum], i * 4);
    tmp.copy(cPale).lerp(cAutumn, Math.max(0, fbm(x * 0.0022 + 77, z * 0.0022, 3) - .60) * 0.85);
    tint.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  geo.setAttribute('aSplat', new THREE.BufferAttribute(splat, 4));
  geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const uniforms = {
    tGrass: { value: ph('grass_ground') }, tDirt: { value: ph('forest_ground_04') },
    tRock: { value: ph('cliff_side') }, tMud: { value: ph('brown_mud_leaves_01') },
    tMacro: { value: macroTex() },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aSplat; attribute vec3 aTint;
        varying vec4 vSplat; varying vec3 vTint; varying vec3 vWPos; varying vec3 vWNorm;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSplat = aSplat; vTint = aTint;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWNorm = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tGrass, tDirt, tRock, tMud, tMacro;
        varying vec4 vSplat; varying vec3 vTint; varying vec3 vWPos; varying vec3 vWNorm;
        vec3 tri(sampler2D t, float scale) {
          vec3 bw = pow(abs(normalize(vWNorm)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
          return texture2D(t, vWPos.zy * scale).rgb * bw.x
               + texture2D(t, vWPos.xz * scale).rgb * bw.y
               + texture2D(t, vWPos.xy * scale).rgb * bw.z;
        }`)
      .replace('#include <map_fragment>', `
        vec3 ground = tri(tGrass, 0.085) * vec3(0.72, 0.95, 0.66) * vSplat.x
                    + tri(tDirt, 0.11) * vec3(0.70, 0.73, 0.68) * vSplat.y
                    + tri(tRock, 0.045) * vec3(0.50, 0.53, 0.54) * vSplat.z
                    + tri(tMud, 0.09) * vec3(0.58, 0.60, 0.54) * vSplat.w;
        ground *= texture2D(tMacro, vWPos.xz / ${MAP_SIZE}.0 + 0.5).rgb * 1.38;
        diffuseColor.rgb *= ground * vTint;`);
  };
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true; m.name = 'terrain';
  return m;
}

// ---------- roads ----------
function road(points, width = 11) {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const strip = (w, yOff, mat, vScale) => {
    const N = 160, verts = [], uvs = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const p = curve.getPoint(i / N), t = curve.getTangent(i / N);
      const nx = -t.z, nz = t.x;
      for (const s of [-1, 1]) {
        const x = p.x + nx * w / 2 * s, z = p.z + nz * w / 2 * s;
        verts.push(x, heightAt(x, z) + yOff, z); uvs.push(s < 0 ? 0 : 1, i / N * vScale);
      }
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; return m;
  };
  const shoulder = new THREE.MeshStandardMaterial({ map: ph('forest_ground_04'), color: 0x8a7c66, roughness: 1 });
  shoulder.map.repeat.set(1, 1);
  group.add(strip(width + 7, 0.22, shoulder, 90));
  const asphalt = new THREE.MeshStandardMaterial({
    map: acg('Asphalt031'), normalMap: acg('Asphalt031', 'NormalGL'), color: 0x8f8c86, roughness: .94,
  });
  asphalt.normalScale.set(0.6, 0.6);
  group.add(strip(width, 0.38, asphalt, 70));
  return group;
}

// ---------- buildings ----------
function scaleBoxUV(geo, w, h, d, s) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // px nx py ny pz nz
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    uv.setXY(i, uv.getX(i) * dims[f][0] / s, uv.getY(i) * dims[f][1] / s);
  }
  return geo;
}
const std = (opts) => new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0, ...opts });
function building(w, h, d, wallMat, roofMat, uvScale = 16, opts = {}) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(scaleBoxUV(new THREE.BoxGeometry(w, h, d), w, h, d, uvScale),
    [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat]);
  body.position.y = h / 2; body.castShadow = body.receiveShadow = true; g.add(body);
  if (!opts.bare) {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.7, d + 0.9), roofMat);
    lip.position.y = h + 0.3; lip.castShadow = true; g.add(lip);
  }
  // rooftop clutter: vent boxes + antenna
  const ventMat = std({ color: 0x5c5e5c, roughness: .9 });
  for (let i = 0; i < (opts.bare ? 0 : 3); i++) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(1.6 + rnd() * 2.4, 1 + rnd(), 1.6 + rnd() * 2), ventMat);
    v.position.set((rnd() - .5) * w * .7, h + 1.1, (rnd() - .5) * d * .7);
    v.castShadow = true; g.add(v);
  }
  if (!opts.bare && rnd() > .45) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.06, .09, 7, 5), ventMat);
    mast.position.set((rnd() - .5) * w * .6, h + 3.8, (rnd() - .5) * d * .6); g.add(mast);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, .08, .08), ventMat);
    bar.position.copy(mast.position); bar.position.y += 2.6; g.add(bar);
  }
  return g;
}
function prismRoof(w, h, d, mat) {
  // triangular prism along z
  const hw = w / 2, hd = d / 2;
  const verts = new Float32Array([
    -hw, 0, -hd, hw, 0, -hd, 0, h, -hd,   // back tri
    hw, 0, hd, -hw, 0, hd, 0, h, hd,      // front tri
    -hw, 0, hd, -hw, 0, -hd, 0, h, -hd, -hw, 0, hd, 0, h, -hd, 0, h, hd, // left slope
    hw, 0, -hd, hw, 0, hd, 0, h, hd, hw, 0, -hd, 0, h, hd, 0, h, -hd,   // right slope
  ]);
  for (let t = 0; t < verts.length; t += 9) { // flip winding: outward normals
    for (let k = 0; k < 3; k++) { const tmp = verts[t + 3 + k]; verts[t + 3 + k] = verts[t + 6 + k]; verts[t + 6 + k] = tmp; }
  }
  const uv = new Float32Array(verts.length / 3 * 2);
  for (let i = 0; i < verts.length / 3; i++) { uv[i * 2] = verts[i * 3] / 7; uv[i * 2 + 1] = verts[i * 3 + 2] / 7; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const dm = mat.clone(); dm.side = THREE.DoubleSide;
  const m = new THREE.Mesh(geo, dm); m.castShadow = m.receiveShadow = true;
  return m;
}

// jitter vertices by position hash (seam-safe) for organic silhouettes
function jitter(geo, amt) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h1 = hash(Math.round(x * 9), Math.round(y * 9) + Math.round(z * 9));
    const r = Math.hypot(x, z) || 1;
    const s = 1 + (h1 - .5) * amt;
    p.setXYZ(i, x * s, y + (hash(Math.round(z * 9), Math.round(x * 9)) - .5) * amt * 1.6, z * s);
    void r;
  }
  geo.computeVertexNormals();
  return geo;
}
function pineCanopyGeo() {
  const layers = [];
  const defs = [[3.4, 4.6, 5.4], [2.9, 4.4, 8.0], [2.35, 4.2, 10.5], [1.75, 3.9, 12.9], [1.1, 3.4, 15.1]];
  for (const [r, h, y] of defs) {
    const c = new THREE.ConeGeometry(r, h, 11, 3, true);
    c.translate(0, y, 0);
    layers.push(jitter(c, .42));
  }
  return mergeGeometries(layers);
}
function broadleafGeo() {
  const parts = [];
  for (const [x, y, z, r] of [[0, 9.5, 0, 3.6], [2.1, 8.2, 1.2, 2.5], [-2.2, 8.6, -1, 2.6], [0.4, 11.4, -0.6, 2.4]]) {
    const s = new THREE.IcosahedronGeometry(r, 2);
    s.translate(x, y, z);
    parts.push(jitter(s, .5));
  }
  return mergeGeometries(parts);
}

export function buildTarkovMap(base = './assets/') {
  BASE = base;
  seed = 20261216;
  const root = new THREE.Group(); root.name = 'tarkov-bigmap';
  root.add(terrain());

  // overcast sky dome (gradient + pale sun glow), fog handled by viewer
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4200, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP;
        void main(){
          float h = normalize(vP).y;
          vec3 horizon = vec3(0.66, 0.69, 0.68);
          vec3 zenith = vec3(0.36, 0.44, 0.52);
          vec3 col = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.55));
          vec3 sunDir = normalize(vec3(0.55, 0.62, 0.33));
          float s = pow(max(dot(normalize(vP), sunDir), 0.0), 18.0);
          col += vec3(0.30, 0.27, 0.20) * s;
          float cloud = sin(vP.x * 0.0016) * sin(vP.z * 0.0013 + 2.0) * 0.5 + 0.5;
          col = mix(col, vec3(0.55, 0.58, 0.58), cloud * clamp(h, 0.0, 1.0) * 0.35);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
  root.add(sky);

  // river: dark, near-mirror
  const river = new THREE.Mesh(new THREE.PlaneGeometry(1900, 46),
    std({ color: 0x27383c, roughness: .08, metalness: .55, transparent: true, opacity: .94 }));
  river.rotation.x = -Math.PI / 2; river.rotation.z = Math.atan2(0.55, 1);
  river.position.set(0, -3.4, 180); root.add(river);

  const R = [
    [[-40, -680], [-60, -520], [-200, -380], [-320, -260], [-120, -60], [80, 60], [300, -140], [300, -320]],
    [[80, 60], [-160, 190], [-380, 280], [-560, 420]],
    [[80, 60], [260, 220], [420, 340], [560, 470]],
    [[-320, -260], [-430, 20], [-380, 280]],
    [[300, -320], [470, -60], [420, 340]],
    [[180, 680], [220, 430], [420, 340]],
    [[680, 120], [470, 90], [300, -140]],
  ];
  R.forEach(p => root.add(road(p)));

  // materials from scanned sets
  const facadeA = std({ map: acg('Facade018A'), normalMap: acg('Facade018A', 'NormalGL'), roughness: .92 });
  const facadeB = std({ map: acg('Facade020A'), normalMap: acg('Facade020A', 'NormalGL'), roughness: .92 });
  const brick = std({ map: acg('Bricks097'), normalMap: acg('Bricks097', 'NormalGL') });
  const plaster = std({ map: ph('damaged_plaster'), normalMap: ph('damaged_plaster', 'nor_gl') });
  const plaster2 = std({ map: acg('PaintedPlaster015'), normalMap: acg('PaintedPlaster015', 'NormalGL') });
  const concrete = std({ map: acg('Concrete048'), normalMap: acg('Concrete048', 'NormalGL') });
  const corrugated = std({ map: acg('RustyCorrugated'), normalMap: acg('RustyCorrugated', 'NormalGL'), roughness: .82, metalness: .25 });
  const roofFlat = std({ map: acg('concrete_floor'), color: 0x9a968e });
  const roofTiles = std({ map: ph('grey_roof_tiles_02'), normalMap: ph('grey_roof_tiles_02', 'nor_gl') });
  const planks = std({ map: acg('WeatheredPlanks'), normalMap: acg('WeatheredPlanks', 'NormalGL') });
  const tinted = (m, hex) => { const c = m.clone(); c.color = new THREE.Color(hex); return c; };

  const place = (obj, x, z, rot = 0) => { obj.position.set(x, heightAt(x, z) - 0.4, z); obj.rotation.y = rot; root.add(obj); return obj; };

  // dorms: soviet panel/brick blocks with real window facades
  for (let i = 0; i < 7; i++) {
    const w = 34 + rnd() * 22, h = 22 + rnd() * 20, d = 18 + rnd() * 10;
    place(building(w, h, d, tinted(i % 2 ? facadeA : facadeB, [0xcfc4b2, 0xbfb4a2, 0xd8d2c4][i % 3]), roofFlat, 26),
      -320 + (rnd() - .5) * 190, -260 + (rnd() - .5) * 170, (rnd() - .5) * .7);
  }
  // factory: corrugated halls, brick chimneys, tanks, pipes
  for (let i = 0; i < 6; i++) {
    const w = 55 + rnd() * 45, h = 16 + rnd() * 10, d = 34 + rnd() * 22;
    place(building(w, h, d, tinted(i % 2 ? corrugated : concrete, [0xb8a894, 0xa89c8c, 0xc0b4a4][i % 3]), corrugated, 14),
      300 + (rnd() - .5) * 230, -320 + (rnd() - .5) * 210, (rnd() - .5) * .5);
  }
  for (let i = 0; i < 4; i++) {
    const ch = new THREE.Mesh(scaleBoxUV(new THREE.CylinderGeometry(3.0, 4.8, 62, 14), 30, 62, 30, 12), brick);
    ch.castShadow = true;
    place(ch, 300 + (rnd() - .5) * 200, -320 + (rnd() - .5) * 180); ch.position.y += 31;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.05, .35, 6, 18), concrete);
    rim.rotation.x = Math.PI / 2; rim.position.copy(ch.position); rim.position.y += 31; root.add(rim);
  }
  for (let i = 0; i < 5; i++) { // storage tanks
    const r = 6 + rnd() * 4, h = 9 + rnd() * 6;
    const tank = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 18), tinted(corrugated, 0x9c9484));
    body.position.y = h / 2; body.castShadow = body.receiveShadow = true; tank.add(body);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), tinted(corrugated, 0x8c8474));
    cap.scale.y = .35; cap.position.y = h; cap.castShadow = true; tank.add(cap);
    place(tank, 300 + (rnd() - .5) * 260, -320 + (rnd() - .5) * 240);
  }
  // village: plaster/brick houses, tile prism roofs, chimneys, fences
  for (let i = 0; i < 26; i++) {
    const w = 11 + rnd() * 8, d = 9 + rnd() * 7, h = 5 + rnd() * 3.5;
    const house = building(w, h, d, tinted([plaster, plaster2, brick][i % 3], [0xd8ccb8, 0xcabfa8, 0xe0d8c8][i % 3]), roofTiles, 9, { bare: true });
    const pr = prismRoof(w + 1.6, 3.6 + rnd() * 1.6, d + 1.6, tinted(roofTiles, [0xe6ded2, 0xd8c8b8, 0xeee8de][i % 3]));
    pr.position.y = h - 0.05; house.add(pr);
    const chim = new THREE.Mesh(new THREE.BoxGeometry(1, 2.6, 1), brick);
    chim.position.set(w * .28, h + 3.4, 0); chim.castShadow = true; house.add(chim);
    place(house, -380 + (rnd() - .5) * 230, 280 + (rnd() - .5) * 220, rnd() * Math.PI);
    if (rnd() > .4) { // plank fence run
      const fence = new THREE.Mesh(scaleBoxUV(new THREE.BoxGeometry(16 + rnd() * 14, 1.7, .18), 20, 1.7, 1, 5), tinted(planks, 0xe8dcc4));
      fence.castShadow = fence.receiveShadow = true;
      const fx = house.position.x + (rnd() - .5) * 26, fz = house.position.z + (rnd() - .5) * 26;
      fence.position.set(fx, heightAt(fx, fz) + .85, fz); fence.rotation.y = rnd() * Math.PI;
      root.add(fence);
    }
  }
  // depot warehouses
  for (let i = 0; i < 5; i++) {
    const w = 48 + rnd() * 30, h = 13 + rnd() * 6, d = 30 + rnd() * 16;
    place(building(w, h, d, tinted(i % 2 ? plaster : concrete, 0xc8bca6), corrugated, 15),
      80 + (rnd() - .5) * 220, 60 + (rnd() - .5) * 200, (rnd() - .5) * .6);
  }
  // sawmill: open sheds + log piles
  for (let i = 0; i < 4; i++) {
    const w = 34 + rnd() * 20, h = 9 + rnd() * 4, d = 20 + rnd() * 12;
    place(building(w, h, d, tinted(planks, 0xb4a48c), corrugated, 10),
      420 + (rnd() - .5) * 180, 340 + (rnd() - .5) * 170, (rnd() - .5) * .8);
  }
  const barkMat = std({ map: ph('pine_bark'), normalMap: ph('pine_bark', 'nor_gl') });
  const logGeo = new THREE.CylinderGeometry(.42, .48, 9, 8);
  const logs = new THREE.InstancedMesh(logGeo, barkMat, 420);
  // checkpoint: watchtower + barriers
  {
    const tower = new THREE.Group();
    const legMat = std({ color: 0x4c4a44, roughness: .85, metalness: .3 });
    for (const [lx, lz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, 13, 6), legMat);
      leg.position.set(lx * .8, 6.5, lz * .8); leg.rotation.z = lx * .028; leg.rotation.x = -lz * .028;
      leg.castShadow = true; tower.add(leg);
    }
    const cabin = building(6.4, 3.4, 6.4, tinted(plaster2, 0xcabfa8), corrugated, 8);
    cabin.position.y = 13; tower.add(cabin);
    place(tower, -60, -520, .4);
    for (let i = 0; i < 6; i++) {
      const bar = new THREE.Mesh(scaleBoxUV(new THREE.BoxGeometry(7, 1.15, .9), 7, 1.15, .9, 6), concrete);
      bar.castShadow = bar.receiveShadow = true;
      const bx = -60 + (rnd() - .5) * 90, bz = -520 + (rnd() - .5) * 70;
      bar.position.set(bx, heightAt(bx, bz) + .55, bz); bar.rotation.y = rnd() * Math.PI;
      root.add(bar);
    }
  }

  const dummy = new THREE.Object3D(), col = new THREE.Color();
  // log piles at sawmill + village wood stacks
  let li = 0;
  for (let p = 0; p < 26 && li < 420; p++) {
    const cx = p < 18 ? 420 + (rnd() - .5) * 200 : -380 + (rnd() - .5) * 200;
    const cz = p < 18 ? 340 + (rnd() - .5) * 190 : 280 + (rnd() - .5) * 190;
    const rot = rnd() * Math.PI, cy = heightAt(cx, cz);
    for (let row = 0; row < 4; row++) for (let k = 0; k < 5 - row && li < 420; k++) {
      dummy.position.set(cx + Math.cos(rot) * (k - 2 + row * .5) * .95, cy + .45 + row * .8, cz + Math.sin(rot) * (k - 2 + row * .5) * .95);
      dummy.rotation.set(Math.PI / 2, 0, rot); dummy.scale.setScalar(.9 + rnd() * .3);
      dummy.updateMatrix(); logs.setMatrixAt(li++, dummy.matrix);
    }
  }
  logs.count = li; logs.castShadow = logs.receiveShadow = true; root.add(logs);
  dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0);

  // containers: corrugated texture + muted tints
  const contGeo = scaleBoxUV(new THREE.BoxGeometry(12, 2.9, 2.6), 12, 2.9, 2.6, 7);
  const conts = new THREE.InstancedMesh(contGeo, std({ map: acg('RustyCorrugated'), roughness: .8, metalness: .3 }), 220);
  const contCols = [0x8a6a52, 0x5c6e76, 0x6b7260, 0x96938c, 0x7d5a50, 0x66707c];
  let ci = 0;
  for (const z of ZONES) for (let i = 0; i < 36 && ci < 220; i++) {
    const x = z.x + (rnd() - .5) * z.r * 1.7, zz = z.z + (rnd() - .5) * z.r * 1.7;
    dummy.position.set(x, heightAt(x, zz) + 1.45 + (rnd() > .82 ? 2.9 : 0), zz);
    dummy.rotation.set(0, rnd() * Math.PI, 0); dummy.updateMatrix();
    conts.setMatrixAt(ci, dummy.matrix);
    conts.setColorAt(ci, col.setHex(contCols[(rnd() * contCols.length) | 0])); ci++;
  }
  conts.count = ci; conts.castShadow = conts.receiveShadow = true; root.add(conts);
  dummy.rotation.set(0, 0, 0);

  // barrels + crates scattered in zones
  const barrels = new THREE.InstancedMesh(new THREE.CylinderGeometry(.34, .34, .95, 10),
    std({ map: acg('rusty_painted_metal'), roughness: .75, metalness: .35 }), 340);
  const crates = new THREE.InstancedMesh(scaleBoxUV(new THREE.BoxGeometry(1.25, 1.25, 1.25), 1.25, 1.25, 1.25, 2.4), planks, 300);
  let bi = 0, cri = 0;
  for (const z of ZONES) {
    for (let i = 0; i < 56 && bi < 340; i++) {
      const x = z.x + (rnd() - .5) * z.r * 1.8, zz = z.z + (rnd() - .5) * z.r * 1.8;
      dummy.position.set(x, heightAt(x, zz) + .48, zz);
      dummy.rotation.set(rnd() > .88 ? Math.PI / 2 : 0, rnd() * 3, 0);
      dummy.updateMatrix(); barrels.setMatrixAt(bi, dummy.matrix);
      barrels.setColorAt(bi, col.setHSL(.07 + rnd() * .5, .22, .3 + rnd() * .22)); bi++;
    }
    for (let i = 0; i < 50 && cri < 300; i++) {
      const x = z.x + (rnd() - .5) * z.r * 1.8, zz = z.z + (rnd() - .5) * z.r * 1.8;
      dummy.position.set(x, heightAt(x, zz) + .62 + (rnd() > .8 ? 1.25 : 0), zz);
      dummy.rotation.set(0, rnd() * Math.PI, 0); dummy.updateMatrix();
      crates.setMatrixAt(cri, dummy.matrix);
      crates.setColorAt(cri, col.setHSL(.09, .25, .42 + rnd() * .2)); cri++;
    }
  }
  barrels.count = bi; crates.count = cri;
  barrels.castShadow = crates.castShadow = crates.receiveShadow = true;
  root.add(barrels, crates);
  dummy.rotation.set(0, 0, 0);

  // wrecked cars
  const carBody = scaleBoxUV(new THREE.BoxGeometry(4.4, .85, 1.85), 4.4, .85, 1.85, 5);
  const carCabin = new THREE.BoxGeometry(2.3, .75, 1.7);
  const wheelGeo = new THREE.CylinderGeometry(.36, .36, .26, 10);
  const rustMetal = std({ map: acg('rusty_painted_metal'), roughness: .8, metalness: .3 });
  const darkGlass = std({ color: 0x141a1e, roughness: .25, metalness: .6 });
  const tyre = std({ color: 0x1c1c1c, roughness: 1 });
  for (let i = 0; i < 42; i++) {
    const z = ZONES[(rnd() * ZONES.length) | 0];
    const x = z.x + (rnd() - .5) * z.r * 1.9, zz = z.z + (rnd() - .5) * z.r * 1.9;
    const car = new THREE.Group();
    const tint = [0x7d7468, 0x5e6a72, 0x74604e, 0x686e5e, 0x8a7c6a][i % 5];
    const body = new THREE.Mesh(carBody, tinted(rustMetal, tint));
    body.position.y = .72; body.castShadow = body.receiveShadow = true; car.add(body);
    const cabin = new THREE.Mesh(carCabin, darkGlass);
    cabin.position.set(-.25, 1.5, 0); cabin.castShadow = true; car.add(cabin);
    for (const [wx, wz] of [[-1.5, .85], [1.5, .85], [-1.5, -.85], [1.5, -.85]]) {
      const w = new THREE.Mesh(wheelGeo, tyre);
      w.rotation.x = Math.PI / 2; w.position.set(wx, .36, wz); car.add(w);
    }
    car.position.set(x, heightAt(x, zz) + .05, zz);
    car.rotation.set((rnd() - .5) * .07, rnd() * Math.PI * 2, (rnd() - .5) * .07);
    root.add(car);
  }

  // power poles + sagging wires along main road
  {
    const poleMat = std({ map: ph('pine_bark'), color: 0x8a7a68 });
    const polePts = [];
    for (let i = 0; i < 26; i++) {
      const t = i / 25, x = -560 + t * 1050, z = -430 + Math.sin(t * 5.2) * 130 + t * 260;
      const y = heightAt(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.14, .2, 10.5, 7), poleMat);
      pole.position.set(x, y + 5.2, z); pole.castShadow = true; root.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, .14, .14), poleMat);
      arm.position.set(x, y + 9.9, z); arm.rotation.y = rnd(); root.add(arm);
      polePts.push(new THREE.Vector3(x, y + 9.9, z));
    }
    const wirePts = [];
    for (let i = 0; i < polePts.length - 1; i++) {
      for (const off of [-1.2, 1.2]) {
        let prev = null;
        for (let s = 0; s <= 10; s++) {
          const p = polePts[i].clone().lerp(polePts[i + 1], s / 10);
          p.y -= Math.sin(s / 10 * Math.PI) * 1.6; p.x += off * .4;
          if (prev) wirePts.push(prev, p.clone());
          prev = p.clone();
        }
      }
    }
    const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePts);
    root.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x222222, transparent: true, opacity: .65 })));
  }

  // puddles in zones / on roads
  const puddles = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 18),
    std({ color: 0x707c82, roughness: .05, metalness: .65, transparent: true, opacity: .88 }), 150);
  for (let i = 0; i < 150; i++) {
    const z = ZONES[(rnd() * ZONES.length) | 0];
    const x = z.x + (rnd() - .5) * z.r * 1.9, zz = z.z + (rnd() - .5) * z.r * 1.9;
    dummy.position.set(x, heightAt(x, zz) + .42, zz);
    dummy.rotation.set(-Math.PI / 2, 0, rnd() * 3);
    dummy.scale.set(1.4 + rnd() * 3.6, 1 + rnd() * 2.2, 1);
    dummy.updateMatrix(); puddles.setMatrixAt(i, dummy.matrix);
  }
  puddles.receiveShadow = true; root.add(puddles);
  dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0);

  // ---------- forest ----------
  const TREES = 5400;
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.22, .42, 7.5, 7), barkMat, TREES);
  const pineMat = std({ map: needleTex(), alphaTest: .38, side: THREE.DoubleSide, roughness: 1 });
  const pines = new THREE.InstancedMesh(pineCanopyGeo(), pineMat, TREES);
  const leafMat = std({ map: leafTex(), alphaTest: .3, side: THREE.DoubleSide, roughness: 1 });
  const broad = new THREE.InstancedMesh(broadleafGeo(), leafMat, 1500);
  let ti = 0, bdi = 0, guard = 0;
  while (ti + bdi < TREES && guard++ < TREES * 7) {
    const x = (rnd() - .5) * (MAP_SIZE - 60), z = (rnd() - .5) * (MAP_SIZE - 60);
    const h = heightAt(x, z);
    if (h < 0 || h > 92) continue;
    if (pads.some(([px, pz, pr]) => Math.hypot(x - px, z - pz) < pr * 0.72)) continue;
    if (Math.abs(z - 0.55 * x - 180) < 42) continue; // river
    const s = 0.8 + rnd() * 0.95;
    dummy.rotation.set((rnd() - .5) * .05, rnd() * Math.PI * 2, (rnd() - .5) * .05);
    dummy.scale.set(s * (0.9 + rnd() * .25), s, s * (0.9 + rnd() * .25));
    dummy.position.set(x, h + 3.4 * s, z); dummy.updateMatrix();
    trunk.setMatrixAt(ti + bdi, dummy.matrix);
    dummy.position.y = h - .3; dummy.updateMatrix();
    if (rnd() > .88 && bdi < 1500) { // autumn broadleaf minority
      broad.setMatrixAt(bdi, dummy.matrix);
      broad.setColorAt(bdi, col.setHSL(.08 + rnd() * .05, .34, .72 + rnd() * .2));
      bdi++;
    } else if (ti < TREES) {
      pines.setMatrixAt(ti, dummy.matrix);
      pines.setColorAt(ti, col.setHSL(.29 + rnd() * .05, .3, .34 + rnd() * .2));
      ti++;
    }
  }
  trunk.count = ti + bdi; pines.count = ti; broad.count = bdi;
  pines.castShadow = broad.castShadow = trunk.castShadow = true;
  root.add(trunk, pines, broad);
  dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0);

  // understory bushes + dead trees + stumps
  const bushGeo = jitter(new THREE.IcosahedronGeometry(1.5, 2), .55);
  bushGeo.scale(1, .72, 1);
  const bushes = new THREE.InstancedMesh(bushGeo, leafMat, 2400);
  let bui = 0; guard = 0;
  while (bui < 2400 && guard++ < 24000) {
    const x = (rnd() - .5) * (MAP_SIZE - 40), z = (rnd() - .5) * (MAP_SIZE - 40);
    const h = heightAt(x, z);
    if (h < 0 || h > 80) continue;
    if (Math.abs(z - 0.55 * x - 180) < 30) continue;
    dummy.position.set(x, h + .7, z);
    dummy.rotation.set(0, rnd() * 3, 0);
    dummy.scale.setScalar(.7 + rnd() * 1.5);
    dummy.updateMatrix(); bushes.setMatrixAt(bui, dummy.matrix);
    bushes.setColorAt(bui, col.setHSL(rnd() > .6 ? .09 : .26, .32, .66 + rnd() * .2));
    bui++;
  }
  bushes.count = bui; bushes.castShadow = true; root.add(bushes);
  dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0);

  // grass tufts concentrated near zones and road verges
  const tuftGeo = mergeGeometries([0, Math.PI / 2].map(a => {
    const p = new THREE.PlaneGeometry(1.9, 1.05);
    p.translate(0, .5, 0); p.rotateY(a);
    return p;
  }));
  const tufts = new THREE.InstancedMesh(tuftGeo,
    std({ map: grassTex(), alphaTest: .42, side: THREE.DoubleSide, roughness: 1 }), 9000);
  let gi = 0; guard = 0;
  while (gi < 9000 && guard++ < 90000) {
    let x, z;
    if (rnd() > .35) {
      const zn = ZONES[(rnd() * ZONES.length) | 0];
      x = zn.x + (rnd() - .5) * zn.r * 2.5; z = zn.z + (rnd() - .5) * zn.r * 2.5;
    } else { x = (rnd() - .5) * MAP_SIZE; z = (rnd() - .5) * MAP_SIZE; }
    const h = heightAt(x, z);
    if (h < .5 || h > 70) continue;
    dummy.position.set(x, h + .05, z);
    dummy.rotation.set(0, rnd() * Math.PI, 0);
    dummy.scale.setScalar(.8 + rnd() * 1.3);
    dummy.updateMatrix(); tufts.setMatrixAt(gi, dummy.matrix);
    tufts.setColorAt(gi, col.setHSL(.19 + rnd() * .07, .32, .55 + rnd() * .22));
    gi++;
  }
  tufts.count = gi; root.add(tufts);
  dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0);

  // rocks: cliff texture, grey tint
  const rocks = new THREE.InstancedMesh(jitter(new THREE.DodecahedronGeometry(2.4, 1), .5),
    std({ map: ph('cliff_side'), color: 0x8f8c84, roughness: 1, flatShading: true }), 520);
  for (let i = 0; i < 520; i++) {
    const x = (rnd() - .5) * MAP_SIZE, z = (rnd() - .5) * MAP_SIZE, s = .5 + rnd() * 2.8;
    dummy.position.set(x, heightAt(x, z) + s * .8, z);
    dummy.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); dummy.scale.set(s, s * (.7 + rnd() * .6), s);
    dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
    rocks.setColorAt(i, col.setHSL(.09, .08, .42 + rnd() * .2));
  }
  rocks.castShadow = rocks.receiveShadow = true; root.add(rocks);
  dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0);

  // extraction markers: muted ring + faint beam
  for (const e of EXTRACTS) {
    const y = heightAt(e.x, e.z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(15, .45, 8, 44),
      new THREE.MeshBasicMaterial({ color: 0x2e9e66, transparent: true, opacity: .8 }));
    ring.rotation.x = Math.PI / 2; ring.position.set(e.x, y + 1, e.z); root.add(ring);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 4.2, 120, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x2e9e66, transparent: true, opacity: .07, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.set(e.x, y + 60, e.z); root.add(beam);
  }
  // zone labels, smaller and quieter
  const label = (text, x, z, color = '#e8d9a8') => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const g = c.getContext('2d');
    g.font = 'bold 50px sans-serif'; g.textAlign = 'center';
    g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 9; g.fillStyle = color;
    g.fillText(text, 256, 62);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, opacity: .88, depthWrite: false,
    }));
    sp.scale.set(62, 11.6, 1); sp.position.set(x, heightAt(x, z) + 58, z); root.add(sp);
  };
  ZONES.forEach(z => label(z.name, z.x, z.z));
  EXTRACTS.forEach(e => label(e.name, e.x, e.z, '#7fd8a8'));
  return root;
}
