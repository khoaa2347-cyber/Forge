import * as THREE from '../vendor/three.module.min.js';
import { getProceduralPBRTextures } from './meshes.js';

export const VOXEL_SIZE = 1.6;
export const VOXEL_Y = 0.8; // Vertical grid step (0.8m)
export const GRID_NX = 120; // 120 * 1.6 = 192.0m wide
export const GRID_NY = 26;  // 26 * 0.8 = 20.8m vertical range
export const GRID_NZ = 120; // 120 * 1.6 = 192.0m deep
export const ORIGIN_X = -(GRID_NX * VOXEL_SIZE) / 2; // -96.0
export const BASE_FLOOR_IY = 10; // Entrance floor top y = 0.0m
export const ORIGIN_Y = -BASE_FLOOR_IY * VOXEL_Y; // -8.0m
export const ORIGIN_Z = 19.6; // iz=0 connects directly to rear elevator doorway
export const ELEVATOR_DOOR_IX = Math.floor(GRID_NX / 2) - 1; // 59 (x in [-1.6, 1.6])
export const MAX_ORE_NODES = 70;

export const BLOCK = {
  AIR: 0,
  STONE: 1,
  COBBLE: 2,
  GRANITE: 3,
  DIORITE: 4,
  ANDESITE: 5,
  DEEPSLATE: 6,
  OBSIDIAN: 7,
  LAVA: 8,
  AMETHYST: 9,
  WOOD_BEAM: 10,
};

// Deterministic 32-bit seed hash + Mulberry32 PRNG
export function hashSeedString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || '123456');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seedValue) {
  let a = typeof seedValue === 'number' ? seedValue >>> 0 : hashSeedString(seedValue);
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(ix, iy, iz, seedNum) {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 1274126177) +
    Math.imul(seedNum, 1597334677);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function noise3D(x, y, z, seedNum) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const fz = fade(z - z0);

  const c000 = hash3(x0, y0, z0, seedNum);
  const c100 = hash3(x0 + 1, y0, z0, seedNum);
  const c010 = hash3(x0, y0 + 1, z0, seedNum);
  const c110 = hash3(x0 + 1, y0 + 1, z0, seedNum);
  const c001 = hash3(x0, y0, z0 + 1, seedNum);
  const c101 = hash3(x0 + 1, y0, z0 + 1, seedNum);
  const c011 = hash3(x0, y0 + 1, z0 + 1, seedNum);
  const c111 = hash3(x0 + 1, y0 + 1, z0 + 1, seedNum);

  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;

  const y0v = x00 + (x10 - x00) * fy;
  const y1v = x01 + (x11 - x01) * fy;

  return y0v + (y1v - y0v) * fz;
}

export function worldToGrid(wx, wz) {
  return {
    ix: Math.floor((wx - ORIGIN_X) / VOXEL_SIZE),
    iz: Math.floor((wz - ORIGIN_Z) / VOXEL_SIZE),
  };
}

export function gridToWorld(ix, iz, floorIY = BASE_FLOOR_IY) {
  return {
    x: ORIGIN_X + (ix + 0.5) * VOXEL_SIZE,
    y: ORIGIN_Y + floorIY * VOXEL_Y,
    z: ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE,
  };
}

export function getFloorIYAtGrid(caveData, ix, iz) {
  if (!caveData || ix < 0 || ix >= caveData.nx || iz < 0 || iz >= caveData.nz) return BASE_FLOOR_IY;
  return caveData.floorHeight[iz * caveData.nx + ix];
}

// Smooth floor undulation matching the polygonal cave floor vertices
function getFloorMicroRelief(seedNum, wx, wz) {
  if (wz < ORIGIN_Z + 2.4 && Math.abs(wx) < 2.4) return 0;
  const n1 = noise3D(wx * 0.24, 1.3, wz * 0.24, seedNum + 411) - 0.5;
  const n2 = noise3D(wx * 0.62, 2.7, wz * 0.62, seedNum + 419) - 0.5;
  return n1 * 0.14 + n2 * 0.06;
}

// Smooth bilinear floor elevation across continuous cave ramps & slopes
export function getCaveFloorYAtWorld(caveData, wx, wz) {
  if (!caveData) return 0;
  const { nx, nz, floorMask, floorHeight, extFloorHeight, seedNum } = caveData;
  const fx = (wx - ORIGIN_X) / VOXEL_SIZE - 0.5;
  const fz = (wz - ORIGIN_Z) / VOXEL_SIZE - 0.5;
  const x0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
  const z0 = Math.max(0, Math.min(nz - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - x0));
  const tz = Math.max(0, Math.min(1, fz - z0));

  const sampleH = (x, z) => {
    const cIdx = z * nx + x;
    if (floorMask[cIdx]) return floorHeight[cIdx];
    return extFloorHeight ? extFloorHeight[cIdx] : floorHeight[cIdx];
  };

  const h00 = sampleH(x0, z0);
  const h10 = sampleH(x0 + 1, z0);
  const h01 = sampleH(x0, z0 + 1);
  const h11 = sampleH(x0 + 1, z0 + 1);

  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  const h = hx0 + (hx1 - hx0) * tz;

  const baseY = ORIGIN_Y + h * VOXEL_Y;
  return baseY + getFloorMicroRelief(seedNum || 1, wx, wz);
}

// Smooth bilinear ceiling elevation matching cave roof geometry
export function getCaveCeilingYAtWorld(caveData, wx, wz) {
  if (!caveData) return 10;
  const { nx, nz, floorMask, ceilHeight, extCeilHeight } = caveData;
  const fx = (wx - ORIGIN_X) / VOXEL_SIZE - 0.5;
  const fz = (wz - ORIGIN_Z) / VOXEL_SIZE - 0.5;
  const x0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
  const z0 = Math.max(0, Math.min(nz - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - x0));
  const tz = Math.max(0, Math.min(1, fz - z0));

  const sampleC = (x, z) => {
    const cIdx = z * nx + x;
    if (floorMask[cIdx]) return ceilHeight[cIdx];
    return extCeilHeight ? extCeilHeight[cIdx] : ceilHeight[cIdx];
  };

  const c00 = sampleC(x0, z0);
  const c10 = sampleC(x0 + 1, z0);
  const c01 = sampleC(x0, z0 + 1);
  const c11 = sampleC(x0 + 1, z0 + 1);

  const cx0 = c00 + (c10 - c00) * tx;
  const cx1 = c01 + (c11 - c01) * tx;
  const c = cx0 + (cx1 - cx0) * tz;
  return ORIGIN_Y + c * VOXEL_Y;
}

// Sample 2D Signed Distance Field in world meters (+ = inside open cave, - = inside rock wall)
export function getCaveSdfAtWorld(caveData, wx, wz) {
  if (!caveData || !caveData.sdf2D) return 1.0;
  const { nx, nz, sdf2D } = caveData;
  const gx = (wx - ORIGIN_X) / VOXEL_SIZE - 0.5;
  const gz = (wz - ORIGIN_Z) / VOXEL_SIZE - 0.5;
  if (gx < 0 || gx >= nx - 1 || gz < 0 || gz >= nz - 1) return -2.0;

  const x0 = Math.floor(gx);
  const z0 = Math.floor(gz);
  const tx = gx - x0;
  const tz = gz - z0;

  const s00 = sdf2D[z0 * nx + x0];
  const s10 = sdf2D[z0 * nx + x0 + 1];
  const s01 = sdf2D[(z0 + 1) * nx + x0];
  const s11 = sdf2D[(z0 + 1) * nx + x0 + 1];

  const sx0 = s00 + (s10 - s00) * tx;
  const sx1 = s01 + (s11 - s01) * tx;
  return sx0 + (sx1 - sx0) * tz;
}

export function getCaveSdfGradAtWorld(caveData, wx, wz) {
  const eps = 0.25;
  const dx = getCaveSdfAtWorld(caveData, wx + eps, wz) - getCaveSdfAtWorld(caveData, wx - eps, wz);
  const dz = getCaveSdfAtWorld(caveData, wx, wz + eps) - getCaveSdfAtWorld(caveData, wx, wz - eps);
  const len = Math.hypot(dx, dz) || 1;
  return { nx: dx / len, nz: dz / len };
}

