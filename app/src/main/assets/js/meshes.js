import * as THREE from '../vendor/three.module.min.js';
import { ORE_MAP, computeAlloyProfile } from './data.js';
import { createKopiMinerRig, createDefaultPose } from './kopi_miner.js';
import { createDamascusLongswordGroup } from './longsword_model.js';
import { createGltfWeaponGroup } from './gltf_weapon_builder.js';
import { DAGGER_GLTF_DATA } from './dagger_asset.js';
import { DADAO_GLTF_DATA } from './dadao_asset.js';
import { KATANA_GLTF_DATA } from './katana_asset.js';
import { SCYTHE_GLTF_DATA } from './scythe_asset.js';

export function flatMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.52,
    metalness: opts.metalness ?? 0.2,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    flatShading: true,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
}

export function createPickaxeMesh() {
  const g = new THREE.Group();
  // Wooden handle
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.025, 0.72, 6),
    flatMat('#8B5A2B', { roughness: 0.82 })
  );
  handle.position.y = 0.14;
  g.add(handle);

  // Leather grip wrap at bottom
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.027, 0.027, 0.2, 6),
    flatMat('#451A03', { roughness: 0.9 })
  );
  grip.position.y = -0.12;
  g.add(grip);

  // Forged collar & gold band
  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, 0.08, 0.085),
    flatMat('#475569', { metalness: 0.82, roughness: 0.3 })
  );
  collar.position.y = 0.45;
  g.add(collar);

  // Sleek dual-prong pickaxe head
  const headMat = flatMat('#CBD5E1', {
    metalness: 0.88,
    roughness: 0.22,
    emissive: '#38BDF8',
    emissiveIntensity: 0.14,
  });
  const centerBridge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.06), headMat);
  centerBridge.position.y = 0.45;
  g.add(centerBridge);

  const leftPick = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.22, 4), headMat);
  leftPick.rotation.z = Math.PI / 2 + 0.24;
  leftPick.position.set(-0.16, 0.42, 0);
  g.add(leftPick);

  const rightAdze = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.042, 0.068), headMat);
  rightAdze.rotation.z = -0.22;
  rightAdze.position.set(0.14, 0.43, 0);
  g.add(rightAdze);

  g.scale.setScalar(0.76);
  return g;
}

export function createHammerMesh() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.028, 0.65, 6),
    flatMat('#7C4724', { roughness: 0.82 })
  );
  handle.position.y = 0.14;
  g.add(handle);

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.18, 6),
    flatMat('#3B1D0A', { roughness: 0.9 })
  );
  grip.position.y = -0.09;
  g.add(grip);

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.13, 0.13),
    flatMat('#94A3B8', { metalness: 0.86, roughness: 0.26, emissive: '#F97316', emissiveIntensity: 0.16 })
  );
  head.position.y = 0.44;
  g.add(head);

  const capL = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.072, 0.035, 6),
    flatMat('#FBBF24', { metalness: 0.88, roughness: 0.22 })
  );
  capL.rotation.z = Math.PI / 2;
  capL.position.set(0.13, 0.44, 0);
  const capR = capL.clone();
  capR.position.x = -0.13;
  g.add(capL, capR);

  g.scale.setScalar(0.76);
  return g;
}

