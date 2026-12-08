import * as THREE from '../vendor/three.module.min.js';

function drawEmblemPickaxes(ctx, cx, cy, size, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  const drawOne = (angle) => {
    ctx.save();
    ctx.rotate(angle);
    ctx.lineWidth = size * 0.095;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, size * 0.56);
    ctx.lineTo(0, -size * 0.44);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-size * 0.44, -size * 0.14);
    ctx.quadraticCurveTo(0, -size * 0.48, size * 0.44, -size * 0.14);
    ctx.quadraticCurveTo(0, -size * 0.3, -size * 0.44, -size * 0.14);
    ctx.fill();
    ctx.restore();
  };

  drawOne(-Math.PI / 4);
  drawOne(Math.PI / 4);
  ctx.restore();
}

export function createMinerTextures(anisotropy = 4) {
  // Mantle fabric color + tattered gold hem + twin pickaxes emblem
  const mantleCanvas = document.createElement('canvas');
  mantleCanvas.width = 512;
  mantleCanvas.height = 512;
  const mCtx = mantleCanvas.getContext('2d');
  mCtx.fillStyle = '#382921';
  mCtx.fillRect(0, 0, 512, 512);

  for (let p = 0; p < 4200; p++) {
    const u = (Math.sin(p * 12.9898) * 43758.5453) % 1;
    const v = (Math.sin(p * 78.233) * 19341.231) % 1;
    const x = Math.abs(u) * 512;
    const y = Math.abs(v) * 512;
    mCtx.fillStyle = p % 3 === 0 ? 'rgba(20, 14, 11, 0.32)' : 'rgba(92, 69, 52, 0.18)';
    mCtx.fillRect(x, y, 2 + (p % 3), 2);
  }

  const foldGrad = mCtx.createLinearGradient(0, 0, 512, 0);
  for (let p = 0; p <= 8; p++) {
    foldGrad.addColorStop(p / 8, p % 2 === 0 ? 'rgba(0,0,0,0.2)' : 'rgba(255,215,170,0.05)');
  }
  mCtx.fillStyle = foldGrad;
  mCtx.fillRect(0, 0, 512, 512);

  mCtx.fillStyle = '#ba7c26';
  mCtx.beginPath();
  mCtx.moveTo(0, 512);
  for (let p = 0; p <= 512; p += 16) {
    const wave = Math.sin(p * 0.08) * 10 + Math.cos(p * 0.21) * 7;
    mCtx.lineTo(p, 425 + wave);
  }
  mCtx.lineTo(512, 512);
  mCtx.closePath();
  mCtx.fill();

  for (let p = 0; p < 600; p++) {
    const x = Math.abs((Math.sin(p * 45.164) * 9812.1) % 1) * 512;
    const y = 415 + Math.abs((Math.cos(p * 19.71) * 4321.9) % 1) * 97;
    mCtx.fillStyle = 'rgba(42, 29, 21, 0.45)';
    mCtx.fillRect(x, y, 3, 4);
  }
  drawEmblemPickaxes(mCtx, 136, 220, 74, '#cf8e2e');
  drawEmblemPickaxes(mCtx, 384, 220, 74, '#cf8e2e');

  const mantleColor = new THREE.CanvasTexture(mantleCanvas);
  mantleColor.colorSpace = THREE.SRGBColorSpace;
  mantleColor.anisotropy = anisotropy;
  mantleColor.wrapS = THREE.RepeatWrapping;
  mantleColor.wrapT = THREE.ClampToEdgeWrapping;

  // Cloth weave bump
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 256; p += 3) {
    bCtx.fillStyle = p % 6 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)';
    bCtx.fillRect(0, p, 256, 1);
  }
  for (let p = 0; p < 256; p += 4) {
    bCtx.fillStyle = p % 8 === 0 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';
    bCtx.fillRect(p, 0, 1, 256);
  }
  const mantleBump = new THREE.CanvasTexture(bumpCanvas);
  mantleBump.wrapS = THREE.RepeatWrapping;
  mantleBump.wrapT = THREE.RepeatWrapping;
  mantleBump.repeat.set(3, 3);

  // Saffron-ochre tunic
  const tunicCanvas = document.createElement('canvas');
  tunicCanvas.width = 256;
  tunicCanvas.height = 256;
  const tCtx = tunicCanvas.getContext('2d');
  tCtx.fillStyle = '#c48329';
  tCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 2000; p++) {
    const x = Math.abs((Math.sin(p * 17.3) * 4111.7) % 1) * 256;
    const y = Math.abs((Math.cos(p * 51.9) * 3217.3) % 1) * 256;
    tCtx.fillStyle = p % 2 === 0 ? 'rgba(85, 50, 12, 0.16)' : 'rgba(240, 185, 90, 0.12)';
    tCtx.fillRect(x, y, 2, 3);
  }
  tCtx.strokeStyle = 'rgba(65, 38, 14, 0.45)';
  tCtx.setLineDash([5, 4]);
  tCtx.lineWidth = 2;
  tCtx.beginPath();
  tCtx.moveTo(128, 0);
  tCtx.lineTo(128, 256);
  tCtx.stroke();
  tCtx.setLineDash([]);
  tCtx.strokeStyle = 'rgba(42, 26, 12, 0.48)';
  tCtx.lineWidth = 1.5;
  for (let p = 0; p < 256; p += 10) {
    tCtx.beginPath();
    tCtx.moveTo(p, 224);
    tCtx.lineTo(p + 8, 252);
    tCtx.stroke();
  }
  const tunicColor = new THREE.CanvasTexture(tunicCanvas);
  tunicColor.colorSpace = THREE.SRGBColorSpace;
  tunicColor.anisotropy = anisotropy;
  tunicColor.wrapS = THREE.RepeatWrapping;
  tunicColor.wrapT = THREE.RepeatWrapping;

  // Stitched leather
  const leatherCanvas = document.createElement('canvas');
  leatherCanvas.width = 256;
  leatherCanvas.height = 256;
  const lCtx = leatherCanvas.getContext('2d');
  lCtx.fillStyle = '#3f281d';
  lCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 1600; p++) {
    const x = Math.abs((Math.sin(p * 33.1) * 7711.2) % 1) * 256;
    const y = Math.abs((Math.cos(p * 91.7) * 5113.9) % 1) * 256;
    lCtx.fillStyle = p % 3 === 0 ? 'rgba(20, 11, 7, 0.25)' : 'rgba(110, 74, 52, 0.16)';
    lCtx.fillRect(x, y, 3, 2);
  }
  lCtx.strokeStyle = 'rgba(206, 165, 112, 0.32)';
  lCtx.setLineDash([6, 4]);
  lCtx.lineWidth = 2;
  lCtx.strokeRect(10, 10, 236, 236);
  lCtx.setLineDash([]);
  const leatherColor = new THREE.CanvasTexture(leatherCanvas);
  leatherColor.colorSpace = THREE.SRGBColorSpace;
  leatherColor.anisotropy = anisotropy;
  leatherColor.wrapS = THREE.RepeatWrapping;
  leatherColor.wrapT = THREE.RepeatWrapping;

  // Weathered miner helmet metal
  const helmCanvas = document.createElement('canvas');
  helmCanvas.width = 256;
  helmCanvas.height = 256;
  const hCtx = helmCanvas.getContext('2d');
  hCtx.fillStyle = '#4e4841';
  hCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 1200; p++) {
    const x = Math.abs((Math.sin(p * 23.4) * 8432.1) % 1) * 256;
    const y = Math.abs((Math.cos(p * 64.2) * 2938.4) % 1) * 256;
    hCtx.fillStyle = p % 4 === 0 ? 'rgba(220, 205, 185, 0.08)' : 'rgba(22, 19, 16, 0.18)';
    hCtx.fillRect(x, y, 4, 1.5);
  }
  const helmetColor = new THREE.CanvasTexture(helmCanvas);
  helmetColor.colorSpace = THREE.SRGBColorSpace;
  helmetColor.anisotropy = anisotropy;

  // Stone texture for rock chunks
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 256;
  stoneCanvas.height = 256;
  const sCtx = stoneCanvas.getContext('2d');
  sCtx.fillStyle = '#25211e';
  sCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 2400; p++) {
    const x = Math.abs((Math.sin(p * 11.7) * 9123.5) % 1) * 256;
    const y = Math.abs((Math.cos(p * 39.2) * 6543.1) % 1) * 256;
    sCtx.fillStyle = p % 2 === 0 ? 'rgba(58, 52, 46, 0.35)' : 'rgba(18, 15, 13, 0.45)';
    sCtx.fillRect(x, y, 2 + (p % 3), 2);
  }
  const stoneColor = new THREE.CanvasTexture(stoneCanvas);
  stoneColor.colorSpace = THREE.SRGBColorSpace;

  return {
    mantleColor,
    mantleBump,
    tunicColor,
    leatherColor,
    helmetColor,
    stoneColor,
    dispose: () => {
      mantleColor.dispose();
      mantleBump.dispose();
      tunicColor.dispose();
      leatherColor.dispose();
      helmetColor.dispose();
      stoneColor.dispose();
    },
  };
}

export function createMinerMaterials(tex) {
  const mantle = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.mantleColor,
    bumpMap: tex.mantleBump,
    bumpScale: 0.018,
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const coatDark = new THREE.MeshStandardMaterial({
    color: 0x3b2aa2 & 0xffffff ? 0x3b2a22 : 0x3b2a22,
    bumpMap: tex.mantleBump,
    bumpScale: 0.02,
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const tunic = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.tunicColor,
    bumpMap: tex.mantleBump,
    bumpScale: 0.012,
    roughness: 0.78,
    metalness: 0.05,
  });
  const pants = new THREE.MeshStandardMaterial({
    color: 0x352822,
    bumpMap: tex.mantleBump,
    bumpScale: 0.014,
    roughness: 0.84,
    metalness: 0.04,
  });
  const leather = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.leatherColor,
    roughness: 0.56,
    metalness: 0.08,
  });
  const leatherDark = new THREE.MeshStandardMaterial({
    color: 0x261a14,
    roughness: 0.62,
    metalness: 0.08,
  });
  const helmet = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.helmetColor,
    roughness: 0.52,
    metalness: 0.38,
  });
  const visor = new THREE.MeshStandardMaterial({
    color: 0x2e373d,
    roughness: 0.16,
    metalness: 0.45,
    emissive: 0x0b1018,
    emissiveIntensity: 0.35,
  });
  const respirator = new THREE.MeshStandardMaterial({
    color: 0x1b1918,
    roughness: 0.42,
    metalness: 0.22,
  });
  const iron = new THREE.MeshStandardMaterial({
    color: 0x77716a,
    roughness: 0.32,
    metalness: 0.85,
  });
  const brass = new THREE.MeshStandardMaterial({
    color: 0xc59545,
    roughness: 0.28,
    metalness: 0.88,
  });
  const rope = new THREE.MeshStandardMaterial({
    color: 0xa68967,
    bumpMap: tex.mantleBump,
    bumpScale: 0.02,
    roughness: 0.92,
    metalness: 0,
  });
  const bedroll = new THREE.MeshStandardMaterial({
    color: 0x5c5347,
    bumpMap: tex.mantleBump,
    bumpScale: 0.015,
    roughness: 0.88,
    metalness: 0.02,
  });
  const lanternGlow = new THREE.MeshStandardMaterial({
    color: 0xffd57a,
    emissive: 0xff9726,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0,
  });
  const lanternGlass = new THREE.MeshStandardMaterial({
    color: 0xffe7ad,
    roughness: 0.14,
    metalness: 0.08,
    transparent: true,
    opacity: 0.44,
  });
  const wood = new THREE.MeshStandardMaterial({
    color: 0x5d3b24,
    roughness: 0.74,
    metalness: 0.04,
  });
  const goldTrim = new THREE.MeshStandardMaterial({
    color: 0xbd7d27,
    roughness: 0.72,
    metalness: 0.12,
  });
  const bandage = new THREE.MeshStandardMaterial({
    color: 0xf1ece1,
    roughness: 0.9,
    metalness: 0.02,
  });

  const all = [
    mantle,
    coatDark,
    tunic,
    pants,
    leather,
    leatherDark,
    helmet,
    visor,
    respirator,
    iron,
    brass,
    rope,
    bedroll,
    lanternGlow,
    lanternGlass,
    wood,
    goldTrim,
    bandage,
  ];
  return {
    mantle,
    coatDark,
    tunic,
    pants,
    leather,
    leatherDark,
    helmet,
    visor,
    respirator,
    iron,
    brass,
    rope,
    bedroll,
    lanternGlow,
    lanternGlass,
    wood,
    goldTrim,
    bandage,
    dispose: () => all.forEach((m) => m.dispose()),
  };
}

