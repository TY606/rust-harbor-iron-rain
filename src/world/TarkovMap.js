// Tarkov-style super-large extraction map: 1400x1400m heightmap terrain,
// 7 zones (dorms / factory / village / depot / sawmill / checkpoint / city high-rise district), forest,
// road network, river, extraction points.
//
// Real-asset pass (director: no cartoon procedural look): vegetation, rocks,
// vehicles and props are Poly Haven CC0 photogrammetry models (decimated with
// gltf-transform, in public/assets/models/nature + models/real + models/props),
// instanced per-primitive. Terrain/buildings use scanned PBR texture sets.
// Lighting comes from a Poly Haven CC0 HDRI set by the viewer (Modules.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MAP_SIZE = 1400;
const HALF = MAP_SIZE / 2;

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

export const ZONES = [
  { id: 'dorms', name: '宿舍楼群', x: -320, z: -260, r: 150 },
  { id: 'factory', name: '工厂区', x: 300, z: -320, r: 170 },
  { id: 'village', name: '村庄', x: -380, z: 280, r: 150 },
  { id: 'depot', name: '仓库枢纽', x: 80, z: 60, r: 160 },
  { id: 'sawmill', name: '伐木场', x: 420, z: 340, r: 140 },
  { id: 'checkpoint', name: '检查站', x: -60, z: -520, r: 110 },
  { id: 'city', name: '城市街区', x: -40, z: 425, r: 195 },
];
export const EXTRACTS = [
  { name: '撤离点·北桥', x: -40, z: -640 }, { name: '撤离点·东林道', x: 640, z: 120 },
  { name: '撤离点·南码头', x: 180, z: 640 }, { name: '撤离点·西哨所', x: -640, z: -80 },
];
// city district movement data: building AABB colliders + walkable street rects
export const CITY_COLLIDERS = [];
export const CITY_STREETS = [];
export const CITY_SPAWN = { x: 4, z: 593, yaw: 0 };
// enterable-tower movement data (world-space, axis-aligned; towers rotate 0/90deg)
// WALLS: solid AABBs {minX,maxX,minZ,maxZ,minY,maxY}
// FLOORS: walkable flat surfaces {minX,maxX,minZ,maxZ,y}
// RAMPS: stair flights {minX,maxX,minZ,maxZ,axis,from,to,y0,y1} height lerps from->to along axis
export const CITY_WALLS = [];
export const CITY_FLOORS = [];
export const CITY_RAMPS = [];
export const CITY_ENTERABLE = []; // {x,z,doorX,doorZ,front,floors,h,name}
export const CITY_TARGETS = [];   // {x,y,z} practice targets inside first tower
const pads = [...ZONES.map(z => [z.x, z.z, z.r]), ...EXTRACTS.map(e => [e.x, e.z, 70])];