export function createForgedItemMesh(item) {
  const g = new THREE.Group();
  if (!item) return g;

  const enhance = item.enhanceLevel || 0;
  const alloyGlow = item.alloyEmissiveIntensity ?? 0.14;
  const glowIntensity = item.isScrap ? 0 : Math.min(0.3, alloyGlow + enhance * 0.015);
  const auraColor = enhance >= 8 ? '#F43F5E' : enhance >= 5 ? '#E879F9' : enhance >= 1 ? '#FBBF24' : item.emissiveColor;

  const primaryMat = flatMat(item.isScrap ? '#57534E' : item.primaryColor, {
    metalness: item.isScrap ? 0.2 : (item.alloyMetalness ?? 0.84),
    roughness: item.isScrap ? 0.9 : (item.alloyRoughness ?? 0.24),
    emissive: item.isScrap ? '#000000' : (item.emissiveColor || '#1E293B'),
    emissiveIntensity: glowIntensity,
  });
  primaryMat.userData.materialRole = 'blade';

  const secondaryMat = flatMat(item.isScrap ? '#44403C' : item.secondaryColor, {
    metalness: item.isScrap ? 0.15 : Math.max(0.6, (item.alloyMetalness ?? 0.78) - 0.06),
    roughness: item.isScrap ? 0.9 : Math.min(0.45, (item.alloyRoughness ?? 0.28) + 0.06),
    emissive: item.isScrap ? '#000000' : (item.emissiveColor || '#1E293B'),
    emissiveIntensity: glowIntensity * 0.65,
  });
  secondaryMat.userData.materialRole = 'accent';

  const gripMat = flatMat('#6B4423', { roughness: 0.8 });
  gripMat.userData.materialRole = 'grip';

  const sp = item.shapeProfile || { lengthScale: 1, widthScale: 1, thicknessScale: 1 };
  const lScale = sp.lengthScale || 1;
  const wScale = sp.widthScale || 1;
  const tScale = sp.thicknessScale || 1;

  const id = item.templateId;
  if (id === 'dao_gam') {
    g.add(
      createGltfWeaponGroup({
        gltfData: DAGGER_GLTF_DATA,
        item,
        auraColor,
        baseScale: 0.34,
        offsetY: -0.055,
        lScale,
        wScale,
        tScale,
      })
    );
  } else if (id === 'kiem') {
    g.add(createDamascusLongswordGroup({ item, auraColor, lScale, wScale, tScale }));
  } else if (id === 'katana') {
    g.add(
      createGltfWeaponGroup({
        gltfData: KATANA_GLTF_DATA,
        item,
        auraColor,
        baseScale: 0.42,
        offsetX: 0.0085 * 0.42,
        offsetY: -0.11,
        lScale,
        wScale,
        tScale,
      })
    );
  } else if (id === 'dai_dao') {
    g.add(
      createGltfWeaponGroup({
        gltfData: DADAO_GLTF_DATA,
        item,
        auraColor,
        baseScale: 0.355,
        offsetX: 0.018 * 0.355,
        offsetY: -0.18,
        lScale,
        wScale,
        tScale,
      })
    );
  } else if (id === 'chuy' || id === 'bua_chien') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.82 * lScale, 6), gripMat);
    shaft.position.y = 0.26;
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17 * wScale, 0), primaryMat);
    head.position.y = 0.68 * lScale;
    g.add(shaft, head);
    for (let s = 0; s < 6; s++) {
      const ang = (s / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.13, 4), secondaryMat);
      spike.position.set(Math.cos(ang) * 0.17 * wScale, 0.68 * lScale, Math.sin(ang) * 0.17 * wScale);
      spike.rotation.z = -Math.PI / 2;
      spike.rotation.y = -ang;
      g.add(spike);
    }
    const topSpike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.15, 4), secondaryMat);
    topSpike.position.y = 0.68 * lScale + 0.18;
    g.add(topSpike);
  } else if (id === 'luoi_hai') {
    g.add(
      createGltfWeaponGroup({
        gltfData: SCYTHE_GLTF_DATA,
        item,
        auraColor,
        baseScale: 0.34,
        offsetX: 0,
        offsetY: -0.15,
        lScale,
        wScale,
        tScale,
      })
    );
  } else if (id === 'mu') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.22 * wScale, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.62), primaryMat);
    dome.position.y = 0.22;
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16 * lScale, 0.32), secondaryMat);
    crest.position.y = 0.38;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3 * wScale, 0.12, 0.28 * tScale), secondaryMat);
    visor.position.set(0, 0.17, 0.06);
    g.add(dome, crest, visor);
  } else if (id === 'giap_nguc') {
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42 * wScale, 0.48 * lScale, 0.24 * tScale), primaryMat);
    torso.position.y = 0.28;
    const pauldronL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 * wScale, 0), secondaryMat);
    pauldronL.position.set(-0.26 * wScale, 0.46, 0);
    const pauldronR = pauldronL.clone();
    pauldronR.position.x = 0.26 * wScale;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), secondaryMat);
    core.position.set(0, 0.32, 0.13 * tScale);
    g.add(torso, pauldronL, pauldronR, core);
  } else if (id === 'quan') {
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.38 * wScale, 0.1, 0.22 * tScale), secondaryMat);
    belt.position.y = 0.46;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14 * wScale, 0.38 * lScale, 0.17 * tScale), primaryMat);
    legL.position.set(-0.11 * wScale, 0.22, 0);
    const legR = legL.clone();
    legR.position.x = 0.11 * wScale;
    const kneeL = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), secondaryMat);
    kneeL.position.set(-0.11 * wScale, 0.24, 0.1 * tScale);
    const kneeR = kneeL.clone();
    kneeR.position.x = 0.11 * wScale;
    g.add(belt, legL, legR, kneeL, kneeR);
  } else if (id === 'gang') {
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * wScale, 0.09, 0.28 * lScale, 6), secondaryMat);
    cuff.position.y = 0.2;
    const fist = new THREE.Mesh(new THREE.BoxGeometry(0.2 * wScale, 0.2 * tScale, 0.18), primaryMat);
    fist.position.y = 0.38;
    g.add(cuff, fist);
  } else {
    // giay / ung
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.18 * wScale, 0.09, 0.34 * lScale), secondaryMat);
    sole.position.set(0, 0.08, 0.05);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * wScale, 0.11, 0.38 * lScale, 6), primaryMat);
    shin.position.set(0, 0.28, -0.02);
    g.add(sole, shin);
  }

  if (!item.isScrap && enhance >= 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.014, 6, 16),
      new THREE.MeshBasicMaterial({ color: auraColor, transparent: true, opacity: Math.min(0.95, 0.35 + enhance * 0.065) })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = id === 'dai_dao' || id === 'luoi_hai' ? 0.56 : 0.36;
    ring.userData.spinAura = true;
    g.add(ring);
  }

  return g;
}

