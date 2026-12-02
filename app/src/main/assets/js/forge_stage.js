import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { createForgedItemMesh, createHammerMesh, flatMat } from './meshes.js';

function createGrindstoneTextures() {
  const colCanvas = document.createElement('canvas');
  colCanvas.width = 256;
  colCanvas.height = 128;
  const cCtx = colCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 128;
  const bCtx = bumpCanvas.getContext('2d');

  cCtx.fillStyle = '#6B7280';
  cCtx.fillRect(0, 0, 256, 128);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 128);

  // Rough speckled carborundum abrasive stone grit & radial wear bands
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 128;
    const v = 70 + Math.floor(Math.random() * 95);
    cCtx.fillStyle = `rgb(${v}, ${v + 3}, ${v + 7})`;
    cCtx.fillRect(x, y, 2, 2);

    const bv = 55 + Math.floor(Math.random() * 150);
    bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }
  // Subtle grooves to accentuate high-speed rotation
  for (let row = 8; row < 256; row += 22) {
    cCtx.fillStyle = 'rgba(30, 41, 59, 0.35)';
    cCtx.fillRect(row, 0, 3, 128);
    bCtx.fillStyle = '#303030';
    bCtx.fillRect(row, 0, 3, 128);
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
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
      // Woven straw / wood grain streaks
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
  // Crisp grid border lines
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

    this.mode = null; // null | 'grind' | 'trial'
    this.savedView = null;

    // Grindstone state
    this.grindGroup = null;
    this.grindWheel = null;
    this.grindWeaponHolder = null;
    this.grindBladeMats = [];
    this.grindLight = null;
    this.grindInContact = false;
    this.grindPerf = 0;
    this.grindContactLift = 0.12;
    this.grindSparks = [];
    this.grindSparkGeo = new THREE.BoxGeometry(0.016, 0.016, 0.065);

    // Armor hammer station state (Step 5B)
    this.armorHammerState = null;

    // Trial cutscene state
    this.trialState = null;

    this._buildPermanentGrindStation();
  }

  isActive() {
    return this.mode !== null;
  }

  isLockedCutscene() {
    return this.mode === 'trial';
  }

  _buildPermanentGrindStation() {
    const g = new THREE.Group();
    g.position.set(2.55, 0, -6.15);

    const woodMat = flatMat('#6B3F22', { roughness: 0.85 });
    const ironMat = flatMat('#334155', { metalness: 0.8, roughness: 0.35 });

    // Wooden stand + water drip trough below wheel
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.72), woodMat);
    base.position.y = 0.36;
    const trough = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.56), flatMat('#1E293B', { roughness: 0.6 }));
    trough.position.set(0, 0.78, 0);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.18), ironMat);
    legL.position.set(-0.22, 0.96, 0);
    const legR = legL.clone();
    legR.position.x = 0.22;
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.58, 10), ironMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.y = 1.12;

    // Spinning rough-grey abrasive cylinder stone
    const { map, bumpMap } = createGrindstoneTextures();
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#9CA3AF',
      map,
      bumpMap,
      bumpScale: 0.025,
      roughness: 0.92,
      metalness: 0.08,
    });
    this.grindWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 28), stoneMat);
    this.grindWheel.rotation.z = Math.PI / 2;
    this.grindWheel.position.y = 1.12;

    // Holder positioned above wheel top rim (y = 1.50)
    this.grindWeaponHolder = new THREE.Group();
    this.grindWeaponHolder.position.set(0, 1.56, 0.02);

    // Dynamic spark light at contact point
    this.grindLight = new THREE.PointLight('#FBBF24', 0, 5.5, 1.2);
    this.grindLight.position.set(0, 1.52, 0.12);

    g.add(base, trough, legL, legR, axle, this.grindWheel, this.grindWeaponHolder, this.grindLight);
    this.scene.add(g);
    this.grindGroup = g;

    // Small collider around grindstone
    this.world._addCollider(2.0, 3.1, -6.65, -5.65);
  }

  _saveCameraAndVM() {
    if (!this.savedView) {
      this.savedView = {
        pos: this.controller.position.clone(),
        yaw: this.controller.yaw,
        pitch: this.controller.pitch,
      };
    }
    this.controller.viewmodelRoot.visible = false;
  }

  _restoreCameraAndVM() {
    if (this.savedView) {
      this.controller.position.copy(this.savedView.pos);
      this.controller.yaw = this.savedView.yaw;
      this.controller.pitch = this.savedView.pitch;
      this.savedView = null;
    }
    this.controller.viewmodelRoot.visible = true;
    this.controller.refreshViewmodel();
  }

  // ============================================================================
  // STEP 5: 3D GRINDING WHEEL + TANGENT SPARK PARTICLE SYSTEM
  // ============================================================================
  enterGrindView(previewItem) {
    this._saveCameraAndVM();
    this.mode = 'grind';
    this.grindInContact = false;
    this.grindPerf = 0;
    this.grindContactLift = 0.12;

    this._clearGrindPreview();

    if (previewItem) {
      const weaponMesh = createForgedItemMesh(previewItem);
      weaponMesh.scale.setScalar(0.78);
      // Orient blade horizontally flush across the top wheel rim
      weaponMesh.rotation.set(0.06, 0.0, -Math.PI / 2 + 0.02);
      weaponMesh.position.set(-0.36, -0.02, 0);

      // Start blade slightly rougher/dull, then polish shiny as Perfection increases!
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

    // Frame wheel nicely from slightly right so left dock & forge corner never clutter center
    this.camera.position.set(2.85, 1.7, -4.72);
    this.camera.lookAt(2.48, 1.3, -6.15);
  }

  updateGrindState(inContact, perfPct) {
    this.grindInContact = Boolean(inContact);
    this.grindPerf = Math.max(0, Math.min(100, perfPct || 0));

    // Polish blade dynamically from rough dull billet -> gleaming mirror sheen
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

  exitGrindView() {
    if (this.mode !== 'grind') return;
    this._clearGrindPreview();
    this.mode = null;
    this._restoreCameraAndVM();
  }

  _spawnTangentGrindSparks(count) {
    // Wheel at (2.55, 1.12, -6.15), spinning rapidly toward +Z / -Z tangent at top rim (y = 1.50)
    const origin = new THREE.Vector3(
      2.55 + (Math.random() - 0.5) * 0.14,
      1.5,
      -6.15 + (Math.random() - 0.5) * 0.04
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
      const mesh = new THREE.Mesh(this.grindSparkGeo, mat);
      mesh.position.copy(origin);

      // Shoot forward/sideways along upper tangent of spinning cylinder (+Z toward viewer-right/left spray)
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 2.2,
        0.55 + Math.random() * 1.45,
        2.8 + Math.random() * 2.6
      );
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
    this._saveCameraAndVM();
    this.exitArmorHammerView(true);
    this.mode = 'armor_hammer';

    // Forge Anvil Top is at world (-0.9, 0.87, -4.15)
    const anvilCenter = new THREE.Vector3(-0.9, 0.88, -4.15);
    const holder = new THREE.Group();
    holder.position.copy(anvilCenter);
    this.scene.add(holder);

    const armorPivot = new THREE.Group();
    const armorMats = [];
    if (previewItem) {
      const armorMesh = createForgedItemMesh(previewItem);
      armorMesh.scale.setScalar(1.18);
      // Tilt slightly forward toward viewer so armor silhouette reads heroically on the anvil
      armorMesh.rotation.set(-0.22, 0.28, 0);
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

    // 3D Blacksmith Hammer hovering ready to strike right onto the armor
    const hammerPivot = new THREE.Group();
    hammerPivot.position.set(0.36, 0.52, 0.14);
    const hammerMesh = createHammerMesh();
    hammerMesh.scale.setScalar(1.18);
    // Pivot near handle grip so head arcs down directly onto armor center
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
      swingPhase: -1, // -1 idle, 0..1 active hammer strike
      impactTriggered: false,
      hitQuality: 'good',
      perf: 0,
      recoil: 0,
      sparks: [],
      rings: [],
    };

    // Frame Forge Anvil & Armor cleanly in center of viewport
    this.camera.position.set(-0.9, 1.85, -2.55);
    this.camera.lookAt(-0.9, 1.08, -4.15);
  }

  triggerArmorHammerHit(perfPct, grade = 'good') {
    const st = this.armorHammerState;
    if (!st || this.mode !== 'armor_hammer') return;
    st.swingPhase = 0;
    st.impactTriggered = false;
    st.hitQuality = grade;
    st.perf = Math.max(0, Math.min(100, perfPct || 0));

    // Progressively polish armor metal sheen with perfection %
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

  exitArmorHammerView(keepMode = false) {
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
    if (!keepMode && this.mode === 'armor_hammer') {
      this.mode = null;
      this._restoreCameraAndVM();
    }
  }

  // ============================================================================
  // STEP 6: 1.5s FIRST-PERSON EQUIPMENT TRIAL CUTSCENE
  // ============================================================================
  runTrialCutscene(item, onComplete) {
    this._saveCameraAndVM();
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

    // Place camera at Trial Zone next to Forge (x = 3.25) looking toward -Z
    const camPos = new THREE.Vector3(3.25, 1.6, -2.5);
    this.camera.position.copy(camPos);
    this.camera.lookAt(3.25, 1.36, -5.2);

    if (item.category === 'weapon') {
      // 1. Checkered straw/wood pillar dummy at (3.25, 0, -4.25)
      const dummyGroup = new THREE.Group();
      dummyGroup.position.set(3.25, 0, -4.25);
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

      // Crack seam mesh (hidden until impact if low perfection)
      const crackBand = new THREE.Mesh(
        new THREE.TorusGeometry(0.245, 0.018, 6, 16),
        new THREE.MeshBasicMaterial({ color: '#1C1917' })
      );
      crackBand.rotation.set(Math.PI / 2 + 0.25, 0, 0.2);
      crackBand.position.y = 1.14;
      crackBand.visible = false;
      dummyGroup.add(crackBand);

      // 2. First-person weapon mounted in camera space
      const handWeapon = new THREE.Group();
      const mesh = createForgedItemMesh(item);
      mesh.scale.setScalar(0.88);
      handWeapon.add(mesh);
      handWeapon.position.set(0.42, -0.32, -0.58);
      handWeapon.rotation.set(0.25, -0.2, 0.35);
      registerTemp(handWeapon, this.camera);

      // 3. Alloy-colored Slash Trail arc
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
          // Swing curve: wind-up (0..0.28), fast diagonal slash (0.28..0.60), follow-through
          if (t < 0.28) {
            const p = t / 0.28;
            handWeapon.position.set(0.42 + p * 0.14, -0.32 + p * 0.26, -0.58 + p * 0.08);
            handWeapon.rotation.set(0.25 - p * 0.55, -0.2 - p * 0.45, 0.35 - p * 0.85);
          } else if (t < 0.62) {
            const p = (t - 0.28) / 0.34;
            const s = Math.sin(p * Math.PI * 0.5);
            handWeapon.position.set(0.56 - s * 0.92, -0.06 - s * 0.38, -0.5 - s * 0.18);
            handWeapon.rotation.set(-0.3 + s * 1.45, -0.65 + s * 1.3, -0.5 + s * 1.85);

            // Sweep crescent slash trail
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

            const hitPos = new THREE.Vector3(3.25, 1.15, -4.25);
            if (isHighPerf) {
              // Cleave sparks + glowing shockwave + electric lightning bolts!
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

              // Jagged lightning bolts bursting off the cut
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

          // Post-impact target reaction
          if (this.trialState.impacted) {
            if (isHighPerf) {
              const after = t - 0.46;
              // Top half slides diagonally off and tumbles to the floor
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
      // ARMOR TRIAL: Armor shield in front + Flaming Arrow incoming & deflected!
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

      // Flaming arrow flying from deep north (-7.3) toward barrier (-3.35)
      const arrowGroup = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.014, 0.56, 8),
        flatMat('#78350F')
      );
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
      arrowGroup.position.set(3.25, 1.54, -7.2);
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
            // Fire embers behind incoming arrow
            if (Math.random() < 0.7) {
              spawnBurst(arrowGroup.position.clone(), '#F97316', 1, 0.25, true);
            }
            if (arrowGroup.position.z >= -3.45 || t >= 0.54) {
              this.trialState.impacted = true;
              sound.playArmorDeflect();
              window.AndroidBridge?.vibrate?.(65, 220);

              const hitWorld = new THREE.Vector3(3.25, 1.52, -3.42);
              spawnBurst(hitWorld, '#FEF08A', 22, 1.15, true);
              spawnBurst(hitWorld, item.primaryColor || '#38BDF8', 14, 1.0, true);

              // 3 staggered concentric energy ripple waves across armor barrier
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

              // Deflect arrow violently up and out to the right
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

  update(dt, elapsed) {
    // Always spin stone wheel subtly even when idling in workshop, fast in Step 5
    if (this.grindWheel) {
      const spinSpeed = this.mode === 'grind' ? (this.grindInContact ? 26 : 16) : 1.8;
      this.grindWheel.rotation.x -= dt * spinSpeed;
    }

    if (this.mode === 'grind') {
      const targetLift = this.grindInContact ? -0.015 : 0.075;
      this.grindContactLift = THREE.MathUtils.lerp(this.grindContactLift, targetLift, Math.min(1, dt * 14));
      const jitter = this.grindInContact ? (Math.random() - 0.5) * 0.008 : 0;
      const slideX = this.grindInContact ? Math.sin((elapsed || 0) * 3.4) * 0.06 : 0;
      this.grindWeaponHolder.position.y = 1.5 + this.grindContactLift + jitter;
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
        st.swingPhase += dt * 4.2; // ~0.24s crisp strike + rebound
        if (st.swingPhase < 0.32) {
          // Fast downward slam onto the armor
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

            // Spawn 3D impact sparks off the armor on the anvil!
            const impactOrigin = new THREE.Vector3(-0.9, 1.16, -4.1);
            const spCount = st.hitQuality === 'perfect' ? 22 : st.hitQuality === 'great' ? 16 : 10;
            for (let i = 0; i < spCount; i++) {
              const col = st.hitQuality === 'perfect' && i % 2 === 0 ? '#E879F9' : i % 3 === 0 ? '#FEF08A' : '#FB923C';
              const m = new THREE.Mesh(
                this.grindSparkGeo,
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

            // Expanding anvil shockwave ring
            const ringMesh = new THREE.Mesh(
              new THREE.TorusGeometry(0.16, 0.015, 6, 20),
              new THREE.MeshBasicMaterial({
                color: st.hitQuality === 'perfect' ? '#E879F9' : '#FBBF24',
                transparent: true,
                opacity: 0.95,
                blending: THREE.AdditiveBlending,
              })
            );
            ringMesh.position.set(-0.9, 1.14, -4.1);
            ringMesh.rotation.x = Math.PI / 2 - 0.2;
            this.scene.add(ringMesh);
            st.rings.push({ mesh: ringMesh, age: 0 });
          }

          // Rebound smoothly back up to ready pose
          const p = Math.min(1, (st.swingPhase - 0.32) / 0.68);
          const easeOut = 1 - Math.pow(1 - p, 2);
          st.hammerPivot.position.set(0.02 + easeOut * 0.34, 0.18 + easeOut * 0.34, 0.08 + easeOut * 0.06);
          st.hammerPivot.rotation.set(0, 0, (1 - easeOut) * 1.15);
          if (st.swingPhase >= 1) {
            st.swingPhase = -1;
          }
        }
      } else {
        st.hammerPivot.position.set(0.36, 0.52 + idleBob, 0.14);
        st.hammerPivot.rotation.set(0, 0, 0);
      }

      // Armor anvil strike squash-and-rebound + impact light fade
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
    } else if (this.mode === 'trial' && this.trialState) {
      this.trialState.elapsed += dt;
      this.trialState.tick(dt, this.trialState.elapsed);
      if (this.trialState.elapsed >= this.trialState.duration) {
        const done = this.trialState.onComplete;
        this.trialState.cleanup();
        this.trialState = null;
        this.mode = null;
        this._restoreCameraAndVM();
        done?.();
      }
    }
  }
}
