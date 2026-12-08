import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { createScreamerEntity } from './screamer_entity.js';
import {
  ELEVATOR_DOOR_IX,
  ORIGIN_X,
  ORIGIN_Z,
  VOXEL_SIZE,
  createRng,
  getCaveFloorYAtWorld,
  getCaveSdfAtWorld,
  getCaveSdfGradAtWorld,
  hashSeedString,
} from './voxel_cave.js';

const FLASHLIGHT_STUN_COS = Math.cos((25 * Math.PI) / 180); // ~0.9063
const SCREAMER_WALL_CLEARANCE = 0.64; // Keeps 1.46x body + shoulders clear of voxel walls
const SCREAMER_ROCK_CLEARANCE = 0.54;
const CHASE_BREAK_DIST = 30.0; // Shake-off distance (30m)
const CHASE_STAMINA_BREAK_SPENT = 150.0; // Must spend 150 sprint stamina during chase to shake off
const PATROL_MIN_DIST = 60.0;
const PATROL_MAX_DIST = 120.0;

export function getScreamerTierForSeed(worldSeed) {
  return hashSeedString(worldSeed) % 2 === 0 ? 3 : 4;
}

function normalizeAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function approachAngle(cur, target, maxDelta) {
  const diff = normalizeAngle(target - cur);
  if (Math.abs(diff) <= maxDelta) return target;
  return cur + Math.sign(diff) * maxDelta;
}

export class ScreamerManager {
  constructor(mineContainer, { onAlert } = {}) {
    this.mineContainer = mineContainer;
    this.onAlert = onAlert || null;
    this.screamers = [];
    this.seededTierSpawned = new Set();
    this.worldSeed = '123456';

    // Reusable A* buffers (sized lazily to cave.nx * cave.nz)
    this._pfSize = 0;
    this._pfG = null;
    this._pfF = null;
    this._pfParent = null;
    this._pfState = null; // 0 = unvisited, 1 = open, 2 = closed
    this._pfHeap = null;
    this._pfHeapPos = null;
    this._pfPassable = null;
    this._pfPassableCave = null;
  }

  _ensurePathBuffers(total) {
    if (this._pfSize === total && this._pfG) return;
    this._pfSize = total;
    this._pfG = new Float32Array(total);
    this._pfF = new Float32Array(total);
    this._pfParent = new Int32Array(total);
    this._pfState = new Uint8Array(total);
    this._pfHeap = new Int32Array(total);
    this._pfHeapPos = new Int32Array(total);
    this._pfPassable = new Uint8Array(total);
    this._pfPassableCave = null;
  }

  _ensureCavePassability(cave) {
    const nx = cave.nx;
    const nz = cave.nz;
    const total = nx * nz;
    this._ensurePathBuffers(total);
    if (this._pfPassableCave === cave) return;
    this._pfPassableCave = cave;

    const pass = this._pfPassable;
    pass.fill(0);
    for (let iz = 1; iz < nz - 1; iz++) {
      const rowOff = iz * nx;
      const wz = ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE;
      for (let ix = 1; ix < nx - 1; ix++) {
        const idx = rowOff + ix;
        if (!cave.floorMask[idx]) continue;
        const wx = ORIGIN_X + (ix + 0.5) * VOXEL_SIZE;
        if (this._isInsideElevatorCabin(wx, wz)) continue;
        if (getCaveSdfAtWorld(cave, wx, wz) >= 0.48) {
          pass[idx] = 1;
        }
      }
    }
  }

  _isInsideElevatorCabin(wx, wz) {
    return wz <= ORIGIN_Z + 0.65 && Math.abs(wx) <= 2.15;
  }

  resetForNewSeed(worldSeed) {
    this.clearAll();
    this.seededTierSpawned.clear();
    this.worldSeed = String(worldSeed || '123456');
    this._pfPassableCave = null;
  }

  clearAll() {
    for (const s of this.screamers) {
      if (s.entity?.root?.parent) {
        s.entity.root.parent.remove(s.entity.root);
      }
      s.entity?.dispose?.();
    }
    this.screamers = [];
  }

  _resetToPatrol(s, cave, rocks, reaggroCooldown = 0) {
    s.state = 'patrol';
    s.targetLockTimer = 0;
    s.lostLosTimer = 0;
    s.farBreakTimer = 0;
    s.chaseDuration = 0;
    s.chaseStaminaStart = null;
    s.wasWithinCloseChase = false;
    s.chasePath = null;
    s.chasePathIndex = 0;
    s.chasePathTimer = 0;
    s.hitFreezeTimer = 0;
    s.stunTimer = 0;
    s.stunBuildTimer = 0;
    s.reaggroCooldown = Math.max(s.reaggroCooldown || 0, reaggroCooldown);

    const route = this._pickLongRangePatrolRoute(cave, rocks, s.pos.x, s.pos.z, s.yaw);
    s.patrolGoal = route.goal;
    s.patrolWaypoints = route.waypoints;
    s.patrolIndex = 0;
    s.patrolPauseTimer = 0.55;
    s.stuckCheckTimer = 0;
    s.stuckCheckPos.copy(s.pos);
    s.entity.setAnim('walk', 'auto', 0.95);
  }

  onExitToWorkshop() {
    for (const s of this.screamers) {
      s.entity.root.visible = false;
      if (
        s.state === 'chase' ||
        s.state === 'roar' ||
        s.state === 'attack' ||
        s.state === 'finisher' ||
        s.state === 'hit_freeze' ||
        s.state === 'stunned'
      ) {
        s.state = 'patrol';
        s.targetLockTimer = 0;
        s.lostLosTimer = 0;
        s.farBreakTimer = 0;
        s.chaseDuration = 0;
        s.chaseStaminaStart = null;
        s.wasWithinCloseChase = false;
        s.chasePath = null;
        s.chasePathIndex = 0;
        s.hitFreezeTimer = 0;
        s.stunTimer = 0;
        s.stunBuildTimer = 0;
        s.entity.setAnim('walk', 'auto', 0.95);
      }
    }
  }

  pushAwayFromPlayer(tierKey, tierState, playerPos, minDist = 14.0) {
    if (!tierState?.caveData || !playerPos) return;
    const cave = tierState.caveData;
    const rocks = tierState.rocks || [];
    for (let i = 0; i < this.screamers.length; i++) {
      const s = this.screamers[i];
      if (s.tierKey !== tierKey) continue;
      const dist = Math.hypot(s.pos.x - playerPos.x, s.pos.z - playerPos.z);
      if (s.state === 'finisher' || dist < minDist) {
        const spot = this._findStealthTeleportSpot(cave, rocks, playerPos, null);
        if (spot) {
          s.pos.set(spot.x, spot.y, spot.z);
          s.yaw = Math.atan2(s.pos.x - playerPos.x, s.pos.z - playerPos.z);
        }
        s.timeSinceLastSeen = 0;
        s.attackCooldown = Math.max(s.attackCooldown, 3.0);
        this._resetToPatrol(s, cave, rocks, 3.5);
        s.entity.root.position.copy(s.pos);
        s.entity.root.rotation.y = s.yaw;
        s.entity.update?.(0.016, false);
      }
    }
  }

