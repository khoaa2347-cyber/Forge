import * as THREE from '../vendor/three.module.min.js';
import { ORE_MAP } from './data.js';
import { flatMat } from './meshes.js';

/**
 * Articulated 3D Blacksmith Iron Tongs used for carrying the Crucible Pot (Steps 2-3)
 * and dipping hot forged gear into the Water Quench Barrel (Step 6).
 */
export function createIronTongsMesh(scale = 1) {
  const root = new THREE.Group();
  const ironMat = flatMat('#334155', { metalness: 0.86, roughness: 0.34 });
  const darkMat = flatMat('#1E293B', { metalness: 0.8, roughness: 0.45 });
  const rivetMat = flatMat('#94A3B8', { metalness: 0.9, roughness: 0.25 });

  // Hinge pivot at origin (0,0,0), handles extend along +Z or +Y depending on mount
  const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.055, 8), rivetMat);
  rivet.rotation.x = Math.PI / 2;
  root.add(rivet);

  const buildArm = (side) => {
    const arm = new THREE.Group();
    // Long handle extending toward +Y (upright holder orientation)
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.62, 0.018), ironMat);
    handle.position.set(side * 0.032, 0.31, 0);
    handle.rotation.z = side * -0.06;

    const gripTip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), darkMat);
    gripTip.position.set(side * 0.05, 0.62, 0);

    // Curved jaw reaching downward (-Y) to grip around crucible rim / tang
    const jawUpper = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.16, 0.024), ironMat);
    jawUpper.position.set(side * 0.045, -0.07, 0);
    jawUpper.rotation.z = side * 0.28;

    const jawTip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.1, 0.065), darkMat);
    jawTip.position.set(side * 0.05, -0.15, 0);
    jawTip.rotation.z = side * -0.15;

    arm.add(handle, gripTip, jawUpper, jawTip);
    return arm;
  };

  const armL = buildArm(-1);
  const armR = buildArm(1);
  root.add(armL, armR);
  root.scale.setScalar(scale);

  return {
    group: root,
    setGripSpread(spreadRad = 0) {
      armL.rotation.z = -spreadRad;
      armR.rotation.z = spreadRad;
    },
  };
}

/**
 * 3D Stone & Iron Casting Mold Pedestal for Step 3 Molten Pouring.
 * Features an inner sculpted cavity with rising alloy liquid mesh.
 */