// Helper to build a faceted hexagonal crystal spire (shaft + sharp tip)
function createCrystalSpire(radius, height, material) {
  const spire = new THREE.Group();
  const shaftH = height * 0.65;
  const tipH = height * 0.35;

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.85, radius, shaftH, 6), material);
  shaft.position.y = shaftH / 2;

  const tip = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.85, tipH, 6), material);
  tip.position.y = shaftH + tipH / 2;

  spire.add(shaft, tip);
  return spire;
}

// Helper for craggy deformed stone chunk with saved rest vertices for asymmetric damage chipping
function createCraggyStone(radius, seed, mat, flattenBottom = true) {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const hash = Math.sin(vx * 7.3 + vy * 11.7 + vz * 5.1 + seed * 3.7);
    const j = 0.84 + (hash * 0.5 + 0.5) * 0.32;
    const ny = flattenBottom && vy < -radius * 0.3 ? -radius * 0.36 : vy * j;
    pos.setXYZ(i, vx * j, ny, vz * j);
  }
  geo.computeVertexNormals();
  geo.userData.restPos = new Float32Array(pos.array);
  geo.userData.baseRadius = radius;
  geo.userData.seed = seed;
  return new THREE.Mesh(geo, mat);
}

const NODE_VEIN_PALETTES = [
  // 0: Copper & Coal vein
  { rock: '#78716C', base: '#57534E', mineral: '#EA7B3C', emissive: '#9A3412', type: 'nugget' },
  // 1: Emerald & Quartz crystal cluster
  { rock: '#64748B', base: '#475569', mineral: '#34D399', emissive: '#059669', type: 'crystal' },
  // 2: Gold & Amber vein
  { rock: '#6B6259', base: '#4B443E', mineral: '#FBBF24', emissive: '#B45309', type: 'nugget' },
  // 3: Cobalt / Mithril / Diamond crystal cluster
  { rock: '#475569', base: '#334155', mineral: '#38BDF8', emissive: '#0284C7', type: 'crystal' },
  // 4: Ruby / Adamantite magma cluster
  { rock: '#57362E', base: '#3B231D', mineral: '#F43F5E', emissive: '#BE123C', type: 'crystal' },
  // 5: Earth Core Amethyst cluster
  { rock: '#4C3663', base: '#312042', mineral: '#E879F9', emissive: '#A21CAF', type: 'crystal' },
];