function buildLanternSubmesh(mats, scale = 1, geoBucket, includeFlame = true) {
  const g = new THREE.Group();
  const addGeo = (geo) => {
    geoBucket.push(geo);
    return geo;
  };
  const capGeo = addGeo(new THREE.CylinderGeometry(0.032 * scale, 0.052 * scale, 0.032 * scale, 8));
  const baseGeo = addGeo(new THREE.CylinderGeometry(0.048 * scale, 0.054 * scale, 0.026 * scale, 8));
  const glassGeo = addGeo(new THREE.CylinderGeometry(0.036 * scale, 0.036 * scale, 0.08 * scale, 8));
  const ringGeo = addGeo(new THREE.TorusGeometry(0.022 * scale, 0.004 * scale, 6, 12));
  const barGeo = addGeo(new THREE.CylinderGeometry(0.004 * scale, 0.004 * scale, 0.086 * scale, 6));

  const cap = new THREE.Mesh(capGeo, mats.iron);
  cap.position.y = 0.054 * scale;
  g.add(cap);

  const ring = new THREE.Mesh(ringGeo, mats.brass);
  ring.position.y = 0.082 * scale;
  g.add(ring);

  const base = new THREE.Mesh(baseGeo, mats.iron);
  base.position.y = -0.052 * scale;
  g.add(base);

  const glass = new THREE.Mesh(glassGeo, mats.lanternGlass);
  glass.renderOrder = 2;
  g.add(glass);

  if (includeFlame) {
    const flameGeo = addGeo(new THREE.OctahedronGeometry(0.022 * scale, 1));
    const flame = new THREE.Mesh(flameGeo, mats.lanternGlow);
    flame.scale.set(0.85, 1.35, 0.85);
    g.add(flame);
  }

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const bar = new THREE.Mesh(barGeo, mats.brass);
    bar.position.set(Math.cos(ang) * 0.043 * scale, 0, Math.sin(ang) * 0.043 * scale);
    g.add(bar);
  }
  return g;
}

function buildPickaxeSubmesh(mats, geoBucket) {
  const g = new THREE.Group();
  const addGeo = (geo) => {
    geoBucket.push(geo);
    return geo;
  };
  const shaftGeo = addGeo(new THREE.CylinderGeometry(0.019, 0.023, 0.82, 10));
  const gripGeo = addGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 10));
  const collarGeo = addGeo(new THREE.BoxGeometry(0.075, 0.075, 0.095));
  const pommelGeo = addGeo(new THREE.CylinderGeometry(0.027, 0.022, 0.038, 8));

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.34, -0.045);
  bladeShape.quadraticCurveTo(0, 0.11, 0.32, -0.035);
  bladeShape.lineTo(0.28, -0.075);
  bladeShape.quadraticCurveTo(0, 0.035, -0.34, -0.045);
  const bladeGeo = addGeo(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    })
  );
  bladeGeo.center();

  const shaft = new THREE.Mesh(shaftGeo, mats.wood);
  shaft.position.y = 0.24;
  g.add(shaft);

  const grip = new THREE.Mesh(gripGeo, mats.leather);
  g.add(grip);

  const pommel = new THREE.Mesh(pommelGeo, mats.brass);
  pommel.position.y = -0.17;
  g.add(pommel);

  const collar = new THREE.Mesh(collarGeo, mats.iron);
  collar.position.y = 0.56;
  g.add(collar);

  const blade = new THREE.Mesh(bladeGeo, mats.iron);
  blade.position.set(0, 0.565, 0);
  blade.rotation.y = Math.PI / 2;
  g.add(blade);
  return g;
}

