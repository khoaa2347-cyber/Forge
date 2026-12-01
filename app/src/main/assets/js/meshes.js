import * as THREE from '../vendor/three.module.min.js';
import { ORE_MAP, RARITIES } from './data.js';

export function flatMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.55,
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
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.032, 0.85, 6),
    flatMat('#7C4D2B', { roughness: 0.85 })
  );
  handle.position.y = 0.2;
  g.add(handle);

  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.1, 0.11),
    flatMat('#475569', { metalness: 0.7, roughness: 0.35 })
  );
  collar.position.y = 0.56;
  g.add(collar);

  const headMat = flatMat('#94A3B8', { metalness: 0.8, roughness: 0.25, emissive: '#0EA5E9', emissiveIntensity: 0.15 });
  const leftPick = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34, 4), headMat);
  leftPick.rotation.z = Math.PI / 2 + 0.18;
  leftPick.position.set(-0.18, 0.55, 0);
  g.add(leftPick);

  const rightPick = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.28, 4), headMat);
  rightPick.rotation.z = -Math.PI / 2 - 0.16;
  rightPick.position.set(0.16, 0.55, 0);
  g.add(rightPick);

  return g;
}

export function createHammerMesh() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.034, 0.75, 6),
    flatMat('#6B3F22', { roughness: 0.85 })
  );
  handle.position.y = 0.18;
  g.add(handle);

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.16, 0.16),
    flatMat('#64748B', { metalness: 0.85, roughness: 0.3, emissive: '#F97316', emissiveIntensity: 0.15 })
  );
  head.position.y = 0.52;
  g.add(head);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.085, 0.04, 6),
    flatMat('#F59E0B', { metalness: 0.85, roughness: 0.25 })
  );
  cap.rotation.z = Math.PI / 2;
  cap.position.set(0.15, 0.52, 0);
  g.add(cap);
  return g;
}

export function createForgedItemMesh(item) {
  const g = new THREE.Group();
  if (!item) return g;

  const enhance = item.enhanceLevel || 0;
  const glowIntensity = item.isScrap ? 0 : Math.min(1.4, 0.15 + enhance * 0.13);
  const auraColor = enhance >= 8 ? '#F43F5E' : enhance >= 5 ? '#E879F9' : enhance >= 1 ? '#FBBF24' : item.emissiveColor;

  const primaryMat = flatMat(item.isScrap ? '#44403C' : item.primaryColor, {
    metalness: item.isScrap ? 0.2 : 0.82,
    roughness: item.isScrap ? 0.9 : 0.24,
    emissive: item.isScrap ? '#000000' : auraColor,
    emissiveIntensity: glowIntensity,
  });
  const secondaryMat = flatMat(item.isScrap ? '#292524' : item.secondaryColor, {
    metalness: 0.72,
    roughness: 0.32,
    emissive: item.isScrap ? '#000000' : item.emissiveColor,
    emissiveIntensity: glowIntensity * 0.5,
  });
  const gripMat = flatMat('#5C3A21', { roughness: 0.8 });

  const sp = item.shapeProfile || { lengthScale: 1, widthScale: 1, thicknessScale: 1 };
  const lScale = sp.lengthScale || 1;
  const wScale = sp.widthScale || 1;
  const tScale = sp.thicknessScale || 1;

  const id = item.templateId;
  if (id === 'dao_gam') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.2, 6), gripMat);
    grip.position.y = 0.05;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14 * wScale, 0.03, 0.05), secondaryMat);
    guard.position.y = 0.16;
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.055 * wScale, 0.42 * lScale, 4), primaryMat);
    blade.scale.z = 0.45 * tScale;
    blade.position.y = 0.38 * lScale;
    g.add(grip, guard, blade);
  } else if (id === 'kiem') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.24, 6), gripMat);
    grip.position.y = 0.04;
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), secondaryMat);
    pommel.position.y = -0.09;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.24 * wScale, 0.04, 0.06), secondaryMat);
    guard.position.y = 0.17;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08 * wScale, 0.62 * lScale, 0.03 * tScale), primaryMat);
    blade.position.y = 0.17 + 0.31 * lScale;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055 * wScale, 0.18, 4), primaryMat);
    tip.rotation.y = Math.PI / 4;
    tip.scale.z = 0.4 * tScale;
    tip.position.y = 0.17 + 0.62 * lScale + 0.08;
    g.add(grip, pommel, guard, blade, tip);
  } else if (id === 'dai_dao') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.34, 6), gripMat);
    grip.position.y = 0.06;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28 * wScale, 0.05, 0.08), secondaryMat);
    guard.position.y = 0.24;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14 * wScale, 0.72 * lScale, 0.04 * tScale), primaryMat);
    blade.position.set(0.02, 0.24 + 0.36 * lScale, 0);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.1 * wScale, 0.22, 4), primaryMat);
    tip.position.set(0.02, 0.24 + 0.72 * lScale + 0.1, 0);
    tip.scale.z = 0.45 * tScale;
    g.add(grip, guard, blade, tip);
  } else if (id === 'bua_chien') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.85 * lScale, 6), gripMat);
    shaft.position.y = 0.28;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36 * wScale, 0.2 * tScale, 0.2 * tScale), primaryMat);
    head.position.y = 0.65 * lScale;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 5), secondaryMat);
    spike.position.y = 0.65 * lScale + 0.15;
    g.add(shaft, head, spike);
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
  } else if (id === 'gang') {
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * wScale, 0.09, 0.28 * lScale, 6), secondaryMat);
    cuff.position.y = 0.2;
    const fist = new THREE.Mesh(new THREE.BoxGeometry(0.2 * wScale, 0.2 * tScale, 0.18), primaryMat);
    fist.position.y = 0.38;
    g.add(cuff, fist);
  } else {
    // ung
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.18 * wScale, 0.09, 0.34 * lScale), secondaryMat);
    sole.position.set(0, 0.08, 0.05);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * wScale, 0.11, 0.38 * lScale, 6), primaryMat);
    shin.position.set(0, 0.28, -0.02);
    g.add(sole, shin);
  }

  // Enhancement glowing floating halo/crystals at +3, +6, +9
  if (!item.isScrap && enhance >= 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.014, 6, 16),
      new THREE.MeshBasicMaterial({ color: auraColor, transparent: true, opacity: Math.min(0.95, 0.3 + enhance * 0.07) })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.36;
    ring.userData.spinAura = true;
    g.add(ring);
  }

  return g;
}

