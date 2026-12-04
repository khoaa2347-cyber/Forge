import { sound } from './audio.js';
import { EXPLORATION_SHOP, MINE_TIERS, ORES, ORE_MAP, RARITIES, UPGRADE_DEFS } from './data.js';
import { gameState } from './state.js';
import { renderCaveMinimap } from './voxel_cave.js';

function formatMmSs(sec) {
  const s = Math.max(0, Math.ceil(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export class GameUI {
  constructor({ world, controller, forgeUI, onFovChange, onMineTierChanged }) {
    this.world = world;
    this.controller = controller;
    this.forgeUI = forgeUI;
    this.onFovChange = onFovChange;
    this.onMineTierChanged = onMineTierChanged;

    this.goldEl = document.getElementById('hud-gold');
    this.debtEl = document.getElementById('hud-debt');
    this.zoneEl = document.getElementById('hud-zone');
    this.seedEl = document.getElementById('hud-seed');
    this.toolEl = document.getElementById('hud-tool-label');

    // Survival HUD elements
    this.survivalHud = document.getElementById('survival-hud');
    this.oxyPill = document.getElementById('oxy-pill');
    this.oxyBarFill = document.getElementById('oxy-bar-fill');
    this.oxyText = document.getElementById('oxy-text');
    this.lanternPill = document.getElementById('lantern-pill');
    this.lanternBarFill = document.getElementById('lantern-bar-fill');
    this.lanternText = document.getElementById('lantern-text');
    this.leftHandPill = document.getElementById('lefthand-pill');
    this.leftHandText = document.getElementById('lefthand-text');

    // Mobile action pad & top bag quick-stow buttons
    this.swapLeftBtn = document.getElementById('btn-swap-left');
    this.useLeftBtn = document.getElementById('btn-use-left');
    this.throwBtn = document.getElementById('btn-throw-item');
    this.bagBtn = document.getElementById('btn-open-bag');

    // 5-second Elevator Transit overlay
    this.elevOverlay = document.getElementById('elevator-ride-overlay');
    this.elevTitle = document.getElementById('elev-ride-title');
    this.elevSub = document.getElementById('elev-ride-sub');
    this.elevBar = document.getElementById('elev-ride-bar');
    this.elevatorTransitInterval = null;
    this.isElevatorTraveling = false;

    this.crosshair = document.getElementById('crosshair');
    this.targetBox = document.getElementById('target-hud');
    this.targetTitle = document.getElementById('target-title');
    this.targetHpWrap = document.getElementById('target-hp-wrap');
    this.targetHpFill = document.getElementById('target-hp-fill');
    this.targetHint = document.getElementById('target-hint');
    this.interactBtn = document.getElementById('btn-interact');
    this.floatContainer = document.getElementById('floating-popups');
    this.toastEl = document.getElementById('toast-banner');

    this.genericModal = document.getElementById('generic-modal');
    this.genericTitle = document.getElementById('generic-modal-title');
    this.genericBody = document.getElementById('generic-modal-body');

    this.settingsModal = document.getElementById('settings-modal');
    this.activeModalName = null;
    this.toastTimer = null;

    this._bindButtons();
    this.refreshHUD();
    gameState.subscribe(() => this.refreshHUD());
  }

  _bindButtons() {
    this.bagBtn?.addEventListener('click', () => {
      if (gameState.isHoldingStowableItem()) {
        const res = gameState.storeHeldToBag();
        if (res.ok) {
          sound.playItemStow();
          this.controller.refreshViewmodel();
          this.controller.refreshLeftHandViewmodel();
          this.refreshHUD();
          this.showToast(`🎒 Đã cất ${res.label} vào Balo!`, '#34D399');
          return;
        }
      }
      this.openInventory();
    });
    document.getElementById('btn-open-settings')?.addEventListener('click', () => this.openSettings());
    document.getElementById('btn-close-generic')?.addEventListener('click', () => this.closeAllModals());
    document.getElementById('btn-close-forge')?.addEventListener('click', () => this.forgeUI.closeForge());
    document.getElementById('btn-close-enhance')?.addEventListener('click', () => this.forgeUI.closeEnhance());
    document.getElementById('btn-close-settings')?.addEventListener('click', () => this.closeAllModals());

    // Mobile action buttons
    const mineBtn = document.getElementById('btn-mine');
    mineBtn?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.controller.triggerPrimaryAction();
    });

    const sprintBtn = document.getElementById('btn-sprint');
    sprintBtn?.addEventListener('click', () => {
      this.controller.sprinting = !this.controller.sprinting;
      sprintBtn.classList.toggle('active', this.controller.sprinting);
    });

    this.interactBtn?.addEventListener('click', () => {
      this.controller.triggerInteract();
    });

    this.throwBtn?.addEventListener('click', () => {
      this.controller.throwHeldItem();
    });

    document.getElementById('btn-swap-tool')?.addEventListener('click', () => {
      gameState.cycleHeldTool();
      this.controller.refreshViewmodel();
      this.refreshHUD();
    });

    this.swapLeftBtn?.addEventListener('click', () => {
      this.controller.swapLeftHand();
    });

    this.useLeftBtn?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.controller.useLeftHand();
    });

    // Settings controls
    const fovSlider = document.getElementById('set-fov');
    const fovVal = document.getElementById('set-fov-val');
    fovSlider?.addEventListener('input', () => {
      const v = Number(fovSlider.value);
      gameState.state.settings.fov = v;
      fovVal.textContent = `${v}°`;
      this.onFovChange?.(v);
      gameState.save();
    });

    const sensSlider = document.getElementById('set-sens');
    const sensVal = document.getElementById('set-sens-val');
    sensSlider?.addEventListener('input', () => {
      const v = Number(sensSlider.value);
      gameState.state.settings.sensitivity = v;
      sensVal.textContent = `${v.toFixed(1)}x`;
      gameState.save();
    });

    document.getElementById('btn-toggle-fullscreen')?.addEventListener('click', () => {
      this.toggleFullscreen();
    });

    document.getElementById('btn-toggle-sound')?.addEventListener('click', () => {
      const next = !gameState.state.settings.soundEnabled;
      gameState.state.settings.soundEnabled = next;
      sound.setEnabled(next);
      gameState.save();
      this._syncSettingsUI();
    });

    document.getElementById('btn-toggle-touch')?.addEventListener('click', () => {
      gameState.state.settings.alwaysShowTouch = !gameState.state.settings.alwaysShowTouch;
      gameState.save();
      this._syncSettingsUI();
      this.refreshTouchVisibility();
    });

    document.getElementById('btn-new-seed')?.addEventListener('click', () => {
      const newSeed = gameState.setNewWorldSeed();
      if (this.world.inMine) {
        this.world.exitToWorkshop();
        this.controller.position.set(0, 1.65, 3.6);
        this.controller.yaw = 0;
        this.controller.refillOxygen();
      }
      this.world.resetForNewSeed();
      this._syncSettingsUI();
      this.refreshHUD();
      this.closeAllModals();
      this.showToast(`🌱 Đã tạo Hạt Giống Mỏ Mới: #${newSeed}!`, '#34D399');
    });

    document.getElementById('btn-reset-data')?.addEventListener('click', () => {
      if (window.confirm('Bạn có chắc muốn xóa toàn bộ dữ liệu (Vàng, Nợ, Quặng, Vũ khí, Nâng cấp) và chơi lại từ đầu?')) {
        gameState.resetAll();
        if (this.world.inMine) {
          this.world.exitToWorkshop();
          this.controller.position.set(0, 1.65, 3.6);
          this.controller.yaw = 0;
        }
        this.world.resetForNewSeed();
        this.world.refreshDebtSign();
        this.world.refreshAllWallRacks();
        this.world.applyMineTierVisuals(1);
        this.controller.refillOxygen();
        this.controller.refreshViewmodel();
        this.controller.refreshLeftHandViewmodel();
        this.onFovChange?.(gameState.state.settings.fov);
        this.closeAllModals();
        this.showToast('Đã đặt lại toàn bộ dữ liệu!', '#60A5FA');
      }
    });

    this._syncSettingsUI();
    this.refreshTouchVisibility();
  }

  toggleFullscreen() {
    const next = !gameState.state.settings.fullscreen;
    gameState.state.settings.fullscreen = next;
    gameState.save();
    if (window.AndroidBridge?.setFullscreen) {
      window.AndroidBridge.setFullscreen(next);
    } else {
      if (next && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
    this._syncSettingsUI();
  }

  _syncSettingsUI() {
    const s = gameState.state.settings;
    const fovSlider = document.getElementById('set-fov');
    const fovVal = document.getElementById('set-fov-val');
    const sensSlider = document.getElementById('set-sens');
    const sensVal = document.getElementById('set-sens-val');
    if (fovSlider) fovSlider.value = s.fov;
    if (fovVal) fovVal.textContent = `${s.fov}°`;
    if (sensSlider) sensSlider.value = s.sensitivity;
    if (sensVal) sensVal.textContent = `${Number(s.sensitivity).toFixed(1)}x`;

    const seedSpan = document.getElementById('set-seed-val');
    if (seedSpan) seedSpan.textContent = `#${gameState.state.worldSeed}`;

    const fsBtn = document.getElementById('btn-toggle-fullscreen');
    if (fsBtn) fsBtn.textContent = s.fullscreen ? '📺 Toàn Màn Hình: BẬT' : '📺 Toàn Màn Hình: TẮT';

    const sndBtn = document.getElementById('btn-toggle-sound');
    if (sndBtn) sndBtn.textContent = s.soundEnabled ? '🔊 Âm Thanh: BẬT' : '🔇 Âm Thanh: TẮT';

    const tchBtn = document.getElementById('btn-toggle-touch');
    if (tchBtn) tchBtn.textContent = s.alwaysShowTouch ? '🎮 Nút Cảm Ứng: HIỆN' : '🎮 Nút Cảm Ứng: TỰ ĐỘNG';
  }

  refreshTouchVisibility() {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const show = gameState.state.settings.alwaysShowTouch || isTouch;
    document.getElementById('touch-controls')?.classList.toggle('hidden', !show);
  }

  refreshHUD() {
    const st = gameState.state;
    const ms = gameState.getCurrentDebtMilestone();
    if (this.goldEl) this.goldEl.textContent = `${st.gold.toLocaleString()} G`;
    if (this.debtEl) this.debtEl.textContent = `Nợ: ${st.debtRemaining.toLocaleString()} / ${ms.amount.toLocaleString()} G`;
    if (this.seedEl) this.seedEl.textContent = `#${st.worldSeed}`;

    const consLabels = {
      oil_bottle: '🛢️ Chai Dầu Lửa',
      lantern: '🏮 Đèn Dầu',
      glowstick: '🪄 Gậy Sáng',
    };
    const toolNames = {
      pickaxe: '⛏️ Cuốc Đào',
      hammer: '🔨 Búa Rèn',
      weapon: '⚔️ Trang Bị',
      ore: `🧱 ${ORE_MAP[st.heldOreId]?.name || 'Quặng Thô'}`,
      consumable: consLabels[st.heldConsumableId] || '🎒 Vật Phẩm',
    };
    if (this.toolEl) this.toolEl.textContent = toolNames[st.heldTool] || '⛏️ Cuốc Đào';

    // Quick-stow Bag highlight & Throw button visibility
    const stowable = gameState.isHoldingStowableItem();
    if (this.bagBtn) {
      this.bagBtn.textContent = stowable ? '🎒 Cất Balo' : '🎒 Túi Đồ';
      this.bagBtn.classList.toggle('stow-ready', stowable);
    }
    if (this.throwBtn) {
      this.throwBtn.classList.toggle('hidden', !gameState.isHoldingThrowableItem());
    }

    // Mobile left-hand buttons
    const ex = st.exploration || {};
    const hasAnyLeft = Boolean(ex.hasLantern || ex.glowsticks > 0);
    if (this.swapLeftBtn) {
      this.swapLeftBtn.classList.toggle('hidden', !hasAnyLeft);
    }
    if (this.useLeftBtn) {
      const canThrow = ex.leftHandItem === 'glowstick' && ex.glowsticks > 0;
      this.useLeftBtn.classList.toggle('hidden', !canThrow);
      this.useLeftBtn.innerHTML = `🪄<span>Gậy (${ex.glowsticks || 0})</span>`;
    }

    this.updateSurvivalHUD();
  }

  updateSurvivalHUD() {
    if (!this.survivalHud) return;
    const st = gameState.state;
    const ex = st.exploration || {};
    const inMine = this.world.inMine;
    const showHud = inMine || ex.hasLantern || (ex.glowsticks || 0) > 0;
    this.survivalHud.classList.toggle('hidden', !showHud);
    if (!showHud) return;

    // Oxygen pill
    const maxO2 = gameState.getMaxOxygenSec();
    const curO2 = this.controller ? this.controller.oxygenRemaining : maxO2;
    const needsO2 = inMine && this.world.activeTier >= 2;
    const o2Pct = needsO2 ? Math.max(0, Math.min(100, (curO2 / maxO2) * 100)) : 100;
    if (this.oxyBarFill) this.oxyBarFill.style.width = `${o2Pct.toFixed(1)}%`;
    if (this.oxyText) {
      this.oxyText.textContent = needsO2 ? `Oxy ${formatMmSs(curO2)}` : 'Không khí sạch';
    }
    if (this.oxyPill) {
      const isLow = needsO2 && (curO2 <= 20 || o2Pct <= 20);
      this.oxyPill.classList.toggle('low', isLow);
    }

    // Lantern fuel pill
    if (this.lanternPill) {
      this.lanternPill.classList.toggle('hidden', !ex.hasLantern);
      if (ex.hasLantern) {
        const fuelPct = Math.max(0, Math.min(100, (ex.lanternFuelSec / EXPLORATION_SHOP.LANTERN_MAX_SEC) * 100));
        if (this.lanternBarFill) this.lanternBarFill.style.width = `${fuelPct.toFixed(1)}%`;
        if (this.lanternText) {
          this.lanternText.textContent = ex.lanternFuelSec > 0 ? formatMmSs(ex.lanternFuelSec) : 'Hết dầu!';
        }
      }
    }

    // Left hand pill
    if (this.leftHandPill && this.leftHandText) {
      const hasAny = Boolean(ex.hasLantern || ex.glowsticks > 0);
      this.leftHandPill.classList.toggle('hidden', !hasAny);
      if (hasAny) {
        if (ex.leftHandItem === 'lantern' && ex.hasLantern) {
          this.leftHandText.textContent = `🤛 Tay trái: 🏮 Đèn Dầu [F đổi]`;
        } else if (ex.leftHandItem === 'glowstick' && ex.glowsticks > 0) {
          this.leftHandText.textContent = `🤛 Tay trái: 🪄 Gậy Sáng (x${ex.glowsticks}) [G ném]`;
        } else {
          this.leftHandText.textContent = `🤛 Tay trái: Trống`;
        }
      }
    }
  }

  updateTargetHUD(target, inMine) {
    const tierCfg = MINE_TIERS[(this.world.activeTier || gameState.state.activeMineTier) - 1] || MINE_TIERS[0];
    if (this.zoneEl) {
      this.zoneEl.textContent = inMine ? `⛏️ ${tierCfg.name}` : '🔥 Xưởng Rèn';
    }

    if (!target) {
      this.targetBox.classList.add('hidden');
      this.crosshair.classList.remove('active');
      this.interactBtn?.classList.remove('pulse');
      return;
    }

    this.targetBox.classList.remove('hidden');
    this.crosshair.classList.add('active');

    if (target.type === 'rock') {
      const r = target.rock;
      this.targetTitle.textContent = `🪨 Ổ Quặng Tầng ${r.tier}`;
      this.targetHpWrap.classList.remove('hidden');
      const pct = Math.max(0, Math.min(100, (r.hp / r.maxHp) * 100));
      this.targetHpFill.style.width = `${pct}%`;
      this.targetHint.textContent = `HP: ${Math.ceil(r.hp)} / ${r.maxHp} • Chạm [ĐẬP]`;
      this.interactBtn?.classList.remove('pulse');
    } else if (target.type === 'interactable') {
      const inter = target.interactable;
      this.targetTitle.textContent = inter.label;
      this.targetHpWrap.classList.add('hidden');
      this.targetHint.textContent = `[E] ${inter.actionText}`;
      this.interactBtn?.classList.add('pulse');
    }
  }

  spawnOrePopups(ores, droppedOnGround = false) {
    let hasMythic = false;
    let hasRare = false;
    ores.forEach((ore, idx) => {
      if (ore.rarity === 'mythic') hasMythic = true;
      if (ore.rarity === 'rare') hasRare = true;

      const el = document.createElement('div');
      el.className = 'float-popup';
      const r = RARITIES[ore.rarity];
      el.style.color = r.color;
      el.style.borderColor = r.border;
      el.style.background = r.bg;
      el.style.top = `${36 + idx * 7}%`;
      el.textContent = droppedOnGround
        ? `🪨 Rơi: ${ore.name} (${r.label})`
        : `+1 ${ore.name} (${r.label})`;
      this.floatContainer.appendChild(el);
      setTimeout(() => el.remove(), 1450);
    });

    if (hasMythic) sound.playRareChime(true);
    else if (hasRare) sound.playRareChime(false);
  }

  showToast(msg, color = '#FBBF24') {
    if (!this.toastEl) return;
    this.toastEl.textContent = msg;
    this.toastEl.style.borderColor = color;
    this.toastEl.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 2800);
  }

  isAnyModalOpen() {
    return (
      !this.genericModal.classList.contains('hidden') ||
      !this.settingsModal.classList.contains('hidden') ||
      !document.getElementById('forge-modal').classList.contains('hidden') ||
      !document.getElementById('enhance-modal').classList.contains('hidden')
    );
  }

  isElevatorLocked() {
    return this.isElevatorTraveling;
  }

  closeAllModals(skipDoorReopen = false) {
    const wasElevator = this.activeModalName === 'mine_gate';
    const forgeOpen = !document.getElementById('forge-modal')?.classList.contains('hidden');
    const enhanceOpen = !document.getElementById('enhance-modal')?.classList.contains('hidden');
    this.genericModal.classList.add('hidden');
    this.settingsModal.classList.add('hidden');
    if (forgeOpen) {
      this.forgeUI.closeForge();
    } else if (enhanceOpen) {
      this.forgeUI.closeEnhance();
    } else {
      this.forgeUI.stopAnimations();
      document.getElementById('forge-modal')?.classList.add('hidden');
      document.getElementById('enhance-modal')?.classList.add('hidden');
    }
    this.activeModalName = null;
    this.controller.setModalOpen(false);

    if (wasElevator && !skipDoorReopen && !this.isElevatorTraveling) {
      this.world.setElevatorDoors(this.world.inMine ? 0 : 1, this.world.inMine ? 1 : 0);
      sound.playElevatorDoor(false);
    }
  }

  handleSuffocation() {
    if (this.isElevatorTraveling) return;
    const lost = gameState.applySuffocationPenalty();
    this.world.exitToWorkshop();
    this.controller.refillOxygen();
    this.controller.position.set(0, 1.65, 3.6);
    this.controller.yaw = 0;
    this.controller.refreshViewmodel();
    this.controller.refreshLeftHandViewmodel();
    this.closeAllModals(true);
    sound.playLavaBurn();
    window.AndroidBridge?.vibrate?.(180, 255);
    const lostText =
      lost.length > 0
        ? `Rơi mất: ${lost.map((l) => `${l.count} ${l.ore?.name || ''}`).join(', ')}`
        : 'Hãy nâng cấp Bình Oxy ở quầy Ông Chủ Nợ!';
    this.showToast(`💀 HẾT OXY! Được đưa khẩn cấp về Xưởng Rèn! (${lostText})`, '#EF4444');
    this.refreshHUD();
  }

  handleStationInteract(inter) {
    if (!inter || this.isElevatorTraveling) return;
    if (inter.type === 'pickup') {
      const drop = inter.dropObj;
      if (!drop) return;
      const pickRes = gameState.pickUpWorldDrop(drop);
      if (!pickRes.ok) {
        this.showToast(pickRes.reason || 'Không thể nhặt vật phẩm này!', '#F87171');
        return;
      }
      this.world.removeWorldDrop(drop);
      sound.playItemPickup();
      window.AndroidBridge?.vibrate?.(25, 145);
      this.controller.refreshViewmodel();
      this.controller.refreshLeftHandViewmodel();
      this.refreshHUD();
      this.showToast(`✋ Đã cầm ${pickRes.label}! ([Balo] để cất • [X / Ném] để thả)`, '#34D399');
      return;
    }

    if (inter.type === 'elev_floor') {
      const targetFloor = Number(inter.floor);
      sound.playElevatorButtonPress();
      this.world.pressElevatorButtonVisual(targetFloor);
      const curFloor = this.world.inMine ? this.world.activeTier : 0;
      if (targetFloor === curFloor) {
        this.showToast(
          targetFloor === 0 ? '🔥 Bạn đang ở Xưởng Rèn rồi!' : `⛏️ Bạn đang ở Hầm Mỏ Tầng ${targetFloor}!`,
          '#38BDF8'
        );
        return;
      }
      if (targetFloor === 0) {
        this.startElevatorTravel('workshop');
        return;
      }
      if (targetFloor <= gameState.state.unlockedMineTier) {
        if (gameState.setActiveMineTier(targetFloor)) {
          this.startElevatorTravel(targetFloor);
        }
        return;
      }
      const unlockRes = gameState.unlockMineTier(targetFloor);
      if (unlockRes.ok) {
        sound.playEnhanceSuccess(3);
        this.world.refreshElevatorConsole();
        this.showToast(`🎉 Đã mở khóa Tầng ${targetFloor}! Đang khởi hành...`, '#34D399');
        this.startElevatorTravel(targetFloor);
      } else {
        this.showToast(unlockRes.reason, '#F87171');
      }
      return;
    }

    if (inter.type === 'elev_minimap') {
      sound.playElevatorButtonPress();
      this.world.refreshElevatorConsole();
      this.openMineGate(this.world.inMine ? this.world.activeTier : gameState.state.activeMineTier);
      return;
    }

    if (inter.type === 'chest') {
      const chest = inter.chestObj;
      if (!chest || chest.opened) {
        this.showToast('Rương kho báu này đã được mở rồi!', '#94A3B8');
        return;
      }
      const reward = this.world.openChest(chest);
      if (reward) {
        sound.playChestOpen();
        window.AndroidBridge?.vibrate?.(45, 210);
        if (reward.ores?.length) {
          this.spawnOrePopups(reward.ores);
        }
        this.showToast(`🗝️ MỞ RƯƠNG DI TÍCH! Nhận +${reward.goldBonus.toLocaleString()} G & ${reward.ores.length} quặng quý!`, '#FBBF24');
        this.refreshHUD();
      }
      return;
    }

    this.controller.setModalOpen(true);
    if (inter.type === 'forge') {
      if (!this.forgeUI.openForge()) {
        this.controller.setModalOpen(false);
      }
    } else if (inter.type === 'enhance') {
      this.forgeUI.openEnhance();
    } else if (inter.type === 'debt') {
      this.openDebtCollector();
    } else if (inter.type === 'upgrade') {
      this.openUpgradeTable();
    } else if (inter.type === 'rack') {
      this.openWallRack(inter.rackIndex ?? 0);
    } else if (inter.type === 'mine_gate') {
      this.openMineGate();
    }
  }

  openSettings() {
    this.closeAllModals();
    this.controller.setModalOpen(true);
    this._syncSettingsUI();
    this.settingsModal.classList.remove('hidden');
  }

  // ============ ÔNG CHỦ NỢ & CỬA HÀNG ĐỒ THÁM HIỂM ============
  openDebtCollector(highlightId = null, tab = 'debt') {
    this.controller.setModalOpen(true);
    this.activeModalName = 'debt';
    this.genericTitle.textContent = '💰 Quầy Ông Chủ Nợ & Đồ Thám Hiểm Mỏ';
    this.genericModal.classList.remove('hidden');

    const st = gameState.state;
    const ms = gameState.getCurrentDebtMilestone();
    const paidInTier = Math.max(0, ms.amount - st.debtRemaining);
    const pct = Math.min(100, Math.round((paidInTier / ms.amount) * 100));

    const tabsHtml = `
      <div class="rack-tabs" style="margin-bottom:8px">
        <button class="tab-pill ${tab === 'debt' ? 'active' : ''}" id="tab-owner-debt">💰 Trả Nợ & Bán Đồ</button>
        <button class="tab-pill ${tab === 'shop' ? 'active' : ''}" id="tab-owner-shop">🧭 Đồ Thám Hiểm Mỏ</button>
      </div>
    `;

    if (tab === 'shop') {
      const ex = st.exploration;
      const oilCost = gameState.getOilRefillCost();
      const glowCost = gameState.getGlowstickCost();
      const nextO2 = gameState.getNextOxygenUpgrade();
      const maxO2Min = Math.round(gameState.getMaxOxygenSec() / 60);
      const oilFull = ex.lanternFuelSec >= EXPLORATION_SHOP.LANTERN_MAX_SEC - 1;

      this.genericBody.innerHTML = `
        ${tabsHtml}
        <div class="debt-header-card">
          <div>
            <div class="muted-text">Vàng hiện có: <strong style="color:#FBBF24">${st.gold.toLocaleString()} G</strong></div>
            <div class="muted-text">Oxy hiện tại: <strong style="color:#34D399">${maxO2Min} phút / lần lặn (Tầng 2-5)</strong></div>
          </div>
          <div class="muted-text" style="text-align:right">
            Phím <strong>[F]</strong> đổi tay trái • Phím <strong>[G]</strong> / Chuột phải ném Gậy Sáng
          </div>
        </div>

        <div class="shop-grid">
          <div class="shop-card">
            <div>
              <strong>🏮 Đèn Dầu Thám Hiểm</strong>
              <div class="muted-text">Tự động cầm tay trái khi xuống mỏ. Tỏa ánh sáng ấm áp, tối đa 5 phút (300s).</div>
              <div class="up-bonus">${ex.hasLantern ? `Đã sở hữu • Dầu: ${formatMmSs(ex.lanternFuelSec)} / 05:00` : 'Chưa sở hữu • Giá cố định: 6,000 G'}</div>
            </div>
            ${
              ex.hasLantern
                ? `<button class="small-btn cyan" id="btn-equip-lantern">${ex.leftHandItem === 'lantern' ? '✓ Đang Cầm Tay Trái' : 'Cầm Lên Tay Trái'}</button>`
                : `<button class="small-btn ${st.gold >= EXPLORATION_SHOP.LANTERN_COST ? 'amber' : ''}" id="btn-buy-lantern" ${
                    st.gold < EXPLORATION_SHOP.LANTERN_COST ? 'disabled' : ''
                  }>Mua Đèn Dầu (${EXPLORATION_SHOP.LANTERN_COST.toLocaleString()} G)</button>`
            }
          </div>

          <div class="shop-card">
            <div>
              <strong>🛢️ Dầu Lửa Đèn (Châm / Chai Cầm Tay)</strong>
              <div class="muted-text">Châm trực tiếp +3 phút (180s) vào đèn hoặc mua Chai Dầu bỏ túi (hiện có: x${ex.oilBottles || 0} chai).</div>
              <div class="up-bonus">Đã mua ${ex.oilRefillCount} lần • Giá hiện tại: ${oilCost.toLocaleString()} G</div>
            </div>
            <div class="row-actions">
              <button class="small-btn ${ex.hasLantern && !oilFull && st.gold >= oilCost ? 'green' : ''}" id="btn-buy-oil" ${
                !ex.hasLantern || oilFull || st.gold < oilCost ? 'disabled' : ''
              }>${!ex.hasLantern ? 'Cần Đèn Dầu' : oilFull ? 'Đèn Đầy' : `Châm (${oilCost.toLocaleString()} G)`}</button>
              <button class="small-btn ${st.gold >= oilCost ? 'amber' : ''}" id="btn-buy-oil-bottle" ${
                st.gold < oilCost ? 'disabled' : ''
              }>Mua Chai (${oilCost.toLocaleString()} G)</button>
            </div>
          </div>

          <div class="shop-card">
            <div>
              <strong>🪄 Gậy Phát Sáng (Glowstick)</strong>
              <div class="muted-text">Cắm lên vách gần hoặc ném xa để chiếu sáng & đánh dấu đường vĩnh viễn. Giá tăng +200 G/lần.</div>
              <div class="up-bonus">Trong túi: <strong>x${ex.glowsticks} gậy</strong> • Giá tiếp: ${glowCost.toLocaleString()} G</div>
            </div>
            <button class="small-btn ${st.gold >= glowCost ? 'cyan' : ''}" id="btn-buy-glow" ${
              st.gold < glowCost ? 'disabled' : ''
            }>Mua 1 Gậy Sáng (${glowCost.toLocaleString()} G)</button>
          </div>

          <div class="shop-card">
            <div>
              <strong>🫁 Nâng Cấp Bình Oxy</strong>
              <div class="muted-text">Tăng thời gian chịu đựng thiếu khí ở Tầng 2 đến Tầng 5 (Mặc định: 2 phút).</div>
              <div class="up-bonus">
                Cấp hiện tại: <strong>${ex.oxygenLevel}/4 (${maxO2Min} phút)</strong>
                <div style="font-size:11px;color:#94a3b8;margin-top:2px">
                  Lv1: 5p (3,000) • Lv2: 10p (45,000) • Lv3: 15p (150,000) • Lv4: 20p (500,000)
                </div>
              </div>
            </div>
            <button class="small-btn ${nextO2 && st.gold >= nextO2.cost ? 'amber' : ''}" id="btn-buy-o2" ${
              !nextO2 || st.gold < nextO2.cost ? 'disabled' : ''
            }>${nextO2 ? `Nâng ${nextO2.label} (${nextO2.cost.toLocaleString()} G)` : '✓ ĐÃ ĐẠT CẤP 4 TỐI ĐA'}</button>
          </div>
        </div>
      `;

      document.getElementById('tab-owner-debt')?.addEventListener('click', () => this.openDebtCollector(highlightId, 'debt'));
      document.getElementById('tab-owner-shop')?.addEventListener('click', () => this.openDebtCollector(highlightId, 'shop'));

      document.getElementById('btn-buy-lantern')?.addEventListener('click', () => {
        const res = gameState.buyOilLantern();
        if (res.ok) {
          sound.playCoins();
          this.controller.refreshLeftHandViewmodel();
          this.showToast('🏮 Đã mua Đèn Dầu! Tự động thắp sáng khi xuống hầm mỏ!', '#FBBF24');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-equip-lantern')?.addEventListener('click', () => {
        gameState.state.exploration.leftHandItem = 'lantern';
        gameState.save();
        this.controller.refreshLeftHandViewmodel();
        this.refreshHUD();
        this.openDebtCollector(highlightId, 'shop');
      });

      document.getElementById('btn-buy-oil')?.addEventListener('click', () => {
        const res = gameState.buyOilRefill();
        if (res.ok) {
          sound.playLanternClick();
          this.controller.refreshLeftHandViewmodel();
          this.showToast(`🛢️ Đã châm dầu! Thời lượng đèn: ${formatMmSs(res.fuel)}`, '#34D399');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-buy-oil-bottle')?.addEventListener('click', () => {
        const res = gameState.buyOilBottle();
        if (res.ok) {
          sound.playCoins();
          this.showToast(`🛢️ Đã mua Chai Dầu Lửa! (Trong túi: x${res.count} — có thể cầm tay trong Balo)`, '#FBBF24');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-buy-glow')?.addEventListener('click', () => {
        const res = gameState.buyGlowstick();
        if (res.ok) {
          sound.playCoins();
          this.controller.refreshLeftHandViewmodel();
          this.showToast(`🪄 Đã mua Gậy Phát Sáng (hiện có ${res.count})!`, '#22D3EE');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-buy-o2')?.addEventListener('click', () => {
        const res = gameState.buyOxygenUpgrade();
        if (res.ok) {
          sound.playEnhanceSuccess(3);
          this.controller.refillOxygen();
          this.showToast(`🫁 Đã nâng cấp lên ${res.upgrade.label}!`, '#34D399');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });
      return;
    }

    this.genericBody.innerHTML = `
      ${tabsHtml}
      <div class="debt-header-card">
        <div>
          <div class="muted-text">${ms.title}</div>
          <h3 style="color:#FBBF24">Nợ Còn Lại: ${st.debtRemaining.toLocaleString()} / ${ms.amount.toLocaleString()} G</h3>
          <div class="heat-gauge-wrap" style="height:18px;margin-top:6px">
            <div class="heat-gauge-fill" style="width:${pct}%;background:linear-gradient(90deg,#10B981,#FBBF24)"></div>
            <span class="heat-gauge-label">${pct}%</span>
          </div>
        </div>
        <div class="debt-pay-box">
          <span>Vàng hiện có: <strong>${st.gold.toLocaleString()} G</strong></span>
          <button class="small-btn green" id="btn-pay-cash" ${st.gold <= 0 ? 'disabled' : ''}>💸 Trả Hết Bằng Vàng</button>
        </div>
      </div>

      <h4 style="margin:10px 0 6px">Bán Vũ Khí / Giáp trong Túi (${st.inventory.length})</h4>
      <div class="cards-list">
        ${
          st.inventory.length === 0
            ? '<p class="muted-text">Chưa có món đồ nào. Hãy vào Lò Rèn chế tạo để bán trả nợ!</p>'
            : st.inventory
                .map((it) => {
                  const plus = it.enhanceLevel > 0 ? `+${it.enhanceLevel}` : '';
                  const isHl = highlightId && it.id === highlightId;
                  return `
                  <div class="item-row ${isHl ? 'active-row' : ''}">
                    <div>
                      <strong style="color:${it.isScrap ? '#9CA3AF' : '#F8FAFC'}">${it.name} ${plus}</strong>
                      <div class="muted-text">${it.oreSummary || ''}</div>
                      <div class="muted-text">Hoàn hảo: ${it.perfection}% • Giá: <span style="color:#FBBF24">${it.sellValue.toLocaleString()} G</span></div>
                    </div>
                    <div class="row-actions">
                      <button class="small-btn green" data-sell-debt="${it.id}">Bán Trả Nợ</button>
                      <button class="small-btn amber" data-sell-gold="${it.id}">Giữ Vàng</button>
                    </div>
                  </div>
                `;
                })
                .join('')
        }
      </div>
    `;

    document.getElementById('tab-owner-debt')?.addEventListener('click', () => this.openDebtCollector(highlightId, 'debt'));
    document.getElementById('tab-owner-shop')?.addEventListener('click', () => this.openDebtCollector(highlightId, 'shop'));

    document.getElementById('btn-pay-cash')?.addEventListener('click', () => {
      const toPay = Math.min(gameState.state.gold, gameState.state.debtRemaining);
      const res = gameState.payDebtWithGold(toPay);
      if (res.ok) {
        sound.playCoins();
        this.world.refreshDebtSign();
        if (res.debtCleared) {
          sound.playEnhanceSuccess(5);
          this.showToast('🎉 ĐÃ TRẢ XONG MỐC NỢ! Mở khóa Khế Ước mới!', '#34D399');
        } else {
          this.showToast(`Đã trả ${res.paid.toLocaleString()} G tiền nợ!`, '#34D399');
        }
        this.openDebtCollector(null, 'debt');
      }
    });

    this.genericBody.querySelectorAll('[data-sell-debt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = gameState.sellItem(btn.dataset.sellDebt, true);
        if (res.ok) {
          sound.playCoins();
          this.world.refreshDebtSign();
          this.controller.refreshViewmodel();
          this.showToast(
            res.debtCleared
              ? `🎉 ĐÃ XÓA SẠCH NỢ! Mở khóa khế ước mới (+${res.value.toLocaleString()} G)`
              : `Đã trừ ${res.value.toLocaleString()} G vào tiền nợ!`,
            '#34D399'
          );
          this.openDebtCollector(null, 'debt');
        }
      });
    });

    this.genericBody.querySelectorAll('[data-sell-gold]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = gameState.sellItem(btn.dataset.sellGold, false);
        if (res.ok) {
          sound.playCoins();
          this.controller.refreshViewmodel();
          this.showToast(`Nhận được +${res.value.toLocaleString()} G!`, '#FBBF24');
          this.openDebtCollector(null, 'debt');
        }
      });
    });
  }

  // ============ BÀN NÂNG CẤP 4 CHỈ SỐ ============
  openUpgradeTable() {
    this.activeModalName = 'upgrade';
    this.genericTitle.textContent = '⚒️ Bàn Nâng Cấp Chỉ Số Bản Thân';
    this.genericModal.classList.remove('hidden');

    this.genericBody.innerHTML = `
      <div class="upgrade-grid">
        ${UPGRADE_DEFS.map((u) => {
          const lv = gameState.state.stats[u.id] || 0;
          const cost = gameState.getUpgradeCost(u.id);
          const maxed = lv >= u.maxLevel;
          const canBuy = !maxed && gameState.state.gold >= cost;
          return `
            <div class="upgrade-card">
              <div class="up-head">
                <strong>${u.name}</strong>
                <span class="lv-badge">Cấp ${lv}/${u.maxLevel}</span>
              </div>
              <p class="muted-text">${u.desc}</p>
              <div class="up-bonus">${u.formatBonus(lv)}</div>
              <button class="small-btn ${canBuy ? 'amber' : ''}" data-buy-up="${u.id}" ${!canBuy ? 'disabled' : ''}>
                ${maxed ? 'ĐÃ TỐI ĐA' : `Nâng Cấp (${cost.toLocaleString()} G)`}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;

    this.genericBody.querySelectorAll('[data-buy-up]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = gameState.buyUpgrade(btn.dataset.buyUp);
        if (res.ok) {
          sound.playEnhanceSuccess(2);
          window.AndroidBridge?.vibrate?.(30, 150);
          this.showToast(`Nâng cấp lên Cấp ${res.newLevel}!`, '#38BDF8');
          this.openUpgradeTable();
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });
    });
  }

  // ============ GIÁ TREO VŨ KHÍ KỶ NIỆM (6 RACKS) ============
  openWallRackForNewItem(item) {
    const emptyIdx = gameState.state.wallRacks.findIndex((r) => r === null);
    this.openWallRack(emptyIdx >= 0 ? emptyIdx : 0, item?.id || null);
  }

  openWallRack(rackIndex, highlightId = null) {
    this.controller.setModalOpen(true);
    this.activeModalName = 'rack';
    this.genericTitle.textContent = `🏆 Giá Treo Vũ Khí Kỷ Niệm #${rackIndex + 1}`;
    this.genericModal.classList.remove('hidden');

    const mounted = gameState.state.wallRacks[rackIndex];
    const availItems = gameState.state.inventory.filter((i) => !i.isScrap);

    this.genericBody.innerHTML = `
      <div class="rack-tabs">
        ${[0, 1, 2, 3, 4, 5]
          .map(
            (i) => `<button class="tab-pill ${i === rackIndex ? 'active' : ''}" data-switch-rack="${i}">
              Giá #${i + 1} ${gameState.state.wallRacks[i] ? '★' : ''}
            </button>`
          )
          .join('')}
      </div>

      ${
        mounted
          ? `
        <div class="mounted-card">
          <h4>Đang Treo: ${mounted.name} ${mounted.enhanceLevel > 0 ? `+${mounted.enhanceLevel}` : ''}</h4>
          <p class="muted-text">Công thức: ${mounted.oreSummary || mounted.oreIds.map((id) => ORE_MAP[id]?.name || id).join(', ')} • Hoàn Hảo: ${mounted.perfection}% • Giá: ${mounted.sellValue.toLocaleString()} G</p>
          <button class="small-btn amber" id="btn-take-rack">⬇️ Lấy Xuống Túi Đồ</button>
        </div>
      `
          : `<p class="muted-text" style="margin:8px 0">Giá treo này đang trống. Chọn món đồ tâm đắc bên dưới để treo lên tường!</p>`
      }

      <div class="cards-list">
        ${
          availItems.length === 0
            ? '<p class="muted-text">Không có vũ khí/giáp nào trong túi đồ.</p>'
            : availItems
                .map(
                  (it) => `<div class="item-row ${highlightId && it.id === highlightId ? 'active-row' : ''}">
                    <div>
                      <strong>${it.name} ${it.enhanceLevel > 0 ? `+${it.enhanceLevel}` : ''}</strong>
                      <div class="muted-text">${it.oreSummary || ''}</div>
                      <div class="muted-text">Hoàn hảo: ${it.perfection}% • ${it.sellValue.toLocaleString()} G</div>
                    </div>
                    <button class="small-btn green" data-mount-id="${it.id}">📌 Treo Lên Giá</button>
                  </div>`
                )
                .join('')
        }
      </div>
    `;

    this.genericBody.querySelectorAll('[data-switch-rack]').forEach((btn) => {
      btn.addEventListener('click', () => this.openWallRack(Number(btn.dataset.switchRack), highlightId));
    });

    document.getElementById('btn-take-rack')?.addEventListener('click', () => {
      if (gameState.removeFromRack(rackIndex)) {
        sound.playCoins();
        this.world.refreshWallRack(rackIndex);
        this.openWallRack(rackIndex);
      }
    });

    this.genericBody.querySelectorAll('[data-mount-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (gameState.mountToRack(rackIndex, btn.dataset.mountId)) {
          sound.playAnvilHammer(2);
          this.world.refreshWallRack(rackIndex);
          this.controller.refreshViewmodel();
          this.openWallRack(rackIndex);
        }
      });
    });
  }

  // ============ THANG MÁY HẦM MỎ & BẢN ĐỒ MINIMAP ============
  openMineGate(previewTier = null) {
    if (this.isElevatorTraveling) return;
    this.controller.setModalOpen(true);
    this.activeModalName = 'mine_gate';
    this.genericTitle.textContent = '🛗 Thang Máy Hầm Mỏ & Bản Đồ 5 Tầng';
    this.genericModal.classList.remove('hidden');

    const st = gameState.state;
    const currentFloor = this.world.inMine ? this.world.activeTier : 0;
    const viewTier = previewTier || (this.world.inMine ? this.world.activeTier : st.activeMineTier || 1);
    const preview = this.world.getTierCavePreview(viewTier);

    const openCellCount = preview.caveData.floorMask.reduce((acc, v) => acc + (v === 1 ? 1 : 0), 0);
    const exploredArr = st.exploredMap?.[viewTier] || [];
    const exploredOpenCount = exploredArr.filter((k) => {
      const [ix, iz] = k.split(',').map(Number);
      return preview.caveData.floorMask[iz * preview.caveData.nx + ix] === 1;
    }).length;
    const exploredPct = openCellCount > 0 ? Math.min(100, Math.round((exploredOpenCount / openCellCount) * 100)) : 0;
    const aliveRocks = preview.rocks.filter((r) => r.alive).length;

    this.genericBody.innerHTML = `
      <div class="elevator-grid">
        <div class="cards-list">
          ${
            this.world.inMine
              ? `<div class="item-row active-row" style="border-color:#F59E0B">
                  <div>
                    <strong style="color:#FBBF24">🔥 Xưởng Rèn Mặt Đất</strong>
                    <div class="muted-text">Quay về Lò Rèn để nấu quặng, bán đồ trả nợ & nạp đầy Oxy.</div>
                  </div>
                  <button class="small-btn amber" id="btn-elev-workshop">⬆️ Về Lò Rèn (5s)</button>
                </div>`
              : ''
          }
          ${MINE_TIERS.map((t) => {
            const unlocked = t.tier <= st.unlockedMineTier;
            const isHere = this.world.inMine && t.tier === currentFloor;
            const canUnlock = t.tier === st.unlockedMineTier + 1 && st.gold >= t.unlockCost;
            return `
              <div class="item-row ${viewTier === t.tier ? 'active-row' : ''}">
                <div>
                  <strong style="color:${t.crystalColor}">${t.name}</strong>
                  <div class="muted-text">${t.subtitle} • Máu đá: ${t.rockHp}</div>
                  <div class="muted-text">Hiếm ${t.rarityWeights.rare}% | Thần thoại ${t.rarityWeights.mythic}%</div>
                </div>
                <div class="row-actions">
                  <button class="small-btn" data-preview-tier="${t.tier}">🗺️ Bản Đồ</button>
                  ${
                    isHere
                      ? '<span class="lv-badge">ĐANG Ở ĐÂY</span>'
                      : unlocked
                      ? `<button class="small-btn green" data-select-tier="${t.tier}">${
                          this.world.inMine ? `Chuyển Tầng ${t.tier}` : `Xuống Tầng ${t.tier}`
                        } (5s)</button>`
                      : `<button class="small-btn ${canUnlock ? 'amber' : ''}" data-unlock-tier="${t.tier}" ${
                          t.tier > st.unlockedMineTier + 1 ? 'disabled' : ''
                        }>Mở Khóa (${t.unlockCost.toLocaleString()} G)</button>`
                  }
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="minimap-panel">
          <strong style="color:#7DD3FC">🗺️ Bản Đồ Tầng ${viewTier} • 120×120 (Seed #${st.worldSeed})</strong>
          <canvas id="elevator-minimap" width="240" height="240" class="minimap-canvas"></canvas>
          <div class="muted-text" style="text-align:center">
            Khám phá: <strong>${exploredPct}%</strong> • Ổ quặng: <strong>${aliveRocks}/${preview.rocks.length}</strong> (hồi 120s)
          </div>
          <div class="muted-text" style="text-align:center">
            Hốc Tím: <strong>${preview.caveData.geodes.length}</strong> • Rương Di Tích: <strong>${preview.caveData.chests.length}</strong>
          </div>
          <div class="minimap-legend">
            <span>🟦 Thang máy</span>
            <span>🟨 Bạn</span>
            <span>🟩 Quặng</span>
            <span>🟪 Hốc Tím</span>
            <span>🟨 Rương</span>
            <span>🩵 Gậy sáng</span>
            ${viewTier === 5 ? '<span>🟧 Lava</span>' : ''}
          </div>
        </div>
      </div>
    `;

    const minimapCanvas = document.getElementById('elevator-minimap');
    renderCaveMinimap(
      minimapCanvas,
      preview.caveData,
      exploredArr,
      this.world.inMine && currentFloor === viewTier ? this.controller.position : null,
      preview.glowsticks,
      preview.rocks
    );

    document.getElementById('btn-elev-workshop')?.addEventListener('click', () => {
      this.startElevatorTravel('workshop');
    });

    this.genericBody.querySelectorAll('[data-preview-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openMineGate(Number(btn.dataset.previewTier));
      });
    });

    this.genericBody.querySelectorAll('[data-select-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = Number(btn.dataset.selectTier);
        if (gameState.setActiveMineTier(tier)) {
          this.startElevatorTravel(tier);
        }
      });
    });

    this.genericBody.querySelectorAll('[data-unlock-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = Number(btn.dataset.unlockTier);
        const res = gameState.unlockMineTier(tier);
        if (res.ok) {
          sound.playEnhanceSuccess(3);
          this.showToast(`🎉 Đã mở khóa Tầng ${tier}! Bấm Xuống Tầng để đi xuống!`, '#34D399');
          this.openMineGate(tier);
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });
    });
  }

  startElevatorTravel(destination) {
    if (this.isElevatorTraveling) return;
    this.isElevatorTraveling = true;
    clearInterval(this.elevatorTransitInterval);

    const isToWorkshop = destination === 'workshop';
    const targetTier = isToWorkshop ? 0 : Number(destination);
    const currentFloor = this.world.inMine ? this.world.activeTier : 0;
    const travelDir = isToWorkshop || targetTier < currentFloor ? 1 : -1;

    this.closeAllModals(true);
    this.controller.setElevatorRiding(true);
    this.world.setElevatorDoors(0, 0);
    this.world.setElevatorTravel(travelDir);
    sound.playElevatorDoor(true);

    // Keep player inside cabin gently without locking look or walking
    this.controller.position.x = Math.max(-1.08, Math.min(1.08, this.controller.position.x));
    this.controller.position.z = Math.max(16.82, Math.min(18.92, this.controller.position.z));

    if (this.elevOverlay) this.elevOverlay.classList.remove('hidden');
    if (this.elevTitle) {
      this.elevTitle.textContent = isToWorkshop
        ? '🛗 THANG MÁY ĐANG ĐI LÊN XƯỞNG RÈN...'
        : `🛗 THANG MÁY ĐANG XUỐNG TẦNG ${targetTier}...`;
    }
    if (this.elevBar) this.elevBar.style.width = '0%';

    const totalMs = 5000;
    const started = performance.now();
    this.elevatorTransitInterval = setInterval(() => {
      const elapsedMs = performance.now() - started;
      const pct = Math.min(100, (elapsedMs / totalMs) * 100);
      const remSec = Math.max(0, (totalMs - elapsedMs) / 1000);

      if (this.elevBar) this.elevBar.style.width = `${pct.toFixed(1)}%`;
      if (this.elevSub) {
        const depthM = isToWorkshop
          ? Math.round(currentFloor * 60 * (1 - pct / 100))
          : Math.round((currentFloor + (targetTier - currentFloor) * (pct / 100)) * 60);
        this.elevSub.textContent = `Độ sâu: -${depthM}m • Còn ${remSec.toFixed(1)}s (Tự do đi lại & nhìn quanh)`;
      }

      if (elapsedMs >= totalMs) {
        clearInterval(this.elevatorTransitInterval);
        this.elevatorTransitInterval = null;
        this.world.setElevatorTravel(0);
        if (this.elevOverlay) this.elevOverlay.classList.add('hidden');

        if (isToWorkshop) {
          this.world.exitToWorkshop();
          gameState.clearSessionMined();
          this.controller.refillOxygen();
          this.controller.position.x = Math.max(-1.08, Math.min(1.08, this.controller.position.x));
          this.controller.position.z = Math.max(16.82, Math.min(18.92, this.controller.position.z));
          this.controller.refreshLeftHandViewmodel();
          this.world.refreshElevatorConsole();
          sound.playElevatorArrive();
          sound.playElevatorDoor(false);
          this.showToast('🔥 Đã lên tới Xưởng Rèn! Bình Oxy đã nạp đầy.', '#34D399');
        } else {
          this.world.enterMineTier(targetTier);
          this.controller.position.x = Math.max(-1.08, Math.min(1.08, this.controller.position.x));
          this.controller.position.z = Math.max(16.82, Math.min(18.92, this.controller.position.z));
          if (targetTier === 1) this.controller.refillOxygen();

          const ex = gameState.state.exploration;
          if (ex.hasLantern) {
            ex.leftHandItem = 'lantern';
            gameState.save();
          }
          this.controller.refreshLeftHandViewmodel();
          this.world.refreshElevatorConsole();
          sound.playElevatorArrive();
          sound.playElevatorDoor(false);
          this.onMineTierChanged?.(targetTier);
        }

        this.isElevatorTraveling = false;
        this.controller.setElevatorRiding(false);
        this.refreshHUD();
      }
    }, 50);
  }

  // ============ TÚI ĐỒ & KHO QUẶNG (BALO 3 TAB + CẦM TAY / THẢ) ============
  openInventory(tab = 'ores') {
    this.closeAllModals();
    this.controller.setModalOpen(true);
    this.activeModalName = 'inventory';
    this.genericTitle.textContent = '🎒 Balo & Túi Đồ Thợ Rèn';
    this.genericModal.classList.remove('hidden');

    const st = gameState.state;
    const ex = st.exploration || {};
    this.genericBody.innerHTML = `
      <div class="rack-tabs">
        <button class="tab-pill ${tab === 'ores' ? 'active' : ''}" id="tab-ores">🪨 Quặng (21 loại)</button>
        <button class="tab-pill ${tab === 'gear' ? 'active' : ''}" id="tab-gear">⚔️ Vũ Khí & Giáp (${st.inventory.length})</button>
        <button class="tab-pill ${tab === 'explore' ? 'active' : ''}" id="tab-explore">🧭 Đồ Thám Hiểm</button>
      </div>
      <div id="inv-tab-content"></div>
    `;

    const content = document.getElementById('inv-tab-content');
    if (tab === 'ores') {
      content.innerHTML = `
        <div class="ore-bag-grid">
          ${ORES.map((o) => {
            const count = st.ores[o.id] || 0;
            const r = RARITIES[o.rarity];
            const isHoldingThis = st.heldTool === 'ore' && st.heldOreId === o.id;
            return `
              <div class="ore-bag-card ${count === 0 ? 'empty' : ''}" style="border-color:${r.border}">
                <div class="ore-head">
                  <span class="dot" style="background:${o.color}"></span>
                  <strong style="color:${r.color}">${o.name}</strong>
                </div>
                <div class="muted-text">${r.label} • x${count}</div>
                ${
                  count > 0
                    ? `<button class="small-btn ${isHoldingThis ? 'cyan' : 'green'}" style="margin-top:5px;width:100%" data-hold-ore="${o.id}">${
                        isHoldingThis ? '✓ Đang Cầm' : '✋ Cầm Tay'
                      }</button>`
                    : ''
                }
              </div>
            `;
          }).join('')}
        </div>
      `;

      content.querySelectorAll('[data-hold-ore]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = gameState.equipOreFromBag(btn.dataset.holdOre);
          if (res.ok) {
            sound.playItemPickup();
            this.controller.refreshViewmodel();
            this.refreshHUD();
            this.closeAllModals();
            this.showToast(`✋ Đang cầm ${res.ore.name}! ([X / Ném] để thả hoặc [Balo] để cất)`, '#34D399');
          } else {
            this.showToast(res.reason, '#F87171');
          }
        });
      });
    } else if (tab === 'explore') {
      const holdCons = st.heldTool === 'consumable' ? st.heldConsumableId : null;
      content.innerHTML = `
        <div class="cards-list" style="margin-top:8px">
          <div class="item-row">
            <div>
              <strong>🏮 Đèn Dầu Thám Hiểm</strong>
              <div class="muted-text">${ex.hasLantern ? `Nhiên liệu: ${formatMmSs(ex.lanternFuelSec)} / 05:00` : 'Chưa mua (Gặp Ông Chủ Nợ -> Đồ Thám Hiểm)'}</div>
            </div>
            <div class="row-actions">
              ${
                ex.hasLantern
                  ? `<button class="small-btn ${holdCons === 'lantern' ? 'cyan' : 'green'}" data-hold-cons="lantern">${
                      holdCons === 'lantern' ? '✓ Đang Cầm' : '✋ Cầm Tay Phải'
                    }</button>`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>🪄 Gậy Phát Sáng (Glowstick)</strong>
              <div class="muted-text">Trong balo: <strong>x${ex.glowsticks || 0} gậy</strong> • Cắm vách hoặc ném để chiếu sáng lâu dài.</div>
            </div>
            <div class="row-actions">
              ${
                (ex.glowsticks || 0) > 0
                  ? `<button class="small-btn ${holdCons === 'glowstick' ? 'cyan' : 'green'}" data-hold-cons="glowstick">${
                      holdCons === 'glowstick' ? '✓ Đang Cầm' : '✋ Cầm Tay Phải'
                    }</button>`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>🛢️ Chai Dầu Lửa Dự Phòng</strong>
              <div class="muted-text">Trong balo: <strong>x${ex.oilBottles || 0} chai</strong> • Dùng để châm +3 phút cho Đèn Dầu hoặc ném ra đất.</div>
            </div>
            <div class="row-actions">
              ${
                (ex.oilBottles || 0) > 0
                  ? `<button class="small-btn ${holdCons === 'oil_bottle' ? 'cyan' : 'green'}" data-hold-cons="oil_bottle">${
                      holdCons === 'oil_bottle' ? '✓ Đang Cầm' : '✋ Cầm Tay'
                    }</button>
                    ${ex.hasLantern ? `<button class="small-btn amber" id="btn-bag-use-oil">⛽ Đổ Vào Đèn</button>` : ''}`
                  : ''
              }
            </div>
          </div>
        </div>
      `;

      content.querySelectorAll('[data-hold-cons]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = gameState.equipConsumableFromBag(btn.dataset.holdCons);
          if (res.ok) {
            sound.playItemPickup();
            this.controller.refreshViewmodel();
            this.refreshHUD();
            this.closeAllModals();
            this.showToast(`✋ Đang cầm ${res.label} trên tay phải!`, '#34D399');
          } else {
            this.showToast(res.reason, '#F87171');
          }
        });
      });

      document.getElementById('btn-bag-use-oil')?.addEventListener('click', () => {
        const res = gameState.useOilBottle(false);
        if (res.ok) {
          sound.playLanternClick();
          this.controller.refreshLeftHandViewmodel();
          this.refreshHUD();
          this.showToast(`🛢️ Đã đổ dầu! Đèn còn ${formatMmSs(res.fuel)}`, '#34D399');
          this.openInventory('explore');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });
    } else {
      content.innerHTML =
        st.inventory.length === 0
          ? '<p class="muted-text">Chưa có món đồ nào. Hãy rèn tại Lò Rèn!</p>'
          : `<div class="cards-list">
              ${st.inventory
                .map((it) => {
                  const plus = it.enhanceLevel > 0 ? `+${it.enhanceLevel}` : '';
                  const equipped = st.heldTool === 'weapon' && st.equippedItemId === it.id;
                  return `
                    <div class="item-row">
                      <div>
                        <strong>${it.name} ${plus}</strong>
                        <div class="muted-text">Hoàn hảo: ${it.perfection}% • ${it.category === 'weapon' ? 'Công' : 'Thủ'}: ${it.currentStat} • Giá: ${it.sellValue.toLocaleString()} G</div>
                      </div>
                      <div class="row-actions">
                        ${
                          !it.isScrap
                            ? `<button class="small-btn ${equipped ? 'cyan' : 'green'}" data-eq="${it.id}">${
                                equipped ? '✓ Đang Cầm' : '✋ Cầm Tay'
                              }</button>`
                            : ''
                        }
                        ${
                          !it.isScrap && it.enhanceLevel < 10
                            ? `<button class="small-btn purple" data-enh="${it.id}">Cường Hóa</button>`
                            : ''
                        }
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>`;

      content.querySelectorAll('[data-eq]').forEach((btn) => {
        btn.addEventListener('click', () => {
          gameState.equipItem(btn.dataset.eq);
          sound.playItemPickup();
          this.controller.refreshViewmodel();
          this.refreshHUD();
          this.closeAllModals();
          this.showToast('⚔️ Đã cầm trang bị lên tay! ([X / Ném] để thả)', '#38BDF8');
        });
      });

      content.querySelectorAll('[data-enh]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.enh;
          this.closeAllModals();
          this.controller.setModalOpen(true);
          this.forgeUI.openEnhance(id);
        });
      });
    }

    document.getElementById('tab-ores')?.addEventListener('click', () => this.openInventory('ores'));
    document.getElementById('tab-gear')?.addEventListener('click', () => this.openInventory('gear'));
    document.getElementById('tab-explore')?.addEventListener('click', () => this.openInventory('explore'));
  }
}