// Builds the articulated Kopi Miner 3D character rig.
// Set localPlayer = true for chest-mounted Bodycam first-person (hides head/backpack, disables free rig lights).
export function createKopiMinerRig({ localPlayer = false, anisotropy = 4 } = {}) {
  const textures = createMinerTextures(anisotropy);
  const mats = createMinerMaterials(textures);
  const geos = [];
  const trackGeo = (g) => {
    geos.push(g);
    return g;
  };

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Pelvis
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.9, 0);
  bodyPivot.add(pelvis);

  const hipMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.185, 0.2, 0.16, 14)), mats.pants);
  hipMesh.scale.set(1.14, 1, 0.88);
  pelvis.add(hipMesh);

  const beltMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.205, 0.208, 0.075, 16)), mats.leather);
  beltMesh.scale.set(1.13, 1, 0.9);
  beltMesh.position.y = 0.04;
  pelvis.add(beltMesh);

  const buckleFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.105, 0.088, 0.032)), mats.brass);
  buckleFrame.position.set(0, 0.04, 0.185);
  pelvis.add(buckleFrame);

  const buckleCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.064, 0.05, 0.036)), mats.leatherDark);
  buckleCore.position.set(0, 0.04, 0.186);
  pelvis.add(buckleCore);

  // Belt pouch (left hip +X) & Rope coil (right hip -X)
  const pouch = new THREE.Group();
  pouch.position.set(-0.23, -0.02, 0.06);
  pouch.rotation.z = -0.08;
  pouch.rotation.y = -0.25;
  pouch.add(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.14, 0.13)), mats.leather));
  const pouchFlap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.092, 0.055, 0.136)), mats.leatherDark);
  pouchFlap.position.y = 0.045;
  pouch.add(pouchFlap);
  const pouchClasp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.028, 0.025)), mats.brass);
  pouchClasp.position.set(-0.046, 0.015, 0);
  pouch.add(pouchClasp);
  pelvis.add(pouch);

  const ropeCoil = new THREE.Group();
  ropeCoil.position.set(0.23, -0.03, 0.03);
  ropeCoil.rotation.y = Math.PI / 2;
  const ropeHook = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.028, 0.007, 6, 14)), mats.iron);
  ropeHook.position.y = 0.045;
  ropeCoil.add(ropeHook);
  for (let i = 0; i < 3; i++) {
    const loop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.062, 0.015, 8, 16)), mats.rope);
    loop.position.set(0, -0.03, (i - 1) * 0.022);
    loop.scale.set(0.78, 1.18, 1);
    ropeCoil.add(loop);
  }
  pelvis.add(ropeCoil);

  // Coat tails (front L/R flaps + back coat tail)
  const buildCoatFlap = (w, h, depth) => {
    const g = new THREE.Group();
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0);
    sh.lineTo(w / 2, 0);
    sh.lineTo(w * 0.62, -h);
    sh.lineTo(0, -h * 1.07);
    sh.lineTo(-w * 0.62, -h);
    sh.closePath();
    const extrude = trackGeo(
      new THREE.ExtrudeGeometry(sh, {
        depth,
        bevelEnabled: true,
        bevelSize: 0.008,
        bevelThickness: 0.008,
        bevelSegments: 2,
      })
    );
    g.add(new THREE.Mesh(extrude, mats.coatDark));
    const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 1.14, 0.055, depth + 0.018)), mats.goldTrim);
    trim.position.set(0, -h + 0.02, depth * 0.5);
    g.add(trim);
    return g;
  };

  const capeFrontL = buildCoatFlap(0.145, 0.34, 0.024);
  capeFrontL.position.set(0.115, 0.01, 0.165);
  capeFrontL.rotation.y = 0.22;
  pelvis.add(capeFrontL);

  const capeFrontR = buildCoatFlap(0.145, 0.34, 0.024);
  capeFrontR.position.set(-0.115, 0.01, 0.165);
  capeFrontR.rotation.y = -0.22;
  pelvis.add(capeFrontR);

  const capeBack = buildCoatFlap(0.36, 0.42, 0.028);
  capeBack.position.set(0, 0.02, -0.185);
  pelvis.add(capeBack);

  // Spine & Torso
  const spine = new THREE.Group();
  spine.position.set(0, 0.06, 0);
  pelvis.add(spine);

  const torsoMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.225, 0.195, 0.44, 16)), mats.tunic);
  torsoMesh.scale.set(1.16, 1, 0.88);
  torsoMesh.position.y = 0.22;
  spine.add(torsoMesh);

  const chestCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.23, 16, 12)), mats.tunic);
  chestCap.scale.set(1.15, 0.55, 0.88);
  chestCap.position.y = 0.38;
  spine.add(chestCap);

  const makeHarnessStrap = (xStart, xEnd) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xStart, 0.44, 0.15),
      new THREE.Vector3((xStart + xEnd) * 0.5, 0.24, 0.215),
      new THREE.Vector3(xEnd, 0.03, 0.175),
    ]);
    return new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 14, 0.022, 6, false)), mats.leather);
  };
  const strapA = makeHarnessStrap(-0.18, 0.17);
  const strapB = makeHarnessStrap(0.18, -0.17);
  spine.add(strapA, strapB);

  const chestBuckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.068, 0.028)), mats.brass);
  chestBuckle.position.set(0, 0.24, 0.215);
  spine.add(chestBuckle);

  // Mantle shoulder drape + collar
  const mantlePts = [
    new THREE.Vector2(0.15, 0.45),
    new THREE.Vector2(0.275, 0.41),
    new THREE.Vector2(0.345, 0.31),
    new THREE.Vector2(0.365, 0.17),
  ];
  const mantleMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(mantlePts, 22)), mats.mantle);
  mantleMesh.scale.set(1.16, 1, 0.88);
  mantleMesh.position.y = 0.04;
  spine.add(mantleMesh);

  const collarRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.155, 0.055, 10, 18)), mats.tunic);
  collarRing.rotation.x = Math.PI / 2 + 0.14;
  collarRing.position.set(0, 0.455, 0.01);
  spine.add(collarRing);

  const mantleCollar = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.175, 0.048, 10, 18, Math.PI * 1.4)),
    mats.mantle
  );
  mantleCollar.rotation.x = Math.PI / 2;
  mantleCollar.rotation.z = -Math.PI * 0.2;
  mantleCollar.position.set(0, 0.44, -0.025);
  spine.add(mantleCollar);

  // Decorative miniature chest badge & pocket lantern (no scene PointLight so cave lighting stays fair)
  const chestLanternPivot = new THREE.Group();
  chestLanternPivot.position.set(0.09, 0.34, 0.295);
  const chestLanternMesh = buildLanternSubmesh(mats, 0.72, geos, !localPlayer);
  chestLanternMesh.position.y = -0.065;
  chestLanternPivot.add(chestLanternMesh);
  spine.add(chestLanternPivot);

  // Backpack & holstered pickaxe (toggled cleanly by setBodycamMode)
  const backpack = new THREE.Group();
  backpack.position.set(0, 0.23, -0.235);
  spine.add(backpack);

  const packBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.29, 0.32, 0.16)), mats.leather);
  backpack.add(packBody);
  const packFlap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.305, 0.085, 0.175)), mats.leatherDark);
  packFlap.position.set(0, 0.135, -0.005);
  backpack.add(packFlap);
  for (const sx of [-0.085, 0.085]) {
    const strap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.31, 0.18)), mats.leatherDark);
    strap.position.set(sx, 0, -0.005);
    backpack.add(strap);
    const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.036, 0.022)), mats.brass);
    buckle.position.set(sx, 0.04, -0.095);
    backpack.add(buckle);
  }
  const bedrollMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.34, 14)), mats.bedroll);
  bedrollMesh.rotation.z = Math.PI / 2;
  bedrollMesh.position.set(0, -0.18, -0.02);
  backpack.add(bedrollMesh);

  const packLanternPivot = new THREE.Group();
  packLanternPivot.position.set(0.11, -0.22, -0.085);
  const packLantern = buildLanternSubmesh(mats, 1, geos, !localPlayer);
  packLantern.position.y = -0.09;
  packLanternPivot.add(packLantern);
  backpack.add(packLanternPivot);

  const holsteredPickaxe = buildPickaxeSubmesh(mats, geos);
  holsteredPickaxe.position.set(0.14, -0.06, -0.105);
  holsteredPickaxe.rotation.z = 0.56;
  holsteredPickaxe.rotation.y = Math.PI * 0.06;
  holsteredPickaxe.scale.setScalar(0.86);
  backpack.add(holsteredPickaxe);

  // Head & Miner Helmet (toggled cleanly by setBodycamMode)
  const head = new THREE.Group();
  head.position.set(0, 0.51, 0.015);
  spine.add(head);

  const helmBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.152, 0.164, 0.26, 16)), mats.helmet);
  helmBody.position.y = 0.145;
  helmBody.scale.set(1, 1, 1.04);
  head.add(helmBody);

  const helmDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.152, 16, 12)), mats.helmet);
  helmDome.position.y = 0.265;
  helmDome.scale.set(1, 0.62, 1.04);
  head.add(helmDome);

  const helmBrim = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.188, 0.194, 0.024, 18, 1, false, -Math.PI * 0.58, Math.PI * 1.16)),
    mats.helmet
  );
  helmBrim.position.set(0, 0.245, 0.022);
  helmBrim.rotation.x = 0.14;
  head.add(helmBrim);

  const helmCrest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.045, 0.25)), mats.iron);
  helmCrest.position.set(0, 0.34, -0.01);
  head.add(helmCrest);

  const visorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.205, 0.135, 0.055)), mats.respirator);
  visorFrame.position.set(0, 0.165, 0.148);
  head.add(visorFrame);

  const visorGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.172, 0.102, 0.036)), mats.visor);
  visorGlass.position.set(0, 0.165, 0.164);
  head.add(visorGlass);

  for (const fx of [-0.068, 0.068]) {
    const filterPod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.048, 0.056, 0.07, 14)), mats.respirator);
    filterPod.rotation.x = Math.PI / 2 - 0.15;
    filterPod.position.set(fx, 0.055, 0.165);
    head.add(filterPod);
    const filterCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.014, 12)), mats.iron);
    filterCap.rotation.x = Math.PI / 2 - 0.15;
    filterCap.position.set(fx, 0.05, 0.202);
    head.add(filterCap);
  }

  for (const side of [-1, 1]) {
    const earPod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.115, 0.11)), mats.helmet);
    earPod.position.set(side * 0.165, 0.165, -0.01);
    head.add(earPod);
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.17, 0.11, -0.01),
      new THREE.Vector3(side * 0.21, 0.06, -0.09),
      new THREE.Vector3(side * 0.14, 0, -0.15),
      new THREE.Vector3(side * 0.07, -0.03, -0.14),
    ]);
    head.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(hoseCurve, 12, 0.016, 8, false)), mats.respirator));
  }

  const headlampMount = new THREE.Group();
  headlampMount.position.set(-0.155, 0.295, 0.095);
  headlampMount.rotation.z = 0.14;
  const helmLampBracket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.022, 0.026)), mats.iron);
  helmLampBracket.position.set(0.025, 0, 0);
  headlampMount.add(helmLampBracket);
  const helmLamp = buildLanternSubmesh(mats, 0.85, geos, !localPlayer);
  helmLamp.position.set(-0.015, 0.02, 0.01);
  headlampMount.add(helmLamp);
  head.add(headlampMount);

  // Arms (sideSign +1 = anatomical Left / +X, -1 = anatomical Right / -X)
  const buildArm = (sideSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.278, 0.39, 0);
    spine.add(shoulder);

    shoulder.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 12, 10)), mats.tunic));
    const upperArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.076, 0.068, 0.25, 12)), mats.tunic);
    upperArm.position.y = -0.13;
    shoulder.add(upperArm);

    const forearm = new THREE.Group();
    forearm.position.set(0, -0.26, 0);
    shoulder.add(forearm);

    forearm.add(new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.067, 10, 8)), mats.tunic));
    const sleeve = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.072, 0.058, 0.23, 12)), mats.leather);
    sleeve.position.y = -0.12;
    forearm.add(sleeve);

    for (const sy of [-0.05, -0.12, -0.19]) {
      const strap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.022, 12)), mats.leatherDark);
      strap.position.y = sy;
      forearm.add(strap);
      const clasp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.02, 0.028, 0.024)), mats.brass);
      clasp.position.set(sideSign * 0.072, sy, 0.015);
      forearm.add(clasp);
    }

    const hand = new THREE.Group();
    hand.position.set(0, -0.245, 0);
    forearm.add(hand);

    const palm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.086, 0.095, 0.078)), mats.respirator);
    palm.position.y = -0.042;
    hand.add(palm);

    const fingers = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.078, 0.065, 0.064)), mats.respirator);
    fingers.position.set(-sideSign * 0.012, -0.098, 0.014);
    fingers.rotation.x = 0.22;
    hand.add(fingers);

    const thumb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.058, 0.036)), mats.respirator);
    thumb.position.set(-sideSign * 0.044, -0.045, 0.035);
    thumb.rotation.z = sideSign * 0.35;
    hand.add(thumb);

    const attach = new THREE.Group();
    attach.position.set(0, -0.065, 0.025);
    hand.add(attach);

    return { shoulder, forearm, hand, attach };
  };

  const armL = buildArm(1);
  const armR = buildArm(-1);

  // Gauze wrap band on Left Forearm (progressively revealed during 8s Medkit Stage 2-3)
  const forearmWrapMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.081, 0.074, 0.145, 14)),
    mats.bandage
  );
  forearmWrapMesh.position.set(0, -0.125, 0);
  forearmWrapMesh.visible = false;
  armL.forearm.add(forearmWrapMesh);

  // Small bandage roll held in Right Hand during Stage 2 of Medkit animation
  const bandageRollMesh = new THREE.Group();
  const rollBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.085, 12)), mats.bandage);
  rollBody.rotation.z = Math.PI / 2;
  const rollCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.088, 10)), mats.iron);
  rollCore.rotation.z = Math.PI / 2;
  bandageRollMesh.add(rollBody, rollCore);
  bandageRollMesh.position.set(0, -0.05, 0.045);
  bandageRollMesh.visible = false;
  armR.hand.add(bandageRollMesh);

  // Legs
  const buildLeg = (sideSign) => {
    const thigh = new THREE.Group();
    thigh.position.set(sideSign * 0.132, 0, 0);
    pelvis.add(thigh);

    const thighMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.105, 0.092, 0.41, 14)), mats.pants);
    thighMesh.position.y = -0.205;
    thigh.add(thighMesh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    thigh.add(knee);

    const kneePad = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 12, 10)), mats.leatherDark);
    kneePad.scale.set(0.95, 0.9, 1.05);
    kneePad.position.z = 0.015;
    knee.add(kneePad);

    const shinMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.088, 0.078, 0.24, 14)), mats.pants);
    shinMesh.position.y = -0.115;
    knee.add(shinMesh);

    const bootShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.092, 0.084, 0.21, 14)), mats.leather);
    bootShaft.position.y = -0.285;
    knee.add(bootShaft);

    for (const by of [-0.21, -0.275, -0.34]) {
      const bStrap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.096, 0.096, 0.022, 14)), mats.leatherDark);
      bStrap.position.y = by;
      knee.add(bStrap);
      const bClasp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.028, 0.026)), mats.brass);
      bClasp.position.set(sideSign * 0.092, by, 0.02);
      knee.add(bClasp);
    }

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.37, 0);
    knee.add(ankle);

    const footUpper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.155, 0.082, 0.255)), mats.leatherDark);
    footUpper.position.set(0, -0.05, 0.045);
    ankle.add(footUpper);

    const toeCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.082, 12, 10)), mats.leather);
    toeCap.scale.set(0.95, 0.62, 1.05);
    toeCap.position.set(0, -0.055, 0.145);
    ankle.add(toeCap);

    const sole = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.165, 0.032, 0.28)), mats.respirator);
    sole.position.set(0, -0.094, 0.052);
    ankle.add(sole);

    return { thigh, knee, ankle };
  };

  const legL = buildLeg(1);
  const legR = buildLeg(-1);

  root.traverse((o) => {
    if (o.isMesh && !o.material?.transparent) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  if (localPlayer) {
    root.traverse((o) => {
      o.userData.isLocalPlayer = true;
      if (o.isMesh) {
        o.frustumCulled = false;
      }
    });
  }

  let firstPersonMode = Boolean(localPlayer);
  let currentRightMesh = null;
  let currentLeftMesh = null;
  let currentRightKind = 'none';

  const setBodycamMode = (inFirstPerson) => {
    firstPersonMode = Boolean(inFirstPerson);
    const showFull = !firstPersonMode;

    head.visible = showFull;
    backpack.visible = showFull;
    chestCap.visible = showFull;
    capeFrontL.visible = showFull;
    capeFrontR.visible = showFull;
    capeBack.visible = showFull;
    collarRing.visible = showFull;
    mantleCollar.visible = showFull;
    chestBuckle.visible = showFull;
    strapA.visible = showFull;
    strapB.visible = showFull;
    chestLanternPivot.visible = showFull;

    if (firstPersonMode) {
      // Compact recessed torso in bodycam view so looking straight down frames legs & hands cleanly
      torsoMesh.scale.set(0.76, 0.9, 0.45);
      torsoMesh.position.set(0, 0.22, -0.075);
      mantleMesh.visible = true;
      mantleMesh.scale.set(0.76, 0.9, 0.45);
      mantleMesh.position.z = -0.075;
    } else {
      torsoMesh.scale.set(1.16, 1, 0.88);
      torsoMesh.position.set(0, 0.22, 0);
      mantleMesh.visible = true;
      mantleMesh.scale.set(1.16, 1, 0.88);
      mantleMesh.position.z = 0;
    }

    holsteredPickaxe.visible = !firstPersonMode && currentRightKind !== 'pickaxe';
  };

  const setBodycamCrouch = (mix = 0) => {
    if (!firstPersonMode) return;
    const c = clamp(mix, 0, 1);
    torsoMesh.scale.set(lerp(0.76, 0.62, c), lerp(0.9, 0.78, c), lerp(0.45, 0.2, c));
    torsoMesh.position.set(0, lerp(0.22, 0.16, c), lerp(-0.075, -0.18, c));
    mantleMesh.visible = c < 0.15;
    if (mantleMesh.visible) {
      mantleMesh.scale.set(lerp(0.76, 0.6, c), lerp(0.9, 0.76, c), lerp(0.45, 0.22, c));
      mantleMesh.position.z = lerp(-0.075, -0.16, c);
    }
  };

  setBodycamMode(Boolean(localPlayer));

  const setRightItemMesh = (mesh, kind = 'none', isMining = false) => {
    while (armR.attach.children.length > 0) {
      armR.attach.remove(armR.attach.children[0]);
    }
    currentRightMesh = mesh || null;
    currentRightKind = kind || 'none';
    if (mesh) {
      if (localPlayer) {
        mesh.traverse((o) => {
          o.userData.isLocalPlayer = true;
          if (o.isMesh) o.frustumCulled = false;
        });
      }
      armR.attach.add(mesh);
    }
    holsteredPickaxe.visible = !firstPersonMode && !isMining && kind !== 'pickaxe';
  };

  const setLeftItemMesh = (mesh) => {
    while (armL.attach.children.length > 0) {
      armL.attach.remove(armL.attach.children[0]);
    }
    currentLeftMesh = mesh || null;
    if (mesh) {
      if (localPlayer) {
        mesh.traverse((o) => {
          o.userData.isLocalPlayer = true;
          if (o.isMesh) o.frustumCulled = false;
        });
      }
      armL.attach.add(mesh);
    }
  };

  const applyPose = (pose) => {
    bodyPivot.position.set(pose.rootX, pose.rootY, pose.rootZ);
    pelvis.rotation.set(pose.pelvisPitch, pose.pelvisYaw, pose.pelvisRoll, 'YXZ');
    spine.rotation.set(pose.spinePitch, pose.spineYaw, pose.spineRoll, 'YXZ');
    head.rotation.set(pose.headPitch, pose.headYaw, pose.headRoll, 'YXZ');

    armL.shoulder.rotation.set(pose.armLPitch, pose.armLYaw, pose.armLRoll, 'XYZ');
    armL.forearm.rotation.set(pose.forearmLPitch, pose.forearmLYaw, 0, 'XYZ');
    armL.hand.rotation.set(pose.handLPitch, 0, 0, 'XYZ');

    armR.shoulder.rotation.set(pose.armRPitch, pose.armRYaw, pose.armRRoll, 'XYZ');
    armR.forearm.rotation.set(pose.forearmRPitch, pose.forearmRYaw, 0, 'XYZ');
    armR.hand.rotation.set(pose.handRPitch, 0, pose.handRRoll, 'XYZ');

    legL.thigh.rotation.set(pose.thighLPitch, 0, pose.thighLRoll, 'XYZ');
    legL.knee.rotation.set(pose.kneeLPitch, 0, 0, 'XYZ');
    legL.ankle.rotation.set(pose.ankleLPitch, 0, 0, 'XYZ');

    legR.thigh.rotation.set(pose.thighRPitch, 0, pose.thighRRoll, 'XYZ');
    legR.knee.rotation.set(pose.kneeRPitch, 0, 0, 'XYZ');
    legR.ankle.rotation.set(pose.ankleRPitch, 0, 0, 'XYZ');

    capeBack.rotation.x = pose.capeBackPitch;
    capeFrontL.rotation.x = pose.capeFrontLPitch;
    capeFrontR.rotation.x = pose.capeFrontRPitch;
    packLanternPivot.rotation.set(pose.lanternSwingX, 0, pose.lanternSwingZ);
    chestLanternPivot.rotation.set(pose.lanternSwingX * 0.45, 0, pose.lanternSwingZ * 0.45);
  };

  return {
    root,
    bodyPivot,
    pelvis,
    spine,
    head,
    backpack,
    armL: armL.shoulder,
    forearmL: armL.forearm,
    handL: armL.hand,
    leftAttach: armL.attach,
    armR: armR.shoulder,
    forearmR: armR.forearm,
    handR: armR.hand,
    rightAttach: armR.attach,
    thighL: legL.thigh,
    kneeL: legL.knee,
    ankleL: legL.ankle,
    thighR: legR.thigh,
    kneeR: legR.knee,
    ankleR: legR.ankle,
    capeBack,
    capeFrontL,
    capeFrontR,
    packLanternPivot,
    chestLanternPivot,
    holsteredPickaxe,
    forearmWrapMesh,
    bandageRollMesh,
    setBodycamMode,
    setBodycamCrouch,
    getRightItemMesh: () => currentRightMesh,
    getLeftItemMesh: () => currentLeftMesh,
    setRightItemMesh,
    setLeftItemMesh,
    applyPose,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.dispose();
      textures.dispose();
    },
  };
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const n = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return n * n * (3 - 2 * n);
}