export function heightAt(x, z) {
  let h = fbm(x * 0.0016 + 7, z * 0.0016 + 3, 5) * 85 - 22;
  h += Math.pow(fbm(x * 0.0007 + 20, z * 0.0007, 3), 2) * 90;
  const edge = Math.max(Math.abs(x), Math.abs(z)) / HALF;
  h += Math.pow(Math.max(0, edge - 0.80) / 0.20, 2) * 95;
  const rd = Math.abs(z - 0.55 * x - 180) / Math.hypot(1, 0.55);
  h = THREE.MathUtils.lerp(-6, h, THREE.MathUtils.smoothstep(rd, 18, 95));
  for (const [px, pz, pr] of pads) {
    const d = Math.hypot(x - px, z - pz);
    if (d < pr) h = THREE.MathUtils.lerp(6, h, THREE.MathUtils.smoothstep(d, pr * 0.45, pr));
  }
  // city district: rectangular flat pad so streets/slab sit on terrain, not under it
  const cdx = Math.max(Math.abs(x + 40) - 205, 0), cdz = Math.max(Math.abs(z - 425) - 185, 0);
  const cd = Math.hypot(cdx, cdz);
  if (cd < 90) h = THREE.MathUtils.lerp(6, h, THREE.MathUtils.smoothstep(cd, 0, 90));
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
const macroTex = () => canvasTex(512, (g, s) => {
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const n = fbm(x * 0.012, y * 0.012, 4), m = fbm(x * 0.03 + 40, y * 0.03, 3);
    const i = (y * s + x) * 4;
    img.data[i] = 205 + n * 44; img.data[i + 1] = 208 + m * 38; img.data[i + 2] = 200 + n * 36;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}, 5);

// ---------- terrain: 4-layer triplanar splat, desaturated photo grade ----------
function terrain() {
  const seg = 256;
  const geo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const splat = new Float32Array(pos.count * 4);
  const tint = new Float32Array(pos.count * 3);
  const cAutumn = new THREE.Color(0xb3a184), cPale = new THREE.Color(0xf2f0ea), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(x, z);
    pos.setY(i, h);
    const slope = Math.abs(heightAt(x + 7, z) - h) + Math.abs(heightAt(x, z + 7) - h);
    const n = fbm(x * 0.008 + 9, z * 0.008, 3);
    const forest = fbm(x * 0.0035 + 31, z * 0.0035, 3);
    let grass = 1.15, dirt = 0.04 + Math.max(0, n - .64) * 1.1, rock = 0, mud = 0;
    dirt += Math.max(0, forest - .60) * 1.0;
    if (h < 2.2) { mud = THREE.MathUtils.clamp((2.2 - h) / 4, 0, 1); grass *= 1 - mud; }
    rock = THREE.MathUtils.clamp((slope - 3.6) / 5.0, 0, 1);
    if (h > 95) rock = Math.max(rock, THREE.MathUtils.clamp((h - 95) / 45, 0, .9));
    grass *= 1 - rock; dirt *= 1 - rock;
    const sum = grass + dirt + rock + mud || 1;
    splat.set([grass / sum, dirt / sum, rock / sum, mud / sum], i * 4);
    tmp.copy(cPale).lerp(cAutumn, Math.max(0, fbm(x * 0.0022 + 77, z * 0.0022, 3) - .58) * 0.9);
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
        vec3 ground = tri(tGrass, 0.14) * vec3(0.46, 0.52, 0.40) * vSplat.x
                    + tri(tDirt, 0.17) * vec3(0.42, 0.41, 0.38) * vSplat.y
                    + tri(tRock, 0.045) * vec3(0.36, 0.38, 0.40) * vSplat.z
                    + tri(tMud, 0.09) * vec3(0.50, 0.50, 0.45) * vSplat.w;
        ground *= texture2D(tMacro, vWPos.xz / ${MAP_SIZE}.0 + 0.5).rgb * 1.30;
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
  const shoulder = new THREE.MeshStandardMaterial({ map: ph('forest_ground_04'), color: 0x7d7060, roughness: 1 });
  group.add(strip(width + 7, 0.22, shoulder, 90));
  const asphalt = new THREE.MeshStandardMaterial({
    map: acg('Asphalt031'), normalMap: acg('Asphalt031', 'NormalGL'), color: 0x8a8782, roughness: .94,
  });
  asphalt.normalScale.set(0.6, 0.6);
  group.add(strip(width, 0.38, asphalt, 70));
  return group;
}

// ---------- buildings (scanned facade sets + real attached components) ----------
function scaleBoxUV(geo, w, h, d, s) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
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
    // plinth + floor band lines break the plain box silhouette
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 1.1, d + 0.5),
      std({ map: acg('Concrete048'), color: 0x8d8880 }));
    plinth.position.y = 0.55; plinth.receiveShadow = true; g.add(plinth);
  }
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
  const hw = w / 2, hd = d / 2;
  const verts = new Float32Array([
    -hw, 0, -hd, hw, 0, -hd, 0, h, -hd,
    hw, 0, hd, -hw, 0, hd, 0, h, hd,
    -hw, 0, hd, -hw, 0, -hd, 0, h, -hd, -hw, 0, hd, 0, h, -hd, 0, h, hd,
    hw, 0, -hd, hw, 0, hd, 0, h, hd, hw, 0, -hd, 0, h, hd, 0, h, -hd,
  ]);
  for (let t = 0; t < verts.length; t += 9) {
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

// ---------- enterable tower interiors ----------
// All interior boxes are collected per material and merged into one mesh each,
// so 19 towers x up to 9 fitted floors stay cheap. Colliders/floors/ramps are
// exported above for the walk mode in Modules.js.
const boxLists = new Map();
function pushBox(mat, cx, cy, cz, sx, sy, sz, uv = 4) {
  if (!boxLists.has(mat)) boxLists.set(mat, []);
  boxLists.get(mat).push([cx, cy, cz, sx, sy, sz, uv]);
}
function flushBoxes(root) {
  for (const [mat, list] of boxLists) {
    const geos = list.map(([cx, cy, cz, sx, sy, sz, uv]) => {
      const g = scaleBoxUV(new THREE.BoxGeometry(sx, sy, sz), sx, sy, sz, uv);
      g.translate(cx, cy, cz);
      return g;
    });
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    geos.forEach(g => g.dispose());
  }
  boxLists.clear();
}

// Every fitted floor gets a different function/layout type. Types rotate by
// floor and are offset per tower, so no two adjacent floors (and no two
// towers' same floor) share a layout: corridor types differ in corridor
// offset / room width / furnishing, open types are whole-floor open plans.
const FLOOR_TYPES = [
  { id: 'office',     zh: '办公室',   en: 'OFFICE',     css: '#3e6b8a', color: 0x3e6b8a, layout: 'corridor', roomW: 7.4, corrZ: 0,    doorFrac: .22 },
  { id: 'dorm',       zh: '宿舍',     en: 'DORMITORY',  css: '#7a5a34', color: 0x7a5a34, layout: 'corridor', roomW: 4.8, corrZ: 1.9,  doorFrac: .5 },
  { id: 'warehouse',  zh: '仓库',     en: 'WAREHOUSE',  css: '#8a6d2f', color: 0x8a6d2f, layout: 'open' },
  { id: 'clinic',     zh: '诊所',     en: 'CLINIC',     css: '#3f7d6b', color: 0x3f7d6b, layout: 'corridor', roomW: 6.2, corrZ: -1.7, doorFrac: .3 },
  { id: 'hotel',      zh: '旅店客房', en: 'HOTEL',      css: '#6b4a7d', color: 0x6b4a7d, layout: 'corridor', roomW: 8.8, corrZ: 0,    doorFrac: .18 },
  { id: 'canteen',    zh: '食堂',     en: 'CANTEEN',    css: '#9a4a32', color: 0x9a4a32, layout: 'open' },
  { id: 'archive',    zh: '档案室',   en: 'ARCHIVE',    css: '#5a5f8a', color: 0x5a5f8a, layout: 'open' },
  { id: 'workshop',   zh: '车间',     en: 'WORKSHOP',   css: '#707a3a', color: 0x707a3a, layout: 'open' },
  { id: 'apartments', zh: '住宅',     en: 'APARTMENTS', css: '#8a4a5e', color: 0x8a4a5e, layout: 'corridor', roomW: 9.6, corrZ: 2.3,  doorFrac: .42 },
  { id: 'market',     zh: '商场',     en: 'MARKET',     css: '#2f7d8a', color: 0x2f7d8a, layout: 'open' },
];
const floorSignMats = new Map();
function floorSignMat(type) {
  if (!floorSignMats.has(type.id)) {
    const t = canvasTex(512, (g, s2) => {
      g.fillStyle = '#20242a'; g.fillRect(0, 0, s2, s2);
      g.fillStyle = type.css; g.fillRect(0, 0, s2, 54); g.fillRect(0, s2 - 54, s2, 54);
      g.textAlign = 'center'; g.fillStyle = '#f0e8d8';
      g.font = 'bold 176px sans-serif'; g.fillText(type.zh, s2 / 2, 278);
      g.font = 'bold 72px sans-serif'; g.fillStyle = '#c8bfa8'; g.fillText(type.en, s2 / 2, 372);
      g.fillStyle = 'rgba(0,0,0,.16)';
      for (let i = 0; i < 160; i++) g.fillRect(rnd() * s2, rnd() * s2, 3 + rnd() * 22, 2 + rnd() * 6);
    });
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    floorSignMats.set(type.id, new THREE.MeshStandardMaterial({
      map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .38, roughness: .8,
    }));
  }
  return floorSignMats.get(type.id);
}
function floorAccentMat(type) {
  if (!type.accentMat) {
    type.accentMat = std({ color: type.color, roughness: .85 });
    type.accentMat.emissive = new THREE.Color(type.color);
    type.accentMat.emissiveIntensity = .1;
  }
  return type.accentMat;
}

// Build one enterable tower: hollow shell with real window openings, podium
// shop + lobby on the ground floor, switchback stair core, corridor + rooms
// with furniture cover on every fitted floor. Upper floors above the fitted
// cap stay a solid shell (stairwell blocked with rubble, wasteland style).
// ctx: shared materials/helpers from buildTarkovMap. Returns nothing; visual
// boxes go to boxLists (flush later), movement data to CITY_* exports.
function buildEnterableTower(ctx, o) {
  const { x, z, w, d, h, rot, topY, front, facadeMat, name } = o;
  const FH = 3.8;                                   // floor height
  const floors = Math.max(4, Math.min(9, Math.floor(h / FH)));
  const enterH = floors * FH;
  const baseY = topY - 0.2;                         // tower base (matches old solid placement)
  const pw = (rot ? d : w) + 11, pd = (rot ? w : d) + 9; // podium world footprint
  const M = ctx.mats;
  // local (lx,lz) -> world; rot is 0 or PI/2
  const W2 = (lx, lz) => rot ? [x + lz, z - lx] : [x + lx, z + lz];
  const box = (mat, lx, ly, lz, sx, sy, sz, uv = 4, collide = true) => {
    const [wx, wz] = W2(lx, lz);
    const wsx = rot ? sz : sx, wsz = rot ? sx : sz;
    pushBox(mat, wx, baseY + ly, wz, wsx, sy, wsz, uv);
    if (collide) CITY_WALLS.push({
      minX: wx - wsx / 2, maxX: wx + wsx / 2, minZ: wz - wsz / 2, maxZ: wz + wsz / 2,
      minY: baseY + ly - sy / 2, maxY: baseY + ly + sy / 2,
    });
  };
  const floorSurf = (lx, lz, sx, sz, ly) => {
    const [wx, wz] = W2(lx, lz);
    const wsx = rot ? sz : sx, wsz = rot ? sx : sz;
    CITY_FLOORS.push({ minX: wx - wsx / 2, maxX: wx + wsx / 2, minZ: wz - wsz / 2, maxZ: wz + wsz / 2, y: baseY + ly });
  };
  // stair flight ramp along local z (from lz0 at ly0 to lz1 at ly1), width sx at lx
  const rampZ = (lx, sx, lz0, ly0, lz1, ly1) => {
    const [ax, az] = W2(lx, lz0), [bx, bz] = W2(lx, lz1);
    CITY_RAMPS.push({
      minX: Math.min(ax, bx) - (rot ? Math.abs(bx - ax) / 2 + 0 : sx / 2),
      maxX: Math.max(ax, bx) + (rot ? Math.abs(bx - ax) / 2 + 0 : sx / 2),
      minZ: Math.min(az, bz) - (rot ? sx / 2 : Math.abs(bz - az) / 2),
      maxZ: Math.max(az, bz) + (rot ? sx / 2 : Math.abs(bz - az) / 2),
      axis: rot ? 'x' : 'z', from: rot ? ax : az, to: rot ? bx : bz,
      y0: baseY + ly0, y1: baseY + ly1,
    });
    // fix extents: ramp rect is flight footprint, not centre-expanded
    const r = CITY_RAMPS[CITY_RAMPS.length - 1];
    if (rot) { r.minX = Math.min(ax, bx); r.maxX = Math.max(ax, bx); r.minZ = az - sx / 2; r.maxZ = az + sx / 2; }
    else { r.minZ = Math.min(az, bz); r.maxZ = Math.max(az, bz); r.minX = ax - sx / 2; r.maxX = ax + sx / 2; }
  };

  const shaftX0 = -w / 2 + 0.35, shaftX1 = shaftX0 + 6.6;   // stair core, west end
  const shaftZ = 3.4;                                        // shaft half-depth
  const crossX1 = shaftX1 + 2.6;                             // cross-corridor east edge
  const doorZ = 2.85;                                        // stair door centre (south landing)

  // ---- perimeter wall with window bays (one floor band) ----
  // wall runs along local axis; openings: windows every bay, optional door gap
  const facadeWall = (horizontal, fixed, from, to, ly, doorAt = null) => {
    const len = to - from, bays = Math.max(3, Math.round(len / 4.2)), bay = len / bays;
    const sillH = 0.92, winH = 1.55, headY = sillH + winH;
    const seg = (a, b, y0, y1, mat, thick, off, collide = true) => {
      if (b - a < 0.05 || y1 - y0 < 0.05) return;
      const c = (a + b) / 2, L = b - a;
      if (horizontal) box(mat, c, ly + (y0 + y1) / 2, fixed + off, L, y1 - y0, thick, 30, collide);
      else box(mat, fixed + off, ly + (y0 + y1) / 2, c, thick, y1 - y0, L, 30, collide);
    };
    const s = Math.sign(fixed) || 1;
    const doorBay = doorAt === null ? -1 : Math.floor((doorAt - from) / bay);
    for (const [mat, thick, off, collide] of [[facadeMat, 0.2, 0.1, true], [M.interior, 0.16, -0.1, false]]) {
      // continuous sill + header bands (door bay: header only, above door)
      if (doorBay < 0) {
        seg(from, to, 0, sillH, mat, thick, s * off, collide);
        seg(from, to, headY, FH, mat, thick, s * off, collide);
      } else {
        const da = from + doorBay * bay, db = da + bay;
        seg(from, da, 0, sillH, mat, thick, s * off, collide);
        seg(db, to, 0, sillH, mat, thick, s * off, collide);
        seg(from, da, headY, FH, mat, thick, s * off, collide);
        seg(db, to, headY, FH, mat, thick, s * off, collide);
        seg(da, db, 2.5, FH, mat, thick, s * off, collide);
      }
      // pillars between window openings
      for (let i = 0; i < bays; i++) {
        const a = from + i * bay, b = a + bay, winW = Math.min(2.3, bay - 1.2);
        const wa = a + (bay - winW) / 2, wb = wa + winW;
        if (i === doorBay) {
          seg(a, wa - 0.35, 0, 2.5, mat, thick, s * off, collide);
          seg(wb + 0.35, b, 0, 2.5, mat, thick, s * off, collide);
        } else {
          seg(a, wa, sillH, headY, mat, thick, s * off, collide);
          seg(wb, b, sillH, headY, mat, thick, s * off, collide);
        }
      }
    }
    for (let i = 0; i < bays; i++) {
      if (i === doorBay || rnd() <= 0.42) continue; // surviving glass pane
      const a = from + i * bay, winW = Math.min(2.3, bay - 1.2);
      const c = a + bay / 2;
      if (horizontal) box(M.glass, c, ly + sillH + winH / 2, fixed, winW, winH, 0.05, 4, false);
      else box(M.glass, fixed, ly + sillH + winH / 2, c, 0.05, winH, winW, 4, false);
    }
  };

  // ---- furniture / cover helpers (local coords, floor ly) ----
  const desk = (lx, lz, ly, alongX = true) => {
    const sx = alongX ? 1.9 : 0.85, sz = alongX ? 0.85 : 1.9;
    box(M.wood, lx, ly + 0.74, lz, sx, 0.08, sz, 2.2);
    box(M.metal, lx - (alongX ? 0.78 : 0), ly + 0.36, lz - (alongX ? 0 : 0.78), alongX ? 0.4 : 0.8, 0.72, alongX ? 0.8 : 0.4, 2.2);
    box(M.metal, lx + (alongX ? 0.78 : 0), ly + 0.36, lz + (alongX ? 0 : 0.78), alongX ? 0.4 : 0.8, 0.72, alongX ? 0.8 : 0.4, 2.2);
    if (rnd() > 0.4) box(M.dark, lx + (rnd() - .5) * .8, ly + 1.05, lz + (rnd() - .5) * .4, 0.55, 0.42, 0.08, 2, false); // dead monitor
  };
  const cabinet = (lx, lz, ly, alongX = true) =>
    box(M.metal, lx, ly + 0.9, lz, alongX ? 1.5 : 0.55, 1.8, alongX ? 0.55 : 1.5, 2.2);
  const crates = (lx, lz, ly, n = 3) => {
    for (let i = 0; i < n; i++)
      box(M.crate, lx + (rnd() - .5) * .5, ly + 0.42 + (i > 1 ? 0.85 : 0), lz + (i % 2 ? 0.55 : -0.3), 0.85, 0.85, 0.85, 1.6);
  };
  const sofa = (lx, lz, ly, alongX = true) => {
    box(M.fabric, lx, ly + 0.32, lz, alongX ? 2.1 : 0.95, 0.5, alongX ? 0.95 : 2.1, 2.4);
    box(M.fabric, lx - (alongX ? 0 : 0.38), ly + 0.72, lz - (alongX ? 0.38 : 0), alongX ? 2.1 : 0.22, 0.85, alongX ? 0.22 : 2.1, 2.4);
  };
  const shelfRow = (lx, lz, ly, len, alongX = true) => {
    for (let s = 0; s < 3; s++)
      box(M.metal, lx, ly + 0.45 + s * 0.62, lz, alongX ? len : 0.55, 0.07, alongX ? 0.55 : len, 2.4);
    for (const e of [-1, 1])
      box(M.metal, lx + (alongX ? e * len / 2 : 0), ly + 0.95, lz + (alongX ? 0 : e * len / 2), 0.08, 1.9, 0.55, 2.4);
    for (let i = 0; i < len * 1.6; i++) // stock boxes on shelves
      box(M.crate, lx + (alongX ? (rnd() - .5) * (len - .6) : (rnd() - .5) * .2),
        ly + 0.72 + ((rnd() * 3) | 0) * 0.62, lz + (alongX ? (rnd() - .5) * .2 : (rnd() - .5) * (len - .6)),
        0.42, 0.42, 0.42, 1.4, false);
    // collider for the whole row
    const [wx, wz] = W2(lx, lz);
    const lsx = alongX ? len : 0.6, lsz = alongX ? 0.6 : len;
    const wsx2 = rot ? lsz : lsx, wsz2 = rot ? lsx : lsz;
    CITY_WALLS.push({
      minX: wx - wsx2 / 2, maxX: wx + wsx2 / 2, minZ: wz - wsz2 / 2, maxZ: wz + wsz2 / 2,
      minY: baseY + ly, maxY: baseY + ly + 1.9,
    });
  };
  const lightPanel = (lx, lz, ly) =>
    box(M.lightPanel, lx, ly + FH - 0.09, lz, 1.7, 0.07, 0.55, 2, false);

  const bed = (lx, lz, ly, alongX = true, bunk = false, blanket = null) => {
    const sx = alongX ? 2.15 : 1.05, sz = alongX ? 1.05 : 2.15;
    const one = (yy) => {
      box(M.metal, lx, ly + yy, lz, sx, 0.16, sz, 2.2);
      box(M.interior, lx, ly + yy + 0.18, lz, sx - 0.08, 0.2, sz - 0.08, 2.6, false);
      box(blanket || M.fabric, lx + (alongX ? 0.34 : 0), ly + yy + 0.31, lz + (alongX ? 0 : 0.34),
        alongX ? 1.3 : sx - 0.14, 0.1, alongX ? sz - 0.14 : 1.3, 2.4, false);
      box(M.interior, lx - (alongX ? 0.82 : 0), ly + yy + 0.32, lz - (alongX ? 0 : 0.82),
        alongX ? 0.42 : 0.72, 0.14, alongX ? 0.72 : 0.42, 2.6, false); // pillow
    };
    one(0.3);
    if (bunk) {
      for (const ex of [-1, 1]) for (const ez of [-1, 1])
        box(M.metal, lx + ex * (sx / 2 - 0.06), ly + 0.95, lz + ez * (sz / 2 - 0.06), 0.09, 1.9, 0.09, 2);
      one(1.55);
    }
  };
  const longTable = (lx, lz, ly, len = 4.6, alongX = true) => {
    box(M.wood, lx, ly + 0.76, lz, alongX ? len : 1.15, 0.09, alongX ? 1.15 : len, 2.4);
    for (const e of [-1, 1])
      box(M.metal, lx + (alongX ? e * (len / 2 - 0.4) : 0), ly + 0.37, lz + (alongX ? 0 : e * (len / 2 - 0.4)),
        alongX ? 0.18 : 0.95, 0.74, alongX ? 0.95 : 0.18, 2.2);
    for (const s2 of [-1, 1]) // benches
      box(M.wood, lx + (alongX ? 0 : s2 * 1.0), ly + 0.45, lz + (alongX ? s2 * 1.0 : 0),
        alongX ? len - 0.4 : 0.42, 0.09, alongX ? 0.42 : len - 0.4, 2.4);
  };
  const counter = (lx, lz, ly, len, alongX = true) => {
    box(M.metal, lx, ly + 0.52, lz, alongX ? len : 0.95, 1.04, alongX ? 0.95 : len, 2.4);
    box(M.wood, lx, ly + 1.08, lz, alongX ? len + 0.24 : 1.2, 0.09, alongX ? 1.2 : len + 0.24, 2.4);
  };
  const partition = (lx, lz, ly, len, alongX = true, hgt = 2.3, mat = null) =>
    box(mat || M.interior, lx, ly + hgt / 2, lz, alongX ? len : 0.16, hgt, alongX ? 0.16 : len, 5);
  const stall = (lx, lz, ly, accent) => {
    counter(lx, lz, ly, 3.3, true);
    for (const ex of [-1, 1]) for (const ez of [-1, 1])
      box(M.metal, lx + ex * 1.6, ly + 1.3, lz + ez * 0.75, 0.09, 2.6, 0.09, 2);
    box(accent, lx, ly + 2.62, lz, 3.7, 0.1, 1.9, 3, false); // canopy
    crates(lx + 2.3, lz, ly, 3);
  };
  const machine = (lx, lz, ly) => {
    box(M.metal, lx, ly + 0.75, lz, 2.3, 1.5, 1.45, 2.4);
    box(M.dark, lx, ly + 1.72, lz, 1.7, 0.45, 1.1, 2.2);
    box(M.dark, lx + 1.17, ly + 1.05, lz, 0.06, 0.62, 0.9, 2, false); // control panel
  };

  // ---- podium: shop shell around tower base (world-axis aligned) ----
  {
    const ph2 = 6.8, py = topY - 0.15;
    const pbox = (mat, cx, cy, cz, sx, sy, sz, uv = 10, collide = true) => {
      pushBox(mat, cx, cy, cz, sx, sy, sz, uv);
      if (collide) CITY_WALLS.push({
        minX: cx - sx / 2, maxX: cx + sx / 2, minZ: cz - sz / 2, maxZ: cz + sz / 2,
        minY: cy - sy / 2, maxY: cy + sy / 2,
      });
    };
    const fz = z + front * (pd / 2);
    // back + side walls
    pbox(M.podiumWall, x, py + ph2 / 2, z - front * (pd / 2 - 0.18), pw, ph2, 0.36, 12);
    for (const s of [-1, 1]) pbox(M.podiumWall, x + s * (pw / 2 - 0.18), py + ph2 / 2, z, 0.36, ph2, pd, 12);
    // front: header band + glass storefront with central entrance gap (5m)
    pbox(M.podiumWall, x, py + ph2 - 0.9, fz - front * 0.18, pw, 1.8, 0.36, 12);
    const gapHalf = 2.5, glassW = pw / 2 - gapHalf;
    for (const s of [-1, 1]) {
      pbox(M.glass, x + s * (gapHalf + glassW / 2), py + 2.5, fz - front * 0.1, glassW, 5.0, 0.12, 6);
      pbox(M.metal, x + s * gapHalf, py + 2.5, fz - front * 0.1, 0.22, 5.0, 0.3, 4); // door frame post
      for (let mI = 1; mI < 5; mI++) // mullions
        pbox(M.metal, x + s * (gapHalf + glassW * mI / 5), py + 2.5, fz - front * 0.1, 0.14, 5.0, 0.2, 4, false);
    }
    // podium roof slab (terrace) + parapet; tower rises through the middle
    pbox(M.roofSlab, x, py + ph2 + 0.12, z, pw, 0.24, pd, 8, false);
    CITY_FLOORS.push({ minX: x - pw / 2, maxX: x + pw / 2, minZ: z - pd / 2, maxZ: z + pd / 2, y: py + ph2 + 0.24 });
    for (const s of [-1, 1]) {
      pbox(M.concrete, x, py + ph2 + 0.65, z + s * (pd / 2 - 0.15), pw, 0.85, 0.3, 8);
      pbox(M.concrete, x + s * (pw / 2 - 0.15), py + ph2 + 0.65, z, 0.3, 0.85, pd, 8);
    }
    CITY_FLOORS.push({ minX: x - pw / 2, maxX: x + pw / 2, minZ: z - pd / 2, maxZ: z + pd / 2, y: topY + 0.16 });
  }

  // ---- tower floors ----
  const floorTypes = [], floorCorrZ = [];
  for (let f = 0; f < floors; f++) {
    const ly = f * FH;
    const ground = f === 0;
    // perimeter: ground floor front has lobby opening toward podium entrance.
    // local +z faces world front when rot=0; when rot=90 local +x faces +z world.
    const frontLocal = rot ? (front > 0 ? 'px' : 'nx') : (front > 0 ? 'pz' : 'nz');
    const doorFor = (side) => (ground && side === frontLocal) ? 0 : null;
    facadeWall(true, d / 2 - 0.18, -w / 2, w / 2, ly, doorFor('pz'));
    facadeWall(true, -d / 2 + 0.18, -w / 2, w / 2, ly, doorFor('nz'));
    facadeWall(false, w / 2 - 0.18, -d / 2, d / 2, ly, doorFor('px'));
    facadeWall(false, -w / 2 + 0.18, -d / 2, d / 2, ly, doorFor('nx'));
    // floor slab (top at ly) with stairwell hole, except ground (podium floor)
    if (f > 0) {
      const slab = (lx, lz, sx, sz) => {
        box(M.ceiling, lx, ly - 0.14, lz, sx, 0.28, sz, 7, false);
        box(M.floorTile, lx, ly + 0.02, lz, sx, 0.05, sz, 7, false);
        floorSurf(lx, lz, sx, sz, ly + 0.05);
      };
      slab((shaftX1 + w / 2) / 2, 0, w / 2 - shaftX1, d);                       // east of shaft
      slab((shaftX0 + shaftX1) / 2, (shaftZ + d / 2) / 2, shaftX1 - shaftX0, d / 2 - shaftZ); // shaft south strip
      slab((shaftX0 + shaftX1) / 2, -(shaftZ + d / 2) / 2, shaftX1 - shaftX0, d / 2 - shaftZ); // shaft north strip
      slab((shaftX0 + shaftX1) / 2, (2.3 + shaftZ) / 2, shaftX1 - shaftX0, shaftZ - 2.3);   // south landing
    } else {
      floorSurf(0, 0, w, d, 0.2);
    }
    // stair core walls: east wall with door, north/south walls
    const coreWallX = shaftX1;
    box(M.interior, coreWallX, ly + FH / 2, (doorZ - 0.62 - shaftZ) / 2 - 0, 0.24, FH, (doorZ - 0.62) + shaftZ, 5);
    box(M.interior, coreWallX, ly + FH / 2, (doorZ + 0.62 + shaftZ) / 2, 0.24, FH, shaftZ - doorZ - 0.62, 5);
    box(M.interior, coreWallX, ly + 2.5 + (FH - 2.5) / 2, doorZ, 0.24, FH - 2.5, 1.24, 5);
    box(M.exitSign, coreWallX + 0.2, ly + 2.72, doorZ, 0.08, 0.3, 0.95, 2, false);
    for (const s of [-1, 1])
      box(M.interior, (shaftX0 + shaftX1) / 2, ly + FH / 2, s * shaftZ, shaftX1 - shaftX0, FH, 0.24, 5);
    // elevator shaft block beside cross-corridor (closed steel doors)
    box(M.concrete, shaftX1 + 1.3, ly + FH / 2, -shaftZ + 1.3, 2.6, FH, 2.6, 6);
    box(M.metal, shaftX1 + 1.3, ly + 1.15, -shaftZ + 2.62, 1.5, 2.3, 0.1, 3, false);
    // stairs to next floor (or rubble-blocked at fitted cap)
    if (f < floors - 1) {
      const flight = (lx, lzFrom, lyFrom, lzTo, lyTo) => {
        const steps = 12;
        for (let sI = 0; sI < steps; sI++) {
          const t = (sI + 0.5) / steps;
          box(M.concrete, lx, lyFrom + (lyTo - lyFrom) * t - 0.09, lzFrom + (lzTo - lzFrom) * t,
            1.6, 0.18, Math.abs(lzTo - lzFrom) / steps + 0.06, 4, false);
        }
        // solid stair base (stepped) so players climb the flight, not walk under it
        for (let sI = 0; sI < 4; sI++) {
          const t0 = sI / 4, t1 = (sI + 1) / 4;
          const topY2 = lyFrom + (lyTo - lyFrom) * t1;
          if (topY2 - ly > 0.12)
            box(M.concrete, lx, ly + (topY2 - ly) / 2 - 0.04, lzFrom + (lzTo - lzFrom) * (t0 + t1) / 2,
              1.25, topY2 - ly, Math.abs(lzTo - lzFrom) / 4 + 0.04, 5);
        }
        rampZ(lx, 2.05, lzFrom, lyFrom + 0.05, lzTo, lyTo + 0.05);
        // handrail
        box(M.metal, lx + 0.86, (lyFrom + lyTo) / 2 + 0.95, (lzFrom + lzTo) / 2, 0.07, 0.07, Math.abs(lzTo - lzFrom), 3, false);
      };
      flight(shaftX0 + 1.7, 2.3, ly, -2.2, ly + FH / 2);          // south -> north, half
      box(M.concrete, (shaftX0 + shaftX1) / 2, ly + FH / 2 - 0.14, -(2.2 + shaftZ) / 2,
        shaftX1 - shaftX0, 0.28, shaftZ - 2.2, 6, false);          // north landing
      box(M.interior, (shaftX0 + shaftX1) / 2, ly + (FH / 2 - 0.28) / 2, -(2.2 + shaftZ) / 2,
        shaftX1 - shaftX0, FH / 2 - 0.28, shaftZ - 2.2, 6);        // solid under landing
      floorSurf((shaftX0 + shaftX1) / 2, -(2.2 + shaftZ) / 2, shaftX1 - shaftX0, shaftZ - 2.2, ly + FH / 2 + 0.02);
      flight(shaftX0 + 4.9, -2.2, ly + FH / 2, 2.3, ly + FH);     // north -> south, top
      // well guard rail between flights
      box(M.metal, shaftX0 + 3.3, ly + 0.55, -0.15, 0.08, 1.1, 3.9, 3);
      box(M.metal, shaftX0 + 3.3, ly + FH / 2 + 0.55, -0.15, 0.08, 1.1, 3.9, 3);
    } else if (h > enterH + 2) {
      crates(shaftX0 + 2.2, 1.6, ly, 5); crates(shaftX0 + 4.6, -1.2, ly, 4); // collapsed upper floors
      box(M.concrete, shaftX0 + 3.3, ly + 1.5, 0.2, 5.6, 0.5, 3.4, 6);
    }
    // upper floors: each floor a different layout type (ground = lobby).
    // Type rotates by floor, offset per tower seed -> adjacent floors and
    // neighbouring towers never repeat the same overall layout.
    if (!ground) {
      const type = FLOOR_TYPES[(((o.seed ?? 1) - 1) + (f - 1)) % FLOOR_TYPES.length];
      floorTypes.push(type.zh);
      floorCorrZ.push(type.layout === 'corridor' ? type.corrZ : 0);
      const accent = floorAccentMat(type);
      const x0 = crossX1, x1 = w / 2 - 0.35, zHalf = d / 2 - 0.35;
      // floor-function sign on the stair-core wall, facing the cross-corridor
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.15), floorSignMat(type));
      const [signX, signZ] = W2(shaftX1 + 0.16, 0.55);
      sign.position.set(signX, baseY + ly + 2.05, signZ);
      sign.rotation.y = rot ? Math.PI : Math.PI / 2;
      ctx.root.add(sign);
      box(accent, shaftX1 + 0.14, ly + 1.42, 0.55, 0.06, 0.18, 2.8, 2, false);
      lightPanel(shaftX1 + 1.3, doorZ, ly);

      if (type.layout === 'corridor') {
        const corrZ = type.corrZ;
        const roomEdges = [];
        let rx = x0;
        while (rx < x1 - type.roomW * 0.72) { roomEdges.push(rx); rx += type.roomW + rnd() * 1.4; }
        roomEdges.push(x1);
        for (const side of [-1, 1]) {
          const wallZ = corrZ + side * 1.2;
          const roomFar = side * zHalf;
          const depth = Math.abs(roomFar - wallZ);
          const roomCz = (wallZ + roomFar) / 2;
          const nearZ = wallZ + side * 2.3, farZ = roomFar - side * 1.9;
          // accent stripe along the corridor wall
          box(accent, (x0 + x1) / 2, ly + 2.62, wallZ - side * 0.13, x1 - x0, 0.16, 0.05, 2, false);
          for (let i2 = 0; i2 < roomEdges.length - 1; i2++) {
            const a = roomEdges[i2], b = roomEdges[i2 + 1], cx = (a + b) / 2;
            const doorC = Math.min(b - 0.9, Math.max(a + 0.9, a + (b - a) * type.doorFrac));
            box(M.interior, (a + doorC - 0.55) / 2, ly + FH / 2, wallZ, doorC - 0.55 - a, FH, 0.2, 5);
            box(M.interior, (doorC + 0.55 + b) / 2, ly + FH / 2, wallZ, b - doorC - 0.55, FH, 0.2, 5);
            box(M.interior, doorC, ly + 2.42 + (FH - 2.42) / 2, wallZ, 1.1, FH - 2.42, 0.2, 5);
            box(M.wood, doorC - 0.5, ly + 1.18, wallZ + side * 0.42, 0.95, 2.36, 0.07, 2.6, false); // ajar door
            if (i2 < roomEdges.length - 2)
              box(M.interior, b, ly + FH / 2, roomCz, 0.2, FH, depth, 5); // room divider
            // ---- furnish by floor type: whole-room layout differs per type ----
            if (type.id === 'office') {
              desk(cx - 1.7, nearZ, ly); desk(cx + 1.7, nearZ, ly);
              desk(cx - 1.7, roomCz, ly); desk(cx + 1.7, roomCz, ly);
              desk(cx - 1.7, farZ, ly); desk(cx + 1.7, farZ, ly);
              cabinet(b - 0.65, roomCz, ly, false); cabinet(a + 0.65, roomCz, ly, false);
              shelfRow(cx, roomFar - side * 0.85, ly, Math.min(5.6, b - a - 1.8));
              if (rnd() > 0.45) sofa(cx, (nearZ + roomCz) / 2, ly);
              partition(cx, (roomCz + farZ) / 2, ly, Math.min(5.2, b - a - 1.6), true, 1.55, M.glass);
            } else if (type.id === 'dorm') {
              for (const bx of [a + 1.15, cx, b - 1.15]) bed(bx, roomFar - side * 1.3, ly, false, true);
              bed(a + 1.15, roomCz, ly, false, true); bed(b - 1.15, roomCz, ly, false, true);
              cabinet(cx - 0.8, nearZ, ly); cabinet(cx + 0.8, nearZ, ly);
              desk(cx, (nearZ + roomCz) / 2, ly);
            } else if (type.id === 'clinic') {
              for (const bx of [a + 1.5, cx, b - 1.5]) bed(bx, roomFar - side * 1.35, ly, false, false, accent);
              for (const px of [(a + cx) / 2, (cx + b) / 2])
                partition(px, roomFar - side * 1.9, ly, 3.4, false, 2.05, M.fabric); // curtains
              counter(cx, nearZ, ly, Math.min(4.2, b - a - 1.6), true);
              cabinet(a + 0.65, roomCz, ly, false); desk(b - 1.4, roomCz, ly, false);
            } else if (type.id === 'hotel') {
              bed(cx - 2.1, roomFar - side * 1.5, ly, false, false, accent);
              bed(cx + 0.4, roomFar - side * 1.5, ly, false, false, accent);
              sofa(cx - 1.2, nearZ, ly); desk(cx + 2.2, nearZ, ly);
              cabinet(b - 0.65, roomCz, ly, false); cabinet(b - 0.65, farZ, ly, false);
              // en-suite block in the far corner
              partition(b - 2.6, (roomCz + roomFar) / 2, ly, depth * 0.48, false, FH - 0.05);
              partition(b - 1.3, roomCz + side * depth * 0.02, ly, 2.6, true, FH - 0.05);
              longTable(cx + 1.6, roomCz, ly, 3.2, true);
            } else { // apartments: living room + bedroom split inside each unit
              partition(cx, (wallZ + side * 2.6 + roomFar) / 2, ly, depth - 2.6, false, FH - 0.05);
              sofa((a + cx) / 2, roomCz, ly);
              counter((a + cx) / 2, nearZ, ly, Math.min(4.4, cx - a - 1.2), true); // kitchen
              desk(a + 1.5, farZ, ly, false);
              bed((cx + b) / 2 - 0.6, roomFar - side * 1.4, ly, false, false, accent);
              cabinet(b - 0.65, roomCz, ly, false);
              crates((cx + b) / 2 + 1.4, nearZ, ly, 2);
            }
            lightPanel(cx, roomCz, ly);
          }
          // corridor pillars (offset per side) as combat cover
          for (let px = x0 + 4 + (side > 0 ? 2.2 : 0); px < x1 - 1.5; px += 8.5)
            box(M.concrete, px, ly + FH / 2, corrZ + side * 0.92, 0.45, FH, 0.45, 5);
        }
        if (rnd() > 0.3) // single cover crate hugging the wall, corridor stays passable
          box(M.crate, x0 + 3 + rnd() * Math.max(2, x1 - x0 - 6), ly + 0.42, corrZ + (rnd() > .5 ? 0.8 : -0.8), 0.8, 0.85, 0.8, 1.6);
        for (let px = x0 + 3; px < x1 - 1; px += 7) lightPanel(px, corrZ, ly);
      } else {
        // ---- open-plan floors: no corridor, whole-floor layout per type ----
        box(accent, x1 - 0.08, ly + 2.62, 0, 0.05, 0.16, d - 1.2, 2, false);
        for (let px = x0 + 5; px < x1 - 2; px += 9)
          for (const pz of [-zHalf / 2, zHalf / 2])
            box(M.concrete, px, ly + FH / 2, pz, 0.6, FH, 0.6, 5); // columns
        for (let px = x0 + 3; px < x1 - 1; px += 7)
          for (const pz of [-zHalf / 2, 0, zHalf / 2]) lightPanel(px, pz, ly);
        if (type.id === 'warehouse') {
          for (const rz of [-11, -7.2, -3.6, 3.6, 7.2, 11]) {
            if (Math.abs(rz) > zHalf - 1.7) continue;
            for (let sx = x0 + 4.6; sx < x1 - 3.4; sx += 8.6)
              shelfRow(sx, rz, ly, 6.8, true);
          }
          for (let i2 = 0; i2 < 7; i2++)
            crates(x0 + 3 + rnd() * (x1 - x0 - 6), (rnd() > .5 ? 1 : -1) * (5.4 + rnd() * 4), ly, 4);
          counter(x1 - 2.0, 0, ly, 4.6, false); // dispatch desk at the east end
        } else if (type.id === 'archive') {
          for (let px = x0 + 3.4; px < x1 - 6.5; px += 3.5)
            for (const side of [-1, 1])
              shelfRow(px, side * (zHalf / 2 + 0.9), ly, zHalf - 3.6, false);
          for (const rz of [-4.4, 0, 4.4]) desk(x1 - 3.4, rz, ly, false); // reading desks
          cabinet(x0 + 1.0, -zHalf + 1.0, ly); cabinet(x0 + 1.0, zHalf - 1.0, ly);
        } else if (type.id === 'canteen') {
          for (const rz of [-10.2, -6.8, -3.4, 3.4, 6.8, 10.2]) {
            if (Math.abs(rz) > zHalf - 1.8) continue;
            for (let tx = x0 + 4.2; tx < x1 - 8; tx += 6.4) longTable(tx, rz, ly, 4.8, true);
          }
          counter(x1 - 5.2, 0, ly, d * 0.52, false); // serving counter
          for (const side of [-1, 1])
            partition(x1 - 3.4, side * (zHalf / 2 + 1.6), ly, zHalf - 3.2, false, FH - 0.05); // kitchen wall, centre gap
          shelfRow(x1 - 1.6, -zHalf / 2, ly, zHalf - 3, false);
          shelfRow(x1 - 1.6, zHalf / 2, ly, zHalf - 3, false);
          crates(x0 + 2.2, -zHalf + 1.6, ly, 3); crates(x0 + 2.2, zHalf - 1.6, ly, 3);
        } else if (type.id === 'workshop') {
          for (let mx = x0 + 4.5; mx < x1 - 3; mx += 7.6)
            for (const rz of [-zHalf + 2.6, zHalf - 2.6]) { machine(mx, rz, ly); desk(mx + 2.6, rz, ly); }
          for (let mx = x0 + 6; mx < x1 - 4; mx += 8.8)
            for (const rz of [-4.6, 4.6]) { longTable(mx, rz, ly, 5.2, true); crates(mx + 3.4, rz, ly, 3); }
          partition(x0 + 2.0, -zHalf / 2, ly, zHalf - 2.5, false, 2.2); // tool cage
          cabinet(x1 - 0.8, -zHalf + 1.2, ly, false); cabinet(x1 - 0.8, zHalf - 1.2, ly, false);
        } else { // market: stall grid with canopies
          for (const rz of [-9.2, -4.4, 4.4, 9.2]) {
            if (Math.abs(rz) > zHalf - 2.0) continue;
            for (let sx = x0 + 4.0; sx < x1 - 3; sx += 6.2) stall(sx, rz, ly, accent);
          }
          shelfRow((x0 + x1) / 2, -zHalf + 1.1, ly, Math.min(16, x1 - x0 - 4), true);
          shelfRow((x0 + x1) / 2, zHalf - 1.1, ly, Math.min(16, x1 - x0 - 4), true);
          counter(x1 - 2.0, 0, ly, 5.2, false); // checkout
        }
      }
    } else {
      floorTypes.push('大堂/商店'); floorCorrZ.push(0);
      // ground lobby inside tower footprint + shop floor in podium ring
      for (const px of [-6, 0, 6]) for (const pz of [-d / 4, d / 4])
        if (px > shaftX1) box(M.concrete, px, ly + FH / 2, pz, 0.7, FH, 0.7, 5);
      // reception desk facing entrance
      const ent = frontLocal;
      if (ent === 'pz' || ent === 'nz') {
        const s = ent === 'pz' ? 1 : -1;
        box(M.wood, 0, ly + 0.55, s * (d / 2 - 4.2), 5.2, 1.1, 1.0, 2.6);
        box(M.dark, 0, ly + 1.32, s * (d / 2 - 4.2), 1.1, 0.45, 0.1, 2, false);
        sofa(-5.4, s * (d / 2 - 2.2), ly); sofa(5.4, s * (d / 2 - 2.2), ly);
      } else {
        const s = ent === 'px' ? 1 : -1;
        box(M.wood, s * (w / 2 - 4.2), ly + 0.55, 0, 1.0, 1.1, 5.2, 2.6);
        sofa(s * (w / 2 - 2.2), -5.4, ly, false); sofa(s * (w / 2 - 2.2), 5.4, ly, false);
      }
      // back offices / storage rooms along north & south walls, east portion
      // only so the central lobby and stair route stay open
      for (const side of [-1, 1]) {
        const a = 2.5, b = w / 2 - 0.35, doorC = a + 2.2;
        box(M.interior, (a + doorC - 0.55) / 2, ly + FH / 2, side * (d / 2 - 5.2), doorC - 0.55 - a, FH, 0.2, 5);
        box(M.interior, (doorC + 0.55 + b) / 2, ly + FH / 2, side * (d / 2 - 5.2), b - doorC - 0.55, FH, 0.2, 5);
        desk((a + b) / 2 - 2, side * (d / 2 - 2.8), ly);
        cabinet(b - 0.8, side * (d / 2 - 2.6), ly, false);
        crates(a + 1.4, side * (d / 2 - 3.4), ly, 3);
      }
      for (let px = -4; px <= 8; px += 6) { lightPanel(px, -3.4, ly); lightPanel(px, 3.4, ly); }
      // shop shelves in podium ring (front + sides), world-axis rows
      const shopY = 0.36;
      const shelfWorld = (cx, cz, len, alongX) => {
        // reuse shelfRow via local transform inverse: only when rot=0; else swap
        if (!rot) shelfRow(cx - x, cz - z, shopY, len, alongX);
        else shelfRow(-(cz - z), cx - x, shopY, len, !alongX);
      };
      const fz2 = z + front * (pd / 2 - 3.4);
      shelfWorld(x - pw * 0.3, fz2, pw * 0.34, true);
      shelfWorld(x + pw * 0.3, fz2, pw * 0.34, true);
      shelfWorld(x - pw / 2 + 3.2, z, pd * 0.55, false);
      shelfWorld(x + pw / 2 - 3.2, z, pd * 0.55, false);
      // checkout counters flanking entrance
      for (const s of [-1, 1])
        pushBox(M.wood, x + s * 5.6, baseY + 0.85, z + front * (pd / 2 - 6.4), 3.4, 1.05, 1.1, 2.6),
        CITY_WALLS.push({
          minX: x + s * 5.6 - 1.7, maxX: x + s * 5.6 + 1.7,
          minZ: z + front * (pd / 2 - 6.4) - 0.55, maxZ: z + front * (pd / 2 - 6.4) + 0.55,
          minY: baseY + 0.3, maxY: baseY + 1.4,
        });
    }
  }
  // solid shell above fitted floors
  if (h > enterH + 0.5) {
    const upper = ctx.building(w, h - enterH, d, facadeMat, ctx.roofFlat, 30, { bare: true });
    upper.position.set(x, baseY + enterH, z); upper.rotation.y = rot; ctx.root.add(upper);
  }
  // plinth
  pushBox(M.concrete, x, topY + 0.1, z, (rot ? d : w) + 0.5, 0.65, (rot ? w : d) + 0.5, 8);
  const [shaftWX, shaftWZ] = W2((shaftX0 + shaftX1) / 2, 0);
  const [corrWX, corrWZ] = W2((crossX1 + w / 2) / 2, 0);
  CITY_ENTERABLE.push({
    x, z, doorX: x, doorZ: z + front * (pd / 2 + 2), front, floors, h, name,
    baseY, w, d, rot, pw, pd, shaftX: shaftWX, shaftZ: shaftWZ, corrX: corrWX, corrZ: corrWZ,
    floorTypes, floorCorrZ, fh: FH,
  });
  if (CITY_ENTERABLE.length === 1) {
    // practice targets: lobby + first corridor (world coords via local transform)
    const T = (lx, ly, lz) => { const [wx, wz] = W2(lx, lz); CITY_TARGETS.push({ x: wx, y: baseY + ly, z: wz }); };
    T(3.5, 1.5, -d / 2 + 2.4); T(-1.5, 1.5, d / 2 - 2.4); T(w / 2 - 2.2, 1.5, 0);
    T(crossX1 + 6, FH + 1.5, 0); T(w / 2 - 2.2, FH + 1.5, 0); T(crossX1 + 8, FH * 2 + 1.5, 1.9);
  }
}

