import * as THREE from 'three';
import { M } from './GunModels.js';

/**
 * Extra arsenal (director request 2026-12-16): GPMG / drum SMG / anti-materiel rifle are
 * CC0 GLBs from the 3DAssets.dev "Mega Weapon Pack" (see README credits); the compound
 * crossbow is built procedurally from the shared PBR gun materials (no CC0 realistic
 * crossbow exists — the only free ones are ~200-tri low-poly, rejected).
 *
 * Source GLBs: metres, +Y up, muzzle +Z, origin at footprint centre resting on y=0.
 * normaliseExtra() rotates them into the viewmodel contract (muzzle -Z), scales them
 * to the legacy static-model frame (~1.7 m long, bore y≈0.09) and adds the contract
 * sockets ViewModel expects. Flat PBR colours get the shared gunLook grime/wear pass
 * via GunModels._prepGun, so they read with the same material fidelity as the rest.
 */
export const EXTRA_IDS = ['mg7', 'drumsmg', 'amr', 'crossbow'];

const CFG = {
  // scale, offset after rotY(pi): point' = (-x, y, -z) * scale + offset
  mg7:     { scale: 1.45, offset: [0.045, -0.167, -0.13], muzzle: [0, 0.09, -1.0],  rail: [0, 0.165, -0.35],  eject: [0.07, 0.1, 0.1] },
  drumsmg: { scale: 1.55, offset: [0, -0.219, -0.23],     muzzle: [0, 0.09, -0.8],  rail: [0, 0.17, -0.28],   eject: [0.06, 0.11, 0.05] },
  amr:     { scale: 1.3,  offset: [-0.009, -0.283, -0.19], muzzle: [0, 0.09, -1.38], rail: [0, 0.19, -0.38], eject: [0.08, 0.12, 0.25] },
};

function socket(parent, name, pos) {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(...pos);
  parent.add(o);
  return o;
}

export function normaliseExtra(scene, key) {
  const cfg = CFG[key];
  const wrap = new THREE.Group();
  wrap.name = key + 'Root';
  const inner = new THREE.Group();
  inner.rotation.y = Math.PI;
  inner.scale.setScalar(cfg.scale);
  inner.position.set(...cfg.offset);
  inner.add(scene);
  wrap.add(inner);
  // Contract node names for reload / bolt choreography.
  scene.traverse((o) => {
    if (o.name === 'magazine') o.name = 'Magazine';
    if (o.name === 'charge' || o.name === 'bolt') o.name = 'ChargingHandle';
  });
  socket(wrap, 'MuzzleSocket', cfg.muzzle);
  socket(wrap, 'EjectionPort', cfg.eject);
  socket(wrap, 'OpticRailSocket', cfg.rail);
  return wrap;
}

// ---------------------------------------------------------------- crossbow
const box = (w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  return m;
};
const cyl = (r1, r2, len, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 16) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, seg), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  return m;
};

