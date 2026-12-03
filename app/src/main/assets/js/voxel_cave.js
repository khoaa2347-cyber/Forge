import * as THREE from '../vendor/three.module.min.js';

export const VOXEL_SIZE = 1.6;
export const VOXEL_Y = 0.8; // Half-slab vertical step (0.8m) for smooth up/down cave slopes
export const GRID_NX = 120; // 120 * 1.6 = 192.0m wide
export const GRID_NY = 26;  // 26 * 0.8 = 20.8m vertical range
export const GRID_NZ = 120; // 120 * 1.6 = 192.0m deep
export const ORIGIN_X = -(GRID_NX * VOXEL_SIZE) / 2; // -96.0
export const BASE_FLOOR_IY = 10; // iy=0..9 solid beneath entrance -> top surface at y = 0.0m
export const ORIGIN_Y = -BASE_FLOOR_IY * VOXEL_Y; // -8.0m
export const ORIGIN_Z = 19.6; // iz=0 starts right outside rear elevator door
export const ELEVATOR_DOOR_IX = Math.floor(GRID_NX / 2) - 1; // 59 (doorway ix=59..60 -> world x in [-1.6, 1.6])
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

const BLOCK_DEFS = {
  [BLOCK.STONE]: { base: '#7B7D82', alt: '#65686E', hi: '#92959B', roughness: 0.9, metalness: 0.05 },
  [BLOCK.COBBLE]: { base: '#696A6F', alt: '#4D4E53', hi: '#85878D', roughness: 0.94, metalness: 0.04, cobble: true },
  [BLOCK.GRANITE]: { base: '#9B6556', alt: '#7E4D40', hi: '#BA8373', roughness: 0.88, metalness: 0.06 },
  [BLOCK.DIORITE]: { base: '#CFCFC9', alt: '#9E9E98', hi: '#EBEBE4', roughness: 0.86, metalness: 0.05, speckle: true },
  [BLOCK.ANDESITE]: { base: '#5E6268', alt: '#494C52', hi: '#757980', roughness: 0.9, metalness: 0.06 },
  [BLOCK.DEEPSLATE]: { base: '#2D2F36', alt: '#1D1F25', hi: '#41444E', roughness: 0.82, metalness: 0.14, layered: true },
  [BLOCK.OBSIDIAN]: { base: '#1E142D', alt: '#120A1E', hi: '#4C2A78', roughness: 0.28, metalness: 0.42 },
  [BLOCK.LAVA]: { base: '#FF5A1F', alt: '#FACC15', hi: '#EA580C', emissive: '#FF4500', emissiveIntensity: 1.55, roughness: 0.35, metalness: 0.0 },
  [BLOCK.AMETHYST]: { base: '#7E3AF2', alt: '#5B21B6', hi: '#C084FC', emissive: '#6D28D9', emissiveIntensity: 0.52, roughness: 0.24, metalness: 0.32 },
  [BLOCK.WOOD_BEAM]: { base: '#6F4827', alt: '#4E3119', hi: '#8C5E35', roughness: 0.88, metalness: 0.03, plank: true },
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

// Fast deterministic 3D smooth value noise
function hash3(ix, iy, iz, seedNum) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177) + Math.imul(seedNum, 1597334677);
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

// 16x16 procedural pixel-art CanvasTexture per block type (cached globally)
const cachedBlockMaterials = new Map();

