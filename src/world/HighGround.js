import * as THREE from 'three';

/**
 * High-ground layer for Rust Harbor Depot: elevated routes that change
 * sightlines without replacing the original depot.
 *  - Central skybridge over the E-W road (deck 4.4 m, stairs both ends)
 *  - West terraced platform (1.6 m -> 3.2 m -> 4.8 m tiers)
 *  - East two-level container-yard platform (2.6 m -> 5.2 m)
 * Everything goes through level.box / level.stairs so physics colliders,
 * navmesh geometry, minimap shapes and material batching stay consistent.
 */
export function buildHighGround(level) {
  const box = level.box.bind(level);
  const trim = { map: false, collide: false, nav: false };
  const rail = (x, y, z, w, d) => {
    box('steel', x, y + 0.55, z, w, 0.06, d, trim);
    box('steel', x, y + 1.05, z, w, 0.07, d, trim);
    const n = Math.max(2, Math.round(Math.max(w, d) / 2.2));
    for (let i = 0; i <= n; i++) {
      const t = i / n - 0.5;
      box('steel', x + (w > d ? t * w : 0), y + 0.52, z + (d >= w ? t * d : 0), 0.06, 1.05, 0.06, trim);
    }
  };
  const pillar = (x, z, top) => {
    box('concrete', x, top / 2, z, 0.7, top, 0.7, { uv: 2 });
    box('concreteDirty', x, 0.35, z, 0.95, 0.7, 0.95, trim);
  };

  // ------------------------------------------------ central skybridge
  // Deck crosses the road north-south at x=24 (east of the transfer hall),
  // linking the container-yard side to the office side at 4.4 m.
  {
    const x = 24, top = 4.4, z0 = -8, z1 = 16, w = 3.2;
    box('grating', x, top - 0.09, (z0 + z1) / 2, w, 0.18, z1 - z0, { uv: 1.4 });
    for (const s of [-1, 1]) {
      box('rackBeam', x + s * (w / 2 - 0.05), top - 0.32, (z0 + z1) / 2, 0.14, 0.3, z1 - z0, trim);
      rail(x + s * (w / 2 - 0.08), top, (z0 + z1) / 2, 0.08, z1 - z0);
    }
    for (const z of [-6, 2, 10, 15]) { pillar(x - 1.25, z, top - 0.18); pillar(x + 1.25, z, top - 0.18); }
    // Stairs: north end descends north, south end descends south.
    level.stairs('steel', x, z0 - 7.4, 0, 2.6, top, 7.4, 0, { open: true, tread: 'grating', rail: true, name: 'Skybridge north stairs' });
    level.stairs('steel', x, z1 + 7.4, Math.PI, 2.6, top, 7.4, 0, { open: true, tread: 'grating', rail: true, name: 'Skybridge south stairs' });
    level.patrolPoints.push(new THREE.Vector3(x, top, 4), new THREE.Vector3(x, top, -4), new THREE.Vector3(x, top, 12));
  }

  // ------------------------------------------------ west terraced platform
  // Three masonry tiers climbing toward the ruins: 1.6 / 3.2 / 4.8 m.
  {
    const tiers = [
      { x: -34, z: 34, w: 14, d: 10, h: 1.6 },
      { x: -38, z: 36, w: 10, d: 9, h: 3.2 },
      { x: -42, z: 38, w: 7, d: 8, h: 4.8 },
    ];
    for (const t of tiers) {
      box('concreteWall', t.x, t.h / 2, t.z, t.w, t.h, t.d, { uv: 3 });
      box('concrete', t.x, t.h + 0.05, t.z, t.w + 0.25, 0.12, t.d + 0.25, { uv: 2.5 });
      box('concreteDirty', t.x, 0.3, t.z, t.w + 0.12, 0.6, t.d + 0.12, trim);
    }
    // Sandbag parapets on the top tier (cover while holding high ground).
    box('sandbag', -39.2, 5.35, 38, 0.7, 0.9, 6.5, { uv: 1.2 });
    box('sandbag', -42, 5.35, 34.6, 5.5, 0.9, 0.7, { uv: 1.2 });
    // Ramps between tiers on the south faces.
    level.stairs('concrete', -30, 41.6, Math.PI, 3.4, 1.6, 2.8, 0, { name: 'Terrace tier1 stairs' });
    level.stairs('concrete', -34.5, 42.8, Math.PI, 3, 1.6, 2.8, 1.6, { name: 'Terrace tier2 stairs' });
    level.stairs('concrete', -38.5, 44, Math.PI, 2.6, 1.6, 2.8, 3.2, { name: 'Terrace tier3 stairs' });
    level.patrolPoints.push(new THREE.Vector3(-34, 1.7, 34), new THREE.Vector3(-38, 3.3, 36), new THREE.Vector3(-42, 4.9, 38));
  }

  // ------------------------------------------------ east two-level platform
  // Scaffold platform over the container yard's south lane: 2.6 m deck,
  // 5.2 m upper deck, stairs on both levels.
  {
    const x = 42, z = 26, w = 12, d = 7;
    box('grating', x, 2.51, z, w, 0.18, d, { uv: 1.4 });
    for (const dx of [-5.4, -1.8, 1.8, 5.4]) for (const dz of [-3, 3]) pillar(x + dx, z + dz, 2.42);
    rail(x, 2.6, z - d / 2 + 0.08, w, 0.08);
    rail(x + w / 2 - 0.08, 2.6, z, 0.08, d);
    level.stairs('steel', x - w / 2 - 4.6, z, Math.PI / 2, 2.4, 2.6, 4.6, 0, { open: true, tread: 'grating', rail: true, name: 'East platform stairs' });
    // Upper deck on the east half.
    box('grating', x + 3, 5.11, z, 6, 0.18, d, { uv: 1.4 });
    for (const dx of [0.4, 5.6]) for (const dz of [-3, 3]) box('steel', x + dx, 3.9, z + dz, 0.28, 2.6, 0.28, { map: false });
    rail(x + 3, 5.2, z - d / 2 + 0.08, 6, 0.08);
    rail(x + 5.92, 5.2, z, 0.08, d);
    box('sandbag', x + 5.3, 5.65, z, 0.7, 0.9, 5, { uv: 1.2 });
    level.stairs('steel', x - 4.4, z + 1.8, Math.PI / 2, 2.2, 2.6, 4.4, 2.6, { open: true, tread: 'grating', rail: true, name: 'East upper stairs' });
    level.patrolPoints.push(new THREE.Vector3(x - 3, 2.6, z), new THREE.Vector3(x + 3, 5.2, z));
  }
}
