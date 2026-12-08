import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { EXPLORATION_SHOP, getTierConfig } from './data.js';
import { svgIcon } from './icons.js';
import {
  applyFirstPersonLookPitch,
  createBodyFireSystem,
  createDefaultPose,
  createKopiMinerRig,
  createRagdollState,
  dampPose,
  evaluateKopiPose,
  getMedkitStageMetrics,
  stepRagdollState,
} from './kopi_miner.js';
import {
  createCompassMesh,
  createConsumableMesh,
  createCrankFlashlightMesh,
  createDualSaberSingleMesh,
  createForgedItemMesh,
  createGlowstickMesh,
  createHammerMesh,
  createMedkitMesh,
  createOilLanternMesh,
  createPickaxeMesh,
  createRoughOreNuggetMesh,
} from './meshes.js';
import { gameState } from './state.js';
import { getCaveSdfAtWorld, getCaveSdfGradAtWorld, ORIGIN_Z } from './voxel_cave.js';

export class FPSController {
  constructor(camera, domElement, world, callbacks) {
    this.camera = camera;
    this.domElement = domElement;
    this.world = world;
    this.callbacks = callbacks;

    this.position = new THREE.Vector3(0, 1.65, 3.6);
    this.yaw = 0; // 0 looks toward -Z (Forge & Anvil)
    this.pitch = -0.05;
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');

    // Bodycam camera dynamics
    this.baseFov = Number(gameState.state.settings.fov) || 75;
    this.lastAppliedFov = this.baseFov;
    this.camYaw = this.yaw;
    this.camPitch = this.pitch;
    this.camRoll = 0;
    this.prevYaw = this.yaw;
    this.bodycamTimer = 0;

    // Input state
    this.keys = {};
    this.joyInput = { x: 0, y: 0 }; // -1..1
    this.sprinting = false;
    this.isCrouching = false;
    this.crouchMix = 0;
    this.currentEyeOffset = 1.65;
    this.jumpOffset = 0;
    this.jumpVel = 0;
    this.isGrounded = true;
    this.iceVelX = 0;
    this.iceVelZ = 0;
    this.modalOpen = false;
    this.mainMenuActive = false;
    this.elevatorRiding = false;
    this.hudEditing = false;
    this.cutsceneHidden = false;

    // Survival, Vitals & Exploration state (HP NEVER passively regenerates)
    this.maxHp = 100;
    this.hp = typeof gameState.state.hp === 'number' ? Math.max(0, Math.min(100, gameState.state.hp)) : 100;
    this.pendingHeal = 0;
    this.hpSaveTimer = 0;
    this.stamina = 200;
    this.maxStamina = 200;
    this.totalSprintStaminaSpent = 0;
    this.staminaExhausted = false;
    this.jumpStaminaToastCooldown = 0;
    this.oxygenRemaining = gameState.getMaxOxygenSec();
    this.oxygenWarnTimer = 0;
    this.suffocateWarnTimer = 0;
    this.lavaCooldown = 0;
    this.burnRemaining = 0;
    this.burnSoundTimer = 0;
    this.burnDangerTriggered = false;
    this.sulfurStandTime = 0;
    this.dizzyRemaining = 0;
    this.dizzyWasActive = false;
    this.deadState = null;
    this.knockbackRagdoll = null;
    this.finisherState = null;
    this.postRagdollInvulnTimer = 0;
    this.godMode = false;
    this.freezeVitals = false;
    this.insideElevatorTriggered = false;
    this.fuelSaveTimer = 0;
    this.pulleySoundTimer = 0;

    // 8.0s Medkit healing channel state
    this.medkitState = {
      active: false,
      elapsed: 0,
      duration: EXPLORATION_SHOP.MEDKIT_USE_SEC || 8.0,
      fromHand: true,
      lastStageIdx: -1,
      wrapTickTimer: 0,
    };
    this.activeMedkitMesh = null;

    // 1.5s Independent Bandage quick-wrap & burn-extinguish state
    this.bandageState = {
      active: false,
      elapsed: 0,
      duration: EXPLORATION_SHOP.BANDAGE_USE_SEC || 1.5,
      wrapTickTimer: 0,
    };

    // Touch tracking
    this.joyTouchId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.lookTouchId = null;
    this.lastLook = { x: 0, y: 0 };

    // Legacy camera viewmodelRoot kept hidden for compatibility
    this.viewmodelRoot = new THREE.Group();
    this.viewmodelRoot.visible = false;
    this.camera.add(this.viewmodelRoot);

    // Kopi Miner 3D First-Person Bodycam Rig (Chest/Shoulders/Arms/Legs visible below chest camera)
    this.playerRig = createKopiMinerRig({ localPlayer: true, anisotropy: 4 });
    this.world.scene.add(this.playerRig.root);
    this.pose = createDefaultPose();
    this.bodyFireSystem = createBodyFireSystem(this.playerRig);

    // Dynamic PointLight held by active Lantern or Glowstick (world-space positioned cleanly)
    this.leftHandLight = new THREE.PointLight('#FFAE52', 0, 26, 1.1);
    this.leftHandLight.shadow.mapSize.set(512, 512);
    this.leftHandLight.shadow.bias = -0.0012;
    this.leftHandLight.shadow.camera.near = 0.2;
    this.leftHandLight.shadow.camera.far = 26;
    this.world.scene.add(this.leftHandLight);

    // Directional SpotLight for the Hand-Crank Flashlight (wider outdoor-grade beam)
    this.flashlightSpot = new THREE.SpotLight('#F0F9FF', 0, 58, Math.PI / 5.4, 0.42, 0.88);
    this.flashlightSpot.shadow.mapSize.set(512, 512);
    this.flashlightSpot.shadow.bias = -0.0008;
    this.flashlightSpot.shadow.normalBias = 0.02;
    this.flashlightSpot.shadow.camera.near = 0.2;
    this.flashlightSpot.shadow.camera.far = 42;
    this.flashlightTarget = new THREE.Object3D();
    this.world.scene.add(this.flashlightSpot);
    this.world.scene.add(this.flashlightTarget);
    this.flashlightSpot.target = this.flashlightTarget;

    this.flashlightCrankHeld = false;
    this.flashlightCrankTimer = 0;
    this.flashlightCrankAngle = 0;
    this.flashlightCrankSoundTimer = 0;
    this.flashlightSaveTimer = 0;
    this._tmpCompassQuat = new THREE.Quaternion();
    this._tmpCompassInvQuat = new THREE.Quaternion();
    this._tmpCompassLocalDir = new THREE.Vector3();
    this._tmpCompassWorldDir = new THREE.Vector3();

    this.swingTimer = 0;
    this.swingDuration = 0.28;
    this.swingCooldown = 0;
    this.swingSeq = 0;
    this.bobPhase = 0;
    this.stepTimer = 0;
    this.isMoving = false;
    this.isActuallySprinting = false;
    this._currentRightKind = 'none';
    this._currentLeftKind = 'none';

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 4.5;
    this.currentTarget = null;

    this.refreshViewmodel();
    this.refreshLeftHandViewmodel();
    this._bindEvents();
  }

  _isInputBlocked() {
    return (
      this.modalOpen ||
      this.mainMenuActive ||
      this.hudEditing ||
      Boolean(this.deadState?.active) ||
      Boolean(this.knockbackRagdoll?.active) ||
      Boolean(this.finisherState?.active)
    );
  }

  isFlashlightActiveInHands() {
    if (this.medkitState.active || this.bandageState.active) return false;
    const st = gameState.state;
    const ex = st.exploration || {};
    if (!ex.hasFlashlight) return false;
    const rightHeld = st.heldTool === 'consumable' && st.heldConsumableId === 'flashlight';
    const leftHeld = ex.leftHandItem === 'flashlight' && !gameState.isUniqueConsumableInHotbar('flashlight');
    return Boolean(rightHeld || leftHeld);
  }

  isFlashlightCrankPrimary() {
    if (this.medkitState.active || this.bandageState.active) return false;
    const st = gameState.state;
    const ex = st.exploration || {};
    if (!ex.hasFlashlight) return false;
    if (st.heldTool === 'consumable' && st.heldConsumableId === 'flashlight') return true;
    if (st.heldTool === 'consumable' && ['medkit', 'oil_bottle', 'glowstick'].includes(st.heldConsumableId)) {
      return false;
    }
    return ex.leftHandItem === 'flashlight' && !gameState.isUniqueConsumableInHotbar('flashlight');
  }

  setFlashlightCrankHeld(held) {
    this.flashlightCrankHeld = Boolean(held);
    if (this.flashlightCrankHeld && this.isFlashlightCrankPrimary() && !this._isInputBlocked() && !this.elevatorRiding) {
      this.flashlightCrankTimer = Math.max(this.flashlightCrankTimer, 0.24);
      const ex = gameState.state.exploration;
      if (ex && ex.hasFlashlight && !ex.flashlightOn) {
        ex.flashlightOn = true;
        this.callbacks.onToolChanged?.();
      }
    }
  }

  toggleFlashlightBeam() {
    const res = gameState.toggleFlashlight();
    sound.playFlashlightClick();
    if (!res.ok && res.reason) {
      this.callbacks.onToast?.(`${svgIcon('flashlight')} ${res.reason}`, '#FBBF24');
    }
    this.callbacks.onToolChanged?.();
    return res;
  }

  getElevatorTargetPos() {
    if (this.world.inMine && this.position.z > 19.53) {
      return { x: 0, z: 19.53 };
    }
    return { x: 0, z: 17.85 };
  }

  getCompassBearingInfo() {
    const target = this.getElevatorTargetPos();
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const distMeters = Math.hypot(dx, dz);
    if (distMeters < 2.2) {
      return { distMeters, dirLabel: 'Ngay tại đây' };
    }
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const dotFwd = (dx * fwdX + dz * fwdZ) / distMeters;
    const dotRight = (dx * rightX + dz * rightZ) / distMeters;

    let dirLabel = 'Phía sau';
    if (dotFwd > 0.76) dirLabel = 'Thẳng trước';
    else if (dotFwd < -0.76) dirLabel = 'Phía sau';
    else if (dotRight > 0.42 && dotFwd > 0.15) dirLabel = 'Chếch phải';
    else if (dotRight < -0.42 && dotFwd > 0.15) dirLabel = 'Chếch trái';
    else if (dotRight >= 0) dirLabel = 'Bên phải';
    else dirLabel = 'Bên trái';

    return { distMeters, dirLabel };
  }

  getLightContext() {
    const ex = gameState.state.exploration || {};
    const st = gameState.state;
    const busyMedical = this.medkitState.active || this.bandageState.active;
    const rightLanternLit =
      !busyMedical &&
      st.heldTool === 'consumable' &&
      st.heldConsumableId === 'lantern' &&
      ex.lanternFuelSec > 0;
    const leftLanternLit = !busyMedical && ex.leftHandItem === 'lantern' && ex.hasLantern && ex.lanternFuelSec > 0;
    const hasGlowstick =
      !busyMedical &&
      ((ex.leftHandItem === 'glowstick' && ex.glowsticks > 0) ||
        (st.heldTool === 'consumable' && st.heldConsumableId === 'glowstick'));
    const hasFlashlightBeam =
      this.isFlashlightActiveInHands() && Boolean(ex.flashlightOn) && (ex.flashlightEnergy || 0) > 0;
    const dir = this._tmpLightDir || (this._tmpLightDir = new THREE.Vector3());
    this.camera.getWorldDirection(dir);
    const playerInElevator = Boolean(this.world.inMine && Math.abs(this.position.x) <= 1.28 && this.position.z <= 19.6);
    return {
      hasLanternLight: Boolean(leftLanternLit || rightLanternLit),
      hasGlowstickLight: Boolean(hasGlowstick),
      hasFlashlightBeam,
      isCrouching: Boolean(this.isCrouching),
      staminaRatio: this.stamina / Math.max(1, this.maxStamina),
      sprintStaminaSpent: this.totalSprintStaminaSpent,
      playerSprinting: Boolean(this.isActuallySprinting),
      camPos: this.camera.position,
      dir,
      finisherEntity: this.finisherState?.screamerEntity || null,
      playerInvulnerable: Boolean(
        this.postRagdollInvulnTimer > 0 ||
        this.knockbackRagdoll?.active ||
        this.godMode
      ),
      ignoreScreamer: Boolean(
        this.deadState?.active ||
        this.finisherState?.active ||
        this.elevatorRiding ||
        playerInElevator
      ),
    };
  }

  toggleCrouch() {
    if (this._isInputBlocked()) return this.isCrouching;
    this.isCrouching = !this.isCrouching;
    if (this.isCrouching && this.sprinting) {
      this.setSprinting(false);
    }
    this.callbacks.onCrouchChanged?.(this.isCrouching);
    return this.isCrouching;
  }

  triggerJump() {
    if (this._isInputBlocked() || this.medkitState.active || this.bandageState.active || !this.isGrounded) return false;
    if (this.stamina < 10) {
      if (this.jumpStaminaToastCooldown <= 0) {
        this.jumpStaminaToastCooldown = 1.2;
        this.callbacks.onToast?.(`${svgIcon('wind')} Không đủ thể lực để nhảy (cần 10)!`, '#FACC15');
      }
      return false;
    }
    this.stamina = Math.max(0, this.stamina - 10);
    if (this.stamina <= 0) {
      this.staminaExhausted = true;
      if (this.sprinting) this.setSprinting(false);
    }
    this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);

