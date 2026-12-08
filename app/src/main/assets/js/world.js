import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { getTierConfig, MINE_TIERS, ORE_MAP, SPECIAL_TIER_MAP } from './data.js';
import { dampPose, evaluateKopiPose } from './kopi_miner.js';
import { loadGLB } from './glb_loader.js';
import {
  applyRockDamageVisual,
  createBlacksmithBedMesh,
  createConsumableMesh,
  createDripstoneSpireMesh,
  createForgedItemMesh,
  createGlowstickMesh,
  createHammerMesh,
  createIcicleMesh,
  createNameplateTexture,
  createPickaxeMesh,
  createRemoteMinerAvatar,
  createRockMesh,
  createRoughOreNuggetMesh,
  createSignTexture,
  createStalactiteMesh,
  flatMat,
  resetRockDamageVisual,
} from './meshes.js';
import { ScreamerManager } from './screamer_ai.js';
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
  getCaveCeilingYAtWorld,
  getCaveFloorYAtWorld,
  getCaveSdfAtWorld,
  getCaveSdfGradAtWorld,
  getFloorIYAtGrid,
  isLavaAtWorld,
  isSulfurAcidAtWorld,
  isVoxelSolidAtWorld,
  renderCaveMinimap,
  worldToGrid,
} from './voxel_cave.js';