function damp(a, b, lambda, dt) {
  return lerp(a, b, 1 - Math.exp(-lambda * Math.max(0, dt)));
}

export function createDefaultPose() {
  return {
    rootY: 0,
    rootZ: 0,
    rootX: 0,
    pelvisPitch: 0,
    pelvisYaw: 0,
    pelvisRoll: 0,
    spinePitch: 0,
    spineYaw: 0,
    spineRoll: 0,
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    armLPitch: 0.04,
    armLYaw: 0,
    armLRoll: 0.14,
    forearmLPitch: -0.18,
    forearmLYaw: 0,
    handLPitch: 0,
    armRPitch: 0.04,
    armRYaw: 0,
    armRRoll: -0.14,
    forearmRPitch: -0.18,
    forearmRYaw: 0,
    handRPitch: 0,
    handRRoll: 0,
    thighLPitch: 0,
    thighLRoll: 0.04,
    kneeLPitch: 0.05,
    ankleLPitch: -0.02,
    thighRPitch: 0,
    thighRRoll: -0.04,
    kneeRPitch: 0.05,
    ankleRPitch: -0.02,
    capeBackPitch: 0.06,
    capeFrontLPitch: -0.05,
    capeFrontRPitch: -0.05,
    lanternSwingX: 0,
    lanternSwingZ: 0,
    mineImpact: 0,
  };
}

function applyHeldArmOverlays(pose, anim, t, rightKind, leftKind, firstPerson = false) {
  if (anim === 'medkit' || anim === 'bandage') return;

  const isSwing = anim === 'mine';
  const sway = Math.sin(t * 2.1);

  if (!isSwing && rightKind && rightKind !== 'none') {
    const isHold = anim === 'hold' || firstPerson;
    const blend = isHold ? 1 : 0.85;

    if (rightKind === 'lantern') {
      pose.armRPitch = lerp(pose.armRPitch, -0.92 + sway * 0.03, blend);
      pose.armRRoll = lerp(pose.armRRoll, -0.16, blend);
      pose.armRYaw = lerp(pose.armRYaw, 0.16, blend);
      pose.forearmRPitch = lerp(pose.forearmRPitch, -0.94 - sway * 0.03, blend);
      pose.handRPitch = lerp(pose.handRPitch, 0.35, blend);
    } else if (rightKind === 'pickaxe' || rightKind === 'hammer' || rightKind === 'weapon') {
      pose.armRPitch = lerp(pose.armRPitch, -0.64 + sway * 0.025, blend);
      pose.armRRoll = lerp(pose.armRRoll, -0.2, blend);
      pose.armRYaw = lerp(pose.armRYaw, 0.16, blend);
      pose.forearmRPitch = lerp(pose.forearmRPitch, -0.96 - sway * 0.025, blend);
      pose.handRPitch = lerp(pose.handRPitch, -0.14, blend);
      pose.handRRoll = lerp(pose.handRRoll, -0.2, blend);
    } else if (rightKind === 'flashlight') {
      pose.armRPitch = lerp(pose.armRPitch, -0.86 + sway * 0.02, blend);
      pose.armRRoll = lerp(pose.armRRoll, -0.14, blend);
      pose.armRYaw = lerp(pose.armRYaw, 0.14, blend);
      pose.forearmRPitch = lerp(pose.forearmRPitch, -0.82 - sway * 0.015, blend);
      pose.handRPitch = lerp(pose.handRPitch, 0.16, blend);
    } else if (rightKind === 'compass') {
      pose.armRPitch = lerp(pose.armRPitch, -0.82 + sway * 0.018, blend);
      pose.armRRoll = lerp(pose.armRRoll, -0.1, blend);
      pose.armRYaw = lerp(pose.armRYaw, 0.28, blend);
      pose.forearmRPitch = lerp(pose.forearmRPitch, -1.06 - sway * 0.012, blend);
      pose.handRPitch = lerp(pose.handRPitch, -0.08, blend);
    } else if (rightKind === 'medkit' || rightKind === 'ore' || rightKind === 'oil_bottle' || rightKind === 'glowstick') {
      pose.armRPitch = lerp(pose.armRPitch, -0.74 + sway * 0.025, blend);
      pose.armRRoll = lerp(pose.armRRoll, -0.12, blend);
      pose.armRYaw = lerp(pose.armRYaw, 0.28, blend);
      pose.forearmRPitch = lerp(pose.forearmRPitch, -1.04 - sway * 0.02, blend);
      pose.handRPitch = lerp(pose.handRPitch, -0.16, blend);
    }
  }

  if (leftKind && leftKind !== 'none') {
    const blendL = firstPerson ? 0.96 : 0.88;
    if (leftKind === 'lantern') {
      pose.armLPitch = lerp(pose.armLPitch, -0.84 - sway * 0.03, blendL);
      pose.armLRoll = lerp(pose.armLRoll, 0.14, blendL);
      pose.armLYaw = lerp(pose.armLYaw, -0.16, blendL);
      pose.forearmLPitch = lerp(pose.forearmLPitch, -0.92 + sway * 0.025, blendL);
      pose.handLPitch = lerp(pose.handLPitch, 0.36, blendL);
    } else if (leftKind === 'flashlight') {
      pose.armLPitch = lerp(pose.armLPitch, -0.88 - sway * 0.02, blendL);
      pose.armLRoll = lerp(pose.armLRoll, 0.14, blendL);
      pose.armLYaw = lerp(pose.armLYaw, -0.12, blendL);
      pose.forearmLPitch = lerp(pose.forearmLPitch, -0.8 + sway * 0.015, blendL);
      pose.handLPitch = lerp(pose.handLPitch, 0.2, blendL);
    } else if (leftKind === 'compass') {
      pose.armLPitch = lerp(pose.armLPitch, -0.84 - sway * 0.018, blendL);
      pose.armLRoll = lerp(pose.armLRoll, 0.1, blendL);
      pose.armLYaw = lerp(pose.armLYaw, -0.28, blendL);
      pose.forearmLPitch = lerp(pose.forearmLPitch, -1.04 + sway * 0.012, blendL);
      pose.handLPitch = lerp(pose.handLPitch, -0.06, blendL);
    } else if (leftKind === 'glowstick') {
      pose.armLPitch = lerp(pose.armLPitch, -0.72 - sway * 0.02, blendL);
      pose.armLRoll = lerp(pose.armLRoll, 0.12, blendL);
      pose.armLYaw = lerp(pose.armLYaw, -0.2, blendL);
      pose.forearmLPitch = lerp(pose.forearmLPitch, -0.98, blendL);
      pose.handLPitch = lerp(pose.handLPitch, 0.12, blendL);
    } else if (leftKind === 'weapon_offhand') {
      if (isSwing) {
        pose.armLPitch = lerp(pose.armLPitch, -0.92, 0.85);
        pose.armLRoll = lerp(pose.armLRoll, 0.24, 0.85);
        pose.armLYaw = lerp(pose.armLYaw, -0.34, 0.85);
        pose.forearmLPitch = lerp(pose.forearmLPitch, -0.76, 0.85);
        pose.handLPitch = lerp(pose.handLPitch, 0.22, 0.85);
      } else {
        pose.armLPitch = lerp(pose.armLPitch, -0.62 - sway * 0.025, blendL);
        pose.armLRoll = lerp(pose.armLRoll, 0.2, blendL);
        pose.armLYaw = lerp(pose.armLYaw, -0.18, blendL);
        pose.forearmLPitch = lerp(pose.forearmLPitch, -0.94 + sway * 0.025, blendL);
        pose.handLPitch = lerp(pose.handLPitch, -0.14, blendL);
      }
    }
  }
}

