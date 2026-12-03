import * as THREE from '../vendor/three.module.min.js';

export const VOXEL_SIZE = 1.6;
export const GRID_NX = 44;
export const GRID_NY = 7;
export const GRID_NZ = 44;
export const ORIGIN_X = -(GRID_NX * VOXEL_SIZE) / 2; // -35.2
export const ORIGIN_Y = -VOXEL_SIZE; // iy=0 is floor slab [-1.6, 0], walkable top is y=0
export const ORIGIN_Z = 19.6; // iz=0 starts right outside rear elevator door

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
        // Horizontal deepslate strata
        if (py % 4 === 0 || (r < 0.25 && py % 2 === 0)) ctx.fillStyle = def.alt;
        else if (r > 0.85) ctx.fillStyle = def.hi;
        else continue;
      } else if (def.cobble) {
        if ((px % 5 === 0 && py < 10) || (py % 5 === 0) || r < 0.24) ctx.fillStyle = def.alt;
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

export function gridToWorld(ix, iz, iy = 1) {
  return {
    x: ORIGIN_X + (ix + 0.5) * VOXEL_SIZE,
    y: ORIGIN_Y + iy * VOXEL_SIZE,
    z: ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE,
  };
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

  // Fill entire chunk initially with Tier base solid stone
  const pickGeologyBlock = (ix, iy, iz) => {
    const n1 = noise3D(ix * 0.14, iy * 0.2, iz * 0.14, seedNum + 11);
    const n2 = noise3D(ix * 0.16 + 31, iy * 0.18, iz * 0.16 + 17, seedNum + 29);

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
      // Transition: Granite/Diorite/Andesite patches mixing with Deepslate
      if (n2 > 0.47 || iy <= 0) return BLOCK.DEEPSLATE;
      if (n1 < 0.32) return BLOCK.GRANITE;
      if (n1 > 0.66) return BLOCK.DIORITE;
      return BLOCK.ANDESITE;
    }
    // Tiers 4 & 5: Pure layered Deepslate
    return BLOCK.DEEPSLATE;
  };

  for (let y = 0; y < NY; y++) {
    for (let z = 0; z < NZ; z++) {
      for (let x = 0; x < NX; x++) {
        grid[idx(x, y, z)] = pickGeologyBlock(x, y, z);
      }
    }
  }

  const floorMask = new Uint8Array(NX * NZ); // 1 if walkable cavern floor
  const carveDisk = (cx, cz, radius, maxHeight) => {
    const rCeil = Math.ceil(radius);
    for (let dz = -rCeil; dz <= rCeil; dz++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const x = Math.round(cx + dx);
        const z = Math.round(cz + dz);
        if (x < 1 || x >= NX - 1 || z < 1 || z >= NZ - 1) continue;
        const d = Math.hypot(dx, dz);
        const jitter = (noise3D(x * 0.45, 2.1, z * 0.45, seedNum + 71) - 0.5) * 0.65;
        if (d <= radius + jitter) {
          floorMask[z * NX + x] = 1;
          // Height rises toward center of cavern
          const centerFactor = Math.max(0, 1 - d / (radius + 0.8));
          const h = Math.min(NY - 2, Math.max(2, Math.round(2 + centerFactor * (maxHeight - 2))));
          for (let y = 1; y <= h; y++) {
            grid[idx(x, y, z)] = BLOCK.AIR;
          }
        }
      }
    }
  };

  // 1. Entrance staging chamber connecting directly to rear elevator gate (ix=21..22, iz=0..4)
  for (let z = 0; z <= 4; z++) {
    for (let x = 20; x <= 23; x++) {
      if (z === 0 && (x < 21 || x > 22)) continue; // Keep doorway neat around elevator width
      floorMask[z * NX + x] = 1;
      for (let y = 1; y <= 3; y++) {
        grid[idx(x, y, z)] = BLOCK.AIR;
      }
    }
  }
  carveDisk(21.5, 5.5, 2.8, 4.4);

  // 2. Random Walker Cave Carvers ("Sâu Đào Hầm") + branching caverns
  const walkers = [];
  const walkerStarts = [
    { x: 21.5, z: 6.5, angle: Math.PI / 2, len: 34, radius: 1.55 },
    { x: 20.5, z: 6.0, angle: Math.PI * 0.78, len: 30, radius: 1.45 },
    { x: 22.5, z: 6.0, angle: Math.PI * 0.22, len: 30, radius: 1.45 },
  ];
  walkerStarts.forEach((w) => walkers.push(w));

  const chamberCenters = [{ x: 21.5, z: 5.5, r: 2.8 }];
  let totalWalkersSpawned = walkerStarts.length;
  const MAX_TOTAL_WALKERS = 16;

  while (walkers.length > 0 && chamberCenters.length < 24) {
    const w = walkers.shift();
    let x = w.x;
    let z = w.z;
    let angle = w.angle;
    for (let step = 0; step < w.len; step++) {
      // Winding meander via 3D noise + random turn
      const steer = (noise3D(x * 0.22, step * 0.15, z * 0.22, seedNum + 97) - 0.5) * 1.15 + (rng() - 0.5) * 0.45;
      angle += steer;

      x += Math.cos(angle) * 1.15;
      z += Math.sin(angle) * 1.15;

      // Soft bounce back from perimeter walls so tunnels curve rather than terminating early
      if (x < 3.5) angle = (rng() - 0.5) * 0.9;
      else if (x > NX - 4.5) angle = Math.PI + (rng() - 0.5) * 0.9;
      if (z < 3.5) angle = Math.PI / 2 + (rng() - 0.5) * 0.9;
      else if (z > NZ - 4.5) angle = -Math.PI / 2 + (rng() - 0.5) * 0.9;

      x = Math.max(2.5, Math.min(NX - 3.5, x));
      z = Math.max(2.5, Math.min(NZ - 3.5, z));

      const domeH = 3.2 + noise3D(x * 0.3, 1, z * 0.3, seedNum + 131) * 2.0;
      carveDisk(x, z, w.radius, domeH);

      // Occasionally carve a large cathedral chamber
      if (step > 4 && step % 13 === 0 && chamberCenters.length < 18 && rng() < 0.72) {
        const roomR = 2.8 + rng() * 1.7;
        carveDisk(x, z, roomR, 4.9);
        chamberCenters.push({ x: Math.round(x), z: Math.round(z), r: roomR });
      }

      // Spawn side branch tunnels (strictly bounded by totalWalkersSpawned)
      if (step > 3 && step % 9 === 0 && totalWalkersSpawned < MAX_TOTAL_WALKERS) {
        const branchDir = angle + (rng() < 0.5 ? 1 : -1) * (Math.PI * 0.38 + rng() * 0.35);
        walkers.push({
          x,
          z,
          angle: branchDir,
          len: 16 + Math.floor(rng() * 18),
          radius: 1.2 + rng() * 0.45,
        });
        totalWalkersSpawned += 1;
      }
    }
  }

  // Ensure entrance boundary (iz=0) stays closed except doorway (ix=21..22)
  for (let x = 0; x < NX; x++) {
    if (x !== 21 && x !== 22) {
      for (let y = 1; y < NY; y++) {
        grid[idx(x, y, 0)] = pickGeologyBlock(x, y, 0);
      }
      floorMask[x] = 0;
    }
  }

  // 3. Tier 5: Lava Lakes + Obsidian Shoreline
  const lavaCells = new Set();
  if (tierNum === 5) {
    for (let z = 6; z < NZ - 2; z++) {
      for (let x = 2; x < NX - 2; x++) {
        if (!floorMask[z * NX + x]) continue;
        // Leave safe buffer near elevator & around mineshaft chambers
        if (Math.hypot(x - 21.5, z - 4) < 7.5) continue;
        const nLava = noise3D(x * 0.16, 4.5, z * 0.16, seedNum + 313);
        if (nLava > 0.65) {
          grid[idx(x, 0, z)] = BLOCK.LAVA;
          lavaCells.add(`${x},${z}`);
        }
      }
    }
    // Border every Lava block with Obsidian along walkable floor
    for (const key of lavaCells) {
      const [lx, lz] = key.split(',').map(Number);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = lx + dx;
          const nz = lz + dz;
          if (nx < 1 || nx >= NX - 1 || nz < 1 || nz >= NZ - 1) continue;
          if (grid[idx(nx, 0, nz)] !== BLOCK.LAVA) {
            grid[idx(nx, 0, nz)] = BLOCK.OBSIDIAN;
          }
        }
      }
    }
  }

  // 4. Secondary Structure A: Amethyst Geodes (Hốc Tinh Thể Tím)
  const geodes = [];
  const usedStructureZones = [];
  for (const ch of chamberCenters.slice(1)) {
    if (geodes.length >= (tierNum >= 3 ? 2 : 1)) break;
    if (Math.hypot(ch.x - 21.5, ch.z - 4) < 10) continue;
    const gx = Math.max(3, Math.min(NX - 4, Math.round(ch.x)));
    const gz = Math.max(6, Math.min(NZ - 4, Math.round(ch.z)));
    if (lavaCells.has(`${gx},${gz}`)) continue;

    // Surround pocket walls & floor accent with Amethyst blocks + ceiling glow crystal cluster
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const ax = gx + dx;
        const az = gz + dz;
        if (ax < 1 || ax >= NX - 1 || az < 1 || az >= NZ - 1) continue;
        const dist = Math.hypot(dx, dz);
        if (dist >= 1.2 && dist <= 2.3) {
          if (grid[idx(ax, 1, az)] !== BLOCK.AIR) grid[idx(ax, 1, az)] = BLOCK.AMETHYST;
          if (grid[idx(ax, 2, az)] !== BLOCK.AIR) grid[idx(ax, 2, az)] = BLOCK.AMETHYST;
        }
        if (dist <= 1.5 && grid[idx(ax, 0, az)] !== BLOCK.LAVA) {
          grid[idx(ax, 0, az)] = BLOCK.AMETHYST;
        }
      }
    }
    geodes.push({ ix: gx, iz: gz, world: gridToWorld(gx, gz, 1) });
    usedStructureZones.push({ x: gx, z: gz });
  }

  // 5. Secondary Structure B: Abandoned Mineshaft Ruins (Cột gỗ chống + Rương kho báu)
  const beamPillars = [];
  const chests = [];
  for (let z = 7; z < NZ - 4; z += 2) {
    if (chests.length >= 3) break;
    for (let x = 4; x < NX - 4; x += 2) {
      if (!floorMask[z * NX + x]) continue;
      if (lavaCells.has(`${x},${z}`)) continue;
      if (usedStructureZones.some((u) => Math.hypot(u.x - x, u.z - z) < 10)) continue;
      // Find straight-ish tunnel cross section with solid wall on left & right or room edge
      const leftAir = floorMask[z * NX + (x - 1)];
      const rightAir = floorMask[z * NX + (x + 1)];
      if (leftAir && rightAir && grid[idx(x, 3, z)] === BLOCK.AIR) {
        // Place wooden mineshaft arch (2 side pillars + lintel beam at y=3)
        // Check pillars don't block whole passage: only place at x-1 and x+1 if x is clear
        if (!lavaCells.has(`${x - 1},${z}`) && !lavaCells.has(`${x + 1},${z}`)) {
          grid[idx(x - 1, 1, z)] = BLOCK.WOOD_BEAM;
          grid[idx(x - 1, 2, z)] = BLOCK.WOOD_BEAM;
          grid[idx(x - 1, 3, z)] = BLOCK.WOOD_BEAM;
          grid[idx(x, 3, z)] = BLOCK.WOOD_BEAM;
          grid[idx(x + 1, 3, z)] = BLOCK.WOOD_BEAM;
          grid[idx(x + 1, 2, z)] = BLOCK.WOOD_BEAM;
          grid[idx(x + 1, 1, z)] = BLOCK.WOOD_BEAM;
          beamPillars.push({ ix: x - 1, iz: z }, { ix: x + 1, iz: z });

          // Place treasure chest beside pillar on open floor spot
          const chestZ = z + 1;
          if (floorMask[chestZ * NX + x] && !lavaCells.has(`${x},${chestZ}`)) {
            chests.push({ ix: x, iz: chestZ, world: gridToWorld(x, chestZ, 1) });
          }
          usedStructureZones.push({ x, z });
          break;
        }
      }
    }
  }

  // 6. Ceiling Stalactites (Nhũ đá trần hang) for Tiers 2..5
  const stalactites = [];
  if (tierNum >= 2) {
    for (let z = 3; z < NZ - 2; z++) {
      for (let x = 2; x < NX - 2; x++) {
        if (!floorMask[z * NX + x]) continue;
        if (rng() > 0.14) continue;
        // Find highest air cell below solid ceiling
        let topAirY = -1;
        for (let y = NY - 2; y >= 3; y--) {
          if (grid[idx(x, y, z)] === BLOCK.AIR && grid[idx(x, y + 1, z)] !== BLOCK.AIR) {
            topAirY = y;
            break;
          }
        }
        if (topAirY >= 3) {
          const w = gridToWorld(x, z, topAirY + 1);
          stalactites.push({
            x: w.x + (rng() - 0.5) * 0.45,
            y: w.y,
            z: w.z + (rng() - 0.5) * 0.45,
            len: 0.45 + rng() * 0.75,
            rad: 0.12 + rng() * 0.12,
            blockId: grid[idx(x, topAirY + 1, z)],
          });
        }
      }
    }
  }

  // 7. Strict Non-Overlapping 50 Ore Node Spawns
  const blockedOreKeys = new Set();
  for (const ch of chests) blockedOreKeys.add(`${ch.ix},${ch.iz}`);
  for (const g of geodes) blockedOreKeys.add(`${g.ix},${g.iz}`);
  for (const p of beamPillars) blockedOreKeys.add(`${p.ix},${p.iz}`);
  for (const l of lavaCells) blockedOreKeys.add(l);

  const candidates = [];
  for (let z = 4; z < NZ - 2; z++) {
    for (let x = 2; x < NX - 2; x++) {
      if (!floorMask[z * NX + x]) continue;
      const key = `${x},${z}`;
      if (blockedOreKeys.has(key)) continue;
      if (grid[idx(x, 1, z)] !== BLOCK.AIR) continue;
      if (grid[idx(x, 0, z)] === BLOCK.LAVA) continue;
      // Keep elevator doorway & immediate landing clear
      if (Math.hypot(x - 21.5, z - 1.5) < 3.5) continue;
      candidates.push({ ix: x, iz: z });
    }
  }

  // Deterministic Fisher-Yates shuffle
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const oreSpots = [];
  const chosenSet = new Set();
  // First pass: enforce minimum spacing >= 2.2 cells (~3.5m) for clean spread
  for (const c of candidates) {
    if (oreSpots.length >= 50) break;
    const key = `${c.ix},${c.iz}`;
    if (chosenSet.has(key)) continue;
    const tooClose = oreSpots.some((o) => Math.hypot(o.ix - c.ix, o.iz - c.iz) < 2.15);
    if (tooClose) continue;
    chosenSet.add(key);
    const w = gridToWorld(c.ix, c.iz, 1);
    oreSpots.push({
      ix: c.ix,
      iz: c.iz,
      x: w.x,
      y: w.y,
      z: w.z,
    });
  }
  // Second pass if cavern had tighter layout: still enforce strict unique voxel coordinates (no overlap!)
  if (oreSpots.length < 50) {
    for (const c of candidates) {
      if (oreSpots.length >= 50) break;
      const key = `${c.ix},${c.iz}`;
      if (chosenSet.has(key)) continue;
      chosenSet.add(key);
      const w = gridToWorld(c.ix, c.iz, 1);
      oreSpots.push({ ix: c.ix, iz: c.iz, x: w.x, y: w.y, z: w.z });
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
  const { nx: NX, ny: NY, nz: NZ, grid } = caveData;
  const idx = (x, y, z) => (y * NZ + z) * NX + x;

  // Group vertex buffers by blockId
  const buckets = new Map();
  const getBucket = (bId) => {
    if (!buckets.has(bId)) {
      buckets.set(bId, { pos: [], norm: [], uv: [], col: [], index: [] });
    }
    return buckets.get(bId);
  };

  let emittedFaces = 0;

  for (let y = 0; y < NY; y++) {
    for (let z = 0; z < NZ; z++) {
      for (let x = 0; x < NX; x++) {
        const blockId = grid[idx(x, y, z)];
        if (blockId === BLOCK.AIR) continue;

        // Special recessed height for Lava lake floor blocks
        const isLava = blockId === BLOCK.LAVA;

        for (const face of FACES) {
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];

          // Skip exterior chunk shell faces that point outside grid bounds
          if (nx < 0 || nx >= NX || ny < 0 || ny >= NY || nz < 0 || nz >= NZ) {
            continue;
          }

          const neighbor = grid[idx(nx, ny, nz)];
          // Face Culling rule: only render face if touching AIR (or LAVA if self is non-lava)
          const visible = isLava
            ? neighbor === BLOCK.AIR
            : neighbor === BLOCK.AIR || neighbor === BLOCK.LAVA;
          if (!visible) continue;

          // If Lava, only render top face so lava lakes sit flush recessed in the floor
          if (isLava && face.dir[1] !== 1) continue;

          const b = getBucket(blockId);
          const baseV = b.pos.length / 3;
          const s = VOXEL_SIZE;

          for (let ci = 0; ci < 4; ci++) {
            const c = face.corners[ci];
            const vy = isLava ? y + 0.88 : y + c[1];
            b.pos.push(ORIGIN_X + (x + c[0]) * s, ORIGIN_Y + vy * s, ORIGIN_Z + (z + c[2]) * s);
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

export function isVoxelSolidAtWorld(caveData, wx, wz) {
  if (!caveData) return false;
  const { ix, iz } = worldToGrid(wx, wz);
  if (ix < 0 || ix >= caveData.nx || iz < 0 || iz >= caveData.nz) return true;
  const i1 = (1 * caveData.nz + iz) * caveData.nx + ix;
  const i2 = (2 * caveData.nz + iz) * caveData.nx + ix;
  return caveData.grid[i1] !== BLOCK.AIR || caveData.grid[i2] !== BLOCK.AIR;
}

export function isLavaAtWorld(caveData, wx, wz) {
  if (!caveData || caveData.lavaCells.size === 0) return false;
  const { ix, iz } = worldToGrid(wx, wz);
  return caveData.lavaCells.has(`${ix},${iz}`);
}

export function renderCaveMinimap(canvas, caveData, exploredKeys, playerWorldPos, placedGlowsticks = [], rocks = []) {
  if (!canvas || !caveData) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Dark fog-of-war background
  ctx.fillStyle = '#090D16';
  ctx.fillRect(0, 0, w, h);

  const cellW = w / caveData.nx;
  const cellH = h / caveData.nz;
  const explored = new Set(exploredKeys || []);

  // Subtle unrevealed cave silhouette hint for player orientation + crisp explored cells
  for (let z = 0; z < caveData.nz; z++) {
    for (let x = 0; x < caveData.nx; x++) {
      const isOpen = caveData.floorMask[z * caveData.nx + x] === 1;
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
        ctx.fillStyle = '#64748B';
      }
      ctx.fillRect(x * cellW, z * cellH, Math.ceil(cellW), Math.ceil(cellH));
    }
  }

  // Explored Geodes (purple diamonds)
  for (const g of caveData.geodes || []) {
    if (!explored.has(`${g.ix},${g.iz}`)) continue;
    ctx.fillStyle = '#E879F9';
    ctx.beginPath();
    ctx.arc((g.ix + 0.5) * cellW, (g.iz + 0.5) * cellH, Math.max(3, cellW * 0.8), 0, Math.PI * 2);
    ctx.fill();
  }

  // Explored Treasure Chests (gold squares)
  for (const ch of caveData.chests || []) {
    if (!explored.has(`${ch.ix},${ch.iz}`)) continue;
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(ch.ix * cellW - 1, ch.iz * cellH - 1, Math.max(4, cellW + 2), Math.max(4, cellH + 2));
  }

  // Explored Active Ore Nodes (emerald dots)
  for (const r of rocks || []) {
    if (!r.alive) continue;
    const { ix, iz } = worldToGrid(r.basePos.x, r.basePos.z);
    if (!explored.has(`${ix},${iz}`)) continue;
    ctx.fillStyle = '#34D399';
    ctx.fillRect(ix * cellW, iz * cellH, Math.max(2.5, cellW * 0.9), Math.max(2.5, cellH * 0.9));
  }

  // Active Glowsticks
  for (const gs of placedGlowsticks || []) {
    const { ix, iz } = worldToGrid(gs.pos.x, gs.pos.z);
    ctx.fillStyle = '#22D3EE';
    ctx.beginPath();
    ctx.arc((ix + 0.5) * cellW, (iz + 0.5) * cellH, Math.max(2.5, cellW * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }

  // Elevator Door Marker at (21.5, 0.5)
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(20.5 * cellW, 0, cellW * 2.5, Math.max(4, cellH * 1.6));

  // Player dot if inside this floor
  if (playerWorldPos) {
    const { ix, iz } = worldToGrid(playerWorldPos.x, playerWorldPos.z);
    if (ix >= 0 && ix < caveData.nx && iz >= 0 && iz < caveData.nz) {
      ctx.fillStyle = '#FEF08A';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc((ix + 0.5) * cellW, (iz + 0.5) * cellH, Math.max(3.8, cellW * 0.95), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
}