function createBlockTexture(blockId) {
  if (typeof document === 'undefined') return null;
  const def = BLOCK_DEFS[blockId] || BLOCK_DEFS[BLOCK.STONE];
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  const rng = createRng(blockId * 7919 + 42);

  ctx.fillStyle = def.base;
  ctx.fillRect(0, 0, 16, 16);

  for (let py = 0; py < 16; py++) {
    for (let px = 0; px < 16; px++) {
      const r = rng();
      if (def.layered) {
        if (py % 4 === 0 || (r < 0.25 && py % 2 === 0)) ctx.fillStyle = def.alt;
        else if (r > 0.85) ctx.fillStyle = def.hi;
        else continue;
      } else if (def.cobble) {
        if ((px % 5 === 0 && py < 10) || py % 5 === 0 || r < 0.24) ctx.fillStyle = def.alt;
        else if (r > 0.82) ctx.fillStyle = def.hi;
        else continue;
      } else if (def.plank) {
        if (px === 0 || px === 8 || r < 0.22) ctx.fillStyle = def.alt;
        else if (r > 0.84) ctx.fillStyle = def.hi;
        else continue;
      } else if (def.speckle) {
        if (r < 0.24) ctx.fillStyle = def.alt;
        else if (r > 0.78) ctx.fillStyle = def.hi;
        else continue;
      } else {
        if (r < 0.22) ctx.fillStyle = def.alt;
        else if (r > 0.84) ctx.fillStyle = def.hi;
        else continue;
      }
      ctx.fillRect(px, py, 1, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function getBlockMaterial(blockId) {
  if (cachedBlockMaterials.has(blockId)) {
    return cachedBlockMaterials.get(blockId);
  }
  const def = BLOCK_DEFS[blockId] || BLOCK_DEFS[BLOCK.STONE];
  const tex = createBlockTexture(blockId);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: tex ? '#FFFFFF' : def.base,
    vertexColors: true,
    roughness: def.roughness,
    metalness: def.metalness,
    emissive: def.emissive || '#000000',
    emissiveIntensity: def.emissiveIntensity || 0,
    flatShading: true,
  });
  cachedBlockMaterials.set(blockId, mat);
  return mat;
}

export function worldToGrid(wx, wz) {
  const ix = Math.floor((wx - ORIGIN_X) / VOXEL_SIZE);
  const iz = Math.floor((wz - ORIGIN_Z) / VOXEL_SIZE);
  return { ix, iz };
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

export function getCaveFloorYAtWorld(caveData, wx, wz) {
  if (!caveData) return 0;
  const { ix, iz } = worldToGrid(wx, wz);
  if (ix < 0 || ix >= caveData.nx || iz < 0 || iz >= caveData.nz) return 0;
  const cIdx = iz * caveData.nx + ix;
  if (!caveData.floorMask[cIdx]) return 0;
  return ORIGIN_Y + caveData.floorHeight[cIdx] * VOXEL_Y;
}

export function generateVoxelCave(worldSeed, tierNum) {
  const seedKey = `${worldSeed}_tier_${tierNum}`;
  const seedNum = hashSeedString(seedKey);
  const rng = createRng(seedNum);

  const NX = GRID_NX;
  const NY = GRID_NY;
  const NZ = GRID_NZ;
  const total = NX * NY * NZ;
  const grid = new Uint8Array(total);
  const idx = (x, y, z) => (y * NZ + z) * NX + x;

  const baseBlock =
    tierNum >= 4 ? BLOCK.DEEPSLATE : tierNum === 3 ? BLOCK.ANDESITE : BLOCK.STONE;
  grid.fill(baseBlock);

  const pickGeologyBlock = (ix, iy, iz) => {
    const n1 = noise3D(ix * 0.14, iy * 0.18, iz * 0.14, seedNum + 11);
    const n2 = noise3D(ix * 0.16 + 31, iy * 0.16, iz * 0.16 + 17, seedNum + 29);

    if (tierNum === 1) {
      return n1 > 0.58 ? BLOCK.COBBLE : BLOCK.STONE;
    }
    if (tierNum === 2) {
      if (n1 < 0.34) return BLOCK.GRANITE;
      if (n1 > 0.67) return BLOCK.DIORITE;
      if (n2 > 0.56) return BLOCK.ANDESITE;
      return BLOCK.STONE;
    }
    if (tierNum === 3) {
      // Transition: Granite/Diorite/Andesite mixing heavily with Deepslate lower down
      if (iy <= 8 || n2 > 0.45) return BLOCK.DEEPSLATE;
      if (n1 < 0.32) return BLOCK.GRANITE;
      if (n1 > 0.66) return BLOCK.DIORITE;
      return BLOCK.ANDESITE;
    }
    return BLOCK.DEEPSLATE;
  };

  // 2D floor & ceiling heightmaps (in VOXEL_Y = 0.8m slabs)
  const floorMask = new Uint8Array(NX * NZ);
  const floorHeight = new Uint8Array(NX * NZ);
  const ceilHeight = new Uint8Array(NX * NZ);
  floorHeight.fill(BASE_FLOOR_IY);
  ceilHeight.fill(BASE_FLOOR_IY + 5);

  const carveDisk = (cx, cz, radius, targetFloorY, roomAirSlabs) => {
    const rCeil = Math.ceil(radius + 0.5);
    const baseFY = Math.max(3, Math.min(NY - 7, Math.round(targetFloorY)));
    for (let dz = -rCeil; dz <= rCeil; dz++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const x = Math.round(cx + dx);
        const z = Math.round(cz + dz);
        if (x < 2 || x >= NX - 2 || z < 2 || z >= NZ - 2) continue;
        // Keep entrance landing around elevator door safe & steady
        if (z <= 3 && (x < 58 || x > 61)) continue;

        const d = Math.hypot(dx, dz);
        const jitter = (noise3D(x * 0.42, 2.1, z * 0.42, seedNum + 71) - 0.5) * 0.55;
        if (d <= radius + jitter) {
          const cIdx = z * NX + x;
          const centerFactor = Math.max(0, 1 - d / (radius + 0.7));
          const airSlabs = Math.max(4, Math.min(11, Math.round(4 + centerFactor * (roomAirSlabs - 4))));
          // Subtle natural floor bowl/ridge variation inside wide chambers
          const microSlope = radius > 2.4 && d > 1.8 && d > radius * 0.72 ? 1 : 0;
          const localFY = Math.max(3, Math.min(NY - 6, baseFY + microSlope));

          if (floorMask[cIdx] === 0) {
            floorMask[cIdx] = 1;
            floorHeight[cIdx] = localFY;
            ceilHeight[cIdx] = Math.min(NY - 1, localFY + airSlabs);
          } else {
            // Smoothly merge overlapping tunnels so junctions form walkable slopes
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

  // 2. Random Walker Cave Carvers ("Sâu Đào Hầm") with elevation slopes & many narrow side tunnels
  const walkers = [
    { x: 59.5, z: 7.5, angle: Math.PI * 0.5, y: BASE_FLOOR_IY, slope: -0.18, len: 74, radius: 1.85, isMain: true },
    { x: 58.2, z: 7.0, angle: Math.PI * 0.72, y: BASE_FLOOR_IY, slope: 0.14, len: 68, radius: 1.7, isMain: true },
    { x: 60.8, z: 7.0, angle: Math.PI * 0.28, y: BASE_FLOOR_IY, slope: -0.12, len: 68, radius: 1.7, isMain: true },
    { x: 57.5, z: 6.5, angle: Math.PI * 0.88, y: BASE_FLOOR_IY, slope: 0.16, len: 58, radius: 1.55, isMain: true },
    { x: 61.5, z: 6.5, angle: Math.PI * 0.12, y: BASE_FLOOR_IY, slope: -0.16, len: 58, radius: 1.55, isMain: true },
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
      // Winding meander via 3D noise + random turn
      const steer =
        (noise3D(x * 0.18, step * 0.14, z * 0.18, seedNum + 97) - 0.5) * (w.isMain ? 0.85 : 1.15) +
        (rng() - 0.5) * 0.42;
      angle += steer;

      x += Math.cos(angle) * 1.1;
      z += Math.sin(angle) * 1.1;

      // Soft bounce back from perimeter walls so tunnels keep winding inside 120x120
      if (x < 5) angle = (rng() - 0.5) * 0.85;
      else if (x > NX - 6) angle = Math.PI + (rng() - 0.5) * 0.85;
      if (z < 6) angle = Math.PI / 2 + (rng() - 0.5) * 0.85;
      else if (z > NZ - 6) angle = -Math.PI / 2 + (rng() - 0.5) * 0.85;

      x = Math.max(3.5, Math.min(NX - 4.5, x));
      z = Math.max(4.5, Math.min(NZ - 4.5, z));

      // Up & Down slope progression (clamped to smooth walkable step <= 0.42 slab/step)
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

      // Carve wide multi-tier cathedral chambers periodically
      if (step > 6 && step % 17 === 0 && chamberCenters.length < 30 && rng() < 0.72) {
        const roomR = 2.9 + rng() * 2.1;
        carveDisk(x, z, roomR, curY, 8.2 + rng() * 2.4);
        chamberCenters.push({ x: Math.round(x), z: Math.round(z), y: Math.round(curY), r: roomR });
      }

      // Frequently fork many smaller narrow tunnels ("đường nhỏ") climbing up or diving down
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
          radius: 1.08 + rng() * 0.32, // narrower side passages (~3.2m wide)
          isMain: false,
        });
        totalWalkersSpawned += 1;
      }
    }
  }

  // 3. Pin entrance doorway at iz=0..3 BEFORE relaxing so entrance always connects cleanly to the cabin floor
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

  // Monotonic Pairwise Edge Relaxation: strictly decreases ∑(Δh)² until EVERY adjacent open cell pair
  // differs by at most 1 slab (0.8m), forming smooth walkable ramps at all hills, valleys & tunnel junctions!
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
      ceilHeight[cIdx] = Math.min(NY - 1, Math.max(floorHeight[cIdx] + 4, ceilHeight[cIdx]));
    }
  }

  // 4. Stamp carved floorHeight & ceilHeight into 3D voxel grid
  for (let z = 0; z < NZ; z++) {
    for (let x = 0; x < NX; x++) {
      const cIdx = z * NX + x;
      if (!floorMask[cIdx]) continue;
      const fy = Math.max(2, Math.min(NY - 5, floorHeight[cIdx]));
      const cy = Math.max(fy + 4, Math.min(NY - 1, ceilHeight[cIdx]));
      floorHeight[cIdx] = fy;
      ceilHeight[cIdx] = cy;
      for (let y = fy; y < cy; y++) {
        grid[idx(x, y, z)] = BLOCK.AIR;
      }
    }
  }

  // 5. Fast Surface-Only Geology Coloring (only evaluates 3D noise on exposed shell blocks)
  if (tierNum <= 3) {
    for (let y = 1; y < NY; y++) {
      for (let z = 1; z < NZ - 1; z++) {
        for (let x = 1; x < NX - 1; x++) {
          const i = idx(x, y, z);
          if (grid[i] === BLOCK.AIR) continue;
          const exposed =
            grid[idx(x + 1, y, z)] === BLOCK.AIR ||
            grid[idx(x - 1, y, z)] === BLOCK.AIR ||
            grid[idx(x, y + 1, z)] === BLOCK.AIR ||
            (y > 0 && grid[idx(x, y - 1, z)] === BLOCK.AIR) ||
            grid[idx(x, y, z + 1)] === BLOCK.AIR ||
            grid[idx(x, y, z - 1)] === BLOCK.AIR;
          if (exposed) {
            grid[i] = pickGeologyBlock(x, y, z);
          }
        }
      }
    }
  }

  // 6. Tier 5: Glowing Lava Lakes in Sunken Low-Elevation Basins + Obsidian Shorelines
  const lavaCells = new Set();
  if (tierNum === 5) {
    for (let z = 8; z < NZ - 3; z++) {
      for (let x = 3; x < NX - 3; x++) {
        const cIdx = z * NX + x;
        if (!floorMask[cIdx]) continue;
        if (Math.hypot(x - 59.5, z - 6) < 12) continue;
        const fy = floorHeight[cIdx];
        const nLava = noise3D(x * 0.14, 4.5, z * 0.14, seedNum + 313);
        // Prefer low basins (fy <= 9) or high lava threshold on medium flats
        if ((fy <= 9 && nLava > 0.56) || nLava > 0.72) {
          grid[idx(x, fy - 1, z)] = BLOCK.LAVA;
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
          const nIdx = nz * NX + nx;
          if (!floorMask[nIdx]) continue;
          const nfy = floorHeight[nIdx];
          if (grid[idx(nx, nfy - 1, nz)] !== BLOCK.LAVA) {
            grid[idx(nx, nfy - 1, nz)] = BLOCK.OBSIDIAN;
          }
        }
      }
    }
  }

  // 7. Secondary Structure A: Amethyst Geodes (Hốc Tinh Thể Tím) seated on actual chamber floorHeight
  const geodes = [];
  const usedStructureZones = [];
  for (const ch of chamberCenters.slice(1)) {
    if (geodes.length >= (tierNum >= 3 ? 3 : 2)) break;
    if (Math.hypot(ch.x - 59.5, ch.z - 6) < 14) continue;
    const gx = Math.max(4, Math.min(NX - 5, Math.round(ch.x)));
    const gz = Math.max(8, Math.min(NZ - 5, Math.round(ch.z)));
    if (!floorMask[gz * NX + gx] || lavaCells.has(`${gx},${gz}`)) continue;
    const gfy = floorHeight[gz * NX + gx];

    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const ax = gx + dx;
        const az = gz + dz;
        if (ax < 1 || ax >= NX - 1 || az < 1 || az >= NZ - 1) continue;
        const dist = Math.hypot(dx, dz);
        const afy = floorHeight[az * NX + ax];
        if (dist >= 1.3 && dist <= 2.4) {
          for (let dy = 0; dy <= 2; dy++) {
            const yy = Math.min(NY - 2, afy + dy);
            if (grid[idx(ax, yy, az)] !== BLOCK.AIR) grid[idx(ax, yy, az)] = BLOCK.AMETHYST;
          }
        }
        if (dist <= 1.6 && floorMask[az * NX + ax] && grid[idx(ax, afy - 1, az)] !== BLOCK.LAVA) {
          grid[idx(ax, afy - 1, az)] = BLOCK.AMETHYST;
        }
      }
    }
    geodes.push({ ix: gx, iz: gz, floorIY: gfy, world: gridToWorld(gx, gz, gfy) });
    usedStructureZones.push({ x: gx, z: gz });
  }

  // 8. Secondary Structure B: Abandoned Mineshaft Ruins (Cột gỗ chống + Rương Kho Báu)
  const beamPillars = [];
  const chests = [];
  for (let z = 10; z < NZ - 6; z += 3) {
    if (chests.length >= 5) break;
    for (let x = 6; x < NX - 6; x += 3) {
      const cIdx = z * NX + x;
      if (!floorMask[cIdx] || lavaCells.has(`${x},${z}`)) continue;
      if (usedStructureZones.some((u) => Math.hypot(u.x - x, u.z - z) < 16)) continue;

      const leftOpen = floorMask[z * NX + (x - 1)];
      const rightOpen = floorMask[z * NX + (x + 1)];
      const fy = floorHeight[cIdx];
      const cy = ceilHeight[cIdx];
      if (leftOpen && rightOpen && cy - fy >= 4 && !lavaCells.has(`${x - 1},${z}`) && !lavaCells.has(`${x + 1},${z}`)) {
        const topBeamY = Math.min(NY - 2, fy + 3);
        for (let yy = floorHeight[z * NX + (x - 1)]; yy <= topBeamY; yy++) {
          grid[idx(x - 1, yy, z)] = BLOCK.WOOD_BEAM;
        }
        for (let yy = floorHeight[z * NX + (x + 1)]; yy <= topBeamY; yy++) {
          grid[idx(x + 1, yy, z)] = BLOCK.WOOD_BEAM;
        }
        grid[idx(x, topBeamY, z)] = BLOCK.WOOD_BEAM;
        beamPillars.push({ ix: x - 1, iz: z }, { ix: x + 1, iz: z });

        const chestZ = z + 1;
        const chIdx = chestZ * NX + x;
        if (floorMask[chIdx] && !lavaCells.has(`${x},${chestZ}`)) {
          const chFY = floorHeight[chIdx];
          chests.push({ ix: x, iz: chestZ, floorIY: chFY, world: gridToWorld(x, chestZ, chFY) });
        }
        usedStructureZones.push({ x, z });
        break;
      }
    }
  }

  // 9. Ceiling Stalactites (Nhũ đá trần hang) for Tiers 2..5
  const stalactites = [];
  if (tierNum >= 2) {
    for (let z = 4; z < NZ - 3; z += 2) {
      for (let x = 3; x < NX - 3; x += 2) {
        const cIdx = z * NX + x;
        if (!floorMask[cIdx] || rng() > 0.28) continue;
        const fy = floorHeight[cIdx];
        const cy = ceilHeight[cIdx];
        if (cy - fy >= 5) {
          const w = gridToWorld(x, z, cy);
          stalactites.push({
            x: w.x + (rng() - 0.5) * 0.5,
            y: w.y,
            z: w.z + (rng() - 0.5) * 0.5,
            len: 0.5 + rng() * 0.85,
            rad: 0.12 + rng() * 0.13,
          });
        }
      }
    }
  }

  // 10. Strict Non-Overlapping 70 Ore Node Spawns across hills, valleys & small tunnels
  const blockedOreKeys = new Set();
  for (const ch of chests) blockedOreKeys.add(`${ch.ix},${ch.iz}`);
  for (const g of geodes) blockedOreKeys.add(`${g.ix},${g.iz}`);
  for (const p of beamPillars) blockedOreKeys.add(`${p.ix},${p.iz}`);
  for (const l of lavaCells) blockedOreKeys.add(l);

  const candidates = [];
  for (let z = 5; z < NZ - 3; z++) {
    for (let x = 3; x < NX - 3; x++) {
      const cIdx = z * NX + x;
      if (!floorMask[cIdx]) continue;
      const key = `${x},${z}`;
      if (blockedOreKeys.has(key)) continue;
      const fy = floorHeight[cIdx];
      if (grid[idx(x, fy, z)] !== BLOCK.AIR) continue;
      if (grid[idx(x, fy - 1, z)] === BLOCK.LAVA) continue;
      if (Math.hypot(x - 59.5, z - 2) < 4.2) continue;
      candidates.push({ ix: x, iz: z, floorIY: fy });
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const oreSpots = [];
  const chosenSet = new Set();
  // Pass 1: natural spacing across the 120x120 labyrinth (>= 3.4 cells ~ 5.4m apart)
  for (const c of candidates) {
    if (oreSpots.length >= MAX_ORE_NODES) break;
    const key = `${c.ix},${c.iz}`;
    if (chosenSet.has(key)) continue;
    if (oreSpots.some((o) => Math.hypot(o.ix - c.ix, o.iz - c.iz) < 3.4)) continue;
    chosenSet.add(key);
    const w = gridToWorld(c.ix, c.iz, c.floorIY);
    oreSpots.push({ ix: c.ix, iz: c.iz, floorIY: c.floorIY, x: w.x, y: w.y, z: w.z });
  }
  // Pass 2: fill remaining up to 70 still enforcing strict unique coordinates
  if (oreSpots.length < MAX_ORE_NODES) {
    for (const c of candidates) {
      if (oreSpots.length >= MAX_ORE_NODES) break;
      const key = `${c.ix},${c.iz}`;
      if (chosenSet.has(key)) continue;
      chosenSet.add(key);
      const w = gridToWorld(c.ix, c.iz, c.floorIY);
      oreSpots.push({ ix: c.ix, iz: c.iz, floorIY: c.floorIY, x: w.x, y: w.y, z: w.z });
    }
  }

  return {
    seed: worldSeed,
    tier: tierNum,
    nx: NX,
    ny: NY,
    nz: NZ,
    grid,
    floorMask,
    floorHeight,
    ceilHeight,
    lavaCells,
    geodes,
    chests,
    stalactites,
    oreSpots,
  };
}

// ============================================================================
// FACE-CULLED MESH BUILDER (60 FPS Mobile Optimization)
// ============================================================================
const FACES = [
  // +Y Top
  {
    dir: [0, 1, 0],
    shade: 1.0,
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  // -Y Bottom
  {
    dir: [0, -1, 0],
    shade: 0.62,
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  // +X East
  {
    dir: [1, 0, 0],
    shade: 0.78,
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
  },
  // -X West
  {
    dir: [-1, 0, 0],
    shade: 0.78,
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  },
  // +Z South
  {
    dir: [0, 0, 1],
    shade: 0.86,
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  },
  // -Z North
  {
    dir: [0, 0, -1],
    shade: 0.86,
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  },
];

export function buildCulledCaveMeshes(caveData) {
  const { nx: NX, ny: NY, nz: NZ, grid, floorMask } = caveData;
  const idx = (x, y, z) => (y * NZ + z) * NX + x;

  const buckets = new Map();
  const getBucket = (bId) => {
    if (!buckets.has(bId)) {
      buckets.set(bId, { pos: [], norm: [], uv: [], col: [], index: [] });
    }
    return buckets.get(bId);
  };

  let emittedFaces = 0;

  for (let z = 0; z < NZ; z++) {
    for (let x = 0; x < NX; x++) {
      // Fast column skip: only columns touching or containing carved cave space can emit visible faces
      const c = z * NX + x;
      const nearOpen =
        floorMask[c] ||
        (x > 0 && floorMask[c - 1]) ||
        (x + 1 < NX && floorMask[c + 1]) ||
        (z > 0 && floorMask[c - NX]) ||
        (z + 1 < NZ && floorMask[c + NX]);
      if (!nearOpen) continue;

      for (let y = 0; y < NY; y++) {
        const blockId = grid[idx(x, y, z)];
        if (blockId === BLOCK.AIR) continue;

        const isLava = blockId === BLOCK.LAVA;

        for (const face of FACES) {
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];

          if (nx < 0 || nx >= NX || ny < 0 || ny >= NY || nz < 0 || nz >= NZ) {
            continue;
          }

          const neighbor = grid[idx(nx, ny, nz)];
          const visible = isLava
            ? neighbor === BLOCK.AIR
            : neighbor === BLOCK.AIR || neighbor === BLOCK.LAVA;
          if (!visible) continue;

          if (isLava && face.dir[1] !== 1) continue;

          const b = getBucket(blockId);
          const baseV = b.pos.length / 3;

          for (let ci = 0; ci < 4; ci++) {
            const corner = face.corners[ci];
            const vy = isLava ? y + 0.82 : y + corner[1];
            b.pos.push(
              ORIGIN_X + (x + corner[0]) * VOXEL_SIZE,
              ORIGIN_Y + vy * VOXEL_Y,
              ORIGIN_Z + (z + corner[2]) * VOXEL_SIZE
            );
            b.norm.push(face.dir[0], face.dir[1], face.dir[2]);
            b.col.push(face.shade, face.shade, face.shade);
          }
          b.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
          b.index.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
          emittedFaces += 1;
        }
      }
    }
  }

  const group = new THREE.Group();
  let lavaMesh = null;
  for (const [bId, b] of buckets.entries()) {
    if (b.pos.length === 0) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    geo.setIndex(b.index);
    const mat = getBlockMaterial(bId);
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    if (bId === BLOCK.LAVA) {
      lavaMesh = mesh;
    }
  }

  return { group, lavaMesh, emittedFaces, drawCalls: buckets.size };
}

export function isVoxelSolidAtWorld(caveData, wx, wz, refFloorIY = null) {
  if (!caveData) return false;
  const { ix, iz } = worldToGrid(wx, wz);
  if (ix < 0 || ix >= caveData.nx || iz < 0 || iz >= caveData.nz) return true;
  const cIdx = iz * caveData.nx + ix;
  if (!caveData.floorMask[cIdx]) return true;

  const targetFY = caveData.floorHeight[cIdx];
  const baseFY = refFloorIY !== null ? refFloorIY : targetFY;
  // Block if cliff step upward is taller than 1 slab (0.8m)
  if (targetFY - baseFY > 1) return true;

  // Check body clearance (waist + head at baseFY + 1 and baseFY + 2)
  const checkBase = Math.max(targetFY, baseFY);
  const yWaist = Math.min(caveData.ny - 1, checkBase + 1);
  const yHead = Math.min(caveData.ny - 1, checkBase + 2);
  const i1 = (yWaist * caveData.nz + iz) * caveData.nx + ix;
  const i2 = (yHead * caveData.nz + iz) * caveData.nx + ix;
  return caveData.grid[i1] !== BLOCK.AIR || caveData.grid[i2] !== BLOCK.AIR;
}

export function isLavaAtWorld(caveData, wx, wz, playerFeetY = null) {
  if (!caveData || caveData.lavaCells.size === 0) return false;
  const { ix, iz } = worldToGrid(wx, wz);
  if (!caveData.lavaCells.has(`${ix},${iz}`)) return false;
  if (playerFeetY === null) return true;
  const lavaTopY = getCaveFloorYAtWorld(caveData, wx, wz);
  return Math.abs(playerFeetY - lavaTopY) < 1.1;
}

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

  // Subtle silhouette + explored elevation-shaded corridors
  for (let z = 0; z < caveData.nz; z++) {
    for (let x = 0; x < caveData.nx; x++) {
      const cIdx = z * caveData.nx + x;
      const isOpen = caveData.floorMask[cIdx] === 1;
      const isExp = explored.has(`${x},${z}`);
      if (!isExp) {
        if (isOpen) {
          ctx.fillStyle = 'rgba(30, 41, 59, 0.35)';
          ctx.fillRect(x * cellW, z * cellH, Math.ceil(cellW), Math.ceil(cellH));
        }
        continue;
      }

      if (!isOpen) {
        ctx.fillStyle = '#1E293B';
      } else if (caveData.lavaCells.has(`${x},${z}`)) {
        ctx.fillStyle = '#F97316';
      } else {
        // Shade floor elevation: deeper valleys darker slate, higher ridges brighter blue-gray
        const fy = caveData.floorHeight[cIdx];
        const shade = Math.max(70, Math.min(165, Math.round(78 + (fy - 4) * 6.5)));
        ctx.fillStyle = `rgb(${shade}, ${shade + 12}, ${shade + 26})`;
      }
      ctx.fillRect(x * cellW, z * cellH, Math.ceil(cellW), Math.ceil(cellH));
    }
  }

  // Explored Geodes
  for (const g of caveData.geodes || []) {
    if (!explored.has(`${g.ix},${g.iz}`)) continue;
    ctx.fillStyle = '#E879F9';
    ctx.beginPath();
    ctx.arc((g.ix + 0.5) * cellW, (g.iz + 0.5) * cellH, Math.max(3, cellW * 1.1), 0, Math.PI * 2);
    ctx.fill();
  }

  // Explored Treasure Chests
  for (const ch of caveData.chests || []) {
    if (!explored.has(`${ch.ix},${ch.iz}`)) continue;
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(ch.ix * cellW - 1, ch.iz * cellH - 1, Math.max(3.5, cellW * 1.4), Math.max(3.5, cellH * 1.4));
  }

  // Explored Active Ore Nodes
  for (const r of rocks || []) {
    if (!r.alive) continue;
    const { ix, iz } = worldToGrid(r.basePos.x, r.basePos.z);
    if (!explored.has(`${ix},${iz}`)) continue;
    ctx.fillStyle = '#34D399';
    ctx.fillRect(ix * cellW, iz * cellH, Math.max(2.2, cellW * 1.2), Math.max(2.2, cellH * 1.2));
  }

  // Active Glowsticks
  for (const gs of placedGlowsticks || []) {
    const { ix, iz } = worldToGrid(gs.pos.x, gs.pos.z);
    ctx.fillStyle = '#22D3EE';
    ctx.beginPath();
    ctx.arc((ix + 0.5) * cellW, (iz + 0.5) * cellH, Math.max(2.4, cellW * 1.0), 0, Math.PI * 2);
    ctx.fill();
  }

  // Elevator Door Marker centered at ELEVATOR_DOOR_IX (59..60, 0)
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect((ELEVATOR_DOOR_IX - 1) * cellW, 0, Math.max(6, cellW * 4), Math.max(5, cellH * 2.5));

  // Player dot if inside this floor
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
