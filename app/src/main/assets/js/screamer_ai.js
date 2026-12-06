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
      if (s.state === 'chase' || s.state === 'roar' || s.state === 'attack') {
        s.state = 'patrol';
        s.entity.setAnim('walk', 'auto', 0.95);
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
    // Remove previous manual/existing Screamer on this tier if needed, or allow fresh summon cleanly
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
      // Spiral search around 10m ahead for nearest walkable cave floor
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
        const blockedByRock = (tierState.rocks || []).some(
          (r) => r.alive && Math.hypot(r.basePos.x - wx, r.basePos.z - wz) < (r.colliderRadius || 1.1) + 0.9
        );
        if (blockedByRock) continue;
        const distFromEntrance = Math.hypot(wx - entX, wz - entZ);
        if (distFromEntrance < 34) continue;
        candidates.push({ x: wx, z: wz, dist: distFromEntrance, sdf });
      }
    }

    if (candidates.length === 0) {
      // Fallback: pick farthest open walkable cell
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

  _buildPatrolWaypoints(cave, cx, cz) {
    const pts = [{ x: cx, z: cz }];
    const angles = [0, 1.57, 3.14, 4.71, 0.78, 2.35, 3.92, 5.49];
    for (const a of angles) {
      if (pts.length >= 4) break;
      for (const dist of [6.5, 4.5, 3.0]) {
        const px = cx + Math.cos(a) * dist;
        const pz = cz + Math.sin(a) * dist;
        if (getCaveSdfAtWorld(cave, px, pz) >= 0.6 && !this._isHazardCell(cave, px, pz)) {
          if (!pts.some((p) => Math.hypot(p.x - px, p.z - pz) < 2.6)) {
            pts.push({ x: px, z: pz });
            break;
          }
        }
      }
    }
    return pts;
  }

  _createScreamerAt(tierKey, tierState, x, z, yaw = 0) {
    const cave = tierState.caveData;
    const y = getCaveFloorYAtWorld(cave, x, z);

    const record = {
      tierKey,
      pos: new THREE.Vector3(x, y, z),
      yaw,
      state: 'patrol', // patrol | roar | chase | attack | finisher
      roarTimer: 0,
      attackTimer: 0,
      attackHitDone: false,
      attackCooldown: 0,
      patrolWaypoints: this._buildPatrolWaypoints(cave, x, z),
      patrolIndex: 0,
      patrolPauseTimer: 0.4,
      entity: null,
    };

    const entity = createScreamerEntity({
      scale: 1.04,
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

  _canSeePlayer(s, cave, rocks, playerPos) {
    if (!playerPos) return false;
    const dx = playerPos.x - s.pos.x;
    const dz = playerPos.z - s.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 8.0) return false;
    if (dist < 0.35) {
      return Math.abs(playerPos.y - s.pos.y) < 3.2;
    }
    // Forward cone check (blind behind its back)
    const fx = Math.sin(s.yaw);
    const fz = Math.cos(s.yaw);
    const dot = (dx / dist) * fx + (dz / dist) * fz;
    if (dot < 0.45) return false;

    const eyeY = s.pos.y + 1.85;
    const targetY = playerPos.y - 0.15;
    if (Math.abs(targetY - eyeY) > 3.4) return false;
    return this._hasLineOfSight(cave, rocks, s.pos.x, s.pos.z, eyeY, playerPos.x, playerPos.z, targetY);
  }

  _steerAndMove(s, cave, rocks, desiredAngle, speed, dt) {
    const tryAngles = [0, 0.42, -0.42, 0.85, -0.85, 1.32, -1.32];
    let chosenAngle = desiredAngle;
    let moved = false;

    for (let i = 0; i < tryAngles.length; i++) {
      const ang = desiredAngle + tryAngles[i];
      const nx = s.pos.x + Math.sin(ang) * speed * dt;
      const nz = s.pos.z + Math.cos(ang) * speed * dt;
      const sdf = getCaveSdfAtWorld(cave, nx, nz);
      if (sdf < 0.42) continue;

      let hitRock = false;
      if (rocks && rocks.length) {
        for (let r = 0; r < rocks.length; r++) {
          const rock = rocks[r];
          if (!rock.alive) continue;
          const minR = (rock.colliderRadius || 1.0) + 0.42;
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
      // Gentle SDF push-out fallback so entity never freezes inside rock corner
      const grad = getCaveSdfGradAtWorld(cave, s.pos.x, s.pos.z);
      const curSdf = getCaveSdfAtWorld(cave, s.pos.x, s.pos.z);
      if (curSdf < 0.46) {
        s.pos.x += grad.nx * (0.46 - curSdf);
        s.pos.z += grad.nz * (0.46 - curSdf);
      }
    }

    s.pos.y = getCaveFloorYAtWorld(cave, s.pos.x, s.pos.z);
    return chosenAngle;
  }

  update(dt, activeTierKey, tierState, playerPos, playerMoveSpeed = 5.6, options = {}) {
    if (!tierState?.caveData) return null;
    const cave = tierState.caveData;
    const rocks = tierState.rocks || [];
    const sprintSpeed = playerMoveSpeed * 1.48;
    // Chase speed is strictly slower than player Sprint so player can always outrun and lose aggro at 13m
    const chaseSpeed = Math.max(4.4, Math.min(playerMoveSpeed * 1.24, sprintSpeed - 0.85));
    const patrolSpeed = 2.05;
    let attackHit = null;

    for (let i = 0; i < this.screamers.length; i++) {
      const s = this.screamers[i];
      if (s.tierKey !== activeTierKey) continue;
      s.entity.root.visible = true;
      if (s.attackCooldown > 0) s.attackCooldown = Math.max(0, s.attackCooldown - dt);

      // Let FPSController drive Screamer placement & finisher animation during 3rd-person execution
      if (options.finisherEntity === s.entity) {
        s.state = 'finisher';
        continue;
      }

      const dx = playerPos ? playerPos.x - s.pos.x : 999;
      const dz = playerPos ? playerPos.z - s.pos.z : 999;
      const distToPlayer = Math.hypot(dx, dz);

      if (s.state === 'patrol') {
        // Deaf to noise — detects ONLY via 8m forward vision cone
        if (playerPos && !options.ignorePlayer && this._canSeePlayer(s, cave, rocks, playerPos)) {
          s.state = 'roar';
          s.roarTimer = 0.8;
          s.yaw = Math.atan2(dx, dz);
          s.entity.setAnim('roar', 'roar', 1.25);
          sound.playScreamerRoar(s.pos);
          this.onAlert?.('KẺ HÉT ĐÃ PHÁT HIỆN BẠN — CHẠY NGAY!', 'stinger', 2200);
        } else {
          if (s.patrolPauseTimer > 0) {
            s.patrolPauseTimer -= dt;
            s.entity.setAnim('idle', 'stalker', 1.0);
          } else {
            const wp = s.patrolWaypoints[s.patrolIndex] || s.pos;
            const wdx = wp.x - s.pos.x;
            const wdz = wp.z - s.pos.z;
            const wDist = Math.hypot(wdx, wdz);
            if (wDist < 0.8) {
              s.patrolIndex = (s.patrolIndex + 1) % Math.max(1, s.patrolWaypoints.length);
              s.patrolPauseTimer = 0.75;
            } else {
              const targetAngle = Math.atan2(wdx, wdz);
              const movedAngle = this._steerAndMove(s, cave, rocks, targetAngle, patrolSpeed, dt);
              s.yaw = approachAngle(s.yaw, movedAngle, dt * 4.5);
              s.entity.setAnim('walk', 'auto', 0.95);
            }
          }
        }
      } else if (s.state === 'roar') {
        s.roarTimer -= dt;
        if (playerPos) {
          s.yaw = approachAngle(s.yaw, Math.atan2(dx, dz), dt * 6.5);
        }
        s.entity.setAnim('roar', 'roar', 1.25);
        if (s.roarTimer <= 0) {
          if (!playerPos || options.ignorePlayer || distToPlayer > 13.0) {
            s.state = 'patrol';
            s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z);
            s.patrolIndex = 0;
            s.entity.setAnim('walk', 'auto', 0.95);
          } else {
            s.state = 'chase';
            s.entity.setAnim('lunge', 'frenzy', 1.15);
          }
        }
      } else if (s.state === 'chase') {
        if (!playerPos || options.ignorePlayer || distToPlayer > 13.0) {
          // Lose aggro beyond 13 meters
          s.state = 'patrol';
          s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z);
          s.patrolIndex = 0;
          s.patrolPauseTimer = 0.6;
          s.entity.setAnim('walk', 'auto', 0.95);
        } else if (distToPlayer <= 1.9 && s.attackCooldown <= 0) {
          s.state = 'attack';
          s.attackTimer = 0;
          s.attackHitDone = false;
          s.attackCooldown = 1.65;
          s.yaw = Math.atan2(dx, dz);
          s.entity.setAnim('attack', 'snarl', 1.2);
          sound.playScreamerWhoosh(s.pos);
        } else {
          const desiredAngle = Math.atan2(dx, dz);
          const movedAngle = this._steerAndMove(s, cave, rocks, desiredAngle, chaseSpeed, dt);
          s.yaw = approachAngle(s.yaw, movedAngle, dt * 8.5);
          s.entity.setAnim('lunge', 'frenzy', 1.15);
        }
      } else if (s.state === 'attack') {
        s.attackTimer += dt;
        if (playerPos) {
          s.yaw = approachAngle(s.yaw, Math.atan2(dx, dz), dt * 7.0);
        }
        s.entity.setAnim('attack', 'snarl', 1.2);

        if (!s.attackHitDone && s.attackTimer >= 0.22) {
          s.attackHitDone = true;
          if (playerPos && !options.ignorePlayer && distToPlayer <= 2.45 && Math.abs(playerPos.y - s.pos.y) < 3.0) {
            attackHit = {
              damage: 35,
              entity: s.entity,
              fromPos: s.pos.clone(),
            };
          }
        }

        if (s.attackTimer >= 0.62) {
          if (!playerPos || options.ignorePlayer || distToPlayer > 13.0) {
            s.state = 'patrol';
            s.patrolWaypoints = this._buildPatrolWaypoints(cave, s.pos.x, s.pos.z);
            s.patrolIndex = 0;
            s.entity.setAnim('walk', 'auto', 0.95);
          } else {
            s.state = 'chase';
            s.entity.setAnim('lunge', 'frenzy', 1.15);
          }
        }
      }

      s.entity.root.position.copy(s.pos);
      s.entity.root.rotation.y = s.yaw;
      s.entity.update(dt, false);
    }

    return attackHit;
  }
}