export function isVoxelSolidAtWorld(caveData, wx, wz, _refFloorIY = null) {
  if (!caveData) return false;
  // Doorway corridor threshold
  if (wz < ORIGIN_Z + 1.4 && Math.abs(wx) < 1.45) return false;
  const { ix, iz } = worldToGrid(wx, wz);
  if (ix < 0 || ix >= caveData.nx || iz < 0 || iz >= caveData.nz) return true;
  if (caveData.sdf2D) {
    return getCaveSdfAtWorld(caveData, wx, wz) <= 0.14;
  }
  return !caveData.floorMask[iz * caveData.nx + ix];
}

export function isLavaAtWorld(caveData, wx, wz, playerFeetY = null) {
  if (!caveData || !caveData.lavaCells || caveData.lavaCells.size === 0) return false;
  const { ix, iz } = worldToGrid(wx, wz);
  if (!caveData.lavaCells.has(`${ix},${iz}`)) return false;
  if (playerFeetY === null) return true;
  const lavaTopY = getCaveFloorYAtWorld(caveData, wx, wz);
  return Math.abs(playerFeetY - lavaTopY) < 1.15;
}

export function isSulfurAcidAtWorld(caveData, wx, wz, playerFeetY = null) {
  if (!caveData || !caveData.sulfurCells || caveData.sulfurCells.size === 0) return false;
  const { ix, iz } = worldToGrid(wx, wz);
  if (!caveData.sulfurCells.has(`${ix},${iz}`)) return false;
  if (playerFeetY === null) return true;
  const acidTopY = getCaveFloorYAtWorld(caveData, wx, wz);
  return Math.abs(playerFeetY - acidTopY) < 1.15;
}

// ============================================================================
// 2D SIGNED DISTANCE FIELD + EXTENDED FLOOR/CEIL PROPAGATION
// ============================================================================
function computeCaveSdfAndExtendedHeights(nx, nz, floorMask, floorHeight, ceilHeight) {
  const total = nx * nz;
  const distOpen = new Float32Array(total);
  const distWall = new Float32Array(total);
  const extFloor = new Float32Array(total);
  const extCeil = new Float32Array(total);

  const INF = 1e6;
  for (let i = 0; i < total; i++) {
    extFloor[i] = floorHeight[i];
    extCeil[i] = ceilHeight[i];
    if (floorMask[i]) {
      distOpen[i] = INF;
      distWall[i] = 0;
    } else {
      distOpen[i] = 0;
      distWall[i] = INF;
    }
  }

  // Forward + Backward Chamfer 2D distance transform (< 1.5ms on 120x120)
  const ortho = 1.0;
  const diag = 1.4142;

  const relaxField = (arr, propagateHeights = false) => {
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const i = z * nx + x;
        let best = arr[i];
        let src = -1;
        if (x > 0) {
          const ni = i - 1;
          const cand = arr[ni] + ortho;
          if (cand < best) { best = cand; src = ni; }
        }
        if (z > 0) {
          const ni = i - nx;
          const cand = arr[ni] + ortho;
          if (cand < best) { best = cand; src = ni; }
        }
        if (x > 0 && z > 0) {
          const ni = i - nx - 1;
          const cand = arr[ni] + diag;
          if (cand < best) { best = cand; src = ni; }
        }
        if (x < nx - 1 && z > 0) {
          const ni = i - nx + 1;
          const cand = arr[ni] + diag;
          if (cand < best) { best = cand; src = ni; }
        }
        arr[i] = best;
        if (propagateHeights && src >= 0 && !floorMask[i]) {
          extFloor[i] = extFloor[src];
          extCeil[i] = extCeil[src];
        }
      }
    }
    for (let z = nz - 1; z >= 0; z--) {
      for (let x = nx - 1; x >= 0; x--) {
        const i = z * nx + x;
        let best = arr[i];
        let src = -1;
        if (x < nx - 1) {
          const ni = i + 1;
          const cand = arr[ni] + ortho;
          if (cand < best) { best = cand; src = ni; }
        }
        if (z < nz - 1) {
          const ni = i + nx;
          const cand = arr[ni] + ortho;
          if (cand < best) { best = cand; src = ni; }
        }
        if (x < nx - 1 && z < nz - 1) {
          const ni = i + nx + 1;
          const cand = arr[ni] + diag;
          if (cand < best) { best = cand; src = ni; }
        }
        if (x > 0 && z < nz - 1) {
          const ni = i + nx - 1;
          const cand = arr[ni] + diag;
          if (cand < best) { best = cand; src = ni; }
        }
        arr[i] = best;
        if (propagateHeights && src >= 0 && !floorMask[i]) {
          extFloor[i] = extFloor[src];
          extCeil[i] = extCeil[src];
        }
      }
    }
  };

  relaxField(distOpen, false);
  relaxField(distWall, true);
  // Second pass ensures smooth floorHeight propagation deep into thick pillars
  relaxField(distWall, true);

  const sdf2D = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    // Convert cell distance to signed world meters; +0.5 shifts 0-iso slightly inside solid border
    if (floorMask[i]) {
      sdf2D[i] = (distOpen[i] - 0.32) * VOXEL_SIZE;
    } else {
      sdf2D[i] = -(distWall[i] - 0.68) * VOXEL_SIZE;
    }
  }

  return { sdf2D, extFloorHeight: extFloor, extCeilHeight: extCeil };
}