export function getMedkitStageMetrics(elapsedSec, durationSec = 8.0) {
  const e = clamp(elapsedSec, 0, durationSec);
  const ratio = e / Math.max(0.1, durationSec);
  let stageIdx = 0;
  let stageLabel = 'Mở hộp sơ cứu...';
  let lidAngle = 0;
  let wrapProgress = 0;
  let showBandageRoll = false;
  let showMedkitInLeft = false;

  if (e < 1.8) {
    stageIdx = 0;
    stageLabel = 'Mở hộp sơ cứu...';
    lidAngle = -smoothstep(0.65, 1.55, e) * 1.48;
    showMedkitInLeft = true;
  } else if (e < 4.9) {
    stageIdx = 1;
    stageLabel = 'Quấn băng cầm máu...';
    lidAngle = -1.48;
    wrapProgress = clamp((e - 1.8) / 3.1, 0, 1);
    showBandageRoll = true;
    showMedkitInLeft = false;
  } else if (e < 7.0) {
    stageIdx = 2;
    stageLabel = 'Tiêm & ép gạc hồi máu...';
    lidAngle = -1.48;
    wrapProgress = 1;
    showBandageRoll = false;
    showMedkitInLeft = true;
  } else {
    stageIdx = 3;
    stageLabel = 'Đóng khóa & ổn định vết thương...';
    lidAngle = -1.48 * (1 - smoothstep(7.0, 7.75, e));
    wrapProgress = 1;
    showBandageRoll = false;
    showMedkitInLeft = true;
  }

  return {
    elapsed: e,
    duration: durationSec,
    ratio,
    stageIdx,
    stageLabel,
    lidAngle,
    wrapProgress,
    showBandageRoll,
    showMedkitInLeft,
  };
}