export function createRockMesh(tierConfig, seedIdx) {
  const g = new THREE.Group();
  const scale = 0.95 + (seedIdx % 3) * 0.16;

  // Pick varied mineral vein palette biased by Mine Tier
  const maxIdx = Math.min(NODE_VEIN_PALETTES.length, tierConfig.tier + 1);
  const palIdx = (seedIdx + tierConfig.tier) % maxIdx;
  const pal = NODE_VEIN_PALETTES[palIdx];

  const stoneMat = flatMat(pal.rock, { roughness: 0.88, metalness: 0.08 });
  const baseMat = flatMat(pal.base, { roughness: 0.94, metalness: 0.04 });

  // 1. Stepped Rocky Pedestal with deep underground skirt so veins never float on slopes
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.94 * scale, 1.24 * scale, 0.82 * scale, 7), baseMat);
  plinth.position.y = -0.13 * scale;
  g.add(plinth);

  const mainBoulder = createCraggyStone(0.78 * scale, seedIdx, stoneMat, true);
  mainBoulder.position.set(0, 0.56 * scale, 0);
  g.add(mainBoulder);

  // Two asymmetric side rock shelves
  const sideA = createCraggyStone(0.46 * scale, seedIdx + 11, stoneMat, true);
  sideA.position.set(-0.56 * scale, 0.34 * scale, 0.28 * scale);
  const sideB = createCraggyStone(0.42 * scale, seedIdx + 23, baseMat, true);
  sideB.position.set(0.54 * scale, 0.3 * scale, -0.32 * scale);
  g.add(sideA, sideB);

  const detachables = [
    { mesh: sideA, threshold: 0.68, color: pal.rock, isMineral: false, broken: false, origPos: sideA.position.clone() },
    { mesh: sideB, threshold: 0.42, color: pal.base, isMineral: false, broken: false, origPos: sideB.position.clone() },
  ];

  // Small scattered rubble stones around base
  const chipThresholds = [0.85, 0.72, 0.52, 0.28];
  for (let r = 0; r < 4; r++) {
    const ang = (r / 4) * Math.PI * 2 + seedIdx * 0.8;
    const chip = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14 * scale, 0), baseMat);
    chip.scale.set(1.2, 0.65, 1.0);
    chip.position.set(Math.cos(ang) * 0.98 * scale, 0.07 * scale, Math.sin(ang) * 0.98 * scale);
    chip.rotation.y = ang;
    g.add(chip);
    detachables.push({
      mesh: chip,
      threshold: chipThresholds[r],
      color: pal.base,
      isMineral: false,
      broken: false,
      origPos: chip.position.clone(),
    });
  }

  // 2. Detailed Mineral Veins or Hexagonal Crystal Clusters protruding from fissures
  const oreColor = tierConfig.tier >= 4 && palIdx === 0 ? tierConfig.crystalColor : pal.mineral;
  const oreEmissive = tierConfig.tier >= 4 && palIdx === 0 ? tierConfig.crystalColor : pal.emissive;

  if (pal.type === 'crystal') {
    const crysMat = flatMat(oreColor, {
      roughness: 0.24,
      metalness: 0.35,
      emissive: '#000000',
      emissiveIntensity: 0,
    });

    const clusterAnchors = [
      { pos: [0.05, 1.02, 0.08], rot: [0.15, 0.2, -0.18], count: 3, h: 0.55, threshold: 0.24 },
      { pos: [-0.46, 0.62, 0.42], rot: [0.55, 0.4, 0.45], count: 2, h: 0.44, threshold: 0.78 },
      { pos: [0.52, 0.58, -0.22], rot: [-0.4, 0.1, -0.6], count: 2, h: 0.42, threshold: 0.55 },
      { pos: [0.15, 0.55, 0.58], rot: [0.68, -0.2, 0.12], count: 2, h: 0.38, threshold: 0.38 },
    ];

    clusterAnchors.forEach((cl) => {
      const grp = new THREE.Group();
      grp.position.set(cl.pos[0] * scale, cl.pos[1] * scale, cl.pos[2] * scale);
      grp.rotation.set(cl.rot[0], cl.rot[1], cl.rot[2]);
      for (let k = 0; k < cl.count; k++) {
        const sp = createCrystalSpire((0.085 - k * 0.015) * scale, (cl.h - k * 0.09) * scale, crysMat);
        sp.position.set((k - 0.5) * 0.11 * scale, 0, (k % 2) * 0.08 * scale);
        sp.rotation.set((k - 1) * 0.24, k * 0.7, (k - 0.5) * 0.22);
        grp.add(sp);
      }
      g.add(grp);
      detachables.push({
        mesh: grp,
        threshold: cl.threshold,
        color: oreColor,
        isMineral: true,
        broken: false,
        origPos: grp.position.clone(),
      });
    });
  } else {
    // Detailed Beveled Metallic Ore Nuggets & Exposed Veins
    const metalMat = flatMat(oreColor, {
      roughness: 0.32,
      metalness: 0.82,
      emissive: '#000000',
      emissiveIntensity: 0,
    });

    const nuggetSpots = [
      [0.24, 0.96, 0.22, 0.24, 0.22],
      [-0.36, 0.82, -0.18, 0.21, 0.48],
      [0.54, 0.6, 0.28, 0.22, 0.78],
      [-0.48, 0.55, 0.42, 0.19, 0.65],
      [0.08, 0.62, -0.58, 0.22, 0.35],
      [-0.12, 0.48, 0.62, 0.18, 0.86],
    ];
    nuggetSpots.forEach(([nx, ny, nz, nr, thr], ni) => {
      const nugget = new THREE.Mesh(new THREE.IcosahedronGeometry(nr * scale, 0), metalMat);
      nugget.scale.set(1.25, 0.82, 1.05);
      nugget.position.set(nx * scale, ny * scale, nz * scale);
      nugget.rotation.set(ni * 0.8, ni * 1.1, 0.4);
      g.add(nugget);

      // Small accompanying ore seam bar
      const vein = new THREE.Mesh(new THREE.BoxGeometry(nr * 1.3 * scale, nr * 0.45 * scale, nr * 0.7 * scale), metalMat);
      vein.position.set((nx * 0.88) * scale, (ny - 0.08) * scale, (nz * 0.88) * scale);
      vein.rotation.set(0.3 * ni, 0.7 * ni, 0.2);
      g.add(vein);

      detachables.push({
        mesh: nugget,
        threshold: thr,
        color: oreColor,
        isMineral: true,
        broken: false,
        origPos: nugget.position.clone(),
      });
    });
  }

  g.userData.damageRig = {
    seedIdx,
    scale,
    rockColor: pal.rock,
    oreColor,
    plinth,
    deformables: [mainBoulder, sideA, sideB],
    detachables,
  };

  return g;
}