// ============================================================================
// CAVE LAYOUT & CARVER (5 TIERS, 120x120 LABYRINTH, UP/DOWN SLOPES, 70 ORES)
// ============================================================================
export function generateVoxelCave(worldSeed, tierKey) {
  const isSpecial = typeof tierKey === 'string';
  const tierNum = isSpecial ? 4 : Math.max(1, Number(tierKey) || 1);
  const seedKey = `${worldSeed}_tier_${tierKey}`;
  const seedNum = hashSeedString(seedKey);
  const rng = createRng(seedNum);

  const NX = GRID_NX;
  const NY = GRID_NY;
  const NZ = GRID_NZ;

  const floorMask = new Uint8Array(NX * NZ);
  const floorHeight = new Uint8Array(NX * NZ);
  const ceilHeight = new Uint8Array(NX * NZ);
  floorHeight.fill(BASE_FLOOR_IY);
  ceilHeight.fill(BASE_FLOOR_IY + 5);

  const carveDisk = (cx, cz, radius, targetFloorY, roomAirSlabs) => {
    const rCeil = Math.ceil(radius + 0.6);
    const baseFY = Math.max(3, Math.min(NY - 7, Math.round(targetFloorY)));
    for (let dz = -rCeil; dz <= rCeil; dz++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const x = Math.round(cx + dx);
        const z = Math.round(cz + dz);
        if (x < 2 || x >= NX - 2 || z < 2 || z >= NZ - 2) continue;
        if (z <= 3 && (x < 58 || x > 61)) continue;

        const d = Math.hypot(dx, dz);
        const jitter = (noise3D(x * 0.42, 2.1, z * 0.42, seedNum + 71) - 0.5) * 0.55;
        if (d <= radius + jitter) {
          const cIdx = z * NX + x;
          const centerFactor = Math.max(0, 1 - d / (radius + 0.7));
          const airSlabs = Math.max(4, Math.min(11, Math.round(4 + centerFactor * (roomAirSlabs - 4))));
          const microSlope = radius > 2.4 && d > 1.8 && d > radius * 0.72 ? 1 : 0;
          const localFY = Math.max(3, Math.min(NY - 6, baseFY + microSlope));

          if (floorMask[cIdx] === 0) {
            floorMask[cIdx] = 1;
            floorHeight[cIdx] = localFY;
            ceilHeight[cIdx] = Math.min(NY - 1, localFY + airSlabs);
          } else {
            const mergedFY = Math.round((floorHeight[cIdx] + localFY) * 0.5);
            floorHeight[cIdx] = mergedFY;
            ceilHeight[cIdx] = Math.min(NY - 1, Math.max(ceilHeight[cIdx], mergedFY + airSlabs));
          }
        }
      }
    }
  };

  // 1. Entrance staging plaza connecting directly to rear elevator gate (ix=59..60, iz=0..5)
  for (let z = 0; z <= 5; z++) {
    for (let x = 58; x <= 61; x++) {
      if (z === 0 && (x < 59 || x > 60)) continue;
      const cIdx = z * NX + x;
      floorMask[cIdx] = 1;
      floorHeight[cIdx] = BASE_FLOOR_IY;
      ceilHeight[cIdx] = BASE_FLOOR_IY + 5;
    }
  }
  carveDisk(59.5, 6.2, 3.2, BASE_FLOOR_IY, 7);

  // 2. Random Walker Cave Carvers ("Sâu Đào Hầm") with elevation slopes & side branches
  const walkers = [
    { x: 59.5, z: 7.5, angle: Math.PI * 0.5, y: BASE_FLOOR_IY, slope: -0.18, len: 74, radius: 1.9, isMain: true },
    { x: 58.2, z: 7.0, angle: Math.PI * 0.72, y: BASE_FLOOR_IY, slope: 0.14, len: 68, radius: 1.75, isMain: true },
    { x: 60.8, z: 7.0, angle: Math.PI * 0.28, y: BASE_FLOOR_IY, slope: -0.12, len: 68, radius: 1.75, isMain: true },
    { x: 57.5, z: 6.5, angle: Math.PI * 0.88, y: BASE_FLOOR_IY, slope: 0.16, len: 58, radius: 1.6, isMain: true },
    { x: 61.5, z: 6.5, angle: Math.PI * 0.12, y: BASE_FLOOR_IY, slope: -0.16, len: 58, radius: 1.6, isMain: true },
  ];

  const chamberCenters = [{ x: 59.5, z: 6.2, y: BASE_FLOOR_IY, r: 3.2 }];
  let totalWalkersSpawned = walkers.length;
  const MAX_TOTAL_WALKERS = 72;

  while (walkers.length > 0 && chamberCenters.length < 48) {
    const w = walkers.shift();
    let x = w.x;
    let z = w.z;
    let angle = w.angle;
    let curY = w.y;
    let slope = w.slope;

    for (let step = 0; step < w.len; step++) {
      const steer =
        (noise3D(x * 0.18, step * 0.14, z * 0.18, seedNum + 97) - 0.5) * (w.isMain ? 0.85 : 1.15) +
        (rng() - 0.5) * 0.42;
      angle += steer;

      x += Math.cos(angle) * 1.1;
      z += Math.sin(angle) * 1.1;

      if (x < 5) angle = (rng() - 0.5) * 0.85;
      else if (x > NX - 6) angle = Math.PI + (rng() - 0.5) * 0.85;
      if (z < 6) angle = Math.PI / 2 + (rng() - 0.5) * 0.85;
      else if (z > NZ - 6) angle = -Math.PI / 2 + (rng() - 0.5) * 0.85;

      x = Math.max(3.5, Math.min(NX - 4.5, x));
      z = Math.max(4.5, Math.min(NZ - 4.5, z));

      const hillWave = (noise3D(x * 0.09, curY * 0.15, z * 0.09, seedNum + 211) - 0.5) * 0.34;
      slope = Math.max(-0.38, Math.min(0.38, slope * 0.82 + hillWave + (rng() - 0.5) * 0.14));
      curY += slope;
      if (curY < 4.5) {
        curY = 4.5;
        slope = Math.abs(slope) + 0.12;
      } else if (curY > 16.5) {
        curY = 16.5;
        slope = -Math.abs(slope) - 0.12;
      }

      const domeSlabs = 5.0 + noise3D(x * 0.25, 1, z * 0.25, seedNum + 131) * 2.5;
      carveDisk(x, z, w.radius, curY, domeSlabs);

      if (step > 6 && step % 17 === 0 && chamberCenters.length < 30 && rng() < 0.72) {
        const roomR = 2.9 + rng() * 2.1;
        carveDisk(x, z, roomR, curY, 8.2 + rng() * 2.4);
        chamberCenters.push({ x: Math.round(x), z: Math.round(z), y: Math.round(curY), r: roomR });
      }

      const branchInterval = w.isMain ? 6 : 8;
      if (step > 3 && step % branchInterval === 0 && totalWalkersSpawned < MAX_TOTAL_WALKERS) {
        const branchDir = angle + (rng() < 0.5 ? 1 : -1) * (Math.PI * 0.34 + rng() * 0.42);
        const goUp = rng() < 0.5 ? 1 : -1;
        walkers.push({
          x,
          z,
          angle: branchDir,
          y: curY,
          slope: goUp * (0.14 + rng() * 0.22),
          len: 20 + Math.floor(rng() * 26),
          radius: 1.15 + rng() * 0.32,
          isMain: false,
        });
        totalWalkersSpawned += 1;
      }
    }
  }

  // 3. Pin entrance doorway at iz=0..3 so it connects smoothly to the cabin threshold
  for (let z = 0; z <= 3; z++) {
    for (let x = 58; x <= 61; x++) {
      if (z === 0 && (x < 59 || x > 60)) {
        floorMask[z * NX + x] = 0;
      } else {
        const cIdx = z * NX + x;
        floorMask[cIdx] = 1;
        floorHeight[cIdx] = BASE_FLOOR_IY;
        ceilHeight[cIdx] = Math.max(ceilHeight[cIdx], BASE_FLOOR_IY + 5);
      }
    }
  }

  // Pairwise slope relaxation so every navigable floor slope is smooth
  const isPinnedEntrance = (x, z) => z <= 3 && x >= 58 && x <= 61;
  for (let pass = 0; pass < 80; pass++) {
    let changed = false;
    const rev = pass % 2 === 1;
    for (let zi = 1; zi < NZ - 1; zi++) {
      const z = rev ? NZ - 1 - zi : zi;
      for (let xi = 1; xi < NX - 1; xi++) {
        const x = rev ? NX - 1 - xi : xi;
        const cIdx = z * NX + x;
        if (!floorMask[cIdx]) continue;
        const pinA = isPinnedEntrance(x, z);

        for (const [dx, dz] of [[1, 0], [0, 1]]) {
          const nx = x + dx;
          const nz = z + dz;
          const nIdx = nz * NX + nx;
          if (!floorMask[nIdx]) continue;
          const pinB = isPinnedEntrance(nx, nz);
          const ha = floorHeight[cIdx];
          const hb = floorHeight[nIdx];
          const diff = ha - hb;
          if (diff > 1) {
            if (!pinA) floorHeight[cIdx] = ha - 1;
            if (!pinB) floorHeight[nIdx] = hb + 1;
            changed = true;
          } else if (diff < -1) {
            if (!pinA) floorHeight[cIdx] = ha + 1;
            if (!pinB) floorHeight[nIdx] = hb - 1;
            changed = true;
          }
        }
      }
    }
    if (!changed) break;
  }

  for (let z = 0; z < NZ; z++) {
    for (let x = 0; x < NX; x++) {
      const cIdx = z * NX + x;
      if (!floorMask[cIdx]) continue;
      const fy = Math.max(2, Math.min(NY - 5, floorHeight[cIdx]));
      floorHeight[cIdx] = fy;
      ceilHeight[cIdx] = Math.min(NY - 1, Math.max(fy + 4, ceilHeight[cIdx]));
    }
  }

  // 4. Compute 2D SDF + Propagated Floor/Ceiling heights for Marching Tetrahedra
  const { sdf2D, extFloorHeight, extCeilHeight } = computeCaveSdfAndExtendedHeights(
    NX,
    NZ,
    floorMask,
    floorHeight,
    ceilHeight
  );

  // 5. Tier 5: Lava Lakes OR Special Tier Sulfur: Acid Pools
  const lavaCells = new Set();
  const obsidianCells = new Set();
  const sulfurCells = new Set();
  if (tierKey === 5) {
    for (let z = 8; z < NZ - 3; z++) {
      for (let x = 3; x < NX - 3; x++) {
        const cIdx = z * NX + x;
        if (!floorMask[cIdx]) continue;
        if (Math.hypot(x - 59.5, z - 6) < 12) continue;
        const fy = floorHeight[cIdx];
        const nLava = noise3D(x * 0.14, 4.5, z * 0.14, seedNum + 313);
        if ((fy <= 9 && nLava > 0.56) || nLava > 0.72) {
          lavaCells.add(`${x},${z}`);
        }
      }
    }
    for (const key of lavaCells) {
      const [lx, lz] = key.split(',').map(Number);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = lx + dx;
          const nz = lz + dz;
          if (nx < 1 || nx >= NX - 1 || nz < 1 || nz >= NZ - 1) continue;
          const nKey = `${nx},${nz}`;
          if (!lavaCells.has(nKey)) {
            obsidianCells.add(nKey);
          }
        }
      }
    }
  } else if (tierKey === 'sulfur') {
    for (let z = 8; z < NZ - 3; z++) {
      for (let x = 3; x < NX - 3; x++) {
        const cIdx = z * NX + x;
        if (!floorMask[cIdx]) continue;
        if (Math.hypot(x - 59.5, z - 6) < 11) continue;
        const fy = floorHeight[cIdx];
        const nAcid = noise3D(x * 0.15, 6.2, z * 0.15, seedNum + 409);
        if ((fy <= 10 && nAcid > 0.5) || nAcid > 0.67) {
          sulfurCells.add(`${x},${z}`);
        }
      }
    }
  }

  // 6. Ceiling Stalactites & Special Tier Terrain Hazards (Dripstone / Frozen Icicles / Deep Dark Sculk)
  const stalactites = [];
  const stalagmites = [];
  const icicles = [];
  const sculkSpots = [];
  const blockedHazardKeys = new Set();

  if (tierNum >= 2 || isSpecial) {
    const isDrip = tierKey === 'dripstone';
    const step = isDrip ? 1 : 2;
    const prob = isDrip ? 0.42 : 0.3;
    for (let z = 4; z < NZ - 3; z += step) {
      for (let x = 3; x < NX - 3; x += step) {
        const cIdx = z * NX + x;
        if (!floorMask[cIdx] || rng() > prob) continue;
        const fy = floorHeight[cIdx];
        const cy = ceilHeight[cIdx];
        if (cy - fy >= (isDrip ? 4 : 5)) {
          const w = gridToWorld(x, z, cy);
          stalactites.push({
            x: w.x + (rng() - 0.5) * 0.65,
            y: w.y + 0.15,
            z: w.z + (rng() - 0.5) * 0.65,
            len: (isDrip ? 0.95 : 0.6) + rng() * (isDrip ? 1.35 : 0.95),
            rad: (isDrip ? 0.18 : 0.14) + rng() * (isDrip ? 0.22 : 0.16),
          });
        }
      }
    }
  }

  if (tierKey === 'dripstone') {
    for (let z = 7; z < NZ - 4; z += 2) {
      for (let x = 4; x < NX - 4; x += 2) {
        if (stalagmites.length >= 62) break;
        const cIdx = z * NX + x;
        if (!floorMask[cIdx] || sdf2D[cIdx] < 0.88) continue;
        if (Math.hypot(x - 59.5, z - 6) < 8) continue;
        if (rng() > 0.26) continue;
        if (stalagmites.some((s) => Math.hypot(s.ix - x, s.iz - z) < 2.5)) continue;

        const fy = floorHeight[cIdx];
        const cy = ceilHeight[cIdx];
        if (cy - fy < 4) continue;
        const w = gridToWorld(x, z, fy);
        const h = 1.15 + rng() * 1.4;
        const rad = 0.34 + rng() * 0.2;
        stalagmites.push({
          ix: x,
          iz: z,
          x: w.x + (rng() - 0.5) * 0.45,
          y: w.y + getFloorMicroRelief(seedNum, w.x, w.z) - 0.08,
          z: w.z + (rng() - 0.5) * 0.45,
          h,
          rad,
        });
        blockedHazardKeys.add(`${x},${z}`);
      }
    }
  }

  if (tierKey === 'frozen') {
    for (let z = 6; z < NZ - 4; z += 2) {
      for (let x = 4; x < NX - 4; x += 2) {
        if (icicles.length >= 88) break;
        const cIdx = z * NX + x;
        if (!floorMask[cIdx] || sdf2D[cIdx] < 0.15) continue;
        if (Math.hypot(x - 59.5, z - 4) < 6) continue;
        if (rng() > 0.38) continue;
        const fy = floorHeight[cIdx];
        const cy = ceilHeight[cIdx];
        if (cy - fy < 4) continue;
        const wx = ORIGIN_X + (x + 0.5) * VOXEL_SIZE + (rng() - 0.5) * 0.65;
        const wz = ORIGIN_Z + (z + 0.5) * VOXEL_SIZE + (rng() - 0.5) * 0.65;
        const ceilY = ORIGIN_Y + cy * VOXEL_Y + 0.08;
        const floorY = ORIGIN_Y + fy * VOXEL_Y + getFloorMicroRelief(seedNum, wx, wz);
        icicles.push({
          x: wx,
          y: ceilY,
          z: wz,
          floorY,
          len: 0.9 + rng() * 0.85,
          rad: 0.15 + rng() * 0.1,
        });
      }
    }
  }

  if (tierKey === 'deep_dark') {
    for (let z = 6; z < NZ - 4; z += 2) {
      for (let x = 4; x < NX - 4; x += 2) {
        if (sculkSpots.length >= 110) break;
        const cIdx = z * NX + x;
        if (!floorMask[cIdx]) continue;
        if (rng() > 0.36) continue;
        const fy = floorHeight[cIdx];
        const wx = ORIGIN_X + (x + 0.5) * VOXEL_SIZE + (rng() - 0.5) * 0.7;
        const wz = ORIGIN_Z + (z + 0.5) * VOXEL_SIZE + (rng() - 0.5) * 0.7;
        const wy = ORIGIN_Y + fy * VOXEL_Y + getFloorMicroRelief(seedNum, wx, wz) + 0.03;
        sculkSpots.push({ x: wx, y: wy, z: wz, size: 0.16 + rng() * 0.18 });
      }
    }
  }

  // 7. Strict Non-Overlapping 70 Ore Node Spawns (no old mineshafts or geodes)
  const blockedOreKeys = new Set(blockedHazardKeys);
  for (const l of lavaCells) blockedOreKeys.add(l);
  for (const s of sulfurCells) blockedOreKeys.add(s);

  const candidates = [];
  const narrowFallback = [];
  for (let z = 5; z < NZ - 3; z++) {
    for (let x = 3; x < NX - 3; x++) {
      const cIdx = z * NX + x;
      if (!floorMask[cIdx]) continue;
      const key = `${x},${z}`;
      if (blockedOreKeys.has(key)) continue;
      if (Math.hypot(x - 59.5, z - 2) < 4.2) continue;
      if (sdf2D[cIdx] >= 0.62) {
        candidates.push({ ix: x, iz: z, floorIY: floorHeight[cIdx] });
      } else if (sdf2D[cIdx] >= 0.25) {
        narrowFallback.push({ ix: x, iz: z, floorIY: floorHeight[cIdx] });
      }
    }
  }
  if (candidates.length < MAX_ORE_NODES && narrowFallback.length > 0) {
    for (let i = narrowFallback.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = narrowFallback[i];
      narrowFallback[i] = narrowFallback[j];
      narrowFallback[j] = tmp;
    }
    candidates.push(...narrowFallback);
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const caveDataDraft = {
    seed: worldSeed,
    seedNum,
    tier: tierKey,
    tierKey,
    isSpecial,
    nx: NX,
    ny: NY,
    nz: NZ,
    floorMask,
    floorHeight,
    ceilHeight,
    extFloorHeight,
    extCeilHeight,
    sdf2D,
    lavaCells,
    obsidianCells,
    sulfurCells,
    geodes: [],
    beamStructures: [],
    chests: [],
    stalactites,
    stalagmites,
    icicles,
    sculkSpots,
    oreSpots: [],
  };

  const oreSpots = [];
  const chosenSet = new Set();
  for (const c of candidates) {
    if (oreSpots.length >= MAX_ORE_NODES) break;
    const key = `${c.ix},${c.iz}`;
    if (chosenSet.has(key)) continue;
    if (oreSpots.some((o) => Math.hypot(o.ix - c.ix, o.iz - c.iz) < 3.4)) continue;
    chosenSet.add(key);
    const w = gridToWorld(c.ix, c.iz, c.floorIY);
    w.y = getCaveFloorYAtWorld(caveDataDraft, w.x, w.z);
    oreSpots.push({ ix: c.ix, iz: c.iz, floorIY: c.floorIY, x: w.x, y: w.y, z: w.z });
  }
  if (oreSpots.length < MAX_ORE_NODES) {
    for (const c of candidates) {
      if (oreSpots.length >= MAX_ORE_NODES) break;
      const key = `${c.ix},${c.iz}`;
      if (chosenSet.has(key)) continue;
      chosenSet.add(key);
      const w = gridToWorld(c.ix, c.iz, c.floorIY);
      w.y = getCaveFloorYAtWorld(caveDataDraft, w.x, w.z);
      oreSpots.push({ ix: c.ix, iz: c.iz, floorIY: c.floorIY, x: w.x, y: w.y, z: w.z });
    }
  }

  caveDataDraft.oreSpots = oreSpots;
  return caveDataDraft;
}