/** Modern compound crossbow, built in viewmodel contract space (muzzle -Z, bore y=0.09). */
export function buildCrossbow() {
  const g = new THREE.Group();
  g.name = 'crossbowRoot';
  const steel = M('darkSteel'), alloy = M('steel'), poly = M('polymer'), od = M('od'), rubber = M('rubber'), brass = M('brass');
  // Rail / flight deck
  g.add(box(0.055, 0.045, 1.05, alloy, 0, 0.055, -0.18));
  g.add(box(0.02, 0.012, 0.95, steel, 0, 0.082, -0.2)); // bolt groove strip
  for (let i = 0; i < 9; i++) g.add(box(0.07, 0.014, 0.018, steel, 0, 0.108, 0.08 - i * 0.045)); // top rail teeth
  // Receiver + trigger box
  g.add(box(0.075, 0.1, 0.3, od, 0, 0.0, 0.12));
  g.add(box(0.05, 0.05, 0.12, steel, 0, -0.07, 0.1));
  const trigger = box(0.012, 0.07, 0.02, steel, 0, -0.1, 0.13, 0.35); g.add(trigger);
  g.add(box(0.09, 0.02, 0.16, poly, 0, -0.045, 0.13)); // trigger guard base
  // Pistol grip (raked, finger grooves)
  const grip = new THREE.Group(); grip.position.set(0, -0.05, 0.2); grip.rotation.x = 0.42;
  grip.add(box(0.045, 0.19, 0.065, rubber, 0, -0.09, 0));
  for (let i = 0; i < 3; i++) grip.add(box(0.05, 0.014, 0.07, poly, 0, -0.05 - i * 0.045, -0.004));
  g.add(grip);
  // Skeleton stock + cheek riser + butt pad
  g.add(box(0.04, 0.05, 0.34, od, 0, 0.045, 0.42, -0.06));
  g.add(box(0.055, 0.035, 0.2, poly, 0, 0.085, 0.44));
  g.add(box(0.045, 0.16, 0.035, rubber, 0, -0.01, 0.6, 0.1));
  g.add(cyl(0.014, 0.014, 0.3, alloy, 0, -0.045, 0.44, Math.PI / 2 - 0.18));
  // Foregrip under rail
  const fore = new THREE.Group(); fore.position.set(0, 0.03, -0.42); fore.rotation.x = -0.25;
  fore.add(box(0.042, 0.15, 0.06, rubber, 0, -0.07, 0));
  g.add(fore);
  // Riser + split limbs (curved tubes) + cams
  g.add(box(0.16, 0.07, 0.09, alloy, 0, 0.05, -0.66));
  for (const s of [-1, 1]) {
    const limbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.05, 0, -0.64),
      new THREE.Vector3(s * 0.28, 0.005, -0.7),
      new THREE.Vector3(s * 0.46, 0, -0.66),
      new THREE.Vector3(s * 0.55, -0.005, -0.56),
    ]);
    const limb = new THREE.Mesh(new THREE.TubeGeometry(limbCurve, 20, 0.016, 10), steel);
    limb.scale.y = 0.45; // flat limb profile
    limb.position.y = 0.062;
    g.add(limb);
    const limb2 = limb.clone(); limb2.position.y = 0.032; g.add(limb2);
    // Cam wheel at limb tip
    const cam = cyl(0.055, 0.055, 0.018, steel, s * 0.55, 0.035, -0.56, 0, 0, Math.PI / 2, 24);
    g.add(cam);
    g.add(cyl(0.02, 0.02, 0.026, brass, s * 0.55, 0.035, -0.56, 0, 0, Math.PI / 2, 16));
    // String: cam tip back to latch
    const strCurve = new THREE.LineCurve3(new THREE.Vector3(s * 0.55, 0.04, -0.56), new THREE.Vector3(0, 0.085, 0.02));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(strCurve, 1, 0.0035, 6), poly));
    // Cable to opposite limb root
    const cabCurve = new THREE.LineCurve3(new THREE.Vector3(s * 0.55, 0.02, -0.56), new THREE.Vector3(-s * 0.06, 0.03, -0.62));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(cabCurve, 1, 0.0028, 6), steel));
  }
  // Stirrup at front
  g.add(cyl(0.009, 0.009, 0.16, steel, 0, -0.02, -0.76, 0, 0, Math.PI / 2, 10));
  for (const s of [-1, 1]) g.add(cyl(0.008, 0.008, 0.12, steel, s * 0.075, 0.015, -0.72, Math.PI / 2.6, 0, 0, 10));
  // Bolt loaded on the rail (broadhead + shaft + fletching); named Magazine so reload hides/shows it
  const bolt = new THREE.Group(); bolt.name = 'Magazine'; bolt.position.set(0, 0.092, -0.28);
  bolt.add(cyl(0.006, 0.006, 0.62, alloy, 0, 0, 0, Math.PI / 2, 0, 0, 12));
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.07, 4), M('brightSteel'));
  head.rotation.x = -Math.PI / 2; head.rotation.y = Math.PI / 4; head.position.z = -0.345; bolt.add(head);
  for (let i = 0; i < 3; i++) {
    const fin = box(0.002, 0.035, 0.09, M('tan'), 0, 0.012, 0.26);
    fin.rotation.z = (i / 3) * Math.PI * 2;
    const holder = new THREE.Group(); holder.rotation.z = fin.rotation.z; fin.rotation.z = 0;
    holder.add(fin); bolt.add(holder);
  }
  g.add(bolt);
  // Cocking rope handles on receiver sides
  for (const s of [-1, 1]) g.add(cyl(0.011, 0.011, 0.07, rubber, s * 0.06, 0.02, 0.24, 0, 0, Math.PI / 2, 10));
  socket(g, 'MuzzleSocket', [0, 0.09, -0.72]);
  socket(g, 'EjectionPort', [0.05, 0.1, 0.0]);
  socket(g, 'OpticRailSocket', [0, 0.115, -0.02]);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
  return g;
}