export function evaluateKopiPose(
  anim,
  t,
  {
    rightItem = 'none',
    leftItem = 'none',
    firstPerson = false,
    swingNorm = null,
    medkitElapsed = 0,
    bandageElapsed = 0,
    crouching = false,
    airborne = false,
    jumpVel = 0,
  } = {}
) {
  const n = createDefaultPose();

  switch (anim) {
    case 'idle': {
      const b = Math.sin(t * 1.8);
      const sway = Math.sin(t * 0.9);
      const look = Math.sin(t * 0.55) * 0.5 + Math.sin(t * 1.1) * 0.25;
      n.rootY = b * 0.008;
      n.pelvisRoll = sway * 0.02;
      n.pelvisYaw = sway * 0.03;
      n.spinePitch = 0.03 + b * 0.022;
      n.spineRoll = -sway * 0.015;
      n.headYaw = look * 0.18;
      n.headPitch = -0.02 - b * 0.018;
      n.headRoll = Math.sin(t * 0.7) * 0.03;
      n.armLPitch = 0.05 + b * 0.025;
      n.armLRoll = 0.16 + b * 0.015;
      n.forearmLPitch = -0.22 - b * 0.03;
      n.armRPitch = 0.04 - b * 0.025;
      n.armRRoll = -0.16 - b * 0.015;
      n.forearmRPitch = -0.22 - b * 0.03;
      n.thighLPitch = -0.03;
      n.thighRPitch = 0.03;
      n.kneeLPitch = 0.06;
      n.kneeRPitch = 0.06;
      n.ankleLPitch = -0.03;
      n.ankleRPitch = -0.03;
      n.capeBackPitch = 0.06 + b * 0.025;
      n.lanternSwingX = Math.sin(t * 2.1) * 0.04;
      n.lanternSwingZ = Math.cos(t * 1.6) * 0.05;
      break;
    }

    case 'hold': {
      const b = Math.sin(t * 2.0);
      n.rootY = b * 0.007;
      n.pelvisYaw = -0.06;
      n.spineYaw = 0.08;
      n.spinePitch = 0.02 + b * 0.02;
      n.headYaw = -0.04 + Math.sin(t * 0.8) * 0.06;
      n.headPitch = 0.04 - b * 0.015;
      n.armRPitch = -0.66 + b * 0.03;
      n.armRRoll = -0.18;
      n.armRYaw = 0.2;
      n.forearmRPitch = -0.92 - b * 0.03;
      n.armLPitch = 0.08;
      n.armLRoll = 0.18;
      n.forearmLPitch = -0.32;
      n.thighLPitch = -0.05;
      n.thighRPitch = 0.06;
      n.kneeLPitch = 0.1;
      n.kneeRPitch = 0.08;
      n.ankleLPitch = -0.05;
      n.ankleRPitch = -0.09;
      n.capeBackPitch = 0.08 + b * 0.02;
      n.lanternSwingX = Math.sin(t * 2.2) * 0.05;
      n.lanternSwingZ = Math.cos(t * 1.8) * 0.05;
      break;
    }

    case 'walk': {
      const s = t * 5.2;
      const sin = Math.sin(s);
      const cos = Math.cos(s);
      const dbl = Math.sin(s * 2);
      n.rootY = -0.02 + Math.abs(cos) * 0.035;
      n.rootX = cos * 0.025;
      n.pelvisYaw = sin * 0.08;
      n.pelvisRoll = -cos * 0.045;
      n.pelvisPitch = 0.04;
      n.spinePitch = 0.07 + dbl * 0.02;
      n.spineYaw = -sin * 0.12;
      n.spineRoll = cos * 0.03;
      n.headPitch = -0.05 - dbl * 0.015;
      n.headYaw = sin * 0.04;

      n.thighLPitch = -sin * 0.48 - 0.04;
      n.kneeLPitch = 0.12 + Math.max(0, cos) * 0.62 + Math.max(0, -sin) * 0.18;
      n.ankleLPitch = sin * 0.22 - Math.max(0, cos) * 0.18;

      n.thighRPitch = sin * 0.48 - 0.04;
      n.kneeRPitch = 0.12 + Math.max(0, -cos) * 0.62 + Math.max(0, sin) * 0.18;
      n.ankleRPitch = -sin * 0.22 - Math.max(0, -cos) * 0.18;

      n.armLPitch = sin * 0.42 + 0.04;
      n.armLRoll = 0.16;
      n.forearmLPitch = -0.28 - Math.max(0, -sin) * 0.28;
      n.armRPitch = -sin * 0.42 + 0.04;
      n.armRRoll = -0.16;
      n.forearmRPitch = -0.28 - Math.max(0, sin) * 0.28;

      n.capeBackPitch = 0.16 + Math.abs(sin) * 0.08;
      n.lanternSwingX = 0.12 + dbl * 0.09;
      n.lanternSwingZ = cos * 0.14;
      break;
    }

    case 'run': {
      const s = t * 9.2;
      const sin = Math.sin(s);
      const cos = Math.cos(s);
      const dbl = Math.sin(s * 2);
      n.rootY = -0.04 + Math.abs(cos) * 0.095;
      n.rootX = cos * 0.025;
      n.pelvisPitch = 0.14;
      n.pelvisYaw = sin * 0.14;
      n.pelvisRoll = -cos * 0.06;
      n.spinePitch = 0.24 + dbl * 0.03;
      n.spineYaw = -sin * 0.22;
      n.spineRoll = cos * 0.04;
      n.headPitch = -0.22;
      n.headYaw = sin * 0.08;

      n.thighLPitch = -sin * 0.88 - 0.12;
      n.kneeLPitch = 0.26 + Math.max(0, cos) * 1.15 + Math.max(0, -sin) * 0.25;
      n.ankleLPitch = sin * 0.3 - Math.max(0, cos) * 0.2;

      n.thighRPitch = sin * 0.88 - 0.12;
      n.kneeRPitch = 0.26 + Math.max(0, -cos) * 1.15 + Math.max(0, sin) * 0.25;
      n.ankleRPitch = -sin * 0.3 - Math.max(0, -cos) * 0.2;

      n.armLPitch = sin * 0.88 - 0.08;
      n.armLRoll = 0.22;
      n.forearmLPitch = -1.18 - Math.max(0, -sin) * 0.3;
      n.armRPitch = -sin * 0.88 - 0.08;
      n.armRRoll = -0.22;
      n.forearmRPitch = -1.18 - Math.max(0, sin) * 0.3;

      n.capeBackPitch = 0.56 + Math.abs(sin) * 0.18;
      n.lanternSwingX = 0.42 + dbl * 0.18;
      n.lanternSwingZ = cos * 0.24;
      break;
    }

    case 'mine': {
      const s = swingNorm !== null ? clamp(swingNorm, 0, 1) : ((t * 0.82) % 1 + 1) % 1;
      if (s < 0.32) {
        const k = smoothstep(0, 0.32, s);
        n.rootY = lerp(-0.02, -0.06, k);
        n.pelvisYaw = lerp(0.05, -0.22, k);
        n.spineYaw = lerp(0.05, -0.26, k);
        n.spinePitch = lerp(0.08, -0.14, k);
        n.headYaw = lerp(-0.04, 0.24, k);
        n.armRPitch = lerp(-0.7, -2.15, k);
        n.armRRoll = lerp(-0.18, -0.26, k);
        n.armRYaw = lerp(0.15, -0.14, k);
        n.forearmRPitch = lerp(-0.85, -0.58, k);
        n.handRPitch = lerp(-0.1, -0.35, k);
        n.armLPitch = lerp(-0.56, -1.1, k);
        n.armLRoll = lerp(0.14, -0.08, k);
        n.forearmLPitch = lerp(-0.75, -0.82, k);
      } else if (s < 0.55) {
        const k = (s - 0.32) / 0.23;
        const ease = k * k * (2 - k);
        n.rootY = lerp(-0.06, -0.14, ease);
        n.rootZ = lerp(0, 0.06, ease);
        n.pelvisYaw = lerp(-0.22, 0.16, ease);
        n.spineYaw = lerp(-0.26, 0.22, ease);
        n.spinePitch = lerp(-0.14, 0.36, ease);
        n.armRPitch = lerp(-2.15, -0.42, ease);
        n.armRRoll = lerp(-0.26, -0.06, ease);
        n.armRYaw = lerp(-0.14, 0.34, ease);
        n.forearmRPitch = lerp(-0.58, -0.32, ease);
        n.handRPitch = lerp(-0.35, 0.45, ease);
        n.armLPitch = lerp(-1.1, -0.52, ease);
        n.armLRoll = lerp(-0.08, 0.1, ease);
        n.forearmLPitch = lerp(-0.82, -0.68, ease);
        n.mineImpact = k > 0.72 ? (k - 0.72) / 0.28 : 0;
      } else {
        const k = smoothstep(0.55, 1, s);
        n.rootY = lerp(-0.14, -0.02, k);
        n.rootZ = lerp(0.06, 0, k);
        n.pelvisYaw = lerp(0.16, 0.05, k);
        n.spineYaw = lerp(0.22, 0.05, k);
        n.spinePitch = lerp(0.36, 0.06, k);
        n.armRPitch = lerp(-0.42, -0.68, k);
        n.armRRoll = lerp(-0.06, -0.18, k);
        n.armRYaw = lerp(0.34, 0.16, k);
        n.forearmRPitch = lerp(-0.32, -0.92, k);
        n.handRPitch = lerp(0.45, -0.12, k);
        n.armLPitch = lerp(-0.52, -0.62, k);
        n.forearmLPitch = lerp(-0.68, -0.82, k);
        n.mineImpact = k < 0.2 ? 1 - k / 0.2 : 0;
      }
      n.thighLPitch = -0.22;
      n.kneeLPitch = 0.28;
      n.thighRPitch = 0.18;
      n.kneeRPitch = 0.16;
      break;
    }

    case 'medkit': {
      const m = getMedkitStageMetrics(medkitElapsed, 8.0);
      const e = m.elapsed;
      const b = Math.sin(e * 2.6);
      n.rootY = -0.02 + b * 0.006;
      n.spinePitch = 0.06 + b * 0.015;
      n.thighLPitch = -0.08;
      n.kneeLPitch = 0.16;
      n.thighRPitch = 0.08;
      n.kneeRPitch = 0.12;

      if (e < 1.8) {
        // Phase 1: Lift medkit into chest view & crack open lid latches
        const raise = smoothstep(0, 0.55, e);
        const pop = Math.sin(smoothstep(0.75, 1.55, e) * Math.PI) * 0.16;
        n.armLPitch = lerp(0.04, -0.78, raise);
        n.armLYaw = lerp(0, -0.44, raise);
        n.armLRoll = lerp(0.14, 0.06, raise);
        n.forearmLPitch = lerp(-0.2, -1.08, raise);
        n.forearmLYaw = lerp(0, 0.28, raise);

        n.armRPitch = lerp(0.04, -0.86 - pop, raise);
        n.armRYaw = lerp(0, 0.42, raise);
        n.armRRoll = lerp(-0.14, -0.06, raise);
        n.forearmRPitch = lerp(-0.2, -1.04 - pop * 0.6, raise);
        n.forearmRYaw = lerp(0, -0.2, raise);
        n.handRPitch = lerp(0, -0.25 - pop, raise);
      } else if (e < 4.9) {
        // Phase 2: Hold injured left forearm horizontally across chest & wrap white bandage circularly
        const enter = smoothstep(1.8, 2.25, e);
        const wrapPhase = (e - 1.8) * 4.9; // ~2.4 full wrapping turns visible in front of bodycam
        const orbY = Math.sin(wrapPhase);
        const orbZ = Math.cos(wrapPhase);

        n.armLPitch = lerp(-0.78, -0.88, enter);
        n.armLYaw = lerp(-0.44, -0.68, enter);
        n.armLRoll = lerp(0.06, -0.04, enter);
        n.forearmLPitch = lerp(-1.08, -1.16, enter);
        n.forearmLYaw = lerp(0.28, 0.46, enter);
        n.handLPitch = 0.18;

        n.armRPitch = -0.84 + orbY * 0.14;
        n.armRYaw = 0.52 + orbZ * 0.18;
        n.armRRoll = -0.04 + orbZ * 0.08;
        n.forearmRPitch = -1.08 - orbY * 0.22;
        n.forearmRYaw = -0.28 + orbZ * 0.15;
        n.handRPitch = -0.15 + orbY * 0.3;
        n.handRRoll = orbZ * 0.42;
      } else if (e < 7.0) {
        // Phase 3: Press healing patch & injector firmly onto left forearm & chest
        const pressWave = Math.sin(smoothstep(5.1, 6.7, e) * Math.PI * 2);
        const pressIn = Math.max(0, pressWave) * 0.18;
        n.armLPitch = -0.86;
        n.armLYaw = -0.62;
        n.forearmLPitch = -1.12;
        n.forearmLYaw = 0.36;

        n.armRPitch = -0.92 - pressIn * 0.5;
        n.armRYaw = 0.48 + pressIn * 0.35;
        n.armRRoll = -0.08;
        n.forearmRPitch = -1.18 - pressIn;
        n.forearmRYaw = -0.22;
        n.handRPitch = -0.32;
        n.spinePitch += pressIn * 0.18;
      } else {
        // Phase 4: Close lid latch and lower arms back to ready stance
        const settle = smoothstep(7.0, 8.0, e);
        n.armLPitch = lerp(-0.86, -0.42, settle);
        n.armLYaw = lerp(-0.62, -0.14, settle);
        n.forearmLPitch = lerp(-1.12, -0.78, settle);
        n.forearmLYaw = lerp(0.36, 0, settle);

        n.armRPitch = lerp(-0.92, -0.64, settle);
        n.armRYaw = lerp(0.48, 0.16, settle);
        n.forearmRPitch = lerp(-1.18, -0.96, settle);
        n.forearmRYaw = lerp(-0.22, 0, settle);
        n.handRPitch = lerp(-0.32, -0.14, settle);
      }
      break;
    }

    case 'bandage': {
      const dur = 1.5;
      const e = clamp(bandageElapsed, 0, dur);
      const enter = smoothstep(0, 0.22, e);
      const exit = smoothstep(dur - 0.22, dur, e);
      const wrapPhase = e * 7.2;
      const orbY = Math.sin(wrapPhase);
      const orbZ = Math.cos(wrapPhase);

      n.rootY = -0.015 + Math.sin(e * 4.5) * 0.005;
      n.spinePitch = 0.05;
      n.armLPitch = lerp(-0.35, -0.88, enter) * (1 - exit * 0.45);
      n.armLYaw = lerp(-0.15, -0.68, enter);
      n.armLRoll = lerp(0.12, -0.04, enter);
      n.forearmLPitch = lerp(-0.6, -1.16, enter);
      n.forearmLYaw = lerp(0.1, 0.46, enter);
      n.handLPitch = 0.16;

      n.armRPitch = (-0.84 + orbY * 0.15) * (1 - exit * 0.35);
      n.armRYaw = 0.52 + orbZ * 0.2;
      n.armRRoll = -0.04 + orbZ * 0.09;
      n.forearmRPitch = -1.06 - orbY * 0.24;
      n.forearmRYaw = -0.28 + orbZ * 0.16;
      n.handRPitch = -0.14 + orbY * 0.32;
      n.handRRoll = orbZ * 0.45;
      break;
    }

    default:
      break;
  }

  if (crouching && anim !== 'medkit' && anim !== 'bandage') {
    n.rootY -= firstPerson ? 0.3 : 0.34;
    n.pelvisPitch += firstPerson ? 0.05 : 0.16;
    n.spinePitch += firstPerson ? 0.04 : 0.18;
    n.headPitch -= firstPerson ? 0.08 : 0.22;
    n.thighLPitch = n.thighLPitch * 0.55 - 0.72;
    n.kneeLPitch = n.kneeLPitch * 0.45 + 1.24;
    n.ankleLPitch = -0.46;
    n.thighRPitch = n.thighRPitch * 0.55 - 0.62;
    n.kneeRPitch = n.kneeRPitch * 0.45 + 1.16;
    n.ankleRPitch = -0.46;
  }

  if (airborne) {
    const tuck = clamp(0.45 - jumpVel * 0.04, 0.15, 0.75);
    n.rootY += 0.04;
    n.spinePitch += clamp(-jumpVel * 0.025, -0.14, 0.18);
    n.thighLPitch = -0.58 * tuck - 0.18;
    n.kneeLPitch = 0.85 * tuck + 0.22;
    n.thighRPitch = -0.22 * tuck + 0.12;
    n.kneeRPitch = 0.58 * tuck + 0.14;
    n.armLRoll += 0.16;
    n.armRRoll -= 0.16;
    n.capeBackPitch += 0.32;
  }

  applyHeldArmOverlays(n, anim, t, rightItem, leftItem, firstPerson);
  n.capeFrontLPitch = Math.min(-0.04, n.thighLPitch * 0.7 - 0.06);
  n.capeFrontRPitch = Math.min(-0.04, n.thighRPitch * 0.7 - 0.06);
  return n;
}

// Angles the upper torso & shoulders subtly with FPS pitch so hands & held tools stay inside chest-bodycam frame
export function applyFirstPersonLookPitch(pose, lookPitch, hasRightItem, hasLeftItem, isMedkit = false) {
  const p = clamp(lookPitch || 0, -1.25, 1.25);
  pose.spinePitch += -p * 0.1;
  if (isMedkit) {
    pose.armRPitch += -p * 0.44;
    pose.armLPitch += -p * 0.44;
    return;
  }
  if (hasRightItem) {
    pose.armRPitch += -p * 0.52;
  }
  if (hasLeftItem) {
    pose.armLPitch += -p * 0.46;
  }
}

export function dampPose(currentPose, targetPose, lambda, dt) {
  const keys = Object.keys(currentPose);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k === 'mineImpact') {
      currentPose[k] = targetPose[k];
    } else {
      currentPose[k] = damp(currentPose[k], targetPose[k], lambda, dt);
    }
  }
}