// ============================================================================
// ORGANIC POLYGONAL CAVE MESH (MARCHING TETRAHEDRA + 5-TIER MINERAL SHADING)
// ============================================================================
const TET_CORNERS = [
  [0, 0, 0], // 0
  [1, 0, 0], // 1
  [1, 1, 0], // 2
  [0, 1, 0], // 3
  [0, 0, 1], // 4
  [1, 0, 1], // 5
  [1, 1, 1], // 6
  [0, 1, 1], // 7
];

// Parity-alternating 5-tetrahedra decomposition guarantees watertight shared faces across all cells
const TETS_EVEN = [
  [0, 1, 2, 5],
  [0, 2, 3, 7],
  [0, 4, 5, 7],
  [2, 5, 6, 7],
  [0, 2, 5, 7],
];

const TETS_ODD = [
  [1, 2, 3, 6],
  [0, 1, 3, 4],
  [1, 4, 5, 6],
  [3, 4, 6, 7],
  [1, 3, 4, 6],
];

function computeGeologicalVertexColor(tierKey, wx, wy, wz, groundY, seedNum, lavaNear, obsidianNear, sulfurNear) {
  const nMacro = noise3D(wx * 0.14, wy * 0.17, wz * 0.14, seedNum + 811);
  const nPatch = noise3D(wx * 0.34 + 19, wy * 0.31, wz * 0.34 + 7, seedNum + 853);
  const nGrain = noise3D(wx * 0.85, wy * 0.85, wz * 0.85, seedNum + 907);

  let r = 0.45;
  let g = 0.46;
  let b = 0.49;

  if (tierKey === 'deep_dark') {
    const v = 0.8 + (nGrain - 0.5) * 0.2;
    const vein = nPatch > 0.72 ? 1.25 : 1.0;
    r = 0.055 * v;
    g = 0.075 * v * vein;
    b = 0.115 * v * vein;
  } else if (tierKey === 'dripstone') {
    const strata = Math.sin(wy * 2.4 + nMacro * 2.6) * 0.06;
    const v = 0.86 + (nGrain - 0.5) * 0.18 + strata;
    if (nMacro < 0.4) {
      r = 0.52 * v;
      g = 0.34 * v;
      b = 0.21 * v;
    } else {
      r = 0.44 * v;
      g = 0.29 * v;
      b = 0.17 * v;
    }
  } else if (tierKey === 'frozen') {
    const drift = nPatch * 0.4 + (wy <= groundY + 0.45 ? 0.35 : 0);
    if (drift > 0.52) {
      const v = 0.88 + (nGrain - 0.5) * 0.14;
      r = 0.72 * v;
      g = 0.88 * v;
      b = 0.96 * v;
    } else {
      const v = 0.85 + (nGrain - 0.5) * 0.18;
      r = 0.32 * v;
      g = 0.56 * v;
      b = 0.76 * v;
    }
  } else if (tierKey === 'sulfur') {
    if (sulfurNear) {
      r = 0.55 + nPatch * 0.18;
      g = 0.62 + nPatch * 0.16;
      b = 0.12 + nPatch * 0.06;
    } else {
      const v = 0.84 + (nGrain - 0.5) * 0.2;
      r = (nMacro < 0.45 ? 0.46 : 0.35) * v;
      g = (nMacro < 0.45 ? 0.42 : 0.33) * v;
      b = 0.15 * v;
    }
  } else if (tierKey === 1) {
    // Darker damp cavern stone with subtle slate/cobble grain
    const base = 0.2 + nMacro * 0.08 + (nGrain - 0.5) * 0.05;
    r = base * (nPatch > 0.56 ? 1.03 : 0.96);
    g = base * 0.97;
    b = base * (nPatch > 0.56 ? 0.93 : 1.02);
  } else if (tierKey === 2) {
    if (nMacro < 0.36) {
      const v = 0.85 + (nGrain - 0.5) * 0.18;
      r = 0.56 * v;
      g = 0.35 * v;
      b = 0.31 * v;
    } else if (nMacro > 0.64) {
      const speck = nPatch > 0.62 ? 0.8 : 1.0;
      r = 0.64 * speck;
      g = 0.63 * speck;
      b = 0.6 * speck;
    } else {
      const v = 0.88 + (nGrain - 0.5) * 0.16;
      r = 0.33 * v;
      g = 0.35 * v;
      b = 0.38 * v;
    }
  } else if (tierKey === 3) {
    const deepBlend = nPatch * 0.6 + (wy < groundY + 1.2 ? 0.35 : 0.0);
    if (deepBlend > 0.52) {
      const v = 0.85 + (nGrain - 0.5) * 0.2;
      r = 0.15 * v;
      g = 0.17 * v;
      b = 0.22 * v;
    } else if (nMacro < 0.42) {
      r = 0.44;
      g = 0.28;
      b = 0.27;
    } else {
      r = 0.29;
      g = 0.32;
      b = 0.37;
    }
  } else if (tierKey === 4) {
    const strata = Math.sin(wy * 2.8 + nMacro * 3.0) * 0.04;
    const v = 0.86 + (nGrain - 0.5) * 0.18 + strata;
    r = 0.12 * v;
    g = 0.13 * v;
    b = 0.17 * v;
  } else {
    // Tier 5: Cracked Lava Core
    const crackNoise = Math.abs(noise3D(wx * 0.46, wy * 0.42, wz * 0.46, seedNum + 991) - 0.5) * 2.0;
    const fissure = Math.max(0, 1.0 - crackNoise * 4.4);
    if (obsidianNear && fissure < 0.35) {
      r = 0.11 + nPatch * 0.06;
      g = 0.06 + nPatch * 0.03;
      b = 0.2 + nPatch * 0.1;
    } else if (fissure > 0.18 || lavaNear) {
      const heat = lavaNear ? Math.max(fissure, 0.55) : fissure;
      r = 0.18 + heat * 0.82;
      g = 0.07 + heat * heat * 0.42;
      b = 0.06 + heat * 0.04;
    } else {
      const v = 0.85 + (nGrain - 0.5) * 0.2;
      r = 0.11 * v;
      g = 0.085 * v;
      b = 0.105 * v;
    }
  }

  if (wy <= groundY + 0.35) {
    r *= 0.82;
    g *= 0.82;
    b *= 0.82;
  }

  return [Math.min(1, Math.max(0, r)), Math.min(1, Math.max(0, g)), Math.min(1, Math.max(0, b))];
}