// Progressively fracture & asymmetrically chip rock vein vertices + detach shards as HP drops
export function applyRockDamageVisual(rockGroup, hpPct, hitLocalPoint = null) {
  const rig = rockGroup?.userData?.damageRig;
  if (!rig) return [];

  const pct = Math.max(0, Math.min(1, hpPct));
  const dmg = 1.0 - pct;
  const detachedFX = [];

  // 1. Detach rock shelves, crystals, nuggets & rubble chips as thresholds are crossed
  for (const d of rig.detachables) {
    if (!d.broken && pct <= d.threshold) {
      d.broken = true;
      d.mesh.visible = false;
      detachedFX.push({
        localPos: d.origPos.clone(),
        color: d.color,
        isMineral: d.isMineral,
      });
    }
  }

  // 2. Asymmetrically dent/chip vertices of main boulder & remaining shelves along fracture planes
  const hx = hitLocalPoint ? hitLocalPoint.x : Math.cos(rig.seedIdx * 1.7) * 0.6;
  const hy = hitLocalPoint ? hitLocalPoint.y : 0.65;
  const hz = hitLocalPoint ? hitLocalPoint.z : Math.sin(rig.seedIdx * 1.7) * 0.6;
  const hLen = Math.hypot(hx, hy, hz) || 1;
  const hitDirX = hx / hLen;
  const hitDirY = hy / hLen;
  const hitDirZ = hz / hLen;

  // Two seeded oblique fracture planes cut chunks away asymmetrically
  const p1x = Math.cos(rig.seedIdx * 2.3);
  const p1y = 0.55;
  const p1z = Math.sin(rig.seedIdx * 2.3);
  const p2x = -Math.sin(rig.seedIdx * 1.9);
  const p2y = 0.35;
  const p2z = Math.cos(rig.seedIdx * 1.9);

  for (let mIdx = 0; mIdx < rig.deformables.length; mIdx++) {
    const mesh = rig.deformables[mIdx];
    if (!mesh || !mesh.visible) continue;
    const geo = mesh.geometry;
    const rest = geo.userData.restPos;
    const pos = geo.attributes.position;
    if (!rest || !pos) continue;

    const rScale = geo.userData.baseRadius || 0.7;
    for (let i = 0; i < pos.count; i++) {
      const rx = rest[i * 3];
      const ry = rest[i * 3 + 1];
      const rz = rest[i * 3 + 2];
      const rLen = Math.hypot(rx, ry, rz) || 1;
      const nx = rx / rLen;
      const ny = ry / rLen;
      const nz = rz / rLen;

      // Directional alignment to strike point + secondary fracture plane
      const alignHit = Math.max(0, nx * hitDirX + ny * hitDirY + nz * hitDirZ);
      const alignFrac1 = Math.max(0, nx * p1x + ny * p1y + nz * p1z);
      const alignFrac2 = Math.max(0, nx * p2x + ny * p2y + nz * p2z);

      let cut = dmg * 0.14;
      if (alignHit > 0.25) {
        cut += dmg * (0.22 + alignHit * 0.36);
      }
      if (dmg > 0.22 && alignFrac1 > 0.35) {
        cut += (dmg - 0.22) * alignFrac1 * 0.42;
      }
      if (dmg > 0.52 && alignFrac2 > 0.3) {
        cut += (dmg - 0.52) * alignFrac2 * 0.46;
      }

      // Jagged angular bevel noise on fracture edges
      const jag = Math.sin(rx * 13.7 + ry * 9.1 + rz * 11.3 + rig.seedIdx) * 0.06 * dmg;
      const factor = Math.max(0.26, 1.0 - cut + jag);

      // Preserve grounded bottom slab stability while upper sides crack open
      const outY = ry < -rScale * 0.25 ? ry : ry * (1.0 - dmg * (0.28 + alignHit * 0.24) + jag * 0.5);
      pos.setXYZ(i, rx * factor, Math.max(-rScale * 0.38, outY), rz * factor);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }

  // Slightly sink and tilt plinth unevenly as rock breaks down
  if (rig.plinth) {
    rig.plinth.scale.set(1 - dmg * 0.14, 1 - dmg * 0.22, 1 - dmg * 0.1);
  }

  return detachedFX;
}

export function resetRockDamageVisual(rockGroup) {
  const rig = rockGroup?.userData?.damageRig;
  if (!rig) return;

  for (const mesh of rig.deformables) {
    if (!mesh) continue;
    mesh.visible = true;
    const geo = mesh.geometry;
    const rest = geo.userData.restPos;
    const pos = geo.attributes.position;
    if (rest && pos) {
      pos.array.set(rest);
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }
  }
  for (const d of rig.detachables) {
    d.broken = false;
    d.mesh.visible = true;
    d.mesh.position.copy(d.origPos);
  }
  if (rig.plinth) {
    rig.plinth.scale.set(1, 1, 1);
  }
}

export function createDebtCollectorNPC() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 1.05, 6), flatMat('#4338CA', { roughness: 0.65 }));
  body.position.y = 0.55;
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.65, 0.38), flatMat('#B91C1C', { roughness: 0.55 }));
  vest.position.y = 0.75;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), flatMat('#FDBA74', { roughness: 0.65 }));
  head.position.y = 1.32;
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 8), flatMat('#1E1B4B'));
  hatBrim.position.y = 1.54;
  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.28, 8), flatMat('#1E1B4B'));
  hatTop.position.y = 1.7;
  const goldTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.06, 8), flatMat('#FBBF24', { metalness: 0.85, emissive: '#D97706', emissiveIntensity: 0.28 }));
  goldTrim.position.y = 1.58;
  const monocle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 6, 10), flatMat('#FBBF24', { metalness: 0.9 }));
  monocle.position.set(0.1, 1.35, 0.22);

  g.add(body, vest, head, hatBrim, hatTop, goldTrim, monocle);
  return g;
}

