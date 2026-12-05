import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { EXPLORATION_SHOP } from './data.js';
import { svgIcon } from './icons.js';
import {
  applyFirstPersonLookPitch,
  createDefaultPose,
  createKopiMinerRig,
  dampPose,
  evaluateKopiPose,
  getMedkitStageMetrics,
} from './kopi_miner.js';
import {
  createConsumableMesh,
  createForgedItemMesh,
  createGlowstickMesh,
  createHammerMesh,
  createMedkitMesh,
  createOilLanternMesh,
  createPickaxeMesh,
  createRoughOreNuggetMesh,
} from './meshes.js';
import { gameState } from './state.js';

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
    this.stamina = 100;
    this.maxStamina = 100;
    this.staminaExhausted = false;
    this.oxygenRemaining = gameState.getMaxOxygenSec();
    this.oxygenWarnTimer = 0;
    this.suffocateWarnTimer = 0;
    this.lavaCooldown = 0;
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

    // Dynamic PointLight held by active Lantern or Glowstick (world-space positioned cleanly)
    this.leftHandLight = new THREE.PointLight('#FFAE52', 0, 18, 1.15);
    this.world.scene.add(this.leftHandLight);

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
    return this.modalOpen || this.mainMenuActive || this.hudEditing;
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
    } else {
      this.camYaw = this.yaw;
      this.camPitch = this.pitch;
      this.prevYaw = this.yaw;
      this.camera.fov = THREE.MathUtils.clamp(this.baseFov + 8, 68, 102);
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
    this.keys = {};
  }

  setHudEditing(editing) {
    this.hudEditing = Boolean(editing);
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;
    this.keys = {};
  }

  setSprinting(val) {
    this.sprinting = Boolean(val);
    this.callbacks.onSprintChanged?.(this.sprinting);
  }

  setModalOpen(open) {
    this.modalOpen = open;
    if (open && this.medkitState.active) {
      this.cancelMedkitUse(false);
    }
    document.body.classList.toggle('modal-open', Boolean(open));
    if (open && document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.joyInput.x = 0;
    this.joyInput.y = 0;
    this.joyTouchId = null;
    this.lookTouchId = null;
    this.keys = {};
  }

  setElevatorRiding(riding) {
    this.elevatorRiding = Boolean(riding);
    if (riding) {
      this.pulleySoundTimer = 0.18;
      if (this.medkitState.active) {
        this.cancelMedkitUse(false);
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
    gameState.setHp(this.hp, true);
    this.stamina = this.maxStamina;
    this.staminaExhausted = false;
    this.oxygenRemaining = gameState.getMaxOxygenSec();
    this.suffocateWarnTimer = 0;
    this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);
  }

  _configureHandMesh(kind, mesh) {
    if (!mesh) return;
    if (kind === 'pickaxe' || kind === 'hammer') {
      mesh.scale.setScalar(0.84);
      mesh.rotation.set(Math.PI * 0.56, 0.08, -0.08);
      mesh.position.set(0, -0.04, 0.02);
    } else if (kind === 'weapon') {
      mesh.scale.setScalar(0.76);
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
    if (this.medkitState.active) return;

    const tool = gameState.state.heldTool;
    let mesh = null;
    let kind = 'none';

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
        mesh = createForgedItemMesh(item);
      }
    } else if (tool === 'ore' && gameState.state.heldOreId) {
      kind = 'ore';
      mesh = createRoughOreNuggetMesh(gameState.state.heldOreId);
    } else if (tool === 'consumable' && gameState.state.heldConsumableId) {
      kind = gameState.state.heldConsumableId;
      mesh = createConsumableMesh(kind);
    }

    if (mesh) {
      this._configureHandMesh(kind, mesh);
    }
    this._currentRightKind = kind;
    this.playerRig.setRightItemMesh(mesh, kind, kind === 'pickaxe');
  }

  refreshLeftHandViewmodel() {
    const st = gameState.state;
    const ex = st.exploration;
    const item = ex.leftHandItem;

    // Never show duplicate unique Oil Lantern when held in right-hand Hotbar
    const rightHoldingLantern =
      gameState.isLanternInHotbar() || (st.heldTool === 'consumable' && st.heldConsumableId === 'lantern');
    if (item === 'lantern' && rightHoldingLantern) {
      this._currentLeftKind = 'none';
      this.playerRig.setLeftItemMesh(null);
      return;
    }

    const shouldHold =
      (item === 'lantern' && ex.hasLantern) ||
      (item === 'glowstick' && ex.glowsticks > 0);

    if (!shouldHold) {
      this._currentLeftKind = 'none';
      this.playerRig.setLeftItemMesh(null);
      return;
    }

    if (item === 'lantern' && ex.hasLantern) {
      const lantern = createOilLanternMesh();
      this._configureHandMesh('lantern', lantern);
      this._currentLeftKind = 'lantern';
      this.playerRig.setLeftItemMesh(lantern);
    } else if (item === 'glowstick' && ex.glowsticks > 0) {
      const stick = createGlowstickMesh();
      this._configureHandMesh('glowstick', stick);
      this._currentLeftKind = 'glowstick';
      this.playerRig.setLeftItemMesh(stick);
    }
  }

  // ============ 8.0s INTERACTIVE MEDKIT HEALING ============
  startMedkitUse(fromHand = true) {
    if (this._isInputBlocked() || this.elevatorRiding || this.medkitState.active) return false;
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

  swapLeftHand() {
    if (this.medkitState.active) return gameState.state.exploration.leftHandItem;
    const next = gameState.cycleLeftHandItem();
    this.refreshViewmodel();
    this.refreshLeftHandViewmodel();
    sound.playLanternClick();
    this.callbacks.onToolChanged?.();
    this.callbacks.onLeftHandChanged?.(next);
    return next;
  }

  useLeftHand() {
    if (this._isInputBlocked() || this.elevatorRiding || this.medkitState.active) return false;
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
        this.callbacks.onToast?.(`${svgIcon('oil')} Đã đổ thêm +3 phút dầu cho Đèn Dầu!`, '#FBBF24');
        return true;
      }
      this.callbacks.onToast?.(res.reason || 'Không thể dùng chai dầu.', '#F87171');
      return false;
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
        this.callbacks.onToast?.(`${svgIcon('oil')} Đã dùng 1 Chai Dầu trong Balo (+3 phút đèn)!`, '#FBBF24');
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
    const safeXZ = this.world.resolveCollision(rawOrigin.x, rawOrigin.z, 0.24, this.position.y - 1.65);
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

    const extraWarn = payload.consumableId === 'lantern' ? ' (nhớ nhặt lại nhé!)' : '';
    this.callbacks.onToast?.(`${svgIcon('target')} Đã ném ${payload.label} ra đất${extraWarn}`, '#FBBF24');
    return true;
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (this._isInputBlocked()) return;
      this.keys[e.code] = true;
      if (e.code === 'KeyE') {
        this.triggerInteract();
      } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
        if (this.medkitState.active) this.cancelMedkitUse(true);
        const slotIdx = Number(e.code.slice(-1)) - 1;
        gameState.selectHotbarSlot(slotIdx);
        sound.playUiSelect();
        this.refreshViewmodel();
        this.refreshLeftHandViewmodel();
        this.callbacks.onToolChanged?.();
      } else if (e.code === 'KeyQ') {
        if (this.medkitState.active) this.cancelMedkitUse(true);
        gameState.cycleHotbarSlot(1);
        sound.playUiSelect();
        this.refreshViewmodel();
        this.refreshLeftHandViewmodel();
        this.callbacks.onToolChanged?.();
      } else if (e.code === 'KeyF') {
        this.swapLeftHand();
      } else if (e.code === 'KeyG') {
        this.useActiveItem();
      } else if (e.code === 'KeyX') {
        this.throwHeldItem();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.callbacks.onSprintChanged?.(!this.staminaExhausted && this.stamina > 0);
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
        else if (e.button === 2) this.useActiveItem();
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

      const startJoy = (e) => {
        if (this._isInputBlocked()) return;
        e.preventDefault();
        e.stopPropagation();
        sound.init();
        if (this.joyTouchId === null && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          this.joyTouchId = t.identifier;
          const rect = joyBase.getBoundingClientRect();
          this.joyOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          updateJoy(t.clientX, t.clientY);
        }
      };

      const moveJoy = (e) => {
        if (this._isInputBlocked()) return;
        e.preventDefault();
        e.stopPropagation();
        for (const t of e.changedTouches) {
          if (t.identifier === this.joyTouchId) {
            updateJoy(t.clientX, t.clientY);
          }
        }
      };

      const endJoy = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === this.joyTouchId) {
            this.joyTouchId = null;
            this.joyInput.x = 0;
            this.joyInput.y = 0;
            joyKnob.style.transform = 'translate(0px, 0px)';
          }
        }
      };

      joyZone.addEventListener('touchstart', startJoy, { passive: false });
      joyZone.addEventListener('touchmove', moveJoy, { passive: false });
      joyZone.addEventListener('touchend', endJoy);
      joyZone.addEventListener('touchcancel', endJoy);

      joyBase.addEventListener('touchstart', startJoy, { passive: false });
      joyBase.addEventListener('touchmove', moveJoy, { passive: false });
      joyBase.addEventListener('touchend', endJoy);
      joyBase.addEventListener('touchcancel', endJoy);
    }

    if (lookZone) {
      lookZone.addEventListener(
        'touchstart',
        (e) => {
          if (this._isInputBlocked()) return;
          e.preventDefault();
          sound.init();
          if (this.lookTouchId === null && e.changedTouches.length > 0) {
            const t = e.changedTouches[0];
            this.lookTouchId = t.identifier;
            this.lastLook = { x: t.clientX, y: t.clientY };
          }
        },
        { passive: false }
      );

      lookZone.addEventListener(
        'touchmove',
        (e) => {
          if (this._isInputBlocked()) return;
          e.preventDefault();
          const sens = 0.0046 * (gameState.state.settings.sensitivity || 1);
          for (const t of e.changedTouches) {
            if (t.identifier === this.lookTouchId) {
              const dx = t.clientX - this.lastLook.x;
              const dy = t.clientY - this.lastLook.y;
              this.lastLook = { x: t.clientX, y: t.clientY };
              this.yaw -= dx * sens;
              this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.35, 1.35);
            }
          }
        },
        { passive: false }
      );

      const endLook = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === this.lookTouchId) {
            this.lookTouchId = null;
          }
        }
      };
      lookZone.addEventListener('touchend', endLook);
      lookZone.addEventListener('touchcancel', endLook);
    }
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

    if (this.medkitState.active) return;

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
    if (this.mainMenuActive) {
      this.playerRig.root.visible = false;
      return;
    }

    this.bodycamTimer += dt;
    this.playerRig.root.visible = !this.cutsceneHidden;

    // 1. Movement input (slows to 0.55x while actively bandaging with Medkit)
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

    const wantsSprint = !this.medkitState.active && (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.sprinting);
    const len = Math.hypot(moveForward, moveRight);
    let moving = false;
    let strafeNorm = 0;
    const isActuallySprinting = wantsSprint && len > 0.05 && !this.staminaExhausted && this.stamina > 0;
    this.isActuallySprinting = isActuallySprinting;

    if (isActuallySprinting) {
      this.stamina = Math.max(0, this.stamina - 22 * dt);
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

    if (len > 0.05) {
      moving = true;
      const nf = moveForward / Math.max(1, len);
      const nr = moveRight / Math.max(1, len);
      strafeNorm = nr;
      const medkitMul = this.medkitState.active ? 0.55 : 1.0;
      const speed = gameState.getMoveSpeed() * (isActuallySprinting ? 1.48 : 1.0) * medkitMul;

      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const dx = (-sin * nf + cos * nr) * speed * dt;
      const dz = (-cos * nf - sin * nr) * speed * dt;

      if (this.elevatorRiding) {
        this.position.x = THREE.MathUtils.clamp(this.position.x + dx, -1.16, 1.16);
        this.position.z = THREE.MathUtils.clamp(this.position.z + dz, 16.65, 19.05);
      } else {
        const resolved = this.world.resolveCollision(this.position.x + dx, this.position.z + dz, 0.42, this.position.y - 1.65);
        this.position.x = resolved.x;
        this.position.z = resolved.z;
      }

      this.bobPhase += dt * (isActuallySprinting ? 11.4 : 7.8) * medkitMul;
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        const surface = this.position.z >= 6.55 ? 'cave' : 'wood';
        sound.playFootstep(surface);
        this.stepTimer = (isActuallySprinting ? 0.29 : 0.42) / medkitMul;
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

    // Smoothly follow sloped cave ground height
    const targetEyeY = (this.elevatorRiding ? 0 : this.world.getGroundY(this.position.x, this.position.z)) + 1.65;
    const stepRate = targetEyeY > this.position.y ? 14 : 11;
    this.position.y = THREE.MathUtils.lerp(this.position.y, targetEyeY, Math.min(1, dt * stepRate));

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

    // 3. Cave Minimap Fog-of-War, Hazards, Gradual Medkit Healing & Lantern Fuel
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

    if (inMine && !this.elevatorRiding) {
      const lanternLit = ex.hasLantern && ex.leftHandItem === 'lantern' && ex.lanternFuelSec > 0;
      const revealRadius = lanternLit ? 6.4 : ex.leftHandItem === 'glowstick' && ex.glowsticks > 0 ? 5.2 : 4.2;
      if (this.position.z >= 19.6) {
        this.world.revealAroundPlayer(this.position.x, this.position.z, revealRadius);
      }

      // Lava hazard check on Tier 5 (-35 HP per hit, collapse if <= 0)
      if (this.lavaCooldown <= 0 && this.world.isPlayerTouchingLava(this.position.x, this.position.z, this.position.y - 1.65)) {
        this.lavaCooldown = 1.8;
        this.hp = Math.max(0, this.hp - 35);
        this.pendingHeal = 0;
        if (this.medkitState.active) this.cancelMedkitUse(false);
        gameState.setHp(this.hp, true);
        sound.playLavaBurn();
        window.AndroidBridge?.vibrate?.(120, 240);
        if (this.hp <= 0) {
          this.callbacks.onPlayerCollapse?.('lava');
        } else {
          this.position.set(0, 1.65, 20.6);
          this.yaw = Math.PI;
          this.callbacks.onLavaBurn?.(this.hp);
        }
      }

      // Oil Lantern burn timer when actively held & lit (in either hand)
      const rightLanternHolding =
        gameState.state.heldTool === 'consumable' &&
        gameState.state.heldConsumableId === 'lantern' &&
        ex.lanternFuelSec > 0;
      if ((lanternLit || rightLanternHolding) && !this.modalOpen) {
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
      }

      // Oxygen countdown on Tiers 2..5 (Tier 1 has clean natural air)
      if (activeTier >= 2 && this.position.z >= 19.4 && !this.modalOpen) {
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
          this.suffocateWarnTimer -= dt;
          if (this.suffocateWarnTimer <= 0) {
            this.suffocateWarnTimer = 1.25;
            sound.playOxygenWarn();
            this.callbacks.onLowOxygenWarn?.(0, maxO2);
          }
          if (this.hp <= 0) {
            this.callbacks.onSuffocate?.();
          }
        }
      } else if (activeTier === 1) {
        this.oxygenRemaining = gameState.getMaxOxygenSec();
      }
    } else if (!inMine) {
      // Workshop refills Oxygen only — HP NEVER recovers passively
      this.oxygenRemaining = gameState.getMaxOxygenSec();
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
    const rightLanternLit =
      !this.medkitState.active &&
      gameState.state.heldTool === 'consumable' &&
      gameState.state.heldConsumableId === 'lantern' &&
      ex.lanternFuelSec > 0;
    const rightGlowstick =
      !this.medkitState.active &&
      gameState.state.heldTool === 'consumable' &&
      gameState.state.heldConsumableId === 'glowstick';

    if ((ex.leftHandItem === 'lantern' && ex.hasLantern && ex.lanternFuelSec > 0 && inMine) || (rightLanternLit && inMine)) {
      const flicker = 1.0 + Math.sin(nowSec * 14) * 0.06 + Math.cos(nowSec * 23) * 0.04;
      this.leftHandLight.color.set('#FFB35C');
      this.leftHandLight.distance = 20;
      this.leftHandLight.intensity = 10.5 * flicker;
    } else if ((ex.leftHandItem === 'lantern' && ex.hasLantern && ex.lanternFuelSec > 0 && !inMine) || (rightLanternLit && !inMine)) {
      this.leftHandLight.color.set('#FFB35C');
      this.leftHandLight.distance = 10;
      this.leftHandLight.intensity = 2.4;
    } else if ((ex.leftHandItem === 'glowstick' && ex.glowsticks > 0) || rightGlowstick) {
      this.leftHandLight.color.set('#22D3EE');
      this.leftHandLight.distance = 8;
      this.leftHandLight.intensity = inMine ? 3.8 : 1.4;
    } else {
      this.leftHandLight.intensity = 0;
    }

    // Update lantern core brightness visually in whichever Kopi hand holds it
    this.playerRig.root.traverse((o) => {
      if (o.isMesh && o.userData.isLanternFlame) {
        const lit = ex.lanternFuelSec > 0;
        o.material.emissiveIntensity = lit ? 1.5 : 0;
        o.material.color.set(lit ? '#FEF08A' : '#475569');
      }
      if (o.isMesh && o.userData.isLanternCore) {
        o.visible = ex.lanternFuelSec > 0;
      }
    });

    // 4. Drive Kopi Miner 3D Body Pose + Chest-Mounted Bodycam POV
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
    }

    const feetY = this.position.y - 1.65;
    this.playerRig.root.position.set(this.position.x, feetY, this.position.z);
    // Kopi Miner faces +Z; FPS yaw=0 faces -Z
    this.playerRig.root.rotation.y = this.yaw + Math.PI;

    let animName = this._currentRightKind !== 'none' ? 'hold' : 'idle';
    let swingNorm = null;
    if (this.medkitState.active) {
      animName = 'medkit';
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
      swingNorm,
      medkitElapsed: this.medkitState.elapsed,
    });
    applyFirstPersonLookPitch(
      targetPose,
      this.pitch,
      this._currentRightKind !== 'none',
      this._currentLeftKind !== 'none',
      this.medkitState.active
    );
    dampPose(this.pose, targetPose, this.medkitState.active || this.swingTimer > 0 ? 22 : 13, dt);
    this.playerRig.applyPose(this.pose);

    // Chest/Collarbone Bodycam POV transform with subtle lens inertia, jolt & roll tilt
    const yawDiff = Math.atan2(Math.sin(this.yaw - this.prevYaw), Math.cos(this.yaw - this.prevYaw));
    const yawVel = dt > 0.0005 ? yawDiff / dt : 0;
    this.prevYaw = this.yaw;

    const camSmooth = Math.min(1, dt * 32);
    const camYawErr = Math.atan2(Math.sin(this.yaw - this.camYaw), Math.cos(this.yaw - this.camYaw));
    this.camYaw += camYawErr * camSmooth;
    this.camPitch = THREE.MathUtils.lerp(this.camPitch, this.pitch, camSmooth);

    const stepJoltY = moving
      ? Math.sin(this.bobPhase) * (isActuallySprinting ? 0.046 : 0.026) + Math.abs(Math.cos(this.bobPhase * 0.5)) * 0.012
      : Math.sin(nowSec * 1.9) * 0.006;
    const stepRoll = moving ? Math.cos(this.bobPhase * 0.5) * (isActuallySprinting ? 0.024 : 0.012) : 0;
    const rideShake = this.elevatorRiding ? Math.sin(nowSec * 38) * 0.013 : 0;

    const targetRoll = THREE.MathUtils.clamp(-strafeNorm * 0.022 - yawVel * 0.014 + stepRoll, -0.055, 0.055);
    this.camRoll = THREE.MathUtils.lerp(this.camRoll, targetRoll, Math.min(1, dt * 14));

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const chestSideBias = 0.025; // Slight right-collarbone bodycam offset
    const chestFwdOffset = 0.225;
    const bodycamY = feetY + 1.505 + stepJoltY + rideShake + this.pose.rootY * 0.65;

    this.camera.position.set(
      this.position.x + fwdX * chestFwdOffset + rightX * chestSideBias,
      bodycamY,
      this.position.z + fwdZ * chestFwdOffset + rightZ * chestSideBias
    );
    this.euler.set(this.camPitch, this.camYaw, this.camRoll, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);

    // Subtle wide-angle Bodycam FOV (+8 deg base + +5 deg sprint surge)
    const desiredFov = THREE.MathUtils.clamp(this.baseFov + 8 + (isActuallySprinting ? 5 : 0), 68, 102);
    if (Math.abs(this.camera.fov - desiredFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, desiredFov, Math.min(1, dt * 9));
      this.camera.updateProjectionMatrix();
    }

    // Position dynamic light slightly in front/left of chest in world space
    if (this.leftHandLight.intensity > 0) {
      const sideSign = this._currentLeftKind !== 'none' ? -0.34 : 0.34;
      this.leftHandLight.position.set(
        this.position.x + fwdX * 0.45 + rightX * sideSign,
        feetY + 1.32,
        this.position.z + fwdZ * 0.45 + rightZ * sideSign
      );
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