function getCaveRockMaterial(tierKey) {
  const { stoneBump, stoneRough } = getProceduralPBRTextures();
  if (tierKey === 5) {
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.86,
      metalness: 0.12,
      bumpMap: stoneBump,
      bumpScale: 0.068,
      roughnessMap: stoneRough,
      emissive: '#3D0D05',
      emissiveIntensity: 0.28,
    });
  }
  if (tierKey === 'frozen') {
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.34,
      metalness: 0.18,
      bumpMap: stoneBump,
      bumpScale: 0.032,
      roughnessMap: stoneRough,
    });
  }
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: tierKey === 4 || tierKey === 'deep_dark' ? 0.84 : 0.91,
    metalness: tierKey >= 4 || tierKey === 'deep_dark' ? 0.14 : 0.06,
    bumpMap: stoneBump,
    bumpScale: 0.068,
    roughnessMap: stoneRough,
  });
}

function buildTier5LavaMesh(caveData) {
  if (caveData.tier !== 5 || caveData.lavaCells.size === 0) return null;
  const pos = [];
  const col = [];
  const idx = [];
  const { seedNum } = caveData;

  for (const key of caveData.lavaCells) {
    const [ix, iz] = key.split(',').map(Number);
    const wx0 = ORIGIN_X + ix * VOXEL_SIZE;
    const wz0 = ORIGIN_Z + iz * VOXEL_SIZE;
    const wx1 = wx0 + VOXEL_SIZE;
    const wz1 = wz0 + VOXEL_SIZE;

    const corners = [
      [wx0, wz0],
      [wx1, wz0],
      [wx1, wz1],
      [wx0, wz1],
    ];
    const baseV = pos.length / 3;
    for (const [cx, cz] of corners) {
      const gy = getCaveFloorYAtWorld(caveData, cx, cz) - 0.08;
      const n = noise3D(cx * 0.4, 3.1, cz * 0.4, seedNum + 601);
      pos.push(cx, gy + (n - 0.5) * 0.06, cz);
      col.push(1.0, 0.36 + n * 0.46, 0.04 + n * 0.12);
    }
    idx.push(baseV, baseV + 2, baseV + 1, baseV, baseV + 3, baseV + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    emissive: '#FF4500',
    emissiveIntensity: 1.45,
    roughness: 0.3,
    metalness: 0.05,
  });
  return new THREE.Mesh(geo, mat);
}

