import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { FPSController } from './controls.js';
import { ForgeStage3D } from './forge_stage.js';
import { ForgeAndEnhanceUI } from './forge_ui.js';
import { gameState } from './state.js';
import { GameUI } from './ui.js';
import { GameWorld } from './world.js';

function bootGame() {
  const container = document.getElementById('webgl-container');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // Lightweight offline studio environment for metallic PBR reflections (e.g., Damascus longsword)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#181412');
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const warmPanel = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: '#FDBA74' }));
  warmPanel.position.set(4, 5, 4);
  warmPanel.scale.set(5, 0.4, 5);
  const coolPanel = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: '#7DD3FC' }));
  coolPanel.position.set(-5, 3, -4);
  coolPanel.scale.set(4, 3, 0.4);
  const rimPanel = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: '#FB923C' }));
  rimPanel.position.set(0, 1.5, 6);
  rimPanel.scale.set(6, 2, 0.4);
  envScene.add(warmPanel, coolPanel, rimPanel);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = 0.72;
  pmrem.dispose();
  boxGeo.dispose();
  warmPanel.material.dispose();
  coolPanel.material.dispose();
  rimPanel.material.dispose();

  const camera = new THREE.PerspectiveCamera(
    gameState.state.settings.fov || 75,
    window.innerWidth / window.innerHeight,
    0.08,
    260
  );
  scene.add(camera);

  sound.setEnabled(gameState.state.settings.soundEnabled);
  const unlockAudio = () => sound.init();
  window.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  window.addEventListener('keydown', unlockAudio, { once: true, capture: true });

  const world = new GameWorld(scene);
  let gameUI = null;
  let controller = null;
  let forgeStage = null;

  const forgeUI = new ForgeAndEnhanceUI({
    onModalClose: () => controller?.setModalOpen(false),
    onItemCreated: () => {
      controller?.refreshViewmodel();
      world.refreshDebtSign();
    },
    onToast: (msg, color) => gameUI?.showToast(msg, color),
    onStartForge3D: () => forgeStage?.startForgeSession(),
    onCloseForge3D: () => forgeStage?.endForgeSession(true),
    onStartStep1Bellows3D: (opts) => forgeStage?.enterStep1Bellows(opts),
    onUpdateBellowsHeat3D: (heat) => forgeStage?.setBellowsHeat(heat),
    onStartStep2Crucible3D: () => forgeStage?.enterStep2Crucible(),
    onSyncCrucibleOres3D: (batches) => forgeStage?.syncCrucibleOres(batches),
    onSmeltCrucible3D: (alloy, onDone) => forgeStage?.startCrucibleSmeltAnimation(alloy, onDone),
    onStartStep3Pour3D: (opts) => forgeStage?.enterStep3Pour(opts),
    onUpdatePour3D: (opts) => forgeStage?.updatePourProgress(opts),
    onFinishPour3D: (onDone) => forgeStage?.playPourFinishAndCool(onDone),
    onStartStep4Anvil3D: (opts) => forgeStage?.enterStep4Anvil(opts),
    onStartGrind3D: (previewItem) => forgeStage?.enterGrindView(previewItem),
    onUpdateGrind3D: (inContact, perfPct) => forgeStage?.updateGrindState(inContact, perfPct),
    onStopGrind3D: () => forgeStage?.exitGrindView(true),
    onStartArmorHammer3D: (previewItem) => forgeStage?.enterArmorHammerView(previewItem),
    onHitArmorHammer3D: (perfPct, grade) => forgeStage?.triggerArmorHammerHit(perfPct, grade),
    onStopArmorHammer3D: () => forgeStage?.exitArmorHammerView(true),
    onStartStep6Quench3D: (opts) => forgeStage?.enterStep6Quench(opts),
    onPointerDown3D: (ndcX, ndcY, cx, cy) => forgeStage?.handlePointerDown(ndcX, ndcY, cx, cy),
    onPointerMove3D: (ndcX, ndcY, cx, cy) => forgeStage?.handlePointerMove(ndcX, ndcY, cx, cy),
    onPointerUp3D: () => forgeStage?.handlePointerUp(),
    onRunTrialCutscene: (item, onComplete) => forgeStage?.runTrialCutscene(item, onComplete),
    onOpenRackForItem: (item) => gameUI?.openWallRackForNewItem(item),
    onOpenDebtForItem: (item) => gameUI?.openDebtCollector(item?.id),
    onStartEnhance3D: (item) => forgeStage?.enterEnhanceView(item),
    onEnhanceItemChanged3D: (item) => forgeStage?.setEnhanceItem(item),
    onTriggerEnhanceHammer3D: (outcome, updatedItem, onImpact) => forgeStage?.triggerEnhanceHammer(outcome, updatedItem, onImpact),
    onCloseEnhance3D: () => forgeStage?.exitEnhanceView(false),
  });

  controller = new FPSController(camera, renderer.domElement, world, {
    onTargetChanged: (target, inMine) => gameUI?.updateTargetHUD(target, inMine),
    onRockHit: (_rock, _dmg, res) => {
      if (res.broken && res.drops?.length) {
        gameUI?.spawnOrePopups(res.drops, true);
      }
    },
    onInteract: (inter) => gameUI?.handleStationInteract(inter),
    onToolChanged: () => gameUI?.refreshHUD(),
    onEnterElevator: () => gameUI?.showToast('🛗 Đã vào thang máy! Ngắm nút tầng trên bảng 3D & bấm [E]', '#7DD3FC'),
    onLavaBurn: () => gameUI?.showToast('🔥 BỊ BỎNG DUNG NHAM! Đã đẩy về cửa tầng!', '#EF4444'),
    onSuffocate: () => gameUI?.handleSuffocation(),
    onLeftHandChanged: () => gameUI?.refreshHUD(),
    onToast: (msg, color) => gameUI?.showToast(msg, color),
  });

  forgeStage = new ForgeStage3D(scene, camera, world, controller);

  gameUI = new GameUI({
    world,
    controller,
    forgeUI,
    onFovChange: (fov) => {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    },
    onMineTierChanged: (tier) => {
      gameUI.showToast(`⛏️ Đã tới Hầm Mỏ Tầng ${tier}!`, '#34D399');
    },
  });

  // Sync initial fullscreen state on Android
  if (window.AndroidBridge?.setFullscreen) {
    window.AndroidBridge.setFullscreen(Boolean(gameState.state.settings.fullscreen));
  }

  // Expose Android lifecycle hooks
  window.saveGameNow = () => gameState.save();
  window.handleAndroidBack = () => {
    if (forgeStage.isLockedCutscene() || gameUI.isElevatorLocked()) return;
    if (gameUI.isAnyModalOpen()) {
      gameUI.closeAllModals();
    } else {
      gameUI.openSettings();
    }
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  window.addEventListener('beforeunload', () => gameState.save());

  let lastTime = performance.now();
  const clockStart = lastTime;

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const elapsed = (now - clockStart) / 1000;

    if (!forgeStage.isActive()) {
      controller.update(dt);
    }
    forgeStage.update(dt, elapsed);
    world.update(dt, elapsed, controller.position);
    gameUI.updateSurvivalHUD();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

window.addEventListener('DOMContentLoaded', bootGame);