  onEnterTier(tierKey, tierState) {
    for (const s of this.screamers) {
      const sameTier = s.tierKey === tierKey;
      s.entity.root.visible = sameTier;
      if (sameTier && !s.entity.root.parent && tierState?.rootGroup) {
        tierState.rootGroup.add(s.entity.root);
      }
    }
    this.ensureSeededSpawn(tierKey, tierState);
  }

  ensureSeededSpawn(tierKey, tierState) {
    if (!tierState?.caveData) return null;
    const targetTier = getScreamerTierForSeed(this.worldSeed);
    if (tierKey !== targetTier) return null;
    if (this.seededTierSpawned.has(tierKey)) return null;
    this.seededTierSpawned.add(tierKey);

    const existing = this.screamers.find((s) => s.tierKey === tierKey);
    if (existing) return existing;

    const spot = this._findDeepSpawnSpot(tierState);
    if (!spot) return null;
    return this._createScreamerAt(tierKey, tierState, spot.x, spot.z, spot.yaw);
  }

  spawnAhead(playerPos, playerYaw, tierKey, tierState) {
    if (!tierState?.caveData) return null;
    const fx = -Math.sin(playerYaw || 0);
    const fz = -Math.cos(playerYaw || 0);
    let best = null;
    const cave = tierState.caveData;

    for (let dist = 10.0; dist >= 3.5; dist -= 0.75) {
      const tx = playerPos.x + fx * dist;
      const tz = playerPos.z + fz * dist;
      if (
        !this._isInsideElevatorCabin(tx, tz) &&
        getCaveSdfAtWorld(cave, tx, tz) >= 0.65 &&
        !this._isHazardCell(cave, tx, tz) &&
        !this._isBlockedByRock(tierState.rocks, tx, tz, SCREAMER_ROCK_CLEARANCE)
      ) {
        best = { x: tx, z: tz };
        break;
      }
    }

    if (!best) {
      const baseX = playerPos.x + fx * 9.5;
      const baseZ = playerPos.z + fz * 9.5;
      let bestScore = Infinity;
      for (let ix = 2; ix < cave.nx - 2; ix += 2) {
        for (let iz = 2; iz < cave.nz - 2; iz += 2) {
          const idx = iz * cave.nx + ix;
          if (!cave.floorMask[idx]) continue;
          const wx = ORIGIN_X + (ix + 0.5) * VOXEL_SIZE;
          const wz = ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE;
          if (this._isInsideElevatorCabin(wx, wz)) continue;
          if (getCaveSdfAtWorld(cave, wx, wz) < 0.65) continue;
          if (this._isHazardCell(cave, wx, wz)) continue;
          const dAhead = Math.hypot(wx - baseX, wz - baseZ);
          const dPlayer = Math.hypot(wx - playerPos.x, wz - playerPos.z);
          if (dPlayer < 4.0) continue;
          if (dAhead < bestScore) {
            bestScore = dAhead;
            best = { x: wx, z: wz };
          }
        }
      }
    }

    if (!best) {
      best = { x: playerPos.x + fx * 6.5, z: playerPos.z + fz * 6.5 };
    }

    const faceYaw = Math.atan2(playerPos.x - best.x, playerPos.z - best.z);
    return this._createScreamerAt(tierKey, tierState, best.x, best.z, faceYaw);
  }

  _isHazardCell(cave, wx, wz) {
    const ix = Math.floor((wx - ORIGIN_X) / VOXEL_SIZE);
    const iz = Math.floor((wz - ORIGIN_Z) / VOXEL_SIZE);
    const key = `${ix},${iz}`;
    return Boolean(cave.lavaCells?.has(key) || cave.sulfurCells?.has(key));
  }

  _isBlockedByRock(rocks, wx, wz, margin = SCREAMER_ROCK_CLEARANCE) {
    if (!rocks || !rocks.length) return false;
    for (let i = 0; i < rocks.length; i++) {
      const r = rocks[i];
      if (!r.alive) continue;
      if (Math.hypot(r.basePos.x - wx, r.basePos.z - wz) < (r.colliderRadius || 1.04) + margin) {
        return true;
      }
    }
    return false;
  }

  _distFromElevator(x, z) {
    const entX = ORIGIN_X + (ELEVATOR_DOOR_IX + 0.5) * VOXEL_SIZE;
    const entZ = ORIGIN_Z + 1.5 * VOXEL_SIZE;
    return Math.hypot(x - entX, z - entZ);
  }