export function createRockMesh(tierConfig, seedIdx) {
  const g = new THREE.Group();
  const scale = 0.95 + (seedIdx % 3) * 0.22;
  const rockGeo = new THREE.DodecahedronGeometry(0.75 * scale, 0);
  // Subtle vertex jitter for natural low-poly silhouette
  const pos = rockGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const jitter = 0.86 + (((i * 37 + seedIdx * 13) % 10) / 10) * 0.28;
    pos.setXYZ(i, vx * jitter, vy * (vy < 0 ? 0.72 : jitter), vz * jitter);
  }
  rockGeo.computeVertexNormals();

  const body = new THREE.Mesh(
    rockGeo,
    flatMat(tierConfig.rockColor, { roughness: 0.9, metalness: 0.08 })
  );
  body.position.y = 0.55 * scale;
  g.add(body);

  // Embedded glowing ore crystals
  const crystalMat = flatMat(tierConfig.crystalColor, {
    roughness: 0.2,
    metalness: 0.5,
    emissive: tierConfig.crystalColor,
    emissiveIntensity: 0.45,
  });
  for (let c = 0; c < 4; c++) {
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.18 * scale, 0), crystalMat);
    const ang = (c / 4) * Math.PI * 2 + seedIdx * 0.7;
    crystal.position.set(Math.cos(ang) * 0.55 * scale, (0.55 + (c % 2) * 0.25) * scale, Math.sin(ang) * 0.55 * scale);
    crystal.rotation.set(ang, c, 0.4);
    g.add(crystal);
  }

  return g;
}

export function createDebtCollectorNPC() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 1.05, 6), flatMat('#312E81', { roughness: 0.7 }));
  body.position.y = 0.55;
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.65, 0.38), flatMat('#991B1B', { roughness: 0.6 }));
  vest.position.y = 0.75;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), flatMat('#FDBA74', { roughness: 0.7 }));
  head.position.y = 1.32;
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 8), flatMat('#1E1B4B'));
  hatBrim.position.y = 1.54;
  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.28, 8), flatMat('#1E1B4B'));
  hatTop.position.y = 1.7;
  const goldTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.06, 8), flatMat('#FBBF24', { metalness: 0.85, emissive: '#D97706', emissiveIntensity: 0.2 }));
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

  ctx.fillStyle = '#181411';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = accent;
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 68);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(line1, 256, 138);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '26px sans-serif';
  ctx.fillText(line2, 256, 198);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createNameplateTexture(item, slotIdx) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1C1612';
  ctx.fillRect(0, 0, 384, 160);
  ctx.strokeStyle = item ? (item.enhanceLevel >= 5 ? '#E879F9' : '#D97706') : '#57534E';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 372, 148);

  ctx.textAlign = 'center';
  if (!item) {
    ctx.fillStyle = '#A8A29E';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(`Giá Treo #${slotIdx + 1}`, 192, 72);
    ctx.font = '22px sans-serif';
    ctx.fillText('[Trống - Chạm để treo]', 192, 114);
  } else {
    const plus = item.enhanceLevel > 0 ? ` +${item.enhanceLevel}` : '';
    ctx.fillStyle = item.enhanceLevel >= 5 ? '#F0ABFC' : '#FCD34D';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`${item.name}${plus}`.slice(0, 24), 192, 48);

    const oreNames = item.oreIds.map((id) => ORE_MAP[id]?.name || id).join(', ');
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '20px sans-serif';
    ctx.fillText(oreNames.slice(0, 30), 192, 92);

    ctx.fillStyle = '#34D399';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(`Hoàn Hảo: ${item.perfection}% • ${item.sellValue.toLocaleString()}G`, 192, 130);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