// ---------- real-asset instancing ----------
const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const assetCache = new Map();
async function loadPrimitives(path) {
  if (!assetCache.has(path)) {
    assetCache.set(path, (async () => {
      const gltf = await gltfLoader.loadAsync(BASE + path);
      gltf.scene.updateMatrixWorld(true);
      const prims = [];
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone();
        // gltf-transform quantizes attributes; bake node transform only after
        // dequantizing to float, or instanced copies collapse into slabs
        for (const name of Object.keys(geo.attributes)) {
          const a = geo.attributes[name];
          if (a.array instanceof Float32Array) continue;
          const out = new Float32Array(a.count * a.itemSize);
          for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) out[i * a.itemSize + j] = a.getComponent(i, j);
          geo.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
        }
        geo.applyMatrix4(o.matrixWorld);
        const mats = [].concat(o.material).map((m) => {
          const c = m.clone();
          if (c.transparent) { c.transparent = false; c.alphaTest = 0.42; } // leaves/wire: cutout, no sort cost
          if (/leaves|twig|wire/i.test(c.name || '')) c.color.setRGB(1.75, 1.85, 1.6); // photogrammetry foliage reads near-black backlit
          c.side = THREE.DoubleSide;
          return c;
        });
        prims.push({ geo, mat: Array.isArray(o.material) ? mats : mats[0] });
      });
      return prims;
    })());
  }
  return assetCache.get(path);
}
// placements: [{x,z,rot,s,sy,y}] -> one InstancedMesh per primitive
async function scatter(root, path, placements, { shadow = true } = {}) {
  if (!placements.length) return;
  const prims = await loadPrimitives(path);
  const dummy = new THREE.Object3D();
  const matrices = placements.map((p) => {
    dummy.position.set(p.x, (p.y ?? heightAt(p.x, p.z)) + (p.yOff ?? -0.15), p.z);
    dummy.rotation.set(p.rx ?? 0, p.rot ?? 0, p.rz ?? 0);
    dummy.scale.set(p.s ?? 1, p.sy ?? p.s ?? 1, p.s ?? 1);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  });
  for (const { geo, mat } of prims) {
    const im = new THREE.InstancedMesh(geo, mat, matrices.length);
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false;
    im.instanceMatrix.needsUpdate = true;
    root.add(im);
  }
}
const inZone = (z, spread = 1.8) => [z.x + (rnd() - .5) * z.r * spread, z.z + (rnd() - .5) * z.r * spread];
function forestPoints(count, { zoneClear = 0.72, maxH = 92 } = {}) {
  const pts = []; let guard = 0;
  while (pts.length < count && guard++ < count * 8) {
    const x = (rnd() - .5) * (MAP_SIZE - 60), z = (rnd() - .5) * (MAP_SIZE - 60);
    const h = heightAt(x, z);
    if (h < 0 || h > maxH) continue;
    if (pads.some(([px, pz, pr]) => Math.hypot(x - px, z - pz) < pr * zoneClear)) continue;
    if (Math.abs(z - 0.55 * x - 180) < 42) continue;
    pts.push([x, z]);
  }
  return pts;
}

