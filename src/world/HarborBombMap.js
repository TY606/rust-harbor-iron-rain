import * as THREE from 'three';

/**
 * Rust Harbor — Bomb Yard (全新爆破地图, replaces the old depot layout).
 * CS-style three-lane bomb map, original layout:
 *   Attackers spawn west, defenders east (CT lane behind the sites).
 *   A site (NE): container yard + raised dock platform (1.2 m).
 *   B site (SE): warehouse interior + mezzanine (3.0 m).
 *   Mid: corridor with double doors, skybridge over it (4.4 m) linking
 *        the A catwalk yard and the B connector yard.
 *   A long (north lane, long doors), A short / catwalk (elevated 2.6 m),
 *   B tunnel (covered underpass, south lane), west connectors,
 *   sniper nest overlooking mid doors (3.2 m).
 * Everything goes through level.box / level.wall / level.stairs /
 * level.container so colliders, navmesh and minimap stay consistent.
 * Playable inner field: x[-52,52] z[-40,40].
 */
export function buildHarborBombMap(level) {
  const box = level.box.bind(level);
  const wall = level.wall.bind(level);
  const trim = { map: false, collide: false, nav: false };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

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
  // Solid building block with roof slab + parapet (defines the lanes).
  const block = (x0, z0, x1, z1, h = 7, mat = 'brick') => {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    box(mat, cx, h / 2, cz, w, h, d, { uv: 3 });
    box('corrugated', cx, h + 0.12, cz, w + 0.3, 0.24, d + 0.3, { uv: 3, nav: false });
    box('concreteDirty', cx, 0.3, cz, w + 0.12, 0.6, d + 0.12, trim);
    // Dark window bands on the long faces (visual only).
    for (const zz of [z0 - 0.04, z1 + 0.04]) {
      for (let x = x0 + 2.5; x < x1 - 1.5; x += 4) {
        box('metalDark', x, h - 1.6, zz, 1.7, 1.3, 0.08, trim);
      }
    }
  };
  const crateStack = (x, z, n = 2) => {
    box('wood', x, 0.55, z, 1.1, 1.1, 1.1, { uv: 1 });
    if (n > 1) box('woodDark', x + 0.1, 1.6, z - 0.05, 0.95, 0.95, 0.95, { uv: 1, rot: 0.15 });
    if (n > 2) box('wood', x + 1.25, 0.55, z + 0.2, 1.1, 1.1, 1.1, { uv: 1, rot: -0.1 });
  };
  const sandbags = (x, z, w, rot = 0) => box('sandbag', x, 0.5, z, w, 1.0, 0.8, { uv: 1.2, rot });

  // ---------------------------------------------------------- ground pads
  box('concreteDirty', 34, 0.014, -27.5, 22, 0.028, 21, { uv: 4, collide: false, map: false }); // A yard
  box('concreteFloor', 36, 0.02, 28, 16, 0.04, 20, { uv: 3, collide: false, map: false });     // B warehouse floor
  box('asphalt', -10, 0.01, 0, 76, 0.02, 12, { uv: 5, collide: false, map: false });            // mid road
  box('asphalt', -7, 0.01, -32.5, 62, 0.02, 9, { uv: 5, collide: false, map: false });          // A long
  box('asphalt', -10, 0.01, 32.5, 56, 0.02, 9, { uv: 5, collide: false, map: false });          // B lane
  box('concreteDirty', 48, 0.014, 0, 8, 0.028, 76, { uv: 4, collide: false, map: false });      // CT lane
  box('concreteDirty', -45, 0.014, 0, 14, 0.028, 76, { uv: 4, collide: false, map: false });    // T yard
  for (let x = -44; x < 16; x += 6) level.roadPaint(x, x + 3, 0, 0.14);

  // ---------------------------------------------------------- inner boundary
  const BH = 6;
  wall('concreteWall', -52, -40, 52, -40, 0, BH, 0.5);
  wall('concreteWall', 52, 40, -52, 40, 0, BH, 0.5);
  wall('concreteWall', -52, 40, -52, -40, 0, BH, 0.5);
  wall('concreteWall', 52, -40, 52, 40, 0, BH, 0.5);
  for (const [x1, z1, x2, z2] of [[-52, -40, 52, -40], [52, 40, -52, 40], [-52, 40, -52, -40], [52, -40, 52, 40]]) {
    wall('concrete', x1, z1, x2, z2, BH, 0.14, 0.66, [], { collide: false, nav: false, map: false, uv: 1.5 });
  }

  // ---------------------------------------------------------- lane-defining blocks
  block(-38, -27, -22, -7, 7, 'brick');        // NW1
  block(-18, -27, -8, -7, 7, 'plaster');       // NW2 (west connector gap x[-22,-18])
  block(-8, -26, 6, -17, 8, 'brick');          // north-mid block west (connector gap x[6,10] to A long)
  block(10, -26, 24, -17, 8, 'brick');         // north-mid block east
  block(-38, 7, -22, 27, 7, 'plaster');        // SW1
  block(-18, 7, -8, 27, 7, 'brick');           // SW2 (west connector gap x[-22,-18])
  block(-8, 17, 0, 27, 8, 'plasterGreen');     // south-mid block west (connector gap x[0,4] to tunnel)
  block(4, 17, 18, 27, 8, 'plasterGreen');     // south-mid block east
  block(28, -17, 44, 18, 9, 'brick');          // central-east block between sites
  // Mid corridor side walls west of the connector yards.
  wall('concreteWall', -38, -6.5, -22, -6.5, 0, 5, 0.45);
  wall('concreteWall', -18, -6.5, -8, -6.5, 0, 5, 0.45);
  wall('concreteWall', -38, 6.5, -22, 6.5, 0, 5, 0.45);
  wall('concreteWall', -18, 6.5, -8, 6.5, 0, 5, 0.45);
  // T-yard gates wall x=-38 (long / mid / B openings).
  wall('concreteWall', -38, -40, -38, 40, 0, 5.5, 0.5, [
    { at: 7.5, w: 6, y0: 0, y1: 4.2 },    // A long gate  z[-35.5,-29.5]
    { at: 40, w: 8, y0: 0, y1: 4.5 },     // mid gate     z[-4,4]
    { at: 72.5, w: 6, y0: 0, y1: 4.2 },   // B gate       z[29.5,35.5]
  ], { name: 'T gates' });
  // CT lane wall x=44 (A gate + B back door handled by warehouse wall).
  wall('concreteWall', 44, -40, 44, -17, 0, 5.5, 0.5, [
    { at: 12, w: 6, y0: 0, y1: 4.2 },     // A CT gate z[-31,-25]
  ], { name: 'A CT gate' });
  // A west wall (long enters north of it, catwalk enters south of it).
  wall('concreteWall', 24, -27, 24, -17, 0, 5.5, 0.5);
  wall('concreteWall', 24, -38, 24, -36, 0, 5.5, 0.5);

  // ---------------------------------------------------------- mid doors + cover
  wall('steel', 6, -6.5, 6, 6.5, 0, 5, 0.35, [
    { at: 6.5, w: 4, y0: 0, y1: 3.4 },
  ], { name: 'Mid doors', trim: 'metalDark', doorFrame: 'metalDark' });
  // Door leaves swung open (visual + collider cover at the gap edges).
  box('metalPainted', 5.6, 1.7, -2.6, 0.12, 3.4, 1.9, { rot: 0.5, uv: 1.5 });
  box('metalPainted', 5.6, 1.7, 2.6, 0.12, 3.4, 1.9, { rot: -0.5, uv: 1.5 });
  crateStack(-2, -4.2, 3); crateStack(12, 4.4, 2); crateStack(-14, 4.6, 2);
  sandbags(2, 5.2, 3.4); sandbags(14, -5.2, 3.4);
  level.container(-24, -3.4, 0, 'containerBlue');   // mid-west cover (long side along x)
  level.container(16, 3.6, 0, 'containerRed');

  // ---------------------------------------------------------- skybridge over mid
  {
    const top = 5.2, z0 = -11, z1 = 11, w = 3.4;
    box('grating', 0, top - 0.09, 0, w, 0.18, z1 - z0, { uv: 1.4 });
    for (const s of [-1, 1]) {
      box('rackBeam', s * (w / 2 - 0.05), top - 0.32, 0, 0.14, 0.3, z1 - z0, trim);
      rail(s * (w / 2 - 0.08), top, 0, 0.08, z1 - z0);
    }
    for (const z of [-6, 6]) { pillar(-1.3, z, top - 0.18); pillar(1.3, z, top - 0.18); }
    level.stairs('steel', 0, -18, 0, 2.8, top, 7, 0, { open: true, tread: 'grating', rail: true, name: 'Skybridge north stairs' });
    level.stairs('steel', 0, 18, Math.PI, 2.8, top, 7, 0, { open: true, tread: 'grating', rail: true, name: 'Skybridge south stairs' });
    // Landing pads at both stair feet (connector yards).
    box('concrete', 0, 0.06, -15.5, 6, 0.12, 3, { uv: 2, collide: false, map: false });
    box('concrete', 0, 0.06, 15.5, 6, 0.12, 3, { uv: 2, collide: false, map: false });
    level.patrolPoints.push(V(0, top, 0), V(0, top, -7), V(0, top, 7));
  }

  // ---------------------------------------------------------- A catwalk (elevated short)
  {
    const top = 3.4;
    box('grating', 13, top - 0.09, -15, 22, 0.18, 2.6, { uv: 1.4 }); // x[2,24] z[-16.3,-13.7]
    rail(13, top, -13.85, 22, 0.08);
    for (const x of [4, 10, 16, 22]) { pillar(x, -15.9, top - 0.18); pillar(x, -14.1, top - 0.18); }
    level.stairs('steel', -3.6, -15, Math.PI / 2, 2.4, top, 5.6, 0, { open: true, tread: 'grating', rail: true, name: 'Catwalk west stairs' });
    level.stairs('steel', 28.9, -15, -Math.PI / 2, 2.4, top, 4.9, 0, { open: true, tread: 'grating', rail: true, name: 'Catwalk east stairs' });
    sandbags(20, -14.2, 2.6);
    box('sandbag', 20, top + 0.45, -14.2, 2.6, 0.9, 0.7, { uv: 1.2 });
    level.patrolPoints.push(V(8, top, -15), V(18, top, -15));
  }

  // ---------------------------------------------------------- sniper nest (mid-east)
  {
    const top = 4.0;
    box('concrete', 24, top - 0.15, -8.5, 6, 0.3, 5, { uv: 2 });       // x[21,27] z[-11,-6]
    for (const [x, z] of [[21.6, -10.4], [26.4, -10.4], [21.6, -6.6], [26.4, -6.6]]) pillar(x, z, top - 0.3);
    box('sandbag', 21.5, top + 0.45, -8.5, 0.7, 0.9, 4.4, { uv: 1.2 }); // west parapet toward mid doors
    rail(24, top, -10.85, 6, 0.08);
    level.stairs('steel', 24, 0.5, Math.PI, 2.4, top, 6.5, 0, { open: true, tread: 'grating', rail: true, name: 'Sniper nest stairs' });
    level.patrolPoints.push(V(24, top, -8.5));
  }

  // ---------------------------------------------------------- A site: container yard + dock
  {
    // Raised dock platform (east strip) + wide ramp stairs from the yard.
    box('concrete', 40.5, 1.0, -27.5, 7, 2.0, 21, { uv: 2.5 });        // x[37,44] z[-38,-17]
    box('concreteDirty', 40.5, 0.15, -27.5, 7.2, 0.3, 21.2, trim);
    level.stairs('concrete', 32.5, -28, Math.PI / 2, 6, 2.0, 4.5, 0, { name: 'A dock ramp' });
    // Container stacks: cover lanes + plant-site dressing (plant at 35,-28).
    level.container(29, -34, 0, 'containerRed');
    level.container(29, -34, 0, 'containerTan', 2.59);
    level.container(30, -21, Math.PI / 2, 'containerBlue');
    level.container(40.5, -35, Math.PI / 2, 'containerGreen', 2.0);
    level.container(40.5, -20.5, 0, 'containerWhite', 2.0);
    level.container(26.5, -27, Math.PI / 2, 'containerTan');
    crateStack(33, -24, 3); crateStack(31, -31.5, 2);
    sandbags(36.5, -22, 3, Math.PI / 2);
    box('sandbag', 42.5, 2.45, -28, 0.7, 0.9, 5, { uv: 1.2 });          // dock parapet at CT gate
    // Gantry crane silhouette over A (visual, legs collide).
    for (const x of [27, 43]) box('steel', x, 6, -27.5, 0.6, 12, 0.6, { uv: 1.5 });
    box('rackBeam', 35, 12.2, -27.5, 17, 0.7, 0.8, { uv: 1.5, nav: false, collide: false, map: false });
    box('steel', 35, 10.6, -27.5, 0.08, 2.6, 0.08, trim);
    box('metalDark', 35, 9.1, -27.5, 2.2, 0.5, 1.2, { nav: false, collide: false, map: false });
    level.stairs('concrete', 48.5, -28, -Math.PI / 2, 4, 2.0, 4.5, 0, { name: 'A CT dock stairs' });
    level.patrolPoints.push(V(35, 0, -28), V(40.5, 2.0, -28), V(29, 0, -24), V(33, 0, -34));
  }

  // ---------------------------------------------------------- A long
  {
    wall('steel', 16, -37, 16, -26, 0, 4.6, 0.35, [
      { at: 5.5, w: 4, y0: 0, y1: 3.2 }, // long doors z[-34.5,-30.5]
    ], { name: 'Long doors', trim: 'metalDark', doorFrame: 'metalDark' });
    level.container(-6, -35.2, 0, 'containerGreen');
    level.container(2, -29.8, 0, 'containerBlue');
    crateStack(-16, -30, 2); crateStack(20, -35, 3);
    sandbags(-28, -32.5, 3.4, Math.PI / 2);
    level.patrolPoints.push(V(-28, 0, -32.5), V(-6, 0, -32.5), V(10, 0, -32.5), V(20, 0, -32.5));
  }

  // ---------------------------------------------------------- B tunnel (covered underpass)
  {
    // Covered section x[-14,12] over the south lane z[28.6,36.4], roof 2.9 m.
    wall('concreteWall', -14, 28.6, 12, 28.6, 0, 2.9, 0.45, [
      { at: 16, w: 3, y0: 0, y1: 2.4 },  // connector door to B connector yard (x=2)
    ], { name: 'Tunnel north wall' });
    wall('concreteWall', 12, 36.4, -14, 36.4, 0, 2.9, 0.45);
    box('concrete', -1, 3.05, 32.5, 26.6, 0.3, 8.4, { uv: 3, nav: false });   // tunnel roof
    box('concreteDirty', -1, 3.35, 32.5, 26.6, 0.3, 1.2, trim);
    // Portal frames at both mouths.
    for (const x of [-14, 12]) {
      box('steel', x, 1.45, 28.6, 0.5, 2.9, 0.5, { uv: 1.5 });
      box('steel', x, 1.45, 36.4, 0.5, 2.9, 0.5, { uv: 1.5 });
      box('rackBeam', x, 3.0, 32.5, 0.5, 0.45, 8.3, { uv: 1.5, nav: false, collide: false, map: false });
    }
    // Interior cover + ceiling light strips (visual).
    crateStack(-8, 30.5, 2); crateStack(4, 34.5, 3); crateStack(9, 30.5, 2);
    sandbags(-2, 32.5, 3);
    for (const x of [-10, -2, 6]) box('metalDark', x, 2.82, 32.5, 2.4, 0.08, 0.5, trim);
    // Open lane cover west/east of the tunnel.
    level.container(-24, 34.8, 0, 'containerTan');
    level.container(16, 30, Math.PI / 2, 'containerRed');
    crateStack(-32, 30, 2);
    level.patrolPoints.push(V(-28, 0, 32.5), V(-8, 0, 32.5), V(4, 0, 32.5), V(16, 0, 32.5));
  }

  // ---------------------------------------------------------- B site: warehouse
  {
    const H = 7;
    // West wall: big door + side door + vaultable window.
    wall('corrugated', 28, 18, 28, 38, 0, H, 0.4, [
      { at: 3, w: 2.2, y0: 0, y1: 2.6 },     // side door z[19.9,22.1]
      { at: 10.5, w: 5, y0: 0, y1: 4.2 },    // main door z[26,31]
      { at: 16.5, w: 3, y0: 1.15, y1: 2.7 }, // window z[33,36]
    ], { name: 'B west wall', trim: 'metalDark', glass: 'broken' });
    // East wall: CT back door.
    wall('corrugated', 44, 38, 44, 18, 0, H, 0.4, [
      { at: 11.5, w: 3, y0: 0, y1: 3 },      // back door z[25,28]
    ], { name: 'B back door', trim: 'metalDark', doorFrame: 'metalDark' });
    // South wall is the inner boundary (z=40) set back: warehouse south face z=38.
    wall('corrugated', 28, 38, 44, 38, 0, H, 0.4);
    // Roof + trusses (visual).
    box('corrugated', 36, H + 0.12, 28, 16.6, 0.24, 20.6, { uv: 3, nav: false });
    for (const z of [21, 25, 29, 33, 37]) box('steel', 36, H - 0.35, z, 16, 0.3, 0.18, { nav: false, collide: false, map: false });
    // Mezzanine along the north side (3.0 m) + stairs at the east end.
    box('grating', 36, 3.51, 20.5, 16, 0.18, 5, { uv: 1.4 });          // x[28,44] z[18,23]
    rail(36, 3.6, 22.85, 16, 0.08);
    for (const x of [29, 33, 37, 41]) pillar(x, 22.6, 3.42);
    level.stairs('steel', 42.5, 30.5, Math.PI, 2.4, 3.6, 7.5, 0, { open: true, tread: 'grating', rail: true, name: 'B mezzanine stairs' });
    box('sandbag', 30, 4.05, 22.4, 3.4, 0.9, 0.7, { uv: 1.2 });
    // Interior racks / crates (plant at 36,28).
    for (const [x, z] of [[31, 25], [31, 33], [41, 33]]) {
      box('rackBeam', x, 1.1, z, 4.4, 0.18, 1.1, { uv: 1.2 });
      box('rackBeam', x, 2.3, z, 4.4, 0.18, 1.1, { uv: 1.2 });
      for (const dx of [-2.1, 2.1]) box('steel', x + dx, 1.25, z, 0.16, 2.5, 1.1, { map: false });
      box('wood', x - 1, 1.65, z, 1.4, 0.9, 0.95, { uv: 1 });
      box('woodDark', x + 1.1, 0.55, z, 1.3, 1.1, 0.95, { uv: 1 });
    }
    crateStack(36, 35.5, 3); crateStack(33, 28.5, 2);
    level.container(37, 24.8, 0, 'containerBlue');
    level.patrolPoints.push(V(36, 0, 28), V(36, 3.6, 20.5), V(31, 0, 28), V(41, 0, 31));
  }

  // ---------------------------------------------------------- terraced platforms (visible height)
  // Stepped terraces in both connector yards: 0.9 m and 1.8 m tiers with
  // stairs, yellow edge stripes — height you can see and fight from.
  for (const sgn of [-1, 1]) {
    const cz = 13 * sgn;
    box('concrete', 9, 0.45, cz, 8, 0.9, 6, { uv: 2 });            // tier 1 x[5,13]
    box('concrete', 11, 0.9, cz, 4, 1.8, 6, { uv: 2 });           // tier 2 x[9,13]
    box('paint', 5.1, 0.92, cz, 0.25, 0.04, 6, trim);
    box('paint', 9.1, 1.82, cz, 0.25, 0.04, 6, trim);
    level.stairs('concrete', 2.5, cz, Math.PI / 2, 3, 0.9, 2.5, 0, { name: 'Terrace stairs' });
    level.stairs('concrete', 6.5, cz, Math.PI / 2, 3, 0.9, 2.5, 0.9, { name: 'Terrace upper stairs' });
    sandbags(12.4, cz, 4, Math.PI / 2);
    box('sandbag', 12.4, 2.25, cz, 0.7, 0.9, 4, { uv: 1.2 });
    level.patrolPoints.push(V(11, 1.8, cz), V(7, 0.9, cz));
  }
  // Yellow edges on skybridge / catwalk / dock so elevation reads instantly.
  box('paint', -1.65, 5.22, 0, 0.18, 0.04, 22, trim);
  box('paint', 1.65, 5.22, 0, 0.18, 0.04, 22, trim);
  box('paint', 13, 3.42, -13.8, 22, 0.04, 0.18, trim);
  box('paint', 37.1, 2.02, -27.5, 0.25, 0.04, 21, trim);

  // ---------------------------------------------------------- yards / connectors cover
  crateStack(-20, -17, 2); crateStack(-20, 17, 2);          // west connectors
  crateStack(16, -13, 3); crateStack(16, 13, 3);              // connector yards
  level.container(-5.5, -12.5, 0, 'containerWhite');          // catwalk yard cover (under B2 face)
  level.container(-5.5, 12.5, 0, 'containerGreen');
  sandbags(22, 14, 3.4); sandbags(22, -14, 3.4);
  crateStack(23, 24, 3);                                     // B west yard
  level.container(23, 35, 0, 'containerBlue');
  crateStack(48, -14, 2); crateStack(48, 14, 2);            // CT lane
  level.container(-46, -24, Math.PI / 2, 'containerRed');    // T yard dressing
  level.container(-46, 24, Math.PI / 2, 'containerTan');
  crateStack(-44, 0, 3);
  level.patrolPoints.push(
    V(-20, 0, -17), V(-20, 0, 17), V(8, 0, -13), V(8, 0, 13),
    V(23, 0, 0), V(23, 0, 24), V(23, 0, -15), V(48, 0, 0), V(48, 0, -28), V(48, 0, 28),
    V(-45, 0, 0), V(-20, 0, 0), V(0, 0, 0), V(12, 0, 0),
  );

  // ---------------------------------------------------------- backdrop stacks outside inner walls
  const colors = ['containerRed', 'containerBlue', 'containerGreen', 'containerTan', 'containerWhite'];
  let ci = 0;
  for (let x = -46; x <= 46; x += 13) {
    level.container(x, -45.5, 0, colors[ci++ % 5]);
    level.container(x, -45.5, 0, colors[ci++ % 5], 2.59);
    level.container(x + 6, 45.5, 0, colors[ci++ % 5]);
    level.container(x + 6, 45.5, 0, colors[ci++ % 5], 2.59);
  }
  for (let z = -32; z <= 32; z += 13) {
    level.container(-55.5, z, Math.PI / 2, colors[ci++ % 5]);
    level.container(55.5, z + 6, Math.PI / 2, colors[ci++ % 5]);
    level.container(55.5, z + 6, Math.PI / 2, colors[ci++ % 5], 2.59);
  }
}