    this.jumpVel = 7.45; // Clears tall 1.4m ore boulders cleanly (~1.54m apex)
    this.isGrounded = false;
    if (this.isCrouching) {
      this.isCrouching = false;
      this.callbacks.onCrouchChanged?.(false);
    }
    sound.playFootstep(this.position.z >= 6.55 ? 'cave' : 'wood');
    return true;
  }

  triggerDeath(cause = 'burn') {
    if (this.deadState?.active) return;
    if (this.godMode) return;
    this.knockbackRagdoll = null;
    this.finisherState = null;
    this.hp = 0;
    this.pendingHeal = 0;
    gameState.setHp(0, true);
    this.cancelMedkitUse(false);
    this.cancelBandageUse(false);
    if (this.sprinting) this.setSprinting(false);
    this.isCrouching = false;
    this.callbacks.onCrouchChanged?.(false);
    this.keys = {};
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }

    document.body.classList.add('player-dead');
    this.playerRig.setBodycamMode(false);
    this.leftHandLight.intensity = 0;
    this.flashlightSpot.intensity = 0;
    this.flashlightCrankHeld = false;
    this.flashlightCrankTimer = 0;

    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    const curFeet = this.position.y - this.currentEyeOffset;
    const corpseBaseY = this.elevatorRiding
      ? 0
      : (this.world.getSurfaceGroundY ? this.world.getSurfaceGroundY(this.position.x, this.position.z, curFeet) : this.world.getGroundY(this.position.x, this.position.z));

    this.deadState = {
      active: true,
      cause,
      elapsed: 0,
      corpseBaseY,
      corpsePos: new THREE.Vector3(this.position.x, corpseBaseY, this.position.z),
      startCamPos: this.camera.position.clone(),
      startCamLook: this.camera.position.clone().addScaledVector(fwd, 1.5),
      uiShown: false,
      ragdoll: createRagdollState(cause, {
        knockX: -fwd.x,
        knockZ: -fwd.z,
        knockSpeed: 1.4,
      }),
    };

    window.AndroidBridge?.vibrate?.(220, 255);
    this.callbacks.onDeathStarted?.(cause);
  }

  triggerKnockbackRagdoll(fromPos = null, stunDuration = 1.75, knockSpeed = 13.8) {
    if (this.deadState?.active || this.finisherState?.active) return;
    if (this.medkitState.active) this.cancelMedkitUse(false);
    if (this.bandageState.active) this.cancelBandageUse(false);
    if (this.sprinting) this.setSprinting(false);
    this.isCrouching = false;
    this.callbacks.onCrouchChanged?.(false);
    this.keys = {};
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;

    let kx = -Math.sin(this.yaw);
    let kz = -Math.cos(this.yaw);
    if (fromPos) {
      const dx = this.position.x - fromPos.x;
      const dz = this.position.z - fromPos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        kx = dx / d;
        kz = dz / d;
      }
    }

    const curFeet = this.position.y - this.currentEyeOffset;
    const baseGroundY = this.elevatorRiding
      ? 0
      : (this.world.getSurfaceGroundY ? this.world.getSurfaceGroundY(this.position.x, this.position.z, curFeet) : this.world.getGroundY(this.position.x, this.position.z));
    this.playerRig.setBodycamMode(false);
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);

    this.knockbackRagdoll = {
      active: true,
      elapsed: 0,
      stunDuration,
      recoverDuration: 0.35,
      recoverStarted: false,
      recoverStartPose: null,
      worldPos: new THREE.Vector3(this.position.x, baseGroundY, this.position.z),
      startCamPos: this.camera.position.clone(),
      startCamLook: this.camera.position.clone().addScaledVector(fwd, 1.5),
      ragdoll: createRagdollState('screamer', {
        knockX: kx,
        knockZ: kz,
        knockSpeed,
        fallSign: -1,
      }),
    };
    window.AndroidBridge?.vibrate?.(180, 240);
  }

  triggerScreamerFinisher(screamerEntity, fromPos = null) {
    if (this.deadState?.active || this.finisherState?.active) return;
    this.knockbackRagdoll = null;
    this.hp = 0;
    this.pendingHeal = 0;
    gameState.setHp(0, true);
    this.cancelMedkitUse(false);
    this.cancelBandageUse(false);
    if (this.sprinting) this.setSprinting(false);
    this.isCrouching = false;
    this.callbacks.onCrouchChanged?.(false);
    this.keys = {};
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }

    document.body.classList.add('player-dead');
    this.playerRig.setBodycamMode(false);
    this.leftHandLight.intensity = 0;
    this.flashlightSpot.intensity = 0;
    this.flashlightCrankHeld = false;
    this.flashlightCrankTimer = 0;

    let kx = -Math.sin(this.yaw);
    let kz = -Math.cos(this.yaw);
    if (fromPos) {
      const dx = this.position.x - fromPos.x;
      const dz = this.position.z - fromPos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        kx = dx / d;
        kz = dz / d;
      }
    }

    const curFeet = this.position.y - this.currentEyeOffset;
    const baseGroundY = this.elevatorRiding
      ? 0
      : (this.world.getSurfaceGroundY ? this.world.getSurfaceGroundY(this.position.x, this.position.z, curFeet) : this.world.getGroundY(this.position.x, this.position.z));
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    if (screamerEntity?.setAnim) {
      screamerEntity.setAnim('finisher');
    }

    this.finisherState = {
      active: true,
      elapsed: 0,
      duration: 2.35,
      uiShown: false,
      screamerEntity,
      corpsePos: new THREE.Vector3(this.position.x, baseGroundY, this.position.z),
      startCamPos: this.camera.position.clone(),
      startCamLook: this.camera.position.clone().addScaledVector(fwd, 1.4),
      orbitStartYaw: this.yaw + 0.55,
      ragdoll: createRagdollState('screamer_finisher', {
        knockX: kx,
        knockZ: kz,
        knockSpeed: 3.4,
        fallSign: -1,
      }),
    };

    window.AndroidBridge?.vibrate?.(280, 255);
    this.callbacks.onDeathStarted?.('screamer');
  }

  reviveInPlace() {
    this.deadState = null;
    this.knockbackRagdoll = null;
    this.finisherState = null;
    document.body.classList.remove('player-dead');
    this.burnRemaining = 0;
    this.burnDangerTriggered = false;
    this.burnSoundTimer = 0;
    this.sulfurStandTime = 0;
    this.dizzyRemaining = 0;
    this.dizzyWasActive = false;
    this.iceVelX = 0;
    this.iceVelZ = 0;
    this.isCrouching = false;
    this.crouchMix = 0;
    this.currentEyeOffset = 1.65;
    this.swingTimer = 0;
    this.swingCooldown = 0;
    this.flashlightCrankHeld = false;
    this.flashlightCrankTimer = 0;
    this.keys = {};
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;

    this.playerRig.setBodycamMode(true);
    this.playerRig.setBodycamCrouch?.(0);
    this.pose = createDefaultPose();
    this.playerRig.applyPose(this.pose);
    this.bodyFireSystem.update(0.05, 0, 0, true);

    this.resetVitals(100);
    // Grant 3.5s damage immunity after resetVitals so Kẻ Hét cannot instant-kill on revive
    this.postRagdollInvulnTimer = 3.5;

    let rx = Number.isFinite(this.position.x) ? this.position.x : 0;
    let rz = Number.isFinite(this.position.z) ? this.position.z : (this.world.inMine ? ORIGIN_Z + 1.8 : 3.6);
    if (this.elevatorRiding) {
      rx = THREE.MathUtils.clamp(rx, -1.16, 1.16);
      rz = THREE.MathUtils.clamp(rz, 16.65, 19.05);
    } else if (this.world.inMine) {
      const safeSpot = this.world.findNearestWalkableSpot?.(rx, rz, 0.48);
      if (safeSpot) {
        rx = safeSpot.x;
        rz = safeSpot.z;
      }
      const res = this.world.resolveCollision(rx, rz, 0.36, 0);
      rx = res.x;
      rz = res.z;
    } else {
      const res = this.world.resolveCollision(rx, rz, 0.36, 0);
      rx = res.x;
      rz = res.z;
    }

    const groundY = this.elevatorRiding
      ? 0
      : (this.world.getSurfaceGroundY ? this.world.getSurfaceGroundY(rx, rz, 0.2) : this.world.getGroundY(rx, rz));
    this.position.set(rx, groundY + 1.65, rz);
    this.jumpOffset = 0;
    this.jumpVel = 0;
    this.isGrounded = true;

    // Push nearby / finisher Screamers away to safe patrol distance
    if (this.world.inMine) {
      this.world.pushScreamersAwayFromPlayer?.(this.position, 14.0);
    }

    // Restore 1st-person bodycam orientation, position & FOV cleanly
    this.baseFov = Number(gameState.state.settings.fov) || 75;
    this.camera.fov = THREE.MathUtils.clamp(this.baseFov, 55, 118);
    this.camera.updateProjectionMatrix();
    if (!Number.isFinite(this.yaw)) this.yaw = 0;
    this.pitch = THREE.MathUtils.clamp(Number.isFinite(this.pitch) ? this.pitch : -0.05, -0.85, 0.85);
    this.camYaw = this.yaw;
    this.camPitch = this.pitch;
    this.camRoll = 0;
    this.prevYaw = this.yaw;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    this.camera.position.set(rx + fwdX * 0.18, groundY + 1.53, rz + fwdZ * 0.18);
    this.euler.set(this.camPitch, this.camYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
    sound.updateListener?.(this.camera);

    this.callbacks.onBurnChanged?.(0);
    this.callbacks.onDizzyChanged?.(0);
    this.callbacks.onCrouchChanged?.(false);
  }

  respawnFromDeath() {
    this.deadState = null;
    this.knockbackRagdoll = null;
    this.finisherState = null;
    this.postRagdollInvulnTimer = 0;
    document.body.classList.remove('player-dead');
    this.burnRemaining = 0;
    this.burnDangerTriggered = false;
    this.burnSoundTimer = 0;
    this.sulfurStandTime = 0;
    this.dizzyRemaining = 0;
    this.dizzyWasActive = false;
    this.iceVelX = 0;
    this.iceVelZ = 0;
    this.isCrouching = false;
    this.crouchMix = 0;
    this.currentEyeOffset = 1.65;
    this.jumpOffset = 0;
    this.jumpVel = 0;
    this.isGrounded = true;
    this.swingTimer = 0;
    this.swingCooldown = 0;
    this.flashlightCrankHeld = false;
    this.flashlightCrankTimer = 0;
    this.keys = {};
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;

    this.playerRig.setBodycamMode(true);
    this.playerRig.setBodycamCrouch?.(0);
    this.pose = createDefaultPose();
    this.playerRig.applyPose(this.pose);
    this.bodyFireSystem.update(0.05, 0, 0, true);

    this.resetVitals(100);
    this.baseFov = Number(gameState.state.settings.fov) || 75;
    this.camera.fov = THREE.MathUtils.clamp(this.baseFov, 55, 118);
    this.camera.updateProjectionMatrix();
    this.position.set(0, 1.65, 3.6);
    this.yaw = 0;
    this.pitch = -0.05;
    this.camYaw = 0;
    this.camPitch = -0.05;
    this.camRoll = 0;
    this.prevYaw = 0;
    this.camera.position.set(0, 1.53, 3.42);
    this.euler.set(-0.05, 0, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);
    sound.updateListener?.(this.camera);

    this.callbacks.onBurnChanged?.(0);
    this.callbacks.onDizzyChanged?.(0);
    this.callbacks.onCrouchChanged?.(false);
  }

  applyIcicleDamage(amount = 20) {
    if (!amount || amount <= 0 || this.deadState?.active || this.finisherState?.active || this.godMode) return;
    this.hp = Math.max(0, this.hp - amount);
    this.pendingHeal = 0;
    if (this.medkitState.active) this.cancelMedkitUse(false);
    if (this.bandageState.active) this.cancelBandageUse(false);
    window.AndroidBridge?.vibrate?.(120, 230);
    this.callbacks.onDangerAlert?.('NHŨ BĂNG RƠI TRÚNG ĐẦU! (-20 HP)', 'stinger', 2200);
    this.callbacks.onToast?.(`${svgIcon('snowflake')} Nhũ băng tan rơi trúng đầu! Mất ${amount} HP!`, '#7DD3FC');
    gameState.setHp(this.hp, true);
    this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);
    if (this.hp <= 0) {
      this.triggerDeath('icicle');
    }
  }

  applyScreamerStrike(damage = 35, screamerEntity = null, fromPos = null) {
    if (!damage || damage <= 0) return;
    if (this.deadState?.active || this.finisherState?.active || this.knockbackRagdoll?.active || this.postRagdollInvulnTimer > 0) return;
    if (this.godMode) {
      this.callbacks.onToast?.(`${svgIcon('shield')} Bất Tử: Đã đỡ đòn tấn công của Kẻ Hét!`, '#34D399');
      return;
    }

    this.hp = Math.max(0, this.hp - damage);
    this.pendingHeal = 0;
    if (this.medkitState.active) this.cancelMedkitUse(false);
    if (this.bandageState.active) this.cancelBandageUse(false);
    gameState.setHp(this.hp, true);
    this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);

    if (this.hp <= 0) {
      this.callbacks.onDangerAlert?.('KẺ HÉT ĐÃ KẾT LIỄU BẠN!', 'stinger', 2500);
      this.triggerScreamerFinisher(screamerEntity, fromPos);
    } else {
      this.callbacks.onDangerAlert?.(`BỊ KẺ HÉT ĐÁNH VĂNG! (-${damage} HP • Choáng 1.75s)`, 'stinger', 2200);
      this.triggerKnockbackRagdoll(fromPos, 1.75, 13.8);
    }
  }

  setBaseFov(fov) {
    this.baseFov = Number(fov) || 75;
  }

  setCutsceneHide(hidden) {
    this.cutsceneHidden = Boolean(hidden);
    document.body.classList.toggle('cutscene-active', this.cutsceneHidden);
    if (!this.cutsceneHidden) {
      this.camYaw = this.yaw;
      this.camPitch = this.pitch;
      this.prevYaw = this.yaw;
    }
    this.playerRig.root.visible = !this.mainMenuActive && !this.cutsceneHidden;
  }

  setMainMenuActive(active) {
    this.mainMenuActive = Boolean(active);
    if (this.mainMenuActive) {
      this.cancelMedkitUse(false);
      this.cancelBandageUse(false);
    } else {
      this.baseFov = Number(gameState.state.settings.fov) || 75;
      this.camYaw = this.yaw;
      this.camPitch = this.pitch;
      this.prevYaw = this.yaw;
      this.camera.fov = THREE.MathUtils.clamp(this.baseFov, 55, 118);
      this.camera.updateProjectionMatrix();
    }
    this.playerRig.root.visible = !this.mainMenuActive && !this.cutsceneHidden;
    if (this.mainMenuActive && document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;
    this.flashlightCrankHeld = false;
    this.flashlightCrankTimer = 0;
    this.keys = {};
  }

  setHudEditing(editing) {
    this.hudEditing = Boolean(editing);
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;
    this.flashlightCrankHeld = false;
    this.flashlightCrankTimer = 0;
    this.keys = {};
  }

  setSprinting(val) {
    this.sprinting = Boolean(val);
    if (this.sprinting && this.isCrouching) {
      this.isCrouching = false;
      this.callbacks.onCrouchChanged?.(false);
    }
    this.callbacks.onSprintChanged?.(this.sprinting);
  }

  setModalOpen(open) {
    this.modalOpen = open;
    if (open && this.medkitState.active) {
      this.cancelMedkitUse(false);
    }
    if (open && this.bandageState.active) {
      this.cancelBandageUse(false);
    }
    document.body.classList.toggle('modal-open', Boolean(open));
    if (open && document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;
    this.flashlightCrankHeld = false;
    this.flashlightCrankTimer = 0;
    this.keys = {};
  }

  setElevatorRiding(riding) {
    this.elevatorRiding = Boolean(riding);
    if (riding) {
      this.pulleySoundTimer = 0.18;
      this.flashlightCrankHeld = false;
      this.flashlightCrankTimer = 0;
      if (this.medkitState.active) {
        this.cancelMedkitUse(false);
      }
      if (this.bandageState.active) {
        this.cancelBandageUse(false);
      }
    }
  }

  refillOxygen() {
    this.oxygenRemaining = gameState.getMaxOxygenSec();
  }

  resetVitals(targetHp = null) {
    if (typeof targetHp === 'number') {
      this.hp = Math.max(0, Math.min(this.maxHp, targetHp));
    } else {
      this.hp = typeof gameState.state.hp === 'number' ? Math.max(0, Math.min(this.maxHp, gameState.state.hp)) : this.maxHp;
    }
    this.pendingHeal = 0;
    this.cancelMedkitUse(false);
    this.cancelBandageUse(false);
    gameState.setHp(this.hp, true);
    this.stamina = this.maxStamina;
    this.staminaExhausted = false;
    this.postRagdollInvulnTimer = 0;
    this.oxygenRemaining = gameState.getMaxOxygenSec();
    this.suffocateWarnTimer = 0;
    this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);
  }

  _configureHandMesh(kind, mesh, templateId = null) {
    if (!mesh) return;
    if (kind === 'pickaxe' || kind === 'hammer') {
      mesh.scale.setScalar(0.84);
      mesh.rotation.set(Math.PI * 0.56, 0.08, -0.08);
      mesh.position.set(0, -0.04, 0.02);
    } else if (kind === 'weapon' || kind === 'weapon_offhand') {
      const sc =
        templateId === 'giao' || templateId === 'trong_kiem'
          ? 0.68
          : templateId === 'luoi_hai_2_dau'
            ? 0.66
            : templateId === 'song_kiem'
              ? 0.78
              : 0.76;
      mesh.scale.setScalar(sc);
      mesh.rotation.set(Math.PI * 0.56, 0, 0);
      mesh.position.set(0, -0.04, 0.02);
    } else if (kind === 'ore') {
      mesh.scale.setScalar(0.95);
      mesh.rotation.set(0.25, 0.4, -0.15);
      mesh.position.set(0, -0.03, 0.02);
    } else if (kind === 'lantern') {
      mesh.scale.setScalar(0.82);
      mesh.rotation.set(Math.PI * 0.5, 0.12, 0);
      mesh.position.set(0, -0.02, -0.18);
    } else if (kind === 'flashlight') {
      mesh.scale.setScalar(0.95);
      mesh.rotation.set(Math.PI * 0.5, 0.03, 0);
      mesh.position.set(0, -0.02, 0.01);
    } else if (kind === 'compass') {
      mesh.scale.setScalar(0.98);
      mesh.rotation.set(Math.PI * 0.36, 0, 0);
      mesh.position.set(0, -0.02, 0.02);
    } else if (kind === 'glowstick') {
      mesh.scale.setScalar(0.92);
      mesh.rotation.set(Math.PI * 0.54, 0.15, 0.1);
      mesh.position.set(0, -0.02, 0.02);
    } else if (kind === 'oil_bottle') {
      mesh.scale.setScalar(0.86);
      mesh.rotation.set(Math.PI * 0.46, -0.1, 0.06);
      mesh.position.set(0, -0.02, -0.03);
    } else if (kind === 'medkit') {
      mesh.scale.setScalar(0.92);
      mesh.rotation.set(Math.PI * 0.34, 0, 0);
      mesh.position.set(0.06, -0.03, 0.02);
    }
  }

  refreshViewmodel() {
    if (this.medkitState.active || this.bandageState.active) return;

    const tool = gameState.state.heldTool;
    let mesh = null;
    let kind = 'none';
    let tmplId = null;

    if (tool === 'pickaxe') {
      kind = 'pickaxe';
      mesh = createPickaxeMesh();
    } else if (tool === 'hammer') {
      kind = 'hammer';
      mesh = createHammerMesh();
    } else if (tool === 'weapon' && gameState.state.equippedItemId) {
      const item = gameState.state.inventory.find((i) => i.id === gameState.state.equippedItemId);
      if (item) {
        kind = 'weapon';
        tmplId = item.templateId;
        mesh = item.templateId === 'song_kiem' ? createDualSaberSingleMesh(item, 'right') : createForgedItemMesh(item);
      }
    } else if (tool === 'ore' && gameState.state.heldOreId) {
      kind = 'ore';
      mesh = createRoughOreNuggetMesh(gameState.state.heldOreId);
    } else if (tool === 'consumable' && gameState.state.heldConsumableId) {
      kind = gameState.state.heldConsumableId;
      mesh = createConsumableMesh(kind);
    }

    if (mesh) {
      this._configureHandMesh(kind, mesh, tmplId);
    }
    this._currentRightKind = kind;
    this.playerRig.setRightItemMesh(mesh, kind, kind === 'pickaxe');
  }

  refreshLeftHandViewmodel() {
    const st = gameState.state;
    const ex = st.exploration;
    const item = ex.leftHandItem;

    // Never show duplicate unique exploration item when held in right-hand Hotbar
    const rightHoldingThisUnique =
      (item === 'lantern' || item === 'flashlight' || item === 'compass') &&
      (gameState.isUniqueConsumableInHotbar(item) ||
        (st.heldTool === 'consumable' && st.heldConsumableId === item));
    const allowInLeft = !rightHoldingThisUnique;

    const shouldHold =
      allowInLeft &&
      ((item === 'lantern' && ex.hasLantern) ||
        (item === 'flashlight' && ex.hasFlashlight) ||
        (item === 'compass' && ex.hasCompass) ||
        (item === 'glowstick' && ex.glowsticks > 0));

    if (!shouldHold) {
      // If dual-wielding Song Kiếm and left hand is free, equip off-hand saber cleanly!
      if (st.heldTool === 'weapon' && st.equippedItemId) {
        const eq = st.inventory.find((i) => i.id === st.equippedItemId);
        if (eq && eq.templateId === 'song_kiem') {
          const offhand = createDualSaberSingleMesh(eq, 'left');
          this._configureHandMesh('weapon_offhand', offhand, 'song_kiem');
          this._currentLeftKind = 'weapon_offhand';
          this.playerRig.setLeftItemMesh(offhand);
          return;
        }
      }
      this._currentLeftKind = 'none';
      this.playerRig.setLeftItemMesh(null);
      return;
    }

    if (item === 'lantern' && ex.hasLantern) {
      const lantern = createOilLanternMesh();
      this._configureHandMesh('lantern', lantern);
      this._currentLeftKind = 'lantern';
      this.playerRig.setLeftItemMesh(lantern);
    } else if (item === 'flashlight' && ex.hasFlashlight) {
      const flash = createCrankFlashlightMesh();
      this._configureHandMesh('flashlight', flash);
      this._currentLeftKind = 'flashlight';
      this.playerRig.setLeftItemMesh(flash);
    } else if (item === 'compass' && ex.hasCompass) {
      const comp = createCompassMesh();
      this._configureHandMesh('compass', comp);
      this._currentLeftKind = 'compass';
      this.playerRig.setLeftItemMesh(comp);
    } else if (item === 'glowstick' && ex.glowsticks > 0) {
      const stick = createGlowstickMesh();
      this._configureHandMesh('glowstick', stick);
      this._currentLeftKind = 'glowstick';
      this.playerRig.setLeftItemMesh(stick);
    }
  }

  // ============ 8.0s INTERACTIVE MEDKIT HEALING ============
  startMedkitUse(fromHand = true) {
    if (this._isInputBlocked() || this.elevatorRiding || this.medkitState.active || this.bandageState.active) return false;
    const st = gameState.state;
    const ex = st.exploration || {};

    if (fromHand) {
      if (st.heldTool !== 'consumable' || st.heldConsumableId !== 'medkit') return false;
    } else if ((ex.medkits || 0) <= 0) {
      this.callbacks.onToast?.(`${svgIcon('medkit')} Không có Bộ Sơ Cứu trong Balo!`, '#F87171');
      return false;
    }

    if (this.hp >= this.maxHp && this.pendingHeal <= 0) {
      this.callbacks.onToast?.(`${svgIcon('medkit')} Máu đã đầy (100/100)!`, '#34D399');
      return false;
    }

    if (this.sprinting) this.setSprinting(false);
    this.swingTimer = 0;

    this.medkitState = {
      active: true,
      elapsed: 0,
      duration: EXPLORATION_SHOP.MEDKIT_USE_SEC || 8.0,
      fromHand,
      lastStageIdx: 0,
      wrapTickTimer: 0.35,
    };

    // Place articulated 3D medkit prop cleanly in front of left/right hands for chest-bodycam frame
    const kitMesh = createMedkitMesh();
    kitMesh.scale.setScalar(0.95);
    kitMesh.rotation.set(Math.PI * 0.36, 0, 0);
    kitMesh.position.set(0.02, -0.02, 0.06);
    this.activeMedkitMesh = kitMesh;
    this.playerRig.setRightItemMesh(null, 'medkit', false);
    this.playerRig.setLeftItemMesh(kitMesh);
    this._currentRightKind = 'medkit';
    this._currentLeftKind = 'medkit';

    sound.playMedkitOpen();
    window.AndroidBridge?.vibrate?.(18, 120);
    const metrics = getMedkitStageMetrics(0, this.medkitState.duration);
    this.callbacks.onMedkitProgress?.({ active: true, ...metrics });
    return true;
  }

  cancelMedkitUse(notify = true) {
    if (!this.medkitState.active) return false;
    this.medkitState.active = false;
    this.medkitState.elapsed = 0;
    this.activeMedkitMesh = null;
    this.playerRig.forearmWrapMesh.visible = false;
    this.playerRig.bandageRollMesh.visible = false;
    this.refreshViewmodel();
    this.refreshLeftHandViewmodel();
    this.callbacks.onMedkitProgress?.({ active: false });
    if (notify) {
      this.callbacks.onToast?.(`${svgIcon('medkit')} Đã hủy dùng Bộ Sơ Cứu!`, '#FBBF24');
    }
    return true;
  }

  _completeMedkitUse() {
    const fromHand = this.medkitState.fromHand;
    this.medkitState.active = false;
    this.medkitState.elapsed = 0;
    this.activeMedkitMesh = null;
    this.playerRig.forearmWrapMesh.visible = false;
    this.playerRig.bandageRollMesh.visible = false;

    const res = gameState.consumeMedkit(fromHand);
    if (res.ok) {
      this.pendingHeal = Math.min(this.maxHp, this.pendingHeal + res.healAmount);
      sound.playMedkitComplete();
      window.AndroidBridge?.vibrate?.(35, 175);
      this.callbacks.onToast?.(`${svgIcon('medkit')} Đã băng bó! Đang hồi từ từ +${res.healAmount} HP!`, '#34D399');
    } else {
      this.callbacks.onToast?.(res.reason || 'Không tìm thấy Bộ Sơ Cứu!', '#F87171');
    }

    this.refreshViewmodel();
    this.refreshLeftHandViewmodel();
    this.callbacks.onToolChanged?.();
    this.callbacks.onMedkitProgress?.({ active: false });
  }

  // ============ 1.5s INDEPENDENT BANDAGE QUICK-WRAP ============
  startBandageUse() {
    if (this._isInputBlocked() || this.elevatorRiding || this.medkitState.active || this.bandageState.active) return false;
    const ex = gameState.state.exploration || {};
    if ((ex.bandages || 0) <= 0) {
      this.callbacks.onToast?.(`${svgIcon('bandage')} Bạn chưa có Băng Gạc trong Balo!`, '#F87171');
      return false;
    }
    const needHeal = this.hp < this.maxHp - 0.05;
    const needExtinguish = this.burnRemaining > 0.05;
    if (!needHeal && !needExtinguish) {
      this.callbacks.onToast?.(`${svgIcon('bandage')} Máu đã đầy và không bị cháy!`, '#34D399');
      return false;
    }

    if (this.sprinting) this.setSprinting(false);
    this.swingTimer = 0;

    this.bandageState = {
      active: true,
      elapsed: 0,
      duration: EXPLORATION_SHOP.BANDAGE_USE_SEC || 1.5,
      wrapTickTimer: 0.35,
    };

    this.playerRig.setRightItemMesh(null, 'bandage', false);
    this.playerRig.setLeftItemMesh(null);
    this._currentRightKind = 'bandage';
    this._currentLeftKind = 'bandage';

    sound.playBandageWrap();
    window.AndroidBridge?.vibrate?.(16, 120);
    this.callbacks.onBandageProgress?.({
      active: true,
      elapsed: 0,
      duration: this.bandageState.duration,
      ratio: 0,
      stageLabel: 'Đang quấn băng gạc cầm máu...',
    });
    return true;
  }

  cancelBandageUse(notify = true) {
    if (!this.bandageState.active) return false;
    this.bandageState.active = false;
    this.bandageState.elapsed = 0;
    this.playerRig.forearmWrapMesh.visible = false;
    this.playerRig.bandageRollMesh.visible = false;
    this.refreshViewmodel();
    this.refreshLeftHandViewmodel();
    this.callbacks.onBandageProgress?.({ active: false });
    if (notify) {
      this.callbacks.onToast?.(`${svgIcon('bandage')} Đã hủy quấn Băng Gạc!`, '#FBBF24');
    }
    return true;
  }

  _completeBandageUse() {
    this.bandageState.active = false;
    this.bandageState.elapsed = 0;
    this.playerRig.forearmWrapMesh.visible = false;
    this.playerRig.bandageRollMesh.visible = false;

    const wasBurning = this.burnRemaining > 0.05;
    const res = gameState.consumeBandage();
    if (res.ok) {
      this.hp = Math.min(this.maxHp, this.hp + res.healAmount);
      this.burnRemaining = 0;
      this.burnDangerTriggered = false;
      this.burnSoundTimer = 0;
      gameState.setHp(this.hp, true);
      sound.playMedkitComplete();
      window.AndroidBridge?.vibrate?.(28, 165);
      this.callbacks.onBurnChanged?.(0);
      this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);
      const msg = wasBurning
        ? `${svgIcon('bandage')} Đã dập lửa và hồi ngay +${res.healAmount} HP!`
        : `${svgIcon('bandage')} Đã quấn băng cầm máu (+${res.healAmount} HP)!`;
      this.callbacks.onToast?.(msg, '#34D399');
    } else {
      this.callbacks.onToast?.(res.reason || 'Không còn Băng Gạc!', '#F87171');
    }

    this.refreshViewmodel();
    this.refreshLeftHandViewmodel();
    this.callbacks.onToolChanged?.();
    this.callbacks.onBandageProgress?.({ active: false });
  }

  swapLeftHand() {
    if (this.medkitState.active || this.bandageState.active) return gameState.state.exploration.leftHandItem;
    this.flashlightCrankHeld = false;
    this.flashlightCrankTimer = 0;
    const next = gameState.cycleLeftHandItem();
    this.refreshViewmodel();
    this.refreshLeftHandViewmodel();
    sound.playLanternClick();
    this.callbacks.onToolChanged?.();
    this.callbacks.onLeftHandChanged?.(next);
    return next;
  }

  useLeftHand() {
    if (this._isInputBlocked() || this.elevatorRiding || this.medkitState.active || this.bandageState.active) return false;
    const ex = gameState.state.exploration;
    if (ex.leftHandItem !== 'glowstick' || ex.glowsticks <= 0) {
      return false;
    }
    if (!this.world.inMine) {
      this.callbacks.onToast?.('Hãy xuống Hầm Mỏ để cắm hoặc ném Gậy Phát Sáng!', '#38BDF8');
      return false;
    }

    if (!gameState.consumeGlowstick()) return false;

    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);

    const placeRay = new THREE.Raycaster(this.camera.position, dir, 0.1, 3.6);
    const hits = placeRay.intersectObjects(this.world.mineContainer.children, true);
    const solidHit = hits.find((h) => h.object.isMesh && !h.object.userData.rock);

    if (solidHit && solidHit.distance <= 3.5) {
      const plantPos = solidHit.point.clone().addScaledVector(dir, -0.09);
      const localFloorY = this.world.getGroundY(plantPos.x, plantPos.z);
      plantPos.y = Math.max(localFloorY + 0.08, plantPos.y);
      this.world.spawnGlowstickInWorld(plantPos, null, true);
      this.callbacks.onToast?.(`${svgIcon('glowstick')} Đã cắm Gậy Phát Sáng đánh dấu đường!`, '#22D3EE');
    } else {
      const startPos = this.camera.position.clone().addScaledVector(dir, 0.55);
      startPos.y -= 0.15;
      const throwVel = dir.clone().multiplyScalar(11.5);
      throwVel.y += 2.6;
      this.world.spawnGlowstickInWorld(startPos, throwVel, false);
      this.callbacks.onToast?.(`${svgIcon('glowstick')} Đã ném Gậy Phát Sáng!`, '#22D3EE');
    }

    sound.playGlowstickThrow();
    window.AndroidBridge?.vibrate?.(20, 120);
    this.refreshLeftHandViewmodel();
    this.callbacks.onLeftHandChanged?.(gameState.state.exploration.leftHandItem);
    return true;
  }

  useActiveItem() {
    if (this._isInputBlocked() || this.elevatorRiding) return false;
    if (this.medkitState.active) {
      this.cancelMedkitUse(true);
      return true;
    }
    if (this.bandageState.active) {
      this.cancelBandageUse(true);
      return true;
    }
    const st = gameState.state;
    const ex = st.exploration;

    // 1. Right-hand Medkit -> 8s realistic healing animation
    if (st.heldTool === 'consumable' && st.heldConsumableId === 'medkit') {
      return this.startMedkitUse(true);
    }

    // 2. Right-hand Oil Bottle -> pour into lantern
    if (st.heldTool === 'consumable' && st.heldConsumableId === 'oil_bottle') {
      const res = gameState.useOilBottle(true);
      if (res.ok) {
        sound.playLanternClick();
        this.refreshViewmodel();
        this.refreshLeftHandViewmodel();
        this.callbacks.onToolChanged?.();
        this.callbacks.onToast?.(`${svgIcon('oil')} Đã đổ đầy +2 phút 30 giây dầu cho Đèn Dầu!`, '#FBBF24');
        return true;
      }
      this.callbacks.onToast?.(res.reason || 'Không thể dùng chai dầu.', '#F87171');
      return false;
    }

    // 2b. Hand-Crank Flashlight (in right or left hand) -> crank dynamo (+25 energy/s)
    if (this.isFlashlightCrankPrimary()) {
      this.flashlightCrankTimer = Math.max(this.flashlightCrankTimer, 0.24);
      if (!ex.flashlightOn) {
        ex.flashlightOn = true;
      }
      this.callbacks.onToolChanged?.();
      return true;
    }

    // 3. Right-hand Glowstick -> throw/plant glowstick
    if (st.heldTool === 'consumable' && st.heldConsumableId === 'glowstick') {
      if (!this.world.inMine) {
        this.callbacks.onToast?.('Hãy xuống Hầm Mỏ để cắm hoặc ném Gậy Phát Sáng!', '#38BDF8');
        return false;
      }
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const startPos = this.camera.position.clone().addScaledVector(dir, 0.55);
      startPos.y -= 0.15;
      const throwVel = dir.clone().multiplyScalar(11.5);
      throwVel.y += 2.6;
      this.world.spawnGlowstickInWorld(startPos, throwVel, false);
      sound.playGlowstickThrow();
      window.AndroidBridge?.vibrate?.(20, 120);
      gameState.consumeActiveRightGlowstick();
      this.refreshViewmodel();
      this.refreshLeftHandViewmodel();
      this.callbacks.onToolChanged?.();
      this.callbacks.onToast?.(`${svgIcon('glowstick')} Đã ném Gậy Phát Sáng!`, '#22D3EE');
      return true;
    }

    // 4. Injured player with Medkit in Balo -> quick heal trigger
    if ((ex.medkits || 0) > 0 && this.hp < this.maxHp) {
      return this.startMedkitUse(false);
    }

    // 5. Left-hand active Glowstick -> throw/plant
    if (ex.leftHandItem === 'glowstick' && ex.glowsticks > 0) {
      return this.useLeftHand();
    }

    // 6. Oil bottle in bag while lantern is owned -> quick refill
    if ((ex.oilBottles || 0) > 0 && ex.hasLantern) {
      const res = gameState.useOilBottle(false);
      if (res.ok) {
        sound.playLanternClick();
        this.refreshLeftHandViewmodel();
        this.callbacks.onToolChanged?.();
        this.callbacks.onToast?.(`${svgIcon('oil')} Đã dùng 1 Chai Dầu trong Balo (+2 phút 30 giây đèn)!`, '#FBBF24');
        return true;
      }
      this.callbacks.onToast?.(res.reason || 'Đèn Dầu đang đầy.', '#FBBF24');
      return false;
    }

    // 7. Fallback glowstick from bag if available in mine
    if (ex.glowsticks > 0 && this.world.inMine) {
      ex.leftHandItem = 'glowstick';
      return this.useLeftHand();
    }

    if ((ex.medkits || 0) > 0 && this.hp >= this.maxHp) {
      this.callbacks.onToast?.(`${svgIcon('medkit')} Máu đã đầy (100/100), chưa cần dùng Bộ Sơ Cứu!`, '#34D399');
      return false;
    }

    if (ex.hasCompass && (ex.leftHandItem === 'compass' || (st.heldTool === 'consumable' && st.heldConsumableId === 'compass'))) {
      const info = this.getCompassBearingInfo();
      this.callbacks.onToast?.(
        `${svgIcon('compass')} La Bàn chỉ Thang Máy: ${info.dirLabel} • còn ${Math.round(info.distMeters)}m`,
        '#FBBF24'
      );
      return false;
    }

    if (ex.hasLantern) {
      const rem = Math.ceil(ex.lanternFuelSec || 0);
      const mm = Math.floor(rem / 60);
      const ss = String(rem % 60).padStart(2, '0');
      this.callbacks.onToast?.(`${svgIcon('lantern')} Đèn Dầu còn ${mm}:${ss}. Mua thêm Chai Dầu, Gậy Sáng hoặc Bộ Sơ Cứu ở Ông Chủ Nợ!`, '#38BDF8');
      return false;
    }

    this.callbacks.onToast?.(`${svgIcon('bag')} Chưa có vật phẩm tiêu hao (Chai Dầu / Gậy Sáng / Bộ Sơ Cứu)!`, '#94A3B8');
    return false;
  }

  throwHeldItem() {
    if (this._isInputBlocked() || this.elevatorRiding || this.medkitState.active) return false;
    const payload = gameState.consumeHeldForThrow();
    if (!payload) {
      this.callbacks.onToast?.('Hãy cầm Quặng, Vật Phẩm hoặc Trang Bị trên tay để ném!', '#94A3B8');
      return false;
    }

    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const rawOrigin = this.camera.position.clone().addScaledVector(dir, 0.65);
    const safeXZ = this.world.resolveCollision(rawOrigin.x, rawOrigin.z, 0.24, this.position.y - this.currentEyeOffset);
    const floorY = this.world.getGroundY(safeXZ.x, safeXZ.z);
    const origin = new THREE.Vector3(safeXZ.x, Math.max(floorY + 0.35, rawOrigin.y - 0.14), safeXZ.z);
    const vel = dir.clone().multiplyScalar(9.2);
    vel.y += 2.8;

    this.world.spawnDroppedPickup(payload, origin, vel);
    sound.playItemThrow();
    window.AndroidBridge?.vibrate?.(18, 110);
    this.refreshViewmodel();
    this.refreshLeftHandViewmodel();
    this.callbacks.onToolChanged?.();

    const extraWarn =
      payload.consumableId === 'lantern' || payload.consumableId === 'flashlight' || payload.consumableId === 'compass'
        ? ' (nhớ nhặt lại nhé!)'
        : '';
    this.callbacks.onToast?.(`${svgIcon('target')} Đã ném ${payload.label} ra đất${extraWarn}`, '#FBBF24');
    return true;
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (this._isInputBlocked()) return;
      this.keys[e.code] = true;
      if (e.code === 'KeyE') {
        this.triggerInteract();
      } else if (e.code === 'Space') {
        e.preventDefault();
        this.triggerJump();
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        if (!e.repeat) this.toggleCrouch();
      } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
        if (this.medkitState.active) this.cancelMedkitUse(true);
        if (this.bandageState.active) this.cancelBandageUse(true);
        this.flashlightCrankHeld = false;
        this.flashlightCrankTimer = 0;
        const slotIdx = Number(e.code.slice(-1)) - 1;
        gameState.selectHotbarSlot(slotIdx);
        sound.playUiSelect();
        this.refreshViewmodel();
        this.refreshLeftHandViewmodel();
        this.callbacks.onToolChanged?.();
      } else if (e.code === 'KeyQ') {
        if (this.medkitState.active) this.cancelMedkitUse(true);
        if (this.bandageState.active) this.cancelBandageUse(true);
        this.flashlightCrankHeld = false;
        this.flashlightCrankTimer = 0;
        gameState.cycleHotbarSlot(1);
        sound.playUiSelect();
        this.refreshViewmodel();
        this.refreshLeftHandViewmodel();
        this.callbacks.onToolChanged?.();
      } else if (e.code === 'KeyF') {
        this.swapLeftHand();
      } else if (e.code === 'KeyG') {
        this.useActiveItem();
      } else if (e.code === 'KeyH') {
        if (!e.repeat) this.startBandageUse();
      } else if (e.code === 'KeyX') {
        this.throwHeldItem();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.callbacks.onSprintChanged?.(!this.staminaExhausted && this.stamina > 0 && !this.isCrouching);
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.callbacks.onSprintChanged?.(this.sprinting);
      }
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (this._isInputBlocked() || document.pointerLockElement !== this.domElement) return;
        if (Math.abs(e.deltaY) < 4) return;
        if (this.medkitState.active) this.cancelMedkitUse(true);
        if (this.bandageState.active) this.cancelBandageUse(true);
        this.flashlightCrankHeld = false;
        this.flashlightCrankTimer = 0;
        gameState.cycleHotbarSlot(e.deltaY > 0 ? 1 : -1);
        sound.playUiSelect();
        this.refreshViewmodel();
        this.refreshLeftHandViewmodel();
        this.callbacks.onToolChanged?.();
      },
      { passive: true }
    );

    this.domElement.addEventListener('click', () => {
      if (this._isInputBlocked()) return;
      sound.init();
      if (window.matchMedia('(pointer: fine)').matches && !document.pointerLockElement) {
        this.domElement.requestPointerLock?.();
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this._isInputBlocked()) return;
      if (document.pointerLockElement === this.domElement) {
        const sens = 0.0022 * (gameState.state.settings.sensitivity || 1);
        this.yaw -= e.movementX * sens;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.35, 1.35);
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (this._isInputBlocked()) return;
      if (document.pointerLockElement === this.domElement) {
        if (e.button === 0) this.triggerPrimaryAction();
        else if (e.button === 2) {
          this.setFlashlightCrankHeld(true);
          this.useActiveItem();
        }
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) {
        this.setFlashlightCrankHeld(false);
      }
    });

    window.addEventListener('contextmenu', (e) => {
      if (document.pointerLockElement === this.domElement) e.preventDefault();
    });

    const lookZone = document.getElementById('touch-look-zone');
    const joyZone = document.getElementById('touch-joy-zone');
    const joyKnob = document.getElementById('joy-knob');
    const joyBase = document.getElementById('joy-base');

    if (joyZone && joyKnob && joyBase) {
      const maxR = 46;
      const updateJoy = (cx, cy) => {
        const dx = cx - this.joyOrigin.x;
        const dy = cy - this.joyOrigin.y;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(maxR, dist);
        const ang = Math.atan2(dy, dx);
        const kx = Math.cos(ang) * clamped;
        const ky = Math.sin(ang) * clamped;
        joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
        this.joyInput.x = kx / maxR;
        this.joyInput.y = ky / maxR;
      };

      const resetJoy = () => {
        this.joyTouchId = null;
        this.joyInput.x = 0;
        this.joyInput.y = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
      };

      const startJoy = (e) => {
        if (this._isInputBlocked()) return;
        e.preventDefault();
        sound.init();
        if (this.joyTouchId !== null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.lookTouchId) continue;
          this.joyTouchId = t.identifier;
          const rect = joyBase.getBoundingClientRect();
          this.joyOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          updateJoy(t.clientX, t.clientY);
          break;
        }
      };

      const moveJoy = (e) => {
        if (this._isInputBlocked() || this.joyTouchId === null) return;
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === this.joyTouchId) {
            updateJoy(t.clientX, t.clientY);
            break;
          }
        }
      };

      const endJoy = (e) => {
        if (this.joyTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.joyTouchId) {
            resetJoy();
            return;
          }
        }
        // Fallback safety check against active touch list
        if (e.touches) {
          let stillActive = false;
          for (const t of e.touches) {
            if (t.identifier === this.joyTouchId) {
              stillActive = true;
              break;
            }
          }
          if (!stillActive) resetJoy();
        }
      };

      joyZone.addEventListener('touchstart', startJoy, { passive: false });
      joyZone.addEventListener('touchmove', moveJoy, { passive: false });
      joyZone.addEventListener('touchend', endJoy);
      joyZone.addEventListener('touchcancel', endJoy);
    }

    if (lookZone) {
      lookZone.addEventListener(
        'touchstart',
        (e) => {
          if (this._isInputBlocked()) return;
          if (e.target && e.target.closest?.('button, .touch-btn, .hotbar-slot, .hud-pill, .hud-card, .test-panel-drawer, .test-panel-fab')) {
            return;
          }
          e.preventDefault();
          sound.init();
          if (this.lookTouchId !== null) return;
          for (const t of e.changedTouches) {
            if (t.identifier === this.joyTouchId) continue;
            this.lookTouchId = t.identifier;
            this.lastLook = { x: t.clientX, y: t.clientY };
            break;
          }
        },
        { passive: false }
      );

      lookZone.addEventListener(
        'touchmove',
        (e) => {
          if (this._isInputBlocked() || this.lookTouchId === null) return;
          e.preventDefault();
          const sens = 0.0046 * (gameState.state.settings.sensitivity || 1);
          for (const t of e.changedTouches) {
            if (t.identifier === this.lookTouchId) {
              const dx = t.clientX - this.lastLook.x;
              const dy = t.clientY - this.lastLook.y;
              this.lastLook = { x: t.clientX, y: t.clientY };
              this.yaw -= dx * sens;
              this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.35, 1.35);
              break;
            }
          }
        },
        { passive: false }
      );

      const endLook = (e) => {
        if (this.lookTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === this.lookTouchId) {
            this.lookTouchId = null;
            return;
          }
        }
        if (e.touches) {
          let stillActive = false;
          for (const t of e.touches) {
            if (t.identifier === this.lookTouchId) {
              stillActive = true;
              break;
            }
          }
          if (!stillActive) this.lookTouchId = null;
        }
      };
      lookZone.addEventListener('touchend', endLook);
      lookZone.addEventListener('touchcancel', endLook);
    }

    // Window-level safety release so neither Joystick nor Look touch can ever stay orphaned
    const globalTouchCleanup = (e) => {
      if (this.joyTouchId !== null) {
        let hasJoy = false;
        for (const t of e.touches) {
          if (t.identifier === this.joyTouchId) {
            hasJoy = true;
            break;
          }
        }
        if (!hasJoy) {
          this.joyTouchId = null;
          this.joyInput.x = 0;
          this.joyInput.y = 0;
          if (joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
        }
      }
      if (this.lookTouchId !== null) {
        let hasLook = false;
        for (const t of e.touches) {
          if (t.identifier === this.lookTouchId) {
            hasLook = true;
            break;
          }
        }
        if (!hasLook) {
          this.lookTouchId = null;
        }
      }
    };
    window.addEventListener('touchend', globalTouchCleanup, { passive: true });
    window.addEventListener('touchcancel', globalTouchCleanup, { passive: true });
  }

  triggerPrimaryAction() {
    if (this._isInputBlocked() || this.swingCooldown > 0) return;
    sound.init();

    // Right-hand Medkit -> trigger 8.0s use directly on primary press too
    if (gameState.state.heldTool === 'consumable' && gameState.state.heldConsumableId === 'medkit') {
      if (!this.medkitState.active) {
        this.startMedkitUse(true);
      }
      return;
    }

    if (this.medkitState.active || this.bandageState.active) return;

    // Right-hand Oil Bottle refill use
    if (gameState.state.heldTool === 'consumable' && gameState.state.heldConsumableId === 'oil_bottle') {
      const res = gameState.useOilBottle(true);
      if (res.ok) {
        sound.playLanternClick();
        this.refreshViewmodel();
        this.refreshLeftHandViewmodel();
        this.callbacks.onToolChanged?.();
        this.callbacks.onToast?.(`${svgIcon('oil')} Đã đổ thêm +3 phút dầu cho Đèn Dầu!`, '#FBBF24');
      } else {
        this.callbacks.onToast?.(res.reason || 'Không thể dùng chai dầu lúc này.', '#F87171');
      }
      return;
    }

    const cooldownSec = gameState.getSwingCooldownMs() / 1000;
    this.swingCooldown = cooldownSec;
    this.swingDuration = Math.min(0.32, cooldownSec * 0.92);
    this.swingTimer = this.swingDuration;
    this.swingSeq += 1;

    // Drain stamina gently on swing
    this.stamina = Math.max(0, this.stamina - 6);
    if (this.stamina <= 0) {
      this.staminaExhausted = true;
      if (this.sprinting) this.setSprinting(false);
    }
    this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);

    const held = gameState.state.heldTool;
    const isPickaxe = held === 'pickaxe';
    const isWeapon = held === 'weapon' && gameState.state.equippedItemId;
    const hitRock = !this.elevatorRiding && this.currentTarget?.type === 'rock';

    if (isWeapon) {
      sound.playSwordSlash();
    } else {
      sound.playPickaxeSwing(hitRock && isPickaxe);
    }

    if (hitRock) {
      if (!isPickaxe) {
        this.callbacks.onToast?.(`${svgIcon('pickaxe')} Cần cầm Cuốc Đào trên Hotbar để đào quặng!`, '#FBBF24');
        return;
      }
      const rock = this.currentTarget.rock;
      const dmg = gameState.getPickaxeDamage();
      const res = this.world.damageRock(rock, dmg, this.currentTarget.point);
      sound.playMineHit(cooldownSec);
      window.AndroidBridge?.vibrate?.(22, 120);
      this.callbacks.onRockHit?.(rock, dmg, res);
      if (res.broken) {
        sound.playRockBreak();
        window.AndroidBridge?.vibrate?.(48, 200);
      }
    }
  }

  triggerInteract() {
    if (this._isInputBlocked() || this.medkitState.active) return;
    if (this.currentTarget && this.currentTarget.type === 'interactable') {
      this.callbacks.onInteract?.(this.currentTarget.interactable);
    }
  }

  update(dt) {
    if (this.swingCooldown > 0) this.swingCooldown = Math.max(0, this.swingCooldown - dt);
    if (this.lavaCooldown > 0) this.lavaCooldown = Math.max(0, this.lavaCooldown - dt);
    if (this.postRagdollInvulnTimer > 0) this.postRagdollInvulnTimer = Math.max(0, this.postRagdollInvulnTimer - dt);
    if (this.jumpStaminaToastCooldown > 0) this.jumpStaminaToastCooldown = Math.max(0, this.jumpStaminaToastCooldown - dt);
    if (this.mainMenuActive) {
      this.playerRig.root.visible = false;
      return;
    }

    this.bodycamTimer += dt;
    this.playerRig.root.visible = !this.cutsceneHidden;

    // 0A. Kẻ Hét 3rd-Person Rotating Finisher Camera + Brutal Execution Scene
    if (this.finisherState?.active) {
      const fs = this.finisherState;
      fs.elapsed += dt;
      stepRagdollState(fs.ragdoll, this.pose, dt, fs.corpsePos, this.world, this.playerRig);
      this.position.set(fs.corpsePos.x, fs.corpsePos.y + 1.65, fs.corpsePos.z);
      this.playerRig.root.position.set(fs.corpsePos.x, fs.corpsePos.y, fs.corpsePos.z);
      this.playerRig.root.rotation.y = this.yaw + Math.PI;
      this.playerRig.applyPose(this.pose);

      // Keep Kẻ Hét right beside player's fallen body facing down at them during finisher animation
      if (fs.screamerEntity?.root) {
        const sr = fs.screamerEntity.root;
        const scFwdX = Math.sin(this.yaw);
        const scFwdZ = Math.cos(this.yaw);
        const targetSX = fs.corpsePos.x + scFwdX * 1.18;
        const targetSZ = fs.corpsePos.z + scFwdZ * 1.18;
        const sGroundY = this.elevatorRiding ? 0 : this.world.getGroundY(targetSX, targetSZ);
        sr.position.lerp(new THREE.Vector3(targetSX, sGroundY, targetSZ), Math.min(1, dt * 8));
        sr.lookAt(fs.corpsePos.x, sr.position.y, fs.corpsePos.z);
        fs.screamerEntity.update?.(dt);
      }

      const orbitT = Math.min(1, fs.elapsed / 1.9);
      const easeIn = Math.min(1, fs.elapsed / 0.45);
      const orbitAngle = fs.orbitStartYaw + orbitT * 2.15;
      const desiredCamPos = new THREE.Vector3(
        fs.corpsePos.x + Math.sin(orbitAngle) * 3.1,
        fs.corpsePos.y + 1.95,
        fs.corpsePos.z + Math.cos(orbitAngle) * 3.1
      );
      this.world.clampThirdPersonCamera?.(fs.corpsePos, desiredCamPos);
      const lookTarget = new THREE.Vector3(fs.corpsePos.x, fs.corpsePos.y + 0.65, fs.corpsePos.z);

      this.camera.position.lerpVectors(fs.startCamPos, desiredCamPos, easeIn);
      this.world.clampThirdPersonCamera?.(fs.corpsePos, this.camera.position);
      const curLook = new THREE.Vector3().lerpVectors(fs.startCamLook, lookTarget, easeIn);
      this.camera.lookAt(curLook);
      sound.updateListener?.(this.camera);

      if (fs.elapsed >= fs.duration && !fs.uiShown) {
        fs.uiShown = true;
        sound.playYouDiedHorror();
        this.callbacks.onDeathOverlayReady?.('screamer');
      }
      return;
    }

    // 0B. Recoverable 1.75s Physics Ragdoll Stun (after surviving Kẻ Hét swipe)
    if (this.knockbackRagdoll?.active) {
      const kr = this.knockbackRagdoll;
      kr.elapsed += dt;
      if (kr.elapsed < kr.stunDuration) {
        stepRagdollState(kr.ragdoll, this.pose, dt, kr.worldPos, this.world, this.playerRig);
        this.position.set(kr.worldPos.x, kr.worldPos.y + 1.65, kr.worldPos.z);
        this.playerRig.root.position.set(kr.worldPos.x, kr.worldPos.y, kr.worldPos.z);
        this.playerRig.root.rotation.y = this.yaw + Math.PI;
        this.playerRig.applyPose(this.pose);

        // Angled low 3rd-person tumble cam clamped & raycasted safely inside cave
        const pullT = Math.min(1, kr.elapsed / 0.32);
        const backAng = this.yaw + 0.42;
        const desiredCam = new THREE.Vector3(
          kr.worldPos.x + Math.sin(backAng) * 2.15,
          kr.worldPos.y + 2.05,
          kr.worldPos.z + Math.cos(backAng) * 2.15
        );
        this.world.clampThirdPersonCamera?.(kr.worldPos, desiredCam);
        const corpseCenter = new THREE.Vector3(kr.worldPos.x, kr.worldPos.y + 0.35, kr.worldPos.z);
        this.camera.position.lerpVectors(kr.startCamPos, desiredCam, pullT);
        this.world.clampThirdPersonCamera?.(kr.worldPos, this.camera.position);
        const curLook = new THREE.Vector3().lerpVectors(kr.startCamLook, corpseCenter, pullT);
        this.camera.lookAt(curLook);
        sound.updateListener?.(this.camera);
        return;
      }

      // Smooth 0.35s stand-up recovery
      if (!kr.recoverStarted) {
        kr.recoverStarted = true;
        kr.recoverStartPose = { ...this.pose };
        kr.recoverStartCamPos = this.camera.position.clone();
      }
      const recT = Math.min(1, (kr.elapsed - kr.stunDuration) / kr.recoverDuration);
      const easeRec = 1 - Math.pow(1 - recT, 3);
      const standPose = evaluateKopiPose(this._currentRightKind !== 'none' ? 'hold' : 'idle', this.bodycamTimer, {
        rightItem: this._currentRightKind,
        leftItem: this._currentLeftKind,
        firstPerson: true,
      });
      dampPose(this.pose, standPose, 16, dt);
      this.playerRig.root.position.set(kr.worldPos.x, kr.worldPos.y, kr.worldPos.z);
      this.playerRig.applyPose(this.pose);

      const feetY = kr.worldPos.y;
      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const targetCam = new THREE.Vector3(
        kr.worldPos.x + fwdX * 0.18,
        feetY + 1.53,
        kr.worldPos.z + fwdZ * 0.18
      );
      this.camera.position.lerpVectors(kr.recoverStartCamPos, targetCam, easeRec);
      this.world.clampThirdPersonCamera?.(kr.worldPos, this.camera.position);
      const eyeLook = targetCam.clone().add(new THREE.Vector3(fwdX, Math.sin(this.pitch), fwdZ));
      this.camera.lookAt(eyeLook);
      sound.updateListener?.(this.camera);

      if (recT >= 1) {
        const snapY = this.elevatorRiding
          ? 0
          : (this.world.getSurfaceGroundY ? this.world.getSurfaceGroundY(kr.worldPos.x, kr.worldPos.z, kr.worldPos.y + 0.4) : this.world.getGroundY(kr.worldPos.x, kr.worldPos.z));
        kr.worldPos.y = snapY;
        this.knockbackRagdoll = null;
        this.postRagdollInvulnTimer = 3.5;
        this.isGrounded = true;
        this.jumpVel = 0;
        this.jumpOffset = 0;
        this.position.set(kr.worldPos.x, snapY + this.currentEyeOffset, kr.worldPos.z);
        this.camYaw = this.yaw;
        this.camPitch = this.pitch;
        this.prevYaw = this.yaw;
        this.playerRig.setBodycamMode(true);
        this.playerRig.setBodycamCrouch?.(this.crouchMix);
      }
      return;
    }

    // 0C. 3D Ragdoll Death Sequence & Angled Top-Down 3rd-Person Camera Pullback
    if (this.deadState?.active) {
      this.deadState.elapsed += dt;
      if (this.burnRemaining > 0) {
        this.burnRemaining = Math.max(0, this.burnRemaining - dt);
      }
      const cPos = this.deadState.corpsePos || (this.deadState.corpsePos = new THREE.Vector3(this.position.x, this.deadState.corpseBaseY, this.position.z));
      stepRagdollState(this.deadState.ragdoll, this.pose, dt, cPos, this.world, this.playerRig);
      this.position.x = cPos.x;
      this.position.z = cPos.z;
      this.deadState.corpseBaseY = cPos.y;
      this.playerRig.root.position.set(cPos.x, cPos.y, cPos.z);
      this.playerRig.root.rotation.y = this.yaw + Math.PI;
      this.playerRig.applyPose(this.pose);

      const corpseFire = this.burnRemaining > 0 ? this.burnRemaining : (this.deadState.cause === 'burn' ? 2.5 : 0);
      this.bodyFireSystem.update(dt, this.bodycamTimer, corpseFire, false);

      const pullT = Math.min(1, this.deadState.elapsed / 1.45);
      const easeOut = 1 - Math.pow(1 - pullT, 3);
      const backAng = this.yaw + 0.48;
      const desiredCamPos = new THREE.Vector3(
        cPos.x + Math.sin(backAng) * 2.25,
        cPos.y + 2.65,
        cPos.z + Math.cos(backAng) * 2.25
      );
      this.world.clampThirdPersonCamera?.(cPos, desiredCamPos);
      const corpseCenter = new THREE.Vector3(cPos.x, cPos.y + 0.25, cPos.z);

      this.camera.position.lerpVectors(this.deadState.startCamPos, desiredCamPos, easeOut);
      this.world.clampThirdPersonCamera?.(cPos, this.camera.position);
      const curLook = new THREE.Vector3().lerpVectors(this.deadState.startCamLook, corpseCenter, easeOut);
      this.camera.lookAt(curLook);
      sound.updateListener?.(this.camera);

      if (this.deadState.elapsed >= 1.0 && !this.deadState.uiShown) {
        this.deadState.uiShown = true;
        sound.playYouDiedHorror();
        this.callbacks.onDeathOverlayReady?.(this.deadState.cause);
      }
      return;
    }

    // Smooth Crouch Eye Offset transition (1.65m standing <-> 1.14m crouching)
    const targetCrouchMix = this.isCrouching ? 1 : 0;
    this.crouchMix = THREE.MathUtils.lerp(this.crouchMix, targetCrouchMix, Math.min(1, dt * 12));
    const targetEyeOffset = this.isCrouching ? 1.14 : 1.65;
    this.currentEyeOffset = THREE.MathUtils.lerp(this.currentEyeOffset, targetEyeOffset, Math.min(1, dt * 12));

    // 1. Movement input (slows to 0.55x while crouching or actively bandaging with Medkit)
    let moveForward = 0;
    let moveRight = 0;
    if (!this._isInputBlocked()) {
      if (this.keys['KeyW'] || this.keys['ArrowUp']) moveForward += 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) moveForward -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) moveRight += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) moveRight -= 1;
      moveForward -= this.joyInput.y;
      moveRight += this.joyInput.x;
    }

    const wantsSprint = !this.medkitState.active && !this.bandageState.active && !this.isCrouching && (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.sprinting);
    const len = Math.hypot(moveForward, moveRight);
    let moving = false;
    let strafeNorm = 0;
    const isActuallySprinting = wantsSprint && len > 0.05 && !this.staminaExhausted && this.stamina > 0;
    this.isActuallySprinting = isActuallySprinting;

    if (isActuallySprinting) {
      const prevStamina = this.stamina;
      this.stamina = Math.max(0, prevStamina - 15 * dt);
      this.totalSprintStaminaSpent += prevStamina - this.stamina;
      if (this.stamina <= 0) {
        this.staminaExhausted = true;
        if (this.sprinting) this.setSprinting(false);
        this.callbacks.onToast?.(`${svgIcon('wind')} Hết thể lực! Đi bộ để hồi sức.`, '#FACC15');
      }
    } else {
      const regenRate = len > 0.05 ? 10.5 : 21.0;
      this.stamina = Math.min(this.maxStamina, this.stamina + regenRate * dt);
      if (this.staminaExhausted && this.stamina >= 20) {
        this.staminaExhausted = false;
      }
    }

    const curFeetY = this.position.y - this.currentEyeOffset;
    const onIceFloor = this.world.inMine && this.world.activeTier === 'frozen' && !this.elevatorRiding && this.isGrounded;
    const medkitMul = this.medkitState.active ? 0.55 : this.bandageState.active ? 0.62 : 1.0;
    const crouchMul = this.isCrouching ? 0.55 : 1.0;
    const moveSpeed = gameState.getMoveSpeed() * (isActuallySprinting ? 1.8 : 1.0) * medkitMul * crouchMul;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);

    let desiredVx = 0;
    let desiredVz = 0;
    if (len > 0.05) {
      moving = true;
      const nf = moveForward / Math.max(1, len);
      const nr = moveRight / Math.max(1, len);
      strafeNorm = nr;
      desiredVx = (-sin * nf + cos * nr) * moveSpeed;
      desiredVz = (-cos * nf - sin * nr) * moveSpeed;
    }

    let dx = desiredVx * dt;
    let dz = desiredVz * dt;
    if (onIceFloor) {
      if (len > 0.05) {
        const accel = Math.min(1, dt * 4.2);
        this.iceVelX = THREE.MathUtils.lerp(this.iceVelX, desiredVx, accel);
        this.iceVelZ = THREE.MathUtils.lerp(this.iceVelZ, desiredVz, accel);
      } else {
        const glideDrag = Math.exp(-2.1 * dt);
        this.iceVelX *= glideDrag;
        this.iceVelZ *= glideDrag;
        if (Math.hypot(this.iceVelX, this.iceVelZ) < 0.08) {
          this.iceVelX = 0;
          this.iceVelZ = 0;
        }
      }
      dx = this.iceVelX * dt;
      dz = this.iceVelZ * dt;
    } else {
      this.iceVelX = desiredVx * 0.5;
      this.iceVelZ = desiredVz * 0.5;
    }

    const stepDist = Math.hypot(dx, dz);
    if (stepDist > 0.0001) {
      if (this.elevatorRiding) {
        this.position.x = THREE.MathUtils.clamp(this.position.x + dx, -1.16, 1.16);
        this.position.z = THREE.MathUtils.clamp(this.position.z + dz, 16.65, 19.05);
      } else {
        const subSteps = Math.max(1, Math.min(6, Math.ceil(stepDist / 0.22)));
        const subDx = dx / subSteps;
        const subDz = dz / subSteps;
        let rx = this.position.x;
        let rz = this.position.z;
        for (let s = 0; s < subSteps; s++) {
          const stepRes = this.world.resolveCollision(rx + subDx, rz + subDz, 0.36, curFeetY);
          rx = stepRes.x;
          rz = stepRes.z;
        }
        let resolved = { x: rx, z: rz };

        // Crouch Edge Safe-Guard: prevent slipping into lava/sulfur/cliffs while crouching
        if (this.isCrouching && this.isGrounded && this.world.inMine) {
          const curFloor = this.world.getGroundY(this.position.x, this.position.z);
          const curSafe =
            !this.world.isPlayerTouchingLava(this.position.x, this.position.z, curFloor) &&
            !this.world.isPlayerTouchingSulfur(this.position.x, this.position.z, curFloor);
          const isUnsafeSpot = (tx, tz) => {
            const nfY = this.world.getGroundY(tx, tz);
            return (
              this.world.isPlayerTouchingLava(tx, tz, nfY) ||
              this.world.isPlayerTouchingSulfur(tx, tz, nfY) ||
              curFloor - nfY > 0.65
            );
          };
          if (curSafe && isUnsafeSpot(resolved.x, resolved.z)) {
            const tryX = this.world.resolveCollision(this.position.x + dx, this.position.z, 0.36, curFeetY);
            const tryZ = this.world.resolveCollision(this.position.x, this.position.z + dz, 0.36, curFeetY);
            if (!isUnsafeSpot(tryX.x, tryX.z)) {
              resolved = tryX;
            } else if (!isUnsafeSpot(tryZ.x, tryZ.z)) {
              resolved = tryZ;
            } else {
              resolved = { x: this.position.x, z: this.position.z };
              this.iceVelX = 0;
              this.iceVelZ = 0;
            }
          }
        }

        if (onIceFloor) {
          if (Math.abs(resolved.x - (this.position.x + dx)) > 0.008) this.iceVelX *= 0.25;
          if (Math.abs(resolved.z - (this.position.z + dz)) > 0.008) this.iceVelZ *= 0.25;
        }
        this.position.x = resolved.x;
        this.position.z = resolved.z;
      }
    }

    if (len > 0.05) {
      const stepStride = medkitMul * crouchMul;
      this.bobPhase += dt * (isActuallySprinting ? 11.4 : 7.8) * stepStride;
      this.stepTimer -= dt;
      if (this.stepTimer <= 0 && this.isGrounded) {
        const surface = this.position.z >= 6.55 ? 'cave' : 'wood';
        sound.playFootstep(surface);
        if (this.world.inMine && this.world.activeTier === 'deep_dark') {
          const str = isActuallySprinting ? 1.3 : this.isCrouching ? 0.65 : 1.0;
          this.world.spawnSculkPulse(this.position.x, curFeetY, this.position.z, str);
          sound.playSculkPulse(this.isCrouching ? 0.5 : 1.0);
        }
        this.stepTimer = (isActuallySprinting ? 0.29 : 0.42) / Math.max(0.45, stepStride);
      }
    } else {
      this.bobPhase = 0;
      this.stepTimer = Math.min(this.stepTimer, 0.06);
    }
    this.isMoving = moving;

    if (this.elevatorRiding) {
      this.pulleySoundTimer -= dt;
      if (this.pulleySoundTimer <= 0) {
        this.pulleySoundTimer = 0.46;
        sound.playElevatorPulleyTick();
      }
    }

    // Jump integration + True 3D Surface/Ore Step-Up (<=0.60m) + Cave ceiling check
    let feetYNow = this.position.y - this.currentEyeOffset;
    const supportY = this.elevatorRiding
      ? 0
      : (this.world.getSurfaceGroundY ? this.world.getSurfaceGroundY(this.position.x, this.position.z, feetYNow) : this.world.getGroundY(this.position.x, this.position.z));

    if (!this.isGrounded) {
      this.jumpVel -= 18.0 * dt;
      feetYNow += this.jumpVel * dt;

      const ceilY = this.elevatorRiding ? 3.2 : this.world.getCeilingY(this.position.x, this.position.z);
      if (feetYNow + this.currentEyeOffset + 0.10 > ceilY) {
        feetYNow = ceilY - this.currentEyeOffset - 0.10;
        if (this.jumpVel > 0) this.jumpVel = 0;
      }
      if (feetYNow <= supportY && this.jumpVel <= 0) {
        feetYNow = supportY;
        this.jumpOffset = 0;
        this.jumpVel = 0;
        this.isGrounded = true;
        sound.playFootstep(this.position.z >= 6.55 ? 'cave' : 'wood');
        if (this.world.inMine && this.world.activeTier === 'deep_dark') {
          this.world.spawnSculkPulse(this.position.x, supportY, this.position.z, 1.35);
          sound.playSculkPulse(1.2);
        }
      }
      this.position.y = feetYNow + this.currentEyeOffset;
    } else if (supportY < feetYNow - 0.42) {
      // Walked off a raised table, ore boulder or high rock ledge -> fall smoothly under gravity
      this.isGrounded = false;
      this.jumpVel = -0.3;
      this.position.y = feetYNow + this.currentEyeOffset;
    } else {
      const stepRate = supportY > feetYNow ? 16 : 12;
      feetYNow = THREE.MathUtils.lerp(feetYNow, supportY, Math.min(1, dt * stepRate));
      this.jumpOffset = 0;
      this.position.y = feetYNow + this.currentEyeOffset;
    }

    // 2. Non-blocking Elevator Cabin Entry
    if (!this.modalOpen && !this.elevatorRiding) {
      const inCabin = this.world.isPlayerInElevatorCabin(this.position.x, this.position.z);
      if (inCabin && !this.insideElevatorTriggered) {
        this.insideElevatorTriggered = true;
        this.world.refreshElevatorConsole(this.position);
        this.callbacks.onEnterElevator?.();
      } else if (!inCabin) {
        this.insideElevatorTriggered = false;
      }
    }

    // 3. Cave Minimap Fog-of-War, Hazards (8s Lava Burn), Gradual Medkit Healing & Lantern Fuel
    const ex = gameState.state.exploration;
    const inMine = this.world.inMine;
    const activeTier = this.world.activeTier;

    // 8.0s Medkit Progress Tick
    let medkitMetrics = null;
    if (this.medkitState.active && !this.modalOpen) {
      this.medkitState.elapsed += dt;
      medkitMetrics = getMedkitStageMetrics(this.medkitState.elapsed, this.medkitState.duration);
      if (medkitMetrics.stageIdx !== this.medkitState.lastStageIdx) {
        this.medkitState.lastStageIdx = medkitMetrics.stageIdx;
        if (medkitMetrics.stageIdx === 1 || medkitMetrics.stageIdx === 2) {
          sound.playMedkitWrapTick();
        } else if (medkitMetrics.stageIdx === 3) {
          sound.playMedkitOpen();
        }
      }
      if (medkitMetrics.stageIdx === 1) {
        this.medkitState.wrapTickTimer -= dt;
        if (this.medkitState.wrapTickTimer <= 0) {
          this.medkitState.wrapTickTimer = 0.72;
          sound.playMedkitWrapTick();
        }
      }

      this.playerRig.forearmWrapMesh.visible = medkitMetrics.wrapProgress > 0.02;
      this.playerRig.forearmWrapMesh.scale.y = 0.25 + 0.75 * medkitMetrics.wrapProgress;
      this.playerRig.bandageRollMesh.visible = medkitMetrics.showBandageRoll;

      if (this.activeMedkitMesh) {
        this.activeMedkitMesh.visible = medkitMetrics.showMedkitInLeft;
        if (this.activeMedkitMesh.userData.lidPivot) {
          this.activeMedkitMesh.userData.lidPivot.rotation.x = medkitMetrics.lidAngle;
        }
      }

      this.callbacks.onMedkitProgress?.({ active: true, ...medkitMetrics });
      if (this.medkitState.elapsed >= this.medkitState.duration) {
        this._completeMedkitUse();
        medkitMetrics = null;
      }
    } else if (this.bandageState.active && !this.modalOpen) {
      this.bandageState.elapsed += dt;
      this.bandageState.wrapTickTimer -= dt;
      if (this.bandageState.wrapTickTimer <= 0) {
        this.bandageState.wrapTickTimer = 0.48;
        sound.playBandageWrap();
      }
      const bDur = Math.max(0.1, this.bandageState.duration || 1.5);
      const bRatio = Math.min(1, this.bandageState.elapsed / bDur);
      this.playerRig.forearmWrapMesh.visible = bRatio > 0.04;
      this.playerRig.forearmWrapMesh.scale.y = 0.25 + 0.75 * bRatio;
      this.playerRig.bandageRollMesh.visible = bRatio < 0.96;

      this.callbacks.onBandageProgress?.({
        active: true,
        elapsed: this.bandageState.elapsed,
        duration: bDur,
        ratio: bRatio,
        stageLabel: 'Đang quấn băng gạc cầm máu...',
      });
      if (this.bandageState.elapsed >= bDur) {
        this._completeBandageUse();
      }
    } else {
      this.playerRig.forearmWrapMesh.visible = false;
      this.playerRig.bandageRollMesh.visible = false;
    }

    // Gradual +50 HP regeneration strictly from Medkit buffer (12.5 HP/s over 4s, zero free passive regen)
    const hpBefore = this.hp;
    if (this.pendingHeal > 0 && this.hp > 0) {
      const healStep = Math.min(this.pendingHeal, 12.5 * dt);
      const room = Math.max(0, this.maxHp - this.hp);
      const applied = Math.min(healStep, room);
      this.hp = Math.min(this.maxHp, this.hp + applied);
      this.pendingHeal = Math.max(0, this.pendingHeal - healStep);
      if (room <= 0.01) this.pendingHeal = 0;
    }

    const holdingFlashlight = this.isFlashlightActiveInHands();
    const flashlightBeamLit = holdingFlashlight && Boolean(ex.flashlightOn) && (ex.flashlightEnergy || 0) > 0;

    if (inMine && !this.elevatorRiding) {
      const lanternLit = ex.hasLantern && ex.leftHandItem === 'lantern' && ex.lanternFuelSec > 0;
      const revealRadius = flashlightBeamLit
        ? 7.2
        : lanternLit
          ? 6.4
          : ex.leftHandItem === 'glowstick' && ex.glowsticks > 0
            ? 5.6
            : 4.2;
      if (this.position.z >= 19.6) {
        this.world.revealAroundPlayer(this.position.x, this.position.z, revealRadius);
      }

      // Tier 5 Lava contact triggers/refreshes 8.0s full-body 3D fire (5 HP/s = 40 HP total)
      const touchingLava = !this.godMode && this.world.isPlayerTouchingLava(this.position.x, this.position.z, this.position.y - this.currentEyeOffset);
      if (touchingLava) {
        if (!this.burnDangerTriggered || this.burnRemaining <= 0.1) {
          this.burnDangerTriggered = true;
          sound.playLavaBurn();
          window.AndroidBridge?.vibrate?.(110, 230);
          this.callbacks.onLavaBurn?.(this.hp);
        }
        this.burnRemaining = 8.0;
      }

      // Sulfur Acid Pools: standing >= 3.0s triggers 5.0s Dizzy state
      if (activeTier === 'sulfur' && !this.godMode) {
        const feetForSulfur = this.position.y - this.currentEyeOffset;
        const touchingAcid = this.world.isPlayerTouchingSulfur(this.position.x, this.position.z, feetForSulfur);
        if (touchingAcid) {
          this.sulfurStandTime += dt;
          if (this.sulfurStandTime >= 3.0) {
            if (this.dizzyRemaining <= 0.1) {
              this.callbacks.onToast?.(`${svgIcon('dizzy')} Khí độc lưu huỳnh làm bạn Chóng Mặt trong 5 giây!`, '#BEF264');
              this.callbacks.onDangerAlert?.('CHÓNG MẶT DO AXIT LƯU HUỲNH!', 'danger', 1600);
            }
            this.dizzyRemaining = 5.0;
          }
        } else {
          this.sulfurStandTime = Math.max(0, this.sulfurStandTime - dt * 1.6);
        }
      } else {
        this.sulfurStandTime = 0;
      }

      // Oil Lantern burn timer when actively held & lit (in either hand)
      const rightLanternHolding =
        gameState.state.heldTool === 'consumable' &&
        gameState.state.heldConsumableId === 'lantern' &&
        ex.lanternFuelSec > 0;
      if ((lanternLit || rightLanternHolding) && !this.modalOpen && !this.freezeVitals) {
        ex.lanternFuelSec = Math.max(0, ex.lanternFuelSec - dt);
        this.fuelSaveTimer += dt;
        if (this.fuelSaveTimer >= 3.0) {
          this.fuelSaveTimer = 0;
          gameState.save();
        }
        if (ex.lanternFuelSec <= 0) {
          sound.playLanternClick();
          gameState.save();
          this.callbacks.onLanternOut?.();
          this.callbacks.onToast?.(`${svgIcon('oil')} Đèn Dầu đã cạn! Hãy dùng Bình Dầu hoặc Gậy Phát Sáng!`, '#EF4444');
        }
      } else if (this.freezeVitals && ex.hasLantern) {
        ex.lanternFuelSec = EXPLORATION_SHOP.LANTERN_MAX_SEC || 150;
      }

      // Oxygen countdown on Tiers 2..5 AND all Special Tiers (Tier 1 has clean natural air)
      const needsOxygen = typeof activeTier === 'string' || Number(activeTier) >= 2;
      if (needsOxygen && this.position.z >= 19.4 && !this.modalOpen && !this.freezeVitals && !this.godMode) {
        this.oxygenRemaining = Math.max(0, this.oxygenRemaining - dt);
        const maxO2 = gameState.getMaxOxygenSec();
        if (this.oxygenRemaining > 0 && (this.oxygenRemaining <= 20 || this.oxygenRemaining / maxO2 <= 0.2)) {
          this.oxygenWarnTimer -= dt;
          if (this.oxygenWarnTimer <= 0) {
            this.oxygenWarnTimer = 1.6;
            sound.playOxygenWarn();
            this.callbacks.onLowOxygenWarn?.(this.oxygenRemaining, maxO2);
          }
        }
        if (this.oxygenRemaining <= 0) {
          this.hp = Math.max(0, this.hp - 18 * dt);
          this.pendingHeal = 0;
          if (this.medkitState.active) this.cancelMedkitUse(false);
          if (this.bandageState.active) this.cancelBandageUse(false);
          this.suffocateWarnTimer -= dt;
          if (this.suffocateWarnTimer <= 0) {
            this.suffocateWarnTimer = 1.25;
            sound.playOxygenWarn();
            this.callbacks.onLowOxygenWarn?.(0, maxO2);
          }
          if (this.hp <= 0) {
            this.triggerDeath('oxygen');
            return;
          }
        }
      } else if (!needsOxygen || this.freezeVitals) {
        this.oxygenRemaining = gameState.getMaxOxygenSec();
      }
    } else if (!inMine) {
      // Workshop refills Oxygen only — HP NEVER recovers passively
      this.oxygenRemaining = gameState.getMaxOxygenSec();
      this.sulfurStandTime = 0;
      if (this.freezeVitals && ex.hasLantern) {
        ex.lanternFuelSec = EXPLORATION_SHOP.LANTERN_MAX_SEC || 150;
      }
    }

    // Hand-Crank Flashlight: +25 energy/s while cranking, drains 115 energy in 12s while beam is ON
    if (this.flashlightCrankTimer > 0) {
      this.flashlightCrankTimer = Math.max(0, this.flashlightCrankTimer - dt);
    }
    const maxFlashEnergy = EXPLORATION_SHOP.FLASHLIGHT_MAX_ENERGY || 115;
    const flashDrainRate = maxFlashEnergy / (EXPLORATION_SHOP.FLASHLIGHT_DURATION_SEC || 12);
    const flashCrankRate = EXPLORATION_SHOP.FLASHLIGHT_CRANK_RATE || 25;
    if (!this.isFlashlightCrankPrimary() || this._isInputBlocked() || this.elevatorRiding) {
      this.flashlightCrankHeld = false;
      this.flashlightCrankTimer = 0;
    }
    const isCrankingFlashlight =
      holdingFlashlight &&
      this.isFlashlightCrankPrimary() &&
      !this._isInputBlocked() &&
      !this.elevatorRiding &&
      (this.flashlightCrankHeld || this.flashlightCrankTimer > 0 || Boolean(this.keys['KeyG']));

    if (ex.hasFlashlight) {
      if (this.freezeVitals) {
        ex.flashlightEnergy = maxFlashEnergy;
      } else {
        if (isCrankingFlashlight) {
          if (!ex.flashlightOn) ex.flashlightOn = true;
          ex.flashlightEnergy = Math.min(maxFlashEnergy, (ex.flashlightEnergy || 0) + flashCrankRate * dt);
          this.flashlightCrankAngle += dt * 15.5;
          this.flashlightCrankSoundTimer -= dt;
          if (this.flashlightCrankSoundTimer <= 0) {
            this.flashlightCrankSoundTimer = 0.095;
            sound.playFlashlightCrankTick((ex.flashlightEnergy || 0) / maxFlashEnergy);
          }
        } else {
          this.flashlightCrankSoundTimer = 0;
        }
        if (holdingFlashlight && ex.flashlightOn && (ex.flashlightEnergy || 0) > 0 && !this.modalOpen) {
          ex.flashlightEnergy = Math.max(0, (ex.flashlightEnergy || 0) - flashDrainRate * dt);
          this.flashlightSaveTimer += dt;
          if (this.flashlightSaveTimer >= 2.0) {
            this.flashlightSaveTimer = 0;
            gameState.save();
          }
          if (ex.flashlightEnergy <= 0) {
            ex.flashlightEnergy = 0;
            ex.flashlightOn = false;
            sound.playFlashlightClick();
            gameState.save();
            this.callbacks.onToolChanged?.();
            this.callbacks.onToast?.(`${svgIcon('flashlight')} Đèn Pin Quay Tay đã hết năng lượng! Giữ nút Dùng Đồ để quay sạc.`, '#F59E0B');
          }
        } else if (isCrankingFlashlight) {
          this.flashlightSaveTimer += dt;
          if (this.flashlightSaveTimer >= 2.0) {
            this.flashlightSaveTimer = 0;
            gameState.save();
          }
        }
      }
    }

    if (this.dizzyRemaining > 0) {
      this.dizzyRemaining = Math.max(0, this.dizzyRemaining - dt);
      this.dizzyWasActive = true;
      this.callbacks.onDizzyChanged?.(this.dizzyRemaining);
    } else if (this.dizzyWasActive) {
      this.dizzyWasActive = false;
      this.callbacks.onDizzyChanged?.(0);
    }

    // Active 8s Burning damage-over-time (5 HP/s -> 40 HP total across 8s)
    if (this.burnRemaining > 0 && !this.godMode) {
      this.burnRemaining = Math.max(0, this.burnRemaining - dt);
      this.hp = Math.max(0, this.hp - 5.0 * dt);
      this.pendingHeal = 0;
      if (this.medkitState.active) this.cancelMedkitUse(false);

      this.burnSoundTimer -= dt;
      if (this.burnSoundTimer <= 0) {
        this.burnSoundTimer = 0.38;
        sound.playFireSizzleTick();
      }
      this.callbacks.onBurnChanged?.(this.burnRemaining);
      if (this.hp <= 0) {
        this.triggerDeath('burn');
        return;
      }
    } else if (this.burnDangerTriggered || this.godMode) {
      if (this.godMode) this.burnRemaining = 0;
      this.burnDangerTriggered = false;
      this.callbacks.onBurnChanged?.(0);
    }

    // Persist HP changes periodically and immediately on change end
    if (Math.abs(this.hp - hpBefore) > 0.001) {
      gameState.setHp(this.hp, false);
      this.hpSaveTimer += dt;
      if (this.hpSaveTimer >= 2.0) {
        this.hpSaveTimer = 0;
        gameState.save();
      }
    } else if (this.hpSaveTimer > 0) {
      this.hpSaveTimer = 0;
      gameState.setHp(this.hp, true);
    }

    this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);

    // Update Hand dynamic PointLight (Lantern flicker in left OR right hand, or Glowstick glow)
    const nowSec = performance.now() * 0.001;
    const busyMedical = this.medkitState.active || this.bandageState.active;
    const rightLanternLit =
      !busyMedical &&
      gameState.state.heldTool === 'consumable' &&
      gameState.state.heldConsumableId === 'lantern' &&
      ex.lanternFuelSec > 0;
    const rightGlowstick =
      !busyMedical &&
      gameState.state.heldTool === 'consumable' &&
      gameState.state.heldConsumableId === 'glowstick';

    if ((!busyMedical && ex.leftHandItem === 'lantern' && ex.hasLantern && ex.lanternFuelSec > 0 && inMine) || (rightLanternLit && inMine)) {
      const flicker = 1.0 + Math.sin(nowSec * 14) * 0.06 + Math.cos(nowSec * 23) * 0.04;
      this.leftHandLight.color.set('#FFB35C');
      this.leftHandLight.distance = 26;
      this.leftHandLight.intensity = 15.2 * flicker;
    } else if ((!busyMedical && ex.leftHandItem === 'lantern' && ex.hasLantern && ex.lanternFuelSec > 0 && !inMine) || (rightLanternLit && !inMine)) {
      this.leftHandLight.color.set('#FFB35C');
      this.leftHandLight.distance = 13;
      this.leftHandLight.intensity = 3.4;
    } else if ((!busyMedical && ex.leftHandItem === 'glowstick' && ex.glowsticks > 0) || rightGlowstick) {
      this.leftHandLight.color.set('#22D3EE');
      this.leftHandLight.distance = 12.5;
      this.leftHandLight.intensity = inMine ? 6.6 : 2.3;
    } else {
      this.leftHandLight.intensity = 0;
    }

    const activeFlashlightOn = holdingFlashlight && Boolean(ex.flashlightOn) && (ex.flashlightEnergy || 0) > 0;
    const flashEnergyRatio = Math.max(0, Math.min(1, (ex.flashlightEnergy || 0) / maxFlashEnergy));

    // 4. Drive Kopi Miner 3D Body Pose + Chest-Mounted Bodycam POV
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
    }

    const feetY = this.position.y - this.currentEyeOffset;
    this.playerRig.root.position.set(this.position.x, feetY, this.position.z);
    // Kopi Miner faces +Z; FPS yaw=0 faces -Z
    this.playerRig.root.rotation.y = this.yaw + Math.PI;

    let animName = this._currentRightKind !== 'none' ? 'hold' : 'idle';
    let swingNorm = null;
    if (this.medkitState.active) {
      animName = 'medkit';
    } else if (this.bandageState.active) {
      animName = 'bandage';
    } else if (this.swingTimer > 0) {
      animName = 'mine';
      swingNorm = 1 - this.swingTimer / Math.max(0.05, this.swingDuration);
    } else if (moving) {
      animName = isActuallySprinting ? 'run' : 'walk';
    }

    const targetPose = evaluateKopiPose(animName, this.bodycamTimer, {
      rightItem: this._currentRightKind,
      leftItem: this._currentLeftKind,
      firstPerson: true,
      crouching: this.isCrouching,
      airborne: !this.isGrounded,
      jumpVel: this.jumpVel,
      swingNorm,
      medkitElapsed: this.medkitState.elapsed,
      bandageElapsed: this.bandageState.elapsed,
    });
    applyFirstPersonLookPitch(
      targetPose,
      this.pitch,
      this._currentRightKind !== 'none',
      this._currentLeftKind !== 'none',
      this.medkitState.active || this.bandageState.active
    );
    this.playerRig.setBodycamCrouch?.(this.crouchMix);
    dampPose(this.pose, targetPose, this.medkitState.active || this.bandageState.active || this.swingTimer > 0 ? 22 : 13, dt);
    this.playerRig.applyPose(this.pose);
    this.playerRig.root.updateMatrixWorld(true);

    // Update lantern, hand-crank flashlight & 3D compass needle inside Kopi hands (using updated world matrices)
    const elevTarget = this.getElevatorTargetPos();
    this._tmpCompassWorldDir.set(elevTarget.x - this.position.x, 0, elevTarget.z - this.position.z);
    const hasCompassVec = this._tmpCompassWorldDir.lengthSq() > 0.0001;
    if (hasCompassVec) this._tmpCompassWorldDir.normalize();

    this.playerRig.root.traverse((o) => {
      if (o.isMesh && o.userData.isLanternFlame) {
        const lit = ex.lanternFuelSec > 0;
        o.material.emissiveIntensity = lit ? 1.85 : 0;
        o.material.color.set(lit ? '#FEF08A' : '#475569');
      }
      if (o.isMesh && o.userData.isLanternCore) {
        o.visible = ex.lanternFuelSec > 0;
      }
      if (o.userData?.crankPivot) {
        o.userData.crankPivot.rotation.x = this.flashlightCrankAngle;
      }
      if (o.isMesh && o.userData.isFlashlightBeamCone) {
        o.visible = activeFlashlightOn;
      }
      if (o.isMesh && o.userData.isFlashlightLens) {
        o.material.emissiveIntensity = activeFlashlightOn ? 2.15 : 0.06;
        o.material.color.set(activeFlashlightOn ? '#F0F9FF' : '#334155');
      }
      if (o.isMesh && o.userData.isFlashlightEnergyBar) {
        o.scale.z = Math.max(0.08, flashEnergyRatio);
        o.material.color.set(flashEnergyRatio > 0.25 ? '#38BDF8' : '#F97316');
        o.material.emissive.set(flashEnergyRatio > 0.25 ? '#0EA5E9' : '#EA580C');
        o.material.emissiveIntensity = flashEnergyRatio > 0.02 ? 1.15 : 0.1;
      }
      if (o.userData?.needlePivot && hasCompassVec) {
        o.getWorldQuaternion(this._tmpCompassQuat);
        this._tmpCompassInvQuat.copy(this._tmpCompassQuat).invert();
        this._tmpCompassLocalDir.copy(this._tmpCompassWorldDir).applyQuaternion(this._tmpCompassInvQuat);
        o.userData.needlePivot.rotation.y = Math.atan2(this._tmpCompassLocalDir.x, this._tmpCompassLocalDir.z);
      }
    });

    // Update 3D multi-joint body fire attached directly to Kopi Miner torso, limbs, and hands
    this.bodyFireSystem.update(dt, this.bodycamTimer, this.burnRemaining, true);

    // Chest/Collarbone Bodycam POV transform with subtle lens inertia, jolt, dizzy sway & wall clip protection
    const yawDiff = Math.atan2(Math.sin(this.yaw - this.prevYaw), Math.cos(this.yaw - this.prevYaw));
    const yawVel = dt > 0.0005 ? yawDiff / dt : 0;
    this.prevYaw = this.yaw;

    const camSmooth = Math.min(1, dt * 32);
    const camYawErr = Math.atan2(Math.sin(this.yaw - this.camYaw), Math.cos(this.yaw - this.camYaw));
    this.camYaw += camYawErr * camSmooth;
    this.camPitch = THREE.MathUtils.lerp(this.camPitch, this.pitch, camSmooth);

    const stepJoltY = moving && this.isGrounded
      ? Math.sin(this.bobPhase) * (isActuallySprinting ? 0.046 : 0.026) + Math.abs(Math.cos(this.bobPhase * 0.5)) * 0.012
      : Math.sin(nowSec * 1.9) * 0.006;
    const stepRoll = moving && this.isGrounded ? Math.cos(this.bobPhase * 0.5) * (isActuallySprinting ? 0.024 : 0.012) : 0;
    const rideShake = this.elevatorRiding ? Math.sin(nowSec * 38) * 0.013 : 0;
    const dizzyRatio = Math.min(1, this.dizzyRemaining / 1.5);
    const dizzyRoll = this.dizzyRemaining > 0 ? Math.sin(nowSec * 3.1) * 0.095 * dizzyRatio : 0;
    const dizzyPitch = this.dizzyRemaining > 0 ? Math.cos(nowSec * 2.4) * 0.04 * dizzyRatio : 0;
    const dizzyYaw = this.dizzyRemaining > 0 ? Math.sin(nowSec * 1.9) * 0.048 * dizzyRatio : 0;

    const targetRoll = THREE.MathUtils.clamp(-strafeNorm * 0.022 - yawVel * 0.014 + stepRoll + dizzyRoll, -0.16, 0.16);
    this.camRoll = THREE.MathUtils.lerp(this.camRoll, targetRoll, Math.min(1, dt * 14));

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const chestSideBias = THREE.MathUtils.lerp(0.025, 0.015, this.crouchMix);
    const chestFwdOffset = THREE.MathUtils.lerp(0.18, 0.11, this.crouchMix);
    let bodycamY = feetY + Math.max(0.88, this.currentEyeOffset - 0.12) + stepJoltY + rideShake + this.pose.rootY * 0.35;
    let camX = this.position.x + fwdX * chestFwdOffset + rightX * chestSideBias;
    let camZ = this.position.z + fwdZ * chestFwdOffset + rightZ * chestSideBias;

    // Clamp final camera position cleanly inside Cave SDF & ceiling so crouch near walls never clips geometry
    if (inMine && !this.elevatorRiding && camZ >= ORIGIN_Z - 0.1) {
      const caveData = this.world.getActiveCaveData();
      if (caveData && !(camZ < ORIGIN_Z + 1.35 && Math.abs(camX) < 1.32)) {
        const camSdf = getCaveSdfAtWorld(caveData, camX, camZ);
        if (camSdf < 0.28) {
          const grad = getCaveSdfGradAtWorld(caveData, camX, camZ);
          camX += grad.nx * (0.28 - camSdf);
          camZ += grad.nz * (0.28 - camSdf);
        }
      }
      const camCeilY = this.world.getCeilingY(camX, camZ);
      if (bodycamY > camCeilY - 0.18) {
        bodycamY = camCeilY - 0.18;
      }
    }

    this.camera.position.set(camX, bodycamY, camZ);
    this.euler.set(
      THREE.MathUtils.clamp(this.camPitch + dizzyPitch, -1.4, 1.4),
      this.camYaw + dizzyYaw,
      this.camRoll,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(this.euler);
    sound.updateListener?.(this.camera);

    // Dynamic Bodycam FOV matching player's exact FOV setting (+5 deg sprint surge + dizzy pulse)
    const liveBaseFov = Number(gameState.state.settings.fov) || this.baseFov || 75;
    this.baseFov = liveBaseFov;
    const dizzyFov = this.dizzyRemaining > 0 ? Math.sin(nowSec * 3.5) * 4.5 * dizzyRatio : 0;
    const desiredFov = THREE.MathUtils.clamp(liveBaseFov + (isActuallySprinting ? 5 : 0) + dizzyFov, 55, 118);
    if (Math.abs(this.camera.fov - desiredFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, desiredFov, Math.min(1, dt * 9));
      this.camera.updateProjectionMatrix();
    }

    // Position dynamic light slightly in front/left of chest in world space
    if (this.leftHandLight.intensity > 0) {
      const sideSign = this._currentLeftKind !== 'none' ? -0.34 : 0.34;
      this.leftHandLight.position.set(
        this.position.x + fwdX * 0.45 + rightX * sideSign,
        feetY + this.currentEyeOffset - 0.33,
        this.position.z + fwdZ * 0.45 + rightZ * sideSign
      );
    }

    const activeFlashlightShadow = Boolean(activeFlashlightOn && inMine);
    this.flashlightSpot.castShadow = activeFlashlightShadow;
    this.leftHandLight.castShadow = Boolean(this.leftHandLight.intensity > 0 && inMine && !activeFlashlightOn);

    // Aim straight-line outdoor flashlight SpotLight along camera look ray
    if (activeFlashlightOn) {
      const fDir = this._tmpLightDir || (this._tmpLightDir = new THREE.Vector3());
      this.camera.getWorldDirection(fDir);
      const handSide = this._currentRightKind === 'flashlight' ? 0.24 : -0.26;
      this.flashlightSpot.position.set(
        camX + fwdX * 0.28 + rightX * handSide,
        bodycamY - 0.14,
        camZ + fwdZ * 0.28 + rightZ * handSide
      );
      this.flashlightTarget.position.set(
        this.flashlightSpot.position.x + fDir.x * 22,
        this.flashlightSpot.position.y + fDir.y * 22,
        this.flashlightSpot.position.z + fDir.z * 22
      );
      const beamFade = flashEnergyRatio < 0.18 ? 0.55 + (flashEnergyRatio / 0.18) * 0.45 : 1.0;
      this.flashlightSpot.intensity = (inMine ? 34.0 : 12.0) * beamFade;
      this.flashlightSpot.distance = 58;
    } else {
      this.flashlightSpot.intensity = 0;
    }

    // 5. Raycast from center crosshair (skipping local Kopi Miner body meshes)
    this.raycaster.setFromCamera({ x: 0, y: 0 }, this.camera);
    const hits = this.raycaster.intersectObjects(this.world.scene.children, true);
    let found = null;
    const isTreeVisible = (node) => {
      let cur = node;
      while (cur) {
        if (cur.visible === false) return false;
        cur = cur.parent;
      }
      return true;
    };
    const isLocalBody = (node) => {
      let p = node;
      while (p) {
        if (p === this.viewmodelRoot || p === this.playerRig.root || p.userData?.isLocalPlayer) return true;
        p = p.parent;
      }
      return false;
    };

    for (const h of hits) {
      if (!isTreeVisible(h.object) || isLocalBody(h.object)) continue;
      if ((h.object.isMesh || h.object.isInstancedMesh) && (h.object.userData.rock || h.object.userData.interactable)) {
        if (h.object.userData.rock && h.object.userData.rock.alive) {
          found = { type: 'rock', rock: h.object.userData.rock, point: h.point, distance: h.distance };
          break;
        }
        if (h.object.userData.interactable) {
          found = { type: 'interactable', interactable: h.object.userData.interactable, distance: h.distance };
          break;
        }
      }
      if ((h.object.isMesh || h.object.isInstancedMesh) && !h.object.parent?.isCamera) {
        break;
      }
    }
    this.currentTarget = found;
    this.callbacks.onTargetChanged?.(found, inMine);
  }
}
