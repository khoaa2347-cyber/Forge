import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { FPSController } from './controls.js';
import { getTierConfig } from './data.js';
import { ForgeStage3D } from './forge_stage.js';
import { ForgeAndEnhanceUI } from './forge_ui.js';
import { svgIcon } from './icons.js';
import { MenuAndSettingsController } from './menu_ui.js';
import { MultiplayerManager } from './multiplayer.js';
import { gameState } from './state.js';
import { GameUI } from './ui.js';
import { GameWorld } from './world.js';

function bootGame() {
  const container = document.getElementById('webgl-container');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  let world = null;

  const applyGraphicsQuality = (quality = 'high') => {
    const dpr = window.devicePixelRatio || 1;
    let baseExposure = 1.02;
    renderer.shadowMap.enabled = quality !== 'low';
    if (quality === 'low') {
      renderer.setPixelRatio(Math.min(dpr, 0.9));
      baseExposure = 0.96;
    } else if (quality === 'medium') {
      renderer.setPixelRatio(Math.min(dpr, 1.35));
      baseExposure = 1.0;
    } else {
      renderer.setPixelRatio(Math.min(dpr, 2.0));
      baseExposure = 1.02;
    }
    const bright = Math.max(0.5, Math.min(2.0, Number(gameState.state.settings.brightness ?? 1.0)));
    renderer.toneMappingExposure = THREE.MathUtils.clamp(baseExposure * Math.pow(bright, 1.25), 0.35, 3.0);
    if (world?.setBrightnessMultiplier) {
      world.setBrightnessMultiplier(bright);
    }
    renderer.setSize(window.innerWidth, window.innerHeight);
  };

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  applyGraphicsQuality(gameState.state.settings.graphicsQuality || 'high');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // Lightweight offline studio environment for metallic PBR reflections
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
    0.06,
    260
  );
  scene.add(camera);

  sound.setEnabled(gameState.state.settings.soundEnabled);
  sound.setVolume(gameState.state.settings.sfxVolume ?? 1.0);
  const unlockAudio = () => sound.init();
  window.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
  window.addEventListener('keydown', unlockAudio, { once: true, capture: true });

  let gameUI = null;
  world = new GameWorld(scene, {
    onAlert: (msg, severity, dur) => gameUI?.triggerDangerAlert(msg, severity, dur),
  });
  world.setBrightnessMultiplier(gameState.state.settings.brightness ?? 1.0);
  let controller = null;
  let forgeStage = null;
  let menuController = null;

  const multiplayer = new MultiplayerManager({
    onPeerState: (peerId, data) => world.setRemotePlayerState(peerId, data),
    onPeerLeft: (peerId) => world.removeRemotePlayer(peerId),
    onRockHit: ({ tier, rockIndex, damage }) => world.applyRemoteRockDamage(tier, rockIndex, damage),
    onSeedSync: (newSeed) => {
      gameState.setNewWorldSeed(newSeed);
      world.resetForNewSeed();
      gameUI?.refreshHUD();
      gameUI?.showToast(`${svgIcon('seed')} Đã đồng bộ Seed phòng: #${newSeed}`, '#34D399');
    },
    onStatusChange: () => menuController?.refreshMultiplayerBadge(),
    onPeersChanged: () => menuController?.refreshMultiplayerBadge(),
    onChat: ({ fromName, text }) => {
      gameUI?.showToast(`${svgIcon('chat')} ${fromName}: ${text}`, '#38BDF8');
    },
  });
  multiplayer.setLocalName(gameState.state.settings.playerName || 'Thợ Rèn');

  const forgeUI = new ForgeAndEnhanceUI({
    onModalClose: () => controller?.setModalOpen(false),
    onItemCreated: () => {
      controller?.refreshViewmodel();
      world.refreshDebtSign();
    },
    onToast: (msg, color) => gameUI?.showToast(msg, color),
    onDangerAlert: (msg, severity, dur) => gameUI?.triggerDangerAlert(msg, severity, dur),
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
    onRockHit: (rock, dmg, res) => {
      multiplayer.broadcastRockHit(rock.tier, rock.index, dmg);
      if (res.broken && res.drops?.length) {
        gameUI?.spawnOrePopups(res.drops, true);
      }
    },
    onInteract: (inter) => gameUI?.handleStationInteract(inter),
    onToolChanged: () => gameUI?.refreshHUD(),
    onSprintChanged: (running) => gameUI?.syncSprintButton(running),
    onCrouchChanged: (crouching) => gameUI?.syncCrouchButton(crouching),
    onBurnChanged: (remSec) => gameUI?.updateBurnHUD(remSec),
    onDizzyChanged: (remSec) => gameUI?.updateDizzyHUD(remSec),
    onDangerAlert: (msg, severity, dur) => gameUI?.triggerDangerAlert(msg, severity, dur),
    onEnterElevator: () => gameUI?.showToast(`${svgIcon('elevator')} Đã vào thang máy! Ngắm nút tầng trên bảng 3D & bấm [E]`, '#7DD3FC'),
    onLavaBurn: (remHp) => {
      gameUI?.triggerDangerAlert(`CƠ THỂ BỐC CHÁY! (-5 HP/s trong 8s • Còn ${Math.ceil(remHp || 0)} HP)`, 'stinger', 2500);
      gameUI?.showToast(`${svgIcon('flame')} CHẠM DUNG NHAM! Cơ thể đang bốc cháy trong 8s (-40 HP)!`, '#EF4444');
    },
    onLowOxygenWarn: (remSec) => {
      gameUI?.triggerDangerAlert(
        remSec <= 0 ? 'CẠN SẠCH OXY — ĐANG MẤT MÁU!' : `NGẠT THỞ — OXY CHỈ CÒN ${Math.max(1, Math.ceil(remSec))}s!`,
        'danger',
        1450
      );
    },
    onLanternOut: () => {
      gameUI?.triggerDangerAlert('NGỌN ĐÈN ĐÃ TẮT... BÓNG TỐI ĐANG NUỐT CHỬNG!', 'stinger', 2600);
    },
    onSuffocate: () => gameUI?.handleSuffocation(),
    onPlayerCollapse: (cause) => gameUI?.handleCollapse(cause),
    onDeathStarted: () => {
      gameUI?.closeAllModals(true);
      forgeStage?.endForgeSession?.(true);
    },
    onDeathOverlayReady: (cause) => gameUI?.showDeathOverlay(cause),
    onVitalsChanged: (hp, maxHp, sta, maxSta, ex) => gameUI?.updateVitalsHUD(hp, maxHp, sta, maxSta, ex),
    onMedkitProgress: (st) => gameUI?.updateMedkitHUD(st),
    onBandageProgress: (st) => gameUI?.updateMedkitHUD(st),
    onLeftHandChanged: () => gameUI?.refreshHUD(),
    onToast: (msg, color) => gameUI?.showToast(msg, color),
  });

  forgeStage = new ForgeStage3D(scene, camera, world, controller);

  gameUI = new GameUI({
    world,
    controller,
    forgeUI,
    onFovChange: (fov) => {
      controller?.setBaseFov?.(fov);
      camera.fov = fov;
      camera.updateProjectionMatrix();
    },
    onMineTierChanged: (tier) => {
      const cfg = getTierConfig(tier);
      gameUI.showToast(
        `${svgIcon(cfg.isSpecial ? cfg.tier : 'pickaxe')} Đã tới ${cfg.name}!`,
        cfg.isSpecial ? '#22D3EE' : '#34D399'
      );
    },
  });

  menuController = new MenuAndSettingsController({
    world,
    controller,
    multiplayer,
    onEnterGame: () => {
      if (gameState.state.hp <= 0 || controller.deadState?.active || controller.finisherState?.active) {
        controller.respawnFromDeath();
      } else {
        controller.isCrouching = false;
        controller.currentEyeOffset = 1.65;
        controller.jumpOffset = 0;
        controller.jumpVel = 0;
        controller.isGrounded = true;
        controller.position.set(0, 1.65, 3.6);
        controller.yaw = 0;
        controller.pitch = -0.05;
        controller.playerRig.setBodycamMode(true);
      }
      gameUI?.hideDeathOverlay();
      gameUI?.hideBankruptGameOver();
      gameUI?.updateDizzyHUD(0);
      gameUI?.syncCrouchButton(false);
      if (world.inMine) {
        world.exitToWorkshop();
      }
      world.applyTimeOfDayLighting(gameState.isNight());
      applyGraphicsQuality(gameState.state.settings.graphicsQuality || 'high');
      world.refreshElevatorConsole();
      world.refreshDebtSign();
      world.refreshAllWallRacks();
      gameUI?.updateTimeHUD();
      gameUI?.syncTestModeUI();
      if (gameState.state.isBankruptGameOver) {
        gameUI?.showBankruptGameOver();
      }
    },
    onTestModeEntered: () => {
      controller.godMode = false;
      controller.freezeVitals = false;
      world.setFullbright(false);
      world.resetForNewSeed();
      world.refreshDebtSign();
      world.refreshAllWallRacks();
      controller.resetVitals(100);
      controller.refreshViewmodel();
      controller.refreshLeftHandViewmodel();
      gameUI?.refreshHUD();
      gameUI?.syncTestModeUI();
    },
    onExitTestModeReset: () => {
      controller.godMode = false;
      controller.freezeVitals = false;
      world.setFullbright(false);
      world.resetForNewSeed();
      world.refreshDebtSign();
      world.refreshAllWallRacks();
      controller.resetVitals(null);
      controller.refreshViewmodel();
      controller.refreshLeftHandViewmodel();
      gameUI?.refreshHUD();
      gameUI?.syncTestModeUI();
    },
    onReturnMainMenu: () => {
      if (world.inMine) world.exitToWorkshop();
      gameUI?.hideDeathOverlay();
      gameUI?.hideBankruptGameOver();
      gameUI?.updateDizzyHUD(0);
      gameUI?.closeAllModals(true);
      gameUI?.syncTestModeUI();
    },
    onFovChange: (fov) => {
      controller?.setBaseFov?.(fov);
      camera.fov = fov;
      camera.updateProjectionMatrix();
    },
    onBrightnessChange: () => applyGraphicsQuality(gameState.state.settings.graphicsQuality || 'high'),
    onGraphicsQualityChange: (q) => applyGraphicsQuality(q),
    onResetWorldRequested: (isFullReset) => {
      gameUI?.resetWorldAfterDataChange(isFullReset);
      applyGraphicsQuality(gameState.state.settings.graphicsQuality || 'high');
    },
    onNewSeedRequested: () => {
      const newSeed = gameState.setNewWorldSeed();
      gameUI?.resetWorldAfterDataChange(false);
      gameUI?.showToast(`${svgIcon('seed')} Đã tạo Hạt Giống Mỏ Mới: #${newSeed}!`, '#34D399');
    },
    onRefreshHUD: () => gameUI?.refreshHUD(),
    onRefreshTouch: () => gameUI?.refreshTouchVisibility(),
    onShowToast: (msg, color) => gameUI?.showToast(msg, color),
    onConfirmContract: (opts) => gameUI?.showConfirmContract(opts),
  });
  gameUI.setMenuController(menuController);

  // Sync initial fullscreen state on Android
  if (window.AndroidBridge?.setFullscreen) {
    window.AndroidBridge.setFullscreen(Boolean(gameState.state.settings.fullscreen));
  }

  // Expose Android lifecycle hooks
  window.saveGameNow = () => gameState.save();
  window.handleAndroidBack = () => {
    if (controller.deadState?.active || forgeStage.isLockedCutscene() || gameUI.isElevatorLocked()) return;
    if (menuController.isEditingHud) {
      menuController.closeHudEditor(true);
      return;
    }
    if (menuController.inMainMenu) {
      if (menuController.activeSubscreen) {
        menuController.closeMenuSubscreen();
      }
      return;
    }
    if (gameUI.isAnyModalOpen()) {
      gameUI.closeAllModals();
    } else {
      gameUI.openSettings();
    }
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    applyGraphicsQuality(gameState.state.settings.graphicsQuality || 'high');
    menuController?.applyHudLayout();
  });

  window.addEventListener('beforeunload', () => {
    gameState.save();
    multiplayer.disconnect();
  });

  // Subtle drag parallax on Main Menu 3D background
  let menuDragPan = 0;
  let menuTouchX = null;
  const menuStageEl = document.getElementById('main-menu-overlay');
  menuStageEl?.addEventListener('pointerdown', (e) => {
    if (e.target === menuStageEl || e.target.classList.contains('main-menu-stage')) {
      menuTouchX = e.clientX;
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (menuController.inMainMenu && menuTouchX !== null) {
      const dx = e.clientX - menuTouchX;
      menuTouchX = e.clientX;
      menuDragPan = THREE.MathUtils.clamp(menuDragPan + dx * 0.004, -0.75, 0.75);
    }
  });
  window.addEventListener('pointerup', () => {
    menuTouchX = null;
  });

  let lastTime = performance.now();
  const clockStart = lastTime;
  let mpSyncTimer = 0;

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const elapsed = (now - clockStart) / 1000;

    if (menuController.inMainMenu) {
      // Moody slow atmospheric forge hearth & anvil camera sweep
      const sweep = Math.sin(elapsed * 0.24) * 0.65 + menuDragPan;
      camera.position.set(
        -1.35 + Math.sin(sweep) * 1.4,
        1.78 + Math.sin(elapsed * 0.42) * 0.14,
        1.9 + Math.cos(sweep) * 0.85
      );
      camera.lookAt(0.1, 1.15, -2.05);
      world.update(dt, elapsed, null);
      renderer.render(scene, camera);
      return;
    }

    if (!forgeStage.isActive()) {
      controller.update(dt);
    }
    forgeStage.update(dt, elapsed);

    if (!forgeStage.isActive() && !gameUI.isAnyModalOpen() && !gameState.state.isBankruptGameOver) {
      const timeEv = gameState.advanceTimeOfDay(dt);
      if (timeEv?.turnedNight) {
        world.applyTimeOfDayLighting(true);
        if (gameUI.activeModalName === 'debt') {
          gameUI.closeAllModals(true);
        }
        gameUI.showToast(`${svgIcon('moon')} Màn đêm buông xuống (5 phút)! Ông Chủ Nợ đã đóng cửa nghỉ ngơi.`, '#818CF8');
      }
      if (timeEv?.newDay) {
        gameUI.handleDayRolloverEffects(timeEv);
      }
      gameUI.updateTimeHUD();
    }

    const lightCtx = controller.getLightContext ? controller.getLightContext() : null;
    const worldRes = world.update(dt, elapsed, controller.position, lightCtx);
    if (worldRes?.icicleDamage > 0 && !gameUI.isAnyModalOpen()) {
      controller.applyIcicleDamage(worldRes.icicleDamage);
    }
    if (worldRes?.screamerHit && !gameUI.isAnyModalOpen()) {
      const hit = worldRes.screamerHit;
      controller.applyScreamerStrike(hit.damage, hit.entity, hit.fromPos);
    }
    gameUI.updateSurvivalHUD();

    mpSyncTimer += dt;
    if (mpSyncTimer >= 0.066) {
      mpSyncTimer = 0;
      if (multiplayer.connected) {
        multiplayer.broadcastPlayerState({
          x: controller.position.x,
          y: controller.position.y,
          z: controller.position.z,
          yaw: controller.yaw,
          inMine: world.inMine,
          tier: world.activeTier,
          heldTool: gameState.state.heldTool,
          swingSeq: controller.swingSeq,
          moving: controller.isMoving,
          sprinting: controller.isActuallySprinting,
          medkitUsing: controller.medkitState.active || controller.bandageState.active,
        });
      }
    }

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

window.addEventListener('DOMContentLoaded', bootGame);
