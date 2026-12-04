import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { svgIcon } from './icons.js';
import {
  createConsumableMesh,
  createForgedItemMesh,
  createGlowstickMesh,
  createHammerMesh,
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

    // Input state
    this.keys = {};
    this.joyInput = { x: 0, y: 0 }; // -1..1
    this.sprinting = false;
    this.modalOpen = false;
    this.mainMenuActive = false;
    this.elevatorRiding = false;
    this.hudEditing = false;

    // Survival, Vitals & Exploration state
    this.hp = 100;
    this.maxHp = 100;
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

    // Touch tracking
    this.joyTouchId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.lookTouchId = null;
    this.lastLook = { x: 0, y: 0 };

    // Right-hand Viewmodel in camera space
    this.viewmodelRoot = new THREE.Group();
    this.camera.add(this.viewmodelRoot);
    this.toolNode = new THREE.Group();
    this.viewmodelRoot.add(this.toolNode);
    this.baseHandPos = new THREE.Vector3(0.46, -0.45, -0.58);
    this.toolNode.position.copy(this.baseHandPos);

    // Left-hand Viewmodel (Oil Lantern / Glowstick + dynamic PointLight)
    this.leftHandNode = new THREE.Group();
    this.viewmodelRoot.add(this.leftHandNode);
    this.baseLeftPos = new THREE.Vector3(-0.42, -0.38, -0.54);
    this.leftHandNode.position.copy(this.baseLeftPos);

    this.leftHandLight = new THREE.PointLight('#FFAE52', 0, 18, 1.15);
    this.leftHandLight.position.set(-0.32, -0.1, -0.45);
    this.camera.add(this.leftHandLight);

    this.swingTimer = 0;
    this.swingDuration = 0.28;
    this.swingCooldown = 0;
    this.swingSeq = 0;
    this.bobPhase = 0;
    this.stepTimer = 0;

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

  setMainMenuActive(active) {
    this.mainMenuActive = Boolean(active);
    this.viewmodelRoot.visible = !this.mainMenuActive;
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
    }
  }

  refillOxygen() {
    this.oxygenRemaining = gameState.getMaxOxygenSec();
  }

  resetVitals() {
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.staminaExhausted = false;
    this.oxygenRemaining = gameState.getMaxOxygenSec();
    this.suffocateWarnTimer = 0;
    this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);
  }

  refreshViewmodel() {
    while (this.toolNode.children.length > 0) {
      this.toolNode.remove(this.toolNode.children[0]);
    }
    const tool = gameState.state.heldTool;
    let mesh = null;
    if (tool === 'none') {
      return;
    } else if (tool === 'pickaxe') {
      mesh = createPickaxeMesh();
      mesh.rotation.set(0.35, -0.3, 0.22);
    } else if (tool === 'hammer') {
      mesh = createHammerMesh();
      mesh.rotation.set(0.35, -0.35, 0.25);
    } else if (tool === 'weapon' && gameState.state.equippedItemId) {
      const item = gameState.state.inventory.find((i) => i.id === gameState.state.equippedItemId);
      if (item) {
        mesh = createForgedItemMesh(item);
        mesh.scale.setScalar(0.85);
        mesh.rotation.set(0.35, -0.25, 0.2);
      }
    } else if (tool === 'ore' && gameState.state.heldOreId) {
      mesh = createRoughOreNuggetMesh(gameState.state.heldOreId);
      mesh.scale.setScalar(1.15);
      mesh.rotation.set(0.25, 0.4, -0.15);
    } else if (tool === 'consumable' && gameState.state.heldConsumableId) {
      mesh = createConsumableMesh(gameState.state.heldConsumableId);
      mesh.scale.setScalar(0.95);
      mesh.rotation.set(0.18, -0.2, 0.1);
    }
    if (mesh) {
      this.toolNode.add(mesh);
    }
  }

  refreshLeftHandViewmodel() {
    while (this.leftHandNode.children.length > 0) {
      this.leftHandNode.remove(this.leftHandNode.children[0]);
    }
    const st = gameState.state;
    const ex = st.exploration;
    const item = ex.leftHandItem;

    // Never show duplicate unique Oil Lantern (or duplicate empty glowstick) when it is already held in right-hand Hotbar
    const rightHoldingLantern =
      gameState.isLanternInHotbar() || (st.heldTool === 'consumable' && st.heldConsumableId === 'lantern');
    if (item === 'lantern' && rightHoldingLantern) {
      return;
    }

    const shouldHold =
      (item === 'lantern' && ex.hasLantern) ||
      (item === 'glowstick' && ex.glowsticks > 0);

    if (!shouldHold) {
      this.leftHandLight.intensity = 0;
      return;
    }

    if (item === 'lantern' && ex.hasLantern) {
      const lantern = createOilLanternMesh();
      lantern.scale.setScalar(0.88);
      lantern.rotation.set(0.12, 0.25, -0.08);
      this.leftHandNode.add(lantern);
    } else if (item === 'glowstick' && ex.glowsticks > 0) {
      const stick = createGlowstickMesh();
      stick.scale.setScalar(0.95);
      stick.rotation.set(0.55, 0.15, 0.2);
      this.leftHandNode.add(stick);
    }
  }

  swapLeftHand() {
    const next = gameState.cycleLeftHandItem();
    this.refreshViewmodel();
    this.refreshLeftHandViewmodel();
    sound.playLanternClick();
    this.callbacks.onToolChanged?.();
    this.callbacks.onLeftHandChanged?.(next);
    return next;
  }

  useLeftHand() {
    if (this._isInputBlocked() || this.elevatorRiding) return false;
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

    // Check short-range surface for planting vs long-range throwing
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
    const st = gameState.state;
    const ex = st.exploration;

    // 1. Right-hand Oil Bottle -> pour into lantern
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

    // 2. Right-hand Glowstick -> throw/plant glowstick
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

    // 3. Left-hand active Glowstick -> throw/plant
    if (ex.leftHandItem === 'glowstick' && ex.glowsticks > 0) {
      return this.useLeftHand();
    }

    // 4. Oil bottle in bag while lantern is owned -> quick refill!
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

    // 5. Fallback glowstick from bag if available in mine
    if (ex.glowsticks > 0 && this.world.inMine) {
      ex.leftHandItem = 'glowstick';
      return this.useLeftHand();
    }

    if (ex.hasLantern) {
      const rem = Math.ceil(ex.lanternFuelSec || 0);
      const mm = Math.floor(rem / 60);
      const ss = String(rem % 60).padStart(2, '0');
      this.callbacks.onToast?.(`${svgIcon('lantern')} Đèn Dầu còn ${mm}:${ss}. Mua thêm Chai Dầu hoặc Gậy Sáng ở Ông Chủ Nợ!`, '#38BDF8');
      return false;
    }

    this.callbacks.onToast?.(`${svgIcon('bag')} Chưa có vật phẩm tiêu hao (Chai Dầu / Gậy Sáng)!`, '#94A3B8');
    return false;
  }

  throwHeldItem() {
    if (this._isInputBlocked() || this.elevatorRiding) return false;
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
        const slotIdx = Number(e.code.slice(-1)) - 1;
        gameState.selectHotbarSlot(slotIdx);
        sound.playUiSelect();
        this.refreshViewmodel();
        this.refreshLeftHandViewmodel();
        this.callbacks.onToolChanged?.();
      } else if (e.code === 'KeyQ') {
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

      // Bind directly on joyBase too so relocating joystick anywhere on screen still works cleanly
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
    this.swingDuration = Math.min(0.3, cooldownSec * 0.9);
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
    if (this._isInputBlocked()) return;
    if (this.currentTarget && this.currentTarget.type === 'interactable') {
      this.callbacks.onInteract?.(this.currentTarget.interactable);
    }
  }

  update(dt) {
    if (this.swingCooldown > 0) this.swingCooldown = Math.max(0, this.swingCooldown - dt);
    if (this.lavaCooldown > 0) this.lavaCooldown = Math.max(0, this.lavaCooldown - dt);
    if (this.mainMenuActive) return;

    // 1. Movement input (stays unlocked during elevator transit so player walks freely inside cabin!)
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

    const wantsSprint = this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.sprinting;
    const len = Math.hypot(moveForward, moveRight);
    let moving = false;
    const isActuallySprinting = wantsSprint && len > 0.05 && !this.staminaExhausted && this.stamina > 0;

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
      const speed = gameState.getMoveSpeed() * (isActuallySprinting ? 1.48 : 1.0);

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

      this.bobPhase += dt * (isActuallySprinting ? 11.4 : 7.8);
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        const surface = this.position.z >= 6.55 ? 'cave' : 'wood';
        sound.playFootstep(surface);
        this.stepTimer = isActuallySprinting ? 0.29 : 0.42;
      }
    } else {
      this.bobPhase = 0;
      this.stepTimer = Math.min(this.stepTimer, 0.06);
    }

    if (this.elevatorRiding) {
      this.pulleySoundTimer -= dt;
      if (this.pulleySoundTimer <= 0) {
        this.pulleySoundTimer = 0.46;
        sound.playElevatorPulleyTick();
      }
    }

    // Smoothly follow sloped cave ground height (steps up/down 0.8m ledges fluidly)
    const targetEyeY = (this.elevatorRiding ? 0 : this.world.getGroundY(this.position.x, this.position.z)) + 1.65;
    const stepRate = targetEyeY > this.position.y ? 14 : 11;
    this.position.y = THREE.MathUtils.lerp(this.position.y, targetEyeY, Math.min(1, dt * stepRate));

    // 2. Non-blocking Elevator Cabin Entry (never auto-pops 2D modal; keeps entry door open until ride starts)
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

    // 3. Cave Minimap Fog-of-War, Lava Burn, Oxygen & Left-hand Oil Lantern fuel
    const ex = gameState.state.exploration;
    const inMine = this.world.inMine;
    const activeTier = this.world.activeTier;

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

      // Oxygen countdown on Tiers 2..5 (Tier 1 has clean natural air -> 100%)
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
      this.oxygenRemaining = gameState.getMaxOxygenSec();
      this.hp = Math.min(this.maxHp, this.hp + 14 * dt);
    }

    this.callbacks.onVitalsChanged?.(this.hp, this.maxHp, this.stamina, this.maxStamina, this.staminaExhausted);

    // Update Hand dynamic PointLight (Lantern flicker in left OR right hand, or Glowstick glow)
    const nowSec = performance.now() * 0.001;
    const rightLanternLit =
      gameState.state.heldTool === 'consumable' &&
      gameState.state.heldConsumableId === 'lantern' &&
      ex.lanternFuelSec > 0;
    const rightGlowstick =
      gameState.state.heldTool === 'consumable' && gameState.state.heldConsumableId === 'glowstick';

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

    // Update lantern core brightness visually in whichever hand holds it when fuel empties
    this.viewmodelRoot.traverse((o) => {
      if (o.isMesh && o.userData.isLanternFlame) {
        const lit = ex.lanternFuelSec > 0;
        o.material.emissiveIntensity = lit ? 1.5 : 0;
        o.material.color.set(lit ? '#FEF08A' : '#475569');
      }
      if (o.isMesh && o.userData.isLanternCore) {
        o.visible = ex.lanternFuelSec > 0;
      }
    });

    // 4. Apply camera transform + head-bobbing + elevator vibration
    const rideShake = this.elevatorRiding ? Math.sin(nowSec * 38) * 0.014 : 0;
    const bobY = moving ? Math.sin(this.bobPhase) * 0.045 : Math.sin(nowSec * 2.0) * 0.008;
    const bobX = moving ? Math.cos(this.bobPhase * 0.5) * 0.025 : 0;
    this.camera.position.set(this.position.x, this.position.y + bobY + rideShake, this.position.z);
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);

    // Right-hand Viewmodel swing & bob
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const prog = 1 - this.swingTimer / this.swingDuration;
      const swingCurve = Math.sin(prog * Math.PI);
      this.toolNode.position.set(
        this.baseHandPos.x - swingCurve * 0.14,
        this.baseHandPos.y - swingCurve * 0.16,
        this.baseHandPos.z - swingCurve * 0.18
      );
      this.toolNode.rotation.set(-swingCurve * 1.15, swingCurve * 0.35, swingCurve * 0.4);
    } else {
      this.toolNode.position.set(
        this.baseHandPos.x + bobX * 0.7,
        this.baseHandPos.y + Math.abs(bobY) * 0.5,
        this.baseHandPos.z
      );
      this.toolNode.rotation.set(0, 0, 0);
    }

    // Left-hand Viewmodel subtle counter-bob
    this.leftHandNode.position.set(
      this.baseLeftPos.x - bobX * 0.55,
      this.baseLeftPos.y + Math.abs(bobY) * 0.45,
      this.baseLeftPos.z
    );

    // 5. Raycast from center crosshair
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

    for (const h of hits) {
      if (!isTreeVisible(h.object)) continue;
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
        let isVM = false;
        let p = h.object;
        while (p) {
          if (p === this.viewmodelRoot) {
            isVM = true;
            break;
          }
          p = p.parent;
        }
        if (!isVM) break;
      }
    }
    this.currentTarget = found;
    this.callbacks.onTargetChanged?.(found, inMine);
  }
}