function createTiledBoxGeometry(w, h, d, tileScaleX = 1, tileScaleY = 1) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const norm = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (ny > 0.5) {
      uv.setXY(i, u * w * tileScaleX, v * d * tileScaleY);
    } else if (nx > 0.5) {
      uv.setXY(i, u * d * tileScaleX, v * h * tileScaleY);
    } else {
      uv.setXY(i, u * w * tileScaleX, v * h * tileScaleY);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export class GameWorld {
  constructor(scene, { onAlert } = {}) {
    this.scene = scene;
    this.onAlert = onAlert || null;
    this.colliders = [];
    this.interactables = [];
    this.particles = [];
    this.rackDisplays = [];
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
    this.brightnessMul = 1.0;
    this.fullbright = false;

    // Detailed Workshop GLB root + animated references
    this.workshopRoot = new THREE.Group();
    this.scene.add(this.workshopRoot);
    this.workshopReady = false;
    this.workshopLoadingPromise = null;
    this.forgeRefs = {
      hearthNode: null,
      hearthFirebed: null,
      flameGroup: null,
      flameChildren: [],
      hearthLight: null,
      bellowsNode: null,
      bellowsBag: null,
      bellowsTop: null,
      bellowsBot: null,
      bellowsNozzle: null,
      cruciblePot: null,
      crucibleStaticContents: [],
      anvilStation: null,
      anvilStaticBarNode: null,
      restingHammerNode: null,
      quenchBarrelNode: null,
      quenchWaterNode: null,
      grindStation: null,
      grindWheelPivot: null,
      grindPedalNode: null,
      upgradeSwordGroup: null,
      astrolabeNodes: [],
      potionNodes: [],
      bannerNodes: [],
      dwarfRoot: null,
      dwarfTorso: null,
      dwarfHead: null,
      dwarfArmL: null,
      dwarfArmR: null,
      sconceLights: [],
    };
    this.suppressIdleGrindSparks = false;
    this.suppressIdleBellows = false;
    this.suppressIdleBarrelSteam = false;
    this.forgeHeatOverride = null;

    // Workshop Ambient & Station VFX particle pools
    this.vfxEmbers = [];
    this.vfxDust = [];
    this.vfxSteam = [];
    this.vfxGrindSparks = [];
    this.vfxMagicOrbs = [];

    // Push-to-Open / Auto-Close Double Workshop Exit Doors at Z = 6.52
    this.workshopDoor = {
      group: null,
      leftPivot: null,
      rightPivot: null,
      frameMeshes: [],
      woodMeshes: [],
      ironMeshes: [],
      angle: 0,
      targetAngle: 0,
      swingDir: 0,
      soundOpened: false,
      doorZ: 6.52,
    };

    // Elevator 3D assembly & interactive 3D wall control panel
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
      travelDir: 0,
      travelSpeed: 0,
      floorButtons: [],
      minimapCanvas: null,
      minimapTex: null,
      minimapScreen: null,
      lastMinimapRefresh: 0,
      minimapDirty: true,
    };

    // Voxel / Polygonal Cave & Physical Drop state
    this.inMine = false;
    this.isNightTime = gameState.isNight();
    this.activeTier = gameState.state.activeMineTier || 1;
    this.mineContainer = new THREE.Group();
    this.scene.add(this.mineContainer);
    this.screamerManager = new ScreamerManager(this.mineContainer, {
      onAlert: (...args) => this.onAlert?.(...args),
    });
    this.tierStates = new Map();
    this.rocks = [];
    this.workshopDrops = [];
    this.remotePlayers = new Map();
    this.sculkPulses = [];
    this.bedMesh = null;
    this.sulfurBubbleTimer = 0;

    // Mobile-friendly pooled PointLights for cave features & placed glowsticks (max 6 lights -> 60 FPS)
    this.glowLightPool = [];
    this.featureLightPool = [];
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight('#22D3EE', 0, 18.5, 1.15);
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
    this._buildWorkshopAnchorsAndColliders();
    this._buildWorkshopDoor();
    this._initWorkshopVFX();
    this._buildCorridorAndElevator();
    this._loadWorkshopGLB();

    this.refreshDebtSign();
    this.refreshAllWallRacks();
    this.exitToWorkshop();
  }

  _addCollider(minX, maxX, minZ, maxZ, topY = Infinity, tag = null) {
    const entry = { minX, maxX, minZ, maxZ, topY, tag };
    this.colliders.push(entry);
    return entry;
  }

  _registerInteractable(root, type, label, actionText, extra = {}) {
    root.traverse((obj) => {
      if (obj.isMesh || obj.isInstancedMesh) {
        obj.userData.interactable = { type, label, actionText, ...extra };
      }
    });
    this.interactables.push({ root, type, label, actionText, ...extra });
  }

  _buildLights() {
    this.ambientLight = new THREE.AmbientLight('#FFF7ED', 0.44);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight('#FDE68A', '#261810', 0.48);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight('#FFD9B3', 0.72);
    this.dirLight.position.set(4.5, 9.5, 4.2);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 0.5;
    this.dirLight.shadow.camera.far = 26;
    this.dirLight.shadow.camera.left = -9.5;
    this.dirLight.shadow.camera.right = 9.5;
    this.dirLight.shadow.camera.top = 9.5;
    this.dirLight.shadow.camera.bottom = -9.5;
    this.dirLight.shadow.bias = -0.0008;
    this.dirLight.shadow.normalBias = 0.025;
    this.scene.add(this.dirLight);

    this.fillDir = new THREE.DirectionalLight('#93C5FD', 0.28);
    this.fillDir.position.set(-7, 7, 8);
    this.scene.add(this.fillDir);

    this.forgeLight = new THREE.PointLight('#FF7A28', 8.5, 17, 1.25);
    this.forgeLight.position.set(0, 2.05, -1.75);
    this.forgeLight.castShadow = true;
    this.forgeLight.shadow.mapSize.set(512, 512);
    this.forgeLight.shadow.camera.near = 0.25;
    this.forgeLight.shadow.camera.far = 14;
    this.forgeLight.shadow.bias = -0.0012;
    this.scene.add(this.forgeLight);

    const workshopCenterLight = new THREE.PointLight('#FFE8C8', 5.2, 20, 1.18);
    workshopCenterLight.position.set(0, 4.4, 1.4);
    this.scene.add(workshopCenterLight);

    const southCornerLight = new THREE.PointLight('#FDBA74', 3.4, 13, 1.25);
    southCornerLight.position.set(-4.2, 3.3, 4.6);
    this.scene.add(southCornerLight);

    this.tunnelLight = new THREE.PointLight('#FDBA74', 5.6, 16, 1.15);
    this.tunnelLight.position.set(0, 3.6, 11.2);
    this.scene.add(this.tunnelLight);

    this.workshopLights.push(
      { light: this.forgeLight, base: 8.5 },
      { light: workshopCenterLight, base: 5.2 },
      { light: southCornerLight, base: 3.4 },
      { light: this.tunnelLight, base: 5.6 }
    );
  }

  _buildWorkshopAnchorsAndColliders() {
    // Colliders aligned strictly with the 14m x 13m GLB Classic Workshop (X: -7..+7, Z: -6.5..+6.5)
    // Perimeter walls (leaving doorway X: -1.06 .. +1.06 at Z = 6.52 open for swinging door)
    this._addCollider(-7.4, 7.4, -7.0, -6.36);
    this._addCollider(-7.4, -6.76, -6.9, 6.9);
    this._addCollider(6.76, 7.4, -6.9, 6.9);
    this._addCollider(-7.4, -1.08, 6.32, 6.9);
    this._addCollider(1.08, 7.4, 6.32, 6.9);

    // Furniture & Stations colliders (tall walls/hearth/racks/merchant block permanently; low benches/tables/barrels/bed allow jumping onto)
    this._addCollider(-1.68, 1.50, -3.55, -1.15, Infinity, 'forge_hearth'); // BlazingForgeHearth (tall chimney)
    this._addCollider(0.90, 2.22, -2.35, -1.08, 0.88, 'prep_stand');        // OrePrepAndCrucibleStand
    this._addCollider(-0.65, 0.65, -0.95, 0.25, 0.85, 'anvil');             // LargeAnvilStation
    this._addCollider(-1.68, -0.80, -1.00, -0.15, 0.86, 'quench_barrel');   // Quenching Barrel
    this._addCollider(1.12, 2.15, -0.88, 0.22, 0.88, 'grind_station');      // GrindingWheelStation
    this._addCollider(2.25, 4.35, -3.18, -1.52, 0.88, 'prod_table');        // ProductUpgradeTable (Enhance)
    this._addCollider(-5.40, -3.95, -0.48, 1.65, 0.88, 'stat_table');       // StatUpgradeTable (4 Stats)
    this._addCollider(-6.35, -3.65, -5.80, -3.10, Infinity, 'rack_left');   // ClassicWeaponRacks Left
    this._addCollider(-4.50, -2.15, -6.50, -4.25, Infinity, 'rack_back');   // ClassicWeaponRacks Back
    this._addCollider(4.65, 6.90, -1.90, 1.80, Infinity, 'merchant_corner');// DwarfMerchantCorner + Counter
    this._addCollider(4.70, 6.20, -5.80, -4.80, 0.86, 'ne_barrels');        // NE Barrels
    this._addCollider(-6.30, -4.75, 4.50, 5.75, 0.86, 'sw_barrels');        // SW Barrels

    // Handcrafted Blacksmith Bed in SE Corner (mattress/blanket top y ~ 0.55m)
    const bed = createBlacksmithBedMesh();
    bed.position.set(5.48, 0, 5.15);
    bed.rotation.y = Math.PI / 2;
    this.workshopRoot.add(bed);
    this.bedMesh = bed;
    this._addCollider(4.56, 6.40, 4.59, 5.71, 0.55, 'bed');
    this._registerInteractable(bed, 'bed', 'Giường Nghỉ Thợ Rèn', 'Nghỉ ngơi qua đêm (+15 HP) [E]');

    const bedSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.42, 0.64),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('GIƯỜNG NGHỈ', 'HỒI +15 HP & QUA ĐÊM', '[E] Ngủ đến 06:00 sáng', '#60A5FA'),
      })
    );
    bedSign.position.set(5.48, 1.85, 5.15);
    bedSign.rotation.y = -Math.PI * 0.72;
    this.workshopRoot.add(bedSign);
    this._registerInteractable(bedSign, 'bed', 'Giường Nghỉ Thợ Rèn', 'Nghỉ ngơi qua đêm (+15 HP) [E]');

    // Overhead Workshop Station Signs (clear, compact floating boards above key stations)
    const forgeSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.78),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('LÒ RÈN 6 BƯỚC', 'CHẾ TẠO VŨ KHÍ & GIÁP', '[E] Bắt đầu rèn', '#FB923C'),
      })
    );
    forgeSign.position.set(0, 3.05, -1.28);
    this.workshopRoot.add(forgeSign);
    this._registerInteractable(forgeSign, 'forge', 'Lò Rèn 6 Bước', 'Mở Lò Rèn & Nấu Quặng');

    const enhSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 0.72),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('ĐE CƯỜNG HÓA', '+1 ĐẾN +10 MẠO HIỂM', '[E] Đập Cường Hóa', '#E879F9'),
      })
    );
    enhSign.position.set(3.30, 2.28, -2.35);
    enhSign.rotation.y = -0.35;
    this.workshopRoot.add(enhSign);
    this._registerInteractable(enhSign, 'enhance', 'Đe Cường Hóa (+10)', 'Đập Cường Hóa Mạo Hiểm');

    const upSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 0.72),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('BÀN NÂNG CẤP', '4 CHỈ SỐ VĨNH VIỄN', '[E] Nâng Cấp Bản Thân', '#38BDF8'),
      })
    );
    upSign.position.set(-4.65, 2.15, 0.60);
    upSign.rotation.y = Math.PI / 2 - 0.18;
    this.workshopRoot.add(upSign);
    this._registerInteractable(upSign, 'upgrade', 'Bàn Nâng Cấp Bản Thân', 'Nâng Cấp 4 Chỉ Số');

    this.debtSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.95, 0.92),
      new THREE.MeshBasicMaterial({ color: '#FFFFFF' })
    );
    this.debtSignMesh.position.set(4.85, 2.98, 0.25);
    this.debtSignMesh.rotation.y = -Math.PI / 2;
    this.workshopRoot.add(this.debtSignMesh);
    this._registerInteractable(this.debtSignMesh, 'debt', 'Ông Chủ Nợ & Cửa Hàng', 'Bán Đồ, Trả Nợ & Mua Đồ Mỏ');

    // 6 Slim Handcrafted Wall Plaques mounted on West Wall (0..2) and South Wall (3..5)
    const rackConfigs = [
      { pos: [-6.78, 1.82, 3.42], rotY: Math.PI / 2, platePos: [-6.86, 0.96, 3.42], plateRotY: Math.PI / 2 },
      { pos: [-6.78, 1.82, 4.48], rotY: Math.PI / 2, platePos: [-6.86, 0.96, 4.48], plateRotY: Math.PI / 2 },
      { pos: [-6.78, 1.82, 5.54], rotY: Math.PI / 2, platePos: [-6.86, 0.96, 5.54], plateRotY: Math.PI / 2 },
      { pos: [-5.35, 1.82, 6.28], rotY: Math.PI, platePos: [-5.35, 0.96, 6.36], plateRotY: Math.PI },
      { pos: [-4.05, 1.82, 6.28], rotY: Math.PI, platePos: [-4.05, 0.96, 6.36], plateRotY: Math.PI },
      { pos: [-2.75, 1.82, 6.28], rotY: Math.PI, platePos: [-2.75, 0.96, 6.36], plateRotY: Math.PI },
    ];
    const plaqueOakMat = flatMat('#362214', { roughness: 0.84, metalness: 0.08 });
    const plaqueTrimMat = flatMat('#9A6F22', { roughness: 0.34, metalness: 0.82 });
    const plaquePegMat = flatMat('#2C333D', { roughness: 0.42, metalness: 0.85 });

    rackConfigs.forEach((cfg, i) => {
      const rackHolder = new THREE.Group();

      const plaqueGroup = new THREE.Group();
      plaqueGroup.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      plaqueGroup.rotation.y = cfg.rotY;

      // Compact dark-oak back plaque recessed against wall so weapons & armor stand cleanly in front
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.94, 0.024), plaqueOakMat);
      board.position.set(0, -0.02, -0.14);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.028, 0.032), plaqueTrimMat);
      topBar.position.set(0, 0.45, -0.135);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.028, 0.032), plaqueTrimMat);
      botBar.position.set(0, -0.49, -0.135);
      plaqueGroup.add(board, topBar, botBar);

      // Two slim rear pegs tucked behind mounted item
      for (const sx of [-0.11, 0.11]) {
        const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.055, 6), plaquePegMat);
        peg.rotation.x = Math.PI / 2;
        peg.position.set(sx, 0.12, -0.098);
        plaqueGroup.add(peg);
      }

      const mountNode = new THREE.Group();
      mountNode.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      mountNode.rotation.y = cfg.rotY;

      const plateMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.92, 0.36),
        new THREE.MeshBasicMaterial({ color: '#FFFFFF' })
      );
      plateMesh.position.set(cfg.platePos[0], cfg.platePos[1], cfg.platePos[2]);
      plateMesh.rotation.y = cfg.plateRotY;

      rackHolder.add(plaqueGroup, mountNode, plateMesh);
      this.workshopRoot.add(rackHolder);

      this.rackDisplays.push({
        group: rackHolder,
        mountNode,
        plateMesh,
        index: i,
        glbNode: null,
      });
      this._registerInteractable(rackHolder, 'rack', `Giá Treo Kỷ Niệm #${i + 1}`, 'Treo / Lấy Vũ Khí & Giáp', { rackIndex: i });
    });
  }

  _buildWorkshopDoor() {
    const doorZ = this.workshopDoor.doorZ;
    const doorGroup = new THREE.Group();
    doorGroup.position.set(0, 0, doorZ);

    const frameMat = flatMat('#4A3321', { roughness: 0.88, metalness: 0.08 });
    const woodMat = flatMat('#5D3A21', { roughness: 0.84, metalness: 0.06 });
    const ironMat = flatMat('#334155', { roughness: 0.42, metalness: 0.84 });
    const brassMat = flatMat('#D97706', { roughness: 0.28, metalness: 0.9 });

    // Heavy Timber U-Frame
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.04, 0.42), frameMat);
    postL.position.set(-1.17, 1.52, 0);
    const postR = postL.clone();
    postR.position.set(1.17, 1.52, 0);
    const header = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.24, 0.44), frameMat);
    header.position.set(0, 3.0, 0);
    const threshold = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.02, 0.44), ironMat);
    threshold.position.set(0, 0.01, 0);

    doorGroup.add(postL, postR, header, threshold);
    this.workshopDoor.frameMeshes.push(postL, postR, header);

    const buildDoorLeaf = (isLeft) => {
      const pivot = new THREE.Group();
      pivot.position.set(isLeft ? -1.06 : 1.06, 0, 0);
      const dir = isLeft ? 1 : -1;

      const leafW = 1.05;
      const leafH = 2.86;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, 0.09), woodMat);
      panel.position.set(dir * (leafW * 0.5), leafH * 0.5 + 0.01, 0);
      pivot.add(panel);
      this.workshopDoor.woodMeshes.push(panel);

      // Vertical center iron edge trim
      const stile = new THREE.Mesh(new THREE.BoxGeometry(0.055, leafH, 0.115), ironMat);
      stile.position.set(dir * (leafW - 0.025), leafH * 0.5 + 0.01, 0);
      pivot.add(stile);
      this.workshopDoor.ironMeshes.push(stile);

      // 3 Horizontal wrought-iron straps + rivets
      for (const strapY of [0.58, 1.44, 2.34]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.92, 0.075, 0.115), ironMat);
        strap.position.set(dir * (leafW * 0.48), strapY, 0);
        pivot.add(strap);
        this.workshopDoor.ironMeshes.push(strap);
      }

      // Brass ring pull handles on BOTH inside (-Z) & corridor (+Z) faces
      for (const faceZ of [-0.07, 0.07]) {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, 0.025), ironMat);
        plate.position.set(dir * (leafW - 0.16), 1.24, faceZ);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 8, 14), brassMat);
        ring.position.set(dir * (leafW - 0.16), 1.18, faceZ + (faceZ > 0 ? 0.025 : -0.025));
        pivot.add(plate, ring);
        this.workshopDoor.ironMeshes.push(plate);
      }

      return pivot;
    };

    const leftPivot = buildDoorLeaf(true);
    const rightPivot = buildDoorLeaf(false);
    doorGroup.add(leftPivot, rightPivot);

    // Overhead exit sign facing into workshop (-Z)
    this.mineSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.72),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('LỐI RA HẦM MỎ', 'ĐẨY CỬA ĐỂ MỞ', 'Đi thẳng tới Thang Máy Mỏ', '#34D399'),
      })
    );
    this.mineSignMesh.position.set(0, 3.55, -0.22);
    this.mineSignMesh.rotation.y = Math.PI;
    doorGroup.add(this.mineSignMesh);

    this.scene.add(doorGroup);
    this.workshopDoor.group = doorGroup;
    this.workshopDoor.leftPivot = leftPivot;
    this.workshopDoor.rightPivot = rightPivot;
  }

  _initWorkshopVFX() {
    // 1. Hearth rising glowing ash & spark embers
    const emberGeo = new THREE.OctahedronGeometry(0.032, 0);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? '#FEF08A' : i % 2 === 0 ? '#FB923C' : '#F97316',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(emberGeo, mat);
      this.workshopRoot.add(mesh);
      const life = Math.random();
      this.vfxEmbers.push({
        mesh,
        life,
        maxLife: 0.9 + Math.random() * 0.9,
        baseX: (Math.random() - 0.5) * 0.72,
        baseZ: -2.16 + (Math.random() - 0.5) * 0.55,
        speedY: 0.85 + Math.random() * 0.95,
        swayPhase: Math.random() * Math.PI * 2,
      });
    }

    // 2. Quench Barrel subtle steam wisps (-1.24, 0.78, -0.56)
    const steamGeo = new THREE.IcosahedronGeometry(0.11, 0);
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#E2E8F0',
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(steamGeo, mat);
      this.workshopRoot.add(mesh);
      this.vfxSteam.push({
        mesh,
        life: i / 10,
        maxLife: 1.8 + Math.random() * 0.7,
        baseX: -1.24 + (Math.random() - 0.5) * 0.34,
        baseZ: -0.56 + (Math.random() - 0.5) * 0.34,
      });
    }

    // 3. Ambient Grindstone tangential sparks at (1.62, 1.18, -0.35)
    const sparkGeo = new THREE.BoxGeometry(0.014, 0.014, 0.055);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? '#FEF08A' : '#F97316',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      this.workshopRoot.add(mesh);
      this.vfxGrindSparks.push({
        mesh,
        vel: new THREE.Vector3(),
        life: i * 0.04,
        maxLife: 0.36 + Math.random() * 0.22,
      });
    }

    // 4. Floating Golden/Rune Magic Particles around Upgrade Stations
    const orbGeo = new THREE.OctahedronGeometry(0.026, 0);
    for (let i = 0; i < 14; i++) {
      const isStats = i >= 8;
      const mat = new THREE.MeshBasicMaterial({
        color: isStats ? (i % 2 === 0 ? '#38BDF8' : '#A855F7') : (i % 2 === 0 ? '#FDE047' : '#FB923C'),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(orbGeo, mat);
      this.workshopRoot.add(mesh);
      this.vfxMagicOrbs.push({
        mesh,
        center: isStats ? new THREE.Vector3(-4.65, 1.24, 0.56) : new THREE.Vector3(3.30, 1.32, -2.35),
        radius: isStats ? 0.38 + (i % 3) * 0.08 : 0.32 + (i % 3) * 0.07,
        speed: (isStats ? 1.35 : 1.75) * (i % 2 === 0 ? 1 : -1),
        phase: (i / 14) * Math.PI * 2,
        ampY: 0.18 + (i % 3) * 0.05,
      });
    }

    // 5. Floating Warm Workshop Dust Motes
    const dustGeo = new THREE.BoxGeometry(0.018, 0.018, 0.018);
    for (let i = 0; i < 34; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#FDE68A',
        transparent: true,
        opacity: 0.28 + Math.random() * 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(dustGeo, mat);
      mesh.position.set((Math.random() - 0.5) * 11.5, 0.6 + Math.random() * 3.8, (Math.random() - 0.5) * 10.5);
      this.workshopRoot.add(mesh);
      this.vfxDust.push({
        mesh,
        baseX: mesh.position.x,
        baseY: mesh.position.y,
        baseZ: mesh.position.z,
        phase: Math.random() * Math.PI * 2,
        speed: 0.35 + Math.random() * 0.45,
      });
    }
  }

  _buildCorridorAndElevator() {
    // Connecting stone corridor from z=6.60 to z=16.10 (center z=11.35, length=9.5m, inner width X: -2.4..2.4)
    const tunnelFloor = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.4, 9.6), flatMat('#4B525E'));
    tunnelFloor.position.set(0, -0.2, 11.35);
    const tunnelCeil = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.5, 9.6), flatMat('#363B45'));
    tunnelCeil.position.set(0, 4.4, 11.35);
    const tWallL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.6, 9.6), flatMat('#535B69'));
    tWallL.position.set(-2.9, 2.2, 11.35);
    const tWallR = tWallL.clone();
    tWallR.position.set(2.9, 2.2, 11.35);
    this.scene.add(tunnelFloor, tunnelCeil, tWallL, tWallR);

    // Timber corridor supports
    for (const tz of [7.6, 10.2, 12.8, 15.3]) {
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.2, 0.28), flatMat('#6B4423'));
      postL.position.set(-2.35, 2.1, tz);
      const postR = postL.clone();
      postR.position.set(2.35, 2.1, tz);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.3, 0.3), flatMat('#6B4423'));
      lintel.position.set(0, 4.05, tz);
      this.scene.add(postL, postR, lintel);
    }

    // Corridor wall lanterns
    for (const side of [-2.42, 2.42]) {
      const torch = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        flatMat('#FBBF24', { emissive: '#F97316', emissiveIntensity: 1.5 })
      );
      torch.position.set(side, 2.75, 11.2);
      this.scene.add(torch);
    }

    // Corridor side colliders (keep player inside [-2.4, 2.4] from z=6.6 to z=16.0)
    this._addCollider(-3.5, -2.4, 6.6, 16.0);
    this._addCollider(2.4, 3.5, 6.6, 16.0);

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

    for (const sx of [-1.62, 1.62]) {
      const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.0, 3.2), glassMat);
      sideGlass.position.set(sx, 1.55, 0);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 3.3), trimGold);
      rail.position.set(sx, 1.15, 0);
      elev.add(sideGlass, rail);
    }
    for (const cx of [-1.58, 1.58]) {
      for (const cz of [-1.68, 1.68]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.3, 0.22), steelMat);
        post.position.set(cx, 1.65, cz);
        elev.add(post);
      }
    }

    const lampBulb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.12, 8),
      flatMat('#FEF08A', { emissive: '#FBBF24', emissiveIntensity: 1.5 })
    );
    lampBulb.position.y = 3.08;
    elev.add(lampBulb);

    this.elevator.cabinLight = new THREE.PointLight('#FDE68A', 5.5, 9, 1.2);
    this.elevator.cabinLight.position.set(0, 2.85, 0);
    elev.add(this.elevator.cabinLight);

    const fDoorL = new THREE.Mesh(new THREE.BoxGeometry(1.52, 3.05, 0.12), doorMat);
    const fDoorR = fDoorL.clone();
    fDoorL.position.set(-0.76, 1.52, -1.68);
    fDoorR.position.set(0.76, 1.52, -1.68);
    elev.add(fDoorL, fDoorR);
    this.elevator.frontDoorL = fDoorL;
    this.elevator.frontDoorR = fDoorR;

    const rDoorL = new THREE.Mesh(new THREE.BoxGeometry(1.52, 3.05, 0.12), doorMat);
    const rDoorR = rDoorL.clone();
    rDoorL.position.set(-0.76, 1.52, 1.68);
    rDoorR.position.set(0.76, 1.52, 1.68);
    elev.add(rDoorL, rDoorR);
    this.elevator.rearDoorL = rDoorL;
    this.elevator.rearDoorR = rDoorR;

    // 3D Wall Control Panel mounted on right cabin wall facing inward (-X)
    this._buildElevatorWallConsole(elev, steelMat, trimGold);

    const elevSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.78),
      new THREE.MeshBasicMaterial({
        map: createSignTexture('THANG MÁY MỎ', '5 TẦNG HANG ĐA GIÁC', 'Bước vào & bấm nút 3D bên phải', '#38BDF8'),
      })
    );
    elevSign.position.set(0, 3.48, -1.86);
    elevSign.rotation.y = Math.PI;
    elev.add(elevSign);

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
    elev.traverse((o) => {
      if (o.isMesh && !o.material?.transparent) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    for (const m of [tunnelFloor, tunnelCeil, tWallL, tWallR, endFrameL, endFrameR, endFrameTop]) {
      m.receiveShadow = true;
      if (m !== tunnelFloor) m.castShadow = true;
    }

    this._addCollider(-2.1, -1.52, 16.0, 19.6);
    this._addCollider(1.52, 2.1, 16.0, 19.6);
  }

  _loadWorkshopGLB() {
    this.workshopLoadingPromise = loadGLB('models/forge_workshop.glb')
      .then(({ scene: glbScene }) => {
        this._integrateWorkshopGLB(glbScene);
        this.workshopReady = true;
      })
      .catch((err) => {
        console.error('Failed to load workshop GLB:', err);
      });
  }

  _integrateWorkshopGLB(glbScene) {
    this.workshopRoot.add(glbScene);

    // Map specific GLB node indices & named stations cleanly
    const byNodeIdx = new Map();
    glbScene.traverse((obj) => {
      if (obj.userData?.gltfNodeIdx !== undefined) {
        byNodeIdx.set(obj.userData.gltfNodeIdx, obj);
      }
      if (obj.isLight) {
        const base = obj.userData.baseIntensity ?? obj.intensity ?? 1.2;
        this.workshopLights.push({ light: obj, base });
        if (this.inMine) {
          obj.intensity = this.activeTier >= 4 ? 0.2 : base * 0.25;
        }
      }
    });

    // 1. Carve South Wall Exit Doorway (nodes 15, 19, 46)
    const solidSouthWall = byNodeIdx.get(15);
    if (solidSouthWall && solidSouthWall.isMesh) {
      const stoneMat = solidSouthWall.material;
      solidSouthWall.visible = false;
      const wallZ = 6.66;
      const leftWall = new THREE.Mesh(createTiledBoxGeometry(5.9, 5.4, 0.32, 0.25, 0.25), stoneMat);
      leftWall.position.set(-4.05, 2.7, wallZ);
      const rightWall = new THREE.Mesh(createTiledBoxGeometry(5.9, 5.4, 0.32, 0.25, 0.25), stoneMat);
      rightWall.position.set(4.05, 2.7, wallZ);
      const topLintel = new THREE.Mesh(createTiledBoxGeometry(2.2, 2.45, 0.32, 0.25, 0.25), stoneMat);
      topLintel.position.set(0, 4.175, wallZ);
      this.workshopRoot.add(leftWall, rightWall, topLintel);
    }

    const solidSouthBaseboard = byNodeIdx.get(19);
    if (solidSouthBaseboard && solidSouthBaseboard.isMesh) {
      const baseMat = solidSouthBaseboard.material;
      solidSouthBaseboard.visible = false;
      const bLeft = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.34, 0.14), baseMat);
      bLeft.position.set(-4.05, 0.17, 6.43);
      const bRight = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.34, 0.14), baseMat);
      bRight.position.set(4.05, 0.17, 6.43);
      this.workshopRoot.add(bLeft, bRight);
    }

    // Extract authentic wood/frame/iron materials from static door [46] and hide it
    const staticDoorGroup = byNodeIdx.get(46);
    if (staticDoorGroup) {
      const frameNode = byNodeIdx.get(47);
      const woodNode = byNodeIdx.get(48);
      const ironNode = byNodeIdx.get(50) || byNodeIdx.get(49);
      if (frameNode?.isMesh) {
        for (const m of this.workshopDoor.frameMeshes) m.material = frameNode.material;
      }
      if (woodNode?.isMesh) {
        for (const m of this.workshopDoor.woodMeshes) m.material = woodNode.material;
      }
      if (ironNode?.isMesh) {
        for (const m of this.workshopDoor.ironMeshes) m.material = ironNode.material;
      }
      staticDoorGroup.visible = false;
      staticDoorGroup.traverse((o) => {
        o.visible = false;
      });
    }

    // 2. Wire animated station sub-nodes
    this.forgeRefs.hearthNode = byNodeIdx.get(128) || null;
    this.forgeRefs.hearthFirebed = byNodeIdx.get(137) || null;

    const flameGroup = glbScene.getObjectByName('ForgeFlameTongues');
    if (flameGroup) {
      this.forgeRefs.flameGroup = flameGroup;
      this.forgeRefs.flameChildren = flameGroup.children.map((c, idx) => ({
        node: c,
        baseScaleY: c.scale.y || 1,
        basePosY: c.position.y,
        phase: idx * 0.85,
      }));
    }
    this.forgeRefs.hearthLight = byNodeIdx.get(151)?.children?.find((c) => c.isLight) || null;
    this.forgeRefs.bellowsNode = byNodeIdx.get(152) || null;
    if (this.forgeRefs.bellowsNode) {
      this.forgeRefs.bellowsNode.userData.baseScaleY = this.forgeRefs.bellowsNode.scale.y || 1;
      this.forgeRefs.bellowsNode.userData.basePosY = this.forgeRefs.bellowsNode.position.y;
    }
    this.forgeRefs.bellowsNozzle = byNodeIdx.get(154) || null;
    this.forgeRefs.bellowsBot = byNodeIdx.get(155) || null;
    this.forgeRefs.bellowsBag = byNodeIdx.get(156) || null;
    this.forgeRefs.bellowsTop = byNodeIdx.get(157) || null;
    for (const sub of [this.forgeRefs.bellowsBag, this.forgeRefs.bellowsTop]) {
      if (sub) {
        sub.userData.basePosY = sub.position.y;
        sub.userData.baseScaleY = sub.scale.y || 1;
      }
    }

    const crucible = byNodeIdx.get(191) || glbScene.getObjectByName('SmeltingCruciblePot') || null;
    this.forgeRefs.cruciblePot = crucible;
    if (crucible) {
      crucible.userData.baseParent = crucible.parent;
      crucible.userData.basePos = crucible.position.clone();
      crucible.userData.baseQuat = crucible.quaternion.clone();
      crucible.userData.baseScale = crucible.scale.clone();
      this.forgeRefs.crucibleStaticContents = [198, 204, 205]
        .map((idx) => byNodeIdx.get(idx))
        .filter(Boolean);
    }

    this.forgeRefs.anvilStation = glbScene.getObjectByName('LargeAnvilStation') || null;
    this.forgeRefs.anvilStaticBarNode = byNodeIdx.get(216) || null;
    this.forgeRefs.restingHammerNode = byNodeIdx.get(217) || null;
    this.forgeRefs.quenchBarrelNode = byNodeIdx.get(221) || null;
    this.forgeRefs.quenchWaterNode = byNodeIdx.get(225) || null;

    this.forgeRefs.grindStation = glbScene.getObjectByName('GrindingWheelStation') || null;
    this.forgeRefs.grindWheelPivot = glbScene.getObjectByName('GrindstoneWheelPivot') || null;
    this.forgeRefs.grindPedalNode = byNodeIdx.get(237) || null;
    if (this.forgeRefs.grindPedalNode) {
      this.forgeRefs.grindPedalNode.userData.baseRotX = this.forgeRefs.grindPedalNode.rotation.x;
    }

    const upgradeSword = byNodeIdx.get(252);
    if (upgradeSword) {
      this.forgeRefs.upgradeSwordGroup = upgradeSword;
      upgradeSword.userData.baseY = upgradeSword.position.y;
    }

    for (const astIdx of [274, 275, 276]) {
      const node = byNodeIdx.get(astIdx);
      if (node) this.forgeRefs.astrolabeNodes.push(node);
    }
    for (const potIdx of [278, 280, 282]) {
      const node = byNodeIdx.get(potIdx);
      if (node) {
        node.userData.baseY = node.position.y;
        this.forgeRefs.potionNodes.push(node);
      }
    }
    for (const bIdx of [350, 371]) {
      const bNode = byNodeIdx.get(bIdx);
      if (bNode) {
        bNode.userData.baseRotZ = bNode.rotation.z;
        bNode.userData.baseRotX = bNode.rotation.x;
        this.forgeRefs.bannerNodes.push(bNode);
      }
    }

    const dwarf = glbScene.getObjectByName('DwarfShopkeeper');
    if (dwarf) {
      this.forgeRefs.dwarfRoot = dwarf;
      dwarf.userData.baseY = dwarf.position.y;
      this.forgeRefs.dwarfTorso = byNodeIdx.get(656) || null;
      this.forgeRefs.dwarfHead = byNodeIdx.get(661) || null;
      this.forgeRefs.dwarfArmL = byNodeIdx.get(682) || null;
      this.forgeRefs.dwarfArmR = byNodeIdx.get(685) || null;
      if (this.forgeRefs.dwarfHead) this.forgeRefs.dwarfHead.userData.baseRotZ = this.forgeRefs.dwarfHead.rotation.z;
      if (this.forgeRefs.dwarfArmR) this.forgeRefs.dwarfArmR.userData.baseRotX = this.forgeRefs.dwarfArmR.rotation.x;
      if (this.forgeRefs.dwarfArmR) this.forgeRefs.dwarfArmR.userData.baseRotZ = this.forgeRefs.dwarfArmR.rotation.z;
    }

    for (let s = 0; s < 6; s++) {
      const sconce = glbScene.getObjectByName(`WallSconce_${s}`);
      if (sconce) {
        sconce.traverse((o) => {
          if (o.isLight) this.forgeRefs.sconceLights.push({ light: o, phase: s * 1.4 });
        });
      }
    }

    // 3. Register GLB stations as game interactables
    for (const name of ['BlazingForgeHearth', 'LargeAnvilStation', 'OrePrepAndCrucibleStand', 'GrindingWheelStation']) {
      const obj = glbScene.getObjectByName(name);
      if (obj) this._registerInteractable(obj, 'forge', 'Lò Rèn 6 Bước', 'Mở Lò Rèn & Nấu Quặng');
    }

    const prodTable = glbScene.getObjectByName('ProductUpgradeTable');
    if (prodTable) this._registerInteractable(prodTable, 'enhance', 'Đe Cường Hóa (+10)', 'Đập Cường Hóa Mạo Hiểm');

    const statTable = glbScene.getObjectByName('StatUpgradeTable');
    if (statTable) this._registerInteractable(statTable, 'upgrade', 'Bàn Nâng Cấp Bản Thân', 'Nâng Cấp 4 Chỉ Số');

    const merchantCorner = glbScene.getObjectByName('DwarfMerchantCorner');
    if (merchantCorner) {
      this._registerInteractable(merchantCorner, 'debt', 'Ông Chủ Nợ & Cửa Hàng', 'Bán Đồ, Trả Nợ & Mua Đồ Mỏ');
    }

    for (let i = 0; i < 6; i++) {
      const rackObj = glbScene.getObjectByName(`EmptyWallWeaponArmorRack_${i + 1}`);
      if (rackObj) {
        // Hide oversized GLB wooden frame/arms that occluded mounted weapons/armor
        rackObj.traverse((o) => {
          if (o.isMesh) o.visible = false;
        });
        if (this.rackDisplays[i]) {
          this.rackDisplays[i].glbNode = rackObj;
        }
      }
    }

    // 4. Sync jumpable Workshop station collider footprints & tabletop topY directly from GLB geometry
    glbScene.updateMatrixWorld(true);
    const syncJumpCollider = (tag, obj, fallbackTopY = 0.88) => {
      if (!obj) return;
      const col = this.colliders.find((c) => c.tag === tag);
      if (!col) return;
      const meshBox = new THREE.Box3();
      const totalBox = new THREE.Box3();
      let foundBase = false;
      let maxSurfaceY = 0;
      obj.traverse((child) => {
        if (!child.isMesh || !child.visible) return;
        meshBox.setFromObject(child);
        if (meshBox.isEmpty()) return;
        // Skip levitating props/decor above tabletop (e.g. rune sword, astrolabe, signs)
        if (meshBox.min.y > 0.94 || meshBox.max.y > 1.38) return;
        if (!foundBase) {
          totalBox.copy(meshBox);
          foundBase = true;
        } else {
          totalBox.union(meshBox);
        }
        if (meshBox.max.y > maxSurfaceY) {
          maxSurfaceY = meshBox.max.y;
        }
      });
      if (foundBase) {
        col.minX = totalBox.min.x;
        col.maxX = totalBox.max.x;
        col.minZ = totalBox.min.z;
        col.maxZ = totalBox.max.z;
        col.topY = THREE.MathUtils.clamp(maxSurfaceY || fallbackTopY, 0.45, 1.22);
      }
    };

    syncJumpCollider('prep_stand', glbScene.getObjectByName('OrePrepAndCrucibleStand'), 0.88);
    syncJumpCollider('anvil', glbScene.getObjectByName('LargeAnvilStation'), 0.85);
    syncJumpCollider('grind_station', glbScene.getObjectByName('GrindingWheelStation'), 0.88);
    syncJumpCollider('prod_table', prodTable, 0.88);
    syncJumpCollider('stat_table', statTable, 0.88);
    if (this.forgeRefs.quenchBarrelNode) {
      syncJumpCollider('quench_barrel', this.forgeRefs.quenchBarrelNode, 0.86);
    }

    // Enable realistic shadows across workshop architecture & forge props
    glbScene.traverse((o) => {
      if (o.isMesh && o.visible && !o.material?.transparent) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.workshopRoot.traverse((o) => {
      if (o.isMesh && !o.material?.transparent) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    if (this.workshopDoor.group) {
      this.workshopDoor.group.traverse((o) => {
        if (o.isMesh && !o.material?.transparent) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
    }

    // Re-sync workshop visibility cleanly in case player entered mine before load finished
    this.workshopRoot.visible = !this.inMine;
    if (this.workshopDoor.group) {
      this.workshopDoor.group.visible = !this.inMine;
    }
  }

  _buildElevatorWallConsole(elev, steelMat, trimGold) {
    const consoleGrp = new THREE.Group();
    consoleGrp.position.set(1.48, 1.44, 0);
    consoleGrp.rotation.y = -Math.PI / 2; // Front faces -X into cabin interior

    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.96, 0.12), steelMat);
    consoleGrp.add(housing);

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(1.40, 0.04, 0.14), trimGold);
    frameTop.position.y = 0.48;
    const frameBot = frameTop.clone();
    frameBot.position.y = -0.48;
    consoleGrp.add(frameTop, frameBot);

    // Live 2D Floor Map Screen on upper half of 3D panel
    const mapCanvas = document.createElement('canvas');
    mapCanvas.width = 512;
    mapCanvas.height = 240;
    const mapTex = new THREE.CanvasTexture(mapCanvas);
    mapTex.colorSpace = THREE.SRGBColorSpace;
    this.elevator.minimapCanvas = mapCanvas;
    this.elevator.minimapTex = mapTex;

    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.46),
      new THREE.MeshBasicMaterial({ map: mapTex })
    );
    screenMesh.position.set(0, 0.21, 0.068);
    consoleGrp.add(screenMesh);
    this.elevator.minimapScreen = screenMesh;
    this._registerInteractable(screenMesh, 'elev_minimap', 'Màn Hình Bản Đồ Tầng', 'Xem sơ đồ hang động hiện tại');

    // 7 Physical Pushable 3D Buttons: [Tầng 1..5] + [Tầng Đặc Biệt ĐB] + [Về Xưởng]
    const btnConfigs = [
      { floor: 1, short: 'T1', label: 'Nút Tầng 1 - Đá Thường', x: -0.525, y: -0.22 },
      { floor: 2, short: 'T2', label: 'Nút Tầng 2 - Đá Khoáng Vật', x: -0.35, y: -0.22 },
      { floor: 3, short: 'T3', label: 'Nút Tầng 3 - Chuyển Giao', x: -0.175, y: -0.22 },
      { floor: 4, short: 'T4', label: 'Nút Tầng 4 - Đá Tảng Sâu', x: 0.0, y: -0.22 },
      { floor: 5, short: 'T5', label: 'Nút Tầng 5 - Lõi Dung Nham', x: 0.175, y: -0.22 },
      { floor: 'special', short: 'ĐB', label: 'Nút Tầng Đặc Biệt (Ngày 5, 10, 15...)', x: 0.35, y: -0.22 },
      { floor: 0, short: 'XƯỞNG', label: 'Nút Về Xưởng Rèn', x: 0.525, y: -0.22 },
    ];

    this.elevator.floorButtons = [];
    for (const cfg of btnConfigs) {
      const btnHolder = new THREE.Group();
      btnHolder.position.set(cfg.x, cfg.y, 0.065);

      const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.23, 0.02), flatMat('#0F172A', { roughness: 0.5 }));
      btnHolder.add(bezel);

      const faceCanvas = document.createElement('canvas');
      faceCanvas.width = 128;
      faceCanvas.height = 160;
      const faceTex = new THREE.CanvasTexture(faceCanvas);
      faceTex.colorSpace = THREE.SRGBColorSpace;

      const capMat = new THREE.MeshStandardMaterial({
        map: faceTex,
        roughness: 0.35,
        metalness: 0.25,
        emissive: '#0EA5E9',
        emissiveIntensity: 0.18,
      });

      const capMesh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.19, 0.052), capMat);
      capMesh.position.z = 0.022;
      btnHolder.add(capMesh);

      const ledMat = flatMat('#38BDF8', { emissive: '#38BDF8', emissiveIntensity: 1.2 });
      const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.024, 0.025), ledMat);
      ledBar.position.set(0, 0.125, 0.015);
      btnHolder.add(ledBar);

      consoleGrp.add(btnHolder);

      const entry = {
        floor: cfg.floor,
        short: cfg.short,
        label: cfg.label,
        btnHolder,
        capMesh,
        capMat,
        ledMesh: ledBar,
        ledMat,
        faceCanvas,
        faceTex,
        baseZ: 0.022,
        pressTimer: 0,
      };
      this.elevator.floorButtons.push(entry);
      this._registerInteractable(capMesh, 'elev_floor', cfg.label, 'Nhấn Nút Thang Máy [E]', { floor: cfg.floor });
    }

    elev.add(consoleGrp);
    this.refreshElevatorConsole(null);
  }

  pressElevatorButtonVisual(floorNum) {
    for (const btn of this.elevator.floorButtons) {
      if (btn.floor === floorNum) {
        btn.pressTimer = 0.28;
      }
    }
    this.elevator.minimapDirty = true;
  }

  refreshElevatorConsole(playerPos = null) {
    const unlocked = gameState.state.unlockedMineTier || 1;
    const currentFloor = this.inMine ? this.activeTier : 0;
    const specialOpen = gameState.isSpecialTierOpenToday();
    const specialCfg = gameState.getSpecialTierConfig();

    for (const btn of this.elevator.floorButtons) {
      const isHome = btn.floor === 0;
      const isSpecialBtn = btn.floor === 'special';
      const isCurrent = isSpecialBtn ? (this.inMine && typeof currentFloor === 'string') : btn.floor === currentFloor;
      const isUnlocked = isHome || (isSpecialBtn ? specialOpen : btn.floor <= unlocked);
      const isNextUnlock = !isHome && !isSpecialBtn && btn.floor === unlocked + 1;
      const tierCfg = !isHome && !isSpecialBtn ? MINE_TIERS[btn.floor - 1] : isSpecialBtn ? specialCfg : null;

      let bgColor = '#1E293B';
      let borderColor = '#475569';
      let textColor = '#CBD5E1';
      let subText = '';
      let ledColor = '#334155';

      if (isCurrent) {
        bgColor = '#064E3B';
        borderColor = '#34D399';
        textColor = '#6EE7B7';
        subText = 'ĐANG Ở';
        ledColor = '#34D399';
      } else if (isHome) {
        bgColor = '#3B2314';
        borderColor = '#F59E0B';
        textColor = '#FDE68A';
        subText = 'TRỞ VỀ';
        ledColor = '#F59E0B';
      } else if (isSpecialBtn) {
        if (specialOpen && specialCfg) {
          bgColor = '#2E1065';
          borderColor = '#C084FC';
          textColor = '#F3E8FF';
          subText = 'MIỄN PHÍ';
          ledColor = '#C084FC';
        } else {
          bgColor = '#18181B';
          borderColor = '#3F3F46';
          textColor = '#71717A';
          subText = 'NGÀY 5,10';
          ledColor = '#3F3F46';
        }
      } else if (isUnlocked) {
        bgColor = '#0F2942';
        borderColor = '#38BDF8';
        textColor = '#E0F2FE';
        subText = 'SẴN SÀNG';
        ledColor = '#38BDF8';
      } else if (isNextUnlock && tierCfg) {
        bgColor = '#3F230D';
        borderColor = '#FBBF24';
        textColor = '#FDE68A';
        subText = `${tierCfg.unlockCost >= 1000 ? `${tierCfg.unlockCost / 1000}K` : tierCfg.unlockCost}G`;
        ledColor = '#F59E0B';
      } else {
        bgColor = '#18181B';
        borderColor = '#3F3F46';
        textColor = '#71717A';
        subText = 'KHÓA';
        ledColor = '#3F3F46';
      }

      const ctx = btn.faceCanvas.getContext('2d');
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, 128, 160);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 120, 152);
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.font = btn.short.length > 3 ? 'bold 26px sans-serif' : 'bold 46px sans-serif';
      ctx.fillText(btn.short, 64, 82);
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(subText, 64, 130);
      btn.faceTex.needsUpdate = true;

      btn.ledMat.color.set(ledColor);
      btn.ledMat.emissive.set(ledColor);
      btn.capMat.emissive.set(borderColor);
      btn.capMat.emissiveIntensity = isCurrent ? 0.42 : isSpecialBtn && specialOpen ? 0.36 : isUnlocked ? 0.16 : 0.04;

      if (btn.capMesh.userData.interactable) {
        if (isHome) {
          btn.capMesh.userData.interactable.actionText = isCurrent ? 'Đang ở Xưởng Rèn' : 'Lên Thang Máy về Xưởng [E]';
        } else if (isSpecialBtn) {
          btn.capMesh.userData.interactable.label = specialOpen && specialCfg
            ? specialCfg.name
            : 'Tầng Đặc Biệt (Mở Ngày 5, 10, 15...)';
          btn.capMesh.userData.interactable.actionText = !specialOpen
            ? 'Tầng Đặc Biệt chỉ mở vào Ngày 5, 10, 15...'
            : isCurrent
              ? `Đang ở ${specialCfg.name}`
              : `Vào ${specialCfg.name} (Miễn phí) [E]`;
        } else if (isUnlocked) {
          btn.capMesh.userData.interactable.actionText = isCurrent ? `Đang ở Tầng ${btn.floor}` : `Đi tới Tầng ${btn.floor} [E]`;
        } else if (isNextUnlock && tierCfg) {
          btn.capMesh.userData.interactable.actionText = `Mở Tầng ${btn.floor} (${tierCfg.unlockCost.toLocaleString()}G) [E]`;
        } else {
          btn.capMesh.userData.interactable.actionText = `Cần mở Tầng ${btn.floor - 1} trước`;
        }
      }
    }

    // Update live minimap texture on upper screen
    const mc = this.elevator.minimapCanvas;
    if (mc) {
      const ctx = mc.getContext('2d');
      ctx.fillStyle = '#090D16';
      ctx.fillRect(0, 0, 512, 240);

      const previewTier = this.inMine ? this.activeTier : (gameState.state.activeMineTier || 1);
      const prev = this.getTierCavePreview(previewTier);
      const tierCfg = getTierConfig(previewTier);
      const isSpecialActive = typeof previewTier === 'string';

      // Draw minimap into right half (256..498, 12..228)
      const mapCanvas = document.createElement('canvas');
      mapCanvas.width = 236;
      mapCanvas.height = 216;
      const explored = gameState.state.exploredMap?.[previewTier] || [];
      renderCaveMinimap(
        mapCanvas,
        prev.caveData,
        explored,
        this.inMine ? playerPos : null,
        prev.glowsticks,
        prev.rocks
      );
      ctx.drawImage(mapCanvas, 264, 12);
      ctx.strokeStyle = isSpecialActive ? '#C084FC' : '#38BDF8';
      ctx.lineWidth = 3;
      ctx.strokeRect(264, 12, 236, 216);

      // Left info column
      ctx.textAlign = 'left';
      ctx.fillStyle = isSpecialActive ? '#C084FC' : '#38BDF8';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(
        this.inMine
          ? isSpecialActive
            ? 'TẦNG ĐẶC BIỆT'
            : `ĐANG Ở: TẦNG ${this.activeTier}`
          : 'TẠI XƯỞNG RÈN',
        16,
        40
      );

      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText(tierCfg.name.replace(/^Tầng (Đặc Biệt|\d+):\s*/, '').slice(0, 20), 16, 76);

      const aliveRocks = prev.rocks.filter((r) => r.alive).length;
      ctx.fillStyle = '#34D399';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText(`Ổ quặng: ${aliveRocks}/${prev.rocks.length}`, 16, 114);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '17px sans-serif';
      ctx.fillText(`Ngày ${gameState.state.dayNumber} • #${gameState.state.worldSeed}`, 16, 148);
      ctx.fillText(
        specialOpen && specialCfg ? `Mở ĐB: ${specialCfg.shortName}` : `Mở khóa: Tầng 1-${unlocked}`,
        16,
        178
      );

      ctx.fillStyle = '#FBBF24';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('Nhắm nút & nhấn [E]', 16, 214);

      this.elevator.minimapTex.needsUpdate = true;
    }
  }

  setRestingHammerVisible(visible) {
    if (this.forgeRefs.restingHammerNode) {
      this.forgeRefs.restingHammerNode.visible = Boolean(visible);
    }
  }

  setAnvilStaticBarVisible(visible) {
    if (this.forgeRefs.anvilStaticBarNode) {
      this.forgeRefs.anvilStaticBarNode.visible = Boolean(visible);
    }
  }

  setCrucibleStaticContentsVisible(visible) {
    for (const n of this.forgeRefs.crucibleStaticContents) {
      n.visible = Boolean(visible);
    }
  }

  setElevatorDoors(frontOpen, rearOpen) {
    if (this.elevator.frontTarget !== frontOpen || this.elevator.rearTarget !== rearOpen) {
      this.elevator.frontTarget = frontOpen;
      this.elevator.rearTarget = rearOpen;
    }
  }

  setElevatorTravel(dir = 0) {
    this.elevator.travelDir = dir;
    const moving = dir !== 0;
    for (const s of this.elevator.shaftStrips) {
      s.visible = moving;
    }
  }

  // ============ SEED & 5-TIER POLYGONAL CAVE MANAGEMENT ============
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
    this.screamerManager.resetForNewSeed(gameState.state.worldSeed || '123456');
    this.refreshElevatorConsole(null);
    if (this.inMine) {
      this.enterMineTier(this.activeTier);
    }
  }

  _getOrBuildTierState(tierKey) {
    if (this.tierStates.has(tierKey)) {
      return this.tierStates.get(tierKey);
    }

    const seed = gameState.state.worldSeed || '123456';
    const caveData = generateVoxelCave(seed, tierKey);
    const tierCfg = getTierConfig(tierKey);
    const isSpecial = typeof tierKey === 'string';
    const tierNum = isSpecial ? (tierCfg.hazardTier || 4) : Number(tierKey) || 1;

    const rootGroup = new THREE.Group();
    const { group: voxelGroup, lavaMesh } = buildCulledCaveMeshes(caveData);
    voxelGroup.traverse((o) => {
      if (o.material) o.material.isSharedBlockMat = true;
    });
    voxelGroup.updateMatrixWorld(true);
    rootGroup.add(voxelGroup);

    // Sample exact polygonal cave floor Y across a footprint so props never hover on ridges or slopes
    const downRay = new THREE.Raycaster();
    const downDir = new THREE.Vector3(0, -1, 0);
    const rayOrigin = new THREE.Vector3();
    const sampleMeshFloorY = (wx, wz, approxY, radius = 0.6, sink = 0.08) => {
      const offsets =
        radius > 0
          ? [
              [0, 0],
              [radius, 0],
              [-radius, 0],
              [0, radius],
              [0, -radius],
            ]
          : [[0, 0]];
      let centerY = null;
      let minEdgeY = Infinity;
      for (let i = 0; i < offsets.length; i++) {
        const [ox, oz] = offsets[i];
        rayOrigin.set(wx + ox, approxY + 1.85, wz + oz);
        downRay.set(rayOrigin, downDir);
        downRay.near = 0.05;
        downRay.far = 4.6;
        const hits = downRay.intersectObject(voxelGroup, true);
        const floorHit = hits.find((h) => h.face && h.face.normal.y > 0.15);
        if (floorHit) {
          if (i === 0) centerY = floorHit.point.y;
          if (floorHit.point.y < minEdgeY) minEdgeY = floorHit.point.y;
        }
      }
      if (centerY !== null && Number.isFinite(minEdgeY)) {
        return Math.min(centerY, minEdgeY + 0.12) - sink;
      }
      if (centerY !== null) return centerY - sink;
      if (Number.isFinite(minEdgeY)) return minEdgeY - sink;
      return approxY - sink;
    };

    // Ceiling Stalactites (specialized jagged spires in Dripstone cavern)
    if (tierKey !== 'frozen') {
      for (const st of caveData.stalactites) {
        let cone;
        if (tierKey === 'dripstone') {
          cone = createDripstoneSpireMesh(st.rad, st.len, true);
        } else {
          const colHex =
            tierKey === 'deep_dark'
              ? '#111827'
              : tierKey === 'sulfur'
                ? '#6A5B36'
                : tierNum >= 4
                  ? '#333640'
                  : tierNum === 2
                    ? '#8B7973'
                    : '#636873';
          cone = createStalactiteMesh(st.len, st.rad, colHex);
        }
        cone.position.set(st.x, st.y, st.z);
        rootGroup.add(cone);
      }
    }

    // Dripstone floor Stalagmites (physical obstacles)
    const stalagmites = [];
    if (tierKey === 'dripstone' && caveData.stalagmites?.length) {
      for (const sg of caveData.stalagmites) {
        const approxY = getCaveFloorYAtWorld(caveData, sg.x, sg.z);
        const sy = sampleMeshFloorY(sg.x, sg.z, approxY, sg.rad * 0.65, 0.06);
        const spire = createDripstoneSpireMesh(sg.rad, sg.h, false);
        spire.position.set(sg.x, sy, sg.z);
        rootGroup.add(spire);
        stalagmites.push({ ...sg, y: sy, mesh: spire });
      }
    }

    // Frozen falling Icicles (heat from lit Oil Lantern -> melts & drops on player for 20 HP)
    const icicles = [];
    if (tierKey === 'frozen' && caveData.icicles?.length) {
      for (const ic of caveData.icicles) {
        const mesh = createIcicleMesh(ic.rad, ic.len);
        mesh.position.set(ic.x, ic.y, ic.z);
        rootGroup.add(mesh);
        icicles.push({
          mesh,
          basePos: new THREE.Vector3(ic.x, ic.y, ic.z),
          pos: mesh.position,
          floorY: ic.floorY,
          len: ic.len,
          rad: ic.rad,
          heat: 0,
          state: 'hanging',
          fallVel: 0,
          shatterTimer: 0,
          hitPlayer: false,
        });
      }
    }

    // Deep Dark acoustic Sculk crystal spots (dark by default, glow cyan when step pulse sweeps over)
    const sculkMeshes = [];
    if (tierKey === 'deep_dark' && caveData.sculkSpots?.length) {
      const sculkGeo = new THREE.OctahedronGeometry(0.18, 0);
      for (const sp of caveData.sculkSpots) {
        const mat = flatMat('#083344', {
          roughness: 0.28,
          metalness: 0.45,
          emissive: '#06B6D4',
          emissiveIntensity: 0.02,
        });
        const m = new THREE.Mesh(sculkGeo, mat);
        const approxY = getCaveFloorYAtWorld(caveData, sp.x, sp.z);
        const wy = sampleMeshFloorY(sp.x, sp.z, approxY, 0.1, 0.02);
        m.position.set(sp.x, wy + sp.size * 0.25, sp.z);
        m.scale.set(sp.size * 5.2, sp.size * 3.8, sp.size * 5.2);
        m.rotation.y = Math.random() * Math.PI * 2;
        rootGroup.add(m);
        sculkMeshes.push({ mesh: m, mat, pos: m.position, glow: 0.02 });
      }
    }

    const tierHash = typeof tierKey === 'string'
      ? tierKey.split('').reduce((a, ch) => a + ch.charCodeAt(0), 17)
      : tierNum * 13;

    const rocks = [];
    caveData.oreSpots.forEach((spot, idx) => {
      spot.y = sampleMeshFloorY(spot.x, spot.z, spot.y, 0.72, 0.08);
      const group = createRockMesh(tierCfg, idx + tierHash);
      group.position.set(spot.x, spot.y, spot.z);
      rootGroup.add(group);
      const rockScale = group.userData?.damageRig?.scale || 1.0;
      const rockObj = {
        index: idx,
        ix: spot.ix,
        iz: spot.iz,
        group,
        tier: tierKey,
        hp: tierCfg.rockHp,
        maxHp: tierCfg.rockHp,
        alive: true,
        respawnTimer: 0,
        basePos: new THREE.Vector3(spot.x, spot.y, spot.z),
        colliderRadius: 0.88 * rockScale,
        colliderHeight: 1.28 * rockScale,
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
      tier: tierKey,
      caveData,
      rootGroup,
      voxelGroup,
      lavaMesh,
      rocks,
      stalagmites,
      icicles,
      sculkMeshes,
      glowsticks: [],
      droppedPickups: [],
    };
    this.tierStates.set(tierKey, tierState);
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
    this.workshopRoot.visible = false;
    if (this.workshopDoor.group) this.workshopDoor.group.visible = false;
    if (this.dirLight) this.dirLight.castShadow = false;
    if (this.forgeLight) this.forgeLight.castShadow = false;

    this._applyCaveLighting(tierNum);
    this.screamerManager.onEnterTier(tierNum, tierState);
    this.setElevatorDoors(0, 1);
    this.refreshElevatorConsole(null);
  }

  exitToWorkshop() {
    this.inMine = false;
    this.workshopRoot.visible = true;
    if (this.workshopDoor.group) this.workshopDoor.group.visible = true;
    if (this.dirLight) this.dirLight.castShadow = true;
    if (this.forgeLight) this.forgeLight.castShadow = true;

    while (this.mineContainer.children.length > 0) {
      this.mineContainer.remove(this.mineContainer.children[0]);
    }
    this.rocks = [];
    this._clearSculkPulses();
    this.screamerManager.onExitToWorkshop();

    for (const pl of this.glowLightPool) {
      pl.visible = false;
      pl.intensity = 0;
    }
    for (const fl of this.featureLightPool) {
      fl.visible = false;
      fl.intensity = 0;
    }

    this.applyTimeOfDayLighting(gameState.isNight());
    this.setElevatorDoors(1, 0);
    this.refreshElevatorConsole(null);
  }

  setBrightnessMultiplier(brightness) {
    this.brightnessMul = Math.max(0.5, Math.min(2.0, Number(brightness) || 1.0));
    this.applyTimeOfDayLighting(this.isNightTime);
  }

  setFullbright(enabled) {
    this.fullbright = Boolean(enabled);
    this.applyTimeOfDayLighting(this.isNightTime);
  }

  spawnScreamerAhead(playerPos, playerYaw) {
    const ts = this.getActiveTierState();
    if (!this.inMine || !ts) return null;
    return this.screamerManager.spawnAhead(playerPos, playerYaw, this.activeTier, ts);
  }

  clearAllMonsters() {
    const count = this.screamerManager.screamers.length;
    this.screamerManager.clearAll();
    return count;
  }

  teleportPlayerToZone(controller, dest) {
    if (!controller) return;
    controller.elevatorRiding = false;
    controller.iceVelX = 0;
    controller.iceVelZ = 0;
    controller.jumpOffset = 0;
    controller.jumpVel = 0;
    controller.isGrounded = true;

    if (dest === 'workshop') {
      this.exitToWorkshop();
      controller.refillOxygen?.();
      controller.position.set(0, controller.currentEyeOffset || 1.65, 3.6);
      controller.yaw = 0;
      controller.camYaw = 0;
      controller.prevYaw = 0;
      controller.pitch = -0.05;
      controller.camPitch = -0.05;
      controller.refreshLeftHandViewmodel?.();
      this.refreshElevatorConsole(null);
      return;
    }

    gameState.setActiveMineTier(dest, true);
    this.enterMineTier(dest);
    const spawnX = 0;
    const spawnZ = ORIGIN_Z + 2.4;
    this.revealAroundPlayer(spawnX, spawnZ, 5);
    const groundY = this.getGroundY(spawnX, spawnZ);
    controller.position.set(spawnX, groundY + (controller.currentEyeOffset || 1.65), spawnZ);
    controller.yaw = Math.PI;
    controller.camYaw = Math.PI;
    controller.prevYaw = Math.PI;
    controller.pitch = -0.04;
    controller.camPitch = -0.04;
    controller.refreshLeftHandViewmodel?.();
    this.refreshElevatorConsole(controller.position);
  }

  applyTimeOfDayLighting(isNight) {
    this.isNightTime = Boolean(isNight);
    if (!this.ambientLight || !this.hemiLight || !this.dirLight || !this.fillDir) return;
    if (this.inMine) {
      this._applyCaveLighting(this.activeTier);
      return;
    }

    const b = Math.max(0.5, Math.min(2.0, this.brightnessMul ?? 1.0));
    const extraLift = b > 1.0 ? (b - 1.0) * 0.14 : 0;

    if (this.isNightTime) {
      this.scene.background = new THREE.Color('#070504');
      this.scene.fog = new THREE.FogExp2('#070504', 0.016);
      this.scene.environmentIntensity = 0.28 * b;
      this.ambientLight.intensity = 0.14 * b + extraLift;
      this.hemiLight.intensity = 0.16 * b + extraLift * 0.75;
      this.dirLight.intensity = 0.22 * b;
      this.fillDir.intensity = 0.09 * b;
      for (const wl of this.workshopLights) {
        if (wl.light === this.forgeLight) {
          wl.light.intensity = wl.base * 1.08 * Math.max(0.55, Math.min(1.85, b));
        } else {
          wl.light.intensity = wl.base * 0.44 * Math.max(0.55, Math.min(1.85, b));
        }
      }
    } else {
      this.scene.background = new THREE.Color('#130F0C');
      this.scene.fog = new THREE.FogExp2('#130F0C', 0.008);
      this.scene.environmentIntensity = 0.72 * b;
      this.ambientLight.intensity = 0.44 * b + extraLift;
      this.hemiLight.intensity = 0.48 * b + extraLift * 0.75;
      this.dirLight.intensity = 0.72 * b;
      this.fillDir.intensity = 0.28 * b;
      for (const wl of this.workshopLights) {
        wl.light.intensity = wl.base * Math.max(0.55, Math.min(1.85, b));
      }
    }
  }

  _applyCaveLighting(tierKey) {
    if (!this.ambientLight || !this.hemiLight || !this.dirLight || !this.fillDir) return;
    const cfg = getTierConfig(tierKey);
    const isNight = this.isNightTime;
    const isPitchDark = tierKey === 'deep_dark';
    const nightMul = isNight && !isPitchDark ? 0.56 : 1.0;
    const b = Math.max(0.5, Math.min(2.0, this.brightnessMul ?? 1.0));
    if (this.fullbright) {
      this.scene.background = new THREE.Color('#2A3342');
      this.scene.fog = new THREE.FogExp2('#2A3342', 0.0022);
      this.scene.environmentIntensity = 1.1 * b;
      this.ambientLight.intensity = 1.75 * b;
      this.hemiLight.intensity = 1.55 * b;
      this.hemiLight.color.set('#F8FAFC');
      this.dirLight.intensity = 1.15 * b;
      this.fillDir.intensity = 0.72 * b;
      for (const wl of this.workshopLights) {
        wl.light.intensity = wl.base * 1.1 * b;
      }
      return;
    }

    const extraLift = b > 1.0 ? (b - 1.0) * (isPitchDark ? 0.035 : 0.11) : 0;

    this.scene.background = new THREE.Color(cfg.ambientColor);
    this.scene.fog = new THREE.FogExp2(
      cfg.ambientColor,
      (cfg.fogDensity ?? 0.025) * (isNight && !isPitchDark ? 1.18 : 1.0)
    );
    const envBase = cfg.envIntensity ?? (tierKey === 1 ? 0.24 : tierKey === 2 ? 0.08 : 0.03);
    this.scene.environmentIntensity = envBase * nightMul * b;

    this.ambientLight.intensity = (cfg.ambientIntensity ?? 0.16) * nightMul * b + extraLift;
    this.hemiLight.intensity = (cfg.hemiIntensity ?? 0.18) * nightMul * b + extraLift * 0.6;
    this.hemiLight.color.set(cfg.lightColor || '#CBD5E1');

    const deepScale =
      tierKey === 'deep_dark'
        ? 0
        : tierKey === 'dripstone'
          ? 0.08
          : tierKey === 'frozen'
            ? 0.14
            : tierKey === 'sulfur'
              ? 0.1
              : tierKey === 1
                ? 0.2
                : tierKey === 2
                  ? 0.04
                  : tierKey === 3
                    ? 0.015
                    : 0.008;
    this.dirLight.intensity = 0.82 * deepScale * nightMul * b;
    this.fillDir.intensity = 0.32 * deepScale * nightMul * b;

    for (const wl of this.workshopLights) {
      wl.light.intensity = (tierKey === 1 ? wl.base * 0.22 : 0.16) * b;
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

  getCeilingY(wx, wz) {
    if (!this.inMine || wz < ORIGIN_Z - 0.1) return 4.2;
    const caveData = this.getActiveCaveData();
    if (!caveData) return 6.0;
    return getCaveCeilingYAtWorld(caveData, wx, wz);
  }

  getRockSurfaceY(rock, wx, wz) {
    if (!rock || !rock.alive || !rock.group) return null;
    const dx = wx - rock.basePos.x;
    const dz = wz - rock.basePos.z;
    const maxR = (rock.colliderRadius || 1.06) + 0.35;
    if (dx * dx + dz * dz > maxR * maxR) return null;

    const ray = this._surfaceRay || (this._surfaceRay = new THREE.Raycaster());
    const down = this._surfaceDown || (this._surfaceDown = new THREE.Vector3(0, -1, 0));
    const origin = this._surfaceOrigin || (this._surfaceOrigin = new THREE.Vector3());
    const wNorm = this._surfaceNorm || (this._surfaceNorm = new THREE.Vector3());
    const nMat = this._surfaceNormMat || (this._surfaceNormMat = new THREE.Matrix3());

    rock.group.updateMatrixWorld(true);
    origin.set(wx, rock.basePos.y + (rock.colliderHeight || 1.4) + 1.8, wz);
    ray.set(origin, down);
    ray.near = 0.02;
    ray.far = 4.5;
    const hits = ray.intersectObject(rock.group, true);
    let topY = null;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h.face || !h.object.visible) continue;
      nMat.getNormalMatrix(h.object.matrixWorld);
      wNorm.copy(h.face.normal).applyMatrix3(nMat).normalize();
      if (wNorm.y > 0.34 && (topY === null || h.point.y > topY)) {
        topY = h.point.y;
      }
    }
    return topY;
  }

  getSurfaceGroundY(wx, wz, refFeetY = 0) {
    if (!this.inMine || wz < ORIGIN_Z - 0.1) {
      let bestWorkshopY = 0;
      const pad = 0.16;
      for (let i = 0; i < this.colliders.length; i++) {
        const c = this.colliders[i];
        if (!Number.isFinite(c.topY)) continue;
        if (wx >= c.minX - pad && wx <= c.maxX + pad && wz >= c.minZ - pad && wz <= c.maxZ + pad) {
          // Only stand/step on table/bed top once feet have jumped near or above tabletop level
          if (refFeetY >= c.topY - 0.32 && c.topY > bestWorkshopY) {
            bestWorkshopY = c.topY;
          }
        }
      }
      return bestWorkshopY;
    }
    const caveData = this.getActiveCaveData();
    const baseFloor = caveData ? getCaveFloorYAtWorld(caveData, wx, wz) : 0;
    const ts = this.getActiveTierState();
    if (!ts) return baseFloor;

    const ray = this._surfaceRay || (this._surfaceRay = new THREE.Raycaster());
    const down = this._surfaceDown || (this._surfaceDown = new THREE.Vector3(0, -1, 0));
    const origin = this._surfaceOrigin || (this._surfaceOrigin = new THREE.Vector3());
    const wNorm = this._surfaceNorm || (this._surfaceNorm = new THREE.Vector3());
    const nMat = this._surfaceNormMat || (this._surfaceNormMat = new THREE.Matrix3());

    const maxAllowedY = refFeetY + 0.78;
    const rayStartY = Math.max(refFeetY + 1.05, baseFloor + 2.85);
    origin.set(wx, rayStartY, wz);
    ray.set(origin, down);
    ray.near = 0.02;
    ray.far = Math.max(3.8, rayStartY - baseFloor + 2.5);

    const targets = this._surfaceTargets || (this._surfaceTargets = []);
    targets.length = 0;

    if (ts.voxelGroup) {
      const ch = ts.voxelGroup.children;
      for (let i = 0; i < ch.length; i++) {
        const m = ch[i];
        const bb = m.geometry?.boundingBox;
        if (bb) {
          if (wx >= bb.min.x - 0.25 && wx <= bb.max.x + 0.25 && wz >= bb.min.z - 0.25 && wz <= bb.max.z + 0.25) {
            targets.push(m);
          }
        } else if (m.isMesh) {
          targets.push(m);
        }
      }
    }

    for (let i = 0; i < this.rocks.length; i++) {
      const r = this.rocks[i];
      if (!r.alive) continue;
      const rad = (r.colliderRadius || 1.06) + 0.45;
      const dx = wx - r.basePos.x;
      const dz = wz - r.basePos.z;
      if (dx * dx + dz * dz <= rad * rad) {
        targets.push(r.group);
      }
    }

    if (ts.stalagmites?.length) {
      for (let i = 0; i < ts.stalagmites.length; i++) {
        const sg = ts.stalagmites[i];
        const rad = sg.rad + 0.4;
        const dx = wx - sg.x;
        const dz = wz - sg.z;
        if (dx * dx + dz * dz <= rad * rad && sg.mesh) {
          targets.push(sg.mesh);
        }
      }
    }

    let bestY = baseFloor;
    if (targets.length > 0) {
      const hits = ray.intersectObjects(targets, true);
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (!h.face || !h.object.visible) continue;
        if (h.point.y > maxAllowedY || h.point.y < baseFloor - 0.22) continue;
        nMat.getNormalMatrix(h.object.matrixWorld);
        wNorm.copy(h.face.normal).applyMatrix3(nMat).normalize();
        if (wNorm.y > 0.36 && h.point.y > bestY) {
          bestY = h.point.y;
        }
      }
    }
    return bestY;
  }

  getCaveWallPushout(wx, wz, minClear = 0.4) {
    if (!this.inMine || wz < ORIGIN_Z - 0.2) return null;
    if (wz < ORIGIN_Z + 1.35 && Math.abs(wx) < 1.32) return null;
    const caveData = this.getActiveCaveData();
    if (!caveData) return null;
    const sdf = getCaveSdfAtWorld(caveData, wx, wz);
    if (sdf >= minClear) return null;
    const grad = getCaveSdfGradAtWorld(caveData, wx, wz);
    return {
      pen: minClear - sdf,
      nx: grad.nx,
      nz: grad.nz,
    };
  }

  clampThirdPersonCamera(anchorPos, camPos) {
    if (!anchorPos || !camPos) return camPos;

    // Outside mine (Workshop): keep XZ out of walls and Y safely above floor / below roof
    if (!this.inMine || camPos.z < ORIGIN_Z - 0.1) {
      const cl = this.resolveCollision(camPos.x, camPos.z, 0.34, anchorPos.y);
      camPos.x = cl.x;
      camPos.z = cl.z;
      camPos.y = THREE.MathUtils.clamp(camPos.y, 0.42, 3.85);
      return camPos;
    }

    // 1. Clamp camera XZ inside cave SDF + boulder colliders
    const cl = this.resolveCollision(camPos.x, camPos.z, 0.36, Math.max(anchorPos.y, camPos.y));
    camPos.x = cl.x;
    camPos.z = cl.z;
    const wallPush = this.getCaveWallPushout(camPos.x, camPos.z, 0.44);
    if (wallPush) {
      camPos.x += wallPush.nx * wallPush.pen;
      camPos.z += wallPush.nz * wallPush.pen;
    }

    // 2. Clamp initial Y strictly between local floor and ceiling
    const camFloor0 = this.getSurfaceGroundY(camPos.x, camPos.z, Math.max(anchorPos.y, camPos.y) + 0.6);
    const camCeil0 = this.getCeilingY(camPos.x, camPos.z);
    const minY0 = camFloor0 + 0.42;
    const maxY0 = Math.max(minY0 + 0.14, camCeil0 - 0.34);
    camPos.y = THREE.MathUtils.clamp(camPos.y, minY0, maxY0);

    // 3. 3D Raycast from corpse torso toward camera to prevent looking through backface walls/floors
    const ts = this.getActiveTierState();
    if (ts) {
      const anchorFloor = this.getSurfaceGroundY(anchorPos.x, anchorPos.z, anchorPos.y + 0.5);
      const rayStart = this._camClampStart || (this._camClampStart = new THREE.Vector3());
      const rayDir = this._camClampDir || (this._camClampDir = new THREE.Vector3());
      rayStart.set(anchorPos.x, Math.max(anchorPos.y + 0.55, anchorFloor + 0.55), anchorPos.z);
      rayDir.subVectors(camPos, rayStart);
      const dist = rayDir.length();

      if (dist > 0.18) {
        rayDir.divideScalar(dist);
        const ray = this._camClampRay || (this._camClampRay = new THREE.Raycaster());
        ray.set(rayStart, rayDir);
        ray.near = 0.08;
        ray.far = dist;

        const targets = this._camClampTargets || (this._camClampTargets = []);
        targets.length = 0;
        if (ts.voxelGroup) targets.push(ts.voxelGroup);
        for (let i = 0; i < this.rocks.length; i++) {
          const r = this.rocks[i];
          if (!r.alive || !r.group) continue;
          const dx = r.basePos.x - anchorPos.x;
          const dz = r.basePos.z - anchorPos.z;
          if (dx * dx + dz * dz <= 36) targets.push(r.group);
        }
        if (ts.stalagmites?.length) {
          for (let i = 0; i < ts.stalagmites.length; i++) {
            const sg = ts.stalagmites[i];
            if (!sg.mesh) continue;
            const dx = sg.x - anchorPos.x;
            const dz = sg.z - anchorPos.z;
            if (dx * dx + dz * dz <= 36) targets.push(sg.mesh);
          }
        }

        if (targets.length > 0) {
          const hits = ray.intersectObjects(targets, true);
          let nearestDist = Infinity;
          for (let i = 0; i < hits.length; i++) {
            if (hits[i].object.visible && hits[i].distance < nearestDist) {
              nearestDist = hits[i].distance;
            }
          }
          if (nearestDist < dist) {
            const safeDist = Math.max(0.42, nearestDist - 0.34);
            camPos.copy(rayStart).addScaledVector(rayDir, safeDist);
          }
        }
      }
    }

    // 4. Final guarantee camera stays inside cave SDF and above local ground
    const finalPush = this.getCaveWallPushout(camPos.x, camPos.z, 0.38);
    if (finalPush) {
      camPos.x += finalPush.nx * finalPush.pen;
      camPos.z += finalPush.nz * finalPush.pen;
    }
    const camFloor1 = this.getSurfaceGroundY(camPos.x, camPos.z, Math.max(anchorPos.y, camPos.y) + 0.6);
    const camCeil1 = this.getCeilingY(camPos.x, camPos.z);
    const minY1 = camFloor1 + 0.38;
    const maxY1 = Math.max(minY1 + 0.14, camCeil1 - 0.30);
    camPos.y = THREE.MathUtils.clamp(camPos.y, minY1, maxY1);
    return camPos;
  }

  clampThirdPersonCamera(anchorPos, camPos) {
    if (!anchorPos || !camPos) return camPos;

    // Outside mine (Workshop): keep XZ out of walls and Y safely above floor / below roof
    if (!this.inMine || camPos.z < ORIGIN_Z - 0.1) {
      const cl = this.resolveCollision(camPos.x, camPos.z, 0.34, anchorPos.y);
      camPos.x = cl.x;
      camPos.z = cl.z;
      camPos.y = THREE.MathUtils.clamp(camPos.y, 0.42, 3.85);
      return camPos;
    }

    // 1. Clamp camera XZ inside cave SDF + boulder colliders
    const cl = this.resolveCollision(camPos.x, camPos.z, 0.36, Math.max(anchorPos.y, camPos.y));
    camPos.x = cl.x;
    camPos.z = cl.z;
    const wallPush = this.getCaveWallPushout(camPos.x, camPos.z, 0.44);
    if (wallPush) {
      camPos.x += wallPush.nx * wallPush.pen;
      camPos.z += wallPush.nz * wallPush.pen;
    }

    // 2. Clamp initial Y strictly between local floor and ceiling
    const camFloor0 = this.getSurfaceGroundY(camPos.x, camPos.z, Math.max(anchorPos.y, camPos.y) + 0.6);
    const camCeil0 = this.getCeilingY(camPos.x, camPos.z);
    const minY0 = camFloor0 + 0.42;
    const maxY0 = Math.max(minY0 + 0.14, camCeil0 - 0.34);
    camPos.y = THREE.MathUtils.clamp(camPos.y, minY0, maxY0);

    // 3. 3D Raycast from corpse torso toward camera to prevent looking through backface walls/floors
    const ts = this.getActiveTierState();
    if (ts) {
      const anchorFloor = this.getSurfaceGroundY(anchorPos.x, anchorPos.z, anchorPos.y + 0.5);
      const rayStart = this._camClampStart || (this._camClampStart = new THREE.Vector3());
      const rayDir = this._camClampDir || (this._camClampDir = new THREE.Vector3());
      rayStart.set(anchorPos.x, Math.max(anchorPos.y + 0.55, anchorFloor + 0.55), anchorPos.z);
      rayDir.subVectors(camPos, rayStart);
      const dist = rayDir.length();

      if (dist > 0.18) {
        rayDir.divideScalar(dist);
        const ray = this._camClampRay || (this._camClampRay = new THREE.Raycaster());
        ray.set(rayStart, rayDir);
        ray.near = 0.08;
        ray.far = dist;

        const targets = this._camClampTargets || (this._camClampTargets = []);
        targets.length = 0;
        if (ts.voxelGroup) targets.push(ts.voxelGroup);
        for (let i = 0; i < this.rocks.length; i++) {
          const r = this.rocks[i];
          if (!r.alive || !r.group) continue;
          const dx = r.basePos.x - anchorPos.x;
          const dz = r.basePos.z - anchorPos.z;
          if (dx * dx + dz * dz <= 36) targets.push(r.group);
        }
        if (ts.stalagmites?.length) {
          for (let i = 0; i < ts.stalagmites.length; i++) {
            const sg = ts.stalagmites[i];
            if (!sg.mesh) continue;
            const dx = sg.x - anchorPos.x;
            const dz = sg.z - anchorPos.z;
            if (dx * dx + dz * dz <= 36) targets.push(sg.mesh);
          }
        }

        if (targets.length > 0) {
          const hits = ray.intersectObjects(targets, true);
          let nearestDist = Infinity;
          for (let i = 0; i < hits.length; i++) {
            if (hits[i].object.visible && hits[i].distance < nearestDist) {
              nearestDist = hits[i].distance;
            }
          }
          if (nearestDist < dist) {
            const safeDist = Math.max(0.42, nearestDist - 0.34);
            camPos.copy(rayStart).addScaledVector(rayDir, safeDist);
          }
        }
      }
    }

    // 4. Final guarantee camera stays inside cave SDF and above local ground
    const finalPush = this.getCaveWallPushout(camPos.x, camPos.z, 0.38);
    if (finalPush) {
      camPos.x += finalPush.nx * finalPush.pen;
      camPos.z += finalPush.nz * finalPush.pen;
    }
    const camFloor1 = this.getSurfaceGroundY(camPos.x, camPos.z, Math.max(anchorPos.y, camPos.y) + 0.6);
    const camCeil1 = this.getCeilingY(camPos.x, camPos.z);
    const minY1 = camFloor1 + 0.38;
    const maxY1 = Math.max(minY1 + 0.14, camCeil1 - 0.30);
    camPos.y = THREE.MathUtils.clamp(camPos.y, minY1, maxY1);
    return camPos;
  }

  findNearestWalkableSpot(wx, wz, minSdf = 0.44) {
    if (!this.inMine) {
      return {
        x: Number.isFinite(wx) ? THREE.MathUtils.clamp(wx, -6.3, 6.3) : 0,
        z: Number.isFinite(wz) ? THREE.MathUtils.clamp(wz, -5.9, 19.0) : 3.6,
      };
    }
    const cave = this.getActiveCaveData();
    if (!cave) return { x: 0, z: ORIGIN_Z + 1.8 };
    let x = Number.isFinite(wx) ? wx : 0;
    let z = Number.isFinite(wz) ? wz : ORIGIN_Z + 1.8;

    if (z >= ORIGIN_Z - 0.2 && !(z < ORIGIN_Z + 1.35 && Math.abs(x) < 1.32)) {
      // Iterative SDF pushout if slightly inside a cave wall
      for (let iter = 0; iter < 4; iter++) {
        const sdf = getCaveSdfAtWorld(cave, x, z);
        if (sdf >= minSdf) break;
        const grad = getCaveSdfGradAtWorld(cave, x, z);
        x += grad.nx * (minSdf - sdf + 0.08);
        z += grad.nz * (minSdf - sdf + 0.08);
      }
      // If still outside walkable cavern, snap to nearest valid open floor voxel
      if (getCaveSdfAtWorld(cave, x, z) < 0.25) {
        let bestDist = Infinity;
        let bestX = 0;
        let bestZ = ORIGIN_Z + 1.8;
        for (let iz = 1; iz < cave.nz - 1; iz++) {
          for (let ix = 1; ix < cave.nx - 1; ix++) {
            if (!cave.floorMask[iz * cave.nx + ix]) continue;
            const cx = ORIGIN_X + (ix + 0.5) * VOXEL_SIZE;
            const cz = ORIGIN_Z + (iz + 0.5) * VOXEL_SIZE;
            if (getCaveSdfAtWorld(cave, cx, cz) < minSdf) continue;
            const key = `${ix},${iz}`;
            if (cave.lavaCells?.has(key) || cave.sulfurCells?.has(key)) continue;
            const d = Math.hypot(cx - x, cz - z);
            if (d < bestDist) {
              bestDist = d;
              bestX = cx;
              bestZ = cz;
            }
          }
        }
        x = bestX;
        z = bestZ;
      }
    }
    return { x, z };
  }

  pushScreamersAwayFromPlayer(playerPos, minDist = 14.0) {
    if (!this.inMine || !playerPos) return;
    const ts = this.getActiveTierState();
    if (!ts) return;
    this.screamerManager.pushAwayFromPlayer?.(this.activeTier, ts, playerPos, minDist);
  }

  resolveCollision(nextX, nextZ, r = 0.36, currentFeetY = 0) {
    let x = nextX;
    let z = nextZ;

    // 1. Static Workshop / Corridor / Elevator Side Wall & Furniture colliders
    for (const c of this.colliders) {
      if (Number.isFinite(c.topY) && currentFeetY >= c.topY - 0.16) continue;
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

    // 2. Push-to-Open Workshop Double Door blocking while closed/opening
    if (!this.inMine && Math.abs(this.workshopDoor.angle) < 0.45) {
      const dZ = this.workshopDoor.doorZ;
      if (z + r > dZ - 0.12 && z - r < dZ + 0.12 && Math.abs(x) < 1.12) {
        z = z < dZ ? dZ - 0.12 - r : dZ + 0.12 + r;
      }
    }

    // 3. Elevator Door blocking when closed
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

    // 4. Keep player safely out of Mine outside zone when in Workshop, or out of Workshop when in Mine
    if (!this.inMine) {
      if (z + r > 19.45) z = 19.45 - r;
    } else {
      if (z - r < 16.25) z = 16.25 + r;
    }

    // 5. Continuous Chamfer SDF Cave Wall Sliding + Living Rock Vein Colliders (with 0.72m step-up & jump-over)
    if (this.inMine && z >= ORIGIN_Z - r) {
      const caveData = this.getActiveCaveData();
      if (caveData) {
        const minClear = r + 0.04;
        for (let iter = 0; iter < 2; iter++) {
          // Keep elevator threshold corridor passable
          if (z < ORIGIN_Z + 1.35 && Math.abs(x) < 1.32) break;
          const sdf = getCaveSdfAtWorld(caveData, x, z);
          if (sdf < minClear) {
            const grad = getCaveSdfGradAtWorld(caveData, x, z);
            const push = minClear - sdf;
            x += grad.nx * push;
            z += grad.nz * push;
          } else {
            break;
          }
        }

        // Smooth domed push around unbroken ore vein boulders (allows jumping smoothly over edges & stepping ledges)
        for (const rock of this.rocks) {
          if (!rock.alive) continue;
          const colH = rock.colliderHeight || 1.28;
          const dx = x - rock.basePos.x;
          const dz = z - rock.basePos.z;
          const minDist = (rock.colliderRadius || 0.88) + r;
          const dSq = dx * dx + dz * dz;
          if (dSq > 0.0001 && dSq < minDist * minDist) {
            const d = Math.sqrt(dSq);
            const sampledTop = this.getRockSurfaceY(rock, x, z);
            const tRad = Math.min(1, d / Math.max(0.1, minDist));
            const domeTop = rock.basePos.y + colH * Math.max(0.28, 1.0 - tRad * tRad * 0.72);
            const rockTop = sampledTop !== null ? sampledTop : domeTop;
            const innerRockTop = rock.basePos.y + colH;
            // Allow climbing/jumping cleanly over boulder shoulder or stepping <= 0.72m ledge
            if (currentFeetY >= rockTop - 0.16) continue;
            if (sampledTop !== null && rockTop - currentFeetY <= 0.72 && currentFeetY >= innerRockTop - 0.76) continue;

            const push = minDist - d;
            x += (dx / d) * push;
            z += (dz / d) * push;
          }
        }

        // Conical tapered collision for Dripstone floor Stalagmites (supports jump-clear & <=0.75m step-up)
        const activeTs = this.getActiveTierState();
        if (activeTs?.stalagmites?.length) {
          for (const sg of activeTs.stalagmites) {
            const sgTop = sg.y + sg.h;
            if (currentFeetY >= sgTop - 0.16 || sgTop - currentFeetY <= 0.75) continue;
            const hFrac = THREE.MathUtils.clamp((currentFeetY - sg.y) / Math.max(0.2, sg.h), 0, 1);
            const effectiveRad = sg.rad * Math.max(0.18, 1.0 - hFrac * 0.82);
            const dx = x - sg.x;
            const dz = z - sg.z;
            const minDist = effectiveRad + r;
            const dSq = dx * dx + dz * dz;
            if (dSq > 0.0001 && dSq < minDist * minDist) {
              const d = Math.sqrt(dSq);
              const push = minDist - d;
              x += (dx / d) * push;
              z += (dz / d) * push;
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

  isPlayerTouchingSulfur(wx, wz, playerFeetY = null) {
    if (!this.inMine) return false;
    const cave = this.getActiveCaveData();
    return isSulfurAcidAtWorld(cave, wx, wz, playerFeetY);
  }

  _clearSculkPulses() {
    for (const p of this.sculkPulses) {
      if (p.mesh?.parent) p.mesh.parent.remove(p.mesh);
      p.mesh?.geometry?.dispose();
      p.mesh?.material?.dispose();
    }
    this.sculkPulses = [];
  }

  spawnSculkPulse(wx, wy, wz, strength = 1.0) {
    if (!this.inMine || this.activeTier !== 'deep_dark') return;
    if (this.sculkPulses.length >= 6) {
      const oldest = this.sculkPulses.shift();
      if (oldest.mesh?.parent) oldest.mesh.parent.remove(oldest.mesh);
      oldest.mesh?.geometry?.dispose();
      oldest.mesh?.material?.dispose();
    }
    const geo = new THREE.RingGeometry(0.18, 0.36, 28);
    const mat = new THREE.MeshBasicMaterial({
      color: '#22D3EE',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    const ringY = (Number.isFinite(wy) ? wy : this.getGroundY(wx, wz)) + 0.08;
    mesh.position.set(wx, ringY, wz);
    this.scene.add(mesh);

    this.sculkPulses.push({
      mesh,
      pos: new THREE.Vector3(wx, ringY + 0.35, wz),
      age: 0,
      maxAge: 1.35,
      maxRadius: 7.5 * strength,
      strength,
    });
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
      if (item.category === 'weapon' && item.templateId !== 'song_kiem') {
        mesh.rotation.z = -0.18;
      }
      mesh.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(mesh);
      const rawSize = new THREE.Vector3();
      const rawCenter = new THREE.Vector3();
      if (Number.isFinite(rawBox.min.x)) {
        rawBox.getSize(rawSize);
        const maxDim = Math.max(0.25, rawSize.x, rawSize.y);
        const targetSpan = item.category === 'armor' ? 0.68 : 0.88;
        const normScale = Math.min(0.92, targetSpan / maxDim);
        mesh.scale.multiplyScalar(normScale);
        mesh.updateMatrixWorld(true);
        const fittedBox = new THREE.Box3().setFromObject(mesh);
        fittedBox.getCenter(rawCenter);
        mesh.position.x -= rawCenter.x;
        mesh.position.y -= rawCenter.y - 0.02;
        mesh.position.z += 0.02 - fittedBox.min.z;
      } else {
        mesh.scale.setScalar(0.8);
        mesh.position.set(0, -0.05, 0.05);
      }

      mesh.traverse((o) => {
        if (o.isMesh) {
          o.userData.interactable = {
            type: 'rack',
            label: `Giá Treo Kỷ Niệm #${index + 1}`,
            actionText: 'Treo / Lấy Vũ Khí & Giáp',
            rackIndex: index,
          };
        }
      });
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

  _getDropTargetPool(inMineFlag = this.inMine) {
    if (inMineFlag) {
      const ts = this.getActiveTierState();
      return ts ? { parent: ts.rootGroup, list: ts.droppedPickups } : null;
    }
    return { parent: this.scene, list: this.workshopDrops };
  }

  spawnDroppedPickup(spec, origin, velocity = null) {
    const pool = this._getDropTargetPool(this.inMine);
    if (!pool || !spec) return null;

    let mesh = null;
    let label = 'Vật Phẩm';
    let flatRotX = 0;
    const restingYaw = (Math.random() - 0.5) * Math.PI * 2;
    let flatRotZ = 0;

    if (spec.kind === 'ore') {
      const ore = ORE_MAP[spec.oreId] || ORE_MAP.dong;
      mesh = createRoughOreNuggetMesh(ore.id);
      label = `Quặng Thô: ${ore.name}`;
      flatRotX = (Math.random() - 0.5) * 0.24;
      flatRotZ = (Math.random() - 0.5) * 0.24;
    } else if (spec.kind === 'consumable') {
      mesh = createConsumableMesh(spec.consumableId);
      const names = {
        lantern: 'Đèn Dầu',
        flashlight: 'Đèn Pin Quay Tay',
        compass: 'La Bàn Thợ Mỏ',
        glowstick: 'Gậy Phát Sáng',
        oil_bottle: 'Chai Dầu Lửa',
        medkit: 'Bộ Sơ Cứu',
      };
      label = names[spec.consumableId] || 'Đồ Thám Hiểm';
      if (spec.consumableId === 'glowstick') {
        flatRotX = Math.PI / 2;
      }
    } else if (spec.kind === 'weapon' && spec.itemData) {
      mesh = createForgedItemMesh(spec.itemData);
      mesh.scale.setScalar(0.68);
      label = `${spec.itemData.name}${spec.itemData.enhanceLevel > 0 ? ` +${spec.itemData.enhanceLevel}` : ''}`;
      flatRotX = Math.PI / 2;
    } else if (spec.kind === 'pickaxe') {
      mesh = createPickaxeMesh();
      mesh.scale.setScalar(0.9);
      label = 'Cuốc Đào Thợ Mỏ';
      flatRotX = Math.PI / 2;
    } else if (spec.kind === 'hammer') {
      mesh = createHammerMesh();
      mesh.scale.setScalar(0.9);
      label = 'Búa Rèn Thủ Công';
      flatRotX = Math.PI / 2;
    }
    if (!mesh) return null;

    // Measure true bottom at resting Euler so settled items sit flush on ground (zero floating, zero beacon ring)
    mesh.rotation.set(flatRotX, restingYaw, flatRotZ);
    mesh.position.set(0, 0, 0);
    mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh);
    const settledMeshY = Number.isFinite(box.min.y) ? -box.min.y : 0.04;

    const wrapper = new THREE.Group();
    wrapper.add(mesh);
    wrapper.position.copy(origin);
    pool.parent.add(wrapper);

    const dropObj = {
      id: `drop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: spec.kind,
      oreId: spec.oreId || null,
      consumableId: spec.consumableId || null,
      itemData: spec.itemData || null,
      label,
      inMine: this.inMine,
      tier: this.inMine ? this.activeTier : 0,
      wrapper,
      mesh,
      flatRotX,
      restingYaw,
      flatRotZ,
      settledMeshY,
      exactFloorY: null,
      slopeNormal: new THREE.Vector3(0, 1, 0),
      pos: wrapper.position,
      vel: velocity ? velocity.clone() : new THREE.Vector3((Math.random() - 0.5) * 2.5, 3.2, (Math.random() - 0.5) * 2.5),
      spinVel: new THREE.Vector3((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 7),
      settled: false,
      bounceCount: 0,
      age: 0,
      glowLevel: 0,
    };

    wrapper.traverse((o) => {
      if (o.isMesh) {
        o.userData.interactable = {
          type: 'pickup',
          label,
          actionText: 'Nhặt lên tay [E]',
          dropObj,
        };
      }
    });

    pool.list.push(dropObj);
    return dropObj;
  }

  removeWorldDrop(dropObj) {
    if (!dropObj) return;
    if (dropObj.wrapper?.parent) {
      dropObj.wrapper.parent.remove(dropObj.wrapper);
    }
    const wIdx = this.workshopDrops.indexOf(dropObj);
    if (wIdx !== -1) this.workshopDrops.splice(wIdx, 1);
    for (const ts of this.tierStates.values()) {
      const idx = ts.droppedPickups.indexOf(dropObj);
      if (idx !== -1) ts.droppedPickups.splice(idx, 1);
    }
  }

  damageRock(rock, amount, hitPoint) {
    if (!rock || !rock.alive) return { broken: false, drops: [] };
    rock.hp = Math.max(0, rock.hp - amount);
    rock.shakeTime = 0.22;
    const tierCfg = getTierConfig(rock.tier);
    this.spawnHitParticles(hitPoint || rock.basePos.clone().add(new THREE.Vector3(0, 0.8, 0)), tierCfg.crystalColor, 6);

    // Progressive asymmetric rock deformation + detaching broken rock/crystal shards
    const hpPct = rock.hp / Math.max(1, rock.maxHp);
    const localHit = hitPoint ? hitPoint.clone().sub(rock.basePos) : null;
    const detached = applyRockDamageVisual(rock.group, hpPct, localHit);
    for (const d of detached) {
      const worldFragPos = rock.basePos.clone().add(d.localPos);
      this.spawnHitParticles(worldFragPos, d.color, d.isMineral ? 9 : 6);
    }

    if (rock.hp <= 0) {
      rock.alive = false;
      rock.respawnTimer = 120.0;
      rock.group.visible = false;
      this.spawnHitParticles(rock.basePos.clone().add(new THREE.Vector3(0, 0.7, 0)), tierCfg.rockColor, 16);

      // Roll ore drops WITHOUT immediately adding to bag, then spawn physical 3D Rough Nuggets!
      const drops = gameState.rollOreDrops(rock.tier, false);
      drops.forEach((ore, idx) => {
        const ang = (idx / Math.max(1, drops.length)) * Math.PI * 2 + Math.random() * 0.9;
        const spd = 2.1 + Math.random() * 1.9;
        const spawnOrigin = rock.basePos.clone().add(new THREE.Vector3(Math.cos(ang) * 0.35, 0.72, Math.sin(ang) * 0.35));
        const vel = new THREE.Vector3(Math.cos(ang) * spd, 3.2 + Math.random() * 2.1, Math.sin(ang) * spd);
        this.spawnDroppedPickup({ kind: 'ore', oreId: ore.id }, spawnOrigin, vel);
      });
      return { broken: true, drops };
    }
    return { broken: false, drops: [] };
  }

  setRemotePlayerState(peerId, data) {
    if (!peerId || !data) return;
    let entry = this.remotePlayers.get(peerId);
    if (!entry) {
      const mesh = createRemoteMinerAvatar(data.name || 'Đồng Đội');
      this.scene.add(mesh);
      entry = {
        id: peerId,
        mesh,
        targetPos: new THREE.Vector3(data.x || 0, Math.max(0, (data.y || 1.65) - 1.65), data.z || 3.6),
        targetYaw: data.yaw || 0,
        inMine: Boolean(data.inMine),
        tier: Number(data.tier) || 1,
        swingSeq: Number(data.swingSeq) || 0,
        swingAnim: 0,
        moving: Boolean(data.moving),
        sprinting: Boolean(data.sprinting),
        medkitUsing: Boolean(data.medkitUsing),
        medkitElapsed: 0,
        walkPhase: 0,
        name: data.name || 'Đồng Đội',
      };
      mesh.position.copy(entry.targetPos);
      this.remotePlayers.set(peerId, entry);
    } else {
      if (data.name && data.name !== entry.name) {
        entry.name = data.name;
        entry.mesh.userData.setName?.(data.name);
      }
      entry.targetPos.set(data.x || 0, Math.max(0, (data.y || 1.65) - 1.65), data.z || 3.6);
      entry.targetYaw = data.yaw || 0;
      entry.inMine = Boolean(data.inMine);
      entry.tier = Number(data.tier) || 1;
      entry.moving = Boolean(data.moving);
      entry.sprinting = Boolean(data.sprinting);
      if (Boolean(data.medkitUsing) && !entry.medkitUsing) {
        entry.medkitElapsed = 0;
      }
      entry.medkitUsing = Boolean(data.medkitUsing);
      if ((Number(data.swingSeq) || 0) > entry.swingSeq) {
        entry.swingSeq = Number(data.swingSeq);
        entry.swingAnim = 0.28;
      }
    }
  }

  removeRemotePlayer(peerId) {
    const entry = this.remotePlayers.get(peerId);
    if (!entry) return;
    this.scene.remove(entry.mesh);
    this.remotePlayers.delete(peerId);
  }

  applyRemoteRockDamage(tierNum, rockIndex, damage) {
    const ts = this._getOrBuildTierState(tierNum);
    const rock = ts?.rocks?.[rockIndex];
    if (!rock || !rock.alive) return;
    this.damageRock(rock, damage, rock.basePos.clone().add(new THREE.Vector3(0, 0.7, 0)));
  }

  _updateWorkshopDoor(dt, playerPos) {
    const door = this.workshopDoor;
    if (!door.group || !playerPos || this.inMine) return;

    const dz = playerPos.z - door.doorZ;
    const absZ = Math.abs(dz);
    const absX = Math.abs(playerPos.x);

    // Push-to-open zone: player walks up to/pushes into doorway from either side
    if (absX < 1.38 && absZ < 1.52) {
      if (door.swingDir === 0) {
        door.swingDir = dz < 0 ? 1 : -1;
      }
      door.targetAngle = door.swingDir * 1.52;
    } else if (absX >= 1.65 || absZ >= 2.25) {
      // Auto-close once player clears doorway
      door.swingDir = 0;
      door.targetAngle = 0;
    }

    if (Math.abs(door.targetAngle) > 0.5 && !door.soundOpened) {
      door.soundOpened = true;
      sound.playWorkshopDoor(true);
    } else if (door.targetAngle === 0 && door.soundOpened && Math.abs(door.angle) < 0.14) {
      door.soundOpened = false;
      sound.playWorkshopDoor(false);
    }

    door.angle = THREE.MathUtils.lerp(door.angle, door.targetAngle, Math.min(1, dt * 6.8));
    if (door.leftPivot && door.rightPivot) {
      door.leftPivot.rotation.y = -door.angle;
      door.rightPivot.rotation.y = door.angle;
    }
  }

  _updateWorkshopAnimationsAndVFX(dt, elapsed, playerPos) {
    const refs = this.forgeRefs;

    // 1. Hearth Firelight & 12 Flame Tongues + Bellows Pump
    const bellowCycle = Math.sin(elapsed * 2.1);
    const heatNorm = this.forgeHeatOverride !== null ? Math.max(0.05, Math.min(1.25, this.forgeHeatOverride)) : null;
    const heatBoost = heatNorm !== null ? heatNorm * 3.8 : Math.max(0, bellowCycle) * 1.6;
    const flameAmp = heatNorm !== null ? 0.35 + heatNorm * 1.35 : 0.94 + heatBoost * 0.08;

    if (this.forgeLight) {
      this.forgeLight.intensity =
        (heatNorm !== null ? 5.2 + heatNorm * 9.0 : 8.4 + heatBoost) +
        Math.sin(elapsed * 10.5) * 1.1 +
        Math.cos(elapsed * 16.4) * 0.55;
    }
    if (refs.hearthLight) {
      refs.hearthLight.intensity =
        (heatNorm !== null ? 4.2 + heatNorm * 8.5 : 6.8 + heatBoost * 1.1) +
        Math.sin(elapsed * 12.2) * 0.9;
    }
    for (const f of refs.flameChildren) {
      const pulse = Math.sin(elapsed * 9.5 + f.phase) * 0.18 + Math.cos(elapsed * 15.0 + f.phase) * 0.08;
      f.node.scale.y = Math.max(0.28, f.baseScaleY * (flameAmp + pulse));
      f.node.rotation.z = Math.sin(elapsed * 6.5 + f.phase) * 0.08;
      f.node.rotation.x = Math.cos(elapsed * 5.8 + f.phase) * 0.06;
    }
    if (refs.bellowsNode && !this.suppressIdleBellows) {
      const pump = 0.88 + Math.sin(elapsed * 2.1) * 0.14;
      refs.bellowsNode.scale.y = refs.bellowsNode.userData.baseScaleY * pump;
      refs.bellowsNode.position.y = refs.bellowsNode.userData.basePosY - (1 - pump) * 0.12;
      if (refs.bellowsBag) {
        refs.bellowsBag.scale.y = refs.bellowsBag.userData.baseScaleY;
        refs.bellowsBag.position.y = refs.bellowsBag.userData.basePosY;
      }
      if (refs.bellowsTop) {
        refs.bellowsTop.position.y = refs.bellowsTop.userData.basePosY;
      }
    }

    // 2. Grindstone Wheel Rotation + Foot Pedal Oscillation
    if (refs.grindWheelPivot) {
      refs.grindWheelPivot.rotation.x -= dt * 4.5;
    }
    if (refs.grindPedalNode) {
      refs.grindPedalNode.rotation.x = refs.grindPedalNode.userData.baseRotX + Math.sin(elapsed * 4.5) * 0.16;
    }

    // 3. ProductUpgradeTable Floating Rune Sword
    if (refs.upgradeSwordGroup) {
      refs.upgradeSwordGroup.rotation.y += dt * 1.25;
      refs.upgradeSwordGroup.position.y = refs.upgradeSwordGroup.userData.baseY + Math.sin(elapsed * 2.6) * 0.065;
    }

    // 4. StatUpgradeTable Astrolabe Rings + 3 Crystal Potion Flasks
    if (refs.astrolabeNodes.length >= 3) {
      refs.astrolabeNodes[0].rotation.y += dt * 1.4;
      refs.astrolabeNodes[0].rotation.x += dt * 0.6;
      refs.astrolabeNodes[1].rotation.z -= dt * 1.85;
      refs.astrolabeNodes[1].rotation.y += dt * 0.85;
      refs.astrolabeNodes[2].rotation.y += dt * 2.2;
    }
    refs.potionNodes.forEach((pNode, idx) => {
      pNode.rotation.y += dt * (0.9 + idx * 0.25);
      pNode.position.y = pNode.userData.baseY + Math.sin(elapsed * 2.8 + idx * 1.9) * 0.028;
    });

    // 5. Swaying Wall Banners / Shields & Flickering Wall Sconces
    refs.bannerNodes.forEach((bn, idx) => {
      const sway = Math.sin(elapsed * 1.7 + idx * 1.3) * 0.032;
      bn.rotation.z = (bn.userData.baseRotZ || 0) + sway;
    });
    for (const sc of refs.sconceLights) {
      const b = sc.light.userData.baseIntensity ?? 1.2;
      sc.light.intensity = b * (0.9 + Math.sin(elapsed * 11.2 + sc.phase) * 0.12 + Math.cos(elapsed * 17.5 + sc.phase) * 0.06);
    }

    // 6. Dwarf Merchant Breathing, Nodding & Welcoming Wave
    if (refs.dwarfRoot) {
      refs.dwarfRoot.position.y = refs.dwarfRoot.userData.baseY + Math.sin(elapsed * 2.4) * 0.018;
      if (refs.dwarfHead) {
        refs.dwarfHead.rotation.z = (refs.dwarfHead.userData.baseRotZ || 0) + Math.sin(elapsed * 1.8) * 0.06;
      }
      if (refs.dwarfArmR) {
        const playerNear = playerPos && playerPos.distanceTo(refs.dwarfRoot.position) < 4.5;
        const waveAmp = playerNear ? 0.34 : 0.08;
        const waveFreq = playerNear ? 5.2 : 2.1;
        refs.dwarfArmR.rotation.x = (refs.dwarfArmR.userData.baseRotX || 0) + Math.sin(elapsed * waveFreq) * waveAmp;
        refs.dwarfArmR.rotation.z = (refs.dwarfArmR.userData.baseRotZ || 0) + (playerNear ? 0.25 : 0);
      }
    }

    // 7. Rising Hearth Embers
    for (const em of this.vfxEmbers) {
      em.life += dt;
      if (em.life >= em.maxLife) {
        em.life = 0;
        em.baseX = (Math.random() - 0.5) * 0.72;
        em.baseZ = -2.16 + (Math.random() - 0.5) * 0.55;
      }
      const p = em.life / em.maxLife;
      em.mesh.position.set(
        em.baseX + Math.sin(elapsed * 4.2 + em.swayPhase) * 0.14,
        1.14 + p * em.speedY * 1.55,
        em.baseZ + Math.cos(elapsed * 3.7 + em.swayPhase) * 0.12
      );
      em.mesh.rotation.y += dt * 4.0;
      em.mesh.scale.setScalar(Math.max(0.05, 1 - p));
      em.mesh.material.opacity = (1 - p) * 0.92;
    }

    // 8. Quench Barrel Steam Wisps
    for (const st of this.vfxSteam) {
      if (this.suppressIdleBarrelSteam) {
        st.mesh.visible = false;
        continue;
      }
      st.mesh.visible = true;
      st.life += dt;
      if (st.life >= st.maxLife) {
        st.life = 0;
      }
      const p = st.life / st.maxLife;
      st.mesh.position.set(
        st.baseX + Math.sin(elapsed * 1.8 + p * 5) * 0.09,
        0.74 + p * 1.05,
        st.baseZ + Math.cos(elapsed * 1.4 + p * 4) * 0.08
      );
      st.mesh.scale.setScalar(0.55 + p * 1.35);
      st.mesh.material.opacity = Math.sin(p * Math.PI) * 0.16;
    }

    // 9. Idle Grindstone Sparks (suppressed during active Step-5 grinding so ForgeStage3D drives full burst)
    for (const sp of this.vfxGrindSparks) {
      if (this.suppressIdleGrindSparks) {
        sp.mesh.visible = false;
        continue;
      }
      sp.mesh.visible = true;
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        sp.life = 0;
        sp.mesh.position.set(1.56 + (Math.random() - 0.5) * 0.12, 1.19, -0.35 + (Math.random() - 0.5) * 0.08);
        sp.vel.set((Math.random() - 0.5) * 1.1, 0.35 + Math.random() * 0.85, 1.3 + Math.random() * 1.2);
      } else {
        sp.vel.y -= 6.5 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
      }
      const fade = 1 - sp.life / sp.maxLife;
      sp.mesh.lookAt(sp.mesh.position.clone().add(sp.vel));
      sp.mesh.material.opacity = fade * 0.82;
    }

    // 10. Orbiting Magic Particles at Upgrade Stations
    for (const orb of this.vfxMagicOrbs) {
      const ang = elapsed * orb.speed + orb.phase;
      orb.mesh.position.set(
        orb.center.x + Math.cos(ang) * orb.radius,
        orb.center.y + Math.sin(elapsed * 2.5 + orb.phase) * orb.ampY,
        orb.center.z + Math.sin(ang) * orb.radius
      );
      orb.mesh.rotation.y += dt * 3.5;
    }

    // 11. Floating Room Dust Motes
    for (const dm of this.vfxDust) {
      dm.mesh.position.set(
        dm.baseX + Math.sin(elapsed * dm.speed + dm.phase) * 0.25,
        dm.baseY + Math.cos(elapsed * dm.speed * 0.8 + dm.phase) * 0.18,
        dm.baseZ + Math.sin(elapsed * dm.speed * 0.6 + dm.phase * 1.7) * 0.25
      );
    }

    // 12. Wall Rack Aura Rings
    for (const disp of this.rackDisplays) {
      disp.mountNode.traverse((child) => {
        if (child.userData.spinAura) {
          child.rotation.z += dt * 1.8;
        }
      });
    }
  }

  update(dt, elapsed, playerPos = null, lightContext = null) {
    if (!this.inMine) {
      this._updateWorkshopDoor(dt, playerPos);
      this._updateWorkshopAnimationsAndVFX(dt, elapsed, playerPos);
    }

    // Animate remote multiplayer miners
    for (const rp of this.remotePlayers.values()) {
      const sameZone = this.inMine ? rp.inMine && rp.tier === this.activeTier : !rp.inMine;
      rp.mesh.visible = sameZone;
      if (!sameZone) continue;

      const moveDist = rp.mesh.position.distanceTo(rp.targetPos);
      rp.mesh.position.lerp(rp.targetPos, Math.min(1, dt * 12));
      const dyaw = Math.atan2(Math.sin(rp.targetYaw - rp.mesh.rotation.y), Math.cos(rp.targetYaw - rp.mesh.rotation.y));
      rp.mesh.rotation.y += dyaw * Math.min(1, dt * 12);

      if (rp.swingAnim > 0) {
        rp.swingAnim = Math.max(0, rp.swingAnim - dt);
      }
      if (rp.medkitUsing) {
        rp.medkitElapsed = (rp.medkitElapsed || 0) + dt;
      } else {
        rp.medkitElapsed = 0;
      }

      const rig = rp.mesh.userData.kopiRig;
      const pose = rp.mesh.userData.kopiPose;
      if (rig && pose) {
        let anim = 'idle';
        let swingNorm = null;
        if (rp.medkitUsing) {
          anim = 'medkit';
        } else if (rp.swingAnim > 0) {
          anim = 'mine';
          swingNorm = 1 - rp.swingAnim / 0.28;
        } else if (rp.moving || moveDist > 0.03) {
          anim = rp.sprinting ? 'run' : 'walk';
        }
        const targetPose = evaluateKopiPose(anim, elapsed + (rp.id?.length || 0), {
          rightItem: 'pickaxe',
          leftItem: 'lantern',
          swingNorm,
          medkitElapsed: rp.medkitElapsed,
        });
        dampPose(pose, targetPose, 14, dt);
        rig.applyPose(pose);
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
      const speed = el.travelDir < 0 ? 11.5 : -11.5;
      for (const s of el.shaftStrips) {
        s.position.y += speed * dt;
        if (s.position.y > 7.5) s.position.y -= 11.2;
        if (s.position.y < -3.7) s.position.y += 11.2;
      }
    }
    // Physical 3D Elevator Button spring-back animation
    for (const btn of el.floorButtons) {
      if (btn.pressTimer > 0) {
        btn.pressTimer = Math.max(0, btn.pressTimer - dt);
        btn.capMesh.position.z = btn.baseZ - 0.028 * Math.sin((btn.pressTimer / 0.28) * Math.PI);
      } else {
        btn.capMesh.position.z = btn.baseZ;
      }
    }
    if (playerPos && (Math.abs(playerPos.z - 17.85) < 4.5 || el.minimapDirty)) {
      if (elapsed - el.lastMinimapRefresh > 0.6 || el.minimapDirty) {
        el.lastMinimapRefresh = elapsed;
        el.minimapDirty = false;
        this.refreshElevatorConsole(playerPos);
      }
    }

    const dropRay = this._dropRaycaster || (this._dropRaycaster = new THREE.Raycaster());
    const downVec = this._dropDownVec || (this._dropDownVec = new THREE.Vector3(0, -1, 0));
    const upVec = this._dropUpVec || (this._dropUpVec = new THREE.Vector3(0, 1, 0));
    const tmpDelta = this._dropTmpDelta || (this._dropTmpDelta = new THREE.Vector3());

    const sampleDropFloorY = (caveData, voxelGroup, x, z) => {
      if (!caveData || z < ORIGIN_Z - 0.1) return 0;
      const approxY = getCaveFloorYAtWorld(caveData, x, z);
      if (!voxelGroup) return approxY;
      dropRay.set(new THREE.Vector3(x, approxY + 1.9, z), downVec);
      dropRay.near = 0.05;
      dropRay.far = 4.4;
      const hits = dropRay.intersectObject(voxelGroup, true);
      const floorHit = hits.find((h) => h.face && h.face.normal.y > 0.12);
      return floorHit ? Math.max(approxY, floorHit.point.y) : approxY;
    };

    const updateDropOreLuminescence = (dp, tierState = null) => {
      if (dp.kind !== 'ore' || !dp.mesh?.userData?.oreMats) return;
      let targetGlow = 0;

      if (playerPos) {
        const dPlayer = dp.pos.distanceTo(playerPos);
        // Glow gently when standing within 2.0m
        if (dPlayer <= 2.0) {
          const proxFactor = 1 - (dPlayer / 2.0) * 0.35;
          targetGlow = Math.max(targetGlow, 0.44 * proxFactor);
        }
        // Glow when illuminated by lit Oil Lantern beam/halo
        if (lightContext?.hasFlashlightBeam && dPlayer <= 24.0) {
          tmpDelta.subVectors(dp.pos, playerPos);
          const dist = Math.max(0.01, tmpDelta.length());
          tmpDelta.divideScalar(dist);
          const dot = lightContext.dir ? tmpDelta.dot(lightContext.dir) : 0;
          if (dot > 0.72 || dist <= 2.5) {
            const cone = dot > 0.72 ? Math.min(1, (dot - 0.72) / 0.24) : 0.6;
            const atten = Math.max(0.18, 1 - dist / 24.0);
            targetGlow = Math.max(targetGlow, 0.56 * cone * atten);
          }
        }
        if (lightContext?.hasLanternLight && dPlayer <= 10.5) {
          tmpDelta.subVectors(dp.pos, playerPos);
          const dist = Math.max(0.01, tmpDelta.length());
          tmpDelta.divideScalar(dist);
          const dot = lightContext.dir ? tmpDelta.dot(lightContext.dir) : 0;
          if (dot > 0.32 || dist <= 3.5) {
            const cone = dot > 0.32 ? Math.min(1, (dot - 0.32) / 0.42) : 0.7;
            const atten = Math.max(0.15, 1 - dist / 10.5);
            targetGlow = Math.max(targetGlow, 0.48 * cone * atten);
          }
        } else if (lightContext?.hasGlowstickLight && dPlayer <= 7.5) {
          targetGlow = Math.max(targetGlow, 0.36 * (1 - dPlayer / 7.5));
        }
      }

      // Also glow if next to a placed glowstick or dropped lit lantern in the cave
      if (tierState) {
        for (const gs of tierState.glowsticks) {
          const d = dp.pos.distanceTo(gs.pos);
          if (d <= 6.0) {
            targetGlow = Math.max(targetGlow, 0.34 * (1 - d / 6.0));
          }
        }
        for (const other of tierState.droppedPickups) {
          if (other !== dp && other.kind === 'consumable' && (other.consumableId === 'lantern' || other.consumableId === 'glowstick')) {
            const d = dp.pos.distanceTo(other.pos);
            if (d <= 6.2) {
              targetGlow = Math.max(targetGlow, 0.38 * (1 - d / 6.2));
            }
          }
        }
      }

      dp.glowLevel = THREE.MathUtils.lerp(dp.glowLevel || 0, targetGlow, Math.min(1, dt * 10));
      if (dp.glowLevel < 0.004 && targetGlow === 0) dp.glowLevel = 0;
      const mats = dp.mesh.userData.oreMats;
      for (let i = 0; i < mats.length; i++) {
        mats[i].emissiveIntensity = dp.glowLevel;
      }
    };

    const simulateDrops = (dropList, caveData, voxelGroup = null, tierRocks = null, tierState = null) => {
      for (const dp of dropList) {
        dp.age += dt;
        updateDropOreLuminescence(dp, tierState);

        if (!dp.settled) {
          dp.vel.y -= 16.0 * dt;
          let nx = dp.pos.x;
          let ny = dp.pos.y;
          let nz = dp.pos.z;

          const stepHoriz = Math.hypot(dp.vel.x * dt, dp.vel.z * dt);
          const subSteps = Math.max(1, Math.min(8, Math.ceil(stepHoriz / 0.16)));
          const sDt = dt / subSteps;

          for (let s = 0; s < subSteps; s++) {
            nx += dp.vel.x * sDt;
            ny += dp.vel.y * sDt;
            nz += dp.vel.z * sDt;

            if (caveData && nz >= ORIGIN_Z - 0.1) {
              // 1. Cave polygon perimeter SDF push-out
              const sdf = getCaveSdfAtWorld(caveData, nx, nz);
              if (sdf < 0.44) {
                const grad = getCaveSdfGradAtWorld(caveData, nx, nz);
                nx += grad.nx * (0.44 - sdf);
                nz += grad.nz * (0.44 - sdf);
                const vn = dp.vel.x * grad.nx + dp.vel.z * grad.nz;
                if (vn < 0) {
                  dp.vel.x -= 1.42 * vn * grad.nx;
                  dp.vel.z -= 1.42 * vn * grad.nz;
                }
              }
              // 2. Living mineral boulder colliders (zero clipping through unbroken ore veins)
              if (tierRocks) {
                for (let ri = 0; ri < tierRocks.length; ri++) {
                  const r = tierRocks[ri];
                  if (!r.alive) continue;
                  const rx = nx - r.basePos.x;
                  const rz = nz - r.basePos.z;
                  const d = Math.hypot(rx, rz);
                  const minRad = r.colliderRadius || 1.06;
                  if (d < minRad && ny < r.basePos.y + (r.colliderHeight || 1.34) + 0.22) {
                    const invD = d > 0.001 ? 1 / d : 1;
                    const pushX = d > 0.001 ? rx * invD : 1;
                    const pushZ = d > 0.001 ? rz * invD : 0;
                    nx = r.basePos.x + pushX * minRad;
                    nz = r.basePos.z + pushZ * minRad;
                    const vn = dp.vel.x * pushX + dp.vel.z * pushZ;
                    if (vn < 0) {
                      dp.vel.x -= 1.42 * vn * pushX;
                      dp.vel.z -= 1.42 * vn * pushZ;
                    }
                  }
                }
              }
              // 3. Cave ceiling clamp (prevents throws piercing roof rock)
              const ceilY = getCaveCeilingYAtWorld(caveData, nx, nz);
              if (ny > ceilY - 0.24) {
                ny = ceilY - 0.24;
                if (dp.vel.y > 0) dp.vel.y = -dp.vel.y * 0.35;
              }
            } else {
              const res = this.resolveCollision(nx, nz, 0.28, ny);
              if (Math.abs(res.x - nx) > 0.004) dp.vel.x *= -0.45;
              if (Math.abs(res.z - nz) > 0.004) dp.vel.z *= -0.45;
              nx = res.x;
              nz = res.z;
              if (ny > 3.9 && nz < ORIGIN_Z) {
                ny = 3.9;
                if (dp.vel.y > 0) dp.vel.y = -dp.vel.y * 0.3;
              }
            }
          }

          const nextFloorY = sampleDropFloorY(caveData, voxelGroup, nx, nz);
          if (ny <= nextFloorY + 0.004) {
            ny = nextFloorY + 0.004;
            if (Math.abs(dp.vel.y) > 1.3 && dp.bounceCount < 2) {
              dp.vel.y = Math.abs(dp.vel.y) * 0.32;
              dp.vel.x *= 0.6;
              dp.vel.z *= 0.6;
              dp.bounceCount += 1;
              if (playerPos && dp.pos.distanceTo(playerPos) < 12) sound.playOreBounce();
            } else {
              if (caveData && nz >= ORIGIN_Z + 0.5) {
                const hL = getCaveFloorYAtWorld(caveData, nx - 0.35, nz);
                const hR = getCaveFloorYAtWorld(caveData, nx + 0.35, nz);
                const hB = getCaveFloorYAtWorld(caveData, nx, nz - 0.35);
                const hF = getCaveFloorYAtWorld(caveData, nx, nz + 0.35);
                dp.vel.x += (hL - hR) * 4.5 * dt;
                dp.vel.z += (hB - hF) * 4.5 * dt;
                dp.slopeNormal.set(hL - hR, 0.7, hB - hF).normalize();
              } else {
                dp.slopeNormal.set(0, 1, 0);
              }
              dp.vel.y = 0;
              dp.vel.x *= Math.max(0, 1 - dt * 6.5);
              dp.vel.z *= Math.max(0, 1 - dt * 6.5);
              if (Math.hypot(dp.vel.x, dp.vel.z) < 0.09) {
                dp.vel.set(0, 0, 0);
                dp.exactFloorY = nextFloorY;
                dp.settled = true;
                dp.wrapper.quaternion.setFromUnitVectors(upVec, dp.slopeNormal);
                dp.mesh.rotation.set(dp.flatRotX, dp.restingYaw, dp.flatRotZ);
                dp.mesh.position.set(0, dp.settledMeshY, 0);
              }
            }
          }

          dp.pos.set(nx, ny, nz);
          if (!dp.settled) {
            dp.mesh.rotation.x += dp.spinVel.x * dt;
            dp.mesh.rotation.y += dp.spinVel.y * dt;
            dp.mesh.rotation.z += dp.spinVel.z * dt;
            dp.mesh.position.y = THREE.MathUtils.lerp(dp.mesh.position.y, dp.settledMeshY, Math.min(1, dt * 8));
          }
        } else {
          // Settled drop lies completely stationary, flush on ground (zero hover bobbing, zero spin)
          const rawFloorY =
            dp.exactFloorY !== null
              ? dp.exactFloorY
              : sampleDropFloorY(caveData, voxelGroup, dp.pos.x, dp.pos.z);
          dp.pos.y = rawFloorY + 0.004;
          dp.mesh.position.set(0, dp.settledMeshY, 0);
          dp.mesh.rotation.set(dp.flatRotX, dp.restingYaw, dp.flatRotZ);
        }
      }
    };

    if (!this.inMine) {
      simulateDrops(this.workshopDrops, null, null, null, null);
    }

    // Tick 120s ore respawn, shake, glowsticks & dropped pickups across cached cave tiers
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
            const tierCfg = getTierConfig(r.tier);
            r.hp = tierCfg.rockHp;
            r.maxHp = tierCfg.rockHp;
            r.alive = true;
            r.group.visible = true;
            r.group.scale.setScalar(0.2);
            resetRockDamageVisual(r.group);
          }
        }
      }

      if (this.inMine && tierState.tier === this.activeTier) {
        simulateDrops(tierState.droppedPickups, tierState.caveData, tierState.voxelGroup, tierState.rocks, tierState);
      }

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

    let icicleDamage = 0;
    let screamerHit = null;

    if (this.inMine && playerPos) {
      const ts = this.getActiveTierState();
      if (ts) {
        screamerHit = this.screamerManager.update(dt, this.activeTier, ts, playerPos, gameState.getMoveSpeed(), {
          finisherEntity: lightContext?.finisherEntity || null,
          ignorePlayer: Boolean(lightContext?.ignoreScreamer),
          playerInvulnerable: Boolean(lightContext?.playerInvulnerable),
          isCrouching: Boolean(lightContext?.isCrouching),
          staminaRatio: typeof lightContext?.staminaRatio === 'number' ? lightContext.staminaRatio : 1,
          sprintStaminaSpent: typeof lightContext?.sprintStaminaSpent === 'number' ? lightContext.sprintStaminaSpent : 0,
          playerSprinting: Boolean(lightContext?.playerSprinting),
          hasLanternLight: Boolean(lightContext?.hasLanternLight),
          hasFlashlightBeam: Boolean(lightContext?.hasFlashlightBeam),
          hasGlowstickLight: Boolean(lightContext?.hasGlowstickLight),
          camPos: lightContext?.camPos || null,
          camDir: lightContext?.dir || null,
        });
        // 1. Pooled Glowsticks & Dropped Lanterns
        const lightEmitters = ts.glowsticks.map((g) => ({
          pos: g.pos,
          color: '#22D3EE',
          intensity: 10.8,
          d: g.pos.distanceToSquared(playerPos),
        }));
        for (const dp of ts.droppedPickups) {
          if (dp.kind === 'consumable' && (dp.consumableId === 'lantern' || dp.consumableId === 'glowstick')) {
            lightEmitters.push({
              pos: dp.pos,
              color: dp.consumableId === 'lantern' ? '#FFB35C' : '#22D3EE',
              intensity: dp.consumableId === 'lantern' ? 13.5 : 10.5,
              d: dp.pos.distanceToSquared(playerPos),
            });
          }
        }
        const sortedGlow = lightEmitters.sort((a, b) => a.d - b.d);
        for (let i = 0; i < this.glowLightPool.length; i++) {
          const pl = this.glowLightPool[i];
          if (i < sortedGlow.length && sortedGlow[i].d < 625) {
            pl.visible = true;
            pl.position.copy(sortedGlow[i].pos).add(new THREE.Vector3(0, 0.25, 0));
            pl.color.set(sortedGlow[i].color);
            pl.intensity = sortedGlow[i].intensity;
          } else {
            pl.visible = false;
            pl.intensity = 0;
          }
        }

        const featureSpots = [];

        // 2. Deep Dark: Acoustic Cyan Pulse Rings & Sculk Luminescence
        for (let i = this.sculkPulses.length - 1; i >= 0; i--) {
          const sp = this.sculkPulses[i];
          sp.age += dt;
          if (sp.age >= sp.maxAge) {
            if (sp.mesh.parent) sp.mesh.parent.remove(sp.mesh);
            sp.mesh.geometry.dispose();
            sp.mesh.material.dispose();
            this.sculkPulses.splice(i, 1);
            continue;
          }
          const tNorm = sp.age / sp.maxAge;
          const rCur = 0.6 + tNorm * sp.maxRadius;
          sp.mesh.scale.setScalar(rCur / 0.34);
          sp.mesh.material.opacity = (1 - tNorm) * 0.85 * sp.strength;
          featureSpots.push({
            pos: sp.pos,
            color: '#22D3EE',
            baseInt: (1 - tNorm) * 14.5 * sp.strength,
          });
        }
        if (ts.sculkMeshes?.length) {
          for (let i = 0; i < ts.sculkMeshes.length; i++) {
            const sc = ts.sculkMeshes[i];
            let targetGlow = 0.02;
            for (let j = 0; j < this.sculkPulses.length; j++) {
              const p = this.sculkPulses[j];
              const ringR = 0.6 + (p.age / p.maxAge) * p.maxRadius;
              const d = Math.hypot(sc.pos.x - p.pos.x, sc.pos.z - p.pos.z);
              if (Math.abs(d - ringR) < 2.2) {
                const wave = 1 - Math.abs(d - ringR) / 2.2;
                targetGlow = Math.max(targetGlow, 0.95 * wave * (1 - p.age / p.maxAge));
              }
            }
            sc.glow = THREE.MathUtils.lerp(sc.glow, targetGlow, Math.min(1, dt * 12));
            sc.mat.emissiveIntensity = sc.glow;
          }
        }

        // 3. Frozen Tier: Heating & Falling Icicles (heat: 0 -> 20 triggers fall; 20 HP impact)
        if (this.activeTier === 'frozen' && ts.icicles?.length) {
          const playerFeetY = this.getGroundY(playerPos.x, playerPos.z);
          for (let i = 0; i < ts.icicles.length; i++) {
            const ic = ts.icicles[i];
            if (ic.state === 'hanging') {
              let heatRate = 0;
              const dPlayer = ic.basePos.distanceTo(playerPos);
              if (lightContext?.hasLanternLight && dPlayer <= 9.5) {
                heatRate = 5.0 + Math.max(0, 1 - dPlayer / 9.5) * 9.0;
              }
              for (let j = 0; j < ts.droppedPickups.length; j++) {
                const dp = ts.droppedPickups[j];
                if (dp.kind === 'consumable' && dp.consumableId === 'lantern') {
                  const dl = ic.basePos.distanceTo(dp.pos);
                  if (dl <= 7.0) {
                    heatRate = Math.max(heatRate, 6.5 * (1 - dl / 7.0) + 2.5);
                  }
                }
              }
              if (heatRate > 0) {
                ic.heat = Math.min(20, ic.heat + heatRate * dt);
              } else {
                ic.heat = Math.max(0, ic.heat - 1.4 * dt);
              }

              const iceMat = ic.mesh.userData.iceMat;
              if (iceMat) {
                iceMat.emissiveIntensity = 0.06 + (ic.heat / 20) * 0.45;
              }
              if (ic.heat > 5) {
                const wob = ((ic.heat - 5) / 15) * 0.028;
                ic.pos.x = ic.basePos.x + Math.sin(elapsed * 32 + i) * wob;
                ic.pos.z = ic.basePos.z + Math.cos(elapsed * 29 + i) * wob;
              } else {
                ic.pos.copy(ic.basePos);
              }

              if (ic.heat >= 20) {
                ic.state = 'falling';
                ic.fallVel = -1.2;
                ic.hitPlayer = false;
                if (dPlayer < 16) sound.playIceCrack();
              }
            } else if (ic.state === 'falling') {
              ic.fallVel -= 19.5 * dt;
              ic.pos.y += ic.fallVel * dt;
              const horizD = Math.hypot(ic.pos.x - playerPos.x, ic.pos.z - playerPos.z);
              const tipY = ic.pos.y - ic.len;
              const topY = ic.pos.y;
              if (!ic.hitPlayer && horizD <= 0.8 && tipY <= playerPos.y + 0.15 && topY >= playerFeetY) {
                ic.hitPlayer = true;
                icicleDamage += 20;
                sound.playIceCrack();
                this.spawnHitParticles(ic.pos.clone(), '#BAE6FD', 14);
              }
              if (tipY <= ic.floorY + 0.1) {
                ic.state = 'shattered';
                ic.mesh.visible = false;
                ic.shatterTimer = 35.0;
                this.spawnHitParticles(new THREE.Vector3(ic.pos.x, ic.floorY + 0.16, ic.pos.z), '#E0F2FE', 10);
              }
            } else if (ic.state === 'shattered') {
              ic.shatterTimer -= dt;
              if (ic.shatterTimer <= 0) {
                ic.state = 'hanging';
                ic.heat = 0;
                ic.hitPlayer = false;
                ic.pos.copy(ic.basePos);
                ic.mesh.visible = true;
              }
            }
          }
        }

        // 4. Sulfur Tier: Bubbling Acid Vents & Fume Glow
        if (this.activeTier === 'sulfur' && ts.caveData.sulfurCells?.size > 0) {
          this.sulfurBubbleTimer -= dt;
          let bestAcid = null;
          let bestDist = Infinity;
          for (const key of ts.caveData.sulfurCells) {
            const [lx, lz] = key.split(',').map(Number);
            const wx = ORIGIN_X + (lx + 0.5) * VOXEL_SIZE;
            const wz = ORIGIN_Z + (lz + 0.5) * VOXEL_SIZE;
            const d = (wx - playerPos.x) ** 2 + (wz - playerPos.z) ** 2;
            if (d < bestDist) {
              bestDist = d;
              bestAcid = { wx, wz };
            }
          }
          if (bestAcid && bestDist < 420) {
            const ay = getCaveFloorYAtWorld(ts.caveData, bestAcid.wx, bestAcid.wz);
            featureSpots.push({
              pos: new THREE.Vector3(bestAcid.wx, ay + 1.0, bestAcid.wz),
              color: '#BEF264',
              baseInt: 5.5 + Math.sin(elapsed * 4.5) * 1.4,
            });
            if (this.sulfurBubbleTimer <= 0) {
              this.sulfurBubbleTimer = 0.24;
              this.spawnHitParticles(
                new THREE.Vector3(
                  bestAcid.wx + (Math.random() - 0.5) * 1.8,
                  ay + 0.12,
                  bestAcid.wz + (Math.random() - 0.5) * 1.8
                ),
                '#D9F99D',
                2
              );
              if (bestDist < 49) sound.playSulfurBubble();
            }
          }
        }

        // 5. Tier 5 Lava Halo Lights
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

    return { icicleDamage, screamerHit };
  }
}