export function createSignTexture(title, line1, line2, accent = '#FBBF24') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#231D18';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = accent;
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 68);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(line1, 256, 138);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '26px sans-serif';
  ctx.fillText(line2, 256, 198);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createNameplateTexture(item, slotIdx) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 212;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#261E18';
  ctx.fillRect(0, 0, 512, 212);
  ctx.strokeStyle = item ? (item.enhanceLevel >= 5 ? '#E879F9' : '#F59E0B') : '#78716C';
  ctx.lineWidth = 7;
  ctx.strokeRect(7, 7, 498, 198);

  ctx.textAlign = 'center';
  if (!item) {
    ctx.fillStyle = '#D6D3D1';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`Giá Treo #${slotIdx + 1}`, 256, 92);
    ctx.font = '26px sans-serif';
    ctx.fillText('[Trống - Chạm để treo]', 256, 144);
  } else {
    const plus = item.enhanceLevel > 0 ? ` +${item.enhanceLevel}` : '';
    ctx.fillStyle = item.enhanceLevel >= 5 ? '#F0ABFC' : '#FCD34D';
    ctx.font = 'bold 31px sans-serif';
    ctx.fillText(`${item.name}${plus}`.slice(0, 26), 256, 50);

    const alloyText =
      item.alloyComposition?.length
        ? item.oreSummary
        : item.oreBatches?.length
          ? computeAlloyProfile(item.oreBatches).compositionText
          : item.oreIds.map((id) => ORE_MAP[id]?.name || id).join(' • ');

    // Split across up to 2 clean lines if long (up to 5 ores)
    const parts = alloyText.split(' • ');
    ctx.fillStyle = '#E2E8F0';
    if (parts.length <= 2) {
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(alloyText.slice(0, 40), 256, 102);
    } else {
      const mid = Math.ceil(parts.length / 2);
      const line1 = parts.slice(0, mid).join(' • ');
      const line2 = parts.slice(mid).join(' • ');
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(line1.slice(0, 44), 256, 92);
      ctx.fillText(line2.slice(0, 44), 256, 122);
    }

    ctx.fillStyle = '#34D399';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText(`Hoàn Hảo: ${item.perfection}% • ${item.sellValue.toLocaleString()}G`, 256, 174);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createOilLanternMesh() {
  const g = new THREE.Group();
  const brassMat = flatMat('#B45309', { metalness: 0.84, roughness: 0.32 });
  const darkMetal = flatMat('#334155', { metalness: 0.78, roughness: 0.42 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.098, 0.055, 8), darkMetal);
  base.position.y = 0.02;
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.145, 8),
    flatMat('#FEF08A', { emissive: '#FF9800', emissiveIntensity: 1.5, roughness: 0.15, transparent: true, opacity: 0.92 })
  );
  glass.position.y = 0.12;
  glass.userData.isLanternFlame = true;

  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.032, 0),
    new THREE.MeshBasicMaterial({ color: '#FFFBEB' })
  );
  core.position.y = 0.11;
  core.userData.isLanternCore = true;

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.065, 8), brassMat);
  cap.position.y = 0.22;
  const handleRing = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 6, 12), brassMat);
  handleRing.position.y = 0.27;

  g.add(base, glass, core, cap, handleRing);
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 4), darkMetal);
    strut.position.set(Math.cos(ang) * 0.078, 0.12, Math.sin(ang) * 0.078);
    g.add(strut);
  }
  return g;
}

export function createGlowstickMesh() {
  const g = new THREE.Group();
  const tubeMat = flatMat('#22D3EE', {
    emissive: '#10B981',
    emissiveIntensity: 1.65,
    roughness: 0.18,
    metalness: 0.15,
  });
  const capMat = flatMat('#1E293B', { roughness: 0.7 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.28, 8), tubeMat);
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.035, 8), capMat);
  capTop.position.y = 0.15;
  const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.035, 8), capMat);
  capBot.position.y = -0.15;
  g.add(rod, capTop, capBot);
  return g;
}