export function createCastingMold3D(category, templateId, alloy) {
  const root = new THREE.Group();

  const standMat = flatMat('#292524', { roughness: 0.9, metalness: 0.15 });
  const stoneMoldMat = flatMat('#475569', { roughness: 0.78, metalness: 0.22 });
  const rimIronMat = flatMat('#1E293B', { roughness: 0.45, metalness: 0.78 });

  // Heavy iron pedestal column standing cleanly on workshop floor (y = 0 .. 0.84)
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.1, 8), rimIronMat);
  plinth.position.y = 0.05;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.7, 8), standMat);
  col.position.y = 0.42;
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.52), rimIronMat);
  tableTop.position.y = 0.8;
  root.add(plinth, col, tableTop);

  // Mold Stone Frame on top (y = 0.84 .. 0.96)
  const moldGroup = new THREE.Group();
  moldGroup.position.set(0, 0.84, 0);
  root.add(moldGroup);

  const isArmor = category === 'armor';
  const baseW = isArmor ? 0.56 : 0.64;
  const baseD = isArmor ? 0.42 : 0.34;
  const moldFloor = new THREE.Mesh(new THREE.BoxGeometry(baseW, 0.05, baseD), stoneMoldMat);
  moldFloor.position.y = 0.025;
  moldGroup.add(moldFloor);

  // Raised perimeter walls forming open trough cavity
  const wallH = 0.085;
  const wallT = 0.055;
  const wallN = new THREE.Mesh(new THREE.BoxGeometry(baseW, wallH, wallT), stoneMoldMat);
  wallN.position.set(0, 0.05 + wallH * 0.5, -baseD * 0.5 + wallT * 0.5);
  const wallS = wallN.clone();
  wallS.position.z = baseD * 0.5 - wallT * 0.5;
  const wallW = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, baseD - wallT * 2), stoneMoldMat);
  wallW.position.set(-baseW * 0.5 + wallT * 0.5, 0.05 + wallH * 0.5, 0);
  const wallE = wallW.clone();
  wallE.position.x = baseW * 0.5 - wallT * 0.5;
  moldGroup.add(wallN, wallS, wallW, wallE);

  // Inner carved guide silhouette blocks inside the mold cavity
  const cavMat = flatMat('#1E293B', { roughness: 0.92, metalness: 0.1 });
  if (!isArmor) {
    // Hilt & guard recess blocks leaving a crisp weapon blade channel down the middle
    const recessA = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.06), cavMat);
    recessA.position.set(-0.14, 0.065, -0.075);
    const recessB = recessA.clone();
    recessB.position.z = 0.075;
    moldGroup.add(recessA, recessB);
  } else {
    // Chest/armor shoulder corner guides
    const cornerGeo = new THREE.BoxGeometry(0.08, 0.04, 0.08);
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(cornerGeo, cavMat);
      c.position.set(sx * 0.19, 0.065, -0.11);
      moldGroup.add(c);
    }
  }

  // Rising glowing molten metal inside the cavity
  const innerW = baseW - wallT * 2 - 0.01;
  const innerD = baseD - wallT * 2 - 0.01;
  const moltenMat = new THREE.MeshStandardMaterial({
    color: alloy.primaryColor || '#FB923C',
    emissive: alloy.emissiveColor || '#FF6B1A',
    emissiveIntensity: 1.55,
    roughness: 0.22,
    metalness: 0.65,
  });
  const moltenMesh = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.072, innerD), moltenMat);
  moltenMesh.position.set(0, 0.052, 0);
  moltenMesh.scale.y = 0.02;
  moltenMesh.visible = false;
  moldGroup.add(moltenMesh);

  // Subtle surface glow light above mold
  const moldGlow = new THREE.PointLight(alloy.emissiveColor || '#FF6B1A', 0, 2.5, 1.5);
  moldGlow.position.set(0, 0.28, 0);
  moldGroup.add(moldGlow);

  return {
    root,
    moldGroup,
    moltenMesh,
    moltenMat,
    moldGlow,
    cavityCenterLocal: new THREE.Vector3(0, 0.9, 0),
    updateFill(fillNorm, coolRatio = 0, solidCool = 0) {
      const f = Math.max(0, Math.min(1, fillNorm));
      if (f <= 0.005) {
        moltenMesh.visible = false;
        moldGlow.intensity = 0;
        return;
      }
      moltenMesh.visible = true;
      const hScale = Math.max(0.04, f);
      moltenMesh.scale.y = hScale;
      moltenMesh.position.y = 0.05 + 0.036 * hScale;

      // Cool ratio (under-tilted dribble) or solidification darkens & dulls the hot pool
      const hotCol = new THREE.Color('#FEF08A').lerp(new THREE.Color(alloy.primaryColor || '#FB923C'), 0.45);
      const coolCol = new THREE.Color('#57534E');
      const finalCol = hotCol.clone().lerp(coolCol, Math.min(0.72, coolRatio * 0.55 + solidCool * 0.45));
      moltenMat.color.copy(finalCol);
      moltenMat.emissiveIntensity = Math.max(0.25, 1.65 - coolRatio * 0.85 - solidCool * 0.9);
      moltenMat.roughness = Math.min(0.88, 0.18 + coolRatio * 0.52 + solidCool * 0.25);
      moldGlow.intensity = (0.8 + f * 1.9) * Math.max(0.2, 1 - solidCool * 0.75);
    },
  };
}

/**
 * Builds visual 3D ore chunk meshes capped sensibly for smooth 60 FPS mobile physics
 * inside the GLB SmeltingCruciblePot interior bowl (local radius ~0.18, y: 0.04..0.26).
 */
export function buildDesiredOreChunksList(batches, maxVisual = 36) {
  const active = (batches || []).filter((b) => b.count > 0 && ORE_MAP[b.oreId]);
  if (active.length === 0) return [];
  const total = active.reduce((sum, b) => sum + b.count, 0);
  if (total <= maxVisual) {
    const out = [];
    for (const b of active) {
      for (let i = 0; i < b.count; i++) out.push(b.oreId);
    }
    return out;
  }
  // Proportional representation guaranteeing at least 1 chunk per selected ore type
  const out = [];
  let remainingSlots = maxVisual;
  const counts = active.map((b) => {
    const base = 1;
    remainingSlots -= 1;
    return { oreId: b.oreId, count: base, extraWeight: b.count - 1 };
  });
  const extraSum = counts.reduce((s, c) => s + c.extraWeight, 0);
  if (extraSum > 0 && remainingSlots > 0) {
    let assigned = 0;
    for (let i = 0; i < counts.length; i++) {
      const add =
        i === counts.length - 1
          ? remainingSlots - assigned
          : Math.round((counts[i].extraWeight / extraSum) * remainingSlots);
      const clamped = Math.max(0, Math.min(remainingSlots - assigned, add));
      counts[i].count += clamped;
      assigned += clamped;
    }
  }
  for (const c of counts) {
    for (let i = 0; i < c.count; i++) out.push(c.oreId);
  }
  return out;
}

