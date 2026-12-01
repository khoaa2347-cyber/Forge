import * as THREE from '../vendor/three.module.min.js';
import { sound } from './audio.js';
import { FPSController } from './controls.js';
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
  renderer.toneMappingExposure = 1.45;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    gameState.state.settings.fov || 75,
    window.innerWidth / window.innerHeight,
    0.08,
    120
  );
  scene.add(camera);

  sound.setEnabled(gameState.state.settings.soundEnabled);

  const world = new GameWorld(scene);
  let gameUI = null;
  let controller = null;

  const forgeUI = new ForgeAndEnhanceUI({
    onModalClose: () => controller?.setModalOpen(false),
    onItemCreated: () => {
      controller?.refreshViewmodel();
      world.refreshDebtSign();
    },
    onToast: (msg, color) => gameUI?.showToast(msg, color),
  });

  controller = new FPSController(camera, renderer.domElement, world, {
    onTargetChanged: (target, inMine) => gameUI?.updateTargetHUD(target, inMine),
    onRockHit: (_rock, _dmg, res) => {
      if (res.broken && res.drops?.length) {
        gameUI?.spawnOrePopups(res.drops);
      }
    },
    onInteract: (inter) => gameUI?.handleStationInteract(inter),
    onToolChanged: () => gameUI?.refreshHUD(),
  });

  gameUI = new GameUI({
    world,
    controller,
    forgeUI,
    onFovChange: (fov) => {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    },
    onMineTierChanged: (tier) => {
      // Gently move player inside mine entrance if they used the lift or gate
      if (controller.position.z > 10) {
        controller.position.set(0, 1.65, 16.5);
      }
      gameUI.showToast(`Đang ở Hầm Mỏ Tầng ${tier}`, '#34D399');
    },
  });

  // Sync initial fullscreen state on Android
  if (window.AndroidBridge?.setFullscreen) {
    window.AndroidBridge.setFullscreen(Boolean(gameState.state.settings.fullscreen));
  }

  // Expose Android lifecycle hooks
  window.saveGameNow = () => gameState.save();
  window.handleAndroidBack = () => {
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

    controller.update(dt);
    world.update(dt, elapsed);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

window.addEventListener('DOMContentLoaded', bootGame);
