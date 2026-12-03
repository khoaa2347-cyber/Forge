import * as THREE from '../vendor/three.module.min.js';
import { MINE_TIERS } from './data.js';
import {
  createAmethystClusterMesh,
  createDebtCollectorNPC,
  createForgedItemMesh,
  createGlowstickMesh,
  createNameplateTexture,
  createRockMesh,
  createSignTexture,
  createStalactiteMesh,
  createTreasureChestMesh,
  flatMat,
} from './meshes.js';
import { gameState } from './state.js';
import {
  BLOCK,
  GRID_NX,
  GRID_NZ,
  ORIGIN_X,
  ORIGIN_Y,
  ORIGIN_Z,
  VOXEL_SIZE,
  VOXEL_Y,
  buildCulledCaveMeshes,
  generateVoxelCave,
  getCaveFloorYAtWorld,
  getFloorIYAtGrid,
  isLavaAtWorld,
  isVoxelSolidAtWorld,
  worldToGrid,
} from './voxel_cave.js';

export class GameWorld {
  constructor(scene) {
    this.scene = scene;
    this.colliders = [];
    this.interactables = [];
    this.particles = [];
    this.rackDisplays = [];
    this.forgeEmbers = [];
    this.debtSignMesh = null;
    this.mineSignMesh = null;

    // Scene lights (stored so cave depth can dim/restore cleanly)
    this.ambientLight = null;
    this.hemiLight = null;
    this.dirLight = null;
    this.fillDir = null;
    this.forgeLight = null;
    this.workshopLights = [];
    this.tunnelLight = null;

    // Elevator 3D assembly
    this.elevator = {
      group: null,
      frontDoorL: null,
      frontDoorR: null,
      rearDoorL: null,
      rearDoorR: null,
      frontOpen: 1,
      rearOpen: 0,
      frontTarget: 1,
      rearTarget: 0,
      cabinLight: null,
      shaftStrips: [],
      travelDir: 0, // -1 descending, +1 ascending, 0 idle
      travelSpeed: 0,
    };

    // Voxel Cave state
    this.inMine = false;
    this.activeTier = gameState.state.activeMineTier || 1;
    this.mineContainer = new THREE.Group();
    this.scene.add(this.mineContainer);
    this.tierStates = new Map(); // tierNum -> { caveData, rootGroup, lavaMesh, rocks, chests, glowsticks }
    this.rocks = []; // alias to active tier's rocks for raycast/minimap compat

    // Mobile-friendly pooled PointLights for cave features & placed glowsticks (max 6 lights -> 60 FPS)
    this.glowLightPool = [];
    this.featureLightPool = [];
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight('#22D3EE', 0, 13.5, 1.3);
      pl.visible = false;
      this.scene.add(pl);
      this.glowLightPool.push(pl);
    }
    for (let i = 0; i < 2; i++) {
      const fl = new THREE.PointLight('#FF6B1A', 0, 18, 1.15);
      fl.visible = false;
      this.scene.add(fl);
      this.featureLightPool.push(fl);
    }

    this._buildLights();
    this._buildWorkshop();
    this._buildCorridorAndElevator();
    this.refreshDebtSign();
    this.refreshAllWallRacks();
    this.exitToWorkshop();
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
    this.ambientLight = new THREE.AmbientLight('#FFF7ED', 0.45);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#FDE68A', '#334155', 0.55);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight('#FFFDF7', 0.82);
    this.dirLight.position.set(8, 16, 4);
    this.scene.add(this.dirLight);

    this.fillDir = new THREE.DirectionalLight('#93C5FD', 0.32);
    this.fillDir.position.set(-10, 10, 12);
    this.scene.add(this.fillDir);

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

    this.tunnelLight = new THREE.PointLight('#FDBA74', 5.8, 16, 1.1);
    this.tunnelLight.position.set(0, 3.6, 12);
    this.scene.add(this.tunnelLight);