export function createTreasureChestMesh(isOpen = false) {
  const g = new THREE.Group();
  const woodMat = flatMat('#7C4724', { roughness: 0.82 });
  const ironMat = flatMat('#475569', { metalness: 0.85, roughness: 0.35 });
  const goldMat = flatMat('#FBBF24', { metalness: 0.9, roughness: 0.22, emissive: '#D97706', emissiveIntensity: 0.35 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.44, 0.58), woodMat);
  base.position.y = 0.22;
  const bandL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.6), ironMat);
  bandL.position.set(-0.28, 0.22, 0);
  const bandR = bandL.clone();
  bandR.position.x = 0.28;
  g.add(base, bandL, bandR);

  const stoneBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.94, 0.36, 0.66),
    flatMat('#44403C', { roughness: 0.92, metalness: 0.05 })
  );
  stoneBase.position.y = -0.16;
  g.add(stoneBase);

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.44, -0.28);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.18, 0.6), woodMat);
  lid.position.set(0, 0.09, 0.28);
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.08), goldMat);
  lock.position.set(0, 0.02, 0.59);
  lidPivot.add(lid, lock);
  if (isOpen) {
    lidPivot.rotation.x = -Math.PI * 0.42;
  }
  g.add(lidPivot);
  g.userData.lidPivot = lidPivot;
  return g;
}

export function createAmethystClusterMesh() {
  const g = new THREE.Group();
  const baseMat = flatMat('#3B2452', { roughness: 0.9, metalness: 0.08 });
  const baseRock = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.52, 0.58, 7), baseMat);
  baseRock.position.y = -0.21;
  g.add(baseRock);

  const mat = flatMat('#C084FC', {
    roughness: 0.16,
    metalness: 0.38,
    emissive: '#9333EA',
    emissiveIntensity: 0.95,
  });
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const h = 0.45 + (i % 3) * 0.18;
    const sp = createCrystalSpire(0.095, h, mat);
    sp.position.set(Math.cos(ang) * 0.22, 0, Math.sin(ang) * 0.22);
    sp.rotation.set(Math.sin(ang) * 0.28, ang, -Math.cos(ang) * 0.28);
    g.add(sp);
  }
  const center = createCrystalSpire(0.13, 0.72, mat);
  g.add(center);
  return g;
}

export function createStalactiteMesh(len = 0.7, rad = 0.16, colorHex = '#64748B') {
  const mat = flatMat(colorHex, { roughness: 0.9, metalness: 0.08 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, len, 5), mat);
  cone.rotation.x = Math.PI;
  cone.position.y = -len * 0.5;
  return cone;
}

// Rough faceted 3D mineral lump dropped when veins shatter and carried/thrown by hand
export function createRoughOreNuggetMesh(oreId) {
  const ore = ORE_MAP[oreId] || ORE_MAP.dong;
  const g = new THREE.Group();

  const isCrystal = ['thach_anh', 'ngoc_luc_bao', 'hong_ngoc', 'kim_cuong', 'tinh_the_loi', 'obsidian'].includes(ore.id);
  const metalness = isCrystal ? 0.38 : 0.72;
  const roughness = isCrystal ? 0.24 : 0.4;

  const mainMat = flatMat(ore.color, {
    roughness,
    metalness,
    emissive: '#000000',
    emissiveIntensity: 0,
  });
  const crustMat = flatMat('#4B5563', { roughness: 0.92, metalness: 0.08 });

  // Seed hash from oreId for distinct mineral silhouette per ore type
  let seed = 13;
  for (let i = 0; i < ore.id.length; i++) seed += ore.id.charCodeAt(i) * (i + 1);

  const lumpGeo = new THREE.IcosahedronGeometry(0.145, 1);
  const pos = lumpGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = Math.sin(x * 16.3 + y * 11.7 + z * 19.1 + seed * 0.7);
    const s = 0.76 + (n * 0.5 + 0.5) * 0.44;
    pos.setXYZ(i, x * s * 1.15, y * s * 0.86, z * s);
  }
  lumpGeo.computeVertexNormals();
  const core = new THREE.Mesh(lumpGeo, mainMat);
  core.position.y = 0.16;
  g.add(core);

  // Small host-rock crust chunk & protruding mineral facets (kept cleanly above y=0)
  const crust = new THREE.Mesh(new THREE.DodecahedronGeometry(0.088, 0), crustMat);
  crust.position.set(-0.07, 0.125, 0.055);
  crust.rotation.set(0.4, 0.9, 0.2);
  g.add(crust);

  for (let k = 0; k < 3; k++) {
    const ang = (k / 3) * Math.PI * 2 + (seed % 5);
    const shard = isCrystal
      ? createCrystalSpire(0.036, 0.13, mainMat)
      : new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), mainMat);
    shard.position.set(Math.cos(ang) * 0.085, 0.175 + (k % 2) * 0.03, Math.sin(ang) * 0.085);
    shard.rotation.set(0.55, ang, -0.45);
    g.add(shard);
  }

  g.userData.oreMats = [mainMat];
  g.userData.oreColor = ore.color;
  return g;
}