export function createOreChunkPhysicsMesh(oreId) {
  const ore = ORE_MAP[oreId] || { color: '#F97316', emissive: '#9A3412' };
  const radius = 0.036 + Math.random() * 0.011;
  const geo = new THREE.DodecahedronGeometry(radius, 0);
  // Slight organic polygonal distortion so each ore nugget looks hand-mined
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const jitter = 0.85 + ((i * 37) % 11) * 0.028;
    pos.setXYZ(i, pos.getX(i) * jitter, pos.getY(i) * (jitter * 0.88), pos.getZ(i) * jitter);
  }
  geo.computeVertexNormals();

  const mat = flatMat(ore.color, {
    roughness: 0.34,
    metalness: 0.72,
    emissive: ore.emissive || ore.color,
    emissiveIntensity: 0.25,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
  return { mesh, mat, radius };
}

/**
 * High-segment deformable 3D hot metal billet for Step 4 Raycast Anvil Hammering.
 * Vertices indent & mushroom locally around every raycast hit point and morph smoothly
 * across 4 strikes toward the forged weapon or armor silhouette.
 */
export function createDeformableBillet3D(alloy, category) {
  const isArmor = category === 'armor';
  const w = isArmor ? 0.38 : 0.44;
  const h = 0.11;
  const d = isArmor ? 0.32 : 0.21;
  const geo = new THREE.BoxGeometry(w, h, d, 18, 6, 12);

  // Store original rest vertex coordinates so we can apply cumulative hammer craters + silhouette morph
  const posAttr = geo.attributes.position;
  const restPositions = new Float32Array(posAttr.array);
  const craterDepths = new Float32Array(posAttr.count); // accumulated inward hammer indentations

  const hotEmissive = new THREE.Color('#FF5A1F');
  const alloyPrimary = new THREE.Color(alloy.primaryColor || '#CBD5E1');

  const mat = new THREE.MeshStandardMaterial({
    color: hotEmissive.clone().lerp(alloyPrimary, 0.22),
    emissive: hotEmissive,
    emissiveIntensity: 1.35,
    roughness: 0.36,
    metalness: 0.75,
    flatShading: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.isBillet = true;

  const hits = [];

  const applyDeformation = (localPoint, hitCount) => {
    hits.push(localPoint.clone());
    const radius = 0.115;
    const maxDent = 0.019;

    const v = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      const rx = restPositions[i * 3];
      const ry = restPositions[i * 3 + 1];
      const rz = restPositions[i * 3 + 2];

      // Distance in XZ (anvil top plane) + partial Y to local strike coordinate
      const dx = rx - localPoint.x;
      const dz = rz - localPoint.z;
      const distXZ = Math.hypot(dx, dz);

      if (distXZ < radius && ry > -h * 0.25) {
        const falloff = Math.cos((distXZ / radius) * Math.PI * 0.5);
        const dent = maxDent * falloff * falloff;
        craterDepths[i] = Math.min(0.058, craterDepths[i] + dent);
      }

      // Progressive silhouette morph across hits 1..8
      const prog = Math.min(1, hitCount / 8);
      let nx = rx;
      let ny = ry;
      let nz = rz;

      if (!isArmor) {
        // Weapon forging: draw out length along +X, flatten thickness (Y), taper blade tip (+X)
        const elong = 1 + prog * 0.58;
        nx = rx * elong;
        const tipFactor = THREE.MathUtils.clamp((rx / (w * 0.5) + 1) * 0.5, 0, 1);
        const edgeBevel = Math.abs(rz) / (d * 0.5);
        const taperZ = 1 - prog * (0.28 + tipFactor * 0.36);
        const flattenY = 1 - prog * (0.38 + edgeBevel * 0.24);
        nz = rz * taperZ;
        ny = ry * flattenY;
      } else {
        // Armor forging: spread wider into curved breastplate / pauldrons dome
        const spreadX = 1 + prog * 0.24;
        const spreadZ = 1 + prog * 0.22;
        nx = rx * spreadX;
        nz = rz * spreadZ;
        const dome = Math.cos(THREE.MathUtils.clamp((rx / (w * 0.5)) * 1.1, -1.3, 1.3)) * 0.045 * prog;
        ny = ry * (1 - prog * 0.34) + dome;
      }

      // Apply local hammer dent depression + subtle displaced mushroom ridge
      const dentAmt = craterDepths[i];
      if (dentAmt > 0) {
        if (ny > 0) {
          ny = Math.max(-h * 0.15, ny - dentAmt);
        }
        // Subtle lateral displacement outward
        nx *= 1 + dentAmt * 1.4;
        nz *= 1 + dentAmt * 1.6;
      }

      // Clamp bottom so billet never sinks below anvil top surface
      ny = Math.max(-h * 0.48, ny);
      v.set(nx, ny, nz);
      posAttr.setXYZ(i, v.x, v.y, v.z);
    }

    posAttr.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.computeBoundingBox();

    // Cool & reveal alloy tone progressively per strike across 8 hits
    const coolFrac = Math.min(0.84, hitCount * 0.105);
    mat.color.copy(hotEmissive.clone().lerp(alloyPrimary, 0.22 + coolFrac * 0.72));
    mat.emissiveIntensity = Math.max(0.35, 1.35 - hitCount * 0.125);
    mat.roughness = THREE.MathUtils.lerp(0.42, 0.24, Math.min(1, hitCount / 8));
    mat.metalness = THREE.MathUtils.lerp(0.68, alloy.alloyMetalness ?? 0.88, Math.min(1, hitCount / 8));
  };

  return {
    mesh,
    mat,
    geo,
    applyDeformation,
  };
}