function buildSulfurPoolMesh(caveData) {
  if (caveData.tierKey !== 'sulfur' || !caveData.sulfurCells || caveData.sulfurCells.size === 0) return null;
  const pos = [];
  const col = [];
  const idx = [];
  const { seedNum } = caveData;

  for (const key of caveData.sulfurCells) {
    const [ix, iz] = key.split(',').map(Number);
    const wx0 = ORIGIN_X + ix * VOXEL_SIZE;
    const wz0 = ORIGIN_Z + iz * VOXEL_SIZE;
    const wx1 = wx0 + VOXEL_SIZE;
    const wz1 = wz0 + VOXEL_SIZE;

    const corners = [
      [wx0, wz0],
      [wx1, wz0],
      [wx1, wz1],
      [wx0, wz1],
    ];
    const baseV = pos.length / 3;
    for (const [cx, cz] of corners) {
      const gy = getCaveFloorYAtWorld(caveData, cx, cz) - 0.07;
      const n = noise3D(cx * 0.48, 2.5, cz * 0.48, seedNum + 643);
      pos.push(cx, gy + (n - 0.5) * 0.04, cz);
      col.push(0.68 + n * 0.25, 0.85 + n * 0.15, 0.08 + n * 0.08);
    }
    idx.push(baseV, baseV + 2, baseV + 1, baseV, baseV + 3, baseV + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    emissive: '#84CC16',
    emissiveIntensity: 0.52,
    roughness: 0.2,
    metalness: 0.08,
    transparent: true,
    opacity: 0.9,
  });
  return new THREE.Mesh(geo, mat);
}