export function createOilBottleMesh() {
  const g = new THREE.Group();
  const glassMat = flatMat('#D97706', {
    roughness: 0.18,
    metalness: 0.15,
    emissive: '#F59E0B',
    emissiveIntensity: 0.42,
    transparent: true,
    opacity: 0.9,
  });
  const brassMat = flatMat('#B45309', { metalness: 0.85, roughness: 0.3 });
  const corkMat = flatMat('#92400E', { roughness: 0.9 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.16, 8), glassMat);
  body.position.y = 0.09;
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.068, 0.05, 8), glassMat);
  shoulder.position.y = 0.195;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.05, 8), brassMat);
  neck.position.y = 0.24;
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.02, 0.035, 7), corkMat);
  cork.position.y = 0.275;

  g.add(body, shoulder, neck, cork);
  return g;
}

export function createMedkitMesh() {
  const g = new THREE.Group();
  const caseBaseMat = flatMat('#2F3E34', { roughness: 0.56, metalness: 0.28 });
  const lidMat = flatMat('#B91C1C', { roughness: 0.42, metalness: 0.16 });
  const whiteMat = flatMat('#F8FAFC', { roughness: 0.35, metalness: 0.04 });
  const brassMat = flatMat('#D97706', { roughness: 0.28, metalness: 0.84 });
  const rubberMat = flatMat('#1E293B', { roughness: 0.85, metalness: 0.08 });
  const ampouleMat = flatMat('#34D399', {
    roughness: 0.16,
    metalness: 0.18,
    emissive: '#10B981',
    emissiveIntensity: 0.55,
  });

  // Lower waterproof metal tray
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.175), caseBaseMat);
  tray.position.y = 0.04;
  g.add(tray);

  // Inner tray compartments (bandage roll & green healing injector ampoule visible when lid opens)
  const innerGauze = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.085, 10), whiteMat);
  innerGauze.rotation.z = Math.PI / 2;
  innerGauze.position.set(-0.045, 0.078, 0.01);
  const innerAmpoule = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.095, 8), ampouleMat);
  innerAmpoule.rotation.z = Math.PI / 2;
  innerAmpoule.position.set(0.055, 0.076, -0.02);
  const ampouleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.022, 8), brassMat);
  ampouleCap.rotation.z = Math.PI / 2;
  ampouleCap.position.set(0.098, 0.076, -0.02);
  g.add(innerGauze, innerAmpoule, ampouleCap);

  // Hinged top lid
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.078, -0.086);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.244, 0.046, 0.178), lidMat);
  lid.position.set(0, 0.022, 0.086);
  lidPivot.add(lid);

  const crossBadge = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.008, 0.096), whiteMat);
  crossBadge.position.set(0, 0.047, 0.086);
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.012, 0.072), lidMat);
  crossV.position.set(0, 0.05, 0.086);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.012, 0.024), lidMat);
  crossH.position.set(0, 0.05, 0.086);
  lidPivot.add(crossBadge, crossV, crossH);

  // Front brass latches & top carry handle
  for (const lx of [-0.068, 0.068]) {
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.014), brassMat);
    latch.position.set(lx, 0.004, 0.178);
    lidPivot.add(latch);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.009, 6, 12, Math.PI), rubberMat);
  handle.position.set(0, 0.035, 0.176);
  handle.rotation.x = Math.PI * 0.45;
  lidPivot.add(handle);

  g.add(lidPivot);
  g.userData.lidPivot = lidPivot;
  return g;
}

export function createConsumableMesh(consumableId) {
  if (consumableId === 'lantern') return createOilLanternMesh();
  if (consumableId === 'glowstick') return createGlowstickMesh();
  if (consumableId === 'medkit') return createMedkitMesh();
  return createOilBottleMesh();
}

export function createRemoteMinerAvatar(name = 'Đồng Đội') {
  const g = new THREE.Group();
  const rig = createKopiMinerRig({ localPlayer: false, anisotropy: 2 });
  // Kopi Miner faces +Z while FPS yaw=0 faces -Z
  rig.root.rotation.y = Math.PI;
  g.add(rig.root);

  const pick = createPickaxeMesh();
  pick.scale.setScalar(0.85);
  pick.rotation.set(Math.PI / 2, 0, 0);
  rig.setRightItemMesh(pick, 'pickaxe', false);

  const lantern = createOilLanternMesh();
  lantern.scale.setScalar(0.8);
  lantern.rotation.set(0.15, 0, 0);
  rig.setLeftItemMesh(lantern);

  // Crisp floating nameplate above helmet
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const drawName = (txt) => {
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(12, 10, 9, 0.82)';
    ctx.fillRect(10, 10, 236, 44);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 236, 44);
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(txt || 'Đồng Đội').slice(0, 16), 128, 33);
  };
  drawName(name);

  const labelTex = new THREE.CanvasTexture(canvas);
  const labelMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: false });
  const labelSprite = new THREE.Sprite(labelMat);
  labelSprite.scale.set(1.25, 0.31, 1);
  labelSprite.position.set(0, 2.02, 0);
  g.add(labelSprite);

  g.userData.kopiRig = rig;
  g.userData.kopiPose = createDefaultPose();
  g.userData.labelSprite = labelSprite;
  g.userData.setName = (nextName) => {
    drawName(nextName);
    labelTex.needsUpdate = true;
  };
  return g;
}


