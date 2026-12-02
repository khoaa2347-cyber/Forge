import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { createForgedItemMesh, createHammerMesh, createPickaxeMesh } from './meshes.js';
import { gameState } from './state.js';

export class FPSController {
  constructor(camera, domElement, world, callbacks) {
    this.camera = camera;
    this.domElement = domElement;
    this.world = world;
    this.callbacks = callbacks;

    this.position = new THREE.Vector3(0, 1.65, 2.2);
    this.yaw = 0; // 0 looks toward -Z (Forge)
    this.pitch = -0.05;
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');

    // Input state
    this.keys = {};
    this.joyInput = { x: 0, y: 0 }; // -1..1
    this.sprinting = false;
    this.modalOpen = false;

    // Touch tracking
    this.joyTouchId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.lookTouchId = null;
    this.lastLook = { x: 0, y: 0 };

    // Viewmodel in camera space
    this.viewmodelRoot = new THREE.Group();
    this.camera.add(this.viewmodelRoot);
    this.toolNode = new THREE.Group();
    this.viewmodelRoot.add(this.toolNode);
    this.baseHandPos = new THREE.Vector3(0.46, -0.45, -0.58);
    this.toolNode.position.copy(this.baseHandPos);

    this.swingTimer = 0;
    this.swingDuration = 0.28;
    this.swingCooldown = 0;
    this.bobPhase = 0;
    this.stepTimer = 0;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 4.2;
    this.currentTarget = null;

    this.refreshViewmodel();
    this._bindEvents();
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

  refreshViewmodel() {
    while (this.toolNode.children.length > 0) {
      this.toolNode.remove(this.toolNode.children[0]);
    }
    const tool = gameState.state.heldTool;
    let mesh = null;
    if (tool === 'hammer') {
      mesh = createHammerMesh();
      mesh.rotation.set(0.35, -0.35, 0.25);
    } else if (tool === 'weapon' && gameState.state.equippedItemId) {
      const item = gameState.state.inventory.find((i) => i.id === gameState.state.equippedItemId);
      if (item) {
        mesh = createForgedItemMesh(item);
        mesh.scale.setScalar(0.85);
        mesh.rotation.set(0.35, -0.25, 0.2);
      }
    }
    if (!mesh) {
      mesh = createPickaxeMesh();
      mesh.rotation.set(0.35, -0.3, 0.22);
    }
    this.toolNode.add(mesh);
  }

  _bindEvents() {
    // PC Keyboard
    window.addEventListener('keydown', (e) => {
      if (this.modalOpen) return;
      this.keys[e.code] = true;
      if (e.code === 'KeyE') {
        this.triggerInteract();
      } else if (e.code === 'KeyQ') {
        gameState.cycleHeldTool();
        this.refreshViewmodel();
        this.callbacks.onToolChanged?.();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    // PC Pointer Lock & Mouse Look
    this.domElement.addEventListener('click', () => {
      if (this.modalOpen) return;
      sound.init();
      // Only request pointer lock on non-touch desktop interactions
      if (window.matchMedia('(pointer: fine)').matches && !document.pointerLockElement) {
        this.domElement.requestPointerLock?.();
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this.modalOpen) return;
      if (document.pointerLockElement === this.domElement) {
        const sens = 0.0022 * (gameState.state.settings.sensitivity || 1);
        this.yaw -= e.movementX * sens;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -1.35, 1.35);
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (this.modalOpen) return;
      if (e.button === 0 && document.pointerLockElement === this.domElement) {
        this.triggerPrimaryAction();
      }
    });

    // Mobile Touch Look (right side of screen outside buttons)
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

      joyZone.addEventListener(
        'touchstart',
        (e) => {
          if (this.modalOpen) return;
          e.preventDefault();
          sound.init();
          if (this.joyTouchId === null && e.changedTouches.length > 0) {
            const t = e.changedTouches[0];
            this.joyTouchId = t.identifier;
            const rect = joyBase.getBoundingClientRect();
            this.joyOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
            updateJoy(t.clientX, t.clientY);
          }
        },
        { passive: false }
      );

      joyZone.addEventListener(
        'touchmove',
        (e) => {
          if (this.modalOpen) return;
          e.preventDefault();
          for (const t of e.changedTouches) {
            if (t.identifier === this.joyTouchId) {
              updateJoy(t.clientX, t.clientY);
            }
          }
        },
        { passive: false }
      );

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
      joyZone.addEventListener('touchend', endJoy);
      joyZone.addEventListener('touchcancel', endJoy);
    }

    if (lookZone) {
      lookZone.addEventListener(
        'touchstart',
        (e) => {
          if (this.modalOpen) return;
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
          if (this.modalOpen) return;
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
    if (this.modalOpen || this.swingCooldown > 0) return;
    sound.init();
    const cooldownSec = gameState.getSwingCooldownMs() / 1000;
    this.swingCooldown = cooldownSec;
    this.swingDuration = Math.min(0.3, cooldownSec * 0.9);
    this.swingTimer = this.swingDuration;

    const isWeapon = gameState.state.heldTool === 'weapon' && gameState.state.equippedItemId;
    const hitRock = this.currentTarget?.type === 'rock';

    if (isWeapon) {
      sound.playSwordSlash();
    } else {
      sound.playPickaxeSwing(hitRock);
    }

    // Check raycast target
    if (hitRock) {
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
    if (this.modalOpen) return;
    if (this.currentTarget && this.currentTarget.type === 'interactable') {
      this.callbacks.onInteract?.(this.currentTarget.interactable);
    }
  }

  _resolveCollision(nextX, nextZ) {
    const r = 0.42;
    let x = nextX;
    let z = nextZ;
    for (const c of this.world.colliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        const penLeft = Math.abs(x + r - c.minX);
        const penRight = Math.abs(c.maxX - (x - r));
        const penTop = Math.abs(z + r - c.minZ);
        const penBot = Math.abs(c.maxZ - (z - r));
        const minPen = Math.min(penLeft, penRight, penTop, penBot);
        if (minPen === penLeft) x = c.minX - r;
        else if (minPen === penRight) x = c.maxX + r;
        else if (minPen === penTop) z = c.minZ - r;
        else z = c.maxZ + r;
      }
    }
    return { x, z };
  }

  update(dt) {
    if (this.swingCooldown > 0) this.swingCooldown = Math.max(0, this.swingCooldown - dt);

    // Movement input
    let moveForward = 0;
    let moveRight = 0;
    if (!this.modalOpen) {
      if (this.keys['KeyW'] || this.keys['ArrowUp']) moveForward += 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) moveForward -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) moveRight += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) moveRight -= 1;
      moveForward -= this.joyInput.y;
      moveRight += this.joyInput.x;
    }

    const isSprintKey = this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.sprinting;
    const len = Math.hypot(moveForward, moveRight);
    let moving = false;

    if (len > 0.05) {
      moving = true;
      const nf = moveForward / Math.max(1, len);
      const nr = moveRight / Math.max(1, len);
      const speed = gameState.getMoveSpeed() * (isSprintKey ? 1.48 : 1.0);

      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      // Forward vector in Three.js with yaw=0 looking at -Z is (-sin(yaw), 0, -cos(yaw))
      // Right vector is (cos(yaw), 0, -sin(yaw))
      const dx = (-sin * nf + cos * nr) * speed * dt;
      const dz = (-cos * nf - sin * nr) * speed * dt;

      const resolved = this._resolveCollision(this.position.x + dx, this.position.z + dz);
      this.position.x = resolved.x;
      this.position.z = resolved.z;

      this.bobPhase += dt * (isSprintKey ? 11.4 : 7.8);
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        const surface = this.position.z >= 8.1 ? 'cave' : 'wood';
        sound.playFootstep(surface);
        this.stepTimer = isSprintKey ? 0.29 : 0.42;
      }
    } else {
      this.bobPhase = 0;
      this.stepTimer = Math.min(this.stepTimer, 0.06);
    }

    // Apply camera transform + head-bobbing
    const bobY = moving ? Math.sin(this.bobPhase) * 0.045 : Math.sin(performance.now() * 0.002) * 0.008;
    const bobX = moving ? Math.cos(this.bobPhase * 0.5) * 0.025 : 0;
    this.camera.position.set(this.position.x, this.position.y + bobY, this.position.z);
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.euler);

    // Viewmodel swing & bob animation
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

    // Raycast from center crosshair
    this.raycaster.setFromCamera({ x: 0, y: 0 }, this.camera);
    const hits = this.raycaster.intersectObjects(this.world.scene.children, true);
    let found = null;
    for (const h of hits) {
      if (h.object.isMesh && (h.object.userData.rock || h.object.userData.interactable)) {
        if (h.object.userData.rock && h.object.userData.rock.alive) {
          found = { type: 'rock', rock: h.object.userData.rock, point: h.point, distance: h.distance };
          break;
        }
        if (h.object.userData.interactable) {
          found = { type: 'interactable', interactable: h.object.userData.interactable, distance: h.distance };
          break;
        }
      }
      // Stop raycast on opaque walls/props
      if (h.object.isMesh && !h.object.parent?.isCamera) {
        // Ignore viewmodel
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
    this.callbacks.onTargetChanged?.(found, this.position.z > 10);
  }
}