export async function buildTarkovMap(base = './assets/') {
  BASE = base;
  seed = 20261216;
  const root = new THREE.Group(); root.name = 'tarkov-bigmap';
  root.add(terrain());

  const river = new THREE.Mesh(new THREE.PlaneGeometry(1900, 46),
    std({ color: 0x2a3a3e, roughness: .08, metalness: .55, transparent: true, opacity: .94 }));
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
    [[80, 60], [-10, 300], [-40, 500], [60, 600], [180, 680]],
    [[-380, 280], [-240, 380], [-40, 425]],
    [[420, 340], [190, 420], [-40, 425]],
  ];
  R.forEach(p => root.add(road(p)));

  const facadeA = std({ map: acg('Facade018A'), normalMap: acg('Facade018A', 'NormalGL'), roughness: .92 });
  const facadeB = std({ map: acg('Facade020A'), normalMap: acg('Facade020A', 'NormalGL'), roughness: .92 });
  const brick = std({ map: acg('Bricks097'), normalMap: acg('Bricks097', 'NormalGL') });
  const plaster = std({ map: ph('damaged_plaster'), normalMap: ph('damaged_plaster', 'nor_gl') });
  const plaster2 = std({ map: acg('PaintedPlaster015'), normalMap: acg('PaintedPlaster015', 'NormalGL') });
  const concrete = std({ map: acg('Concrete048'), normalMap: acg('Concrete048', 'NormalGL') });
  const corrugated = std({ map: acg('RustyCorrugated'), normalMap: acg('RustyCorrugated', 'NormalGL'), roughness: .82, metalness: .25 });
  const roofFlat = std({ map: acg('concrete_floor'), color: 0x8f8b84 });
  const roofTiles = std({ map: ph('grey_roof_tiles_02'), normalMap: ph('grey_roof_tiles_02', 'nor_gl') });
  const planks = std({ map: acg('WeatheredPlanks'), normalMap: acg('WeatheredPlanks', 'NormalGL') });
  const tinted = (m, hex) => { const c = m.clone(); c.color = new THREE.Color(hex); return c; };
  // interior materials (scanned sets; slight emissive so rooms read indoors)
  const interiorMats = {
    interior: tinted(std({ map: acg('PaintedPlaster015'), normalMap: acg('PaintedPlaster015', 'NormalGL') }), 0xcfc8b8),
    podiumWall: tinted(plaster2, 0xb4a892),
    floorTile: tinted(std({ map: acg('Tiles139'), normalMap: acg('Tiles139', 'NormalGL'), roughness: .6 }), 0x9a968e),
    ceiling: tinted(std({ map: acg('OfficeCeiling006'), normalMap: acg('OfficeCeiling006', 'NormalGL') }), 0xb8b4aa),
    wood: tinted(std({ map: acg('Wood051'), normalMap: acg('Wood051', 'NormalGL') }), 0xa88a68),
    crate: tinted(std({ map: acg('WeatheredPlanks'), normalMap: acg('WeatheredPlanks', 'NormalGL') }), 0xb09a7c),
    metal: tinted(std({ map: acg('Metal046B'), normalMap: acg('Metal046B', 'NormalGL'), roughness: .55, metalness: .6 }), 0x8b9094),
    concrete: tinted(concrete, 0xa39d92),
    roofSlab: tinted(roofFlat, 0x8f8b84),
    fabric: tinted(std({ map: acg('Fabric083'), normalMap: acg('Fabric083', 'NormalGL') }), 0x6e7268),
    dark: std({ color: 0x1c1e20, roughness: .4, metalness: .3 }),
    glass: std({ color: 0x2a3a40, roughness: .12, metalness: .55, transparent: true, opacity: .55 }),
    lightPanel: new THREE.MeshStandardMaterial({ color: 0xf2ecd8, emissive: 0xffe9bb, emissiveIntensity: 1.6, roughness: .5 }),
    exitSign: new THREE.MeshStandardMaterial({ color: 0x0d3a24, emissive: 0x1fd873, emissiveIntensity: 1.4, roughness: .5 }),
  };
  interiorMats.interior.emissive = new THREE.Color(0x171512);
  interiorMats.ceiling.emissive = new THREE.Color(0x141311);
  const place = (obj, x, z, rot = 0) => { obj.position.set(x, heightAt(x, z) - 0.4, z); obj.rotation.y = rot; root.add(obj); return obj; };
  const inCity = (x, z) => Math.abs(x + 40) < 205 && Math.abs(z - 425) < 185; // keep scatter out of streets/interiors

  // placements for real components attached to buildings/zones
  const P = { shutterDoor: [], shutterWin: [], aircon: [], lamp: [], bench: [], ladder: [], fence: [], crane: [], car: [], barrier: [], rubble: [], cityTree: [], trash: [] };
  const attach = (list, bx, bz, brot, lx, ly, lz, s = 1, extraRot = 0) => {
    const c = Math.cos(brot), sn = Math.sin(brot);
    list.push({
      x: bx + lx * c + lz * sn, z: bz - lx * sn + lz * c,
      y: heightAt(bx, bz) - 0.4 + ly, rot: brot + extraRot, s,
    });
  };

  // dorms
  for (let i = 0; i < 7; i++) {
    const w = 34 + rnd() * 22, h = 22 + rnd() * 20, d = 18 + rnd() * 10;
    const x = -320 + (rnd() - .5) * 190, z = -260 + (rnd() - .5) * 170, rot = (rnd() - .5) * .7;
    place(building(w, h, d, tinted(i % 2 ? facadeA : facadeB, [0xbfb49e, 0xb0a48e, 0xc6bfae][i % 3]), roofFlat, 26), x, z, rot);
    attach(P.shutterDoor, x, z, rot, -w * .28, 0, d / 2 + 0.12, 1.15);
    for (let k = 0; k < 5; k++) attach(P.aircon, x, z, rot, (rnd() - .5) * w * .8, 3.5 + rnd() * (h - 6), d / 2 + 0.35, 1);
    attach(P.bench, x, z, rot, w * .3, 0.35, d / 2 + 3.2, 1.4, Math.PI);
    attach(P.ladder, x, z, rot, w / 2 + 0.4, 0.35, (rnd() - .5) * d * .6, 2.6, Math.PI / 2);
  }
  // factory
  for (let i = 0; i < 6; i++) {
    const w = 55 + rnd() * 45, h = 16 + rnd() * 10, d = 34 + rnd() * 22;
    const x = 300 + (rnd() - .5) * 230, z = -320 + (rnd() - .5) * 210, rot = (rnd() - .5) * .5;
    place(building(w, h, d, tinted(i % 2 ? corrugated : concrete, [0xa89a86, 0x9a8e7e, 0xb0a494][i % 3]), corrugated, 14), x, z, rot);
    for (let k = 0; k < 3; k++) attach(P.shutterDoor, x, z, rot, -w * .3 + k * w * .3, 0, d / 2 + 0.12, 2.3);
    for (let k = 0; k < 2; k++) attach(P.shutterWin, x, z, rot, (rnd() - .5) * w * .7, h * .55, d / 2 + 0.12, 1.5);
  }
  P.crane.push({ x: 300, z: -320, y: heightAt(300, -320) + 15, rot: .4, s: 2.6 });
  P.crane.push({ x: 95, z: 75, y: heightAt(95, 75) + 12, rot: -.3, s: 2.2 });
  for (let i = 0; i < 4; i++) {
    const ch = new THREE.Mesh(scaleBoxUV(new THREE.CylinderGeometry(3.0, 4.8, 62, 14), 30, 62, 30, 12), brick);
    ch.castShadow = true;
    place(ch, 300 + (rnd() - .5) * 200, -320 + (rnd() - .5) * 180); ch.position.y += 31;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.05, .35, 6, 18), concrete);
    rim.rotation.x = Math.PI / 2; rim.position.copy(ch.position); rim.position.y += 31; root.add(rim);
  }
  for (let i = 0; i < 5; i++) {
    const r = 6 + rnd() * 4, h = 9 + rnd() * 6;
    const tank = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 18), tinted(corrugated, 0x948c7c));
    body.position.y = h / 2; body.castShadow = body.receiveShadow = true; tank.add(body);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), tinted(corrugated, 0x847c6c));
    cap.scale.y = .35; cap.position.y = h; cap.castShadow = true; tank.add(cap);
    place(tank, 300 + (rnd() - .5) * 260, -320 + (rnd() - .5) * 240);
  }
  // village
  for (let i = 0; i < 26; i++) {
    const w = 11 + rnd() * 8, d = 9 + rnd() * 7, h = 5 + rnd() * 3.5;
    const house = building(w, h, d, tinted([plaster, plaster2, brick][i % 3], [0xcabfa8, 0xbcb098, 0xd2c8b6][i % 3]), roofTiles, 9, { bare: true });
    const pr = prismRoof(w + 1.6, 3.6 + rnd() * 1.6, d + 1.6, tinted(roofTiles, [0xa8a094, 0x9c8e7e, 0xb2aa9e][i % 3]));
    pr.position.y = h - 0.05; house.add(pr);
    const chim = new THREE.Mesh(new THREE.BoxGeometry(1, 2.6, 1), brick);
    chim.position.set(w * .28, h + 3.4, 0); chim.castShadow = true; house.add(chim);
    const x = -380 + (rnd() - .5) * 230, z = 280 + (rnd() - .5) * 220, rot = rnd() * Math.PI;
    place(house, x, z, rot);
    attach(P.shutterWin, x, z, rot, -w * .22, h * .42, d / 2 + 0.1, .62);
    attach(P.shutterDoor, x, z, rot, w * .26, 0, d / 2 + 0.1, .92);
    if (rnd() > .5) attach(P.bench, x, z, rot, 0, 0.35, d / 2 + 2.4, 1.3, Math.PI);
    if (rnd() > .55) { // chainlink yard fence run (real model, 8.1m segment)
      const fx = x + (rnd() - .5) * 30, fz = z + (rnd() - .5) * 30;
      P.fence.push({ x: fx, z: fz, rot: rnd() * Math.PI, s: 1 });
    }
  }
  // depot
  for (let i = 0; i < 5; i++) {
    const w = 48 + rnd() * 30, h = 13 + rnd() * 6, d = 30 + rnd() * 16;
    const x = 80 + (rnd() - .5) * 220, z = 60 + (rnd() - .5) * 200, rot = (rnd() - .5) * .6;
    place(building(w, h, d, tinted(i % 2 ? plaster : concrete, 0xbcae96), corrugated, 15), x, z, rot);
    for (let k = 0; k < 3; k++) attach(P.shutterDoor, x, z, rot, -w * .3 + k * w * .3, 0, d / 2 + 0.12, 2.1);
  }
  // sawmill
  for (let i = 0; i < 4; i++) {
    const w = 34 + rnd() * 20, h = 9 + rnd() * 4, d = 20 + rnd() * 12;
    const x = 420 + (rnd() - .5) * 180, z = 340 + (rnd() - .5) * 170, rot = (rnd() - .5) * .8;
    place(building(w, h, d, tinted(planks, 0xa6967e), corrugated, 10), x, z, rot);
    attach(P.shutterDoor, x, z, rot, 0, 0, d / 2 + 0.12, 1.9);
  }
  // checkpoint tower + real concrete barriers
  {
    const tower = new THREE.Group();
    const legMat = std({ color: 0x4c4a44, roughness: .85, metalness: .3 });
    for (const [lx, lz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(.16, .16, 13, 6), legMat);
      leg.position.set(lx * .8, 6.5, lz * .8); leg.rotation.z = lx * .028; leg.rotation.x = -lz * .028;
      leg.castShadow = true; tower.add(leg);
    }
    const cabin = building(6.4, 3.4, 6.4, tinted(plaster2, 0xbcb098), corrugated, 8);
    cabin.position.y = 13; tower.add(cabin);
    place(tower, -60, -520, .4);
  }

  // ---------- city high-rise district (wasteland streets + shops) ----------
  {
    const CX = -40, CZ = 425, GY = heightAt(CX, CZ); // pad centre height (~6)
    CITY_COLLIDERS.length = 0; CITY_STREETS.length = 0;
    CITY_WALLS.length = 0; CITY_FLOORS.length = 0; CITY_RAMPS.length = 0;
    CITY_ENTERABLE.length = 0; CITY_TARGETS.length = 0;
    const glass = std({ color: 0x1d272d, roughness: .14, metalness: .65 });
    const paving = std({ map: acg('PavingStones138'), normalMap: acg('PavingStones138', 'NormalGL'), color: 0x847e72 });
    const cityAsphalt = std({ map: acg('Asphalt031'), normalMap: acg('Asphalt031', 'NormalGL'), color: 0x77736d, roughness: .96 });
    // district ground slab (sidewalk paving) sitting on the flattened pad
    const slab = new THREE.Mesh(scaleBoxUV(new THREE.BoxGeometry(392, 1.2, 352), 392, 1.2, 352, 6),
      [concrete, concrete, paving, concrete, concrete, concrete]);
    slab.position.set(CX, GY - 0.35, CZ); slab.receiveShadow = true; root.add(slab);
    const topY = GY + 0.25;
    // district ground surface for walk mode
    CITY_FLOORS.push({ minX: CX - 196, maxX: CX + 196, minZ: CZ - 176, maxZ: CZ + 176, y: topY + 0.16 });
    const avenuesX = [-132, -44, 44, 132];        // north-south avenues (local x)
    const streetsZ = [-118, -38, 42, 122];        // east-west streets (local z)
    const flat = (w, d, mat, x, z, y) => {
      const m = new THREE.Mesh(scaleBoxUV(new THREE.BoxGeometry(w, .18, d), w, .18, d, 13),
        [mat, mat, mat, mat, mat, mat]);
      m.position.set(x, y, z); m.receiveShadow = true; root.add(m); return m;
    };
    for (const lx of avenuesX) {
      flat(21, 352, cityAsphalt, CX + lx, CZ, topY + .06);
      CITY_STREETS.push({ x: CX + lx, z: CZ, w: 21, d: 352 });
      for (const side of [-1, 1]) flat(4.6, 352, paving, CX + lx + side * 12.8, CZ, topY + .16); // sidewalks
    }
    for (const lz of streetsZ) {
      flat(392, 19, cityAsphalt, CX, CZ + lz, topY + .08);
      CITY_STREETS.push({ x: CX, z: CZ + lz, w: 392, d: 19 });
      for (const side of [-1, 1]) flat(392, 4.2, paving, CX, CZ + lz + side * 11.6, topY + .18);
    }
    // lane dashes + crosswalks (instanced paint, worn white)
    const paint = new THREE.InstancedMesh(new THREE.BoxGeometry(.32, .05, 3.4),
      std({ color: 0xd8d4c8, roughness: .9 }), 900);
    let pi = 0; const dummy = new THREE.Object3D();
    const dash = (x, z, rot) => {
      if (pi >= 900) return;
      dummy.position.set(x, topY + .2, z); dummy.rotation.set(0, rot, 0);
      dummy.scale.setScalar(1); dummy.updateMatrix(); paint.setMatrixAt(pi++, dummy.matrix);
    };
    for (const lx of avenuesX) for (let z = -168; z <= 168; z += 9) dash(CX + lx, CZ + z, 0);
    for (const lz of streetsZ) for (let x = -188; x <= 188; x += 9) dash(CX + x, CZ + lz, Math.PI / 2);
    for (const lx of avenuesX) for (const lz of streetsZ)
      for (let k = -3; k <= 3; k++) { dash(CX + lx + k * 2.6, CZ + lz - 13.5, 0); dash(CX + lx + k * 2.6, CZ + lz + 13.5, 0); }
    paint.count = pi; paint.receiveShadow = true; root.add(paint);
    dummy.rotation.set(0, 0, 0);

    // shop signs (canvas boards, wasteland-faded)
    const signTex = (text, bg, fg) => canvasTex(512, (g, s2) => {
      g.fillStyle = bg; g.fillRect(0, 0, s2, s2);
      g.fillStyle = 'rgba(0,0,0,.18)';
      for (let i = 0; i < 260; i++) g.fillRect(rnd() * s2, rnd() * s2, 3 + rnd() * 26, 2 + rnd() * 7);
      g.font = 'bold 118px sans-serif'; g.textAlign = 'center'; g.fillStyle = fg;
      g.save(); g.translate(s2 / 2, s2 / 2); g.scale(1, 3.4); // board is ~10:1, pre-stretch glyphs
      g.fillText(text, 0, 42); g.restore();
    });
    const SHOPS = [
      ['惠民超市', '#7a2e22', '#f0d9a8'], ['同仁药店', '#274d3d', '#e8e4d2'], ['老街面馆', '#8a5a1e', '#fff2d8'],
      ['五金建材', '#2e4256', '#dfe6ea'], ['锈港银行', '#3d3a33', '#e5cf8f'], ['夜归人旅店', '#4a2e4e', '#ecd8f2'],
      ['汽修配件', '#5c3a26', '#f2e2c8'], ['烟酒副食', '#6e2430', '#f6e3c2'], ['手机维修', '#1e4a56', '#cfeef2'],
      ['废品回收', '#4c5228', '#eef0d0'], ['兰州拉面', '#7a3a1a', '#ffe9c4'], ['诊所', '#33505e', '#e2f0f2'],
    ];
    let shopIdx = 0;
    const towerMats = [facadeA, facadeB, facadeB, facadeA, facadeA];
    const towerTints = [0xb8ac96, 0xa79c8a, 0xc2b8a4, 0x9d9484, 0xb2a48e, 0xa89a90];
    // tower grid in the blocks between streets; heights 40-98m
    const blockX = [-176, -88, 0, 88, 176], blockZ = [-78, 2, 82, 152];
    let ti = 0;
    for (const bx of blockX) for (const bz of blockZ) {
      ti++;
      if (ti === 8) continue; // one collapsed / rubble lot
      const edge = Math.abs(bx) > 150;
      const w = 30 + rnd() * 13, d = 27 + rnd() * 11;
      const h = edge ? 34 + rnd() * 26 : 52 + rnd() * 46;
      const x = CX + bx + (rnd() - .5) * 7, z = CZ + bz + (rnd() - .5) * 6;
      const rot = rnd() > .5 ? 0 : Math.PI / 2;
      const tw = rot ? d : w, td = rot ? w : d;
      const front = (bz <= 2 ? 1 : -1); // face nearest east-west street
      const pw = tw + 11, pd = td + 9;
      // enterable tower: hollow shell, podium shop + lobby, stair core,
      // corridor/rooms with furniture cover (see buildEnterableTower)
      buildEnterableTower(
        { mats: interiorMats, building, roofFlat, root },
        {
          x, z, w, d, h, rot, topY, front, seed: ti,
          facadeMat: tinted(towerMats[ti % towerMats.length], towerTints[ti % towerTints.length]),
          name: SHOPS[shopIdx % SHOPS.length][0],
        });
      // setback crown on tall towers
      if (h > 68) {
        const crown = building(w * .62, 9 + rnd() * 7, d * .62,
          tinted(towerMats[(ti + 2) % towerMats.length], towerTints[(ti + 3) % towerTints.length]), roofFlat, 30);
        crown.position.set(x, topY - .2 + h + .6, z); crown.rotation.y = rot; root.add(crown);
      }
      // rooftop water tank
      if (rnd() > .4) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 4.6, 14), tinted(corrugated, 0x8e8676));
        tank.position.set(x + (rnd() - .5) * tw * .5, topY - .2 + h + 3, z + (rnd() - .5) * td * .5);
        tank.castShadow = true; root.add(tank);
      }
      CITY_COLLIDERS.push({ x, z, w: tw + 12, d: td + 10, h });
      const fz = z + front * (pd / 2);
      const [sName, sBg, sFg] = SHOPS[shopIdx++ % SHOPS.length];
      const sign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(pw * .78, 26), 2.5, .4),
        std({ map: signTex(sName, sBg, sFg), roughness: .85 }));
      sign.position.set(x, topY + 6.1, fz + front * .35);
      if (front < 0) sign.rotation.y = Math.PI;
      sign.castShadow = true; root.add(sign);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(pw * .8, .22, 3.4), tinted(corrugated, 0x9a8a72));
      awning.position.set(x, topY + 4.95, fz + front * 1.8); awning.rotation.x = front * .32;
      awning.castShadow = true; root.add(awning);
      for (const k of [0, 2]) // side shutters only; centre is the open entrance
        P.shutterDoor.push({ x: x - pw * .3 + k * pw * .3, z: fz + front * .3, y: topY, rot: front > 0 ? 0 : Math.PI, s: 1.25 });
      for (let k = 0; k < 9; k++) // AC units up the facade
        P.aircon.push({ x: x + (rnd() - .5) * tw * .85, z: z + front * (td / 2 + .4), y: topY + 9 + rnd() * (h - 13), rot: front > 0 ? 0 : Math.PI, s: 1 });
      const [s2Name, s2Bg, s2Fg] = SHOPS[shopIdx++ % SHOPS.length];
      const sign2 = new THREE.Mesh(new THREE.BoxGeometry(.4, 2.5, Math.min(pd * .76, 24)),
        std({ map: signTex(s2Name, s2Bg, s2Fg), roughness: .85 }));
      sign2.position.set(x + pw / 2 + .35, topY + 6.1, z); sign2.castShadow = true; root.add(sign2);
      const awning2 = new THREE.Mesh(new THREE.BoxGeometry(3.4, .22, pd * .78), tinted(corrugated, 0x8a7a64));
      awning2.position.set(x + pw / 2 + 1.8, topY + 4.95, z); awning2.rotation.z = -.32;
      awning2.castShadow = true; root.add(awning2);
      P.bench.push({ x: x + pw * .32, z: fz + front * 4.6, y: topY + .35, rot: front > 0 ? Math.PI : 0, s: 1.4 });
      if (rnd() > .45) P.ladder.push({ x: x + tw / 2 + .5, z: z + (rnd() - .5) * td * .5, y: topY + .3, rot: Math.PI / 2, s: 3.4 });
    }
    // collapsed lot: rubble, tilted slab, exposed rebar-ish beams, fence
    {
      const x = CX + 0, z = CZ + 2;
      const stub = building(34, 13, 30, tinted(facadeB, 0xa29886), roofFlat, 30);
      stub.position.set(x, topY - .2, z); stub.rotation.z = .045; root.add(stub);
      CITY_COLLIDERS.push({ x, z, w: 40, d: 36, h: 13 });
      CITY_WALLS.push({ minX: x - 17, maxX: x + 17, minZ: z - 15, maxZ: z + 15, minY: topY, maxY: topY + 13 });
      const slabTilt = new THREE.Mesh(new THREE.BoxGeometry(30, 1.1, 24), concrete);
      slabTilt.position.set(x + 9, topY + 6.5, z + 7); slabTilt.rotation.set(.5, .3, .22);
      slabTilt.castShadow = slabTilt.receiveShadow = true; root.add(slabTilt);
      for (let i = 0; i < 46; i++)
        P.rubble.push({ x: x + (rnd() - .5) * 62, z: z + (rnd() - .5) * 54, rot: rnd() * Math.PI * 2, s: .7 + rnd() * 1.7, y: topY, yOff: -.2 });
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2;
        P.fence.push({ x: x + Math.cos(a) * 40, z: z + Math.sin(a) * 34, y: topY, rot: -a + Math.PI / 2, s: 1.2 });
      }
    }
    // street furniture: lamps, parked wreck cars, barriers, trees, trash
    for (const lx of avenuesX) for (let z = -160; z <= 160; z += 40) {
      P.lamp.push({ x: CX + lx + 12.6, z: CZ + z, y: topY, rot: Math.PI, s: 1.7 });
      P.lamp.push({ x: CX + lx - 12.6, z: CZ + z + 20, y: topY, rot: 0, s: 1.7 });
      if (rnd() > .35) P.car.push({ x: CX + lx + (rnd() > .5 ? 7.6 : -7.6), z: CZ + z + (rnd() - .5) * 16, y: topY + .18, rot: (rnd() - .5) * .35 + (rnd() > .5 ? 0 : Math.PI), s: 1.02, yOff: 0 });
      if (rnd() > .5) P.cityTree.push({ x: CX + lx + (rnd() > .5 ? 12.8 : -12.8), z: CZ + z + 10, y: topY, rot: rnd() * Math.PI * 2, s: 1.7 + rnd() * .8, sy: 2.1 + rnd(), yOff: -.2 });
    }
    for (const lz of streetsZ) for (let x = -180; x <= 180; x += 45) {
      if (rnd() > .45) P.car.push({ x: CX + x + (rnd() - .5) * 14, z: CZ + lz + (rnd() > .5 ? 6.4 : -6.4), y: topY + .2, rot: Math.PI / 2 + (rnd() - .5) * .3, s: 1.02, yOff: 0 });
      if (rnd() > .55) P.trash.push({ x: CX + x, z: CZ + lz + (rnd() > .5 ? 11.4 : -11.4), y: topY + .15, rot: rnd() * Math.PI * 2, s: 1 + rnd() * .6, yOff: 0 });
    }
    for (let i = 0; i < 26; i++) { // checkpoint-style barriers across avenue mouths
      const lx = avenuesX[i % avenuesX.length];
      P.barrier.push({ x: CX + lx + (rnd() - .5) * 13, z: CZ + (i % 2 ? 158 : -158) + (rnd() - .5) * 8, y: topY + .15, rot: rnd() * .8 - .4, s: 1.9, yOff: 0 });
    }
  }

  // street props as cover colliders (approx AABB, rotation snapped)
  for (const c of P.car) {
    const alongZ = Math.abs(Math.sin(c.rot)) < 0.5;
    CITY_WALLS.push({
      minX: c.x - (alongZ ? 1.0 : 2.3), maxX: c.x + (alongZ ? 1.0 : 2.3),
      minZ: c.z - (alongZ ? 2.3 : 1.0), maxZ: c.z + (alongZ ? 2.3 : 1.0),
      minY: c.y, maxY: c.y + 1.55,
    });
  }
  for (const b of P.barrier) CITY_WALLS.push({
    minX: b.x - 1.9, maxX: b.x + 1.9, minZ: b.z - 0.55, maxZ: b.z + 0.55, minY: b.y, maxY: b.y + 1.15,
  });
  flushBoxes(root); // merged enterable-tower interiors

  // chainlink perimeter runs: factory + depot + checkpoint
  for (const [cx, cz, rad, n] of [[300, -320, 150, 26], [80, 60, 140, 22], [-60, -520, 85, 16]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (rnd() > .82) continue; // gaps / gates
      P.fence.push({ x: cx + Math.cos(a) * rad, z: cz + Math.sin(a) * rad, rot: -a + Math.PI / 2, s: 1.35 });
    }
  }
  // street lamps along zone streets
  for (const z of ZONES) for (let i = 0; i < 9; i++) {
    const [x, zz] = inZone(z, 1.5);
    P.lamp.push({ x, z: zz, rot: rnd() * Math.PI * 2, s: 1.55 });
  }

  // containers (lightened rust tints; corrugated scanned texture)
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const contGeo = scaleBoxUV(new THREE.BoxGeometry(12, 2.9, 2.6), 12, 2.9, 2.6, 7);
  const conts = new THREE.InstancedMesh(contGeo, std({ map: acg('RustyCorrugated'), color: 0xffffff, roughness: .8, metalness: .3 }), 200);
  const contCols = [0xf2d2b2, 0xc8dde6, 0xd2e0bc, 0xeae6dc, 0xe2bcac, 0xcbd8e4];
  let ci = 0;
  for (const z of ZONES) for (let i = 0; i < 33 && ci < 200; i++) {
    const [x, zz] = inZone(z, 1.7);
    if (inCity(x, zz)) continue;
    dummy.position.set(x, heightAt(x, zz) + 1.45 + (rnd() > .82 ? 2.9 : 0), zz);
    dummy.rotation.set(0, rnd() * Math.PI, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
    conts.setMatrixAt(ci, dummy.matrix);
    conts.setColorAt(ci, col.setHex(contCols[(rnd() * contCols.length) | 0])); ci++;
  }
  conts.count = ci; conts.castShadow = conts.receiveShadow = true; root.add(conts);

  // log piles (bark texture) at sawmill/village
  const barkMat = std({ map: ph('pine_bark'), normalMap: ph('pine_bark', 'nor_gl') });
  const logs = new THREE.InstancedMesh(new THREE.CylinderGeometry(.42, .48, 9, 8), barkMat, 420);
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

  // power poles + wires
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
    root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wirePts),
      new THREE.LineBasicMaterial({ color: 0x222222, transparent: true, opacity: .6 })));
  }

  // ---------- real vegetation / rocks / props (instanced photogrammetry) ----------
  const jobs = [];
  const add = (path, placements, opts) => jobs.push(scatter(root, path, placements, opts));

  const treePts = forestPoints(980);
  // real pines (14-20m photogrammetry, 3 variants) dominate, broadleaf mixed in
  for (let v = 0; v < 3; v++) {
    add(`models/nature/pine_tree_0${v}.glb`, treePts.slice(v * 240, v * 240 + 240).map(([x, z]) => ({
      x, z, rot: rnd() * Math.PI * 2, s: 0.85 + rnd() * 0.45, sy: 0.9 + rnd() * 0.5, yOff: -0.25,
    })));
  }
  add('models/nature/tree_small_02.glb', treePts.slice(720, 860).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 2.1 + rnd() * 1.3, sy: 2.5 + rnd() * 1.5, yOff: -0.3,
  })));
  add('models/nature/island_tree_02.glb', treePts.slice(860).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 2.3 + rnd() * 1.4, sy: 2.7 + rnd() * 1.6, yOff: -0.3,
  })));
  // sparse trees inside zone edges
  const zoneTrees = [];
  for (const z of ZONES) for (let i = 0; i < 16; i++) { const [x, zz] = inZone(z, 2.1); zoneTrees.push([x, zz]); }
  add('models/nature/tree_small_02.glb', zoneTrees.map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 1.9 + rnd(), sy: 2.3 + rnd() * 1.2, yOff: -0.3,
  })));
  add('models/nature/dead_tree_trunk_02.glb', forestPoints(130, { zoneClear: .5 }).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 1.8 + rnd() * 1.6, yOff: 0.1,
  })));
  add('models/nature/tree_stump_01.glb', forestPoints(220, { zoneClear: .45, maxH: 80 }).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 1.4 + rnd() * 1.4,
  })));
  add('models/nature/wild_rooibos_bush.glb', forestPoints(300, { zoneClear: .4, maxH: 82 }).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 1.8 + rnd() * 1.8, sy: 2.2 + rnd() * 1.8,
  })), { shadow: false });
  add('models/nature/fern_02.glb', forestPoints(300, { zoneClear: .35, maxH: 75 }).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 1.6 + rnd() * 1.6,
  })), { shadow: false });
  const grassPts = [];
  for (let i = 0; i < 900; i++) {
    let x, z;
    if (rnd() > .4) { const zn = ZONES[(rnd() * ZONES.length) | 0]; [x, z] = inZone(zn, 2.5); }
    else { x = (rnd() - .5) * MAP_SIZE; z = (rnd() - .5) * MAP_SIZE; }
    const h = heightAt(x, z);
    if (h > .5 && h < 72 && !inCity(x, z)) grassPts.push([x, z]);
  }
  add('models/nature/grass_medium_01.glb', grassPts.slice(0, 450).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 1.1 + rnd() * 1.1, sy: 2.2 + rnd() * 1.8, yOff: -0.05,
  })), { shadow: false });
  add('models/nature/grass_medium_02.glb', grassPts.slice(450).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 2 + rnd() * 2, sy: 2.4 + rnd() * 1.6, yOff: -0.05,
  })), { shadow: false });
  add('models/nature/boulder_01.glb', forestPoints(170, { zoneClear: .3, maxH: 120 }).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: 1 + rnd() * 2.6, yOff: -0.25,
  })));
  add('models/nature/rock_moss_set_01.glb', forestPoints(150, { zoneClear: .35, maxH: 90 }).map(([x, z]) => ({
    x, z, rot: rnd() * Math.PI * 2, s: .8 + rnd() * 1.1, yOff: -0.1,
  })));

  // real vehicles / props in zones
  const zoneScatter = (n, sMin, sMax, spread = 1.85) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const z = ZONES[(rnd() * ZONES.length) | 0];
      const [x, zz] = inZone(z, spread);
      if (inCity(x, zz)) continue;
      out.push({ x, z: zz, rot: rnd() * Math.PI * 2, s: sMin + rnd() * (sMax - sMin), yOff: 0.02 });
    }
    return out;
  };
  add('models/props/covered_car/covered_car.glb', zoneScatter(30, 1, 1.08));
  add('models/props/Barrel_01/Barrel_01.glb', zoneScatter(180, .95, 1.1));
  add('models/props/wooden_crate_02/wooden_crate_02.glb', zoneScatter(140, 1, 1.5));
  add('models/real/plastic_crate_01.glb', zoneScatter(110, 2.2, 3.2));
  add('models/props/concrete_road_barrier/concrete_road_barrier.glb',
    [...zoneScatter(70, 1.6, 2.1), ...Array.from({ length: 26 }, () => ({
      x: -60 + (rnd() - .5) * 120, z: -520 + (rnd() - .5) * 90, rot: rnd() * Math.PI, s: 1.8, yOff: 0.02,
    }))]);
  add('models/props/old_tyre/old_tyre.glb', zoneScatter(120, 1, 1.4), { shadow: false });
  add('models/props/metal_trash_can/metal_trash_can.glb', zoneScatter(70, 1, 1.2), { shadow: false });
  add('models/props/trashbag/trashbag.glb', zoneScatter(90, 1, 1.5), { shadow: false });

  // building components + infrastructure
  add('models/real/rollershutter_door.glb', P.shutterDoor);
  add('models/real/rollershutter_window_01.glb', P.shutterWin);
  add('models/props/exterior_aircon_unit/exterior_aircon_unit.glb', P.aircon, { shadow: false });
  add('models/props/street_lamp_01/street_lamp_01.glb', P.lamp);
  add('models/real/painted_wooden_bench.glb', P.bench);
  add('models/real/wooden_ladder_02.glb', P.ladder, { shadow: false });
  add('models/real/modular_chainlink_fence.glb', P.fence, { shadow: false });
  add('models/real/overhead_crane.glb', P.crane);
  add('models/props/covered_car/covered_car.glb', P.car);
  add('models/props/concrete_road_barrier/concrete_road_barrier.glb', P.barrier);
  add('models/nature/boulder_01.glb', P.rubble);
  add('models/nature/tree_small_02.glb', P.cityTree);
  add('models/props/trashbag/trashbag.glb', P.trash, { shadow: false });

  await Promise.all(jobs);

  // extraction markers, muted
  for (const e of EXTRACTS) {
    const y = heightAt(e.x, e.z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(15, .4, 8, 44),
      new THREE.MeshBasicMaterial({ color: 0x2e7d55, transparent: true, opacity: .65 }));
    ring.rotation.x = Math.PI / 2; ring.position.set(e.x, y + 1, e.z); root.add(ring);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 4.2, 110, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x2e7d55, transparent: true, opacity: .05, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.set(e.x, y + 55, e.z); root.add(beam);
  }
  const label = (text, x, z, color = '#e8d9a8') => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const g = c.getContext('2d');
    g.font = 'bold 50px sans-serif'; g.textAlign = 'center';
    g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 9; g.fillStyle = color;
    g.fillText(text, 256, 62);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(c), transparent: true, opacity: .72, depthWrite: false,
    }));
    sp.scale.set(46, 8.6, 1); sp.position.set(x, heightAt(x, z) + 52, z); root.add(sp);
  };
  ZONES.forEach(z => label(z.name, z.x, z.z));
  EXTRACTS.forEach(e => label(e.name, e.x, e.z, '#7fd8a8'));
  return root;
}