  _findNearestPassableCell(cave, wx, wz) {
    this._ensureCavePassability(cave);
    const nx = cave.nx;
    const nz = cave.nz;
    const pass = this._pfPassable;
    const cix = Math.max(1, Math.min(nx - 2, Math.floor((wx - ORIGIN_X) / VOXEL_SIZE)));
    const ciz = Math.max(1, Math.min(nz - 2, Math.floor((wz - ORIGIN_Z) / VOXEL_SIZE)));
    const cIdx = ciz * nx + cix;
    if (pass[cIdx]) return cIdx;

    let bestIdx = -1;
    let bestD2 = Infinity;
    for (let rad = 1; rad <= 5; rad++) {
      for (let dz = -rad; dz <= rad; dz++) {
        const iz = ciz + dz;
        if (iz < 1 || iz >= nz - 1) continue;
        for (let dx = -rad; dx <= rad; dx++) {
          const ix = cix + dx;
          if (ix < 1 || ix >= nx - 1) continue;
          const idx = iz * nx + ix;
          if (!pass[idx]) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = idx;
          }
        }
      }
      if (bestIdx >= 0) return bestIdx;
    }
    return -1;
  }

  _hasClearWalkLine(cave, rocks, ax, az, bx, bz, minSdf = 0.58) {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.1) return true;
    const steps = Math.max(2, Math.ceil(dist / 0.34));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const wx = ax + dx * t;
      const wz = az + dz * t;
      if (this._isInsideElevatorCabin(wx, wz)) return false;
      if (getCaveSdfAtWorld(cave, wx, wz) < minSdf) return false;
      if (this._isBlockedByRock(rocks, wx, wz, SCREAMER_ROCK_CLEARANCE * 0.92)) return false;
    }
    return true;
  }

  _smoothCavePath(cave, rocks, rawPts, minSdf = 0.58) {
    if (!rawPts || rawPts.length <= 2) return rawPts || [];
    const out = [rawPts[0]];
    let anchor = 0;
    while (anchor < rawPts.length - 1) {
      let furthest = anchor + 1;
      for (let cand = rawPts.length - 1; cand > anchor + 1; cand--) {
        if (
          this._hasClearWalkLine(
            cave,
            rocks,
            rawPts[anchor].x,
            rawPts[anchor].z,
            rawPts[cand].x,
            rawPts[cand].z,
            minSdf
          )
        ) {
          furthest = cand;
          break;
        }
      }
      out.push(rawPts[furthest]);
      anchor = furthest;
    }
    return out;
  }

  _findShortestCavePath(cave, rocks, startX, startZ, goalX, goalZ, smooth = true) {
    if (!cave) return null;
    this._ensureCavePassability(cave);
    const nx = cave.nx;
    const nz = cave.nz;
    const total = nx * nz;
    const pass = this._pfPassable;

    const startIdx = this._findNearestPassableCell(cave, startX, startZ);
    const goalIdx = this._findNearestPassableCell(cave, goalX, goalZ);
    if (startIdx < 0 || goalIdx < 0) return null;
    if (startIdx === goalIdx) {
      return [{ x: goalX, z: goalZ }];
    }

    const gArr = this._pfG;
    const fArr = this._pfF;
    const parent = this._pfParent;
    const state = this._pfState;
    const heap = this._pfHeap;
    const heapPos = this._pfHeapPos;

    state.fill(0);
    gArr.fill(1e9);

    const gix = goalIdx % nx;
    const giz = (goalIdx / nx) | 0;
    const six = startIdx % nx;
    const siz = (startIdx / nx) | 0;

    let heapLen = 0;
    const heapSwap = (a, b) => {
      const ia = heap[a];
      const ib = heap[b];
      heap[a] = ib;
      heap[b] = ia;
      heapPos[ia] = b;
      heapPos[ib] = a;
    };
    const heapUp = (pos) => {
      while (pos > 0) {
        const p = (pos - 1) >> 1;
        if (fArr[heap[pos]] < fArr[heap[p]]) {
          heapSwap(pos, p);
          pos = p;
        } else {
          break;
        }
      }
    };
    const heapDown = (pos) => {
      while (true) {
        const l = pos * 2 + 1;
        const r = l + 1;
        let small = pos;
        if (l < heapLen && fArr[heap[l]] < fArr[heap[small]]) small = l;
        if (r < heapLen && fArr[heap[r]] < fArr[heap[small]]) small = r;
        if (small !== pos) {
          heapSwap(pos, small);
          pos = small;
        } else {
          break;
        }
      }
    };
    const heapPush = (idx) => {
      const pos = heapLen++;
      heap[pos] = idx;
      heapPos[idx] = pos;
      state[idx] = 1;
      heapUp(pos);
    };
    const heapPop = () => {
      const top = heap[0];
      heapLen--;
      if (heapLen > 0) {
        const last = heap[heapLen];
        heap[0] = last;
        heapPos[last] = 0;
        heapDown(0);
      }
      state[top] = 2;
      return top;
    };

    const hEst = (ix, iz) => Math.hypot(gix - ix, giz - iz);

    gArr[startIdx] = 0;
    fArr[startIdx] = hEst(six, siz);
    parent[startIdx] = -1;
    heapPush(startIdx);

    const ddx = [1, -1, 0, 0, 1, 1, -1, -1];
    const ddz = [0, 0, 1, -1, 1, -1, 1, -1];
    const stepCost = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];
    const sdfArr = cave.sdf2D;

    let found = false;
    let expanded = 0;
    const maxExpand = total;

    while (heapLen > 0 && expanded < maxExpand) {
      const cur = heapPop();
      expanded++;
      if (cur === goalIdx) {
        found = true;
        break;
      }
      const cix = cur % nx;
      const ciz = (cur / nx) | 0;
      const curG = gArr[cur];

      for (let d = 0; d < 8; d++) {
        const ox = ddx[d];
        const oz = ddz[d];
        const nix = cix + ox;
        const niz = ciz + oz;
        if (nix < 1 || nix >= nx - 1 || niz < 1 || niz >= nz - 1) continue;
        const nIdx = niz * nx + nix;
        if (!pass[nIdx] || state[nIdx] === 2) continue;

        // Prevent cutting diagonally across solid wall corners
        if (d >= 4) {
          if (!pass[ciz * nx + nix] || !pass[niz * nx + cix]) continue;
        }

        const nWx = ORIGIN_X + (nix + 0.5) * VOXEL_SIZE;
        const nWz = ORIGIN_Z + (niz + 0.5) * VOXEL_SIZE;

        // Slight cost preference for tunnel centerlines & rock/hazard avoidance
        let penalty = 0;
        if (sdfArr) {
          const cellSdf = sdfArr[nIdx];
          if (cellSdf < 1.15) penalty += 0.35;
        }
        if (nIdx !== goalIdx && this._isBlockedByRock(rocks, nWx, nWz, SCREAMER_ROCK_CLEARANCE * 0.9)) {
          penalty += 3.2;
        }

        const candG = curG + stepCost[d] + penalty;
        if (candG < gArr[nIdx]) {
          gArr[nIdx] = candG;
          fArr[nIdx] = candG + hEst(nix, niz);
          parent[nIdx] = cur;
          if (state[nIdx] === 1) {
            heapUp(heapPos[nIdx]);
          } else {
            heapPush(nIdx);
          }
        }
      }
    }

    if (!found) return null;

    const rawCells = [];
    let trace = goalIdx;
    while (trace >= 0) {
      const ix = trace % nx;
      const iz = (trace / nx) | 0;
      rawCells.push({
        x: ORIGIN_X + (ix + 0.5) * VOXEL_SIZE,
        z: ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE,
      });
      if (trace === startIdx) break;
      trace = parent[trace];
    }
    rawCells.reverse();
    if (rawCells.length > 0) {
      rawCells[0] = { x: startX, z: startZ };
      rawCells[rawCells.length - 1] = { x: goalX, z: goalZ };
    }

    const smoothed = smooth ? this._smoothCavePath(cave, rocks, rawCells, 0.58) : rawCells;
    return smoothed.length > 1 ? smoothed.slice(1) : smoothed;
  }

  _findDeepSpawnSpot(tierState) {
    const cave = tierState.caveData;
    const rng = createRng(`${this.worldSeed}_screamer_${tierState.tier}`);
    const entX = ORIGIN_X + (ELEVATOR_DOOR_IX + 0.5) * VOXEL_SIZE;
    const entZ = ORIGIN_Z + 1.5 * VOXEL_SIZE;
    const candidates = [];

    for (let ix = 3; ix < cave.nx - 3; ix += 2) {
      for (let iz = 6; iz < cave.nz - 3; iz += 2) {
        const idx = iz * cave.nx + ix;
        if (!cave.floorMask[idx]) continue;
        const wx = ORIGIN_X + (ix + 0.5) * VOXEL_SIZE;
        const wz = ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE;
        const sdf = getCaveSdfAtWorld(cave, wx, wz);
        if (sdf < 0.72) continue;
        if (this._isHazardCell(cave, wx, wz)) continue;
        if (this._isBlockedByRock(tierState.rocks, wx, wz, 0.9)) continue;
        const distFromEntrance = Math.hypot(wx - entX, wz - entZ);
        if (distFromEntrance < 34) continue;
        candidates.push({ x: wx, z: wz, dist: distFromEntrance, sdf });
      }
    }

    if (candidates.length === 0) {
      let farthest = null;
      let maxD = -1;
      for (let ix = 2; ix < cave.nx - 2; ix++) {
        for (let iz = 2; iz < cave.nz - 2; iz++) {
          if (!cave.floorMask[iz * cave.nx + ix]) continue;
          const wx = ORIGIN_X + (ix + 0.5) * VOXEL_SIZE;
          const wz = ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE;
          if (getCaveSdfAtWorld(cave, wx, wz) < 0.55) continue;
          const d = Math.hypot(wx - entX, wz - entZ);
          if (d > maxD) {
            maxD = d;
            farthest = { x: wx, z: wz, dist: d };
          }
        }
      }
      if (!farthest) return null;
      return { x: farthest.x, z: farthest.z, yaw: rng() * Math.PI * 2 };
    }

    candidates.sort((a, b) => b.dist - a.dist);
    const topPool = candidates.slice(0, Math.max(1, Math.floor(candidates.length * 0.25)));
    const pick = topPool[Math.floor(rng() * topPool.length)];
    return { x: pick.x, z: pick.z, yaw: rng() * Math.PI * 2 };
  }

  _pickLongRangePatrolRoute(cave, rocks = null, cx, cz, preferredHeading = null) {
    const primaryPool = [];
    const fallbackPool = [];

    for (let ix = 3; ix < cave.nx - 3; ix += 2) {
      for (let iz = 4; iz < cave.nz - 3; iz += 2) {
        const idx = iz * cave.nx + ix;
        if (!cave.floorMask[idx]) continue;
        const wx = ORIGIN_X + (ix + 0.5) * VOXEL_SIZE;
        const wz = ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE;
        if (this._isInsideElevatorCabin(wx, wz)) continue;
        if (this._distFromElevator(wx, wz) < 15.0) continue;
        const sdf = getCaveSdfAtWorld(cave, wx, wz);
        if (sdf < 0.65) continue;
        if (this._isHazardCell(cave, wx, wz)) continue;
        if (this._isBlockedByRock(rocks, wx, wz, 0.72)) continue;

        const dCur = Math.hypot(wx - cx, wz - cz);
        if (dCur >= PATROL_MIN_DIST && dCur <= PATROL_MAX_DIST) {
          primaryPool.push({ x: wx, z: wz, dist: dCur });
        } else if (dCur >= 28.0) {
          fallbackPool.push({ x: wx, z: wz, dist: dCur });
        }
      }
    }

    const shuffle = (arr) => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
    };

    const tryPool = primaryPool.length > 0 ? primaryPool : fallbackPool;
    if (tryPool.length > 0) {
      shuffle(tryPool);
      const maxTries = Math.min(8, tryPool.length);
      for (let i = 0; i < maxTries; i++) {
        const goal = tryPool[i];
        const path = this._findShortestCavePath(cave, rocks, cx, cz, goal.x, goal.z, true);
        if (path && path.length > 0) {
          return { goal: { x: goal.x, z: goal.z }, waypoints: path };
        }
      }
    }

    if (primaryPool.length > 0 && fallbackPool.length > 0) {
      fallbackPool.sort((a, b) => b.dist - a.dist);
      const topFb = fallbackPool.slice(0, Math.min(12, fallbackPool.length));
      shuffle(topFb);
      for (let i = 0; i < Math.min(5, topFb.length); i++) {
        const goal = topFb[i];
        const path = this._findShortestCavePath(cave, rocks, cx, cz, goal.x, goal.z, true);
        if (path && path.length > 0) {
          return { goal: { x: goal.x, z: goal.z }, waypoints: path };
        }
      }
    }

    const ang = preferredHeading !== null ? preferredHeading : Math.random() * Math.PI * 2;
    const fx = ORIGIN_X + (ELEVATOR_DOOR_IX + 0.5) * VOXEL_SIZE + Math.sin(ang) * 28.0;
    const fz = ORIGIN_Z + 12.0 * VOXEL_SIZE + Math.abs(Math.cos(ang)) * 32.0;
    return {
      goal: { x: fx, z: fz },
      waypoints: [{ x: fx, z: fz }],
    };
  }

  _findStealthTeleportSpot(cave, rocks, playerPos, camDir) {
    if (!cave || !playerPos) return null;
    const candidates = [];
    const hasCamDir = Boolean(camDir && (camDir.x !== 0 || camDir.z !== 0));
    const dirLenXZ = hasCamDir ? Math.hypot(camDir.x, camDir.z) || 1 : 1;
    const lookX = hasCamDir ? camDir.x / dirLenXZ : 0;
    const lookZ = hasCamDir ? camDir.z / dirLenXZ : -1;

    for (let ix = 3; ix < cave.nx - 3; ix += 2) {
      for (let iz = 4; iz < cave.nz - 3; iz += 2) {
        const idx = iz * cave.nx + ix;
        if (!cave.floorMask[idx]) continue;
        const wx = ORIGIN_X + (ix + 0.5) * VOXEL_SIZE;
        const wz = ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE;
        if (this._isInsideElevatorCabin(wx, wz)) continue;
        if (this._distFromElevator(wx, wz) < 15.0) continue;
        if (getCaveSdfAtWorld(cave, wx, wz) < 0.68) continue;
        if (this._isHazardCell(cave, wx, wz)) continue;
        if (this._isBlockedByRock(rocks, wx, wz, 0.78)) continue;

        const dx = wx - playerPos.x;
        const dz = wz - playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 14.0 || dist > 24.0) continue;

        const wy = getCaveFloorYAtWorld(cave, wx, wz);
        const hasLos = this._hasLineOfSight(cave, rocks, wx, wz, wy + 2.55, playerPos.x, playerPos.z, playerPos.y - 0.15);
        if (hasLos) continue;

        const dotPlayerLook = (dx / dist) * lookX + (dz / dist) * lookZ;
        const outsideFov = dotPlayerLook < 0.35;
        candidates.push({
          x: wx,
          y: wy,
          z: wz,
          score: (outsideFov ? 10 : 0) + (19 - Math.abs(dist - 19)),
        });
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score);
    const pool = candidates.slice(0, Math.min(8, candidates.length));
    return pool[Math.floor(Math.random() * pool.length)];
  }

  _createScreamerAt(tierKey, tierState, x, z, yaw = 0) {
    const cave = tierState.caveData;
    const y = getCaveFloorYAtWorld(cave, x, z);
    const route = this._pickLongRangePatrolRoute(cave, tierState.rocks, x, z, yaw);

    const record = {
      tierKey,
      pos: new THREE.Vector3(x, y, z),
      yaw,
      state: 'patrol', // patrol | roar | chase | attack | hit_freeze | stunned | finisher
      roarTimer: 0,
      attackTimer: 0,
      attackHitDone: false,
      attackCooldown: 0,
      hitFreezeTimer: 0,
      targetLockTimer: 0,
      lostLosTimer: 0,
      farBreakTimer: 0,
      chaseDuration: 0,
      chaseStaminaStart: null,
      wasWithinCloseChase: false,
      reaggroCooldown: 0,
      chasePath: null,
      chasePathIndex: 0,
      chasePathTimer: 0,
      stunTimer: 0,
      stunBuildTimer: 0,
      immunityTimer: 0,
      patrolGoal: route.goal,
      patrolWaypoints: route.waypoints,
      patrolIndex: 0,
      patrolPauseTimer: 0.4,
      stuckCheckTimer: 0,
      stuckCheckPos: new THREE.Vector3(x, y, z),
      timeSinceLastSeen: 0,
      entity: null,
    };

    const entity = createScreamerEntity({
      scale: 1.46,
      onFootstep: (heavy) => {
        sound.playScreamerFootstep(record.pos, heavy);
      },
    });
    entity.root.position.copy(record.pos);
    entity.root.rotation.y = yaw;
    entity.setAnim('walk', 'auto', 0.95);
    record.entity = entity;

    if (tierState.rootGroup) {
      tierState.rootGroup.add(entity.root);
    }
    this.screamers.push(record);
    return record;
  }

  _hasLineOfSight(cave, rocks, sx, sz, sy, px, pz, py) {
    const dx = px - sx;
    const dz = pz - sz;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) return true;
    const steps = Math.max(2, Math.ceil(dist / 0.4));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const wx = sx + dx * t;
      const wz = sz + dz * t;
      if (getCaveSdfAtWorld(cave, wx, wz) < 0.06) {
        return false;
      }
      if (rocks && rocks.length) {
        for (let rIdx = 0; rIdx < rocks.length; rIdx++) {
          const rock = rocks[rIdx];
          if (!rock.alive) continue;
          const rr = (rock.colliderRadius || 1.0) * 0.85;
          const ryTop = rock.basePos.y + (rock.colliderHeight || 1.25);
          const rayY = sy + (py - sy) * t;
          if (rayY <= ryTop && Math.hypot(wx - rock.basePos.x, wz - rock.basePos.z) < rr) {
            return false;
          }
        }
      }
    }
    return true;
  }

  _canSeePlayer(s, cave, rocks, playerPos, options = {}) {
    if (!playerPos) return false;
    const dx = playerPos.x - s.pos.x;
    const dz = playerPos.z - s.pos.z;
    const dist = Math.hypot(dx, dz);
    const anyBrightLight = Boolean(options.hasLanternLight || options.hasFlashlightBeam);
    const maxRange = anyBrightLight
      ? 27.0
      : options.isCrouching && !options.hasGlowstickLight
        ? 21.0
        : 25.0;
    if (dist > maxRange) return false;
    if (dist < 0.35) {
      return Math.abs(playerPos.y - s.pos.y) < 3.6;
    }
    // 150-degree forward vision cone (cos(75 deg) ≈ 0.2588); 210-degree blind zone behind
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    const dot = (dx / dist) * fx + (dz / dist) * fz;
    if (dot < 0.2588) return false;

    const eyeY = s.pos.y + 2.55;
    const targetY = playerPos.y - 0.15;
    if (Math.abs(targetY - eyeY) > 4.0) return false;
    return this._hasLineOfSight(cave, rocks, s.pos.x, s.pos.z, eyeY, playerPos.x, playerPos.z, targetY);
  }

  _isFlashlightTargetIlluminated(cave, rocks, camPos, camDir, targetPos) {
    if (!targetPos) return false;
    const dx = targetPos.x - camPos.x;
    const dy = targetPos.y - camPos.y;
    const dz = targetPos.z - camPos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist >= 10.0 || dist < 0.15) return false;
    const dot = (dx * camDir.x + dy * camDir.y + dz * camDir.z) / dist;
    if (dot < FLASHLIGHT_STUN_COS) return false;
    return this._hasLineOfSight(cave, rocks, camPos.x, camPos.z, camPos.y, targetPos.x, targetPos.z, targetPos.y);
  }

  _isFlashlightShiningOnEyes(s, cave, rocks, options) {
    if (!options?.hasFlashlightBeam || !options.camPos || !options.camDir || !s.entity) return false;
    s.entity.root.updateMatrixWorld(true);
    const headPos = s.entity.getWorldHeadPosition();
    if (this._isFlashlightTargetIlluminated(cave, rocks, options.camPos, options.camDir, headPos)) {
      return true;
    }
    if (typeof s.entity.getWorldChestPosition === 'function') {
      const chestPos = s.entity.getWorldChestPosition();
      if (this._isFlashlightTargetIlluminated(cave, rocks, options.camPos, options.camDir, chestPos)) {
        return true;
      }
    }
    return false;
  }

  _resolveCaveAndRockPushout(s, cave, rocks) {
    if (this._isInsideElevatorCabin(s.pos.x, s.pos.z)) {
      s.pos.z = ORIGIN_Z + 0.72;
    }
    for (let iter = 0; iter < 3; iter++) {
      const curSdf = getCaveSdfAtWorld(cave, s.pos.x, s.pos.z);
      if (curSdf >= SCREAMER_WALL_CLEARANCE) break;
      const grad = getCaveSdfGradAtWorld(cave, s.pos.x, s.pos.z);
      const push = Math.min(0.45, SCREAMER_WALL_CLEARANCE + 0.03 - curSdf);
      s.pos.x += grad.nx * push;
      s.pos.z += grad.nz * push;
    }

    if (rocks && rocks.length) {
      for (let r = 0; r < rocks.length; r++) {
        const rock = rocks[r];
        if (!rock.alive) continue;
        const minR = (rock.colliderRadius || 1.0) + SCREAMER_ROCK_CLEARANCE;
        const rdx = s.pos.x - rock.basePos.x;
        const rdz = s.pos.z - rock.basePos.z;
        const dist = Math.hypot(rdx, rdz);
        if (dist < minR) {
          const nx = dist > 0.02 ? rdx / dist : Math.sin(s.yaw);
          const nz = dist > 0.02 ? rdz / dist : Math.cos(s.yaw);
          const tx = rock.basePos.x + nx * (minR + 0.02);
          const tz = rock.basePos.z + nz * (minR + 0.02);
          if (getCaveSdfAtWorld(cave, tx, tz) >= 0.45 && !this._isInsideElevatorCabin(tx, tz)) {
            s.pos.x = tx;
            s.pos.z = tz;
          }
        }
      }
    }

    s.pos.y = getCaveFloorYAtWorld(cave, s.pos.x, s.pos.z);
  }

  _enforcePlayerSeparation(s, cave, rocks, playerPos, minDist = 1.32) {
    if (!playerPos || minDist <= 0) return;
    let dx = s.pos.x - playerPos.x;
    let dz = s.pos.z - playerPos.z;
    let d = Math.hypot(dx, dz);
    if (d >= minDist) return;

    let nx = 0;
    let nz = 0;
    if (d > 0.02) {
      nx = dx / d;
      nz = dz / d;
    } else {
      nx = -Math.sin(s.yaw);
      nz = -Math.cos(s.yaw);
      d = 0;
    }
    const pushOut = minDist - d;
    const tx = s.pos.x + nx * pushOut;
    const tz = s.pos.z + nz * pushOut;
    if (
      !this._isInsideElevatorCabin(tx, tz) &&
      getCaveSdfAtWorld(cave, tx, tz) >= SCREAMER_WALL_CLEARANCE &&
      !this._isBlockedByRock(rocks, tx, tz, SCREAMER_ROCK_CLEARANCE)
    ) {
      s.pos.x = tx;
      s.pos.z = tz;
      s.pos.y = getCaveFloorYAtWorld(cave, s.pos.x, s.pos.z);
    }
  }

  _isSegmentClear(cave, rocks, sx, sz, tx, tz, curSdf, minElevatorDist, curElevDist, playerPos, minPlayerDist, curPlayerDist) {
    const dist = Math.hypot(tx - sx, tz - sz);
    const subSteps = Math.max(1, Math.min(8, Math.ceil(dist / 0.22)));
    for (let step = 1; step <= subSteps; step++) {
      const t = step / subSteps;
      const wx = sx + (tx - sx) * t;
      const wz = sz + (tz - sz) * t;
      if (this._isInsideElevatorCabin(wx, wz)) return false;
      if (minElevatorDist > 0) {
        const nextElevDist = this._distFromElevator(wx, wz);
        if (nextElevDist < minElevatorDist && nextElevDist <= curElevDist) return false;
      }
      if (playerPos && minPlayerDist > 0) {
        const nextPlayerDist = Math.hypot(wx - playerPos.x, wz - playerPos.z);
        if (nextPlayerDist < minPlayerDist && nextPlayerDist < curPlayerDist) return false;
      }
      const sdf = getCaveSdfAtWorld(cave, wx, wz);
      if (sdf < SCREAMER_WALL_CLEARANCE) {
        // Only permit stepping if already clipped and strictly increasing SDF toward corridor center
        if (!(curSdf < SCREAMER_WALL_CLEARANCE && sdf > curSdf + 0.015)) {
          return false;
        }
      }
      if (this._isBlockedByRock(rocks, wx, wz, SCREAMER_ROCK_CLEARANCE)) {
        return false;
      }
    }
    return true;
  }

  _steerAndMove(s, cave, rocks, desiredAngle, speed, dt, minElevatorDist = 0, playerPos = null, minPlayerDist = 0) {
    const tryAngles = [0, 0.35, -0.35, 0.72, -0.72, 1.15, -1.15, 1.6, -1.6];
    let chosenAngle = desiredAngle;
    let moved = false;
    const stepLen = speed * dt;
    const curSdf = getCaveSdfAtWorld(cave, s.pos.x, s.pos.z);
    const curElevDist = minElevatorDist > 0 ? this._distFromElevator(s.pos.x, s.pos.z) : 999;
    const curPlayerDist = playerPos && minPlayerDist > 0 ? Math.hypot(s.pos.x - playerPos.x, s.pos.z - playerPos.z) : 999;

    for (let i = 0; i < tryAngles.length; i++) {
      const ang = desiredAngle + tryAngles[i];
      const nx = s.pos.x + Math.sin(ang) * stepLen;
      const nz = s.pos.z + Math.cos(ang) * stepLen;
      if (
        this._isSegmentClear(
          cave,
          rocks,
          s.pos.x,
          s.pos.z,
          nx,
          nz,
          curSdf,
          minElevatorDist,
          curElevDist,
          playerPos,
          minPlayerDist,
          curPlayerDist
        )
      ) {
        s.pos.x = nx;
        s.pos.z = nz;
        chosenAngle = ang;
        moved = true;
        break;
      }
    }

    this._resolveCaveAndRockPushout(s, cave, rocks);
    return { angle: chosenAngle, moved };
  }

  update(dt, activeTierKey, tierState, playerPos, playerMoveSpeed = 5.6, options = {}) {
    if (!tierState?.caveData) return null;
    const cave = tierState.caveData;
    const rocks = tierState.rocks || [];
    // +60% faster than player walking speed (8.96 m/s base) — 25% below player sprint boost (1.80x = 10.08 m/s) instead of 50% (1.40x)
    const chaseSpeed = playerMoveSpeed * 1.60;
    const patrolSpeed = 2.35;
    let attackHit = null;

    for (let i = 0; i < this.screamers.length; i++) {
      const s = this.screamers[i];
      if (s.tierKey !== activeTierKey) continue;
      s.entity.root.visible = true;
      if (s.attackCooldown > 0) s.attackCooldown = Math.max(0, s.attackCooldown - dt);
      if (s.reaggroCooldown > 0) s.reaggroCooldown = Math.max(0, s.reaggroCooldown - dt);
      if (s.immunityTimer > 0) {
        s.immunityTimer = Math.max(0, s.immunityTimer - dt);
        s.entity.setStunImmunityVisual(s.immunityTimer > 0, s.immunityTimer);
      } else {
        s.entity.setStunImmunityVisual(false, 0);
      }

      if (options.finisherEntity === s.entity) {
        s.state = 'finisher';
        s.stunBuildTimer = 0;
        s.timeSinceLastSeen = 0;
        continue;
      }

      if (s.state === 'finisher') {
        s.attackCooldown = Math.max(s.attackCooldown, 2.8);
        this._resetToPatrol(s, cave, rocks, 3.0);
      }

      const dx = playerPos ? playerPos.x - s.pos.x : 999;
      const dz = playerPos ? playerPos.z - s.pos.z : 999;
      const distToPlayer = Math.hypot(dx, dz);

      const currentSprintSpent = typeof options.sprintStaminaSpent === 'number' ? options.sprintStaminaSpent : 0;
      if (s.state !== 'patrol' && (s.chaseStaminaStart === null || s.chaseStaminaStart === undefined)) {
        s.chaseStaminaStart = currentSprintSpent;
      }
      const sprintSpentInChase =
        s.state !== 'patrol' && typeof s.chaseStaminaStart === 'number'
          ? Math.max(0, currentSprintSpent - s.chaseStaminaStart)
          : 0;
      const staminaSpentShakeOff = sprintSpentInChase >= CHASE_STAMINA_BREAK_SPENT;

      // Hand-Crank Flashlight Stun (aim < 25 deg, dist < 10m, unobstructed 0.4s -> 2.5s Stun, then 25s immunity)
      if (s.state !== 'stunned' && s.immunityTimer <= 0 && !options.ignorePlayer && playerPos) {
        if (this._isFlashlightShiningOnEyes(s, cave, rocks, options)) {
          s.stunBuildTimer += dt;
          if (s.stunBuildTimer >= 0.4) {
            s.state = 'stunned';
            s.stunTimer = 2.5;
            s.stunBuildTimer = 0;
            s.lostLosTimer = 0;
            s.farBreakTimer = 0;
            s.timeSinceLastSeen = 0;
            s.entity.setAnim('stunned', 'recoil', 1.0);
            sound.playScreamerBlinded(s.pos);
            this.onAlert?.('Kẻ Hét đã bị lóa mắt!', 'warn', 2400);
          }
        } else {
          s.stunBuildTimer = Math.max(0, s.stunBuildTimer - dt * 1.4);
        }
      } else if (s.state !== 'stunned') {
        s.stunBuildTimer = 0;
      }

      if (s.state === 'stunned') {
        s.stunTimer -= dt;
        s.timeSinceLastSeen = 0;
        s.entity.setAnim('stunned', 'recoil', 1.0);
        if (s.stunTimer <= 0) {
          s.immunityTimer = 25.0;
          s.entity.setStunImmunityVisual(true, 25.0);
          if (playerPos && !options.ignorePlayer && distToPlayer <= CHASE_BREAK_DIST && !staminaSpentShakeOff) {
            s.state = 'chase';
            s.targetLockTimer = 2.5;
            s.lostLosTimer = 0;
            s.farBreakTimer = 0;
            s.chaseDuration = 0;
            s.chaseStaminaStart = currentSprintSpent;
            s.wasWithinCloseChase = true;
            s.chasePath = null;
            s.chasePathTimer = 0;
            s.entity.setAnim('lunge', 'frenzy', 1.26);
            sound.playScreamerRoar(s.pos);
          } else {
            this._resetToPatrol(s, cave, rocks, 2.5);
          }
        }
      } else if (s.state === 'hit_freeze') {
        s.hitFreezeTimer -= dt;
        s.timeSinceLastSeen = 0;
        s.targetLockTimer = 2.5;
        if (playerPos) {
          s.yaw = approachAngle(s.yaw, Math.atan2(dx, dz), dt * 4.5);
        }
        s.entity.setAnim('idle', 'snarl', 0.95);
        if (s.hitFreezeTimer <= 0) {
          if (!playerPos || options.ignorePlayer || distToPlayer > 36.0 || staminaSpentShakeOff) {
            this._resetToPatrol(s, cave, rocks, 3.5);
          } else {
            s.state = 'chase';
            s.targetLockTimer = 2.5;
            s.lostLosTimer = 0;
            s.farBreakTimer = 0;
            s.chaseDuration = 0;
            s.chaseStaminaStart = currentSprintSpent;
            s.wasWithinCloseChase = distToPlayer <= CHASE_BREAK_DIST;
            s.chasePath = null;
            s.chasePathTimer = 0;
            s.entity.setAnim('lunge', 'frenzy', 1.26);
          }
        }
      } else if (s.state === 'patrol') {
        // Deaf to noise — detects ONLY via 150-deg forward vision cone (skipped during shake-off cooldown)
        if (
          s.reaggroCooldown <= 0 &&
          playerPos &&
          !options.ignorePlayer &&
          this._canSeePlayer(s, cave, rocks, playerPos, options)
        ) {
          s.state = 'roar';
          s.roarTimer = 0.8;
          s.targetLockTimer = 2.5;
          s.lostLosTimer = 0;
          s.farBreakTimer = 0;
          s.chaseDuration = 0;
          s.chaseStaminaStart = currentSprintSpent;
          s.wasWithinCloseChase = distToPlayer <= CHASE_BREAK_DIST;
          s.timeSinceLastSeen = 0;
          s.yaw = Math.atan2(dx, dz);
          s.entity.setAnim('roar', 'roar', 1.25);
          sound.playScreamerRoar(s.pos);
          this.onAlert?.('KẺ HÉT ĐÃ PHÁT HIỆN BẠN — CHẠY NGAY!', 'stinger', 2200);
        } else {
          // Track time unseen for 120s stealth repositioning
          if (playerPos && !options.ignorePlayer) {
            s.timeSinceLastSeen += dt;
            if (s.timeSinceLastSeen >= 120.0) {
              const spot = this._findStealthTeleportSpot(cave, rocks, playerPos, options.camDir);
              if (spot) {
                s.pos.set(spot.x, spot.y, spot.z);
                s.yaw = Math.random() * Math.PI * 2;
                const route = this._pickLongRangePatrolRoute(cave, rocks, spot.x, spot.z, s.yaw);
                s.patrolGoal = route.goal;
                s.patrolWaypoints = route.waypoints;
                s.patrolIndex = 0;
                s.patrolPauseTimer = 0.35;
                s.stuckCheckTimer = 0;
                s.stuckCheckPos.copy(s.pos);
              }
              s.timeSinceLastSeen = 0;
            }
          }

          if (s.patrolPauseTimer > 0) {
            s.patrolPauseTimer -= dt;
            s.stuckCheckTimer = 0;
            s.stuckCheckPos.copy(s.pos);
            s.entity.setAnim('idle', 'stalker', 1.0);
          } else {
            if (!s.patrolWaypoints || s.patrolWaypoints.length === 0) {
              const route = this._pickLongRangePatrolRoute(cave, rocks, s.pos.x, s.pos.z, s.yaw);
              s.patrolGoal = route.goal;
              s.patrolWaypoints = route.waypoints;
              s.patrolIndex = 0;
            }
            const wp = s.patrolWaypoints[s.patrolIndex] || s.patrolGoal || s.pos;
            const wdx = wp.x - s.pos.x;
            const wdz = wp.z - s.pos.z;
            const wDist = Math.hypot(wdx, wdz);
            if (wDist < 1.15) {
              s.patrolIndex += 1;
              if (s.patrolIndex >= s.patrolWaypoints.length) {
                // Arrived at 60–120m destination -> repeat cycle with new random 60–120m shortest path
                const route = this._pickLongRangePatrolRoute(cave, rocks, s.pos.x, s.pos.z, s.yaw);
                s.patrolGoal = route.goal;
                s.patrolWaypoints = route.waypoints;
                s.patrolIndex = 0;
                s.patrolPauseTimer = 0.55;
              }
              s.stuckCheckTimer = 0;
              s.stuckCheckPos.copy(s.pos);
            } else {
              const targetAngle = Math.atan2(wdx, wdz);
              const steerRes = this._steerAndMove(s, cave, rocks, targetAngle, patrolSpeed, dt, 15.0);
              s.yaw = approachAngle(s.yaw, steerRes.angle, dt * 5.2);
              s.entity.setAnim('walk', 'auto', 0.95);

              // Anti-stuck recovery: re-solve shortest path to same 60-120m goal or pick fresh goal
              s.stuckCheckTimer += dt;
              if (s.stuckCheckTimer >= 1.6) {
                const movedDist = Math.hypot(s.pos.x - s.stuckCheckPos.x, s.pos.z - s.stuckCheckPos.z);
                if (movedDist < 0.48) {
                  let repath = s.patrolGoal
                    ? this._findShortestCavePath(cave, rocks, s.pos.x, s.pos.z, s.patrolGoal.x, s.patrolGoal.z, true)
                    : null;
                  if (!repath || repath.length === 0) {
                    const route = this._pickLongRangePatrolRoute(cave, rocks, s.pos.x, s.pos.z, s.yaw);
                    s.patrolGoal = route.goal;
                    repath = route.waypoints;
                  }
                  s.patrolWaypoints = repath;
                  s.patrolIndex = 0;
                }
                s.stuckCheckTimer = 0;
                s.stuckCheckPos.copy(s.pos);
              }
            }
          }
        }
      } else if (s.state === 'roar') {
        s.roarTimer -= dt;
        s.timeSinceLastSeen = 0;
        if (playerPos) {
          s.yaw = approachAngle(s.yaw, Math.atan2(dx, dz), dt * 6.5);
        }
        s.entity.setAnim('roar', 'roar', 1.25);
        if (s.roarTimer <= 0) {
          if (!playerPos || options.ignorePlayer || distToPlayer > 38.0 || staminaSpentShakeOff) {
            this._resetToPatrol(s, cave, rocks, 3.5);
          } else {
            s.state = 'chase';
            s.targetLockTimer = 2.5;
            s.lostLosTimer = 0;
            s.farBreakTimer = 0;
            s.chaseDuration = 0;
            s.wasWithinCloseChase = distToPlayer <= CHASE_BREAK_DIST;
            s.chasePath = null;
            s.chasePathTimer = 0;
            s.entity.setAnim('lunge', 'frenzy', 1.26);
          }
        }
      } else if (s.state === 'chase') {
        s.timeSinceLastSeen = 0;
        s.chaseDuration += dt;
        if (distToPlayer <= CHASE_BREAK_DIST) {
          s.wasWithinCloseChase = true;
          s.farBreakTimer = 0;
        } else {
          s.farBreakTimer += dt;
        }

        const hasLos =
          playerPos &&
          this._hasLineOfSight(cave, rocks, s.pos.x, s.pos.z, s.pos.y + 2.55, playerPos.x, playerPos.z, playerPos.y - 0.15);

        // Only refresh lock timer while within 30m and visible
        if (hasLos && distToPlayer <= CHASE_BREAK_DIST) {
          s.lostLosTimer = 0;
          s.targetLockTimer = Math.max(s.targetLockTimer, 2.5);
        } else {
          if (!hasLos) {
            s.lostLosTimer += dt;
          } else {
            s.lostLosTimer = 0;
          }
          if (s.targetLockTimer > 0) {
            s.targetLockTimer = Math.max(0, s.targetLockTimer - dt);
          }
        }

        // Break chase if player opens > 30m gap OR spends >= 150 sprint stamina during chase
        const escapedByDistance =
          distToPlayer > CHASE_BREAK_DIST &&
          (
            (s.wasWithinCloseChase && s.farBreakTimer >= 0.25) ||
            (!hasLos && s.lostLosTimer >= 0.55) ||
            s.targetLockTimer <= 0 ||
            (distToPlayer > 36.0 && s.chaseDuration >= 0.9)
          );
        const escapedByStamina = staminaSpentShakeOff && s.chaseDuration >= 0.3;

        if (!playerPos || options.ignorePlayer || escapedByDistance || escapedByStamina) {
          this._resetToPatrol(s, cave, rocks, 4.5);
        } else if (distToPlayer <= 2.75 && s.attackCooldown <= 0 && hasLos) {
          s.state = 'attack';
          s.attackTimer = 0;
          s.attackHitDone = false;
          s.attackCooldown = 1.65;
          s.yaw = Math.atan2(dx, dz);
          s.entity.setAnim('attack', 'snarl', 1.25);
          sound.playScreamerWhoosh(s.pos);
        } else {
          // Shortest-path corner routing when direct walk line to player is obstructed
          let targetX = playerPos.x;
          let targetZ = playerPos.z;
          const directClear = this._hasClearWalkLine(cave, rocks, s.pos.x, s.pos.z, playerPos.x, playerPos.z, 0.56);
          if (directClear) {
            s.chasePath = null;
          } else {
            s.chasePathTimer -= dt;
            if (!s.chasePath || s.chasePathIndex >= s.chasePath.length || s.chasePathTimer <= 0) {
              s.chasePath = this._findShortestCavePath(cave, rocks, s.pos.x, s.pos.z, playerPos.x, playerPos.z, true);
              s.chasePathIndex = 0;
              s.chasePathTimer = 0.32;
            }
            if (s.chasePath && s.chasePath.length > 0) {
              while (
                s.chasePathIndex < s.chasePath.length - 1 &&
                Math.hypot(s.chasePath[s.chasePathIndex].x - s.pos.x, s.chasePath[s.chasePathIndex].z - s.pos.z) < 1.15
              ) {
                s.chasePathIndex++;
              }
              const cwp = s.chasePath[s.chasePathIndex];
              if (cwp) {
                targetX = cwp.x;
                targetZ = cwp.z;
              }
            }
          }

          const desiredAngle = Math.atan2(targetX - s.pos.x, targetZ - s.pos.z);
          const steerRes = this._steerAndMove(
            s,
            cave,
            rocks,
            desiredAngle,
            chaseSpeed,
            dt,
            0,
            options.ignorePlayer ? null : playerPos,
            1.35
          );
          s.yaw = approachAngle(s.yaw, steerRes.angle, dt * 10.5);
          s.entity.setAnim('lunge', 'frenzy', 1.26);
        }
      } else if (s.state === 'attack') {
        s.timeSinceLastSeen = 0;
        s.attackTimer += dt;
        if (playerPos) {
          s.yaw = approachAngle(s.yaw, Math.atan2(dx, dz), dt * 12.0);
        }
        // Physical lunge forward toward player during windup/strike while keeping safe separation
        if (s.attackTimer < 0.40 && !options.ignorePlayer && playerPos) {
          const lungeAng = Math.atan2(dx, dz);
          this._steerAndMove(s, cave, rocks, lungeAng, chaseSpeed * 1.15, dt, 0, playerPos, 1.18);
        }
        s.entity.setAnim('attack', 'snarl', 1.25);

        if (!s.attackHitDone && s.attackTimer >= 0.14 && s.attackTimer <= 0.44 && playerPos && !options.ignorePlayer) {
          const adx = playerPos.x - s.pos.x;
          const adz = playerPos.z - s.pos.z;
          const aDist = Math.hypot(adx, adz);
          const fx = Math.sin(s.yaw);
          const fz = Math.cos(s.yaw);
          const hitDot = aDist > 0.05 ? (adx / aDist) * fx + (adz / aDist) * fz : 1;
          const inStrikeCone = aDist <= 2.85 && (hitDot >= -0.25 || aDist <= 1.65);
          if (
            inStrikeCone &&
            Math.abs(playerPos.y - s.pos.y) < 3.6 &&
            this._hasLineOfSight(cave, rocks, s.pos.x, s.pos.z, s.pos.y + 2.35, playerPos.x, playerPos.z, playerPos.y - 0.15)
          ) {
            s.attackHitDone = true;
            if (!options.playerInvulnerable) {
              s.attackCooldown = Math.max(s.attackCooldown, 2.95); // >= 2.8s anti-stun-lock cooldown
              s.hitFreezeTimer = 2.0; // Screamer freezes in place for 2.0s upon landing a hit
              s.targetLockTimer = 2.5;
              s.lostLosTimer = 0;
              s.farBreakTimer = 0;
              s.state = 'hit_freeze';
              s.entity.setAnim('idle', 'snarl', 0.95);
              sound.playScreamerRoar(s.pos);
              attackHit = {
                damage: 35,
                entity: s.entity,
                fromPos: s.pos.clone(),
              };
            }
          }
        }

        if (s.state === 'attack' && s.attackTimer >= 0.62) {
          if (!playerPos || options.ignorePlayer || distToPlayer > 36.0 || staminaSpentShakeOff) {
            this._resetToPatrol(s, cave, rocks, 4.0);
          } else {
            s.state = 'chase';
            s.targetLockTimer = Math.max(s.targetLockTimer, 2.5);
            s.lostLosTimer = 0;
            s.farBreakTimer = 0;
            s.entity.setAnim('lunge', 'frenzy', 1.26);
          }
        }
      }

      if (!options.ignorePlayer && playerPos && s.state !== 'finisher') {
        this._enforcePlayerSeparation(s, cave, rocks, playerPos, s.state === 'attack' ? 1.18 : 1.32);
      }
      this._resolveCaveAndRockPushout(s, cave, rocks);

      s.entity.root.position.copy(s.pos);
      s.entity.root.rotation.y = s.yaw;
      s.entity.update(dt, false);
    }

    return attackHit;
  }
}
