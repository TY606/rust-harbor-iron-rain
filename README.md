# 余烬

By TY606. Adapted from IRONLINE (MIT, see LICENSE); third-party asset credits below are retained as their licences require.

浏览器战术第一人称射击：**three.js r186** 渲染、**Rapier** 物理、**Recast/Detour** 机器人导航、
**postprocessing + N8AO** 后处理、**AMD FSR 1** 超分。中英文界面，Ultra 原生画质默认。

在线运行：https://ty606.github.io/rust-harbor-iron-rain/

## 模块

- **个人竞技**：港口行动、5v5 爆破（全新港口爆破地图）、团队死斗、港口控制、自由混战、射击靶场；15 把武器 + 枪匠配件，刀与投掷物（破片/烟雾/闪光）。
- **撤离**：塔科夫式超大地图（1400×1400m，多区域）与场景展示，分区域写实资产持续完善中。
- **沙盒**：开放地图展示。
- **个人**：角色模型展示、穿搭、捏脸、武器皮肤。

## 运行

```bash
npm ci
npm run dev      # http://localhost:5173
npm test         # 移动/寻路/可见性/动画/资产检查（Node 24）
npm run build    # 静态构建到 dist/
```

需要支持 WebGL2 且开启硬件加速的浏览器，推荐 Chrome。

## Credits & licences

Code is original except where noted:

- **AMD FidelityFX Super Resolution 1.0** (EASU upscaling + RCAS sharpening): GLSL port of `ffx_fsr1.h` from
  [GPUOpen-Effects/FidelityFX-FSR](https://github.com/GPUOpen-Effects/FidelityFX-FSR), Copyright (c) 2021 Advanced
  Micro Devices, Inc. — MIT licence (`src/render/Fsr.js`). The CAS sharpen used with upscaling off follows AMD
  FidelityFX CAS (MIT).
- Libraries (npm, their own licences): three.js, Rapier, recast-navigation-js, postprocessing, N8AO, meshoptimizer
  (decoder via Three.js, encoder for offline baking), Fontsource fonts.
- Design references: Mugen87/dive & Yuka (bot architecture), Quake/Source movement, CS/Valorant/Insurgency/Tarkov
  recoil design, F.E.A.R. & Killzone bot AI talks.

- Module showcase maps (`public/assets/maps/*.glb`): FPS Survival Forest Outpost + Greek Island Village and Harbour packs via 3DAssets.dev — CC0 1.0.

Third-party assets shipped in `public/assets/`. CC BY items are credited here as the licence requires;
"modified" means re-posed, re-rigged, rescaled, simplified, maker markings removed and/or textures re-encoded (WebP).

**First-person weapons** (`models/fp/*.glb`, built by `tools/blender/`; CC BY 4.0 unless noted; modified, AO baked):

- Gloved arms: "Fps arms" by bumstrum (DJMaesen) — https://sketchfab.com/3d-models/fps-arms-9452ce4cddde4110a4fd73e555a8e412
- Arm rig and grip templates by ccransh: "FPS AK-74m animations"
  (https://sketchfab.com/3d-models/fps-ak-74m-animations-94be8385c402474cacd39bc096c6ca14), "FPS pistol animations"
  (https://sketchfab.com/3d-models/fps-pistol-animations-0d7a343dcb6f401197a73c91aee93f6d), "FPS animations sniper
  rifle" (https://sketchfab.com/3d-models/fps-animations-sniper-rifle-c15ae8393d824f5b929e3f69691cdd31).
- Remington 870: "FPS Arms remington (shotgun)" by ccransh, 870 by tris09 —
  https://sketchfab.com/3d-models/fps-arms-remington-shotgun-e68ef617fe8a48cca8610d016ffd5881
- M4A1: "M4A1" by Firewarden — https://sketchfab.com/3d-models/m4a1-40d8ef818c7549a896371cbb1f64fec6
- SCAR-L: "FN Scar-L Assault Rifle" by Hitansh_3DArtist — https://sketchfab.com/3d-models/fn-scar-l-assault-rifle-ea1823de59684fd596d9f6726382f948
- MP5A5: "MP5 Submachine Gun" by Rotuma — https://sketchfab.com/3d-models/mp5-submachine-gun-a73b61932a0e4eecb5db5c63c158aa24
- VSS: "Special Sniper Rifle VSS Vintorez" by ArmsMuseum — **CC0** — https://sketchfab.com/3d-models/special-sniper-rifle-vss-vintorez-4d5d8c1b7b79429abfa4816f18330089
- M24: "M24 Bounty Hunter Sniper Rifle" by Naudaff3D — https://sketchfab.com/3d-models/m24-bounty-hunter-sniper-rifle-d40e74e2259549f5b025807163f1028c
- AWM: "AWM" by erhanmatur — https://sketchfab.com/3d-models/awm-bacc05ad5c074c9daa3aa7ca02766a6c
- P226: "Sig Sauer P226" by Alexcanot — https://sketchfab.com/3d-models/sig-sauer-p226-e3d4f1ab22f342f4a0891743353c114c
- M1911: "M1911 pistol" by egorbelous — https://sketchfab.com/3d-models/m1911-pistol-80a0b8a6c4314da4a7b3a7cfe6cec1d4
- AK-47 / RPK-74: the Operation Steel Tide AK mesh (below), re-rigged.
- Rifle animation set (`anims/fp_rifle_anims.json`): motion retargeted from the **Free FPS Template** Blender source
  files (Fab), used under the Fab licence (controller shapes by Helindu). Only effector motion is shipped; no template
  mesh is.

**Knife & grenade** (`models/fp/knife/`, `models/fp/grenade/`; CC0, 1K PBR maps, rescaled/re-posed):

- Combat knife: "Fish Knife" — Poly Haven (CC0) — https://polyhaven.com/a/fish_knife
- Extra arsenal (`models/weapons/mg7.glb`, `drumsmg.glb`, `amr.glb`): "Mega Weapon Pack"
  General Purpose Machine Gun / Drum Fed SMG / Anti Materiel Rifle via 3DAssets.dev — CC0 1.0,
  rescaled/re-posed, shared PBR gun-look pass applied. Compound crossbow is procedural
  (built in `src/game/weapons/ExtraWeapons.js` from the shared gun materials).
- Frag grenade: "Stick Grenade" — Poly Haven (CC0) — https://polyhaven.com/a/stick_grenade

**Optics** (`models/weapons/optics.glb`; CC BY 4.0; logos and markings removed, housings smoothed):

- Red dot: "Generic Red Dot Scope / Rifle Attachment Lowpoly" by valterjherson1 — https://sketchfab.com/3d-models/generic-red-dot-scope-rifle-attachment-lowpoly-8bf2794c30d04fa0aed1e3df92cd8a9e
- Holographic: "EoTech EXPS3-0 Holographic Weapon Sight Lowpoly" by valterjherson1 — https://sketchfab.com/3d-models/eotech-exps3-0-holographic-weapon-sight-lowpoly-45e4fcdfb1b34756ab9e866564a12f66
- 3.5x scope: "Advanced Combat Optical Gunsight | Game Ready" by Argentavisss — https://sketchfab.com/3d-models/advanced-combat-optical-gunsight-game-ready-4675fc83ccc54c018d4d03ee1709e8f5
- Sniper scope: "Nightforce ATACR 4-20x50 F1 Riflescope" by ense7en — https://sketchfab.com/3d-models/nightforce-atacr-4-20x50-f1-riflescope-2ae2ddbc7ee049e3afcc3117f4ce6aa5

The Low preset uses simplified triangle indices from valterjherson1’s red-dot and holographic
models in `models/foreground.bin`. The original credits and CC BY 4.0 licence above apply.

**Fallback weapon set** (`models/weapons/*.glb` other than `optics.glb`; the guns load only for weapons without an FP
rig, the legacy arms still load at boot):

- Weapon meshes, arm-pose / reload-timing data and the AK used by the AK/RPK rigs:
  [AetherRadar/operation-steel-tide](https://github.com/AetherRadar/operation-steel-tide) — MIT for project work;
  underlying meshes CC0 (nisu, taradavies, Quaternius "Ultimate Guns").
- SCAR-L: "ScarL" by AdamKokrito — CC BY 3.0 (https://poly.pizza/m/ab1V8RlPDc), adapted by Operation Steel Tide.
- Legacy arms & reload animations (`smg45_*_arms.glb`, `animated_reload_arms.glb`): "fps animated smg" by DJMaesen —
  CC BY 4.0 (https://sketchfab.com/3d-models/fps-animated-smg-ea3dad7478624495a5a46f40127b0579), adapted by Operation
  Steel Tide. The animation donor shares identical UV channels to reduce its file size.
- Shotgun: by Harry_L — CC BY (https://sketchfab.com/models/53b158b0d5a54b4491b09d1fb3058e29), via Mugen87/dive.

**Characters** (`models/characters/`):

- Bot body (`soldier_tac.glb`): "Military tactical suit (LowPolyGameReady)" by DanlyVostok (1799danly) — CC BY 4.0
  (https://sketchfab.com/3d-models/military-tactical-suit-lowpolygameready-ef698ce36b1545a78ce592dd3db4c7ed); meshes
  merged, textures WebP, unused animation data removed.
- Rig, clips and fallback body (`soldier.glb`): "FREE [Military Soldier] RIGGED" by BAMEN — CC BY 4.0
  (https://sketchfab.com/3d-models/free-military-soldier-rigged-e9c56308a67d4a3db62e914fafa4d198).
- Animation clips: Quaternius **Universal Animation Library** 1 & 2 (Standard) — CC0 (https://quaternius.com),
  retargeted. UAL2 head motion is also baked into the camera curves (`CamCurves.js`).
- Bot locomotion mocap: walk/jog/crouch cycles (Swat and Crouched styles) from the **100STYLE** dataset by Ian Mason,
  Sebastian Starke and Taku Komura — CC BY 4.0 (https://zenodo.org/records/8127870); cycles extracted, loop-closed and
  retargeted (`mocap_*` clips in `soldier.glb`, built by `tools/bots_mocap/`).

**World**:

- HDRI: Poly Haven "Bambanani Sunset" (Dimitrios Savva, Jarod Guest) — CC0 (`hdr/bambanani_sunset_2k.hdr`).
- Props (`models/props/`): Poly Haven — CC0: old_military_crate, concrete_road_barrier(_02), Barrel_01/02, barrel_03,
  ammo_box, cardboard_box_01, old_tyre, exterior_aircon_unit, street_lamp_01, security_light, utility_box_01/02,
  metal_trash_can, water_manhole_cover, covered_car, trashbag, metal_jerrycan_green, propane_tank, portable_generator,
  hanging_industrial_lamp, mounted_fluorescent_lights, modular_industrial_pipes_01, wooden_crate_02, cement_bag,
  rusted_wheel_rim_01, WetFloorSign_01, barrel_stove (simplified, WebP via gltf-transform). The two air conditioner
  finishes share geometry data. Also shipped but not currently placed: rollershutter_door, street_lamp_02.
- The warehouse Bay 07 shutter (`models/props/bay_shutter/bay_shutter.glb`) uses original geometry and procedural
  enamel, zinc, rust and rubber maps. Rebuild it with `blender -b --factory-startup -P tools/blender/build_bay_shutter.py`.
- Surface textures (`textures/`), all CC0, re-encoded to WebP (AO baked into colour where present):
  ambientCG (https://ambientcg.com) Asphalt031, Bricks097, Concrete034, Concrete047A, Concrete048, Fabric083,
  Facade018A, Facade020A, Fence006, Ground110, Leaking003, Metal046B, Metal055A, Metal063, MetalWalkway013,
  OfficeCeiling006, PaintedPlaster015, PavingStones138, Plaster003, Tiles139, Wood051, Wood092; Poly Haven
  (https://polyhaven.com) concrete_floor, corrugated_iron, rusty_painted_metal, weathered_planks (`WeatheredPlanks`),
  rusty_corrugated_iron (`RustyCorrugated`). Some sets came via Tiddybub/3d-assets and operation-steel-tide.
  Extraction big-map terrain/buildings (`textures/ph/`, Poly Haven CC0, 1K re-encoded to 512px WebP):
  forest_ground_04, grass_ground, cliff_side, pine_bark, grey_roof_tiles_02, road_damaged,
  brown_mud_leaves_01, damaged_plaster.
- Extraction big-map real assets (Poly Haven CC0 photogrammetry, decimated + WebP via gltf-transform):
  `models/nature/` pine_tree_01 (3 variants), tree_small_02, island_tree_02, dead_tree_trunk_02,
  tree_stump_01, wild_rooibos_bush, fern_02, grass_medium_01/02, boulder_01, rock_moss_set_01;
  `models/real/` modular_chainlink_fence, overhead_crane, rollershutter_door, rollershutter_window_01,
  painted_wooden_bench, wooden_ladder_02, plastic_crate_01. Big-map sky/IBL HDRI: Poly Haven
  "Autumn Field Pure Sky" — CC0 (`hdri/autumn_field_puresky_2k.hdr`).
- Decal atlas (`textures/DecalAtlas`): ambientCG GraffitiSet001, Leaking012A, Leaking014A, Leaking016A, Leaking019B,
  Sign004, Sign009, Sign021, Tape001, TireTracks001, AsphaltDamage001 (CC0; cropped, alpha derived/aged), plus
  procedurally generated oil-stain, scorch, crack and stencil cells made for this project.
- Ambience (`ambience/`): "Destroyed Ford Crown Vic" by alexdelker
  (https://sketchfab.com/3d-models/destroyed-ford-crown-vic-1506140c97654d759cc4c60c20d1d2a8) and "Sikorsky UH-60 Black
  Hawk" by helijah (https://sketchfab.com/3d-models/sikorsky-uh-60-black-hawk-ee81eb66006b4d8980d0cf9ff6304b69) —
  CC BY 4.0, simplified/re-lit (see `public/assets/ambience/models/*/SOURCE.md`); Unity Labs VFX flipbooks Explosion01,
  WispySmoke02, Flame03 — CC0; Poly Haven rusty_metal_04 — CC0.

**Audio** (`audio/`):

- Gunshots & firearm foley: The Free Firearm Sound Library — CC0
  (https://github.com/buddingmonkey/FreeFirearmsSFXLibrary), plus edits from operation-steel-tide.
- Footsteps, impacts, UI, explosions: Kenney Impact Sounds, Interface Sounds and Sci-Fi Sounds — CC0 (https://kenney.nl).

**Fonts**: Rajdhani, Barlow Condensed — SIL OFL, via Fontsource.

**Source archives in the repo root** (inputs to the offline pipelines, not loaded by the game):

- `Universal Animation Library[Standard].zip`, `Universal Animation Library 2[Standard].zip` — Quaternius, CC0.
- `Blender_Source_Files_FreeFpsTemplate 2.zip` — Free FPS Template (Fab), used under its Fab licence; source of the
  rifle animation set. It also contains the UE5 "Manny" mannequin and the "Low-Poly AAC Honey Badger" by TastyTony
  (CC BY 4.0); neither mesh is shipped in the game.
