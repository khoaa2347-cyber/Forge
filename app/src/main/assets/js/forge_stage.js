import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import {
  buildDesiredOreChunksList,
  createCastingMold3D,
  createDeformableBillet3D,
  createIronTongsMesh,
  createOreChunkPhysicsMesh,
} from './forge_stage_helpers.js';
import { createForgedItemMesh, createHammerMesh, flatMat } from './meshes.js';

function cubicInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function createCheckeredStrawTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const cell = 32;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const dark = ((x / cell + y / cell) & 1) === 0;
      ctx.fillStyle = dark ? '#A16207' : '#EAB308';
      ctx.fillRect(x, y, cell, cell);
      ctx.strokeStyle = dark ? 'rgba(69, 26, 3, 0.35)' : 'rgba(133, 77, 14, 0.3)';
      ctx.lineWidth = 2;
      for (let s = 4; s < cell; s += 8) {
        ctx.beginPath();
        ctx.moveTo(x, y + s);
        ctx.lineTo(x + cell, y + s + 2);
        ctx.stroke();
      }
    }
  }
  ctx.strokeStyle = 'rgba(41, 37, 36, 0.45)';
  ctx.lineWidth = 2;
  for (let k = 0; k <= 256; k += cell) {
    ctx.beginPath();
    ctx.moveTo(k, 0);
    ctx.lineTo(k, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, k);
    ctx.lineTo(256, k);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class ForgeStage3D {
  constructor(scene, camera, world, controller) {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.controller = controller;

    // null | 'bellows' | 'crucible' | 'pour' | 'anvil_shape' | 'grind' | 'armor_hammer' | 'quench' | 'trial'
    this.mode = null;
    this.inForgeSession = false;
    this.savedView = null;

    // Smooth camera tween state
    this.camState = {
      active: false,
      fromPos: new THREE.Vector3(),
      toPos: new THREE.Vector3(),
      fromLook: new THREE.Vector3(),
      toLook: new THREE.Vector3(),
      curLook: new THREE.Vector3(),
      t: 1,
      duration: 0.65,
      shakeMag: 0,
    };

    this.raycaster = new THREE.Raycaster();
    this.fxParticles = [];
    this.sparkGeo = new THREE.BoxGeometry(0.016, 0.016, 0.065);
    this.steamGeo = new THREE.IcosahedronGeometry(0.095, 1);
    this.dropletGeo = new THREE.OctahedronGeometry(0.022, 0);

    // Step 1: Bellows 3D
    this.bellowsState = null;

    // Step 2: Crucible 3D Drop + Smelting
    this.crucibleState = null;

    // Step 3: Molten Pouring 3D
    this.pourState = null;

    // Step 4: Raycasted Anvil Shaping 3D
    this.anvilShapeState = null;

    // Step 5A: Grindstone state
    this.grindGroup = null;
    this.grindWeaponHolder = null;
    this.grindBladeMats = [];
    this.grindLight = null;
    this.grindInContact = false;
    this.grindPerf = 0;
    this.grindContactLift = 0.12;
    this.grindSparks = [];

    // Step 5B: Armor hammer state
    this.armorHammerState = null;

    // Step 6: Quench Barrel 3D
    this.quenchState = null;

    // Step 6B: Trial cutscene
    this.trialState = null;

    // In-World 3D Enhancement Anvil (+1..+10)
    this.enhanceState = null;

    this._buildPermanentGrindStation();
  }

  isActive() {
    return this.inForgeSession || this.mode !== null;
  }

  isLockedCutscene() {
    return this.mode === 'trial';
  }

  _buildPermanentGrindStation() {
    const g = new THREE.Group();
    const m = new THREE.Matrix4().fromArray([
      0.814, 0, 0.581, 0,
      0, 1, 0, 0,
      -0.581, 0, 0.814, 0,
      1.62, 0, -0.35, 1,
    ]);
    m.decompose(g.position, g.quaternion, g.scale);

    this.grindWeaponHolder = new THREE.Group();
    this.grindWeaponHolder.position.set(0, 1.195, 0.01);

    this.grindLight = new THREE.PointLight('#FBBF24', 0, 5.5, 1.2);
    this.grindLight.position.set(0, 1.22, 0.14);

    g.add(this.grindWeaponHolder, this.grindLight);
    this.scene.add(g);
    this.grindGroup = g;
  }

  _saveCameraAndVM() {
    if (!this.savedView) {
      this.savedView = {
        pos: this.controller.position.clone(),
        yaw: this.controller.yaw,
        pitch: this.controller.pitch,
      };
      // Seed currentLook from current camera forward vector so first tween glides seamlessly
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.camState.curLook.copy(this.camera.position).addScaledVector(fwd, 2.5);
    }
    this.controller.viewmodelRoot.visible = false;
    this.controller.setCutsceneHide?.(true);
  }

  _restoreCameraAndVM() {
    if (this.savedView) {
      this.controller.position.copy(this.savedView.pos);
      this.controller.yaw = this.savedView.yaw;
      this.controller.pitch = this.savedView.pitch;
      this.savedView = null;
    }
    this.controller.viewmodelRoot.visible = true;
    this.controller.setCutsceneHide?.(false);
    this.controller.refreshViewmodel();
  }

  _tweenCameraTo(toPos, toLook, duration = 0.65) {
    this.camState.fromPos.copy(this.camera.position);
    this.camState.toPos.copy(toPos);
    this.camState.fromLook.copy(this.camState.curLook);
    this.camState.toLook.copy(toLook);
    this.camState.t = 0;
    this.camState.duration = Math.max(0.05, duration);
    this.camState.active = true;
  }

  _updateCameraTween(dt) {
    const cs = this.camState;
    if (cs.active) {
      cs.t = Math.min(1, cs.t + dt / cs.duration);
      const e = cubicInOut(cs.t);
      this.camera.position.lerpVectors(cs.fromPos, cs.toPos, e);
      cs.curLook.lerpVectors(cs.fromLook, cs.toLook, e);
      if (cs.t >= 1) cs.active = false;
    } else if (this.isActive()) {
      this.camera.position.copy(cs.toPos);
      cs.curLook.copy(cs.toLook);
    }

    if (cs.shakeMag > 0.0005) {
      const s = cs.shakeMag;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      cs.shakeMag *= Math.max(0, 1 - dt * 14);
    } else {
      cs.shakeMag = 0;
    }

    if (this.isActive()) {
      this.camera.lookAt(cs.curLook);
    }
  }

  startForgeSession() {
    this._saveCameraAndVM();
    this.inForgeSession = true;
  }

  endForgeSession(restoreCamera = true) {
    this._clearStep1Bellows();
    this._clearStep2Crucible(true);
    this._clearStep3Pour(true);
    this._clearStep4Anvil();
    this.exitGrindView(true);
    this.exitArmorHammerView(true);
    this._clearStep6Quench();
    this._clearTrial();
    this.exitEnhanceView(true);
    this._clearFxParticles();

    this.world.suppressIdleBellows = false;
    this.world.suppressIdleGrindSparks = false;
    this.world.suppressIdleBarrelSteam = false;
    this.world.forgeHeatOverride = null;
    this.world.setRestingHammerVisible(true);
    this.world.setAnvilStaticBarVisible?.(true);
    this.world.setCrucibleStaticContentsVisible(true);
    this._restoreCruciblePot();

    this.mode = null;
    this.inForgeSession = false;
    this.camState.active = false;
    this.camState.shakeMag = 0;
    if (restoreCamera) {
      this._restoreCameraAndVM();
    }
  }

  _restoreCruciblePot() {
    const pot = this.world?.forgeRefs?.cruciblePot;
    if (!pot) return;
    const baseParent = pot.userData.baseParent;
    if (baseParent && pot.parent !== baseParent) {
      baseParent.add(pot);
    }
    if (pot.userData.basePos) pot.position.copy(pot.userData.basePos);
    if (pot.userData.baseQuat) pot.quaternion.copy(pot.userData.baseQuat);
    if (pot.userData.baseScale) pot.scale.copy(pot.userData.baseScale);
  }

  _clearFxParticles() {
    for (const p of this.fxParticles) {
      this.scene.remove(p.mesh);
      if (p.ownGeo) p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.fxParticles = [];
  }

  _spawnFxParticle(geo, colorHex, pos, vel, opts = {}) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: opts.opacity ?? 0.95,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !opts.transparentNoDepth,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    if (opts.scale) mesh.scale.setScalar(opts.scale);
    if (opts.orientToVel) mesh.lookAt(pos.clone().add(vel));
    this.scene.add(mesh);
    this.fxParticles.push({
      mesh,
      vel: vel.clone(),
      gravity: opts.gravity ?? 9.5,
      growRate: opts.growRate ?? 0,
      baseScale: opts.scale ?? 1,
      baseOpacity: opts.opacity ?? 0.95,
      orientToVel: Boolean(opts.orientToVel),
      ownGeo: Boolean(opts.ownGeo),
      life: 0,
      maxLife: opts.maxLife ?? 0.4,
    });
  }

  _updateFxParticles(dt) {
    for (let i = this.fxParticles.length - 1; i >= 0; i--) {
      const p = this.fxParticles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        if (p.ownGeo) p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.fxParticles.splice(i, 1);
        continue;
      }
      const prog = p.life / p.maxLife;
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.growRate !== 0) {
        p.mesh.scale.setScalar(Math.max(0.04, p.baseScale + prog * p.growRate));
      } else {
        p.mesh.scale.setScalar(Math.max(0.05, p.baseScale * (1 - prog * 0.7)));
      }
      p.mesh.material.opacity = p.baseOpacity * (1 - prog);
      if (p.orientToVel) {
        p.mesh.lookAt(p.mesh.position.clone().add(p.vel));
      }
    }
  }

  // ============================================================================
  // STEP 1: IN-WORLD 3D BELLOWS SWIPE (RAYCAST HANDLE + ACCORDION COMPRESSION)
  // ============================================================================
  enterStep1Bellows({ onSwipeStroke, onMissTap } = {}) {
    this.startForgeSession();
    this._clearStep1Bellows();
    this.mode = 'bellows';
    this.world.suppressIdleBellows = true;
    this.world.forgeHeatOverride = 0.22;

    const bellowsNode = this.world?.forgeRefs?.bellowsNode;
    const bellowsTop = this.world?.forgeRefs?.bellowsTop;
    const hitTargets = [];

    // World anchor fallback matches GLB node 152 inside BlazingForgeHearth (0, 0, -2.20)
    const bWorld = new THREE.Vector3(-1.32, 1.15, -2.35);
    if (bellowsNode) {
      bellowsNode.updateMatrixWorld(true);
      bellowsNode.getWorldPosition(bWorld);
      bWorld.y += 0.16;
    }

    // Generous invisible touch-grip collider covering both bellows body and tall pump lever handle
    const hitBox = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.68, 1.35, 12),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitBox.position.copy(bWorld).add(new THREE.Vector3(0, 0.2, 0));
    this.scene.add(hitBox);
    hitTargets.push(hitBox);

    if (bellowsNode) {
      bellowsNode.traverse((o) => {
        if (o.isMesh) hitTargets.push(o);
      });
    }

    // Prominent 3D Wooden & Glowing Brass Bellows Pump Handle + Animated Swipe Chevrons
    const handleCue = new THREE.Group();
    const brassMat = flatMat('#FBBF24', {
      emissive: '#F59E0B',
      emissiveIntensity: 0.9,
      metalness: 0.85,
      roughness: 0.22,
    });
    const oakMat = flatMat('#92400E', { roughness: 0.65, metalness: 0.12 });

    // Glowing brass trim plate framing bellows top board so accordion motion pops against brick wall
    const trimRim = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.032, 0.58), brassMat);
    trimRim.position.set(0, 0.015, 0);

    // Tall sturdy pump lever shaft + horizontal T-handle grip bar
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.42, 10), oakMat);
    shaft.position.set(0, 0.22, 0.06);
    shaft.rotation.x = 0.18;

    const gripBar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.46, 12), brassMat);
    gripBar.rotation.z = Math.PI / 2;
    gripBar.position.set(0, 0.42, 0.1);

    const knobL = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), oakMat);
    knobL.position.set(-0.24, 0.42, 0.1);
    const knobR = knobL.clone();
    knobR.position.x = 0.24;

    const ringMat = new THREE.MeshBasicMaterial({
      color: '#FDE047',
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    const gripRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 8, 28), ringMat);
    gripRing.rotation.x = Math.PI / 2;
    gripRing.position.set(0, 0.42, 0.1);

    // Up / Down glowing 3D chevron arrows hovering above & below T-bar handle
    const arrowGeo = new THREE.ConeGeometry(0.055, 0.11, 4);
    const upArrow = new THREE.Mesh(arrowGeo, ringMat);
    upArrow.position.set(0, 0.58, 0.1);
    const downArrow = new THREE.Mesh(arrowGeo, ringMat);
    downArrow.rotation.z = Math.PI;
    downArrow.position.set(0, 0.26, 0.1);

    handleCue.add(trimRim, shaft, gripBar, knobL, knobR, gripRing, upArrow, downArrow);
    handleCue.traverse((o) => {
      if (o.isMesh) hitTargets.push(o);
    });

    if (bellowsTop) {
      handleCue.position.set(0, 0.025, 0);
      bellowsTop.add(handleCue);
    } else {
      handleCue.position.copy(bWorld).add(new THREE.Vector3(0, 0.18, 0));
      this.scene.add(handleCue);
    }

    // Warm soft key light so wood/leather accordion & brass pump lever stay crisp even at low heat
    const fillLight = new THREE.PointLight('#FDE68A', 2.8, 4.5, 1.3);
    fillLight.position.set(bWorld.x - 0.14, bWorld.y + 0.72, bWorld.z + 0.92);
    this.scene.add(fillLight);

    this.bellowsState = {
      bWorld: bWorld.clone(),
      hitBox,
      hitTargets,
      handleCue,
      fillLight,
      brassMat,
      ringMat,
      upArrow,
      downArrow,
      compression: 0.18, // 0 (expanded up) .. 1 (compressed down)
      dragging: false,
      lastClientY: 0,
      strokeAccDown: 0,
      strokeAccUp: 0,
      hintPulse: 0,
      onSwipeStroke,
      onMissTap,
    };
    this._applyBellowsVisualCompression(0.18);

    // Front-left studio angle: zero occlusion from brick pillar 133, frames Bellows+Handle & Hearth cleanly on both landscape and portrait
    const isPortrait = (this.camera?.aspect || 1.6) < 1.05;
    this._tweenCameraTo(
      isPortrait ? new THREE.Vector3(-1.42, 1.88, -0.05) : new THREE.Vector3(-1.62, 1.72, -0.78),
      isPortrait ? new THREE.Vector3(-0.78, 1.30, -2.28) : new THREE.Vector3(-0.92, 1.28, -2.28),
      0.68
    );
  }

  setBellowsHeat(heatPct) {
    if (this.mode === 'bellows') {
      this.world.forgeHeatOverride = THREE.MathUtils.clamp((heatPct || 0) / 100, 0.08, 1.15);
    }
  }

  _applyBellowsVisualCompression(comp) {
    const refs = this.world?.forgeRefs;
    if (!refs?.bellowsNode) return;
    const c = THREE.MathUtils.clamp(comp, 0, 1);
    refs.bellowsNode.scale.y = refs.bellowsNode.userData.baseScaleY || 1;
    refs.bellowsNode.position.y = refs.bellowsNode.userData.basePosY ?? 0.95;

    if (refs.bellowsBag) {
      const baseSY = refs.bellowsBag.userData.baseScaleY || 1;
      const basePY = refs.bellowsBag.userData.basePosY ?? 0.15;
      const sy = THREE.MathUtils.lerp(1.18, 0.42, c);
      refs.bellowsBag.scale.y = baseSY * sy;
      refs.bellowsBag.position.y = basePY * sy;
    }
    if (refs.bellowsTop) {
      const baseTopY = refs.bellowsTop.userData.basePosY ?? 0.31;
      refs.bellowsTop.position.y = THREE.MathUtils.lerp(baseTopY + 0.06, baseTopY - 0.14, c);
    }
  }

  _spawnBellowsAirAndEmbers(strength = 1) {
    const airOrigin = new THREE.Vector3(-0.92, 0.99, -2.30);
    for (let i = 0; i < 4; i++) {
      this._spawnFxParticle(
        this.sparkGeo,
        i % 2 === 0 ? '#BAE6FD' : '#FEF08A',
        airOrigin.clone().add(new THREE.Vector3(0, (Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.08)),
        new THREE.Vector3(2.4 + Math.random() * 1.4 * strength, (Math.random() - 0.3) * 0.5, (Math.random() - 0.5) * 0.4),
        { gravity: -0.6, maxLife: 0.24, scale: 1.1, additive: true, orientToVel: true }
      );
    }
    const coalPos = new THREE.Vector3(-0.08, 1.12, -2.16);
    for (let i = 0; i < 6; i++) {
      this._spawnFxParticle(
        this.dropletGeo,
        i % 2 === 0 ? '#FEF08A' : '#FB923C',
        coalPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.45, 0, (Math.random() - 0.5) * 0.35)),
        new THREE.Vector3((Math.random() - 0.5) * 1.4, 1.6 + Math.random() * 2.1 * strength, (Math.random() - 0.5) * 1.2),
        { gravity: 2.5, maxLife: 0.48, scale: 0.95, additive: true }
      );
    }
  }

  _clearStep1Bellows() {
    const st = this.bellowsState;
    if (!st) return;
    if (st.hitBox) {
      this.scene.remove(st.hitBox);
      st.hitBox.geometry.dispose();
      st.hitBox.material.dispose();
    }
    if (st.handleCue) {
      st.handleCue.parent?.remove(st.handleCue);
      st.handleCue.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    if (st.fillLight) {
      this.scene.remove(st.fillLight);
    }
    this.world.suppressIdleBellows = false;
    this.bellowsState = null;
  }

  // ============================================================================
  // STEP 2: TOP-DOWN CRUCIBLE DROP PHYSICS + TONGS SMELT ANIMATION
  // ============================================================================
  enterStep2Crucible() {
    this._clearStep1Bellows();
    this._clearStep2Crucible(false);
    this.mode = 'crucible';
    this.world.forgeHeatOverride = 0.72;
    this.world.setCrucibleStaticContentsVisible(false);
    this._restoreCruciblePot();

    const pot = this.world?.forgeRefs?.cruciblePot;
    const contentGroup = new THREE.Group();
    if (pot) {
      pot.add(contentGroup);
    } else {
      contentGroup.position.set(1.37, 0.87, -1.72);
      this.scene.add(contentGroup);
    }

    // Dynamic molten alloy disc hidden until smelting phase
    const moltenMat = new THREE.MeshStandardMaterial({
      color: '#FB923C',
      emissive: '#FF5A1F',
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.7,
    });
    const moltenPool = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.04, 18), moltenMat);
    moltenPool.position.set(0, 0.06, 0);
    moltenPool.visible = false;
    contentGroup.add(moltenPool);

    this.crucibleState = {
      contentGroup,
      moltenPool,
      moltenMat,
      chunks: [], // { oreId, mesh, mat, radius, pos: Vector3, vel: Vector3, settledHits: 0 }
      smelting: false,
      smeltAnim: null,
      tongs: null,
    };

    // High top-down angle looking into empty Crucible Pot framed clearly right of the floating ore dock
    const isPortrait = (this.camera?.aspect || 1.6) < 1.05;
    this._tweenCameraTo(
      isPortrait ? new THREE.Vector3(0.95, 2.32, -0.78) : new THREE.Vector3(0.92, 2.02, -1.00),
      isPortrait ? new THREE.Vector3(1.08, 0.96, -1.72) : new THREE.Vector3(0.92, 0.96, -1.72),
      0.72
    );
  }

  syncCrucibleOres(batches) {
    const st = this.crucibleState;
    if (!st || st.smelting) return;
    const desiredList = buildDesiredOreChunksList(batches, 36);

    // Count occurrences of each oreId in existing chunks vs desired
    const desiredCounts = {};
    for (const id of desiredList) desiredCounts[id] = (desiredCounts[id] || 0) + 1;

    // 1. Remove excess chunks
    const curCounts = {};
    for (let i = st.chunks.length - 1; i >= 0; i--) {
      const ch = st.chunks[i];
      const keepLimit = desiredCounts[ch.oreId] || 0;
      const soFar = curCounts[ch.oreId] || 0;
      if (soFar >= keepLimit) {
        st.contentGroup.remove(ch.mesh);
        ch.mesh.geometry.dispose();
        ch.mat.dispose();
        st.chunks.splice(i, 1);
      } else {
        curCounts[ch.oreId] = soFar + 1;
      }
    }

    // 2. Spawn missing chunks above the pot mouth to drop physically inside!
    let delayIdx = 0;
    for (const [oreId, need] of Object.entries(desiredCounts)) {
      const have = curCounts[oreId] || 0;
      for (let k = have; k < need; k++) {
        const { mesh, mat, radius } = createOreChunkPhysicsMesh(oreId);
        const angle = Math.random() * Math.PI * 2;
        const r = Math.random() * 0.095;
        const dropY = 0.42 + delayIdx * 0.055 + Math.random() * 0.04;
        mesh.position.set(Math.cos(angle) * r, dropY, Math.sin(angle) * r);
        st.contentGroup.add(mesh);

        st.chunks.push({
          oreId,
          mesh,
          mat,
          radius,
          pos: mesh.position,
          vel: new THREE.Vector3((Math.random() - 0.5) * 0.25, -0.35, (Math.random() - 0.5) * 0.25),
          angVel: new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
          clinked: false,
        });
        delayIdx += 1;
      }
    }
  }

  startCrucibleSmeltAnimation(alloy, onComplete) {
    const st = this.crucibleState;
    const pot = this.world?.forgeRefs?.cruciblePot;
    if (!st || !pot) {
      onComplete?.();
      return;
    }
    st.smelting = true;

    // Re-parent pot cleanly into scene for world-space flight into hearth
    pot.updateMatrixWorld(true);
    this.scene.attach(pot);

    const startPos = pot.position.clone();
    // Arc forward cleanly around right brick pillar 134 (z > -1.68) before entering hearth opening!
    const liftPos = new THREE.Vector3(1.06, 1.40, -1.32);
    const hearthHover = new THREE.Vector3(0, 1.42, -1.55);
    const hearthSeat = new THREE.Vector3(0, 1.09, -2.14);

    // Mount 3D Iron Forge Tongs gripping crucible rim
    const tongs = createIronTongsMesh(1.0);
    tongs.setGripSpread(0.08);
    tongs.group.position.set(0, 0.27, 0);
    tongs.group.rotation.y = Math.PI * 0.25;
    pot.add(tongs.group);
    st.tongs = tongs;

    st.moltenMat.color.set(alloy.primaryColor || '#FB923C');
    st.moltenMat.emissive.set(alloy.emissiveColor || '#FF5A1F');

    // Tween camera to frame the hearth & flying pot
    this._tweenCameraTo(
      new THREE.Vector3(0.45, 1.66, -0.18),
      new THREE.Vector3(0.38, 1.14, -1.96),
      0.75
    );

    st.smeltAnim = {
      elapsed: 0,
      duration: 2.15,
      startPos,
      liftPos,
      hearthHover,
      hearthSeat,
      onComplete,
      done: false,
    };
  }

  _clearStep2Crucible(restorePot = true) {
    const st = this.crucibleState;
    if (!st) return;
    if (st.tongs) {
      st.tongs.group.parent?.remove(st.tongs.group);
      st.tongs.group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    for (const ch of st.chunks) {
      st.contentGroup.remove(ch.mesh);
      ch.mesh.geometry.dispose();
      ch.mat.dispose();
    }
    st.contentGroup.parent?.remove(st.contentGroup);
    st.moltenPool?.geometry?.dispose();
    st.moltenMat?.dispose();
    this.crucibleState = null;
    if (restorePot) this._restoreCruciblePot();
  }

  // ============================================================================
  // STEP 3: 3D MOLTEN POURING INTO MOLD (RANDOM GREEN ZONE + OVERFLOW / COOLING)
  // ============================================================================
  enterStep3Pour({ template, alloy, greenMin = 0.42, greenMax = 0.62 } = {}) {
    // Clean up Step 2 chunks while keeping pot + tongs continuity cleanly
    this._clearStep2Crucible(false);
    this._clearStep3Pour(false);
    this.mode = 'pour';
    this.world.setCrucibleStaticContentsVisible(false);
    this.world.forgeHeatOverride = 0.95;

    const pot = this.world?.forgeRefs?.cruciblePot;
    if (pot) {
      this.scene.attach(pot);
      pot.position.set(0, 1.09, -2.14);
      // Rotate Y by PI so GLB spout (-0.23 local X) points toward +X (into the mold!)
      pot.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    }

    // Spawn 3D Mold Pedestal in verified clear floor gap (0.26, 0, -1.10)
    const mold = createCastingMold3D(template?.category || 'weapon', template?.id || 'kiem', alloy || {});
    mold.root.position.set(0.26, 0, -1.10);
    this.scene.add(mold.root);

    // Mount Tongs onto pot + internal molten liquid pool
    const tongs = createIronTongsMesh(1.0);
    tongs.setGripSpread(0.08);
    tongs.group.position.set(0, 0.27, 0);
    tongs.group.rotation.y = Math.PI * 0.2;
    if (pot) pot.add(tongs.group);

    const potLiquidMat = new THREE.MeshStandardMaterial({
      color: alloy?.primaryColor || '#FB923C',
      emissive: alloy?.emissiveColor || '#FF6B1A',
      emissiveIntensity: 1.75,
      roughness: 0.18,
      metalness: 0.72,
    });
    const potLiquid = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.05, 18), potLiquidMat);
    potLiquid.position.set(0, 0.16, 0);
    if (pot) pot.add(potLiquid);

    // Dynamic 3D molten pouring stream mesh (rebuilt smoothly when pouring)
    const streamMat = new THREE.MeshStandardMaterial({
      color: '#FEF08A',
      emissive: alloy?.emissiveColor || '#FF6B1A',
      emissiveIntensity: 1.85,
      roughness: 0.15,
      metalness: 0.55,
      transparent: true,
      opacity: 0.94,
    });
    const streamMesh = new THREE.Mesh(new THREE.BufferGeometry(), streamMat);
    streamMesh.visible = false;
    this.scene.add(streamMesh);

    const pourStartPos = pot ? pot.position.clone() : new THREE.Vector3(0, 1.09, -2.14);
    const pourHoverPos = new THREE.Vector3(-0.14, 1.32, -1.10);

    this.pourState = {
      mold,
      tongs,
      potLiquid,
      potLiquidMat,
      streamMesh,
      streamMat,
      alloy: alloy || {},
      greenMin,
      greenMax,
      tiltNorm: 0,
      curTiltAngle: 0,
      fillNorm: 0,
      coolRatio: 0,
      solidCool: 0,
      isOverflow: false,
      isCoolingDribble: false,
      dragging: false,
      lastClientY: 0,
      carryT: 0,
      carryDuration: 0.85,
      pourStartPos,
      pourHoverPos,
      coolingOutAnim: null,
      splashTimer: 0,
    };

    // Frame side-3/4 view in front of Anvil (z <= -0.54 so anvil/hammer never occludes) with Crucible+Mold right of pour HUD
    const isPortrait = (this.camera?.aspect || 1.6) < 1.05;
    this._tweenCameraTo(
      isPortrait ? new THREE.Vector3(-0.28, 1.66, -0.54) : new THREE.Vector3(-0.36, 1.58, -0.54),
      isPortrait ? new THREE.Vector3(0.02, 1.06, -1.10) : new THREE.Vector3(-0.14, 1.05, -1.10),
      0.78
    );
  }

  updatePourProgress({ tiltNorm = 0, fillNorm = 0, coolRatio = 0, zoneState = 'idle' }) {
    const st = this.pourState;
    if (!st) return;
    st.tiltNorm = THREE.MathUtils.clamp(tiltNorm, 0, 1);
    st.fillNorm = THREE.MathUtils.clamp(fillNorm, 0, 1);
    st.coolRatio = THREE.MathUtils.clamp(coolRatio, 0, 1);
    st.isOverflow = zoneState === 'overflow';
    st.isCoolingDribble = zoneState === 'cool';
  }

  playPourFinishAndCool(onComplete) {
    const st = this.pourState;
    if (!st) {
      onComplete?.();
      return;
    }
    st.streamMesh.visible = false;
    st.coolingOutAnim = {
      elapsed: 0,
      duration: 0.72,
      onComplete,
      done: false,
    };
  }

  _rebuildPourStream(spoutWorld, targetWorld, radius, coolRatio) {
    const st = this.pourState;
    if (!st) return;
    const mid = new THREE.Vector3(
      THREE.MathUtils.lerp(spoutWorld.x, targetWorld.x, 0.55) + 0.04,
      THREE.MathUtils.lerp(spoutWorld.y, targetWorld.y, 0.32),
      THREE.MathUtils.lerp(spoutWorld.z, targetWorld.z, 0.5)
    );
    const curve = new THREE.QuadraticBezierCurve3(spoutWorld, mid, targetWorld);
    const nextGeo = new THREE.TubeGeometry(curve, 12, radius, 7, false);
    st.streamMesh.geometry.dispose();
    st.streamMesh.geometry = nextGeo;
    st.streamMesh.visible = true;

    const hot = new THREE.Color('#FEF08A').lerp(new THREE.Color(st.alloy.primaryColor || '#FB923C'), 0.35);
    const cooled = new THREE.Color('#9A3412');
    const c = hot.lerp(cooled, Math.min(0.85, coolRatio));
    st.streamMat.color.copy(c);
    st.streamMat.emissiveIntensity = Math.max(0.45, 1.9 - coolRatio * 1.15);
  }

  _clearStep3Pour(restorePot = true) {
    const st = this.pourState;
    if (!st) return;
    if (st.mold) {
      this.scene.remove(st.mold.root);
      st.mold.root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    if (st.tongs) {
      st.tongs.group.parent?.remove(st.tongs.group);
      st.tongs.group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    if (st.potLiquid) {
      st.potLiquid.parent?.remove(st.potLiquid);
      st.potLiquid.geometry.dispose();
      st.potLiquidMat.dispose();
    }
    if (st.streamMesh) {
      this.scene.remove(st.streamMesh);
      st.streamMesh.geometry.dispose();
      st.streamMat.dispose();
    }
    this.pourState = null;
    if (restorePot) this._restoreCruciblePot();
  }

  // ============================================================================
  // STEP 4: RAYCASTED 3D ANVIL HAMMERING + BILLET VERTEX DEFORMATION
  // ============================================================================
  enterStep4Anvil({ template, alloy, onBilletHit, onBilletMiss } = {}) {
    this._clearStep3Pour(true);
    this._clearStep4Anvil();
    this.mode = 'anvil_shape';
    this.world.setCrucibleStaticContentsVisible(true);
    this.world.setRestingHammerVisible(false);
    this.world.setAnvilStaticBarVisible?.(false);
    this.world.forgeHeatOverride = 0.65;

    // Anvil flat steel top (node 214 max.y = 1.09)
    const anvilCenter = new THREE.Vector3(0.04, 1.092, -0.35);
    const holder = new THREE.Group();
    holder.position.copy(anvilCenter);
    this.scene.add(holder);

    const billet = createDeformableBillet3D(alloy || {}, template?.category || 'weapon');
    billet.mesh.position.set(0, 0.056, 0);
    holder.add(billet.mesh);

    const hammerPivot = new THREE.Group();
    hammerPivot.position.set(0.32, 0.44, 0.14);
    const hammerMesh = createHammerMesh();
    hammerMesh.scale.setScalar(1.08);
    hammerMesh.position.set(0.04, 0.05, 0);
    hammerMesh.rotation.set(0.08, 0.12, 0.56);
    hammerPivot.add(hammerMesh);
    holder.add(hammerPivot);

    const impactLight = new THREE.PointLight('#FBBF24', 0, 5.2, 1.3);
    impactLight.position.set(0, 0.36, 0.18);
    holder.add(impactLight);

    this.anvilShapeState = {
      holder,
      anvilCenter,
      billet,
      hammerPivot,
      impactLight,
      hitCount: 0,
      maxHits: 8,
      swingAnim: null,
      recoil: 0,
      rings: [],
      onBilletHit,
      onBilletMiss,
    };

    // Smooth camera tween down onto LargeAnvilStation steel face
    this._tweenCameraTo(
      new THREE.Vector3(0.04, 1.96, 0.44),
      new THREE.Vector3(0.04, 1.14, -0.35),
      0.72
    );
  }

  _triggerAnvilBilletStrike(worldHitPoint) {
    const st = this.anvilShapeState;
    if (!st || st.hitCount >= st.maxHits || st.swingAnim) return;

    const localTarget = st.holder.worldToLocal(worldHitPoint.clone());
    const billetLocalHit = st.billet.mesh.worldToLocal(worldHitPoint.clone());

    st.hitCount += 1;
    const hitNum = st.hitCount;

    st.swingAnim = {
      elapsed: 0,
      duration: 0.36,
      impacted: false,
      targetLocal: localTarget,
      billetLocalHit,
      worldHitPoint: worldHitPoint.clone(),
      hitNum,
    };

    // Normalized coords across billet top for stat calculation
    const nx = THREE.MathUtils.clamp((billetLocalHit.x + 0.22) / 0.44, 0.05, 0.95);
    const ny = THREE.MathUtils.clamp((billetLocalHit.z + 0.14) / 0.28, 0.05, 0.95);
    st.onBilletHit?.({ nx, ny, hitCount: hitNum });
  }

  _clearStep4Anvil() {
    const st = this.anvilShapeState;
    if (!st) return;
    for (const rg of st.rings) {
      this.scene.remove(rg.mesh);
      rg.mesh.geometry.dispose();
      rg.mesh.material.dispose();
    }
    this.scene.remove(st.holder);
    st.holder.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
    this.world.setRestingHammerVisible(true);
    this.world.setAnvilStaticBarVisible?.(true);
    this.anvilShapeState = null;
  }

  // ============================================================================
  // STEP 5A: 3D GRINDING WHEEL + TANGENT SPARK PARTICLE SYSTEM (WITH CAMERA TWEEN)
  // ============================================================================
  enterGrindView(previewItem) {
    this._clearStep4Anvil();
    this.startForgeSession();
    this.mode = 'grind';
    this.world.suppressIdleGrindSparks = true;
    this.grindInContact = false;
    this.grindPerf = 0;
    this.grindContactLift = 0.12;

    this._clearGrindPreview();

    if (previewItem) {
      const weaponMesh = createForgedItemMesh(previewItem);
      weaponMesh.scale.setScalar(0.76);
      weaponMesh.rotation.set(0.06, 0.0, -Math.PI / 2 + 0.02);
      weaponMesh.position.set(-0.34, -0.02, 0);

      weaponMesh.traverse((obj) => {
        if (obj.isMesh && obj.material && obj.material.userData?.materialRole === 'blade') {
          this.grindBladeMats.push({
            mat: obj.material,
            targetRoughness: obj.material.roughness ?? 0.22,
            targetMetalness: obj.material.metalness ?? 0.9,
          });
          obj.material.roughness = 0.62;
          obj.material.envMapIntensity = 0.65;
        }
      });
      this.grindWeaponHolder.add(weaponMesh);
    }

    this.grindGroup.updateMatrixWorld(true);
    const camPos = this.grindGroup.localToWorld(new THREE.Vector3(0.28, 1.46, 1.32));
    const lookTarget = this.grindGroup.localToWorld(new THREE.Vector3(-0.04, 1.08, 0));
    this._tweenCameraTo(camPos, lookTarget, 0.68);
  }

  updateGrindState(inContact, perfPct) {
    this.grindInContact = Boolean(inContact);
    this.grindPerf = Math.max(0, Math.min(100, perfPct || 0));

    const polish = this.grindPerf / 100;
    for (const entry of this.grindBladeMats) {
      const mat = entry.mat;
      const finalR = Math.max(0.08, Math.min(0.22, entry.targetRoughness));
      mat.roughness = THREE.MathUtils.lerp(0.62, finalR, polish);
      mat.metalness = THREE.MathUtils.lerp(0.68, Math.max(0.92, entry.targetMetalness), polish);
      mat.envMapIntensity = THREE.MathUtils.lerp(0.65, 2.15, polish);
      if ('clearcoat' in mat) {
        mat.clearcoat = THREE.MathUtils.lerp(0.15, 0.85, polish);
      }
      mat.needsUpdate = true;
    }
  }

  _clearGrindPreview() {
    while (this.grindWeaponHolder.children.length > 0) {
      const child = this.grindWeaponHolder.children[0];
      this.grindWeaponHolder.remove(child);
      child.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }
    this.grindBladeMats = [];
    for (const sp of this.grindSparks) {
      this.scene.remove(sp.mesh);
      sp.mesh.material.dispose();
    }
    this.grindSparks = [];
    if (this.grindLight) this.grindLight.intensity = 0;
  }

  exitGrindView(keepForgeSession = false) {
    if (this.mode !== 'grind' && !keepForgeSession) return;
    this._clearGrindPreview();
    this.world.suppressIdleGrindSparks = false;
    if (!keepForgeSession && this.mode === 'grind') {
      this.mode = null;
      if (!this.inForgeSession) this._restoreCameraAndVM();
    }
  }

  _spawnTangentGrindSparks(count) {
    this.grindGroup.updateMatrixWorld(true);
    const origin = this.grindGroup.localToWorld(
      new THREE.Vector3((Math.random() - 0.5) * 0.08, 1.175, (Math.random() - 0.5) * 0.04)
    );
    for (let i = 0; i < count; i++) {
      const huePick = Math.random();
      const col = huePick < 0.35 ? '#FEF08A' : huePick < 0.72 ? '#FBBF24' : '#F97316';
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(origin);

      const localVel = new THREE.Vector3(
        (Math.random() - 0.5) * 2.2,
        0.55 + Math.random() * 1.45,
        2.8 + Math.random() * 2.6
      );
      const vel = localVel.applyQuaternion(this.grindGroup.quaternion);
      mesh.lookAt(origin.clone().add(vel));
      this.scene.add(mesh);
      this.grindSparks.push({
        mesh,
        vel,
        life: 0,
        maxLife: 0.24 + Math.random() * 0.22,
      });
    }
  }

  // ============================================================================
  // STEP 5B: 3D ARMOR ON ANVIL + BLACKSMITH HAMMER STRIKE ON EVERY TAP
  // ============================================================================
  enterArmorHammerView(previewItem) {
    this._clearStep4Anvil();
    this.startForgeSession();
    this.exitArmorHammerView(true);
    this.mode = 'armor_hammer';
    this.world.setRestingHammerVisible(false);
    this.world.setAnvilStaticBarVisible?.(false);

    const anvilCenter = new THREE.Vector3(0.04, 1.092, -0.35);
    const holder = new THREE.Group();
    holder.position.copy(anvilCenter);
    this.scene.add(holder);

    const armorPivot = new THREE.Group();
    const armorMats = [];
    let sparkLocalY = 0.27;
    if (previewItem) {
      const armorMesh = createForgedItemMesh(previewItem);
      armorMesh.scale.setScalar(1.12);
      armorMesh.rotation.set(-0.22, 0.24, 0);
      armorMesh.updateMatrixWorld(true);
      const armorBox = new THREE.Box3().setFromObject(armorMesh);
      if (Number.isFinite(armorBox.min.y)) {
        armorMesh.position.y -= armorBox.min.y - 0.004;
        sparkLocalY = Math.max(0.18, (armorBox.max.y - armorBox.min.y) * 0.65);
      }
      armorMesh.traverse((obj) => {
        if (obj.isMesh && obj.material && obj.material.userData?.materialRole === 'blade') {
          armorMats.push({
            mat: obj.material,
            targetRoughness: obj.material.roughness ?? 0.22,
            targetMetalness: obj.material.metalness ?? 0.9,
          });
          obj.material.roughness = 0.58;
          obj.material.envMapIntensity = 0.7;
        }
      });
      armorPivot.add(armorMesh);
    }
    holder.add(armorPivot);

    const hammerPivot = new THREE.Group();
    hammerPivot.position.set(0.36, 0.52, 0.14);
    const hammerMesh = createHammerMesh();
    hammerMesh.scale.setScalar(1.18);
    hammerMesh.position.set(0.06, 0.06, 0);
    hammerMesh.rotation.set(0.08, 0.15, 0.58);
    hammerPivot.add(hammerMesh);
    holder.add(hammerPivot);

    const impactLight = new THREE.PointLight('#FBBF24', 0, 5.5, 1.2);
    impactLight.position.set(0, 0.42, 0.25);
    holder.add(impactLight);

    this.armorHammerState = {
      holder,
      armorPivot,
      hammerPivot,
      armorMats,
      impactLight,
      sparkWorldY: anvilCenter.y + sparkLocalY,
      swingPhase: -1,
      impactTriggered: false,
      hitQuality: 'good',
      perf: 0,
      recoil: 0,
      sparks: [],
      rings: [],
    };

    this._tweenCameraTo(
      new THREE.Vector3(0.04, 1.92, 1.18),
      new THREE.Vector3(0.04, 1.18, -0.35),
      0.65
    );
  }

  triggerArmorHammerHit(perfPct, grade = 'good') {
    const st = this.armorHammerState;
    if (!st || this.mode !== 'armor_hammer') return;
    st.swingPhase = 0;
    st.impactTriggered = false;
    st.hitQuality = grade;
    st.perf = Math.max(0, Math.min(100, perfPct || 0));

    const polish = st.perf / 100;
    for (const entry of st.armorMats) {
      const m = entry.mat;
      const finalR = Math.max(0.09, Math.min(0.24, entry.targetRoughness));
      m.roughness = THREE.MathUtils.lerp(0.58, finalR, polish);
      m.metalness = THREE.MathUtils.lerp(0.7, Math.max(0.92, entry.targetMetalness), polish);
      m.envMapIntensity = THREE.MathUtils.lerp(0.7, 2.05, polish);
      m.needsUpdate = true;
    }
  }

  exitArmorHammerView(keepForgeSession = false) {
    const st = this.armorHammerState;
    if (st) {
      for (const sp of st.sparks) {
        this.scene.remove(sp.mesh);
        sp.mesh.material.dispose();
      }
      for (const rg of st.rings) {
        this.scene.remove(rg.mesh);
        rg.mesh.geometry.dispose();
        rg.mesh.material.dispose();
      }
      this.scene.remove(st.holder);
      st.holder.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
      this.armorHammerState = null;
    }
    this.world.setRestingHammerVisible(true);
    this.world.setAnvilStaticBarVisible?.(true);
    if (!keepForgeSession && this.mode === 'armor_hammer') {
      this.mode = null;
      if (!this.inForgeSession) this._restoreCameraAndVM();
    }
  }

  // ============================================================================
  // STEP 6: 3D WATER QUENCH BARREL (TOUCH DRAG DOWN + STEAM + AUTO-LIFT REVEAL)
  // ============================================================================
  enterStep6Quench({ previewItem, onProgress, onComplete } = {}) {
    this.exitGrindView(true);
    this.exitArmorHammerView(true);
    this._clearStep6Quench();
    this.startForgeSession();
    this.mode = 'quench';
    this.world.suppressIdleBarrelSteam = true;

    // Resolve Quench Barrel water surface world position dynamically from GLB node 225
    const waterWorld = new THREE.Vector3(-1.239, 0.791, -0.562);
    const glbWater = this.world?.forgeRefs?.quenchWaterNode;
    if (glbWater) {
      glbWater.updateMatrixWorld(true);
      glbWater.getWorldPosition(waterWorld);
      glbWater.visible = false;
    }

    // Animated glistening water surface overlay inside barrel
    const waterDiscMat = new THREE.MeshStandardMaterial({
      color: '#0284C7',
      emissive: '#0369A1',
      emissiveIntensity: 0.35,
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: 0.9,
    });
    const waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.02, 24), waterDiscMat);
    waterDisc.position.copy(waterWorld);
    this.scene.add(waterDisc);

    // Hot glowing forged item + 3D iron tongs held above water
    const holder = new THREE.Group();
    const topY = waterWorld.y + 0.66; // ~1.45m
    const submergedY = waterWorld.y - 0.24; // ~0.55m
    holder.position.set(waterWorld.x, topY, waterWorld.z);
    this.scene.add(holder);

    const itemPivot = new THREE.Group();
    const itemMesh = createForgedItemMesh(previewItem);
    itemMesh.scale.setScalar(0.86);
    if (previewItem?.category === 'weapon') {
      itemMesh.rotation.set(Math.PI, 0.25, 0); // Point blade tip straight down into water!
      itemMesh.position.y = 0.08;
    } else {
      itemMesh.position.y = -0.22;
    }

    const bladeMats = [];
    itemMesh.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.userData?.materialRole) {
        bladeMats.push({
          mat: obj.material,
          targetColor: obj.material.color.clone(),
          targetEmissive: obj.material.emissive.clone(),
          targetEmissiveInt: obj.material.emissiveIntensity,
          targetRoughness: obj.material.roughness,
          targetMetalness: obj.material.metalness,
        });
        // Start fiery orange-red hot!
        obj.material.color.set('#FB923C');
        obj.material.emissive.set('#FF4500');
        obj.material.emissiveIntensity = 1.45;
        obj.material.roughness = 0.48;
      }
    });
    itemPivot.add(itemMesh);
    holder.add(itemPivot);

    const tongs = createIronTongsMesh(0.95);
    tongs.setGripSpread(0.02);
    tongs.group.position.set(0, 0.22, 0);
    tongs.group.rotation.y = Math.PI * 0.2;
    holder.add(tongs.group);

    const steamGlow = new THREE.PointLight('#38BDF8', 0, 4.2, 1.4);
    steamGlow.position.set(waterWorld.x, waterWorld.y + 0.35, waterWorld.z + 0.2);
    this.scene.add(steamGlow);

    this.quenchState = {
      holder,
      itemPivot,
      tongs,
      bladeMats,
      waterDisc,
      waterDiscMat,
      steamGlow,
      waterWorld,
      topY,
      submergedY,
      curY: topY,
      dragging: false,
      lastClientY: 0,
      phase: 'ready', // 'ready' | 'boiling' | 'lifting' | 'showcase' | 'done'
      quenchProg: 0,
      liftTimer: 0,
      showcaseTimer: 0,
      ripples: [],
      steamAcc: 0,
      onProgress,
      onComplete,
    };

    // Frame crisp side-3/4 view of the Water Quench Barrel & glowing item hovering above
    this._tweenCameraTo(
      new THREE.Vector3(waterWorld.x + 0.18, waterWorld.y + 0.68, waterWorld.z + 1.52),
      new THREE.Vector3(waterWorld.x, waterWorld.y + 0.22, waterWorld.z),
      0.72
    );
  }

  _spawnQuenchRipple(pos, colorHex = '#BAE6FD') {
    const st = this.quenchState;
    if (!st) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.09, 24), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, st.waterWorld.y + 0.015, pos.z);
    this.scene.add(mesh);
    st.ripples.push({ mesh, age: 0, maxAge: 0.65 });
  }

  _clearStep6Quench() {
    const st = this.quenchState;
    if (!st) return;
    if (this.world?.forgeRefs?.quenchWaterNode) {
      this.world.forgeRefs.quenchWaterNode.visible = true;
    }
    this.world.suppressIdleBarrelSteam = false;
    for (const rg of st.ripples) {
      this.scene.remove(rg.mesh);
      rg.mesh.geometry.dispose();
      rg.mesh.material.dispose();
    }
    this.scene.remove(st.waterDisc);
    st.waterDisc.geometry.dispose();
    st.waterDiscMat.dispose();
    this.scene.remove(st.steamGlow);
    this.scene.remove(st.holder);
    st.holder.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
    this.quenchState = null;
  }

  // ============================================================================
  // IN-WORLD 3D ENHANCEMENT ANVIL (+1..+10 ON ProductUpgradeTable)
  // ============================================================================
  enterEnhanceView(item) {
    this.startForgeSession();
    this.exitEnhanceView(true);
    this.mode = 'enhance';

    const upgradeSword = this.world?.forgeRefs?.upgradeSwordGroup;
    if (upgradeSword) upgradeSword.visible = false;

    const tableObj = this.scene.getObjectByName('ProductUpgradeTable');
    const holder = new THREE.Group();
    if (tableObj) {
      tableObj.updateMatrixWorld(true);
      tableObj.getWorldPosition(holder.position);
      tableObj.getWorldQuaternion(holder.quaternion);
    } else {
      holder.position.set(3.3, 0, -2.35);
      holder.rotation.y = 0.35;
    }
    this.scene.add(holder);

    const padLocal = new THREE.Vector3(0, 1.0, 0);
    if (upgradeSword) {
      upgradeSword.updateMatrixWorld(true);
      const swPos = new THREE.Vector3();
      upgradeSword.getWorldPosition(swPos);
      holder.updateMatrixWorld(true);
      const localSw = holder.worldToLocal(swPos);
      padLocal.x = localSw.x;
      padLocal.z = localSw.z;
    }

    const runeMat = new THREE.MeshBasicMaterial({
      color: '#C084FC',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
    });
    const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.015, 8, 32), runeMat);
    runeRing.position.set(padLocal.x, padLocal.y - 0.02, padLocal.z);
    runeRing.rotation.x = Math.PI / 2;
    holder.add(runeRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.01, 6, 24),
      new THREE.MeshBasicMaterial({
        color: '#FDE047',
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
      })
    );
    innerRing.position.set(padLocal.x, padLocal.y - 0.015, padLocal.z);
    innerRing.rotation.x = Math.PI / 2;
    holder.add(innerRing);

    const enhanceLight = new THREE.PointLight('#C084FC', 2.4, 5.2, 1.2);
    enhanceLight.position.set(padLocal.x, padLocal.y + 0.42, padLocal.z + 0.16);
    holder.add(enhanceLight);

    const itemPivot = new THREE.Group();
    itemPivot.position.set(padLocal.x, padLocal.y + 0.14, padLocal.z);
    holder.add(itemPivot);

    const hammerPivot = new THREE.Group();
    const idlePos = new THREE.Vector3(padLocal.x + 0.38, padLocal.y + 0.46, padLocal.z + 0.14);
    hammerPivot.position.copy(idlePos);
    const hammerMesh = createHammerMesh();
    hammerMesh.scale.setScalar(1.16);
    hammerMesh.position.set(0.06, 0.05, 0);
    hammerMesh.rotation.set(0.08, 0.18, 0.58);
    hammerPivot.add(hammerMesh);
    holder.add(hammerPivot);

    this.enhanceState = {
      holder,
      padLocal,
      idlePos,
      runeRing,
      innerRing,
      runeMat,
      enhanceLight,
      itemPivot,
      hammerPivot,
      currentItem: null,
      hammerAnim: null,
      recoil: 0,
      rings: [],
      debris: [],
      bolts: [],
    };

    this.setEnhanceItem(item);

    holder.updateMatrixWorld(true);
    const camPos = holder.localToWorld(new THREE.Vector3(padLocal.x + 0.04, 1.66, padLocal.z + 1.38));
    const lookTarget = holder.localToWorld(new THREE.Vector3(padLocal.x, padLocal.y + 0.1, padLocal.z));
    this._tweenCameraTo(camPos, lookTarget, 0.62);
  }

  setEnhanceItem(item) {
    const st = this.enhanceState;
    if (!st) return;

    while (st.itemPivot.children.length > 0) {
      const ch = st.itemPivot.children[0];
      st.itemPivot.remove(ch);
      ch.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }

    st.currentItem = item || null;
    if (!item || item.isScrap) {
      st.runeMat.color.set('#EF4444');
      st.enhanceLight.color.set('#EF4444');
      st.enhanceLight.intensity = 1.4;
      return;
    }

    const mesh = createForgedItemMesh(item);
    mesh.scale.setScalar(item.category === 'weapon' ? 0.88 : 1.0);
    if (item.category === 'weapon') {
      mesh.rotation.set(0.18, 0.25, -Math.PI / 2 + 0.18);
    } else {
      mesh.rotation.set(-0.22, 0.25, 0);
    }
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    if (Number.isFinite(box.min.y)) {
      const midY = (box.min.y + box.max.y) * 0.5;
      mesh.position.y -= midY;
    }
    st.itemPivot.add(mesh);

    const lv = item.enhanceLevel || 0;
    const auraCol = lv >= 7 ? '#F43F5E' : lv >= 4 ? '#C084FC' : lv >= 1 ? '#FBBF24' : '#38BDF8';
    st.runeMat.color.set(auraCol);
    st.enhanceLight.color.set(auraCol);
    st.enhanceLight.intensity = 1.9 + lv * 0.38;
  }

  triggerEnhanceHammer(outcome, updatedItem, onImpact) {
    const st = this.enhanceState;
    if (!st || this.mode !== 'enhance') {
      onImpact?.();
      return;
    }
    st.hammerAnim = {
      elapsed: 0,
      duration: 0.52,
      impacted: false,
      outcome,
      updatedItem,
      onImpact,
    };
  }

  exitEnhanceView(keepForgeSession = false) {
    const upgradeSword = this.world?.forgeRefs?.upgradeSwordGroup;
    if (upgradeSword) upgradeSword.visible = true;

    const st = this.enhanceState;
    if (st) {
      for (const rg of st.rings) {
        this.scene.remove(rg.mesh);
        rg.mesh.geometry.dispose();
        rg.mesh.material.dispose();
      }
      for (const d of st.debris) {
        this.scene.remove(d.mesh);
        d.mesh.geometry.dispose();
        d.mesh.material.dispose();
      }
      for (const lb of st.bolts) {
        this.scene.remove(lb.line);
        lb.line.geometry.dispose();
        lb.line.material.dispose();
      }
      this.scene.remove(st.holder);
      st.holder.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
      this.enhanceState = null;
    }
    if (!keepForgeSession && this.mode === 'enhance') {
      this.mode = null;
      this.endForgeSession(true);
    }
  }

  // ============================================================================
  // POINTER / TOUCH INTERACTION ROUTER FOR IN-WORLD 3D STATIONS
  // ============================================================================
  handlePointerDown(ndcX, ndcY, clientX, clientY) {
    if (this.mode === 'bellows' && this.bellowsState) {
      const st = this.bellowsState;
      this.camera.updateMatrixWorld(true);
      st.hitBox?.updateMatrixWorld(true);
      st.handleCue?.updateMatrixWorld(true);
      this.world?.forgeRefs?.bellowsNode?.updateMatrixWorld(true);
      this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
      const hits = this.raycaster.intersectObjects(st.hitTargets, true);
      let grabbed = hits.length > 0;
      if (!grabbed && st.bWorld) {
        const proj = st.bWorld.clone().add(new THREE.Vector3(0, 0.24, 0)).project(this.camera);
        if (Math.hypot(ndcX - proj.x, ndcY - proj.y) < 0.48) grabbed = true;
      }
      if (grabbed) {
        st.dragging = true;
        st.lastClientY = clientY;
        st.strokeAccDown = 0;
        st.strokeAccUp = 0;
        return true;
      }
      st.hintPulse = 1.0;
      st.onMissTap?.();
      return false;
    }

    if (this.mode === 'pour' && this.pourState) {
      const st = this.pourState;
      if (st.coolingOutAnim) return false;
      st.dragging = true;
      st.lastClientY = clientY;
      return true;
    }

    if (this.mode === 'anvil_shape' && this.anvilShapeState) {
      const st = this.anvilShapeState;
      if (st.hitCount >= st.maxHits || st.swingAnim) return false;
      this.camera.updateMatrixWorld(true);
      st.holder.updateMatrixWorld(true);
      this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
      const hits = this.raycaster.intersectObject(st.billet.mesh, false);
      if (hits.length > 0) {
        this._triggerAnvilBilletStrike(hits[0].point);
        return true;
      }
      st.onBilletMiss?.();
      return false;
    }

    if (this.mode === 'quench' && this.quenchState) {
      const st = this.quenchState;
      if (st.phase === 'ready') {
        st.dragging = true;
        st.lastClientY = clientY;
        return true;
      }
    }

    return false;
  }

  handlePointerMove(ndcX, ndcY, clientX, clientY) {
    if (this.mode === 'bellows' && this.bellowsState?.dragging) {
      const st = this.bellowsState;
      const dy = clientY - st.lastClientY;
      st.lastClientY = clientY;

      // Positive dy (swipe down) -> compress bellows (+comp); negative dy (swipe up) -> expand (-comp)
      const deltaComp = dy / 86;
      const prev = st.compression;
      st.compression = THREE.MathUtils.clamp(prev + deltaComp, 0, 1);
      const actualDelta = st.compression - prev;
      this._applyBellowsVisualCompression(st.compression);

      if (actualDelta > 0.002) {
        st.strokeAccDown += actualDelta;
        st.strokeAccUp = 0;
        if (st.strokeAccDown >= 0.06) {
          this._spawnBellowsAirAndEmbers(Math.min(1.6, st.strokeAccDown * 4.0));
          st.onSwipeStroke?.(st.strokeAccDown, 'down');
          st.strokeAccDown = 0;
        }
      } else if (actualDelta < -0.002) {
        st.strokeAccUp += -actualDelta;
        st.strokeAccDown = 0;
        if (st.strokeAccUp >= 0.12) {
          st.onSwipeStroke?.(st.strokeAccUp, 'up');
          st.strokeAccUp = 0;
        }
      }
      return true;
    }

    if (this.mode === 'pour' && this.pourState?.dragging) {
      const st = this.pourState;
      const dy = clientY - st.lastClientY;
      st.lastClientY = clientY;
      // Dragging downward tilts crucible further forward (or upward tilts back)
      return dy / 180;
    }

    if (this.mode === 'quench' && this.quenchState?.dragging) {
      const st = this.quenchState;
      if (st.phase !== 'ready') return false;
      const dy = clientY - st.lastClientY;
      st.lastClientY = clientY;
      st.curY = THREE.MathUtils.clamp(st.curY - dy * 0.0058, st.submergedY, st.topY + 0.06);
      st.holder.position.y = st.curY;

      if (st.curY <= st.waterWorld.y + 0.01) {
        // Plunged into water!
        st.phase = 'boiling';
        st.dragging = false;
        st.curY = st.submergedY;
        st.holder.position.y = st.submergedY;
        sound.playWaterPlunge();
        sound.playQuenchSizzle();
        window.AndroidBridge?.vibrate?.(70, 215);
        this._spawnQuenchRipple(st.waterWorld, '#BAE6FD');
        for (let i = 0; i < 18; i++) {
          this._spawnFxParticle(
            this.dropletGeo,
            i % 2 === 0 ? '#7DD3FC' : '#E0F2FE',
            st.waterWorld.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.02, (Math.random() - 0.5) * 0.25)),
            new THREE.Vector3((Math.random() - 0.5) * 2.2, 1.4 + Math.random() * 2.1, (Math.random() - 0.5) * 2.2),
            { gravity: 8.5, maxLife: 0.45, scale: 1.0 }
          );
        }
        st.onProgress?.(0.05, 'boiling');
      }
      return true;
    }

    return false;
  }

  handlePointerUp() {
    if (this.bellowsState) this.bellowsState.dragging = false;
    if (this.pourState) this.pourState.dragging = false;
    if (this.quenchState) this.quenchState.dragging = false;
  }

  // ============================================================================
  // STEP 6B: 1.5s FIRST-PERSON EQUIPMENT TRIAL CUTSCENE
  // ============================================================================
  runTrialCutscene(item, onComplete) {
    this._clearStep6Quench();
    this.startForgeSession();
    this.mode = 'trial';

    const tempObjects = [];
    const registerTemp = (obj, parent = this.scene) => {
      parent.add(obj);
      tempObjects.push({ obj, parent });
      return obj;
    };

    const burstGeo = new THREE.OctahedronGeometry(0.036, 0);
    const particles = [];
    const spawnBurst = (pos, colorHex, count = 18, speedMul = 1, emissiveBoost = true) => {
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(
          burstGeo,
          new THREE.MeshBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 1,
            blending: emissiveBoost ? THREE.AdditiveBlending : THREE.NormalBlending,
          })
        );
        m.position.copy(pos);
        registerTemp(m);
        particles.push({
          mesh: m,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * 4.2 * speedMul,
            (0.4 + Math.random() * 2.4) * speedMul,
            (Math.random() - 0.5) * 4.2 * speedMul
          ),
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35,
          gravity: 8.5,
        });
      }
    };

    // Smooth fast camera tween into workshop center looking toward Forge
    this._tweenCameraTo(
      new THREE.Vector3(0, 1.58, 3.4),
      new THREE.Vector3(0, 1.32, 0.5),
      0.32
    );

    if (item.category === 'weapon') {
      const dummyGroup = new THREE.Group();
      dummyGroup.position.set(0, 0, 1.55);
      registerTemp(dummyGroup);

      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.14, 12), flatMat('#5C3A21'));
      stand.position.y = 0.07;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.42, 10), flatMat('#78350F'));
      post.position.y = 0.32;
      dummyGroup.add(stand, post);

      const strawTex = createCheckeredStrawTexture();
      const strawMat = new THREE.MeshStandardMaterial({
        map: strawTex,
        roughness: 0.85,
        metalness: 0.04,
      });

      const botHalf = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.62, 14), strawMat);
      botHalf.position.y = 0.82;
      const topHalf = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.64, 14), strawMat);
      topHalf.position.y = 1.45;
      dummyGroup.add(botHalf, topHalf);

      const crackBand = new THREE.Mesh(
        new THREE.TorusGeometry(0.245, 0.018, 6, 16),
        new THREE.MeshBasicMaterial({ color: '#1C1917' })
      );
      crackBand.rotation.set(Math.PI / 2 + 0.25, 0, 0.2);
      crackBand.position.y = 1.14;
      crackBand.visible = false;
      dummyGroup.add(crackBand);

      const handWeapon = new THREE.Group();
      const mesh = createForgedItemMesh(item);
      mesh.scale.setScalar(0.88);
      handWeapon.add(mesh);
      handWeapon.position.set(0.42, -0.32, -0.58);
      handWeapon.rotation.set(0.25, -0.2, 0.35);
      registerTemp(handWeapon, this.camera);

      const trailMat = new THREE.MeshBasicMaterial({
        color: item.primaryColor || '#38BDF8',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const slashTrail = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.88, 28, 1, -Math.PI * 0.42, Math.PI * 0.84),
        trailMat
      );
      slashTrail.position.set(0.02, -0.06, -1.05);
      slashTrail.rotation.z = -0.55;
      registerTemp(slashTrail, this.camera);

      const isHighPerf = (item.perfection || 0) > 80;
      const impactRings = [];
      const lightningBolts = [];

      this.trialState = {
        elapsed: 0,
        duration: 1.5,
        kind: 'weapon',
        slashed: false,
        impacted: false,
        onComplete,
        cleanup: () => {
          strawTex.dispose();
          burstGeo.dispose();
          for (const { obj, parent } of tempObjects) {
            parent.remove(obj);
            obj.traverse((o) => {
              if (o.geometry && o.geometry !== burstGeo) o.geometry.dispose();
              if (o.material) {
                if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
                else o.material.dispose();
              }
            });
          }
        },
        tick: (dt, t) => {
          if (t < 0.28) {
            const p = t / 0.28;
            handWeapon.position.set(0.42 + p * 0.14, -0.32 + p * 0.26, -0.58 + p * 0.08);
            handWeapon.rotation.set(0.25 - p * 0.55, -0.2 - p * 0.45, 0.35 - p * 0.85);
          } else if (t < 0.62) {
            const p = (t - 0.28) / 0.34;
            const s = Math.sin(p * Math.PI * 0.5);
            handWeapon.position.set(0.56 - s * 0.92, -0.06 - s * 0.38, -0.5 - s * 0.18);
            handWeapon.rotation.set(-0.3 + s * 1.45, -0.65 + s * 1.3, -0.5 + s * 1.85);
            trailMat.opacity = Math.sin(p * Math.PI) * 0.85;
            slashTrail.scale.setScalar(0.85 + p * 0.35);
          } else {
            trailMat.opacity = Math.max(0, trailMat.opacity - dt * 3.2);
          }

          if (!this.trialState.slashed && t >= 0.28) {
            this.trialState.slashed = true;
            sound.playSwordSlash();
          }

          if (!this.trialState.impacted && t >= 0.46) {
            this.trialState.impacted = true;
            sound.playDummyChop(isHighPerf);
            window.AndroidBridge?.vibrate?.(isHighPerf ? 75 : 35, isHighPerf ? 230 : 140);

            const hitPos = new THREE.Vector3(0, 1.15, 1.55);
            if (isHighPerf) {
              spawnBurst(hitPos, item.primaryColor || '#FDE047', 26, 1.35, true);
              spawnBurst(hitPos, '#FEF08A', 16, 1.1, true);

              const halo = new THREE.Mesh(
                new THREE.RingGeometry(0.15, 0.24, 24),
                new THREE.MeshBasicMaterial({
                  color: item.emissiveColor || '#38BDF8',
                  side: THREE.DoubleSide,
                  transparent: true,
                  opacity: 0.95,
                  blending: THREE.AdditiveBlending,
                })
              );
              halo.position.copy(hitPos);
              halo.rotation.z = -0.5;
              registerTemp(halo);
              impactRings.push({ mesh: halo, age: 0 });

              for (let b = 0; b < 5; b++) {
                const pts = [];
                let cx = hitPos.x;
                let cy = hitPos.y;
                let cz = hitPos.z;
                for (let seg = 0; seg < 5; seg++) {
                  pts.push(new THREE.Vector3(cx, cy, cz));
                  cx += (Math.random() - 0.5) * 0.42;
                  cy += (Math.random() - 0.35) * 0.34;
                  cz += (Math.random() - 0.3) * 0.24;
                }
                pts.push(new THREE.Vector3(cx, cy, cz));
                const geo = new THREE.BufferGeometry().setFromPoints(pts);
                const lineMat = new THREE.LineBasicMaterial({
                  color: b % 2 === 0 ? '#FEF08A' : item.primaryColor || '#38BDF8',
                  transparent: true,
                  opacity: 1,
                });
                const line = new THREE.Line(geo, lineMat);
                registerTemp(line);
                lightningBolts.push({ line, age: 0 });
              }
            } else {
              crackBand.visible = true;
              spawnBurst(hitPos, '#D97706', 8, 0.5, false);
            }
          }

          if (this.trialState.impacted) {
            if (isHighPerf) {
              const after = t - 0.46;
              topHalf.position.x = Math.min(0.62, after * 0.85);
              topHalf.position.z = Math.min(0.28, after * 0.4);
              if (after < 0.28) {
                topHalf.position.y = 1.45 - after * 0.65;
                topHalf.rotation.z = -after * 1.4;
              } else {
                const fallT = after - 0.28;
                topHalf.position.y = Math.max(0.24, 1.27 - 0.5 * 14 * fallT * fallT);
                topHalf.rotation.z = Math.max(-Math.PI * 0.52, -0.39 - fallT * 2.4);
              }
            } else {
              const after = t - 0.46;
              const wobble = Math.sin(after * 42) * Math.exp(-after * 4.5) * 0.09;
              botHalf.rotation.z = wobble;
              topHalf.rotation.z = wobble * 1.35;
              topHalf.position.x = wobble * 0.3;
            }
          }

          for (const r of impactRings) {
            r.age += dt;
            r.mesh.scale.setScalar(1 + r.age * 7.5);
            r.mesh.material.opacity = Math.max(0, 0.95 - r.age * 1.9);
          }
          for (const lb of lightningBolts) {
            lb.age += dt;
            lb.line.material.opacity = Math.max(0, 1 - lb.age * 2.4);
          }
          for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life += dt;
            p.vel.y -= p.gravity * dt;
            p.mesh.position.addScaledVector(p.vel, dt);
            p.mesh.scale.setScalar(Math.max(0.01, 1 - p.life / p.maxLife));
          }
        },
      };
    } else {
      const shieldNode = new THREE.Group();
      shieldNode.position.set(0, -0.08, -0.92);
      registerTemp(shieldNode, this.camera);

      const armorMesh = createForgedItemMesh(item);
      armorMesh.scale.setScalar(0.92);
      armorMesh.position.y = -0.22;
      shieldNode.add(armorMesh);

      const barrierMat = new THREE.MeshBasicMaterial({
        color: item.primaryColor || '#38BDF8',
        transparent: true,
        opacity: 0.2,
        wireframe: true,
        blending: THREE.AdditiveBlending,
      });
      const barrierDome = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), barrierMat);
      barrierDome.position.y = 0.06;
      shieldNode.add(barrierDome);

      const arrowGroup = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.56, 8), flatMat('#78350F'));
      shaft.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(
        new THREE.ConeGeometry(0.036, 0.14, 6),
        new THREE.MeshBasicMaterial({ color: '#FEF08A' })
      );
      head.rotation.x = Math.PI / 2;
      head.position.z = 0.34;
      const flameCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.085, 0.36, 8),
        new THREE.MeshBasicMaterial({
          color: '#F97316',
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
        })
      );
      flameCone.rotation.x = -Math.PI / 2;
      flameCone.position.z = -0.12;
      arrowGroup.add(shaft, head, flameCone);
      arrowGroup.position.set(0, 1.54, -1.25);
      registerTemp(arrowGroup);

      const arrowVel = new THREE.Vector3(0, 0, 8.2);
      const rippleRings = [];

      this.trialState = {
        elapsed: 0,
        duration: 1.5,
        kind: 'armor',
        impacted: false,
        onComplete,
        cleanup: () => {
          burstGeo.dispose();
          for (const { obj, parent } of tempObjects) {
            parent.remove(obj);
            obj.traverse((o) => {
              if (o.geometry && o.geometry !== burstGeo) o.geometry.dispose();
              if (o.material) {
                if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
                else o.material.dispose();
              }
            });
          }
        },
        tick: (dt, t) => {
          barrierDome.rotation.y += dt * 1.4;

          if (!this.trialState.impacted) {
            arrowGroup.position.addScaledVector(arrowVel, dt);
            if (Math.random() < 0.7) {
              spawnBurst(arrowGroup.position.clone(), '#F97316', 1, 0.25, true);
            }
            if (arrowGroup.position.z >= 2.45 || t >= 0.54) {
              this.trialState.impacted = true;
              sound.playArmorDeflect();
              window.AndroidBridge?.vibrate?.(65, 220);

              const hitWorld = new THREE.Vector3(0, 1.52, 2.48);
              spawnBurst(hitWorld, '#FEF08A', 22, 1.15, true);
              spawnBurst(hitWorld, item.primaryColor || '#38BDF8', 14, 1.0, true);

              for (let r = 0; r < 3; r++) {
                const ring = new THREE.Mesh(
                  new THREE.TorusGeometry(0.18, 0.018, 8, 24),
                  new THREE.MeshBasicMaterial({
                    color: r === 0 ? '#FEF08A' : item.primaryColor || '#38BDF8',
                    transparent: true,
                    opacity: 0.95,
                    blending: THREE.AdditiveBlending,
                  })
                );
                ring.position.set(0, 0.06, 0.16);
                shieldNode.add(ring);
                rippleRings.push({ mesh: ring, delay: r * 0.08, age: 0 });
              }
              barrierMat.opacity = 0.62;
              arrowVel.set(4.8, 3.4, -3.6);
            }
          } else {
            arrowGroup.position.addScaledVector(arrowVel, dt);
            arrowVel.y -= 7.5 * dt;
            arrowGroup.rotation.x += dt * 14;
            arrowGroup.rotation.z -= dt * 11;
            barrierMat.opacity = Math.max(0.16, barrierMat.opacity - dt * 0.9);
          }

          for (const rr of rippleRings) {
            rr.age += dt;
            if (rr.age < rr.delay) {
              rr.mesh.visible = false;
            } else {
              rr.mesh.visible = true;
              const prog = rr.age - rr.delay;
              rr.mesh.scale.setScalar(1 + prog * 4.8);
              rr.mesh.material.opacity = Math.max(0, 0.95 - prog * 1.45);
            }
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life += dt;
            p.vel.y -= p.gravity * dt;
            p.mesh.position.addScaledVector(p.vel, dt);
            p.mesh.scale.setScalar(Math.max(0.01, 1 - p.life / p.maxLife));
          }
        },
      };
    }
  }

  _clearTrial() {
    if (this.trialState) {
      this.trialState.cleanup();
      this.trialState = null;
    }
  }

  // ============================================================================
  // FRAME UPDATE FOR ALL 6 IN-WORLD STATIONS + CAMERA TWEENING
  // ============================================================================
  update(dt, elapsed) {
    this._updateCameraTween(dt);
    this._updateFxParticles(dt);

    // Rotate GLB grind wheel rapidly during Step 5 grinding
    const glbWheel = this.world?.forgeRefs?.grindWheelPivot;
    if (glbWheel && this.mode === 'grind') {
      const extraSpeed = this.grindInContact ? 21 : 11;
      glbWheel.rotation.x -= dt * extraSpeed;
    }

    if (this.mode === 'bellows' && this.bellowsState) {
      const st = this.bellowsState;
      const t = elapsed || 0;
      if (st.hintPulse > 0) st.hintPulse = Math.max(0, st.hintPulse - dt * 2.5);
      const pulse = 0.72 + Math.sin(t * 5.2) * 0.22 + st.hintPulse * 0.35;
      st.ringMat.opacity = st.dragging ? 1.0 : Math.min(1, pulse);
      st.brassMat.emissiveIntensity = st.dragging ? 1.6 : 0.85 + Math.sin(t * 5.2) * 0.25 + st.hintPulse * 0.6;
      const chevronBob = Math.sin(t * 6.0) * 0.032;
      if (st.upArrow) st.upArrow.position.y = 0.58 + chevronBob;
      if (st.downArrow) st.downArrow.position.y = 0.26 - chevronBob;
      st.handleCue.scale.setScalar(st.dragging ? 1.08 : 1 + st.hintPulse * 0.14);
      if (!st.dragging) {
        // Gently breathe toward relaxed open state when finger lifts
        st.compression = THREE.MathUtils.lerp(st.compression, 0.12, Math.min(1, dt * 4.5));
        this._applyBellowsVisualCompression(st.compression);
      }
      return;
    }

    if (this.mode === 'crucible' && this.crucibleState) {
      const st = this.crucibleState;
      const chunks = st.chunks;

      if (!st.smelting) {
        // 3D Ore Chunk Gravity, Floor/Wall Restitution & Sphere-Sphere Stacking Physics inside Pot
        for (let i = 0; i < chunks.length; i++) {
          const ch = chunks[i];
          ch.vel.y -= 9.5 * dt;
          ch.pos.addScaledVector(ch.vel, dt);
          ch.mesh.rotation.x += ch.angVel.x * dt;
          ch.mesh.rotation.y += ch.angVel.y * dt;
          ch.mesh.rotation.z += ch.angVel.z * dt;
          ch.angVel.multiplyScalar(0.95);

          // Pot inner floor at local y = 0.045
          const minFloorY = 0.045 + ch.radius;
          if (ch.pos.y < minFloorY) {
            ch.pos.y = minFloorY;
            if (ch.vel.y < -0.55 && !ch.clinked) {
              ch.clinked = true;
              sound.playOreClink(i % 4);
              window.AndroidBridge?.vibrate?.(10, 75);
            }
            if (Math.abs(ch.vel.y) > 0.25) ch.vel.y = -ch.vel.y * 0.32;
            else ch.vel.y = 0;
            ch.vel.x *= 0.84;
            ch.vel.z *= 0.84;
          }

          // Tapered crucible inner wall radius
          const maxR = Math.max(0.08, 0.145 + Math.max(0, ch.pos.y) * 0.2 - ch.radius);
          const distXZ = Math.hypot(ch.pos.x, ch.pos.z);
          if (distXZ > maxR) {
            const nx = ch.pos.x / distXZ;
            const nz = ch.pos.z / distXZ;
            ch.pos.x = nx * maxR;
            ch.pos.z = nz * maxR;
            const vDot = ch.vel.x * nx + ch.vel.z * nz;
            if (vDot > 0) {
              ch.vel.x -= 1.35 * vDot * nx;
              ch.vel.z -= 1.35 * vDot * nz;
            }
          }
        }

        // Pairwise chunk collisions (2 solver iterations for realistic pile settling)
        for (let iter = 0; iter < 2; iter++) {
          for (let i = 0; i < chunks.length; i++) {
            for (let j = i + 1; j < chunks.length; j++) {
              const a = chunks[i];
              const b = chunks[j];
              const dx = b.pos.x - a.pos.x;
              const dy = b.pos.y - a.pos.y;
              const dz = b.pos.z - a.pos.z;
              const minD = a.radius + b.radius;
              const dSq = dx * dx + dy * dy + dz * dz;
              if (dSq > 0.000001 && dSq < minD * minD) {
                const d = Math.sqrt(dSq);
                const overlap = (minD - d) * 0.5;
                const nx = dx / d;
                const ny = dy / d;
                const nz = dz / d;
                a.pos.x -= nx * overlap;
                a.pos.y -= ny * overlap;
                a.pos.z -= nz * overlap;
                b.pos.x += nx * overlap;
                b.pos.y += ny * overlap;
                b.pos.z += nz * overlap;

                const rvx = b.vel.x - a.vel.x;
                const rvy = b.vel.y - a.vel.y;
                const rvz = b.vel.z - a.vel.z;
                const vn = rvx * nx + rvy * ny + rvz * nz;
                if (vn < 0) {
                  const imp = -vn * 0.62;
                  a.vel.x -= nx * imp;
                  a.vel.y -= ny * imp;
                  a.vel.z -= nz * imp;
                  b.vel.x += nx * imp;
                  b.vel.y += ny * imp;
                  b.vel.z += nz * imp;
                }
              }
            }
          }
        }
      } else if (st.smeltAnim && !st.smeltAnim.done) {
        const sa = st.smeltAnim;
        sa.elapsed += dt;
        const p = Math.min(1, sa.elapsed / sa.duration);
        const pot = this.world?.forgeRefs?.cruciblePot;

        if (pot) {
          if (p < 0.2) {
            const k = cubicInOut(p / 0.2);
            pot.position.lerpVectors(sa.startPos, sa.liftPos, k);
          } else if (p < 0.55) {
            const k = cubicInOut((p - 0.2) / 0.35);
            pot.position.lerpVectors(sa.liftPos, sa.hearthHover, k);
            pot.position.y += Math.sin(k * Math.PI) * 0.16;
          } else {
            const k = cubicInOut((p - 0.55) / 0.45);
            pot.position.lerpVectors(sa.hearthHover, sa.hearthSeat, k);
            // Melt chunks down & raise glowing alloy liquid inside pot!
            this.world.forgeHeatOverride = 0.8 + k * 0.45;
            st.moltenPool.visible = true;
            st.moltenPool.scale.y = Math.max(0.1, k * 1.4);
            st.moltenPool.position.y = 0.05 + k * 0.11;
            for (const ch of chunks) {
              ch.mesh.scale.setScalar(Math.max(0.05, 1 - k * 0.92));
              ch.pos.y = THREE.MathUtils.lerp(ch.pos.y, 0.08, dt * 3.5);
              ch.mat.emissive.set('#FF5A1F');
              ch.mat.emissiveIntensity = 0.4 + k * 1.4;
            }
          }
        }

        if (p >= 1) {
          sa.done = true;
          sa.onComplete?.();
        }
      }
      return;
    }

    if (this.mode === 'pour' && this.pourState) {
      const st = this.pourState;
      const pot = this.world?.forgeRefs?.cruciblePot;

      if (st.coolingOutAnim && !st.coolingOutAnim.done) {
        const ca = st.coolingOutAnim;
        ca.elapsed += dt;
        const k = Math.min(1, ca.elapsed / ca.duration);
        if (pot) {
          st.curTiltAngle = THREE.MathUtils.lerp(st.curTiltAngle || 0, 0, Math.min(1, dt * 8));
          const qFlipY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
          const qTiltZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), st.curTiltAngle);
          pot.quaternion.copy(qTiltZ).multiply(qFlipY);
          pot.position.y += dt * 0.32;
        }
        st.mold.updateFill(1.0, st.coolRatio, k);
        if (k >= 1) {
          ca.done = true;
          ca.onComplete?.();
        }
        return;
      }

      // Smoothly carry pot from hearth out over casting mold during first 0.85s
      if (st.carryT < 1) {
        st.carryT = Math.min(1, st.carryT + dt / st.carryDuration);
        const e = cubicInOut(st.carryT);
        if (pot) {
          pot.position.lerpVectors(st.pourStartPos, st.pourHoverPos, e);
          pot.position.y += Math.sin(e * Math.PI) * 0.18;
        }
      }

      if (pot) {
        const targetRotZ = -st.tiltNorm * 1.42; // 0..81 deg tilt toward +X mold
        st.curTiltAngle = THREE.MathUtils.lerp(st.curTiltAngle || 0, targetRotZ, Math.min(1, dt * 12));
        const qFlipY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
        const qTiltZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), st.curTiltAngle);
        pot.quaternion.copy(qTiltZ).multiply(qFlipY);
        pot.updateMatrixWorld(true);

        if (st.potLiquid) {
          st.potLiquid.visible = st.fillNorm < 0.97;
          st.potLiquid.position.y = 0.16 - st.fillNorm * 0.1;
          st.potLiquid.scale.y = Math.max(0.2, 1 - st.fillNorm * 0.75);
        }

        const pouring = st.carryT >= 0.6 && st.tiltNorm >= 0.16 && st.fillNorm < 1;
        if (pouring) {
          // GLB spout 194 is at local (-0.24, 0.25, 0); with Y flipped PI, local -X projects to +X world toward mold!
          const spoutWorld = pot.localToWorld(new THREE.Vector3(-0.24, 0.25, 0));
          const moldCavityWorld = new THREE.Vector3(
            0.26 + (st.isOverflow ? 0.26 : 0),
            0.91 + st.fillNorm * 0.055,
            -1.10 + (st.isOverflow ? (Math.sin((elapsed || 0) * 9) * 0.12) : 0)
          );
          const streamRad = st.isOverflow ? 0.036 : st.isCoolingDribble ? 0.013 : 0.024;
          this._rebuildPourStream(spoutWorld, moldCavityWorld, streamRad, st.coolRatio);

          st.splashTimer += dt;
          if (st.splashTimer > (st.isOverflow ? 0.04 : 0.09)) {
            st.splashTimer = 0;
            const col = st.isCoolingDribble ? '#EA580C' : st.isOverflow ? '#FEF08A' : (st.alloy.primaryColor || '#FBBF24');
            const count = st.isOverflow ? 4 : 2;
            for (let i = 0; i < count; i++) {
              this._spawnFxParticle(
                this.dropletGeo,
                col,
                moldCavityWorld.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.08, 0.02, (Math.random() - 0.5) * 0.08)),
                new THREE.Vector3(
                  (Math.random() - 0.3) * (st.isOverflow ? 2.6 : 1.1),
                  0.8 + Math.random() * (st.isOverflow ? 1.8 : 0.9),
                  (Math.random() - 0.5) * (st.isOverflow ? 2.2 : 1.0)
                ),
                { gravity: 8.5, maxLife: 0.48, scale: st.isOverflow ? 1.25 : 0.85, additive: !st.isCoolingDribble }
              );
            }
          }
        } else {
          st.streamMesh.visible = false;
        }
      }

      st.mold.updateFill(st.fillNorm, st.coolRatio, 0);
      return;
    }

    if (this.mode === 'anvil_shape' && this.anvilShapeState) {
      const st = this.anvilShapeState;
      const idleBob = Math.sin((elapsed || 0) * 3.2) * 0.024;

      if (st.swingAnim) {
        const sa = st.swingAnim;
        sa.elapsed += dt;
        const p = Math.min(1, sa.elapsed / sa.duration);

        if (p < 0.34) {
          const k = p / 0.34;
          const ease = k * k;
          st.hammerPivot.position.set(
            THREE.MathUtils.lerp(0.32, sa.targetLocal.x + 0.04, ease),
            THREE.MathUtils.lerp(0.44, sa.targetLocal.y + 0.14, ease),
            THREE.MathUtils.lerp(0.14, sa.targetLocal.z + 0.02, ease)
          );
          st.hammerPivot.rotation.set(0, 0, ease * 1.12);
        } else {
          if (!sa.impacted) {
            sa.impacted = true;
            st.recoil = 1.0;
            this.camState.shakeMag = 0.024;
            sound.playAnvilHammer(sa.hitNum);
            window.AndroidBridge?.vibrate?.(42, 205);

            // Real 3D BufferGeometry vertex indentation + progressive silhouette shaping!
            st.billet.applyDeformation(sa.billetLocalHit, sa.hitNum);

            st.impactLight.position.set(sa.targetLocal.x, sa.targetLocal.y + 0.18, sa.targetLocal.z + 0.1);
            st.impactLight.intensity = 9.0;

            for (let i = 0; i < 20; i++) {
              const col = i % 3 === 0 ? '#FEF08A' : i % 2 === 0 ? '#FBBF24' : '#F97316';
              this._spawnFxParticle(
                this.sparkGeo,
                col,
                sa.worldHitPoint.clone().add(new THREE.Vector3(0, 0.02, 0)),
                new THREE.Vector3(
                  (Math.random() - 0.5) * 4.2,
                  1.1 + Math.random() * 2.4,
                  (Math.random() - 0.5) * 4.2
                ),
                { gravity: 9.5, maxLife: 0.38, scale: 1.0, additive: true, orientToVel: true }
              );
            }

            const ringMesh = new THREE.Mesh(
              new THREE.TorusGeometry(0.1, 0.012, 6, 20),
              new THREE.MeshBasicMaterial({
                color: '#FDE047',
                transparent: true,
                opacity: 0.95,
                blending: THREE.AdditiveBlending,
              })
            );
            ringMesh.position.copy(sa.worldHitPoint).add(new THREE.Vector3(0, 0.02, 0));
            ringMesh.rotation.x = Math.PI / 2;
            this.scene.add(ringMesh);
            st.rings.push({ mesh: ringMesh, age: 0 });
          }

          const k = (p - 0.34) / 0.66;
          const easeOut = 1 - Math.pow(1 - k, 2);
          st.hammerPivot.position.set(
            THREE.MathUtils.lerp(sa.targetLocal.x + 0.04, 0.32, easeOut),
            THREE.MathUtils.lerp(sa.targetLocal.y + 0.14, 0.44, easeOut),
            THREE.MathUtils.lerp(sa.targetLocal.z + 0.02, 0.14, easeOut)
          );
          st.hammerPivot.rotation.set(0, 0, (1 - easeOut) * 1.12);

          if (p >= 1) st.swingAnim = null;
        }
      } else {
        st.hammerPivot.position.set(0.32, 0.44 + idleBob, 0.14);
        st.hammerPivot.rotation.set(0, 0, 0);
      }

      if (st.recoil > 0) {
        st.recoil = Math.max(0, st.recoil - dt * 6.5);
        const sq = Math.sin(st.recoil * Math.PI) * 0.14;
        st.billet.mesh.scale.set(1 + sq * 0.45, 1 - sq, 1 + sq * 0.45);
      } else {
        st.billet.mesh.scale.set(1, 1, 1);
      }
      st.impactLight.intensity = Math.max(0, st.impactLight.intensity - dt * 26);

      for (let i = st.rings.length - 1; i >= 0; i--) {
        const rg = st.rings[i];
        rg.age += dt;
        if (rg.age >= 0.38) {
          this.scene.remove(rg.mesh);
          rg.mesh.geometry.dispose();
          rg.mesh.material.dispose();
          st.rings.splice(i, 1);
          continue;
        }
        rg.mesh.scale.setScalar(1 + rg.age * 5.2);
        rg.mesh.material.opacity = Math.max(0, 0.95 - rg.age * 2.5);
      }
      return;
    }

    if (this.mode === 'grind') {
      const targetLift = this.grindInContact ? -0.018 : 0.068;
      this.grindContactLift = THREE.MathUtils.lerp(this.grindContactLift, targetLift, Math.min(1, dt * 14));
      const jitter = this.grindInContact ? (Math.random() - 0.5) * 0.006 : 0;
      const slideX = this.grindInContact ? Math.sin((elapsed || 0) * 3.4) * 0.038 : 0;
      this.grindWeaponHolder.position.y = 1.195 + this.grindContactLift + jitter;
      this.grindWeaponHolder.position.x = slideX + jitter;

      if (this.grindInContact) {
        this._spawnTangentGrindSparks(3);
        this.grindLight.intensity = 5.5 + Math.random() * 4.5;
      } else {
        this.grindLight.intensity = Math.max(0, this.grindLight.intensity - dt * 28);
      }

      for (let i = this.grindSparks.length - 1; i >= 0; i--) {
        const sp = this.grindSparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          this.scene.remove(sp.mesh);
          sp.mesh.material.dispose();
          this.grindSparks.splice(i, 1);
          continue;
        }
        sp.vel.y -= 9.8 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        const fade = 1 - sp.life / sp.maxLife;
        sp.mesh.material.opacity = fade;
        sp.mesh.scale.set(1, 1, 0.5 + fade);
      }
    } else if (this.mode === 'armor_hammer' && this.armorHammerState) {
      const st = this.armorHammerState;
      const idleBob = Math.sin((elapsed || 0) * 3.2) * 0.03;

      if (st.swingPhase >= 0) {
        st.swingPhase += dt * 4.2;
        if (st.swingPhase < 0.32) {
          const p = st.swingPhase / 0.32;
          const ease = p * p;
          st.hammerPivot.position.set(0.36 - ease * 0.34, 0.52 - ease * 0.34, 0.14 - ease * 0.06);
          st.hammerPivot.rotation.set(0, 0, ease * 1.15);
        } else {
          if (!st.impactTriggered) {
            st.impactTriggered = true;
            st.recoil = 1.0;
            sound.playArmorAnvilImpact(st.hitQuality);
            const isCrit = st.hitQuality === 'perfect' || st.hitQuality === 'great';
            st.impactLight.intensity = isCrit ? 9.5 : 5.5;
            st.impactLight.color.set(st.hitQuality === 'perfect' ? '#E879F9' : '#FBBF24');

            const sparkY = st.sparkWorldY || 1.36;
            const impactOrigin = new THREE.Vector3(0.04, sparkY, -0.3);
            const spCount = st.hitQuality === 'perfect' ? 22 : st.hitQuality === 'great' ? 16 : 10;
            for (let i = 0; i < spCount; i++) {
              const col = st.hitQuality === 'perfect' && i % 2 === 0 ? '#E879F9' : i % 3 === 0 ? '#FEF08A' : '#FB923C';
              const m = new THREE.Mesh(
                this.sparkGeo,
                new THREE.MeshBasicMaterial({
                  color: col,
                  transparent: true,
                  opacity: 1,
                  blending: THREE.AdditiveBlending,
                  depthWrite: false,
                })
              );
              m.position.copy(impactOrigin);
              const vel = new THREE.Vector3(
                (Math.random() - 0.5) * 4.4,
                1.2 + Math.random() * 2.8,
                (Math.random() - 0.5) * 3.8
              );
              m.lookAt(impactOrigin.clone().add(vel));
              this.scene.add(m);
              st.sparks.push({ mesh: m, vel, life: 0, maxLife: 0.32 + Math.random() * 0.2 });
            }

            const ringMesh = new THREE.Mesh(
              new THREE.TorusGeometry(0.16, 0.015, 6, 20),
              new THREE.MeshBasicMaterial({
                color: st.hitQuality === 'perfect' ? '#E879F9' : '#FBBF24',
                transparent: true,
                opacity: 0.95,
                blending: THREE.AdditiveBlending,
              })
            );
            ringMesh.position.set(0.04, sparkY - 0.02, -0.3);
            ringMesh.rotation.x = Math.PI / 2 - 0.2;
            this.scene.add(ringMesh);
            st.rings.push({ mesh: ringMesh, age: 0 });
          }

          const p = Math.min(1, (st.swingPhase - 0.32) / 0.68);
          const easeOut = 1 - Math.pow(1 - p, 2);
          st.hammerPivot.position.set(0.02 + easeOut * 0.34, 0.18 + easeOut * 0.34, 0.08 + easeOut * 0.06);
          st.hammerPivot.rotation.set(0, 0, (1 - easeOut) * 1.15);
          if (st.swingPhase >= 1) st.swingPhase = -1;
        }
      } else {
        st.hammerPivot.position.set(0.36, 0.52 + idleBob, 0.14);
        st.hammerPivot.rotation.set(0, 0, 0);
      }

      if (st.recoil > 0) {
        st.recoil = Math.max(0, st.recoil - dt * 5.8);
        const sq = Math.sin(st.recoil * Math.PI) * 0.14;
        st.armorPivot.scale.set(1 + sq * 0.7, 1 - sq, 1 + sq * 0.7);
      } else {
        st.armorPivot.scale.set(1, 1, 1);
      }
      st.impactLight.intensity = Math.max(0, st.impactLight.intensity - dt * 26);

      for (let i = st.sparks.length - 1; i >= 0; i--) {
        const sp = st.sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          this.scene.remove(sp.mesh);
          sp.mesh.material.dispose();
          st.sparks.splice(i, 1);
          continue;
        }
        sp.vel.y -= 9.5 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mesh.material.opacity = 1 - sp.life / sp.maxLife;
      }

      for (let i = st.rings.length - 1; i >= 0; i--) {
        const rg = st.rings[i];
        rg.age += dt;
        if (rg.age >= 0.42) {
          this.scene.remove(rg.mesh);
          rg.mesh.geometry.dispose();
          rg.mesh.material.dispose();
          st.rings.splice(i, 1);
          continue;
        }
        rg.mesh.scale.setScalar(1 + rg.age * 5.2);
        rg.mesh.material.opacity = Math.max(0, 0.95 - rg.age * 2.3);
      }
    } else if (this.mode === 'quench' && this.quenchState) {
      const st = this.quenchState;

      // Animate ripples
      for (let i = st.ripples.length - 1; i >= 0; i--) {
        const rg = st.ripples[i];
        rg.age += dt;
        if (rg.age >= rg.maxAge) {
          this.scene.remove(rg.mesh);
          rg.mesh.geometry.dispose();
          rg.mesh.material.dispose();
          st.ripples.splice(i, 1);
          continue;
        }
        const k = rg.age / rg.maxAge;
        rg.mesh.scale.setScalar(1 + k * 2.8);
        rg.mesh.material.opacity = 0.85 * (1 - k);
      }

      if (st.phase === 'ready') {
        st.itemPivot.rotation.y = Math.sin((elapsed || 0) * 1.4) * 0.14;
        if (!st.dragging && st.curY > st.waterWorld.y + 0.02) {
          st.curY = THREE.MathUtils.lerp(st.curY, st.topY + Math.sin((elapsed || 0) * 2.4) * 0.02, Math.min(1, dt * 4));
          st.holder.position.y = st.curY;
        }
      } else if (st.phase === 'boiling') {
        st.quenchProg = Math.min(1, st.quenchProg + dt * 0.72);
        const cool = Math.min(1, st.quenchProg * 1.15);

        // Cool item material from fiery hot red -> gleaming metallic alloy
        const hotCol = new THREE.Color('#FB923C');
        const hotEm = new THREE.Color('#FF4500');
        for (const bm of st.bladeMats) {
          bm.mat.color.copy(hotCol).lerp(bm.targetColor, cool);
          bm.mat.emissive.copy(hotEm).lerp(bm.targetEmissive, cool);
          bm.mat.emissiveIntensity = THREE.MathUtils.lerp(1.45, bm.targetEmissiveInt, cool);
          bm.mat.roughness = THREE.MathUtils.lerp(0.48, bm.targetRoughness, cool);
          bm.mat.metalness = THREE.MathUtils.lerp(0.55, bm.targetMetalness, cool);
        }

        // Dense rising white 3D steam puffs + bubbling water ripples!
        st.steamAcc += dt;
        if (st.steamAcc > 0.045) {
          st.steamAcc = 0;
          const puffOrigin = st.waterWorld.clone().add(
            new THREE.Vector3((Math.random() - 0.5) * 0.28, 0.03, (Math.random() - 0.5) * 0.28)
          );
          this._spawnFxParticle(
            this.steamGeo,
            '#F8FAFC',
            puffOrigin,
            new THREE.Vector3((Math.random() - 0.5) * 0.45, 0.95 + Math.random() * 0.8, (Math.random() - 0.5) * 0.45),
            { gravity: -0.45, growRate: 2.2, maxLife: 0.95, scale: 0.75, opacity: 0.52, transparentNoDepth: true }
          );
          if (Math.random() < 0.35) {
            this._spawnQuenchRipple(st.waterWorld, '#E0F2FE');
          }
        }
        st.steamGlow.intensity = 2.8 + Math.sin((elapsed || 0) * 18) * 0.7;
        st.onProgress?.(st.quenchProg, 'boiling');

        if (st.quenchProg >= 1) {
          st.phase = 'lifting';
          st.liftTimer = 0;
          st.onProgress?.(1, 'lifting');
          sound.playEnhanceSuccess(1);
        }
      } else if (st.phase === 'lifting') {
        st.liftTimer += dt;
        const k = Math.min(1, st.liftTimer / 0.88);
        const e = cubicInOut(k);
        st.curY = THREE.MathUtils.lerp(st.submergedY, st.topY - 0.04, e);
        st.holder.position.y = st.curY;
        st.tongs.group.position.y = THREE.MathUtils.lerp(0.22, 0.58, Math.max(0, (k - 0.55) / 0.45));
        st.tongs.group.traverse((o) => {
          if (o.material) {
            o.material.transparent = true;
            o.material.opacity = 1 - Math.max(0, (k - 0.65) / 0.35);
          }
        });
        st.steamGlow.intensity = Math.max(0, 2.5 * (1 - k));
        if (k >= 1) {
          st.tongs.group.visible = false;
          st.phase = 'showcase';
          st.showcaseTimer = 0;
          st.onProgress?.(1, 'showcase');
        }
      } else if (st.phase === 'showcase') {
        st.showcaseTimer += dt;
        st.itemPivot.rotation.y += dt * 2.6;
        if (Math.random() < 0.35) {
          this._spawnFxParticle(
            this.dropletGeo,
            '#FDE047',
            st.holder.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3)),
            new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8),
            { gravity: -0.3, maxLife: 0.5, scale: 0.7, additive: true }
          );
        }
        if (st.showcaseTimer >= 0.9) {
          st.phase = 'done';
          st.onComplete?.();
        }
      }
    } else if (this.mode === 'enhance' && this.enhanceState) {
      const st = this.enhanceState;
      const t = elapsed || 0;
      const lv = st.currentItem?.enhanceLevel || 0;

      st.runeRing.rotation.z += dt * (0.9 + lv * 0.25);
      st.innerRing.rotation.z -= dt * (1.4 + lv * 0.3);
      st.itemPivot.position.y = st.padLocal.y + 0.14 + Math.sin(t * 2.8) * 0.028;
      st.itemPivot.rotation.y += dt * (0.65 + lv * 0.12);

      if (st.hammerAnim) {
        const ha = st.hammerAnim;
        ha.elapsed += dt;
        const p = Math.min(1, ha.elapsed / ha.duration);
        const strikeTarget = new THREE.Vector3(st.padLocal.x + 0.04, st.padLocal.y + 0.18, st.padLocal.z + 0.04);

        if (p < 0.36) {
          const k = p / 0.36;
          const ease = k * k;
          st.hammerPivot.position.lerpVectors(st.idlePos, strikeTarget, ease);
          st.hammerPivot.rotation.set(0, 0, ease * 1.18);
        } else {
          if (!ha.impacted) {
            ha.impacted = true;
            st.recoil = 1.0;
            st.holder.updateMatrixWorld(true);
            const impactWorld = st.holder.localToWorld(st.itemPivot.position.clone());
            ha.onImpact?.();

            if (ha.outcome === 'success') {
              this.camState.shakeMag = 0.032;
              st.enhanceLight.intensity = 10.5;
              this.setEnhanceItem(ha.updatedItem);
              for (let i = 0; i < 28; i++) {
                const col = i % 3 === 0 ? '#FEF08A' : i % 2 === 0 ? '#E879F9' : '#38BDF8';
                this._spawnFxParticle(
                  this.sparkGeo,
                  col,
                  impactWorld.clone(),
                  new THREE.Vector3((Math.random() - 0.5) * 4.8, 1.2 + Math.random() * 2.8, (Math.random() - 0.5) * 4.8),
                  { gravity: 8.5, maxLife: 0.48, scale: 1.1, additive: true, orientToVel: true }
                );
              }
              for (let r = 0; r < 2; r++) {
                const ringMesh = new THREE.Mesh(
                  new THREE.TorusGeometry(0.16 + r * 0.08, 0.016, 6, 24),
                  new THREE.MeshBasicMaterial({
                    color: r === 0 ? '#E879F9' : '#FEF08A',
                    transparent: true,
                    opacity: 0.95,
                    blending: THREE.AdditiveBlending,
                  })
                );
                ringMesh.position.copy(impactWorld);
                ringMesh.rotation.x = Math.PI / 2;
                this.scene.add(ringMesh);
                st.rings.push({ mesh: ringMesh, age: 0 });
              }
              for (let b = 0; b < 4; b++) {
                const pts = [];
                let bx = impactWorld.x;
                let by = impactWorld.y;
                let bz = impactWorld.z;
                for (let s = 0; s < 5; s++) {
                  pts.push(new THREE.Vector3(bx, by, bz));
                  bx += (Math.random() - 0.5) * 0.34;
                  by += 0.14 + Math.random() * 0.2;
                  bz += (Math.random() - 0.5) * 0.34;
                }
                const line = new THREE.Line(
                  new THREE.BufferGeometry().setFromPoints(pts),
                  new THREE.LineBasicMaterial({ color: b % 2 === 0 ? '#FDE047' : '#E879F9', transparent: true, opacity: 1 })
                );
                this.scene.add(line);
                st.bolts.push({ line, age: 0 });
              }
            } else if (ha.outcome === 'shatter') {
              this.camState.shakeMag = 0.058;
              st.enhanceLight.color.set('#EF4444');
              st.enhanceLight.intensity = 11.0;
              this.setEnhanceItem(null);
              const shardGeo = new THREE.OctahedronGeometry(0.055, 0);
              for (let s = 0; s < 14; s++) {
                const sm = new THREE.Mesh(
                  shardGeo.clone(),
                  flatMat(s % 2 === 0 ? '#9CA3AF' : '#EF4444', { metalness: 0.72, roughness: 0.35 })
                );
                sm.position.copy(impactWorld);
                sm.scale.set(0.7 + Math.random() * 0.8, 0.5 + Math.random() * 0.7, 0.7 + Math.random() * 0.8);
                this.scene.add(sm);
                st.debris.push({
                  mesh: sm,
                  vel: new THREE.Vector3((Math.random() - 0.5) * 5.2, 1.6 + Math.random() * 3.0, (Math.random() - 0.5) * 5.2),
                  ang: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
                  life: 0,
                });
              }
              shardGeo.dispose();
              for (let i = 0; i < 20; i++) {
                this._spawnFxParticle(
                  this.sparkGeo,
                  i % 2 === 0 ? '#EF4444' : '#FCA5A5',
                  impactWorld.clone(),
                  new THREE.Vector3((Math.random() - 0.5) * 4.4, 1.0 + Math.random() * 2.4, (Math.random() - 0.5) * 4.4),
                  { gravity: 9.0, maxLife: 0.45, scale: 1.0, additive: true, orientToVel: true }
                );
              }
            } else {
              // Downgrade
              this.camState.shakeMag = 0.025;
              st.enhanceLight.intensity = 5.5;
              this.setEnhanceItem(ha.updatedItem);
              for (let i = 0; i < 12; i++) {
                this._spawnFxParticle(
                  this.steamGeo,
                  '#94A3B8',
                  impactWorld.clone(),
                  new THREE.Vector3((Math.random() - 0.5) * 1.8, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 1.8),
                  { gravity: 0.8, growRate: 1.4, maxLife: 0.55, scale: 0.65, opacity: 0.5 }
                );
              }
            }
          }

          const k = (p - 0.36) / 0.64;
          const easeOut = 1 - Math.pow(1 - k, 2);
          st.hammerPivot.position.lerpVectors(strikeTarget, st.idlePos, easeOut);
          st.hammerPivot.rotation.set(0, 0, (1 - easeOut) * 1.18);
          if (p >= 1) st.hammerAnim = null;
        }
      } else {
        st.hammerPivot.position.copy(st.idlePos);
        st.hammerPivot.position.y += Math.sin(t * 3.0) * 0.025;
        st.hammerPivot.rotation.set(0, 0, 0);
      }

      if (st.recoil > 0) {
        st.recoil = Math.max(0, st.recoil - dt * 6.0);
        const sq = Math.sin(st.recoil * Math.PI) * 0.16;
        st.itemPivot.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
      } else {
        st.itemPivot.scale.set(1, 1, 1);
      }

      const targetLight = 1.9 + lv * 0.38;
      st.enhanceLight.intensity = THREE.MathUtils.lerp(st.enhanceLight.intensity, targetLight, Math.min(1, dt * 6));

      for (let i = st.rings.length - 1; i >= 0; i--) {
        const rg = st.rings[i];
        rg.age += dt;
        if (rg.age >= 0.45) {
          this.scene.remove(rg.mesh);
          rg.mesh.geometry.dispose();
          rg.mesh.material.dispose();
          st.rings.splice(i, 1);
          continue;
        }
        rg.mesh.scale.setScalar(1 + rg.age * 5.8);
        rg.mesh.material.opacity = Math.max(0, 0.95 - rg.age * 2.1);
      }

      for (let i = st.bolts.length - 1; i >= 0; i--) {
        const lb = st.bolts[i];
        lb.age += dt;
        if (lb.age >= 0.42) {
          this.scene.remove(lb.line);
          lb.line.geometry.dispose();
          lb.line.material.dispose();
          st.bolts.splice(i, 1);
          continue;
        }
        lb.line.material.opacity = Math.max(0, 1 - lb.age * 2.4);
      }

      for (let i = st.debris.length - 1; i >= 0; i--) {
        const d = st.debris[i];
        d.life += dt;
        d.vel.y -= 9.8 * dt;
        d.mesh.position.addScaledVector(d.vel, dt);
        if (d.mesh.position.y < 0.05) {
          d.mesh.position.y = 0.05;
          d.vel.y *= -0.35;
          d.vel.x *= 0.7;
          d.vel.z *= 0.7;
        }
        d.mesh.rotation.x += d.ang.x * dt;
        d.mesh.rotation.y += d.ang.y * dt;
        if (d.life >= 1.8) {
          this.scene.remove(d.mesh);
          d.mesh.geometry.dispose();
          d.mesh.material.dispose();
          st.debris.splice(i, 1);
        }
      }
    } else if (this.mode === 'trial' && this.trialState) {
      this.trialState.elapsed += dt;
      this.trialState.tick(dt, this.trialState.elapsed);
      if (this.trialState.elapsed >= this.trialState.duration) {
        const done = this.trialState.onComplete;
        this.trialState.cleanup();
        this.trialState = null;
        this.endForgeSession(true);
        done?.();
      }
    }
  }
}

