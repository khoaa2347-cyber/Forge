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
  }

  resetForNewSeed(worldSeed) {
    this.clearAll();
    this.seededTierSpawned.clear();
    this.worldSeed = String(worldSeed || '123456');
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
        let spot = this._findStealthTeleportSpot(cave, rocks, playerPos, null);
        if (!spot) {
          const wps = this._buildPatrolWaypoints(cave, playerPos.x, playerPos.z, rocks);
          if (wps.length > 0) {
            const pick = wps.reduce((best, wp) => {
              const d = Math.hypot(wp.x - playerPos.x, wp.z - playerPos.z);
              return d > best.d ? { wp, d } : best;
            }, { wp: wps[0], d: -1 }).wp;
            spot = {
              x: pick.x,
              y: getCaveFloorYAtWorld(cave, pick.x, pick.z),
              z: pick.z,
            };
          }
        }
        if (spot) {
          s.pos.set(spot.x, spot.y, spot.z);
          s.yaw = Math.atan2(s.pos.x - playerPos.x, s.pos.z - playerPos.z);
        }
        s.state = 'patrol';
        s.targetLockTimer = 0;
        s.lostLosTimer = 0;
        s.hitFreezeTimer = 0;
        s.stunTimer = 0;
        s.stunBuildTimer = 0;
        s.timeSinceLastSeen = 0;
        s.attackCooldown = Math.max(s.attackCooldown, 3.0);
        s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z, rocks, s.yaw);
        s.patrolIndex = 0;
        s.patrolPauseTimer = 0.65;
        s.stuckCheckTimer = 0;
        s.stuckCheckPos.copy(s.pos);
        s.entity.root.position.copy(s.pos);
        s.entity.root.rotation.y = s.yaw;
        s.entity.setAnim('walk', 'auto', 0.95);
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
      if (getCaveSdfAtWorld(cave, tx, tz) >= 0.48 && !this._isHazardCell(cave, tx, tz)) {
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
          if (getCaveSdfAtWorld(cave, wx, wz) < 0.55) continue;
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

  _isBlockedByRock(rocks, wx, wz, margin = 0.72) {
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
          if (getCaveSdfAtWorld(cave, wx, wz) < 0.45) continue;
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

  _distFromElevator(x, z) {
    const entX = ORIGIN_X + (ELEVATOR_DOOR_IX + 0.5) * VOXEL_SIZE;
    const entZ = ORIGIN_Z + 1.5 * VOXEL_SIZE;
    return Math.hypot(x - entX, z - entZ);
  }

  _buildPatrolWaypoints(cave, cx, cz, rocks = null, preferredHeading = null) {
    const wideCandidates = [];
    const fallbackCandidates = [];

    for (let ix = 3; ix < cave.nx - 3; ix += 2) {
      for (let iz = 4; iz < cave.nz - 3; iz += 2) {
        const idx = iz * cave.nx + ix;
        if (!cave.floorMask[idx]) continue;
        const wx = ORIGIN_X + (ix + 0.5) * VOXEL_SIZE;
        const wz = ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE;
        if (this._distFromElevator(wx, wz) < 15.0) continue;
        const sdf = getCaveSdfAtWorld(cave, wx, wz);
        if (sdf < 0.62) continue;
        if (this._isHazardCell(cave, wx, wz)) continue;
        if (this._isBlockedByRock(rocks, wx, wz, 0.72)) continue;

        const dCur = Math.hypot(wx - cx, wz - cz);
        if (dCur >= 20.0 && dCur <= 45.0) {
          let dirAlign = 0;
          if (preferredHeading !== null && dCur > 0.1) {
            const hx = Math.sin(preferredHeading);
            const hz = Math.cos(preferredHeading);
            dirAlign = ((wx - cx) / dCur) * hx + ((wz - cz) / dCur) * hz;
          }
          wideCandidates.push({ x: wx, z: wz, dist: dCur, sdf, dirAlign });
        } else if (dCur >= 10.0) {
          fallbackCandidates.push({ x: wx, z: wz, dist: dCur, sdf, dirAlign: 0 });
        }
      }
    }

    const pool = wideCandidates.length > 0 ? wideCandidates : fallbackCandidates;
    const pts = [];
    if (pool.length > 0) {
      // Sort first by corridor clearance/heading preference while retaining stochasticity
      if (preferredHeading !== null && wideCandidates.length > 0) {
        pool.sort((a, b) => (b.dirAlign * 1.4 + b.sdf * 0.4) - (a.dirAlign * 1.4 + a.sdf * 0.4));
      } else {
        // Shuffle pool cleanly
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = pool[i];
          pool[i] = pool[j];
          pool[j] = tmp;
        }
      }

      for (let i = 0; i < pool.length && pts.length < 4; i++) {
        const cand = pool[i];
        if (!pts.some((p) => Math.hypot(p.x - cand.x, p.z - cand.z) < 12.0)) {
          pts.push({ x: cand.x, z: cand.z });
        }
      }
      if (pts.length === 0) {
        pts.push({ x: pool[0].x, z: pool[0].z });
      }
    }

    if (pts.length === 0) {
      const entX = ORIGIN_X + (ELEVATOR_DOOR_IX + 0.5) * VOXEL_SIZE;
      const entZ = ORIGIN_Z + 1.5 * VOXEL_SIZE;
      const ang = Math.atan2(cx - entX, cz - entZ) || 0;
      pts.push({ x: entX + Math.sin(ang) * 22.0, z: entZ + Math.cos(ang) * 22.0 });
    }
    return pts;
  }

  _pickClearHeadingWaypoint(cave, rocks, sx, sz, currentYaw) {
    const sign = Math.random() < 0.5 ? -1 : 1;
    const rotRad = ((90 + Math.random() * 60) * Math.PI) / 180;
    const baseYaw = normalizeAngle(currentYaw + sign * rotRad);

    // Search angles around the rotated heading for a long, unobstructed corridor 20..45m away
    const offsets = [0, 0.28 * sign, -0.28 * sign, 0.55 * sign, -0.55 * sign];
    for (const off of offsets) {
      const ang = baseYaw + off;
      const dirX = Math.sin(ang);
      const dirZ = Math.cos(ang);
      for (let dist = 36; dist >= 16; dist -= 4) {
        const tx = sx + dirX * dist;
        const tz = sz + dirZ * dist;
        if (this._distFromElevator(tx, tz) < 15.0) continue;
        if (getCaveSdfAtWorld(cave, tx, tz) < 0.62) continue;
        if (this._isHazardCell(cave, tx, tz)) continue;
        if (this._isBlockedByRock(rocks, tx, tz, 0.72)) continue;
        return { yaw: ang, wp: { x: tx, z: tz } };
      }
    }

    const wide = this._buildPatrolWaypoints(cave, sx, sz, rocks, baseYaw);
    return { yaw: baseYaw, wp: wide[0] || { x: sx + Math.sin(baseYaw) * 22, z: sz + Math.cos(baseYaw) * 22 } };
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
        if (this._distFromElevator(wx, wz) < 15.0) continue;
        if (getCaveSdfAtWorld(cave, wx, wz) < 0.65) continue;
        if (this._isHazardCell(cave, wx, wz)) continue;
        if (this._isBlockedByRock(rocks, wx, wz, 0.78)) continue;

        const dx = wx - playerPos.x;
        const dz = wz - playerPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 14.0 || dist > 22.0) continue;

        const wy = getCaveFloorYAtWorld(cave, wx, wz);
        // Must have NO line of sight to/from player so Screamer spawns hidden & stays in patrol
        const hasLos = this._hasLineOfSight(cave, rocks, wx, wz, wy + 2.55, playerPos.x, playerPos.z, playerPos.y - 0.15);
        if (hasLos) continue;

        const dotPlayerLook = (dx / dist) * lookX + (dz / dist) * lookZ;
        const outsideFov = dotPlayerLook < 0.35;
        candidates.push({
          x: wx,
          y: wy,
          z: wz,
          score: (outsideFov ? 10 : 0) + (18 - Math.abs(dist - 18)),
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
      stunTimer: 0,
      stunBuildTimer: 0,
      immunityTimer: 0,
      patrolWaypoints: this._buildPatrolWaypoints(cave, x, z, tierState.rocks),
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
    const steps = Math.max(2, Math.ceil(dist / 0.45));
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
      ? 12.0
      : options.isCrouching && !options.hasGlowstickLight
        ? 6.0
        : 10.0;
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
    if (getCaveSdfAtWorld(cave, tx, tz) >= 0.42 && !this._isBlockedByRock(rocks, tx, tz, 0.44)) {
      s.pos.x = tx;
      s.pos.z = tz;
      s.pos.y = getCaveFloorYAtWorld(cave, s.pos.x, s.pos.z);
    }
  }

  _steerAndMove(s, cave, rocks, desiredAngle, speed, dt, minElevatorDist = 0, playerPos = null, minPlayerDist = 0) {
    const tryAngles = [0, 0.42, -0.42, 0.85, -0.85, 1.32, -1.32, 1.78, -1.78];
    let chosenAngle = desiredAngle;
    let moved = false;
    const curElevDist = minElevatorDist > 0 ? this._distFromElevator(s.pos.x, s.pos.z) : 999;
    const curPlayerDist = playerPos && minPlayerDist > 0 ? Math.hypot(s.pos.x - playerPos.x, s.pos.z - playerPos.z) : 999;

    for (let i = 0; i < tryAngles.length; i++) {
      const ang = desiredAngle + tryAngles[i];
      const nx = s.pos.x + Math.sin(ang) * speed * dt;
      const nz = s.pos.z + Math.cos(ang) * speed * dt;
      if (minElevatorDist > 0) {
        const nextElevDist = this._distFromElevator(nx, nz);
        if (nextElevDist < minElevatorDist && nextElevDist <= curElevDist) continue;
      }
      if (playerPos && minPlayerDist > 0) {
        const nextPlayerDist = Math.hypot(nx - playerPos.x, nz - playerPos.z);
        if (nextPlayerDist < minPlayerDist && nextPlayerDist < curPlayerDist) continue;
      }
      const sdf = getCaveSdfAtWorld(cave, nx, nz);
      if (sdf < 0.44) continue;

      let hitRock = false;
      if (rocks && rocks.length) {
        for (let r = 0; r < rocks.length; r++) {
          const rock = rocks[r];
          if (!rock.alive) continue;
          const minR = (rock.colliderRadius || 1.0) + 0.46;
          if (Math.hypot(nx - rock.basePos.x, nz - rock.basePos.z) < minR) {
            hitRock = true;
            break;
          }
        }
      }
      if (hitRock) continue;

      s.pos.x = nx;
      s.pos.z = nz;
      chosenAngle = ang;
      moved = true;
      break;
    }

    if (!moved) {
      const grad = getCaveSdfGradAtWorld(cave, s.pos.x, s.pos.z);
      const curSdf = getCaveSdfAtWorld(cave, s.pos.x, s.pos.z);
      if (curSdf < 0.48) {
        s.pos.x += grad.nx * (0.48 - curSdf);
        s.pos.z += grad.nz * (0.48 - curSdf);
      }
    }

    s.pos.y = getCaveFloorYAtWorld(cave, s.pos.x, s.pos.z);
    return chosenAngle;
  }

  update(dt, activeTierKey, tierState, playerPos, playerMoveSpeed = 5.6, options = {}) {
    if (!tierState?.caveData) return null;
    const cave = tierState.caveData;
    const rocks = tierState.rocks || [];
    // +40% faster than player walking speed (7.84 m/s base), slower than player sprint (1.80x = 10.08 m/s)
    const chaseSpeed = playerMoveSpeed * 1.40;
    const patrolSpeed = 2.25;
    let attackHit = null;

    for (let i = 0; i < this.screamers.length; i++) {
      const s = this.screamers[i];
      if (s.tierKey !== activeTierKey) continue;
      s.entity.root.visible = true;
      if (s.attackCooldown > 0) s.attackCooldown = Math.max(0, s.attackCooldown - dt);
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
        s.state = 'patrol';
        s.targetLockTimer = 0;
        s.lostLosTimer = 0;
        s.hitFreezeTimer = 0;
        s.stunTimer = 0;
        s.stunBuildTimer = 0;
        s.attackCooldown = Math.max(s.attackCooldown, 2.8);
        s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z, rocks, s.yaw);
        s.patrolIndex = 0;
        s.patrolPauseTimer = 0.5;
        s.stuckCheckTimer = 0;
        s.stuckCheckPos.copy(s.pos);
        s.entity.setAnim('walk', 'auto', 0.95);
      }

      const dx = playerPos ? playerPos.x - s.pos.x : 999;
      const dz = playerPos ? playerPos.z - s.pos.z : 999;
      const distToPlayer = Math.hypot(dx, dz);

      // Hand-Crank Flashlight Stun (aim < 25 deg, dist < 10m, unobstructed 0.4s -> 2.5s Stun, then 25s immunity)
      if (s.state !== 'stunned' && s.immunityTimer <= 0 && !options.ignorePlayer && playerPos) {
        if (this._isFlashlightShiningOnEyes(s, cave, rocks, options)) {
          s.stunBuildTimer += dt;
          if (s.stunBuildTimer >= 0.4) {
            s.state = 'stunned';
            s.stunTimer = 2.5;
            s.stunBuildTimer = 0;
            s.lostLosTimer = 0;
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
          if (playerPos && !options.ignorePlayer && distToPlayer <= 16.0) {
            s.state = 'chase';
            s.targetLockTimer = 2.5;
            s.lostLosTimer = 0;
            s.entity.setAnim('lunge', 'frenzy', 1.18);
            sound.playScreamerRoar(s.pos);
          } else {
            s.state = 'patrol';
            s.targetLockTimer = 0;
            s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z, rocks);
            s.patrolIndex = 0;
            s.stuckCheckTimer = 0;
            s.stuckCheckPos.copy(s.pos);
            s.entity.setAnim('walk', 'auto', 0.95);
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
          if (!playerPos || options.ignorePlayer || distToPlayer > 34.0) {
            s.state = 'patrol';
            s.targetLockTimer = 0;
            s.lostLosTimer = 0;
            s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z, rocks);
            s.patrolIndex = 0;
            s.stuckCheckTimer = 0;
            s.stuckCheckPos.copy(s.pos);
            s.entity.setAnim('walk', 'auto', 0.95);
          } else {
            s.state = 'chase';
            s.targetLockTimer = 2.5;
            s.lostLosTimer = 0;
            s.entity.setAnim('lunge', 'frenzy', 1.18);
          }
        }
      } else if (s.state === 'patrol') {
        // Deaf to noise — detects ONLY via 150-deg forward vision cone
        if (playerPos && !options.ignorePlayer && this._canSeePlayer(s, cave, rocks, playerPos, options)) {
          s.state = 'roar';
          s.roarTimer = 0.8;
          s.targetLockTimer = 2.5;
          s.lostLosTimer = 0;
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
                s.patrolWaypoints = this._buildPatrolWaypoints(cave, spot.x, spot.z, rocks, s.yaw);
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
            const wp = s.patrolWaypoints[s.patrolIndex] || s.pos;
            const wdx = wp.x - s.pos.x;
            const wdz = wp.z - s.pos.z;
            const wDist = Math.hypot(wdx, wdz);
            if (wDist < 1.1) {
              s.patrolIndex += 1;
              if (s.patrolIndex >= s.patrolWaypoints.length) {
                s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z, rocks, s.yaw);
                s.patrolIndex = 0;
              }
              s.patrolPauseTimer = 0.65;
              s.stuckCheckTimer = 0;
              s.stuckCheckPos.copy(s.pos);
            } else {
              const targetAngle = Math.atan2(wdx, wdz);
              const movedAngle = this._steerAndMove(s, cave, rocks, targetAngle, patrolSpeed, dt, 15.0);
              s.yaw = approachAngle(s.yaw, movedAngle, dt * 4.5);
              s.entity.setAnim('walk', 'auto', 0.95);

              // Anti-wall stuck detection: < 0.5m moved over 1.5s -> turn 90..150 deg into clear path
              s.stuckCheckTimer += dt;
              if (s.stuckCheckTimer >= 1.5) {
                const movedDist = Math.hypot(s.pos.x - s.stuckCheckPos.x, s.pos.z - s.stuckCheckPos.z);
                if (movedDist < 0.5) {
                  const turn = this._pickClearHeadingWaypoint(cave, rocks, s.pos.x, s.pos.z, s.yaw);
                  s.yaw = turn.yaw;
                  s.patrolWaypoints = [turn.wp, ...this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z, rocks, turn.yaw).slice(0, 3)];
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
          if (!playerPos || options.ignorePlayer || distToPlayer > 18.0) {
            s.state = 'patrol';
            s.targetLockTimer = 0;
            s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z, rocks);
            s.patrolIndex = 0;
            s.stuckCheckTimer = 0;
            s.stuckCheckPos.copy(s.pos);
            s.entity.setAnim('walk', 'auto', 0.95);
          } else {
            s.state = 'chase';
            s.targetLockTimer = 2.5;
            s.lostLosTimer = 0;
            s.entity.setAnim('lunge', 'frenzy', 1.18);
          }
        }
      } else if (s.state === 'chase') {
        s.timeSinceLastSeen = 0;
        const hasLos =
          playerPos &&
          this._hasLineOfSight(cave, rocks, s.pos.x, s.pos.z, s.pos.y + 2.55, playerPos.x, playerPos.z, playerPos.y - 0.15);
        if (hasLos) {
          s.lostLosTimer = 0;
          s.targetLockTimer = Math.max(s.targetLockTimer, 2.5);
        } else {
          s.lostLosTimer += dt;
          if (s.targetLockTimer > 0) {
            s.targetLockTimer = Math.max(0, s.targetLockTimer - dt);
          }
        }

        const lockExpired = s.targetLockTimer <= 0 && (distToPlayer > 16.0 || s.lostLosTimer >= 2.5);
        if (!playerPos || options.ignorePlayer || distToPlayer > 34.0 || lockExpired) {
          s.state = 'patrol';
          s.targetLockTimer = 0;
          s.lostLosTimer = 0;
          s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z, rocks);
          s.patrolIndex = 0;
          s.patrolPauseTimer = 0.6;
          s.stuckCheckTimer = 0;
          s.stuckCheckPos.copy(s.pos);
          s.entity.setAnim('walk', 'auto', 0.95);
        } else if (distToPlayer <= 2.75 && s.attackCooldown <= 0) {
          s.state = 'attack';
          s.attackTimer = 0;
          s.attackHitDone = false;
          s.attackCooldown = 1.65;
          s.yaw = Math.atan2(dx, dz);
          s.entity.setAnim('attack', 'snarl', 1.25);
          sound.playScreamerWhoosh(s.pos);
        } else {
          const desiredAngle = Math.atan2(dx, dz);
          const movedAngle = this._steerAndMove(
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
          s.yaw = approachAngle(s.yaw, movedAngle, dt * 9.5);
          s.entity.setAnim('lunge', 'frenzy', 1.18);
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
          this._steerAndMove(s, cave, rocks, lungeAng, chaseSpeed * 1.22, dt, 0, playerPos, 1.18);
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
              s.targetLockTimer = 2.5; // Lock target for 2.5s once pursuit resumes
              s.lostLosTimer = 0;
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
          if (!playerPos || options.ignorePlayer || distToPlayer > 34.0 || (s.targetLockTimer <= 0 && (distToPlayer > 16.0 || s.lostLosTimer >= 2.5))) {
            s.state = 'patrol';
            s.targetLockTimer = 0;
            s.lostLosTimer = 0;
            s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z, rocks);
            s.patrolIndex = 0;
            s.stuckCheckTimer = 0;
            s.stuckCheckPos.copy(s.pos);
            s.entity.setAnim('walk', 'auto', 0.95);
          } else {
            s.state = 'chase';
            s.targetLockTimer = Math.max(s.targetLockTimer, 2.5);
            s.lostLosTimer = 0;
            s.entity.setAnim('lunge', 'frenzy', 1.18);
          }
        }
      }

      if (!options.ignorePlayer && playerPos && s.state !== 'finisher') {
        this._enforcePlayerSeparation(s, cave, rocks, playerPos, s.state === 'attack' ? 1.18 : 1.32);
      }

      s.entity.root.position.copy(s.pos);
      s.entity.root.rotation.y = s.yaw;
      s.entity.update(dt, false);
    }

    return attackHit;
  }
}
