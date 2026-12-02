import * as THREE from '../vendor/three.module.min.js';
import { MINE_TIERS } from './data.js';
import {
  createDebtCollectorNPC,
  createForgedItemMesh,
  createNameplateTexture,
  createRockMesh,
  createSignTexture,
  flatMat,
} from './meshes.js';
import { gameState } from './state.js';

export class GameWorld {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];
    this.interactables = []; // { mesh, type, label, actionText, rackIndex? }
    this.rocks = []; // { group, hp, maxHp, alive, respawnTimer, tier, basePos, shakeTime }
    this.particles = []; // { mesh, vel, life, maxLife }
    this.rackDisplays = []; // { group, mountNode, plateMesh, index }
    this.forgeEmbers = [];
    this.mineCrystalMeshes = [];
    this.mineLights = [];
    this.debtSignMesh = null;
    this.mineSignMesh = null;
    this.hemiLight = null;
    this.minePointLight = null;
    this.forgeLight = null;
    this.enhanceCrystal = null;

    this._buildLights();
    this._buildWorkshop();
    this._buildMineCavern();
    this.refreshDebtSign();
    this.refreshAllWallRacks();
    this.applyMineTierVisuals(gameState.state.activeMineTier);
  }

  _addCollider(minX, maxX, minZ, maxZ) {
    this.colliders.push({ minX, maxX, minZ, maxZ });
  }

  _registerInteractable(root, type, label, actionText, extra = {}) {
    root.traverse((obj) => {
      if (obj.isMesh) {
        obj.userData.interactable = { type, label, actionText, ...extra };
      }
    });
    this.interactables.push({ root, type, label, actionText, ...extra });
  }

  _buildLights() {
    const ambient = new THREE.AmbientLight('#FFF7ED', 0.45);
    this.scene.add(ambient);

    this.hemiLight = new THREE.HemisphereLight('#FDE68A', '#334155', 0.55);
    this.scene.add(this.hemiLight);

    const dirLight = new THREE.DirectionalLight('#FFFDF7', 0.82);
    dirLight.position.set(8, 16, 4);
    this.scene.add(dirLight);

    const fillDir = new THREE.DirectionalLight('#93C5FD', 0.32);
    fillDir.position.set(-10, 10, 12);
    this.scene.add(fillDir);

    // Warm Forge & Workshop Chandelier lights (balanced for ACESFilmicToneMapping)
    this.forgeLight = new THREE.PointLight('#FF8A33', 9.5, 20, 1.15);
    this.forgeLight.position.set(0, 2.5, -4.4);
    this.scene.add(this.forgeLight);

    const workshopCenterLight = new THREE.PointLight('#FDE6C4', 7.2, 24, 1.1);
    workshopCenterLight.position.set(0, 4.4, 1.5);
    this.scene.add(workshopCenterLight);

    const enhanceLight = new THREE.PointLight('#E879F9', 6.5, 14, 1.15);
    enhanceLight.position.set(-5.2, 2.6, -4.2);
    this.scene.add(enhanceLight);

    const upgradeLight = new THREE.PointLight('#38BDF8', 6.5, 14, 1.15);
    upgradeLight.position.set(5.5, 2.6, -4.2);
    this.scene.add(upgradeLight);

    const tunnelLight = new THREE.PointLight('#FDBA74', 6.0, 16, 1.05);
    tunnelLight.position.set(0, 3.6, 12);
    this.scene.add(tunnelLight);

    this.minePointLight = new THREE.PointLight('#6EE7B7', 15, 42, 0.85);
    this.minePointLight.position.set(0, 7.2, 25);
    this.scene.add(this.minePointLight);

    const mineDeepLight = new THREE.PointLight('#E0F2FE', 12, 38, 0.85);
    mineDeepLight.position.set(0, 7.2, 37);
    this.scene.add(mineDeepLight);
  }

  _buildWorkshop() {
    // Workshop Floor (18m x 16m: x in [-9, 9], z in [-8, 8])
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(18.4, 0.4, 16.4),
      flatMat('#5C524A', { roughness: 0.88 })
    );
    floor.position.set(0, -0.2, 0);
    this.scene.add(floor);

    // Subtle stone floor tiles pattern
    for (let tx = -7; tx <= 7; tx += 2.8) {
      for (let tz = -6; tz <= 6; tz += 2.8) {
        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(2.5, 0.04, 2.5),
          flatMat((Math.abs(tx + tz) % 2 < 1) ? '#6E6258' : '#61564D', { roughness: 0.92 })
        );
        tile.position.set(tx, 0.01, tz);
        this.scene.add(tile);
      }
    }

    // Workshop Ceiling & Beams
    const ceiling = new THREE.Mesh(
      new THREE.BoxGeometry(18.6, 0.4, 16.6),
      flatMat('#463930', { roughness: 0.9 })
    );
    ceiling.position.set(0, 5.4, 0);
    this.scene.add(ceiling);

    for (let bx = -7.5; bx <= 7.5; bx += 5) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 16), flatMat('#6B4423'));
      beam.position.set(bx, 5.0, 0);
      this.scene.add(beam);
    }

    // Perimeter Walls (North, West, East, and South split around Mine Tunnel x in [-2.4, 2.4])
    const wallMat = flatMat('#72665C', { roughness: 0.86 });
    const trimMat = flatMat('#7C4D2B', { roughness: 0.82 });

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(18.4, 5.4, 0.5), wallMat);
    northWall.position.set(0, 2.7, -8.1);
    this.scene.add(northWall);

    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.4, 16.4), wallMat);
    westWall.position.set(-9.1, 2.7, 0);
    this.scene.add(westWall);

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.4, 16.4), wallMat);
    eastWall.position.set(9.1, 2.7, 0);
    this.scene.add(eastWall);

    // South wall with archway opening x in [-2.4, 2.4]
    const southLeft = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.4, 0.5), wallMat);
    southLeft.position.set(-5.8, 2.7, 8.1);
    const southRight = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.4, 0.5), wallMat);
    southRight.position.set(5.8, 2.7, 8.1);
    const southLintel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.8, 0.6), trimMat);
    southLintel.position.set(0, 4.5, 8.1);
    this.scene.add(southLeft, southRight, southLintel);

    // Workshop Outer Colliders
    this._addCollider(-9.5, 9.5, -8.6, -7.8); // North
    this._addCollider(-9.5, -8.7, -8.5, 8.5); // West
    this._addCollider(8.7, 9.5, -8.5, 8.5); // East
    this._addCollider(-9.5, -2.3, 7.8, 8.6); // South-Left
    this._addCollider(2.3, 9.5, 7.8, 8.6); // South-Right

    // 1. LÒ RÈN CHÍNH (Forge Furnace + Anvil + Quench Trough) at (0, 0, -5.8)
    const forgeGroup = new THREE.Group();
    forgeGroup.position.set(0, 0, -5.8);
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 1.8), flatMat('#57534E'));
    hearth.position.y = 0.7;
    const hood = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.5, 4), flatMat('#292524'));
    hood.rotation.y = Math.PI / 4;
    hood.position.y = 3.2;
    const fireBed = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.35, 1.0),
      flatMat('#FF5A1F', { emissive: '#FF4500', emissiveIntensity: 1.5 })
    );
    fireBed.position.set(0, 1.32, 0.15);
    forgeGroup.add(hearth, hood, fireBed);

    // Animated embers
    for (let i = 0; i < 6; i++) {
      const ember = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        flatMat('#FBBF24', { emissive: '#FF7700', emissiveIntensity: 1.8 })
      );
      ember.position.set((i - 2.5) * 0.28, 1.55, 0.2 + (i % 2) * 0.15);
      ember.userData.baseY = 1.55;
      ember.userData.phase = i * 1.1;
      forgeGroup.add(ember);
      this.forgeEmbers.push(ember);
    }

    // Shaping Anvil in front of Forge
    const anvilBase = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.55), flatMat('#334155', { metalness: 0.7 }));
    anvilBase.position.set(-0.9, 0.28, 1.65);
    const anvilTop = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.34, 0.48), flatMat('#64748B', { metalness: 0.85 }));
    anvilTop.position.set(-0.9, 0.7, 1.65);
    forgeGroup.add(anvilBase, anvilTop);

    // Cold Water Quench Barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.4, 0.85, 8), flatMat('#6B3F22'));
    barrel.position.set(1.05, 0.43, 1.6);
    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(0.39, 0.39, 0.05, 8),
      flatMat('#38BDF8', { emissive: '#0284C7', emissiveIntensity: 0.35, roughness: 0.15 })
    );
    water.position.set(1.05, 0.84, 1.6);
    forgeGroup.add(barrel, water);

    const forgeSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.0),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('LÒ RÈN 6 BƯỚC', 'CHẾ TẠO VŨ KHÍ & GIÁP', '[E] Bắt đầu rèn', '#FB923C'),
      })
    );
    forgeSign.position.set(0, 2.35, 0.92);
    forgeGroup.add(forgeSign);

    this.scene.add(forgeGroup);
    this._registerInteractable(forgeGroup, 'forge', 'Lò Rèn 6 Bước', 'Mở Lò Rèn & Nấu Quặng');
    this._addCollider(-1.8, 1.8, -6.9, -3.7);

    // 2. ĐE CƯỜNG HÓA (Enhancement Anvil) at (-5.2, 0, -4.5)
    const enhanceGroup = new THREE.Group();
    enhanceGroup.position.set(-5.2, 0, -4.5);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.35, 6), flatMat('#312E81'));
    ped.position.y = 0.18;
    const runeAnvil = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.75, 0.65),
      flatMat('#1E1B4B', { metalness: 0.75, emissive: '#7E22CE', emissiveIntensity: 0.45 })
    );
    runeAnvil.position.y = 0.7;
    this.enhanceCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      flatMat('#E879F9', { emissive: '#D946EF', emissiveIntensity: 1.2, roughness: 0.15 })
    );
    this.enhanceCrystal.position.y = 1.45;
    const enhSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.9),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('ĐE CƯỜNG HÓA', '+1 ĐẾN +10 MẠO HIỂM', '[E] Đập Cường Hóa', '#E879F9'),
      })
    );
    enhSign.position.set(0, 2.2, 0);
    enhSign.rotation.y = 0.45;
    enhanceGroup.add(ped, runeAnvil, this.enhanceCrystal, enhSign);
    this.scene.add(enhanceGroup);
    this._registerInteractable(enhanceGroup, 'enhance', 'Đe Cường Hóa (+10)', 'Đập Cường Hóa Mạo Hiểm');
    this._addCollider(-6.2, -4.2, -5.5, -3.5);

    // 3. BÀN NÂNG CẤP CHỈ SỐ (Player Stat Upgrade Table) at (5.5, 0, -4.5)
    const upgradeGroup = new THREE.Group();
    upgradeGroup.position.set(5.5, 0, -4.5);
    const table = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 1.2), flatMat('#78350F'));
    table.position.y = 0.45;
    const matCloth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.85), flatMat('#0284C7'));
    matCloth.position.y = 0.92;
    const gemOrb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.22, 0),
      flatMat('#38BDF8', { emissive: '#0EA5E9', emissiveIntensity: 1.0 })
    );
    gemOrb.position.set(-0.45, 1.15, 0);
    const upSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.9),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('BÀN NÂNG CẤP', '4 CHỈ SỐ VĨNH VIỄN', '[E] Nâng Cấp Bản Thân', '#38BDF8'),
      })
    );
    upSign.position.set(0, 2.0, 0);
    upSign.rotation.y = -0.45;
    upgradeGroup.add(table, matCloth, gemOrb, upSign);
    this.scene.add(upgradeGroup);
    this._registerInteractable(upgradeGroup, 'upgrade', 'Bàn Nâng Cấp Bản Thân', 'Nâng Cấp 4 Chỉ Số');
    this._addCollider(4.4, 6.6, -5.3, -3.7);

    // 4. QUẦY ÔNG CHỦ NỢ (Debt Collector Counter + Live Debt Board) at (-6.8, 0, 2.2)
    const debtGroup = new THREE.Group();
    debtGroup.position.set(-6.8, 0, 2.2);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.05, 3.2), flatMat('#5C3A21'));
    counter.position.set(0.75, 0.52, 0);
    const npc = createDebtCollectorNPC();
    npc.position.set(-0.25, 0, 0);
    npc.rotation.y = Math.PI / 2;
    this.debtSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 1.2),
      new THREE.MeshBasicMaterial({ color: '#FFFFFF' })
    );
    this.debtSignMesh.position.set(-0.4, 2.55, 0);
    this.debtSignMesh.rotation.y = Math.PI / 2;
    debtGroup.add(counter, npc, this.debtSignMesh);
    this.scene.add(debtGroup);
    this._registerInteractable(debtGroup, 'debt', 'Ông Chủ Nợ', 'Bán Đồ & Trả Nợ');
    this._addCollider(-8.2, -5.5, 0.4, 4.0);

    // 5. BỨC TƯỜNG 6 GIÁ TREO VŨ KHÍ KỶ NIỆM (East Wall x = 8.75)
    for (let i = 0; i < 6; i++) {
      const zPos = -2.2 + i * 1.55;
      const rackGroup = new THREE.Group();
      rackGroup.position.set(8.65, 1.45, zPos);

      const board = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 1.15), flatMat('#452715'));
      const pegTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.08), flatMat('#D97706', { metalness: 0.8 }));
      pegTop.position.set(-0.14, 0.2, -0.25);
      const pegBot = pegTop.clone();
      pegBot.position.set(-0.14, 0.2, 0.25);

      const plateMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.12, 0.46),
        new THREE.MeshBasicMaterial({ color: '#FFFFFF' })
      );
      plateMesh.position.set(-0.1, -0.68, 0);
      plateMesh.rotation.y = -Math.PI / 2;

      const mountNode = new THREE.Group();
      mountNode.position.set(-0.26, 0.05, 0);
      mountNode.rotation.y = -Math.PI / 2;

      rackGroup.add(board, pegTop, pegBot, plateMesh, mountNode);
      this.scene.add(rackGroup);

      this.rackDisplays.push({ group: rackGroup, mountNode, plateMesh, index: i });
      this._registerInteractable(rackGroup, 'rack', `Giá Treo Kỷ Niệm #${i + 1}`, 'Treo / Lấy Vũ Khí', { rackIndex: i });
    }

    // 6. CỔNG HẦM MỎ (Mine Archway Sign) at (0, 0, 8.0)
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, 8.1);
    const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.8, 0.85), flatMat('#57534E'));
    pillarL.position.set(-2.4, 1.9, 0);
    const pillarR = pillarL.clone();
    pillarR.position.set(2.4, 1.9, 0);
    const lanternL = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      flatMat('#FBBF24', { emissive: '#F59E0B', emissiveIntensity: 1.5 })
    );
    lanternL.position.set(-2.4, 3.2, -0.45);
    const lanternR = lanternL.clone();
    lanternR.position.set(2.4, 3.2, -0.45);

    this.mineSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 1.15),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('CỬA HẦM MỎ', '5 TẦNG ĐỘ SÂU', '[E] Chọn / Mở Khóa Tầng', '#34D399'),
      })
    );
    this.mineSignMesh.position.set(0, 3.8, -0.35);
    this.mineSignMesh.rotation.y = Math.PI;
    archGroup.add(pillarL, pillarR, lanternL, lanternR, this.mineSignMesh);
    this.scene.add(archGroup);
    this._registerInteractable(archGroup, 'mine_gate', 'Cổng Hầm Mỏ (5 Tầng)', 'Chọn / Mở Khóa Tầng Mỏ');
  }

  _buildMineCavern() {
    // Tunnel connecting z=8 to z=15, width x in [-2.6, 2.6]
    const tunnelFloor = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.4, 8), flatMat('#4B525E'));
    tunnelFloor.position.set(0, -0.2, 12);
    const tunnelCeil = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.5, 8), flatMat('#363B45'));
    tunnelCeil.position.set(0, 4.4, 12);
    const tWallL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.6, 8), flatMat('#535B69'));
    tWallL.position.set(-2.9, 2.2, 12);
    const tWallR = tWallL.clone();
    tWallR.position.set(2.9, 2.2, 12);
    this.scene.add(tunnelFloor, tunnelCeil, tWallL, tWallR);

    this._addCollider(-3.5, -2.5, 8.2, 15.6);
    this._addCollider(2.5, 3.5, 8.2, 15.6);

    // Main Mine Cavern (x in [-16, 16], z in [15.5, 45])
    const mineFloor = new THREE.Mesh(new THREE.BoxGeometry(34, 0.4, 31), flatMat('#464D59', { roughness: 0.9 }));
    mineFloor.position.set(0, -0.2, 30.5);
    const mineCeil = new THREE.Mesh(new THREE.BoxGeometry(35, 0.6, 32), flatMat('#313742'));
    mineCeil.position.set(0, 9.5, 30.5);
    this.scene.add(mineFloor, mineCeil);

    // Mine Perimeter Walls
    const mWallMat = flatMat('#4F5866', { roughness: 0.9 });
    const mBack = new THREE.Mesh(new THREE.BoxGeometry(34, 10, 0.8), mWallMat);
    mBack.position.set(0, 4.8, 45.8);
    const mLeft = new THREE.Mesh(new THREE.BoxGeometry(0.8, 10, 31), mWallMat);
    mLeft.position.set(-16.8, 4.8, 30.5);
    const mRight = mLeft.clone();
    mRight.position.set(16.8, 4.8, 30.5);
    const mFrontL = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 0.8), mWallMat);
    mFrontL.position.set(-9.6, 4.8, 15.4);
    const mFrontR = mFrontL.clone();
    mFrontR.position.set(9.6, 4.8, 15.4);
    this.scene.add(mBack, mLeft, mRight, mFrontL, mFrontR);

    this._addCollider(-17.5, 17.5, 45.0, 46.5);
    this._addCollider(-17.5, -16.1, 15.0, 46.0);
    this._addCollider(16.1, 17.5, 15.0, 46.0);
    this._addCollider(-17.0, -2.5, 14.8, 15.8);
    this._addCollider(2.5, 17.0, 14.8, 15.8);

    // Depth Lift Terminal inside Mine Entrance at (-3.8, 0, 17.0)
    const liftGroup = new THREE.Group();
    liftGroup.position.set(-3.8, 0, 17.0);
    const liftPed = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.15, 0.8), flatMat('#334155'));
    liftPed.position.y = 0.58;
    const liftScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 0.7),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('THANG MÁY MỎ', 'ĐỔI TẦNG ĐỘ SÂU', '[E] Mở Bảng Tầng', '#38BDF8'),
      })
    );
    liftScreen.position.set(0, 1.65, 0);
    liftScreen.rotation.y = Math.PI;
    liftGroup.add(liftPed, liftScreen);
    this.scene.add(liftGroup);
    this._registerInteractable(liftGroup, 'mine_gate', 'Thang Máy Hầm Mỏ', 'Đổi / Mở Khóa Tầng Độ Sâu');
    this._addCollider(-4.5, -3.1, 16.4, 17.6);

    // Decorative glowing crystal pillars
    const pillarSpots = [
      [-11, 22], [11, 22], [-13, 32], [13, 32], [-9, 41], [9, 41], [0, 38],
    ];
    for (const [px, pz] of pillarSpots) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.85, 9.5, 6), mWallMat);
      col.position.set(px, 4.7, pz);
      this.scene.add(col);

      const crys = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        flatMat('#34D399', { emissive: '#10B981', emissiveIntensity: 1.1, roughness: 0.2 })
      );
      crys.position.set(px, 2.6, pz > 30 ? pz - 0.85 : pz + 0.85);
      this.scene.add(crys);
      this.mineCrystalMeshes.push(crys);
      this._addCollider(px - 0.9, px + 0.9, pz - 0.9, pz + 0.9);
    }

    this._spawnRocksForTier(gameState.state.activeMineTier);
  }

  _spawnRocksForTier(tierNum) {
    // Remove old rock meshes
    for (const r of this.rocks) {
      this.scene.remove(r.group);
    }
    this.rocks = [];

    const tierCfg = MINE_TIERS[tierNum - 1] || MINE_TIERS[0];
    const positions = [
      [-6.5, 20.5], [0, 21.5], [6.5, 20.5],
      [-9.5, 26.5], [-3.2, 26.0], [3.5, 26.5], [9.8, 26.0],
      [-6.5, 32.5], [0.5, 31.5], [7.2, 32.5],
      [-11.5, 38.0], [-4.5, 39.5], [4.5, 39.5], [11.5, 38.0],
    ];

    positions.forEach(([x, z], idx) => {
      const group = createRockMesh(tierCfg, idx + tierNum * 7);
      group.position.set(x, 0, z);
      this.scene.add(group);
      const rockObj = {
        index: idx,
        group,
        tier: tierNum,
        hp: tierCfg.rockHp,
        maxHp: tierCfg.rockHp,
        alive: true,
        respawnTimer: 0,
        basePos: new THREE.Vector3(x, 0, z),
        shakeTime: 0,
      };
      group.traverse((child) => {
        if (child.isMesh) {
          child.userData.rock = rockObj;
        }
      });
      this.rocks.push(rockObj);
    });
  }

  applyMineTierVisuals(tierNum) {
    const tierCfg = MINE_TIERS[tierNum - 1] || MINE_TIERS[0];
    this.scene.background = new THREE.Color(tierCfg.ambientColor);
    this.scene.fog = new THREE.FogExp2(tierCfg.ambientColor, 0.008);
    if (this.minePointLight) {
      this.minePointLight.color.set(tierCfg.lightColor);
    }
    for (const crys of this.mineCrystalMeshes) {
      crys.material.color.set(tierCfg.crystalColor);
      crys.material.emissive.set(tierCfg.crystalColor);
    }
    this._spawnRocksForTier(tierNum);
  }

  refreshDebtSign() {
    if (!this.debtSignMesh) return;
    const ms = gameState.getCurrentDebtMilestone();
    const rem = gameState.state.debtRemaining;
    const tex = createSignTexture(
      'ÔNG CHỦ NỢ',
      `NỢ: ${rem.toLocaleString()} G`,
      `${ms.title} • [E] Giao dịch`,
      '#FBBF24'
    );
    if (this.debtSignMesh.material.map) this.debtSignMesh.material.map.dispose();
    this.debtSignMesh.material.map = tex;
    this.debtSignMesh.material.needsUpdate = true;
  }

  refreshAllWallRacks() {
    for (let i = 0; i < 6; i++) {
      this.refreshWallRack(i);
    }
  }

  refreshWallRack(index) {
    const disp = this.rackDisplays[index];
    if (!disp) return;
    while (disp.mountNode.children.length > 0) {
      disp.mountNode.remove(disp.mountNode.children[0]);
    }
    const item = gameState.state.wallRacks[index];
    if (item) {
      const mesh = createForgedItemMesh(item);
      mesh.scale.setScalar(0.85);
      mesh.position.y = -0.22;
      disp.mountNode.add(mesh);
    }
    const tex = createNameplateTexture(item, index);
    if (disp.plateMesh.material.map) disp.plateMesh.material.map.dispose();
    disp.plateMesh.material.map = tex;
    disp.plateMesh.material.needsUpdate = true;
  }

  spawnHitParticles(pos, colorHex, count = 7) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.055 + Math.random() * 0.04, 0),
        flatMat(colorHex, { emissive: colorHex, emissiveIntensity: 0.45 })
      );
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 4.5,
          2.0 + Math.random() * 3.2,
          (Math.random() - 0.5) * 4.5
        ),
        life: 0,
        maxLife: 0.55 + Math.random() * 0.25,
      });
    }
  }

  damageRock(rock, amount, hitPoint) {
    if (!rock || !rock.alive) return { broken: false };
    rock.hp = Math.max(0, rock.hp - amount);
    rock.shakeTime = 0.22;
    const tierCfg = MINE_TIERS[rock.tier - 1] || MINE_TIERS[0];
    this.spawnHitParticles(hitPoint || rock.basePos.clone().add(new THREE.Vector3(0, 0.8, 0)), tierCfg.crystalColor, 6);

    if (rock.hp <= 0) {
      rock.alive = false;
      rock.respawnTimer = 5.5;
      rock.group.visible = false;
      this.spawnHitParticles(rock.basePos.clone().add(new THREE.Vector3(0, 0.7, 0)), tierCfg.rockColor, 14);
      const drops = gameState.rollOreDrops(rock.tier);
      return { broken: true, drops };
    }
    return { broken: false };
  }

  update(dt, elapsed) {
    // Animate forge firelight & embers
    if (this.forgeLight) {
      this.forgeLight.intensity = 9.2 + Math.sin(elapsed * 9.5) * 1.1 + Math.cos(elapsed * 15.2) * 0.6;
    }
    for (const ember of this.forgeEmbers) {
      ember.position.y = ember.userData.baseY + Math.sin(elapsed * 4.5 + ember.userData.phase) * 0.14;
      ember.rotation.y += dt * 2.2;
    }
    if (this.enhanceCrystal) {
      this.enhanceCrystal.rotation.y += dt * 1.4;
      this.enhanceCrystal.position.y = 1.45 + Math.sin(elapsed * 2.6) * 0.1;
    }

    // Spin enhancement rings on mounted trophy wall items
    for (const disp of this.rackDisplays) {
      disp.mountNode.traverse((child) => {
        if (child.userData.spinAura) {
          child.rotation.z += dt * 1.8;
        }
      });
    }

    // Rock shake & respawn
    for (const r of this.rocks) {
      if (r.alive) {
        if (r.shakeTime > 0) {
          r.shakeTime -= dt;
          r.group.position.x = r.basePos.x + (Math.random() - 0.5) * 0.12;
          r.group.position.z = r.basePos.z + (Math.random() - 0.5) * 0.12;
        } else {
          r.group.position.copy(r.basePos);
        }
      } else {
        r.respawnTimer -= dt;
        if (r.respawnTimer <= 0) {
          const tierCfg = MINE_TIERS[r.tier - 1] || MINE_TIERS[0];
          r.hp = tierCfg.rockHp;
          r.maxHp = tierCfg.rockHp;
          r.alive = true;
          r.group.visible = true;
          r.group.scale.setScalar(0.2);
        }
      }
      if (r.alive && r.group.scale.x < 1) {
        const s = Math.min(1, r.group.scale.x + dt * 4.0);
        r.group.scale.setScalar(s);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 11.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(fade);
    }
  }
}
