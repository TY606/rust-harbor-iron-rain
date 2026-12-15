import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Procedural first-person combat knife (slot 3).
 * Blade is an extruded profile with a fuller groove strip, guard, wrapped
 * grip and pommel. Attached to the viewmodel holder; the gun rig is hidden
 * while equipped. Swing is a timed arc (slash) or thrust (heavy).
 */
export class KnifeView {
  constructor(holder) {
    this.group = new THREE.Group();
    this.group.visible = false;
    holder.add(this.group);
    this.swingT = 1; // 1 = idle
    this.heavy = false;
    this.time = 0;
    this._build();
  }

  _build() {
    const steel = new THREE.MeshStandardMaterial({ color: 0xb8c0c8, roughness: 0.28, metalness: 0.92 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.45, metalness: 0.8 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x2a2118, roughness: 0.9, metalness: 0.05 });
    const wrapMat = new THREE.MeshStandardMaterial({ color: 0x4a3a26, roughness: 0.95, metalness: 0.0 });

    const knife = new THREE.Group();
    // Blade profile (clip point), extruded thin. Length ~0.24 m along +Y of shape.
    const shape = new THREE.Shape();
    shape.moveTo(-0.021, 0);
    shape.lineTo(0.021, 0);
    shape.lineTo(0.021, 0.15);
    shape.quadraticCurveTo(0.02, 0.2, 0.002, 0.24); // clip to tip
    shape.quadraticCurveTo(-0.014, 0.19, -0.019, 0.12);
    shape.lineTo(-0.021, 0);
    const bladeGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.0045, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 1 });
    bladeGeo.translate(0, 0, -0.00225);
    const blade = new THREE.Mesh(bladeGeo, steel);
    blade.position.y = 0.035;
    knife.add(blade);
    // Fuller groove: thin dark strip along the blade flat.
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.13, 0.0056), darkSteel);
    fuller.position.set(-0.004, 0.115, 0);
    knife.add(fuller);
    // Edge highlight strip.
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.16, 0.005), new THREE.MeshStandardMaterial({ color: 0xe8eef4, roughness: 0.15, metalness: 0.95 }));
    edge.position.set(0.0195, 0.115, 0);
    knife.add(edge);
    // Guard.
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.014, 0.02), darkSteel);
    guard.position.y = 0.028;
    knife.add(guard);
    // Grip with wrap rings.
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.115, 12), gripMat);
    grip.position.y = -0.035;
    knife.add(grip);
    for (let i = 0; i < 5; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0175, 0.0028, 6, 16), wrapMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.078 + i * 0.022;
      knife.add(ring);
    }
    // Pommel + lanyard loop.
    const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.016, 12), darkSteel);
    pommel.position.y = -0.1;
    knife.add(pommel);
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.003, 6, 16), wrapMat);
    loop.position.y = -0.125;
    knife.add(loop);

    // Gloved fist wrapped around the grip + forearm running off the
    // bottom-right corner, so the knife reads as held, not floating.
    // Local -Y is back along the grip toward the wrist/elbow.
    const glove = new THREE.MeshStandardMaterial({ color: 0x35302a, roughness: 0.95, metalness: 0.0 });
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x4a4d3f, roughness: 1.0, metalness: 0.0 });
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 12), glove);
    fist.scale.set(1.0, 1.35, 1.05);
    fist.position.set(0.004, -0.038, 0.004);
    knife.add(fist);
    // Curled fingers across the front of the grip.
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0105, 0.03, 4, 8), glove);
      finger.rotation.z = Math.PI / 2 - 0.25;
      finger.rotation.y = 0.35;
      finger.position.set(0.006, -0.012 - i * 0.021, 0.034);
      knife.add(finger);
    }
    // Thumb resting along the guard side.
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.038, 4, 8), glove);
    thumb.rotation.set(0.5, 0, -0.7);
    thumb.position.set(-0.03, -0.005, 0.022);
    knife.add(thumb);
    // Wrist cuff + forearm tapering away from the fist.
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.05, 0.05, 12), darkSteel);
    cuff.position.y = -0.115;
    knife.add(cuff);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.068, 0.34, 12), sleeve);
    forearm.position.set(0.012, -0.29, -0.01);
    forearm.rotation.z = -0.06;
    knife.add(forearm);

    // Rest pose: lower-right, fist low, blade pointing forward (-Z)
    // and only slightly up — a natural ready grip, not raised overhead.
    // Blade is authored along +Y, so rotation.x ~ -1.32 lays it forward.
    knife.position.set(0.165, -0.175, -0.36);
    knife.scale.setScalar(1.18);
    knife.rotation.set(-1.05, 0.35, -0.35);
    this.knife = knife;
    this.group.add(knife);
    this._loadRealKnife(knife, [blade, fuller, edge, guard, grip, pommel, loop]);
  }

  // High-material CC0 asset: Poly Haven "Fish Knife" (1K PBR maps),
  // swapped in for the procedural blade/grip once loaded; the gloved
  // fist/forearm stay so it still reads as held. Procedural parts remain
  // as fallback if the load fails.
  _loadRealKnife(knife, proceduralParts) {
    new GLTFLoader().load('./assets/models/fp/knife/fish_knife_1k.gltf', (g) => {
      const model = g.scene;
      model.traverse((o) => { o.frustumCulled = false; });
      // Source is authored lying along X (handle -X, blade +X, flat in XY).
      // Rotate so length runs along local +Y like the procedural knife,
      // grip centred on the fist (fist sits at y≈-0.04), blade forward.
      const wrap = new THREE.Group();
      wrap.add(model);
      model.rotation.set(0, 0, 0); // authored along Y (handle -Y, tip +Y), flat in XY
      model.position.y = 0.015;
      wrap.scale.setScalar(2.6);
      knife.add(wrap);
      for (const p of proceduralParts) p.visible = false;
      this.realKnife = wrap;
    }, undefined, (e) => console.warn('knife asset failed, keeping procedural', e));
  }

  get equipped() { return this.group.visible; }

  equip(on) {
    this.group.visible = on;
    if (on) { this.swingT = 1; this._equipT = 0; }
  }

  swing(heavy = false) {
    if (this.swingT < 0.55) return false;
    this.swingT = 0;
    this.heavy = heavy;
    return true;
  }

  update(dt, moving = 0) {
    if (!this.group.visible) return;
    this.time += dt;
    if (this._equipT < 1) this._equipT = Math.min(1, this._equipT + dt / 0.28);
    if (this.swingT < 1) this.swingT = Math.min(1, this.swingT + dt / (this.heavy ? 0.62 : 0.42));
    const k = this.knife;
    const bob = Math.sin(this.time * 7.5) * 0.006 * moving;
    const raise = (1 - (this._equipT ?? 1)) ** 2;
    let x = 0.165, y = -0.175 + bob - raise * 0.22, z = -0.36;
    let rx = -1.05, ry = 0.35, rz = -0.35;
    const t = this.swingT;
    if (t < 1) {
      // Wind-up (0-0.25), strike (0.25-0.5), recover (0.5-1).
      const wind = t < 0.25 ? Math.sin(t / 0.25 * Math.PI / 2) : 0;
      const strike = t >= 0.25 && t < 0.5 ? Math.sin((t - 0.25) / 0.25 * Math.PI / 2) : t >= 0.5 ? 1 : 0;
      const recover = t >= 0.5 ? (t - 0.5) / 0.5 : 0;
      const amt = (strike - recover * recover) * (this.heavy ? 1.25 : 1);
      if (this.heavy) {
        // Thrust: drive forward and level the blade.
        z -= amt * 0.3; x -= amt * 0.07; y += amt * 0.05;
        rx += amt * 0.16; rz += amt * 0.08; // level the blade into the thrust
        x += wind * 0.05; z += wind * 0.06;
      } else {
        // Slash: sweep right-to-left across the screen.
        x -= amt * 0.3; y += amt * 0.08; z -= amt * 0.08;
        rz -= amt * 0.9; ry -= amt * 0.55; rx += amt * 0.35;
        x += wind * 0.06; rz += wind * 0.25;
      }
    }
    k.position.set(x, y, z);
    k.rotation.set(rx, ry, rz);
  }
}