    this.workshopLights.push(
      { light: this.forgeLight, base: 9.5 },
      { light: workshopCenterLight, base: 7.2 },
      { light: enhanceLight, base: 6.5 },
      { light: upgradeLight, base: 6.5 },
      { light: this.tunnelLight, base: 5.8 }
    );
  }

  _buildWorkshop() {
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(18.4, 0.4, 16.4),
      flatMat('#5C524A', { roughness: 0.88 })
    );
    floor.position.set(0, -0.2, 0);
    this.scene.add(floor);

    for (let tx = -7; tx <= 7; tx += 2.8) {
      for (let tz = -6; tz <= 6; tz += 2.8) {
        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(2.5, 0.04, 2.5),
          flatMat(Math.abs(tx + tz) % 2 < 1 ? '#6E6258' : '#61564D', { roughness: 0.92 })
        );
        tile.position.set(tx, 0.01, tz);
        this.scene.add(tile);
      }
    }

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

    const southLeft = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.4, 0.5), wallMat);
    southLeft.position.set(-5.8, 2.7, 8.1);
    const southRight = new THREE.Mesh(new THREE.BoxGeometry(6.8, 5.4, 0.5), wallMat);
    southRight.position.set(5.8, 2.7, 8.1);
    const southLintel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.8, 0.6), trimMat);
    southLintel.position.set(0, 4.5, 8.1);
    this.scene.add(southLeft, southRight, southLintel);

    this._addCollider(-9.5, 9.5, -8.6, -7.8);
    this._addCollider(-9.5, -8.7, -8.5, 8.5);
    this._addCollider(8.7, 9.5, -8.5, 8.5);
    this._addCollider(-9.5, -2.3, 7.8, 8.6);
    this._addCollider(2.3, 9.5, 7.8, 8.6);

    // 1. LÒ RÈN CHÍNH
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

    const anvilBase = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.55), flatMat('#334155', { metalness: 0.7 }));
    anvilBase.position.set(-0.9, 0.28, 1.65);
    const anvilTop = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.34, 0.48), flatMat('#64748B', { metalness: 0.85 }));
    anvilTop.position.set(-0.9, 0.7, 1.65);
    forgeGroup.add(anvilBase, anvilTop);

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

    // 2. ĐE CƯỜNG HÓA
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

    // 3. BÀN NÂNG CẤP CHỈ SỐ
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

    // 4. QUẦY ÔNG CHỦ NỢ + CỬA HÀNG ĐỒ THÁM HIỂM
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
    this._registerInteractable(debtGroup, 'debt', 'Ông Chủ Nợ & Cửa Hàng', 'Bán Đồ, Trả Nợ & Mua Đồ Mỏ');
    this._addCollider(-8.2, -5.5, 0.4, 4.0);

    // 5. BỨC TƯỜNG 6 GIÁ TREO VŨ KHÍ KỶ NIỆM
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

    // 6. CỔNG HÀNH LANG HẦM MỎ (Archway at z = 8.1)
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, 8.1);
    const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.8, 0.85), flatMat('#57534E'));
    pillarL.position.set(-2.4, 1.9, 0);
    const pillarR = pillarL.clone();
    pillarR.position.set(2.4, 1.9, 0);
    const lanternL = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      flatMat('#FBBF24', { emissive: '#F59E0B', emissiveIntensity: 1.4 })
    );
    lanternL.position.set(-2.4, 3.2, -0.45);
    const lanternR = lanternL.clone();
    lanternR.position.set(2.4, 3.2, -0.45);

    this.mineSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 1.15),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('HÀNH LANG HẦM MỎ', 'ĐI TỚI THANG MÁY CUỐI ĐƯỜNG', 'Bước vào cabin để chọn tầng', '#34D399'),
      })
    );
    this.mineSignMesh.position.set(0, 3.8, -0.35);
    this.mineSignMesh.rotation.y = Math.PI;
    archGroup.add(pillarL, pillarR, lanternL, lanternR, this.mineSignMesh);
    this.scene.add(archGroup);
  }

  _buildCorridorAndElevator() {
    // Connecting stone corridor from z=8 to z=16.0 (width x in [-2.6, 2.6])
    const tunnelFloor = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.4, 8.2), flatMat('#4B525E'));
    tunnelFloor.position.set(0, -0.2, 12.0);
    const tunnelCeil = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.5, 8.2), flatMat('#363B45'));
    tunnelCeil.position.set(0, 4.4, 12.0);
    const tWallL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.6, 8.2), flatMat('#535B69'));
    tWallL.position.set(-2.9, 2.2, 12.0);
    const tWallR = tWallL.clone();
    tWallR.position.set(2.9, 2.2, 12.0);
    this.scene.add(tunnelFloor, tunnelCeil, tWallL, tWallR);

    // Timber corridor supports
    for (const tz of [10, 12.5, 15]) {
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.2, 0.28), flatMat('#6B4423'));
      postL.position.set(-2.35, 2.1, tz);
      const postR = postL.clone();
      postR.position.set(2.35, 2.1, tz);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.3, 0.3), flatMat('#6B4423'));
      lintel.position.set(0, 4.05, tz);
      this.scene.add(postL, postR, lintel);
    }

    // Corridor side colliders (keep player inside [-2.4, 2.4] from z=8 to z=16.0)
    this._addCollider(-3.5, -2.4, 8.2, 16.0);
    this._addCollider(2.4, 3.5, 8.2, 16.0);

    // Corridor end wall framing the Elevator entrance at z=16.0 (door opening x in [-1.5, 1.5])
    const endFrameL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.4, 0.4), flatMat('#334155'));
    endFrameL.position.set(-2.05, 2.2, 16.0);
    const endFrameR = endFrameL.clone();
    endFrameR.position.set(2.05, 2.2, 16.0);
    const endFrameTop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 0.4), flatMat('#334155'));
    endFrameTop.position.set(0, 3.7, 16.0);
    this.scene.add(endFrameL, endFrameR, endFrameTop);
    this._addCollider(-2.6, -1.55, 15.8, 16.3);
    this._addCollider(1.55, 2.6, 15.8, 16.3);

    // 3D ELEVATOR CABIN AT END OF CORRIDOR: x in [-1.7, 1.7], z in [16.1, 19.6]
    const elev = new THREE.Group();
    elev.position.set(0, 0, 17.85);
    this.elevator.group = elev;

    const steelMat = flatMat('#334155', { metalness: 0.72, roughness: 0.38 });
    const trimGold = flatMat('#D97706', { metalness: 0.85, roughness: 0.25 });
    const floorMat = flatMat('#1E293B', { metalness: 0.65, roughness: 0.45 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#7DD3FC',
      transparent: true,
      opacity: 0.24,
      roughness: 0.15,
      metalness: 0.3,
    });
    const doorMat = flatMat('#475569', { metalness: 0.78, roughness: 0.32 });

    const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.36, 3.6), floorMat);
    cabFloor.position.y = -0.18;
    const cabCeil = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 3.6), steelMat);
    cabCeil.position.y = 3.25;
    elev.add(cabFloor, cabCeil);

    // Side grates (glass + steel frame so shaft travel strips are visible during 5s ride!)
    for (const sx of [-1.62, 1.62]) {
      const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.0, 3.2), glassMat);
      sideGlass.position.set(sx, 1.55, 0);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 3.3), trimGold);
      rail.position.set(sx, 1.15, 0);
      elev.add(sideGlass, rail);
    }
    // 4 Corner steel beams
    for (const cx of [-1.58, 1.58]) {
      for (const cz of [-1.68, 1.68]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.3, 0.22), steelMat);
        post.position.set(cx, 1.65, cz);
        elev.add(post);
      }
    }

    // Cabin interior ceiling light
    const lampBulb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.12, 8),
      flatMat('#FEF08A', { emissive: '#FBBF24', emissiveIntensity: 1.5 })
    );
    lampBulb.position.y = 3.08;
    elev.add(lampBulb);

    this.elevator.cabinLight = new THREE.PointLight('#FDE68A', 5.5, 9, 1.2);
    this.elevator.cabinLight.position.set(0, 2.85, 0);
    elev.add(this.elevator.cabinLight);

    // Front double doors (-Z facing workshop corridor at local z = -1.68 -> world z = 16.17)
    const fDoorL = new THREE.Mesh(new THREE.BoxGeometry(1.52, 3.05, 0.12), doorMat);
    const fDoorR = fDoorL.clone();
    fDoorL.position.set(-0.76, 1.52, -1.68);
    fDoorR.position.set(0.76, 1.52, -1.68);
    elev.add(fDoorL, fDoorR);
    this.elevator.frontDoorL = fDoorL;
    this.elevator.frontDoorR = fDoorR;

    // Rear double doors (+Z facing mine cavern at local z = +1.68 -> world z = 19.53)
    const rDoorL = new THREE.Mesh(new THREE.BoxGeometry(1.52, 3.05, 0.12), doorMat);
    const rDoorR = rDoorL.clone();
    rDoorL.position.set(-0.76, 1.52, 1.68);
    rDoorR.position.set(0.76, 1.52, 1.68);
    elev.add(rDoorL, rDoorR);
    this.elevator.rearDoorL = rDoorL;
    this.elevator.rearDoorR = rDoorR;

    // Interior control panel (clickable with [E])
    const ctrlBox = new THREE.Group();
    ctrlBox.position.set(1.42, 1.25, 0);
    const panelBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 0.44), steelMat);
    const btnGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.18, 0.18),
      flatMat('#38BDF8', { emissive: '#0EA5E9', emissiveIntensity: 1.5 })
    );
    btnGlow.position.set(-0.02, 0.1, 0);
    ctrlBox.add(panelBody, btnGlow);
    elev.add(ctrlBox);
    this._registerInteractable(ctrlBox, 'mine_gate', 'Bảng Điều Khiển Thang Máy', 'Chọn Tầng / Về Xưởng');

    // Elevator sign above entrance
    const elevSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.78),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('THANG MÁY MỎ', '5 TẦNG HANG VOXEL', 'Bước vào cabin để đi xuống', '#38BDF8'),
      })
    );
    elevSign.position.set(0, 3.48, -1.86);
    elevSign.rotation.y = Math.PI;
    elev.add(elevSign);

    // Moving Shaft Light Strips outside glass walls (visible during 5-second ride!)
    const stripGeo = new THREE.BoxGeometry(0.16, 0.35, 2.8);
    const stripMat = flatMat('#FBBF24', { emissive: '#F97316', emissiveIntensity: 1.4 });
    for (let i = 0; i < 8; i++) {
      const sy = -3 + i * 1.4;
      const sL = new THREE.Mesh(stripGeo, stripMat);
      sL.position.set(-2.15, sy, 0);
      const sR = new THREE.Mesh(stripGeo, stripMat);
      sR.position.set(2.15, sy, 0);
      sL.visible = false;
      sR.visible = false;
      elev.add(sL, sR);
      this.elevator.shaftStrips.push(sL, sR);
    }

    this.scene.add(elev);

    // Cabin side walls colliders: x in [-1.9, -1.52] and [1.52, 1.9], z in [16.0, 19.6]
    this._addCollider(-2.1, -1.52, 16.0, 19.6);
    this._addCollider(1.52, 2.1, 16.0, 19.6);
  }

  setElevatorDoors(frontOpen, rearOpen) {
    if (this.elevator.frontTarget !== frontOpen || this.elevator.rearTarget !== rearOpen) {
      this.elevator.frontTarget = frontOpen;
      this.elevator.rearTarget = rearOpen;
    }
  }

  setElevatorTravel(dir = 0) {
    // dir: -1 = descending into cave, +1 = ascending to workshop, 0 = stopped
    this.elevator.travelDir = dir;
    const moving = dir !== 0;
    for (const s of this.elevator.shaftStrips) {
      s.visible = moving;
    }
  }

  // ============ SEED & 5-TIER VOXEL CAVE MANAGEMENT ============
  resetForNewSeed() {
    for (const st of this.tierStates.values()) {
      this.mineContainer.remove(st.rootGroup);
      st.rootGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && !o.material.isSharedBlockMat) {
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material.dispose();
        }
      });
    }
    this.tierStates.clear();
    this.rocks = [];
    if (this.inMine) {
      this.enterMineTier(this.activeTier);
    }
  }

  _getOrBuildTierState(tierNum) {
    if (this.tierStates.has(tierNum)) {
      return this.tierStates.get(tierNum);
    }

    const seed = gameState.state.worldSeed || '123456';
    const caveData = generateVoxelCave(seed, tierNum);
    const tierCfg = MINE_TIERS[tierNum - 1] || MINE_TIERS[0];

    const rootGroup = new THREE.Group();
    const { group: voxelGroup, lavaMesh } = buildCulledCaveMeshes(caveData);
    voxelGroup.traverse((o) => {
      if (o.material) o.material.isSharedBlockMat = true;
    });
    rootGroup.add(voxelGroup);

    // Ceiling Stalactites (Tiers 2..5)
    for (const st of caveData.stalactites) {
      const colHex = tierNum >= 4 ? '#333640' : tierNum === 2 ? '#8B7973' : '#636873';
      const cone = createStalactiteMesh(st.len, st.rad, colHex);
      cone.position.set(st.x, st.y, st.z);
      rootGroup.add(cone);
    }

    // Amethyst Geode Crystals
    for (const g of caveData.geodes) {
      const cluster = createAmethystClusterMesh();
      cluster.position.set(g.world.x, g.world.y, g.world.z);
      rootGroup.add(cluster);
    }

    // Treasure Chests in Abandoned Mineshaft Ruins
    const chests = [];
    for (const ch of caveData.chests) {
      const alreadyOpened = gameState.isChestOpened(tierNum, ch.ix, ch.iz);
      const mesh = createTreasureChestMesh(alreadyOpened);
      mesh.position.set(ch.world.x, ch.world.y, ch.world.z);
      rootGroup.add(mesh);
      const chestObj = {
        tier: tierNum,
        ix: ch.ix,
        iz: ch.iz,
        pos: new THREE.Vector3(ch.world.x, ch.world.y + 0.3, ch.world.z),
        mesh,
        opened: alreadyOpened,
      };
      this._registerInteractable(
        mesh,
        'chest',
        alreadyOpened ? 'Rương Kho Báu (Đã Mở)' : 'Rương Kho Báu Di Tích',
        alreadyOpened ? 'Đã nhận kho báu' : 'Mở Rương Kho Báu',
        { chestObj }
      );
      chests.push(chestObj);
    }

    // Up to 70 Non-Overlapping Ore Nodes (120s Respawn) at local terrain elevation
    const rocks = [];
    caveData.oreSpots.forEach((spot, idx) => {
      const group = createRockMesh(tierCfg, idx + tierNum * 13);
      group.position.set(spot.x, spot.y, spot.z);
      rootGroup.add(group);
      const rockObj = {
        index: idx,
        ix: spot.ix,
        iz: spot.iz,
        group,
        tier: tierNum,
        hp: tierCfg.rockHp,
        maxHp: tierCfg.rockHp,
        alive: true,
        respawnTimer: 0,
        basePos: new THREE.Vector3(spot.x, spot.y, spot.z),
        shakeTime: 0,
      };
      group.traverse((child) => {
        if (child.isMesh) {
          child.userData.rock = rockObj;
        }
      });
      rocks.push(rockObj);
    });

    const tierState = {
      tier: tierNum,
      caveData,
      rootGroup,
      lavaMesh,
      rocks,
      chests,
      glowsticks: [], // { pos, mesh }
    };
    this.tierStates.set(tierNum, tierState);
    return tierState;
  }

  getActiveTierState() {
    if (!this.inMine) return null;
    return this.tierStates.get(this.activeTier) || null;
  }

  getActiveCaveData() {
    return this.getActiveTierState()?.caveData || null;
  }

  getTierCavePreview(tierNum) {
    const st = this._getOrBuildTierState(tierNum);
    return {
      caveData: st.caveData,
      rocks: st.rocks,
      glowsticks: st.glowsticks,
    };
  }

  enterMineTier(tierNum) {
    this.activeTier = tierNum;
    gameState.setActiveMineTier(tierNum);

    while (this.mineContainer.children.length > 0) {
      this.mineContainer.remove(this.mineContainer.children[0]);
    }

    const tierState = this._getOrBuildTierState(tierNum);
    this.mineContainer.add(tierState.rootGroup);
    this.rocks = tierState.rocks;
    this.inMine = true;

    this._applyCaveLighting(tierNum);
    this.setElevatorDoors(0, 1);
  }

  exitToWorkshop() {
    this.inMine = false;
    while (this.mineContainer.children.length > 0) {
      this.mineContainer.remove(this.mineContainer.children[0]);
    }
    this.rocks = [];

    // Hide cave pooled lights
    for (const pl of this.glowLightPool) {
      pl.visible = false;
      pl.intensity = 0;
    }
    for (const fl of this.featureLightPool) {
      fl.visible = false;
      fl.intensity = 0;
    }

    // Restore warm workshop lighting
    this.scene.background = new THREE.Color('#1B1612');
    this.scene.fog = new THREE.FogExp2('#1B1612', 0.005);
    this.ambientLight.intensity = 0.45;
    this.hemiLight.intensity = 0.55;
    this.dirLight.intensity = 0.82;
    this.fillDir.intensity = 0.32;
    for (const wl of this.workshopLights) {
      wl.light.intensity = wl.base;
    }
    this.setElevatorDoors(1, 0);
  }

  _applyCaveLighting(tierNum) {
    const cfg = MINE_TIERS[tierNum - 1] || MINE_TIERS[0];
    this.scene.background = new THREE.Color(cfg.ambientColor);
    this.scene.fog = new THREE.FogExp2(cfg.ambientColor, cfg.fogDensity ?? 0.025);

    this.ambientLight.intensity = cfg.ambientIntensity ?? 0.25;
    this.hemiLight.intensity = cfg.hemiIntensity ?? 0.25;
    this.hemiLight.color.set(cfg.lightColor);

    // Directional fill fades to near-zero on pitch-black Tiers 4..5
    const deepScale = tierNum === 1 ? 0.65 : tierNum === 2 ? 0.22 : tierNum === 3 ? 0.08 : 0.015;
    this.dirLight.intensity = 0.82 * deepScale;
    this.fillDir.intensity = 0.32 * deepScale;

    for (const wl of this.workshopLights) {
      wl.light.intensity = tierNum >= 4 ? 0.2 : wl.base * 0.25;
    }
  }

  applyMineTierVisuals(tierNum) {
    if (this.inMine) {
      this.enterMineTier(tierNum);
    } else {
      this.activeTier = tierNum;
    }
  }

  revealAroundPlayer(wx, wz, radiusCells = 4.2) {
    if (!this.inMine) return;
    const tierState = this.getActiveTierState();
    if (!tierState) return;
    const { ix, iz } = worldToGrid(wx, wz);
    const rCeil = Math.ceil(radiusCells);
    let anyNew = false;
    for (let dz = -rCeil; dz <= rCeil; dz++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dz * dz > radiusCells * radiusCells) continue;
        const cx = ix + dx;
        const cz = iz + dz;
        if (cx < 0 || cx >= GRID_NX || cz < 0 || cz >= GRID_NZ) continue;
        if (gameState.markCellExplored(this.activeTier, cx, cz)) {
          anyNew = true;
        }
      }
    }
    if (anyNew) {
      gameState.save();
    }
  }

  getGroundY(wx, wz) {
    if (!this.inMine || wz < ORIGIN_Z - 0.1) return 0;
    const caveData = this.getActiveCaveData();
    return getCaveFloorYAtWorld(caveData, wx, wz);
  }

  resolveCollision(nextX, nextZ, r = 0.42, currentFeetY = 0) {
    let x = nextX;
    let z = nextZ;

    // 1. Static Workshop / Corridor / Elevator Side Wall colliders
    for (const c of this.colliders) {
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

    // 2. Elevator Door blocking when closed
    if (this.elevator.frontOpen < 0.45) {
      const doorZ = 16.17;
      if (z + r > doorZ - 0.14 && z - r < doorZ + 0.14 && Math.abs(x) < 1.65) {
        z = z < doorZ ? doorZ - 0.14 - r : doorZ + 0.14 + r;
      }
    }
    if (this.elevator.rearOpen < 0.45) {
      const doorZ = 19.53;
      if (z + r > doorZ - 0.14 && z - r < doorZ + 0.14 && Math.abs(x) < 1.65) {
        z = z < doorZ ? doorZ - 0.14 - r : doorZ + 0.14 + r;
      }
    }

    // 3. Keep player safely out of Mine outside zone when in Workshop, or out of Workshop when in Mine
    if (!this.inMine) {
      if (z + r > 19.45) z = 19.45 - r;
    } else {
      if (z - r < 16.25) z = 16.25 + r;
    }

    // 4. Voxel Cave O(1) Grid + Elevation Slope Collision when inside cave beyond z >= 19.6
    if (this.inMine && z >= ORIGIN_Z - r) {
      const caveData = this.getActiveCaveData();
      if (caveData) {
        const curGrid = worldToGrid(x, z);
        const refFloorIY = Math.round((currentFeetY - ORIGIN_Y) / VOXEL_Y);

        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const cx = curGrid.ix + dx;
            const cz = curGrid.iz + dz;
            const minVX = ORIGIN_X + cx * VOXEL_SIZE;
            const maxVX = minVX + VOXEL_SIZE;
            const minVZ = ORIGIN_Z + cz * VOXEL_SIZE;
            const maxVZ = minVZ + VOXEL_SIZE;

            // Allow passing into rear elevator cabin at x in [-1.52, 1.52], z < 19.6
            if (cz < 0 && Math.abs(x) < 1.52) continue;

            const solid =
              cx < 0 ||
              cx >= GRID_NX ||
              cz < 0 ||
              cz >= GRID_NZ ||
              isVoxelSolidAtWorld(caveData, minVX + 0.2, minVZ + 0.2, refFloorIY);

            if (solid && x + r > minVX && x - r < maxVX && z + r > minVZ && z - r < maxVZ) {
              const pL = Math.abs(x + r - minVX);
              const pR = Math.abs(maxVX - (x - r));
              const pT = Math.abs(z + r - minVZ);
              const pB = Math.abs(maxVZ - (z - r));
              const mp = Math.min(pL, pR, pT, pB);
              if (mp === pL) x = minVX - r;
              else if (mp === pR) x = maxVX + r;
              else if (mp === pT) z = minVZ - r;
              else z = maxVZ + r;
            }
          }
        }
      }
    }

    return { x, z };
  }

  isPlayerInElevatorCabin(wx, wz) {
    return Math.abs(wx) <= 1.38 && wz >= 16.75 && wz <= 19.05;
  }

  isPlayerTouchingLava(wx, wz, playerFeetY = null) {
    if (!this.inMine) return false;
    const cave = this.getActiveCaveData();
    return isLavaAtWorld(cave, wx, wz, playerFeetY);
  }

  spawnGlowstickInWorld(origin, velocity, planted = false) {
    const tierState = this.getActiveTierState();
    if (!tierState) return;
    const mesh = createGlowstickMesh();
    mesh.position.copy(origin);
    if (planted) {
      mesh.rotation.set(0.18, Math.random() * Math.PI * 2, 0.14);
    } else {
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    }
    tierState.rootGroup.add(mesh);

    tierState.glowsticks.push({
      mesh,
      pos: mesh.position,
      vel: velocity ? velocity.clone() : new THREE.Vector3(),
      settled: planted,
    });
  }

  openChest(chestObj) {
    if (!chestObj || chestObj.opened) return null;
    const reward = gameState.claimTreasureChest(chestObj.tier, chestObj.ix, chestObj.iz);
    if (!reward) return null;
    chestObj.opened = true;
    const pivot = chestObj.mesh.userData.lidPivot;
    if (pivot) {
      pivot.rotation.x = -Math.PI * 0.42;
    }
    chestObj.mesh.traverse((o) => {
      if (o.isMesh && o.userData.interactable) {
        o.userData.interactable.label = 'Rương Kho Báu (Đã Mở)';
        o.userData.interactable.actionText = 'Đã nhận kho báu';
      }
    });
    this.spawnHitParticles(chestObj.pos.clone().add(new THREE.Vector3(0, 0.4, 0)), '#FBBF24', 18);
    return reward;
  }

  refreshDebtSign() {
    if (!this.debtSignMesh) return;
    const ms = gameState.getCurrentDebtMilestone();
    const rem = gameState.state.debtRemaining;
    const tex = createSignTexture(
      'ÔNG CHỦ NỢ',
      `NỢ: ${rem.toLocaleString()} G`,
      `${ms.title} • [E] Giao dịch / Shop`,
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
      rock.respawnTimer = 120.0; // Exact 2-minute (120s) ore node respawn rule!
      rock.group.visible = false;
      this.spawnHitParticles(rock.basePos.clone().add(new THREE.Vector3(0, 0.7, 0)), tierCfg.rockColor, 14);
      const drops = gameState.rollOreDrops(rock.tier);
      return { broken: true, drops };
    }
    return { broken: false };
  }

  update(dt, elapsed, playerPos = null) {
    // Animate Workshop forge firelight, embers & crystal
    if (!this.inMine) {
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
      for (const disp of this.rackDisplays) {
        disp.mountNode.traverse((child) => {
          if (child.userData.spinAura) {
            child.rotation.z += dt * 1.8;
          }
        });
      }
    }

    // Animate Elevator sliding double doors & shaft motion strips
    const el = this.elevator;
    el.frontOpen = THREE.MathUtils.lerp(el.frontOpen, el.frontTarget, Math.min(1, dt * 8));
    el.rearOpen = THREE.MathUtils.lerp(el.rearOpen, el.rearTarget, Math.min(1, dt * 8));
    if (el.frontDoorL && el.frontDoorR) {
      const fSlide = el.frontOpen * 1.42;
      el.frontDoorL.position.x = -0.76 - fSlide;
      el.frontDoorR.position.x = 0.76 + fSlide;
    }
    if (el.rearDoorL && el.rearDoorR) {
      const rSlide = el.rearOpen * 1.42;
      el.rearDoorL.position.x = -0.76 - rSlide;
      el.rearDoorR.position.x = 0.76 + rSlide;
    }
    if (el.travelDir !== 0) {
      const speed = el.travelDir < 0 ? 11.5 : -11.5; // strips move +Y when descending, -Y when ascending
      for (const s of el.shaftStrips) {
        s.position.y += speed * dt;
        if (s.position.y > 7.5) s.position.y -= 11.2;
        if (s.position.y < -3.7) s.position.y += 11.2;
      }
    }

    // Tick 120s ore respawn & shake across ALL cached cave tiers
    for (const tierState of this.tierStates.values()) {
      for (const r of tierState.rocks) {
        if (r.alive) {
          if (r.shakeTime > 0) {
            r.shakeTime -= dt;
            r.group.position.x = r.basePos.x + (Math.random() - 0.5) * 0.12;
            r.group.position.z = r.basePos.z + (Math.random() - 0.5) * 0.12;
          } else {
            r.group.position.copy(r.basePos);
          }
          if (r.group.scale.x < 1) {
            const s = Math.min(1, r.group.scale.x + dt * 4.0);
            r.group.scale.setScalar(s);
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
      }

      // Thrown Glowstick projectile physics & terrain-height collision
      for (const gs of tierState.glowsticks) {
        if (gs.settled) continue;
        gs.vel.y -= 14.5 * dt;
        const nextPos = gs.pos.clone().addScaledVector(gs.vel, dt);
        const floorY = getCaveFloorYAtWorld(tierState.caveData, nextPos.x, nextPos.z);

        if (nextPos.y <= floorY + 0.08) {
          nextPos.y = floorY + 0.08;
          gs.pos.copy(nextPos);
          gs.mesh.rotation.set(Math.PI / 2, Math.random() * Math.PI * 2, 0);
          gs.settled = true;
        } else {
          const gCell = worldToGrid(nextPos.x, nextPos.z);
          const gsFloorIY = getFloorIYAtGrid(tierState.caveData, gCell.ix, gCell.iz);
          if (isVoxelSolidAtWorld(tierState.caveData, nextPos.x, nextPos.z, gsFloorIY)) {
            gs.mesh.rotation.set(0.3, Math.random() * Math.PI * 2, 0.3);
            gs.settled = true;
          } else {
            gs.pos.copy(nextPos);
            gs.mesh.rotation.x += dt * 9;
            gs.mesh.rotation.z += dt * 7;
          }
        }
      }
    }

    // Update dynamic pooled cave PointLights near player (keeps <= 6 lights for 60 FPS)
    if (this.inMine && playerPos) {
      const ts = this.getActiveTierState();
      if (ts) {
        // Assign nearest 4 glowsticks
        const sortedGlow = ts.glowsticks
          .map((g) => ({ g, d: g.pos.distanceToSquared(playerPos) }))
          .sort((a, b) => a.d - b.d);
        for (let i = 0; i < this.glowLightPool.length; i++) {
          const pl = this.glowLightPool[i];
          if (i < sortedGlow.length && sortedGlow[i].d < 625) {
            pl.visible = true;
            pl.position.copy(sortedGlow[i].g.pos).add(new THREE.Vector3(0, 0.25, 0));
            pl.intensity = 7.2;
          } else {
            pl.visible = false;
            pl.intensity = 0;
          }
        }

        // Assign nearest 2 Geode / Lava Pool glow lights
        const featureSpots = [];
        for (const geo of ts.caveData.geodes) {
          featureSpots.push({
            pos: new THREE.Vector3(geo.world.x, geo.world.y + 1.4, geo.world.z),
            color: '#C084FC',
            baseInt: 9.0,
          });
        }
        if (ts.caveData.tier === 5 && ts.caveData.lavaCells.size > 0) {
          let bestKey = null;
          let bestD = Infinity;
          for (const key of ts.caveData.lavaCells) {
            const [lx, lz] = key.split(',').map(Number);
            const wx = ORIGIN_X + (lx + 0.5) * VOXEL_SIZE;
            const wz = ORIGIN_Z + (lz + 0.5) * VOXEL_SIZE;
            const d = (wx - playerPos.x) ** 2 + (wz - playerPos.z) ** 2;
            if (d < bestD) {
              bestD = d;
              bestKey = { wx, wz };
            }
          }
          if (bestKey && bestD < 500) {
            const ly = getCaveFloorYAtWorld(ts.caveData, bestKey.wx, bestKey.wz);
            featureSpots.push({
              pos: new THREE.Vector3(bestKey.wx, ly + 1.1, bestKey.wz),
              color: '#FF5A1F',
              baseInt: 12.0 + Math.sin(elapsed * 6.5) * 2.2,
            });
          }
        }
        featureSpots.sort((a, b) => a.pos.distanceToSquared(playerPos) - b.pos.distanceToSquared(playerPos));
        for (let i = 0; i < this.featureLightPool.length; i++) {
          const fl = this.featureLightPool[i];
          if (i < featureSpots.length) {
            fl.visible = true;
            fl.position.copy(featureSpots[i].pos);
            fl.color.set(featureSpots[i].color);
            fl.intensity = featureSpots[i].baseInt;
          } else {
            fl.visible = false;
            fl.intensity = 0;
          }
        }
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