// Primary Polygonal Cave Builder
export function buildCulledCaveMeshes(caveData) {
  const {
    nx: NX,
    ny: NY,
    nz: NZ,
    tier: tierKey,
    seedNum,
    floorMask,
    extFloorHeight,
    extCeilHeight,
    sdf2D,
    lavaCells,
    obsidianCells,
    sulfurCells,
  } = caveData;

  const VX = NX + 1;
  const VY = NY + 1;
  const VZ = NZ + 1;
  const vIndex = (x, y, z) => (y * VZ + z) * VX + x;

  // 1. Pre-mark active columns touching open cave space (major speed win: skips ~75% solid mountain volume)
  const activeCol = new Uint8Array(NX * NZ);
  for (let z = 0; z < NZ; z++) {
    for (let x = 0; x < NX; x++) {
      let near = false;
      for (let dz = -1; dz <= 1 && !near; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = x + dx;
          const cz = z + dz;
          if (cx >= 0 && cx < NX && cz >= 0 && cz < NZ && floorMask[cz * NX + cx]) {
            near = true;
            break;
          }
        }
      }
      if (near) activeCol[z * NX + x] = 1;
    }
  }

  // Active grid vertices that belong to any active cell
  const activeVertXZ = new Uint8Array(VX * VZ);
  for (let z = 0; z < NZ; z++) {
    for (let x = 0; x < NX; x++) {
      if (!activeCol[z * NX + x]) continue;
      activeVertXZ[z * VX + x] = 1;
      activeVertXZ[z * VX + (x + 1)] = 1;
      activeVertXZ[(z + 1) * VX + x] = 1;
      activeVertXZ[(z + 1) * VX + (x + 1)] = 1;
    }
  }

  // 2. Evaluate continuous 3D Rock Scalar Field ONLY at active columns
  const field = new Float32Array(VX * VY * VZ);
  field.fill(-4.0);

  const vertSdf = new Float32Array(VX * VZ);
  const vertFloorY = new Float32Array(VX * VZ);
  const vertCeilY = new Float32Array(VX * VZ);

  for (let vz = 0; vz < VZ; vz++) {
    for (let vx = 0; vx < VX; vx++) {
      const xzIdx = vz * VX + vx;
      if (!activeVertXZ[xzIdx]) continue;

      // Average the 4 adjacent cells cleanly
      let sSum = 0;
      let fSum = 0;
      let cSum = 0;
      let cnt = 0;
      for (let dz = -1; dz <= 0; dz++) {
        for (let dx = -1; dx <= 0; dx++) {
          const cx = vx + dx;
          const cz = vz + dz;
          if (cx >= 0 && cx < NX && cz >= 0 && cz < NZ) {
            const ci = cz * NX + cx;
            sSum += sdf2D[ci];
            fSum += extFloorHeight[ci];
            cSum += extCeilHeight[ci];
            cnt += 1;
          }
        }
      }
      const dWall = cnt > 0 ? sSum / cnt : -2.0;
      const avgFY = ORIGIN_Y + (cnt > 0 ? fSum / cnt : BASE_FLOOR_IY) * VOXEL_Y;
      const avgCY = ORIGIN_Y + (cnt > 0 ? cSum / cnt : BASE_FLOOR_IY + 5) * VOXEL_Y;
      const wx = ORIGIN_X + vx * VOXEL_SIZE;
      const wz = ORIGIN_Z + vz * VOXEL_SIZE;

      vertSdf[xzIdx] = dWall;
      vertFloorY[xzIdx] = avgFY + getFloorMicroRelief(seedNum, wx, wz);
      vertCeilY[xzIdx] = avgCY;
    }
  }

  for (let vz = 0; vz < VZ; vz++) {
    const wz = ORIGIN_Z + vz * VOXEL_SIZE;
    for (let vx = 0; vx < VX; vx++) {
      const xzIdx = vz * VX + vx;
      if (!activeVertXZ[xzIdx]) continue;
      const wx = ORIGIN_X + vx * VOXEL_SIZE;

      const dWall = vertSdf[xzIdx];
      const fY = vertFloorY[xzIdx];
      const cY = vertCeilY[xzIdx];
      const isOuterShellXZ = vx <= 1 || vx >= VX - 2 || vz >= VZ - 2;
      const isEntranceMouth = vz <= 1 && Math.abs(wx) <= 1.65;

      for (let vy = 0; vy < VY; vy++) {
        const vi = vIndex(vx, vy, vz);
        if (vy === 0 || vy >= VY - 1 || isOuterShellXZ || (vz === 0 && !isEntranceMouth)) {
          field[vi] = -4.0;
          continue;
        }

        const wy = ORIGIN_Y + vy * VOXEL_Y;
        const dFloor = wy - fY;
        const dCeil = cY - wy;

        if (isEntranceMouth) {
          // Clean smooth opening to elevator rear doorway (y in [0, 3.0m])
          const portalArch = Math.min(1.65 - Math.abs(wx), dFloor * 1.35, 3.15 - wy);
          field[vi] = portalArch;
          continue;
        }

        // Arched organic tunnel cross-section (softens 90-degree ceiling corners into natural cave vaults)
        let d = Math.min(dWall, dFloor * 1.15, dCeil * 0.95);
        if (dWall > 0 && dCeil > 0 && dWall < 1.35 && dCeil < 1.65) {
          const rw = 1.0 - dWall / 1.35;
          const rc = 1.0 - dCeil / 1.65;
          d -= 0.42 * rw * rc;
        }
        if (dWall > 0 && dFloor > 0 && dWall < 0.85 && dFloor < 0.9) {
          const rw = 1.0 - dWall / 0.85;
          const rf = 1.0 - dFloor / 0.9;
          d -= 0.16 * rw * rf;
        }

        // Seeded 3D rocky vertex displacement inside the scalar field
        if (dFloor > 0.35 && wz > ORIGIN_Z + 2.2) {
          const nCoarse = noise3D(wx * 0.18, wy * 0.22, wz * 0.18, seedNum + 503) - 0.5;
          const nDetail = noise3D(wx * 0.46, wy * 0.54, wz * 0.46, seedNum + 709) - 0.5;
          // Attenuate inward bump inside tight passages so corridors stay passable
          const squeeze = dWall < 1.1 ? 0.55 : 1.0;
          d += (nCoarse * 0.88 + nDetail * 0.46) * squeeze;
        }

        field[vi] = d;
      }
    }
  }

  // 3. Extract Iso-Surface via Marching Tetrahedra in spatial chunks (20x20 cells = 6x6 chunks)
  const CHUNK_SIZE = 20;
  const CHUNKS_X = Math.ceil(NX / CHUNK_SIZE);
  const CHUNKS_Z = Math.ceil(NZ / CHUNK_SIZE);

  const group = new THREE.Group();
  const sharedMat = getCaveRockMaterial(tierKey);
  let totalTriangles = 0;

  const cornerPos = Array.from({ length: 8 }, () => [0, 0, 0]);
  const cornerVal = new Float32Array(8);
  const edgeCache = new Map();

  for (let czIdx = 0; czIdx < CHUNKS_Z; czIdx++) {
    for (let cxIdx = 0; cxIdx < CHUNKS_X; cxIdx++) {
      const xStart = cxIdx * CHUNK_SIZE;
      const xEnd = Math.min(NX, xStart + CHUNK_SIZE);
      const zStart = czIdx * CHUNK_SIZE;
      const zEnd = Math.min(NZ, zStart + CHUNK_SIZE);

      const pos = [];
      const col = [];
      const index = [];
      edgeCache.clear();

      const getInterpVertex = (x, y, z, cA, cB) => {
        const va = cornerVal[cA];
        const vb = cornerVal[cB];
        const ca = TET_CORNERS[cA];
        const cb = TET_CORNERS[cB];

        // Global grid vertex coords for shared edge key
        const gax = x + ca[0];
        const gay = y + ca[1];
        const gaz = z + ca[2];
        const gbx = x + cb[0];
        const gby = y + cb[1];
        const gbz = z + cb[2];

        const idA = (gay * VZ + gaz) * VX + gax;
        const idB = (gby * VZ + gbz) * VX + gbx;
        const key = idA < idB ? `${idA}_${idB}` : `${idB}_${idA}`;

        const cached = edgeCache.get(key);
        if (cached !== undefined) return cached;

        const denom = vb - va;
        const t = Math.abs(denom) > 1e-6 ? Math.max(0.02, Math.min(0.98, -va / denom)) : 0.5;
        const pa = cornerPos[cA];
        const pb = cornerPos[cB];

        const wx = pa[0] + (pb[0] - pa[0]) * t;
        const wy = pa[1] + (pb[1] - pa[1]) * t;
        const wz = pa[2] + (pb[2] - pa[2]) * t;

        const gCell = worldToGrid(wx, wz);
        const cKey = `${gCell.ix},${gCell.iz}`;
        const lavaNear = lavaCells.has(cKey);
        const obsidianNear = obsidianCells.has(cKey);
        const sulfurNear = Boolean(sulfurCells && sulfurCells.has(cKey));
        const groundY = ORIGIN_Y + extFloorHeight[Math.max(0, Math.min(NZ - 1, gCell.iz)) * NX + Math.max(0, Math.min(NX - 1, gCell.ix))] * VOXEL_Y;
        const [r, g, b] = computeGeologicalVertexColor(
          tierKey,
          wx,
          wy,
          wz,
          groundY,
          seedNum,
          lavaNear,
          obsidianNear,
          sulfurNear
        );

        const newIdx = pos.length / 3;
        pos.push(wx, wy, wz);
        col.push(r, g, b);
        edgeCache.set(key, newIdx);
        return newIdx;
      };

      const emitTriWithGradWinding = (i0, i1, i2, gradX, gradY, gradZ) => {
        const ax = pos[i0 * 3];
        const ay = pos[i0 * 3 + 1];
        const az = pos[i0 * 3 + 2];
        const bx = pos[i1 * 3] - ax;
        const by = pos[i1 * 3 + 1] - ay;
        const bz = pos[i1 * 3 + 2] - az;
        const cx = pos[i2 * 3] - ax;
        const cy = pos[i2 * 3 + 1] - ay;
        const cz = pos[i2 * 3 + 2] - az;

        const nx = by * cz - bz * cy;
        const ny = bz * cx - bx * cz;
        const nz = bx * cy - by * cx;

        // Orient triangle normal along scalar gradient (rock < 0 -> cave air > 0)
        if (nx * gradX + ny * gradY + nz * gradZ >= 0) {
          index.push(i0, i1, i2);
        } else {
          index.push(i0, i2, i1);
        }
        totalTriangles += 1;
      };

      for (let z = zStart; z < zEnd; z++) {
        for (let x = xStart; x < xEnd; x++) {
          if (!activeCol[z * NX + x]) continue;

          // Compute generous Y bounds across 3x3 neighbors so steep floor/wall transitions never clip cells
          let localMinF = extFloorHeight[z * NX + x];
          let localMaxC = extCeilHeight[z * NX + x];
          for (let dz = -1; dz <= 1; dz++) {
            const nz = z + dz;
            if (nz < 0 || nz >= NZ) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx;
              if (nx < 0 || nx >= NX) continue;
              const ni = nz * NX + nx;
              if (extFloorHeight[ni] < localMinF) localMinF = extFloorHeight[ni];
              if (extCeilHeight[ni] > localMaxC) localMaxC = extCeilHeight[ni];
            }
          }
          const minY = Math.max(0, Math.floor(localMinF) - 4);
          const maxY = Math.min(NY - 1, Math.ceil(localMaxC) + 4);

          const wx0 = ORIGIN_X + x * VOXEL_SIZE;
          const wx1 = wx0 + VOXEL_SIZE;
          const wz0 = ORIGIN_Z + z * VOXEL_SIZE;
          const wz1 = wz0 + VOXEL_SIZE;

          for (let y = minY; y <= maxY; y++) {
            const wy0 = ORIGIN_Y + y * VOXEL_Y;
            const wy1 = wy0 + VOXEL_Y;

            cornerVal[0] = field[vIndex(x, y, z)];
            cornerVal[1] = field[vIndex(x + 1, y, z)];
            cornerVal[2] = field[vIndex(x + 1, y + 1, z)];
            cornerVal[3] = field[vIndex(x, y + 1, z)];
            cornerVal[4] = field[vIndex(x, y, z + 1)];
            cornerVal[5] = field[vIndex(x + 1, y, z + 1)];
            cornerVal[6] = field[vIndex(x + 1, y + 1, z + 1)];
            cornerVal[7] = field[vIndex(x, y + 1, z + 1)];

            let hasAir = false;
            let hasRock = false;
            for (let k = 0; k < 8; k++) {
              if (cornerVal[k] > 0) hasAir = true;
              else hasRock = true;
            }
            if (!hasAir || !hasRock) continue;

            cornerPos[0][0] = wx0; cornerPos[0][1] = wy0; cornerPos[0][2] = wz0;
            cornerPos[1][0] = wx1; cornerPos[1][1] = wy0; cornerPos[1][2] = wz0;
            cornerPos[2][0] = wx1; cornerPos[2][1] = wy1; cornerPos[2][2] = wz0;
            cornerPos[3][0] = wx0; cornerPos[3][1] = wy1; cornerPos[3][2] = wz0;
            cornerPos[4][0] = wx0; cornerPos[4][1] = wy0; cornerPos[4][2] = wz1;
            cornerPos[5][0] = wx1; cornerPos[5][1] = wy0; cornerPos[5][2] = wz1;
            cornerPos[6][0] = wx1; cornerPos[6][1] = wy1; cornerPos[6][2] = wz1;
            cornerPos[7][0] = wx0; cornerPos[7][1] = wy1; cornerPos[7][2] = wz1;

            const tets = ((x + y + z) & 1) === 0 ? TETS_EVEN : TETS_ODD;
            for (let ti = 0; ti < 5; ti++) {
              const tet = tets[ti];
              const ins = [];
              const outs = [];
              for (let k = 0; k < 4; k++) {
                const c = tet[k];
                if (cornerVal[c] > 0) ins.push(c);
                else outs.push(c);
              }
              if (ins.length === 0 || outs.length === 0) continue;

              // Exact linear scalar gradient inside this tetrahedron ensures zero flipped triangles
              const p0 = cornerPos[tet[0]];
              const p1 = cornerPos[tet[1]];
              const p2 = cornerPos[tet[2]];
              const p3 = cornerPos[tet[3]];
              const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
              const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
              const e3x = p3[0] - p0[0], e3y = p3[1] - p0[1], e3z = p3[2] - p0[2];

              const c23x = e2y * e3z - e2z * e3y;
              const c23y = e2z * e3x - e2x * e3z;
              const c23z = e2x * e3y - e2y * e3x;

              const c31x = e3y * e1z - e3z * e1y;
              const c31y = e3z * e1x - e3x * e1z;
              const c31z = e3x * e1y - e3y * e1x;

              const c12x = e1y * e2z - e1z * e2y;
              const c12y = e1z * e2x - e1x * e2z;
              const c12z = e1x * e2y - e1y * e2x;

              const det = e1x * c23x + e1y * c23y + e1z * c23z;
              const dv1 = cornerVal[tet[1]] - cornerVal[tet[0]];
              const dv2 = cornerVal[tet[2]] - cornerVal[tet[0]];
              const dv3 = cornerVal[tet[3]] - cornerVal[tet[0]];

              let dx = (dv1 * c23x + dv2 * c31x + dv3 * c12x) * (det >= 0 ? 1 : -1);
              let dy = (dv1 * c23y + dv2 * c31y + dv3 * c12y) * (det >= 0 ? 1 : -1);
              let dz = (dv1 * c23z + dv2 * c31z + dv3 * c12z) * (det >= 0 ? 1 : -1);

              if (dx * dx + dy * dy + dz * dz < 1e-10) {
                let airX = 0, airY = 0, airZ = 0, rockX = 0, rockY = 0, rockZ = 0;
                for (const c of ins) {
                  airX += cornerPos[c][0]; airY += cornerPos[c][1]; airZ += cornerPos[c][2];
                }
                for (const c of outs) {
                  rockX += cornerPos[c][0]; rockY += cornerPos[c][1]; rockZ += cornerPos[c][2];
                }
                dx = airX / ins.length - rockX / outs.length;
                dy = airY / ins.length - rockY / outs.length;
                dz = airZ / ins.length - rockZ / outs.length;
              }

              if (ins.length === 1) {
                const a = ins[0];
                const v0 = getInterpVertex(x, y, z, a, outs[0]);
                const v1 = getInterpVertex(x, y, z, a, outs[1]);
                const v2 = getInterpVertex(x, y, z, a, outs[2]);
                emitTriWithGradWinding(v0, v1, v2, dx, dy, dz);
              } else if (outs.length === 1) {
                const r = outs[0];
                const v0 = getInterpVertex(x, y, z, ins[0], r);
                const v1 = getInterpVertex(x, y, z, ins[1], r);
                const v2 = getInterpVertex(x, y, z, ins[2], r);
                emitTriWithGradWinding(v0, v1, v2, dx, dy, dz);
              } else {
                const a0 = ins[0], a1 = ins[1], r0 = outs[0], r1 = outs[1];
                const v00 = getInterpVertex(x, y, z, a0, r0);
                const v01 = getInterpVertex(x, y, z, a0, r1);
                const v10 = getInterpVertex(x, y, z, a1, r0);
                const v11 = getInterpVertex(x, y, z, a1, r1);
                emitTriWithGradWinding(v00, v01, v11, dx, dy, dz);
                emitTriWithGradWinding(v00, v11, v10, dx, dy, dz);
              }
            }
          }
        }
      }

      if (pos.length > 0 && index.length > 0) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(index);
        geo.computeVertexNormals();

        // Generate dominant-axis planar world UVs for seamless cave PBR bump/roughness maps
        const normAttr = geo.attributes.normal;
        const vCount = pos.length / 3;
        const uvArr = new Float32Array(vCount * 2);
        for (let vi = 0; vi < vCount; vi++) {
          const vx = pos[vi * 3];
          const vy = pos[vi * 3 + 1];
          const vz = pos[vi * 3 + 2];
          const nx = Math.abs(normAttr.getX(vi));
          const ny = Math.abs(normAttr.getY(vi));
          const nz = Math.abs(normAttr.getZ(vi));
          if (ny >= nx && ny >= nz) {
            uvArr[vi * 2] = vx * 0.42;
            uvArr[vi * 2 + 1] = vz * 0.42;
          } else if (nx >= nz) {
            uvArr[vi * 2] = vz * 0.42;
            uvArr[vi * 2 + 1] = vy * 0.42;
          } else {
            uvArr[vi * 2] = vx * 0.42;
            uvArr[vi * 2 + 1] = vy * 0.42;
          }
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        geo.computeBoundingBox();
        geo.computeBoundingSphere();

        const mesh = new THREE.Mesh(geo, sharedMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
  }

  // Tier 5 molten lava pools & Special Tier Sulfur acid pools (no old mineshafts)
  const lavaMesh = buildTier5LavaMesh(caveData);
  if (lavaMesh) {
    group.add(lavaMesh);
  }

  const sulfurMesh = buildSulfurPoolMesh(caveData);
  if (sulfurMesh) {
    group.add(sulfurMesh);
  }

  return {
    group,
    lavaMesh,
    sulfurMesh,
    emittedFaces: totalTriangles,
    drawCalls: group.children.length,
  };
}

// ============================================================================
// MINIMAP RENDERER (FOR 3D ELEVATOR MONITOR & STATUS)
// ============================================================================
export function renderCaveMinimap(canvas, caveData, exploredKeys, playerWorldPos, placedGlowsticks = [], rocks = []) {
  if (!canvas || !caveData) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#090D16';
  ctx.fillRect(0, 0, w, h);

  const cellW = w / caveData.nx;
  const cellH = h / caveData.nz;
  const explored = new Set(exploredKeys || []);

  for (let z = 0; z < caveData.nz; z++) {
    for (let x = 0; x < caveData.nx; x++) {
      const cIdx = z * caveData.nx + x;
      const isOpen = caveData.floorMask[cIdx] === 1;
      const isExp = explored.has(`${x},${z}`);
      if (!isExp) {
        if (isOpen) {
          ctx.fillStyle = 'rgba(30, 41, 59, 0.42)';
          ctx.fillRect(x * cellW, z * cellH, Math.ceil(cellW), Math.ceil(cellH));
        }
        continue;
      }

      if (!isOpen) {
        ctx.fillStyle = '#1E293B';
      } else if (caveData.lavaCells.has(`${x},${z}`)) {
        ctx.fillStyle = '#F97316';
      } else if (caveData.sulfurCells && caveData.sulfurCells.has(`${x},${z}`)) {
        ctx.fillStyle = '#A3E635';
      } else {
        const fy = caveData.floorHeight[cIdx];
        const shade = Math.max(70, Math.min(165, Math.round(78 + (fy - 4) * 6.5)));
        ctx.fillStyle = caveData.tierKey === 'frozen'
          ? `rgb(${Math.round(shade * 0.72)}, ${Math.min(220, shade + 24)}, ${Math.min(245, shade + 46)})`
          : `rgb(${shade}, ${shade + 12}, ${shade + 26})`;
      }
      ctx.fillRect(x * cellW, z * cellH, Math.ceil(cellW), Math.ceil(cellH));
    }
  }

  for (const s of caveData.stalagmites || []) {
    if (!explored.has(`${s.ix},${s.iz}`)) continue;
    ctx.fillStyle = '#D97706';
    ctx.fillRect(s.ix * cellW, s.iz * cellH, Math.max(2, cellW), Math.max(2, cellH));
  }

  for (const r of rocks || []) {
    if (!r.alive) continue;
    const { ix, iz } = worldToGrid(r.basePos.x, r.basePos.z);
    if (!explored.has(`${ix},${iz}`)) continue;
    ctx.fillStyle = '#34D399';
    ctx.fillRect(ix * cellW, iz * cellH, Math.max(2.2, cellW * 1.2), Math.max(2.2, cellH * 1.2));
  }

  for (const gs of placedGlowsticks || []) {
    const { ix, iz } = worldToGrid(gs.pos.x, gs.pos.z);
    ctx.fillStyle = '#22D3EE';
    ctx.beginPath();
    ctx.arc((ix + 0.5) * cellW, (iz + 0.5) * cellH, Math.max(2.4, cellW * 1.0), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#38BDF8';
  ctx.fillRect((ELEVATOR_DOOR_IX - 1) * cellW, 0, Math.max(6, cellW * 4), Math.max(5, cellH * 2.5));

  if (playerWorldPos) {
    const { ix, iz } = worldToGrid(playerWorldPos.x, playerWorldPos.z);
    if (ix >= 0 && ix < caveData.nx && iz >= 0 && iz < caveData.nz) {
      ctx.fillStyle = '#FEF08A';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc((ix + 0.5) * cellW, (iz + 0.5) * cellH, Math.max(3.6, cellW * 1.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
}
