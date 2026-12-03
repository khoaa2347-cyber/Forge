import * as THREE from '../vendor/three.module.min.js';
import { ORE_MAP, computeAlloyProfile } from './data.js';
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

// Helper for craggy deformed stone chunk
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

  // 1. Stepped Rocky Pedestal + Main Craggy Boulder + Flanking Boulders
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.92 * scale, 1.12 * scale, 0.28 * scale, 7), baseMat);
  plinth.position.y = 0.14 * scale;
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

  // Small scattered rubble stones around base
  for (let r = 0; r < 4; r++) {
    const ang = (r / 4) * Math.PI * 2 + seedIdx * 0.8;
    const chip = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14 * scale, 0), baseMat);
    chip.scale.set(1.2, 0.65, 1.0);
    chip.position.set(Math.cos(ang) * 0.98 * scale, 0.07 * scale, Math.sin(ang) * 0.98 * scale);
    chip.rotation.y = ang;
    g.add(chip);
  }

  // 2. Detailed Mineral Veins or Hexagonal Crystal Clusters protruding from fissures
  const oreColor = tierConfig.tier >= 4 && palIdx === 0 ? tierConfig.crystalColor : pal.mineral;
  const oreEmissive = tierConfig.tier >= 4 && palIdx === 0 ? tierConfig.crystalColor : pal.emissive;

  if (pal.type === 'crystal') {
    const crysMat = flatMat(oreColor, {
      roughness: 0.16,
      metalness: 0.45,
      emissive: oreEmissive,
      emissiveIntensity: 0.72,
    });

    const clusterAnchors = [
      { pos: [0.05, 1.02, 0.08], rot: [0.15, 0.2, -0.18], count: 3, h: 0.55 },
      { pos: [-0.46, 0.62, 0.42], rot: [0.55, 0.4, 0.45], count: 2, h: 0.44 },
      { pos: [0.52, 0.58, -0.22], rot: [-0.4, 0.1, -0.6], count: 2, h: 0.42 },
      { pos: [0.15, 0.55, 0.58], rot: [0.68, -0.2, 0.12], count: 2, h: 0.38 },
    ];

    clusterAnchors.forEach((cl, ci) => {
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
    });
  } else {
    // Detailed Beveled Metallic Ore Nuggets & Exposed Veins
    const metalMat = flatMat(oreColor, {
      roughness: 0.25,
      metalness: 0.88,
      emissive: oreEmissive,
      emissiveIntensity: 0.45,
    });

    const nuggetSpots = [
      [0.24, 0.96, 0.22, 0.24],
      [-0.36, 0.82, -0.18, 0.21],
      [0.54, 0.6, 0.28, 0.22],
      [-0.48, 0.55, 0.42, 0.19],
      [0.08, 0.62, -0.58, 0.22],
      [-0.12, 0.48, 0.62, 0.18],
    ];
    nuggetSpots.forEach(([nx, ny, nz, nr], ni) => {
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
    });
  }

  return g;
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