// Articulated 3D Physics Ragdoll solver with world-space momentum, wall slide, ground bounce,
// anatomical joint limits & natural two-phase collapse (supports both death & 2s stun knockback)
export function createRagdollState(cause = 'burn', opts = {}) {
  const dirX = Number.isFinite(opts.knockX) ? opts.knockX : 0;
  const dirZ = Number.isFinite(opts.knockZ) ? opts.knockZ : 0;
  const knockSpeed = Number.isFinite(opts.knockSpeed) ? opts.knockSpeed : (cause === 'screamer' ? 13.8 : 1.4);
  const fallSign = typeof opts.fallSign === 'number'
    ? opts.fallSign
    : (cause === 'screamer' || cause === 'screamer_finisher' ? -1 : (Math.random() < 0.65 ? -1 : 1));
  const sideSign = Math.random() < 0.5 ? -1 : 1;

  // Compute initial upward pop + backward fling velocity
  const baseUp = cause === 'screamer' ? 4.25 : cause === 'screamer_finisher' ? 2.1 : 1.1;

  const targets = {
    pelvisPitch: fallSign * (Math.PI * 0.48 + (Math.random() - 0.5) * 0.08),
    pelvisRoll: sideSign * (0.24 + Math.random() * 0.28),
    pelvisYaw: sideSign * (0.28 + Math.random() * 0.36),
    spinePitch: fallSign * (0.24 + Math.random() * 0.14),
    spineYaw: -sideSign * (0.2 + Math.random() * 0.18),
    spineRoll: sideSign * (0.14 + Math.random() * 0.14),
    headPitch: fallSign * (0.34 + Math.random() * 0.12),
    headYaw: sideSign * (0.38 + Math.random() * 0.22),
    headRoll: -sideSign * (0.22 + Math.random() * 0.14),
    armLPitch: fallSign < 0 ? -0.62 - Math.random() * 0.55 : -0.42 - Math.random() * 0.4,
    armLYaw: 0.28 + Math.random() * 0.35,
    armLRoll: 0.84 + Math.random() * 0.42,
    forearmLPitch: -0.42 - Math.random() * 0.45,
    armRPitch: fallSign < 0 ? -0.48 - Math.random() * 0.6 : -0.35 - Math.random() * 0.45,
    armRYaw: -0.28 - Math.random() * 0.35,
    armRRoll: -0.88 - Math.random() * 0.4,
    forearmRPitch: -0.38 - Math.random() * 0.45,
    thighLPitch: fallSign < 0 ? -0.36 - Math.random() * 0.24 : 0.12 + Math.random() * 0.18,
    thighLRoll: 0.2 + Math.random() * 0.18,
    kneeLPitch: 0.44 + Math.random() * 0.52,
    ankleLPitch: 0.18 + Math.random() * 0.25,
    thighRPitch: fallSign < 0 ? -0.18 - Math.random() * 0.28 : 0.18 + Math.random() * 0.18,
    thighRRoll: -0.22 - Math.random() * 0.16,
    kneeRPitch: 0.52 + Math.random() * 0.55,
    ankleRPitch: 0.15 + Math.random() * 0.25,
    capeBackPitch: fallSign < 0 ? 0.1 : 0.78,
  };

  const limits = {
    pelvisPitch: [-1.72, 1.72],
    pelvisRoll: [-0.95, 0.95],
    spinePitch: [-0.65, 0.75],
    headPitch: [-0.75, 0.75],
    armLPitch: [-2.4, 1.1],
    armRPitch: [-2.4, 1.1],
    armLRoll: [-0.2, 1.55],
    armRRoll: [-1.55, 0.2],
    forearmLPitch: [-2.15, -0.05],
    forearmRPitch: [-2.15, -0.05],
    thighLPitch: [-1.25, 0.85],
    thighRPitch: [-1.25, 0.85],
    kneeLPitch: [0.05, 1.85],
    kneeRPitch: [0.05, 1.85],
  };

  return {
    cause,
    age: 0,
    vx: dirX * knockSpeed,
    vy: baseUp,
    vz: dirZ * knockSpeed,
    isGrounded: false,
    bounces: 0,
    settled: false,
    fallSign,
    sideSign,
    targets,
    limits,
    vels: {
      pelvisPitch: fallSign * (5.2 + Math.random() * 1.4),
      pelvisRoll: sideSign * 2.8,
      spinePitch: fallSign * 3.4,
      headPitch: -fallSign * 2.2, // Head whips back slightly on initial impact before dropping
      armLPitch: -3.2,
      armRPitch: -2.8,
      armLRoll: 4.1,
      armRRoll: -4.1,
      kneeLPitch: 3.6,
      kneeRPitch: 4.1,
    },
  };
}

const _ragPartWorldTmp = new THREE.Vector3();

export function stepRagdollState(ragState, pose, dt, worldPos = null, world = null, rig = null) {
  if (!ragState || !pose) return;
  const hDt = Math.min(0.035, Math.max(0.001, dt));
  ragState.age += hDt;

  // 1. World-space ballistic XZ slide + wall bounce + sloped surface contact
  if (worldPos && world) {
    const curSurfaceY = world.getSurfaceGroundY
      ? world.getSurfaceGroundY(worldPos.x, worldPos.z, worldPos.y + 0.25)
      : world.getGroundY(worldPos.x, worldPos.z);
    const curSpeed = Math.hypot(ragState.vx, ragState.vz);
    if (curSpeed > 0.015) {
      const totalMove = curSpeed * hDt;
      const subSteps = Math.max(1, Math.min(8, Math.ceil(totalMove / 0.18)));
      const subDt = hDt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        const subSurfaceY = world.getSurfaceGroundY
          ? world.getSurfaceGroundY(worldPos.x, worldPos.z, worldPos.y + 0.35)
          : world.getGroundY(worldPos.x, worldPos.z);
        const nextX = worldPos.x + ragState.vx * subDt;
        const nextZ = worldPos.z + ragState.vz * subDt;
        const resolved = world.resolveCollision(nextX, nextZ, 0.46, Math.max(subSurfaceY, worldPos.y));
        if (Math.abs(resolved.x - nextX) > 0.006) {
          ragState.vx *= -0.32;
          ragState.vels.spinePitch = (ragState.vels.spinePitch || 0) + ragState.fallSign * 1.1;
        }
        if (Math.abs(resolved.z - nextZ) > 0.006) {
          ragState.vz *= -0.32;
          ragState.vels.spinePitch = (ragState.vels.spinePitch || 0) + ragState.fallSign * 1.1;
        }
        worldPos.x = resolved.x;
        worldPos.z = resolved.z;
      }

      const groundFriction = ragState.cause === 'screamer' ? -5.4 : -7.4;
      const drag = Math.exp((ragState.isGrounded ? groundFriction : -1.45) * hDt);
      ragState.vx *= drag;
      ragState.vz *= drag;
      if (Math.hypot(ragState.vx, ragState.vz) < 0.04) {
        ragState.vx = 0;
        ragState.vz = 0;
      }
    }

    // Continuous cave SDF pushout so limbs & pelvis never sink into rock walls
    const wallPush = world.getCaveWallPushout?.(worldPos.x, worldPos.z, 0.48);
    if (wallPush) {
      worldPos.x += wallPush.nx * wallPush.pen;
      worldPos.z += wallPush.nz * wallPush.pen;
      const vn = ragState.vx * wallPush.nx + ragState.vz * wallPush.nz;
      if (vn < 0) {
        ragState.vx -= 1.3 * vn * wallPush.nx;
        ragState.vz -= 1.3 * vn * wallPush.nz;
      }
    }

    const groundY = world.getSurfaceGroundY
      ? world.getSurfaceGroundY(worldPos.x, worldPos.z, worldPos.y + 0.45)
      : world.getGroundY(worldPos.x, worldPos.z);
    ragState.vy -= 18.0 * hDt;
    worldPos.y += ragState.vy * hDt;
    if (worldPos.y <= groundY) {
      worldPos.y = groundY;
      if (ragState.vy < -2.2 && ragState.bounces < 2) {
        ragState.vy = Math.abs(ragState.vy) * 0.28;
        ragState.bounces += 1;
        ragState.isGrounded = false;
        // Ground-slam limb rebound ripple
        ragState.vels.armLRoll = (ragState.vels.armLRoll || 0) + 1.8;
        ragState.vels.armRRoll = (ragState.vels.armRRoll || 0) - 1.8;
        ragState.vels.headPitch = (ragState.vels.headPitch || 0) + ragState.fallSign * 1.5;
      } else {
        ragState.vy = 0;
        ragState.isGrounded = true;
      }
    } else {
      ragState.isGrounded = false;
    }

    // Smoothly lower pelvis toward rock contact plane once drop settles
    const desiredRootY = ragState.isGrounded ? -0.72 : -0.45;
    pose.rootY = damp(pose.rootY, desiredRootY, ragState.isGrounded ? 16 : 5, hDt);
  } else {
    // Legacy fallback vertical drop if no world passed
    const floorRootY = -0.74;
    if (!ragState.settled) {
      ragState.vy -= 16.5 * hDt;
      pose.rootY += ragState.vy * hDt;
      if (pose.rootY <= floorRootY) {
        pose.rootY = floorRootY;
        if (ragState.bounces < 2 && Math.abs(ragState.vy) > 1.8) {
          ragState.vy = Math.abs(ragState.vy) * 0.25;
          ragState.bounces += 1;
        } else {
          ragState.vy = 0;
          if (ragState.age > 0.9) ragState.settled = true;
        }
      }
    }
  }

  // 2. Articulated damped spring collapse with anatomical joint limits
  const stiffness = ragState.age < 0.26 ? 13.5 : ragState.age < 0.75 ? 9.2 : 6.4;
  const damping = ragState.age < 0.35 ? 4.2 : 6.1;
  for (const [k, targetVal] of Object.entries(ragState.targets)) {
    const cur = pose[k] ?? 0;
    const prevVel = ragState.vels[k] ?? 0;
    const accel = (targetVal - cur) * stiffness - prevVel * damping;
    let nextVel = prevVel + accel * hDt;
    let nextVal = cur + nextVel * hDt;
    const lim = ragState.limits?.[k];
    if (lim) {
      if (nextVal < lim[0]) {
        nextVal = lim[0];
        if (nextVel < 0) nextVel *= -0.25;
      } else if (nextVal > lim[1]) {
        nextVal = lim[1];
        if (nextVel > 0) nextVel *= -0.25;
      }
    }
    ragState.vels[k] = nextVel;
    pose[k] = nextVal;
  }

  // 3. Multi-Part Ground & Wall Raycast Clearance (Head, Chest, Hands, Knees, Feet) -> zero mesh clipping
  if (worldPos && world && rig) {
    rig.root.position.copy(worldPos);
    rig.applyPose(pose);
    rig.root.updateMatrixWorld(true);

    const samplePartFloor = (node, pad) => {
      if (!node) return 0;
      node.getWorldPosition(_ragPartWorldTmp);
      const wall = world.getCaveWallPushout?.(_ragPartWorldTmp.x, _ragPartWorldTmp.z, pad + 0.08);
      if (wall) {
        worldPos.x += wall.nx * wall.pen * 0.45;
        worldPos.z += wall.nz * wall.pen * 0.45;
      }
      const floorY = world.getSurfaceGroundY
        ? world.getSurfaceGroundY(_ragPartWorldTmp.x, _ragPartWorldTmp.z, worldPos.y + 0.55)
        : world.getGroundY(_ragPartWorldTmp.x, _ragPartWorldTmp.z);
      return floorY + pad - _ragPartWorldTmp.y;
    };

    const headPen = samplePartFloor(rig.head, 0.16);
    const chestPen = samplePartFloor(rig.spine, 0.17);
    const handLPen = samplePartFloor(rig.handL, 0.11);
    const handRPen = samplePartFloor(rig.handR, 0.11);
    const kneeLPen = samplePartFloor(rig.kneeL, 0.11);
    const kneeRPen = samplePartFloor(rig.kneeR, 0.11);
    const footLPen = samplePartFloor(rig.ankleL, 0.11);
    const footRPen = samplePartFloor(rig.ankleR, 0.11);

    const torsoPen = Math.max(0, headPen, chestPen);
    if (torsoPen > 0.002) {
      const lift = Math.min(0.45, torsoPen);
      pose.rootY = clamp(pose.rootY + lift, -0.78, 0.25);
      if (headPen > 0.01) {
        pose.headPitch = clamp(pose.headPitch - ragState.fallSign * headPen * 0.9, -0.75, 0.75);
        ragState.vels.headPitch = (ragState.vels.headPitch || 0) * 0.4;
      }
      if (chestPen > 0.01) {
        pose.spinePitch = clamp(pose.spinePitch - ragState.fallSign * chestPen * 0.75, -0.65, 0.75);
        ragState.vels.spinePitch = (ragState.vels.spinePitch || 0) * 0.4;
      }
    }

    if (handLPen > 0.005) {
      pose.armLPitch = clamp(pose.armLPitch - handLPen * 1.6, -2.4, 1.1);
      pose.armLRoll = clamp(pose.armLRoll + handLPen * 0.9, -0.2, 1.55);
      ragState.vels.armLPitch = (ragState.vels.armLPitch || 0) * 0.3;
    }
    if (handRPen > 0.005) {
      pose.armRPitch = clamp(pose.armRPitch - handRPen * 1.6, -2.4, 1.1);
      pose.armRRoll = clamp(pose.armRRoll - handRPen * 0.9, -1.55, 0.2);
      ragState.vels.armRPitch = (ragState.vels.armRPitch || 0) * 0.3;
    }

    const legLPen = Math.max(0, kneeLPen, footLPen);
    if (legLPen > 0.005) {
      pose.thighLPitch = clamp(pose.thighLPitch - legLPen * 1.35, -1.25, 0.85);
      pose.kneeLPitch = clamp(pose.kneeLPitch + legLPen * 0.65, 0.05, 1.85);
      ragState.vels.thighLPitch = (ragState.vels.thighLPitch || 0) * 0.35;
    }
    const legRPen = Math.max(0, kneeRPen, footRPen);
    if (legRPen > 0.005) {
      pose.thighRPitch = clamp(pose.thighRPitch - legRPen * 1.35, -1.25, 0.85);
      pose.kneeRPitch = clamp(pose.kneeRPitch + legRPen * 0.65, 0.05, 1.85);
      ragState.vels.thighRPitch = (ragState.vels.thighRPitch || 0) * 0.35;
    }

    const postPush = world.getCaveWallPushout?.(worldPos.x, worldPos.z, 0.46);
    if (postPush) {
      worldPos.x += postPush.nx * postPush.pen;
      worldPos.z += postPush.nz * postPush.pen;
    }
    const postGroundY = world.getSurfaceGroundY
      ? world.getSurfaceGroundY(worldPos.x, worldPos.z, worldPos.y + 0.45)
      : world.getGroundY(worldPos.x, worldPos.z);
    if (worldPos.y < postGroundY) {
      worldPos.y = postGroundY;
    }

    const postPush = world.getCaveWallPushout?.(worldPos.x, worldPos.z, 0.46);
    if (postPush) {
      worldPos.x += postPush.nx * postPush.pen;
      worldPos.z += postPush.nz * postPush.pen;
    }
    const postGroundY = world.getSurfaceGroundY
      ? world.getSurfaceGroundY(worldPos.x, worldPos.z, worldPos.y + 0.45)
      : world.getGroundY(worldPos.x, worldPos.z);
    if (worldPos.y < postGroundY) {
      worldPos.y = postGroundY;
    }

    rig.root.position.copy(worldPos);
    rig.applyPose(pose);
  }
}

// Multi-joint 3D Polygon Flame, Ember & Smoke System bound to Kopi Miner bones
export function createBodyFireSystem(rig) {
  const flameGeo = new THREE.OctahedronGeometry(0.085, 0);
  const emberGeo = new THREE.OctahedronGeometry(0.028, 0);
  const smokeGeo = new THREE.DodecahedronGeometry(0.095, 0);

  const slots = [
    { node: rig.spine, offset: new THREE.Vector3(0, 0.16, 0.09), scale: 1.05, fpVisible: true },
    { node: rig.armL, offset: new THREE.Vector3(0, -0.10, 0.02), scale: 0.78, fpVisible: true },
    { node: rig.forearmL, offset: new THREE.Vector3(0, -0.14, 0.03), scale: 0.72, fpVisible: true },
    { node: rig.armR, offset: new THREE.Vector3(0, -0.10, 0.02), scale: 0.78, fpVisible: true },
    { node: rig.forearmR, offset: new THREE.Vector3(0, -0.14, 0.03), scale: 0.72, fpVisible: true },
    { node: rig.thighL, offset: new THREE.Vector3(0, -0.18, 0.02), scale: 0.85, fpVisible: true },
    { node: rig.thighR, offset: new THREE.Vector3(0, -0.18, 0.02), scale: 0.85, fpVisible: true },
    { node: rig.head, offset: new THREE.Vector3(0, 0.18, 0), scale: 0.9, fpVisible: false },
  ];

  const particles = [];
  const palette = ['#FEF08A', '#FB923C', '#EF4444'];

  const fireLight = new THREE.PointLight('#FF6B1A', 0, 12.5, 1.2);
  fireLight.position.set(0, 1.15, 0.2);
  fireLight.visible = false;
  rig.root.add(fireLight);

  for (let si = 0; si < slots.length; si++) {
    const slot = slots[si];
    if (!slot.node) continue;

    for (let k = 0; k < 3; k++) {
      const col = palette[(si + k) % palette.length];
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(flameGeo, mat);
      mesh.frustumCulled = false;
      mesh.userData.isLocalPlayer = true;
      mesh.visible = false;
      slot.node.add(mesh);
      particles.push({
        kind: 'flame',
        mesh,
        mat,
        slot,
        phase: Math.random() * Math.PI * 2,
        life: Math.random(),
        speed: 1.8 + Math.random() * 1.1,
        jitterX: (Math.random() - 0.5) * 0.11,
        jitterZ: (Math.random() - 0.5) * 0.11,
      });
    }

    const eMat = new THREE.MeshBasicMaterial({
      color: '#FDE047',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const ember = new THREE.Mesh(emberGeo, eMat);
    ember.frustumCulled = false;
    ember.userData.isLocalPlayer = true;
    ember.visible = false;
    slot.node.add(ember);
    particles.push({
      kind: 'ember',
      mesh: ember,
      mat: eMat,
      slot,
      phase: Math.random() * Math.PI * 2,
      life: Math.random(),
      speed: 1.4 + Math.random() * 1.2,
      jitterX: (Math.random() - 0.5) * 0.14,
      jitterZ: (Math.random() - 0.5) * 0.14,
    });

    const sMat = new THREE.MeshBasicMaterial({
      color: '#1F1614',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const smoke = new THREE.Mesh(smokeGeo, sMat);
    smoke.frustumCulled = false;
    smoke.userData.isLocalPlayer = true;
    smoke.visible = false;
    slot.node.add(smoke);
    particles.push({
      kind: 'smoke',
      mesh: smoke,
      mat: sMat,
      slot,
      phase: Math.random() * Math.PI * 2,
      life: Math.random(),
      speed: 0.95 + Math.random() * 0.45,
      jitterX: (Math.random() - 0.5) * 0.12,
      jitterZ: (Math.random() - 0.5) * 0.12,
    });
  }

  let intensity = 0;

  const update = (dt, elapsed, burnRemaining, inFirstPerson = true) => {
    const targetIntensity = burnRemaining > 0 ? Math.min(1, burnRemaining > 1.2 ? 1.0 : burnRemaining / 1.2) : 0;
    intensity = damp(intensity, targetIntensity, targetIntensity > 0 ? 14 : 6, dt);
    const active = intensity > 0.02;

    if (!active) {
      fireLight.visible = false;
      fireLight.intensity = 0;
      for (let i = 0; i < particles.length; i++) {
        particles[i].mesh.visible = false;
      }
      return;
    }

    const flicker = 0.85 + Math.sin(elapsed * 22) * 0.15 + Math.cos(elapsed * 37) * 0.1;
    fireLight.visible = true;
    fireLight.intensity = 7.8 * intensity * flicker;
    fireLight.position.y = inFirstPerson ? 1.15 : 0.42;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (inFirstPerson && !p.slot.fpVisible) {
        p.mesh.visible = false;
        continue;
      }
      p.life = (p.life + dt * p.speed) % 1;
      const t = p.life;
      p.mesh.visible = true;

      if (p.kind === 'flame') {
        const rise = t * 0.28 * p.slot.scale;
        const swayX = Math.sin(elapsed * 14 + p.phase + t * 4) * 0.035;
        const swayZ = Math.cos(elapsed * 12 + p.phase) * 0.035;
        p.mesh.position.set(
          p.slot.offset.x + p.jitterX + swayX,
          p.slot.offset.y + rise,
          p.slot.offset.z + p.jitterZ + swayZ
        );
        const s = p.slot.scale * intensity * (1 - t * 0.65) * (0.88 + Math.sin(elapsed * 24 + p.phase) * 0.22);
        p.mesh.scale.set(s * 0.85, s * 1.65, s * 0.85);
        p.mesh.rotation.set(elapsed * 3 + p.phase, elapsed * 5, 0);
        p.mat.opacity = 0.85 * intensity * (1 - t * 0.85);
      } else if (p.kind === 'ember') {
        const rise = t * 0.56 * p.slot.scale;
        p.mesh.position.set(
          p.slot.offset.x + p.jitterX + Math.sin(elapsed * 9 + p.phase + t * 5) * 0.08,
          p.slot.offset.y + rise,
          p.slot.offset.z + p.jitterZ + Math.cos(elapsed * 8 + p.phase) * 0.08
        );
        const s = p.slot.scale * intensity * (1 - t * 0.55);
        p.mesh.scale.setScalar(Math.max(0.15, s));
        p.mat.opacity = 0.92 * intensity * (1 - t);
      } else {
        const rise = 0.12 + t * 0.62 * p.slot.scale;
        p.mesh.position.set(
          p.slot.offset.x + p.jitterX + Math.sin(elapsed * 4 + p.phase) * 0.09,
          p.slot.offset.y + rise,
          p.slot.offset.z + p.jitterZ + Math.cos(elapsed * 3.5 + p.phase) * 0.09
        );
        const s = p.slot.scale * intensity * (0.55 + t * 1.15);
        p.mesh.scale.setScalar(s);
        p.mesh.rotation.y = elapsed * 1.5 + p.phase;
        p.mat.opacity = 0.42 * intensity * Math.sin(t * Math.PI);
      }
    }
  };

  return {
    update,
    dispose: () => {
      flameGeo.dispose();
      emberGeo.dispose();
      smokeGeo.dispose();
      for (const p of particles) {
        p.mat.dispose();
      }
    },
  };
}
