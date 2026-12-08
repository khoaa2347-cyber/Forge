import { sound } from './audio.js';
import {
  EXPLORATION_SHOP,
  MINE_TIERS,
  ORES,
  ORE_MAP,
  RARITIES,
  SPECIAL_TIERS,
  SPECIAL_TIER_MAP,
  UPGRADE_DEFS,
  getTierConfig,
} from './data.js';
import { hydrateSvgSlots, svgIcon } from './icons.js';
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

    // Survival, Vitals & Left-Hand HUD elements
    this.vitalsGauge = document.getElementById('vitals-gauge');
    this.hpArcFill = document.getElementById('hp-arc-fill');
    this.staminaArcFill = document.getElementById('stamina-arc-fill');
    this.vitalsHpNum = document.getElementById('vitals-hp-num');
    this._lastVitalsKey = '';

    this.survivalHud = document.getElementById('survival-hud');
    this.oxyPill = document.getElementById('oxy-pill');
    this.oxyBarFill = document.getElementById('oxy-bar-fill');
    this.oxyText = document.getElementById('oxy-text');
    this.lanternPill = document.getElementById('lantern-pill');
    this.lanternBarFill = document.getElementById('lantern-bar-fill');
    this.lanternText = document.getElementById('lantern-text');
    this.flashlightPill = document.getElementById('flashlight-pill');
    this.flashlightBarFill = document.getElementById('flashlight-bar-fill');
    this.flashlightText = document.getElementById('flashlight-text');
    this.compassPill = document.getElementById('compass-pill');
    this.compassText = document.getElementById('compass-text');

    // Mobile action pad, 4-slot hotbar & top bag button
    this.hotbarEl = document.getElementById('hotbar');
    this.hotbarSlots = Array.from(document.querySelectorAll('#hotbar .hotbar-slot'));
    this.swapLeftBtn = document.getElementById('btn-swap-left');
    this.useItemBtn = document.getElementById('btn-use-item');
    this.useItemLabel = document.getElementById('use-btn-label');
    this.throwBtn = document.getElementById('btn-throw-item');
    this.stowBagBtn = document.getElementById('btn-stow-bag');
    this.bandageBtn = document.getElementById('btn-bandage');
    this.bandageCountEl = document.getElementById('bandage-count');
    this.mineBtn = document.getElementById('btn-mine');
    this.bagBtn = document.getElementById('btn-open-bag');
    this.bagBtnLabel = document.getElementById('bag-btn-label');
    this.sprintBtn = document.getElementById('btn-sprint');
    this.sprintIcon = document.getElementById('sprint-icon');
    this.sprintLabel = document.getElementById('sprint-label');
    this.crouchBtn = document.getElementById('btn-crouch');
    this.crouchLabel = document.getElementById('crouch-label');
    this.jumpBtn = document.getElementById('btn-jump');
    this.burnHudPill = document.getElementById('burn-hud-pill');
    this.burnHudText = document.getElementById('burn-hud-text');
    this.deathOverlay = document.getElementById('death-screen-overlay');
    this.deathCauseSub = document.getElementById('death-cause-sub');
    this.deathRespawnBtn = document.getElementById('btn-death-respawn');
    this.deathExitBtn = document.getElementById('btn-death-exit');

    // 5-second Elevator Transit overlay
    this.elevOverlay = document.getElementById('elevator-ride-overlay');
    this.elevTitle = document.getElementById('elev-ride-title');
    this.elevSub = document.getElementById('elev-ride-sub');
    this.elevBar = document.getElementById('elev-ride-bar');
    this.elevatorTransitInterval = null;
    this.isElevatorTraveling = false;

    // 8-second Medkit cast HUD
    this.medkitCastHud = document.getElementById('medkit-cast-hud');
    this.medkitCastStage = document.getElementById('medkit-cast-stage');
    this.medkitCastTimer = document.getElementById('medkit-cast-timer');
    this.medkitCastBar = document.getElementById('medkit-cast-bar');
    this.cancelMedkitBtn = document.getElementById('btn-cancel-medkit');

    this.crosshair = document.getElementById('crosshair');
    this.targetBox = document.getElementById('target-hud');
    this.targetTitle = document.getElementById('target-title');
    this.targetHpWrap = document.getElementById('target-hp-wrap');
    this.targetHpFill = document.getElementById('target-hp-fill');
    this.targetHint = document.getElementById('target-hint');
    this.interactBtn = document.getElementById('btn-interact');
    this.floatContainer = document.getElementById('floating-popups');
    this.toastEl = document.getElementById('toast-banner');
    this.dangerVignette = document.getElementById('danger-vignette');
    this.dangerAlertBanner = document.getElementById('danger-alert-banner');
    this.dangerAlertText = document.getElementById('danger-alert-text');

    this.confirmModal = document.getElementById('confirm-modal');
    this.confirmTitle = document.getElementById('confirm-modal-title');
    this.confirmBody = document.getElementById('confirm-modal-body');
    this.confirmOkBtn = document.getElementById('btn-confirm-ok');
    this.confirmCancelBtn = document.getElementById('btn-confirm-cancel');

    this.genericModal = document.getElementById('generic-modal');
    this.genericTitle = document.getElementById('generic-modal-title');
    this.genericBody = document.getElementById('generic-modal-body');

    this.settingsModal = document.getElementById('settings-modal');
    this.timePill = document.getElementById('hud-time-pill');
    this.timeIcon = document.getElementById('hud-time-icon');
    this.dayText = document.getElementById('hud-day-text');
    this.clockText = document.getElementById('hud-clock-text');
    this.deadlineText = document.getElementById('hud-deadline-text');
    this.dizzyOverlay = document.getElementById('dizzy-overlay');
    this.dizzyTimerText = document.getElementById('dizzy-timer-text');
    this.sleepOverlay = document.getElementById('sleep-fade-overlay');
    this.sleepMsg = document.getElementById('sleep-fade-msg');
    this.bankruptOverlay = document.getElementById('bankrupt-gameover-overlay');
    this.bankruptDetail = document.getElementById('bankrupt-detail');
    this.bankruptStats = document.getElementById('bankrupt-stats');
    this.bankruptNewBtn = document.getElementById('btn-bankrupt-newgame');
    this.bankruptMenuBtn = document.getElementById('btn-bankrupt-menu');

    this.menuController = null;
    this.activeModalName = null;
    this.isSleeping = false;
    this._lastTimeHudKey = '';
    this._lastTimeIsNight = null;
    this.toastTimer = null;
    this.dangerTimer = null;
    this.lastDangerSoundMs = 0;

    // Test Mode floating panel
    this.testPanelFab = document.getElementById('btn-test-panel');
    this.testPanelDrawer = document.getElementById('test-panel-drawer');
    this.testPanelCloseBtn = document.getElementById('btn-close-test-panel');
    this.testPanelTabs = Array.from(document.querySelectorAll('#test-panel-tabs .test-tab'));
    this.testPanelBody = document.getElementById('test-panel-body');
    this.activeTestTab = 'teleport';

    hydrateSvgSlots(document);
    this._bindButtons();
    this._bindTestPanel();
    this.refreshHUD();
    this.updateTimeHUD();
    this.syncTestModeUI();
    gameState.subscribe(() => {
      this.refreshHUD();
      if (this.testPanelDrawer && !this.testPanelDrawer.classList.contains('hidden')) {
        this.renderTestPanelTab(this.activeTestTab);
      }
    });
  }

  setMenuController(mc) {
    this.menuController = mc;
  }

  syncSprintButton(isSprinting) {
    const running = Boolean(isSprinting);
    if (this.sprintBtn) {
      this.sprintBtn.classList.toggle('active', running);
    }
    if (this.sprintIcon) {
      this.sprintIcon.classList.toggle('icon-run', running);
      this.sprintIcon.classList.toggle('icon-walk', !running);
    }
    if (this.sprintLabel) {
      this.sprintLabel.textContent = running ? 'Chạy' : 'Đi Bộ';
    }
  }

  syncCrouchButton(isCrouching) {
    const crouching = Boolean(isCrouching);
    if (this.crouchBtn) {
      this.crouchBtn.classList.toggle('active', crouching);
    }
    if (this.crouchLabel) {
      this.crouchLabel.textContent = crouching ? 'Đứng' : 'Ngồi';
    }
  }

  updateBurnHUD(burnSec) {
    const rem = Math.max(0, Number(burnSec) || 0);
    if (this.burnHudPill) {
      this.burnHudPill.classList.toggle('hidden', rem <= 0.05);
    }
    if (this.burnHudText && rem > 0.05) {
      this.burnHudText.textContent = `CHÁY ${rem.toFixed(1)}s`;
    }
    if (this.survivalHud && rem > 0.05) {
      this.survivalHud.classList.remove('hidden');
    }
    this._syncBandageButton();
  }

  _syncBandageButton() {
    if (!this.bandageBtn) return;
    const count = gameState.state?.exploration?.bandages || 0;
    const hp = this.controller?.hp ?? gameState.state?.hp ?? 100;
    const maxHp = this.controller?.maxHp ?? 100;
    const burning = (this.controller?.burnRemaining || 0) > 0.05;
    const injured = hp < maxHp - 0.05;
    const show = count >= 1 && (injured || burning);
    this.bandageBtn.classList.toggle('ctx-hidden', !show);
    if (this.bandageCountEl) {
      this.bandageCountEl.textContent = String(count);
    }
  }

  showDeathOverlay(cause = 'burn') {
    this.closeAllModals(true);
    this.testPanelDrawer?.classList.add('hidden');
    this.toastEl?.classList.add('hidden');
    this.dangerAlertBanner?.classList.add('hidden');
    this.dangerVignette?.classList.add('hidden');
    if (!this.deathOverlay) return;
    if (this.deathCauseSub) {
      if (cause === 'oxygen') {
        this.deathCauseSub.textContent = 'Bóng tối hầm sâu và cơn ngạt thở đã cướp đi sinh mạng của bạn.';
      } else if (cause === 'icicle') {
        this.deathCauseSub.textContent = 'Nhũ băng tan rơi từ trần hang đã giáng trúng đầu bạn.';
      } else if (cause === 'screamer') {
        this.deathCauseSub.textContent = 'Kẻ Hét đã phát hiện và kết liễu bạn trong hầm mỏ tăm tối.';
      } else {
        this.deathCauseSub.textContent = 'Ngọn lửa dung nham thiêu rụi sinh mạng thợ rèn của bạn.';
      }
    }
    this.deathOverlay.classList.remove('hidden');
    requestAnimationFrame(() => {
      this.deathOverlay?.classList.add('visible');
    });
  }

  hideDeathOverlay() {
    if (!this.deathOverlay) return;
    this.deathOverlay.classList.remove('visible');
    this.deathOverlay.classList.add('hidden');
  }

  showBankruptGameOver() {
    this.closeAllModals(true);
    this.hideDeathOverlay();
    this.updateDizzyHUD(0);
    if (!this.bankruptOverlay) return;
    const st = gameState.state;
    const ms = gameState.getCurrentDebtMilestone();
    if (this.bankruptDetail) {
      this.bankruptDetail.textContent = `Bạn đã bước sang Ngày ${st.dayNumber} (vượt quá Hạn Ngày ${st.debtDeadlineDay}) khi vẫn còn nợ ${st.debtRemaining.toLocaleString()} G cho ${ms.title}. Ông Chủ Nợ đã niêm phong Xưởng Rèn!`;
    }
    if (this.bankruptStats) {
      this.bankruptStats.textContent = `Ngày trụ được: ${st.dayNumber} • Đã trả tổng: ${st.totalDebtPaid.toLocaleString()} G • Đồ đã rèn: ${st.lifetimeStats?.itemsForged || 0}`;
    }
    this.bankruptOverlay.classList.remove('hidden');
    this.controller.setModalOpen(true);
    sound.playHorrorStinger?.();
  }

  hideBankruptGameOver() {
    if (!this.bankruptOverlay) return;
    this.bankruptOverlay.classList.add('hidden');
    this.controller.setModalOpen(false);
  }

  updateTimeHUD() {
    if (!this.timePill) return;
    const info = gameState.getTimePhaseInfo();
    const debtRem = gameState.state.debtRemaining || 0;
    const isUrgent = debtRem > 0 && info.dayNumber >= info.debtDeadlineDay;
    const key = `${info.dayNumber}|${info.isNight ? 1 : 0}|${info.clockText}|${info.countdownText}|${info.debtDeadlineDay}|${isUrgent ? 1 : 0}|${info.specialOpen ? 1 : 0}|${debtRem > 0 ? 1 : 0}`;
    if (key === this._lastTimeHudKey) return;
    this._lastTimeHudKey = key;

    if (this._lastTimeIsNight !== info.isNight) {
      this._lastTimeIsNight = info.isNight;
      if (this.timeIcon) {
        this.timeIcon.innerHTML = svgIcon(info.isNight ? 'moon' : 'sun');
      }
      this.timePill.classList.toggle('is-night', info.isNight);
    }
    this.timePill.classList.toggle('urgent', isUrgent);
    this.timePill.classList.toggle('special-open', Boolean(info.specialOpen));

    if (this.dayText) {
      this.dayText.textContent = info.specialOpen ? `N${info.dayNumber}(ĐB)` : `N${info.dayNumber}`;
    }
    if (this.clockText) {
      this.clockText.textContent = `${info.clockText} (${info.countdownText})`;
    }
    if (this.deadlineText) {
      this.deadlineText.textContent = debtRem > 0 ? `Hạn N${info.debtDeadlineDay}` : 'Đủ nợ';
    }
  }

  updateDizzyHUD(remSec) {
    if (!this.dizzyOverlay) return;
    const rem = Math.max(0, Number(remSec) || 0);
    if (rem <= 0.05) {
      this.dizzyOverlay.classList.add('hidden');
      return;
    }
    this.dizzyOverlay.classList.remove('hidden');
    if (this.dizzyTimerText) {
      this.dizzyTimerText.textContent = `CHÓNG MẶT ${rem.toFixed(1)}s`;
    }
  }

  handleDayRolloverEffects(ev) {
    if (!ev) return;
    this.world.applyTimeOfDayLighting(gameState.isNight());
    this.world.refreshElevatorConsole(this.controller.position);
    this.world.refreshDebtSign();

    if (
      this.world.inMine &&
      typeof this.world.activeTier === 'string' &&
      !gameState.isSpecialTierOpenToday() &&
      !gameState.isTestMode
    ) {
      this.world.exitToWorkshop();
      this.controller.refillOxygen();
      this.controller.position.set(0, 1.65, 3.6);
      this.controller.yaw = 0;
      this.controller.refreshLeftHandViewmodel();
      this.world.refreshElevatorConsole(this.controller.position);
      this.showToast(`${svgIcon('elevator')} Hết ngày đặc biệt! Thang máy đã tự động đưa bạn về Xưởng Rèn.`, '#F59E0B');
    }

    this.refreshHUD();
    this.updateTimeHUD();

    if (ev.gameOver) {
      this.showBankruptGameOver();
      return;
    }
    if (ev.debtExtended) {
      this.triggerDangerAlert(
        `QUÁ HẠN NỢ! Đã trả >= 50% — Ông Chủ Nợ gia hạn THÊM 1 NGÀY (Hạn mới: Ngày ${ev.newDeadlineDay})!`,
        'warn',
        3400
      );
      this.showToast(`${svgIcon('debt')} Cơ hội cuối! Hãy trả hết nợ trước hết Ngày ${ev.newDeadlineDay}!`, '#FBBF24');
    }
    if (ev.specialOpened) {
      this.showToast(
        `${svgIcon(ev.specialOpened.tier)} MỞ CỬA MIỄN PHÍ HÔM NAY: ${ev.specialOpened.name}!`,
        '#22D3EE'
      );
    } else if (ev.specialClosed) {
      this.showToast('Tầng Đặc Biệt đã khép lại khi sang ngày mới.', '#F59E0B');
    }
  }

  performBedSleep() {
    if (this.isSleeping || this.isElevatorTraveling || this.controller?.deadState?.active) return;
    this.closeAllModals(true);
    this.isSleeping = true;
    this.controller.setModalOpen(true);
    sound.playBedSleep?.();

    if (this.sleepMsg) {
      this.sleepMsg.textContent = 'Đang nghỉ ngơi trên Giường Thợ Rèn...';
    }
    if (this.sleepOverlay) {
      this.sleepOverlay.classList.remove('hidden');
      requestAnimationFrame(() => this.sleepOverlay?.classList.add('visible'));
    }

    setTimeout(() => {
      const res = gameState.sleepInBed();
      if (res.ok) {
        this.controller.resetVitals(res.newHp);
        if (this.sleepMsg) {
          this.sleepMsg.textContent = `Bình minh Ngày ${gameState.state.dayNumber} • 06:00 sáng${res.healed > 0 ? ` (+${res.healed} HP)` : ''}`;
        }
      }

      setTimeout(() => {
        if (this.sleepOverlay) {
          this.sleepOverlay.classList.remove('visible');
        }
        setTimeout(() => {
          this.sleepOverlay?.classList.add('hidden');
          this.isSleeping = false;
          this.controller.setModalOpen(false);
          if (res.ok) {
            this.handleDayRolloverEffects(res);
            if (!res.gameOver && !res.debtExtended && !res.specialOpened) {
              this.showToast(
                `${svgIcon('sun')} Chào buổi sáng Ngày ${gameState.state.dayNumber}! ${res.healed > 0 ? `Hồi +${res.healed} HP!` : 'Tràn đầy sinh lực!'}`,
                '#34D399'
              );
            }
          }
        }, 420);
      }, 520);
    }, 480);
  }

  resetWorldAfterDataChange(isFullReset = false) {
    if (this.world.inMine) {
      this.world.exitToWorkshop();
      this.controller.position.set(0, 1.65, 3.6);
      this.controller.yaw = 0;
    }
    if (isFullReset) {
      gameState.resetAll();
    }
    this.hideBankruptGameOver();
    this.hideDeathOverlay();
    this.updateDizzyHUD(0);
    this.world.resetForNewSeed();
    this.world.refreshDebtSign();
    this.world.refreshAllWallRacks();
    this.world.applyMineTierVisuals(1);
    this.world.applyTimeOfDayLighting(gameState.isNight());
    this.controller.resetVitals(isFullReset ? 100 : null);
    this.controller.refreshViewmodel();
    this.controller.refreshLeftHandViewmodel();
    this.onFovChange?.(gameState.state.settings.fov);
    this.refreshHUD();
    this.updateTimeHUD();
  }

  _bindActionTap(el, handler) {
    if (!el) return;
    el.addEventListener(
      'touchstart',
      (e) => {
        if (this.menuController?.isEditingHud) return;
        e.preventDefault();
        e.stopPropagation();
        el.dataset.lastTouchMs = String(performance.now());
        el.classList.add('pressed');
        handler(e);
      },
      { passive: false }
    );
    const release = () => el.classList.remove('pressed');
    el.addEventListener('touchend', release, { passive: true });
    el.addEventListener('touchcancel', release, { passive: true });
    el.addEventListener('mousedown', () => el.classList.add('pressed'));
    el.addEventListener('mouseup', release);
    el.addEventListener('mouseleave', release);
    el.addEventListener('click', (e) => {
      if (this.menuController?.isEditingHud) return;
      const last = Number(el.dataset.lastTouchMs || 0);
      if (performance.now() - last < 450) {
        e.preventDefault();
        return;
      }
      handler(e);
    });
  }

  _bindButtons() {
    this._bindActionTap(this.bagBtn, () => {
      this.openInventory();
    });
    this._bindActionTap(this.stowBagBtn, () => {
      if (gameState.isHoldingStowableItem()) {
        const res = gameState.storeHeldToBag();
        if (res.ok) {
          sound.playItemStow();
          this.controller.refreshViewmodel();
          this.controller.refreshLeftHandViewmodel();
          this.refreshHUD();
          this.showToast(`${svgIcon('bag')} Đã cất ${res.label} vào Balo!`, '#34D399');
        }
      }
    });
    this._bindActionTap(this.bandageBtn, () => {
      this.controller.startBandageUse();
    });
    this._bindActionTap(document.getElementById('btn-open-settings'), () => {
      this.openSettings();
    });
    document.getElementById('hud-mp-badge')?.addEventListener('click', () => {
      this.openMultiplayerInGame();
    });
    document.getElementById('btn-close-generic')?.addEventListener('click', () => this.closeAllModals());
    document.getElementById('btn-close-forge')?.addEventListener('click', () => this.forgeUI.closeForge());
    document.getElementById('btn-close-enhance')?.addEventListener('click', () => this.forgeUI.closeEnhance());
    document.getElementById('btn-close-settings')?.addEventListener('click', () => this.closeAllModals());

    this._bindActionTap(this.mineBtn, () => {
      this.controller.triggerPrimaryAction();
    });

    this._bindActionTap(this.sprintBtn, () => {
      this.controller.setSprinting(!this.controller.sprinting);
      sound.playUiSelect();
    });

    this._bindActionTap(this.crouchBtn, () => {
      this.controller.toggleCrouch();
      sound.playUiSelect();
    });

    this._bindActionTap(this.jumpBtn, () => {
      this.controller.triggerJump();
    });

    this.deathRespawnBtn?.addEventListener('click', () => {
      sound.playUiSelect();
      const penalty = gameState.applyDeathOrePenalty(0.5);
      this.world.exitToWorkshop();
      this.controller.respawnFromDeath();
      this.hideDeathOverlay();
      this.world.refreshDebtSign();
      this.refreshHUD();
      const lostMsg = penalty.totalLost > 0 ? ` (Mất ${penalty.totalLost} quặng thô trong Balo)` : '';
      this.showToast(`${svgIcon('flame')} Đã hồi sinh tại Xưởng Rèn!${lostMsg}`, '#FBBF24');
    });

    this.deathExitBtn?.addEventListener('click', () => {
      sound.playUiSelect();
      gameState.applyDeathOrePenalty(0.5);
      this.world.exitToWorkshop();
      this.controller.respawnFromDeath();
      this.hideDeathOverlay();
      this.refreshHUD();
      gameState.save();
      this.menuController?.openMainMenu();
      this.controller.setMainMenuActive(true);
    });

    this.bankruptNewBtn?.addEventListener('click', () => {
      sound.playUiSelect();
      this.resetWorldAfterDataChange(true);
      this.showToast(`${svgIcon('flame')} Bắt đầu lại hành trình Thợ Rèn mới!`, '#FBBF24');
    });

    this.bankruptMenuBtn?.addEventListener('click', () => {
      sound.playUiSelect();
      this.resetWorldAfterDataChange(true);
      this.menuController?.openMainMenu();
      this.controller.setMainMenuActive(true);
    });

    this._bindActionTap(this.interactBtn, () => {
      this.controller.triggerInteract();
    });

    this._bindActionTap(this.throwBtn, () => {
      this.controller.throwHeldItem();
    });

    this.hotbarSlots.forEach((slotBtn) => {
      this._bindActionTap(slotBtn, () => {
        const idx = Number(slotBtn.dataset.slot);
        this.controller.setFlashlightCrankHeld(false);
        this.controller.flashlightCrankTimer = 0;
        gameState.selectHotbarSlot(idx);
        this.controller.refreshViewmodel();
        this.controller.refreshLeftHandViewmodel();
        this.refreshHUD();
        sound.playUiSelect();
      });
    });

    this._bindActionTap(this.swapLeftBtn, () => {
      this.controller.swapLeftHand();
    });

    this._bindActionTap(this.flashlightPill, () => {
      this.controller.toggleFlashlightBeam();
    });

    this._bindActionTap(this.useItemBtn, () => {
      if (this.controller?.isFlashlightCrankPrimary?.()) {
        this.controller.setFlashlightCrankHeld(true);
      }
      this.controller.useActiveItem();
    });

    if (this.useItemBtn) {
      const startCrankHold = () => {
        if (this.menuController?.isEditingHud) return;
        if (this.controller?.isFlashlightCrankPrimary?.()) {
          this.controller.setFlashlightCrankHeld(true);
        }
      };
      const stopCrankHold = () => {
        this.controller?.setFlashlightCrankHeld(false);
      };
      this.useItemBtn.addEventListener('mousedown', startCrankHold);
      this.useItemBtn.addEventListener('touchend', stopCrankHold, { passive: true });
      this.useItemBtn.addEventListener('touchcancel', stopCrankHold, { passive: true });
      this.useItemBtn.addEventListener('mouseup', stopCrankHold);
      this.useItemBtn.addEventListener('mouseleave', stopCrankHold);
      window.addEventListener('blur', stopCrankHold);
    }

    this.cancelMedkitBtn?.addEventListener('click', () => {
      if (this.controller.bandageState?.active) {
        this.controller.cancelBandageUse(true);
      } else {
        this.controller.cancelMedkitUse(true);
      }
    });

    this.refreshTouchVisibility();
    this.syncSprintButton(this.controller.sprinting);
    this.syncCrouchButton(this.controller.isCrouching);
  }

  updateMedkitHUD(st) {
    if (!this.medkitCastHud) return;
    if (!st || !st.active) {
      this.medkitCastHud.classList.add('hidden');
      return;
    }
    this.medkitCastHud.classList.remove('hidden');
    if (this.medkitCastStage) {
      this.medkitCastStage.textContent = st.stageLabel || 'Đang dùng Bộ Sơ Cứu...';
    }
    const rem = Math.max(0, (st.duration || 8) - (st.elapsed || 0));
    if (this.medkitCastTimer) {
      this.medkitCastTimer.textContent = `${rem.toFixed(1)}s`;
    }
    if (this.medkitCastBar) {
      const pct = Math.max(0, Math.min(100, (st.ratio || 0) * 100));
      this.medkitCastBar.style.width = `${pct.toFixed(1)}%`;
    }
  }

  refreshTouchVisibility() {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const show = gameState.state.settings.alwaysShowTouch || isTouch;
    document.getElementById('touch-controls')?.classList.toggle('hidden', !show);
  }

  updateVitalsHUD(hp, maxHp = 100, stamina = 100, maxStamina = 100, staminaExhausted = false) {
    const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
    const staPct = Math.max(0, Math.min(100, (stamina / Math.max(1, maxStamina)) * 100));
    const hpRound = Math.ceil(hp);
    const key = `${Math.round(hpPct)}|${Math.round(staPct)}|${hpRound}|${staminaExhausted ? 1 : 0}`;
    if (key === this._lastVitalsKey) return;
    this._lastVitalsKey = key;

    if (this.hpArcFill) {
      this.hpArcFill.style.strokeDashoffset = (100 - hpPct).toFixed(1);
    }
    if (this.staminaArcFill) {
      this.staminaArcFill.style.strokeDashoffset = (100 - staPct).toFixed(1);
    }
    if (this.vitalsHpNum) {
      this.vitalsHpNum.textContent = String(hpRound);
    }
    if (this.vitalsGauge) {
      this.vitalsGauge.classList.toggle('hp-low', hpPct <= 35);
      this.vitalsGauge.classList.toggle('sta-exhausted', Boolean(staminaExhausted));
    }
    this._syncBandageButton();
  }

  renderHotbar() {
    if (!this.hotbarSlots || this.hotbarSlots.length === 0) return;
    const st = gameState.state;
    const slots = st.hotbar || [null, null, null, null];
    const active = Math.max(0, Math.min(3, st.activeSlot || 0));

    this.hotbarSlots.forEach((btn, idx) => {
      const entry = slots[idx] || null;
      btn.classList.toggle('active', idx === active);
      btn.classList.toggle('empty', !entry);

      let inner = `<span class="hotbar-key">${idx + 1}</span>`;
      if (!entry) {
        btn.setAttribute('aria-label', `Ô ${idx + 1}: Trống`);
        btn.innerHTML = inner;
        return;
      }

      if (entry.kind === 'pickaxe') {
        btn.setAttribute('aria-label', `Ô ${idx + 1}: Cuốc Đào`);
        inner += `<span class="hotbar-ico" style="color:#fde68a">${svgIcon('pickaxe')}</span>`;
      } else if (entry.kind === 'hammer') {
        btn.setAttribute('aria-label', `Ô ${idx + 1}: Búa Rèn`);
        inner += `<span class="hotbar-ico" style="color:#fdba74">${svgIcon('hammer')}</span>`;
      } else if (entry.kind === 'weapon') {
        const it = st.inventory.find((i) => i.id === entry.itemId);
        const icoName = it?.category === 'armor' ? 'shield' : 'sword';
        btn.setAttribute('aria-label', `Ô ${idx + 1}: ${it?.name || 'Trang Bị'}`);
        inner += `<span class="hotbar-ico" style="color:${it?.emissiveColor || '#93c5fd'}">${svgIcon(icoName)}</span>`;
        if (it?.enhanceLevel > 0) {
          inner += `<span class="hotbar-sub">+${it.enhanceLevel}</span>`;
        }
      } else if (entry.kind === 'ore') {
        const ore = ORE_MAP[entry.oreId];
        btn.setAttribute('aria-label', `Ô ${idx + 1}: ${ore?.name || 'Quặng Thô'}`);
        inner += `<span class="hotbar-ico" style="color:${ore?.color || '#d6c8ad'}">${svgIcon('ore')}</span>`;
        if (ore?.color) {
          inner += `<span class="hotbar-ore-dot" style="background:${ore.color}"></span>`;
        }
      } else if (entry.kind === 'consumable') {
        if (entry.consumableId === 'lantern') {
          btn.setAttribute('aria-label', `Ô ${idx + 1}: Đèn Dầu`);
          inner += `<span class="hotbar-ico" style="color:#fbbf24">${svgIcon('lantern')}</span>`;
        } else if (entry.consumableId === 'flashlight') {
          btn.setAttribute('aria-label', `Ô ${idx + 1}: Đèn Pin Quay Tay`);
          inner += `<span class="hotbar-ico" style="color:#38bdf8">${svgIcon('flashlight')}</span>`;
        } else if (entry.consumableId === 'compass') {
          btn.setAttribute('aria-label', `Ô ${idx + 1}: La Bàn`);
          inner += `<span class="hotbar-ico" style="color:#f59e0b">${svgIcon('compass')}</span>`;
        } else if (entry.consumableId === 'glowstick') {
          btn.setAttribute('aria-label', `Ô ${idx + 1}: Gậy Phát Sáng`);
          inner += `<span class="hotbar-ico" style="color:#22d3ee">${svgIcon('glowstick')}</span>`;
        } else if (entry.consumableId === 'oil_bottle') {
          btn.setAttribute('aria-label', `Ô ${idx + 1}: Chai Dầu Lửa`);
          inner += `<span class="hotbar-ico" style="color:#fb923c">${svgIcon('oil')}</span>`;
        } else if (entry.consumableId === 'medkit') {
          btn.setAttribute('aria-label', `Ô ${idx + 1}: Bộ Sơ Cứu`);
          inner += `<span class="hotbar-ico" style="color:#f87171">${svgIcon('medkit')}</span>`;
        }
      }
      btn.innerHTML = inner;
    });
  }

  refreshHUD() {
    const st = gameState.state;
    const ms = gameState.getCurrentDebtMilestone();
    if (this.goldEl) this.goldEl.textContent = `${st.gold.toLocaleString()}G`;
    if (this.debtEl) this.debtEl.textContent = `Nợ: ${st.debtRemaining.toLocaleString()}/${ms.amount.toLocaleString()}G`;
    if (this.seedEl) this.seedEl.textContent = `#${st.worldSeed}`;

    const consLabels = {
      oil_bottle: `${svgIcon('oil')} Chai Dầu Lửa`,
      lantern: `${svgIcon('lantern')} Đèn Dầu`,
      flashlight: `${svgIcon('flashlight')} Đèn Pin Quay Tay`,
      compass: `${svgIcon('compass')} La Bàn`,
      glowstick: `${svgIcon('glowstick')} Gậy Sáng`,
      medkit: `${svgIcon('medkit')} Bộ Sơ Cứu`,
    };
    const eqWeapon = st.heldTool === 'weapon' ? st.inventory.find((i) => i.id === st.equippedItemId) : null;
    const toolHtml = {
      none: `${svgIcon('hand')} Tay Không`,
      pickaxe: `${svgIcon('pickaxe')} Cuốc Đào`,
      hammer: `${svgIcon('hammer')} Búa Rèn`,
      weapon: `${svgIcon(eqWeapon?.category === 'armor' ? 'shield' : 'sword')} ${eqWeapon ? eqWeapon.name : 'Trang Bị'}`,
      ore: `${svgIcon('ore')} ${ORE_MAP[st.heldOreId]?.name || 'Quặng Thô'}`,
      consumable: consLabels[st.heldConsumableId] || `${svgIcon('bag')} Vật Phẩm`,
    };
    if (this.toolEl) this.toolEl.innerHTML = toolHtml[st.heldTool] || `${svgIcon('hand')} Tay Không`;

    this.renderHotbar();

    const stowable = gameState.isHoldingStowableItem();
    if (this.bagBtnLabel) {
      this.bagBtnLabel.textContent = 'Balo';
    }
    if (this.stowBagBtn) {
      this.stowBagBtn.classList.toggle('ctx-hidden', !stowable);
    }
    if (this.mineBtn) {
      this.mineBtn.classList.toggle('ctx-hidden', st.heldTool !== 'pickaxe');
    }
    if (this.throwBtn) {
      this.throwBtn.classList.toggle('ctx-hidden', !gameState.isHoldingThrowableItem());
    }

    const ex = st.exploration || {};
    const hasAnyLeft = Boolean(ex.hasLantern || ex.hasFlashlight || ex.hasCompass || ex.glowsticks > 0);
    if (this.swapLeftBtn) {
      this.swapLeftBtn.classList.toggle('ctx-hidden', !hasAnyLeft);
    }

    const isHoldingCrankFlash = Boolean(this.controller?.isFlashlightCrankPrimary?.());
    const rightCons = st.heldTool === 'consumable' ? st.heldConsumableId : null;
    const isHoldingUsableCons = Boolean(rightCons && ['medkit', 'oil_bottle', 'glowstick'].includes(rightCons));
    const injuredWithMedkit = (ex.medkits || 0) > 0 && (this.controller?.hp ?? st.hp ?? 100) < (this.controller?.maxHp ?? 100) - 0.05;
    const leftGlowReady = ex.leftHandItem === 'glowstick' && (ex.glowsticks || 0) > 0;
    const oilRefillReady = (ex.oilBottles || 0) > 0 && ex.hasLantern;
    const hasUseAction = Boolean(isHoldingCrankFlash || isHoldingUsableCons || injuredWithMedkit || leftGlowReady || oilRefillReady);

    if (this.useItemBtn) {
      this.useItemBtn.classList.toggle('ctx-hidden', !hasUseAction);
    }
    if (this.useItemLabel) {
      if (rightCons === 'medkit') {
        this.useItemLabel.textContent = 'Dùng (8s)';
      } else if (rightCons === 'oil_bottle') {
        this.useItemLabel.textContent = 'Đổ Dầu';
      } else if (isHoldingCrankFlash) {
        this.useItemLabel.textContent = 'Quay Đèn';
      } else if (injuredWithMedkit) {
        this.useItemLabel.textContent = `Sơ Cứu (${ex.medkits})`;
      } else if (leftGlowReady || rightCons === 'glowstick') {
        this.useItemLabel.textContent = `Gậy (${ex.glowsticks || 0})`;
      } else if (oilRefillReady) {
        this.useItemLabel.textContent = `Dầu (${ex.oilBottles})`;
      } else {
        this.useItemLabel.textContent = 'Dùng Đồ';
      }
    }

    this._syncBandageButton();
    this.menuController?.refreshMultiplayerBadge();
    this.updateSurvivalHUD();
  }

  updateSurvivalHUD() {
    if (!this.survivalHud) return;
    const st = gameState.state;
    const ex = st.exploration || {};
    const inMine = Boolean(this.world.inMine);
    const isBurning = (this.controller?.burnRemaining || 0) > 0.05;

    const isHoldingLantern =
      Boolean(ex.hasLantern) &&
      ((ex.leftHandItem === 'lantern' && !gameState.isUniqueConsumableInHotbar('lantern')) ||
        (st.heldTool === 'consumable' && st.heldConsumableId === 'lantern'));
    const isHoldingFlashlight =
      Boolean(ex.hasFlashlight) && Boolean(this.controller?.isFlashlightActiveInHands?.());

    const showHud = inMine || isHoldingLantern || isHoldingFlashlight || isBurning;
    this.survivalHud.classList.toggle('hidden', !showHud);
    this.updateBurnHUD(this.controller?.burnRemaining || 0);
    if (!showHud) return;

    if (this.oxyPill) {
      this.oxyPill.classList.toggle('hidden', !inMine);
      if (inMine) {
        const maxO2 = gameState.getMaxOxygenSec();
        const curO2 = this.controller ? this.controller.oxygenRemaining : maxO2;
        const needsO2 = typeof this.world.activeTier === 'string' || Number(this.world.activeTier) >= 2;
        const o2Pct = needsO2 ? Math.max(0, Math.min(100, (curO2 / maxO2) * 100)) : 100;
        if (this.oxyBarFill) this.oxyBarFill.style.width = `${o2Pct.toFixed(1)}%`;
        if (this.oxyText) {
          this.oxyText.textContent = needsO2 ? formatMmSs(curO2) : '100%';
        }
        const isLow = needsO2 && (curO2 <= 20 || o2Pct <= 20);
        this.oxyPill.classList.toggle('low', isLow);
      }
    }

    if (this.lanternPill) {
      this.lanternPill.classList.toggle('hidden', !isHoldingLantern);
      if (isHoldingLantern) {
        const fuelPct = Math.max(0, Math.min(100, (ex.lanternFuelSec / EXPLORATION_SHOP.LANTERN_MAX_SEC) * 100));
        if (this.lanternBarFill) this.lanternBarFill.style.width = `${fuelPct.toFixed(1)}%`;
        if (this.lanternText) {
          const lTxt = ex.lanternFuelSec > 0 ? formatMmSs(ex.lanternFuelSec) : '00:00';
          if (this.lanternText.textContent !== lTxt) this.lanternText.textContent = lTxt;
        }
      }
    }

    if (this.flashlightPill) {
      this.flashlightPill.classList.toggle('hidden', !isHoldingFlashlight);
      if (isHoldingFlashlight) {
        const maxE = EXPLORATION_SHOP.FLASHLIGHT_MAX_ENERGY || 115;
        const curE = Math.max(0, Math.min(maxE, Number(ex.flashlightEnergy) || 0));
        const flashPct = (curE / maxE) * 100;
        if (this.flashlightBarFill) this.flashlightBarFill.style.width = `${flashPct.toFixed(1)}%`;
        if (this.flashlightText) {
          const fTxt = `${Math.round(curE)} • ${ex.flashlightOn ? 'BẬT' : 'TẮT'}`;
          if (this.flashlightText.textContent !== fTxt) this.flashlightText.textContent = fTxt;
        }
        this.flashlightPill.classList.toggle('off', !ex.flashlightOn);
        this.flashlightPill.classList.toggle('low', curE <= 25);
      }
    }

    if (this.compassPill) {
      const showCompass = inMine && Boolean(ex.hasCompass);
      this.compassPill.classList.toggle('hidden', !showCompass);
      if (showCompass && this.compassText) {
        const info = this.controller?.getCompassBearingInfo?.() || { distMeters: 0, dirLabel: '--' };
        const cTxt = `Thang máy: ${Math.round(info.distMeters)}m • ${info.dirLabel}`;
        if (this.compassText.textContent !== cTxt) this.compassText.textContent = cTxt;
      }
    }
  }

  updateTargetHUD(target, inMine) {
    const tierCfg = getTierConfig(this.world.activeTier || gameState.state.activeMineTier);
    if (this.zoneEl) {
      this.zoneEl.innerHTML = inMine
        ? `${svgIcon('pickaxe')} ${tierCfg.name}`
        : `${svgIcon('flame')} Xưởng Rèn`;
    }

    if (!target) {
      this.targetBox.classList.add('hidden');
      this.crosshair.classList.remove('active');
      this.interactBtn?.classList.remove('pulse');
      this.interactBtn?.classList.add('ctx-hidden');
      return;
    }

    this.targetBox.classList.remove('hidden');
    this.crosshair.classList.add('active');

    if (target.type === 'rock') {
      const r = target.rock;
      const rCfg = getTierConfig(r.tier);
      this.targetTitle.innerHTML = `${svgIcon('ore')} Ổ Quặng ${rCfg.isSpecial ? rCfg.shortName : `Tầng ${r.tier}`}`;
      this.targetHpWrap.classList.remove('hidden');
      const pct = Math.max(0, Math.min(100, (r.hp / r.maxHp) * 100));
      this.targetHpFill.style.width = `${pct}%`;
      this.targetHint.textContent = `HP: ${Math.ceil(r.hp)} / ${r.maxHp} • Chạm [ĐÀO]`;
      this.interactBtn?.classList.remove('pulse');
      this.interactBtn?.classList.add('ctx-hidden');
    } else if (target.type === 'interactable') {
      const inter = target.interactable;
      this.targetTitle.textContent = inter.label;
      this.targetHpWrap.classList.add('hidden');
      this.targetHint.textContent = `[E] ${inter.actionText}`;
      this.interactBtn?.classList.remove('ctx-hidden');
      this.interactBtn?.classList.add('pulse');
    } else {
      this.interactBtn?.classList.remove('pulse');
      this.interactBtn?.classList.add('ctx-hidden');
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
      el.innerHTML = droppedOnGround
        ? `${svgIcon('ore')} Rơi: ${ore.name} (${r.label})`
        : `+1 ${ore.name} (${r.label})`;
      this.floatContainer.appendChild(el);
      setTimeout(() => el.remove(), 1450);
    });

    if (hasMythic) sound.playRareChime(true);
    else if (hasRare) sound.playRareChime(false);
  }

  showToast(msg, colorOrTone = '#FBBF24') {
    if (!this.toastEl) return;
    const c = String(colorOrTone || '').toLowerCase();
    const isDanger = c === 'danger' || c === '#ef4444' || c === '#f87171';
    const isWarn = c === 'warn' || c === '#fbbf24' || c === '#fb923c' || c === '#f59e0b';

    this.toastEl.classList.remove('hidden', 'toast-danger', 'toast-warn', 'toast-mist-in');
    if (isDanger) this.toastEl.classList.add('toast-danger');
    else if (isWarn) this.toastEl.classList.add('toast-warn');

    this.toastEl.innerHTML = `<span class="toast-typewriter">${msg}</span>`;
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('toast-mist-in');

    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl.classList.add('hidden');
      this.toastEl.classList.remove('toast-mist-in');
    }, 2700);
  }

  triggerDangerAlert(msg, severity = 'danger', durationMs = 2400) {
    if (!this.dangerVignette || !this.dangerAlertBanner || !this.dangerAlertText) return;
    const isWarn = severity === 'warn';
    const isStinger = severity === 'stinger' || severity === 'shatter';

    this.dangerVignette.classList.remove('hidden', 'warn', 'active');
    if (isWarn) this.dangerVignette.classList.add('warn');
    void this.dangerVignette.offsetWidth;
    this.dangerVignette.classList.add('active');

    this.dangerAlertBanner.classList.remove('hidden', 'warn');
    if (isWarn) this.dangerAlertBanner.classList.add('warn');
    this.dangerAlertText.textContent = msg;
    void this.dangerAlertBanner.offsetWidth;

    const now = performance.now();
    if (now - this.lastDangerSoundMs > 850) {
      this.lastDangerSoundMs = now;
      if (isStinger) sound.playHorrorStinger();
      else sound.playHeartbeatWarn();
    }

    clearTimeout(this.dangerTimer);
    this.dangerTimer = setTimeout(() => {
      this.dangerVignette?.classList.add('hidden');
      this.dangerVignette?.classList.remove('active', 'warn');
      this.dangerAlertBanner?.classList.add('hidden');
    }, durationMs);
  }

  showConfirmContract({
    title = 'Xác Nhận Khế Ước',
    body = '',
    confirmText = 'Đóng Dấu Xác Nhận',
    cancelText = 'Hủy Bỏ',
  }) {
    return new Promise((resolve) => {
      if (!this.confirmModal || !this.confirmOkBtn || !this.confirmCancelBtn) {
        resolve(false);
        return;
      }
      if (this.confirmTitle) this.confirmTitle.textContent = title;
      if (this.confirmBody) this.confirmBody.textContent = body;
      this.confirmOkBtn.textContent = confirmText;
      this.confirmCancelBtn.textContent = cancelText;
      this.confirmModal.classList.remove('hidden');

      const cleanup = (result) => {
        this.confirmModal.classList.add('hidden');
        this.confirmOkBtn.removeEventListener('click', onOk);
        this.confirmCancelBtn.removeEventListener('click', onCancel);
        this.confirmModal.removeEventListener('click', onBackdrop);
        resolve(result);
      };
      const onOk = () => {
        sound.playUiSelect();
        cleanup(true);
      };
      const onCancel = () => {
        sound.playUiSelect();
        cleanup(false);
      };
      const onBackdrop = (e) => {
        if (e.target === this.confirmModal) onCancel();
      };

      this.confirmOkBtn.addEventListener('click', onOk);
      this.confirmCancelBtn.addEventListener('click', onCancel);
      this.confirmModal.addEventListener('click', onBackdrop);
    });
  }

  isAnyModalOpen() {
    return (
      this.isSleeping ||
      !this.genericModal.classList.contains('hidden') ||
      !this.settingsModal.classList.contains('hidden') ||
      !this.confirmModal?.classList.contains('hidden') ||
      !this.bankruptOverlay?.classList.contains('hidden') ||
      !document.getElementById('forge-modal').classList.contains('hidden') ||
      !document.getElementById('enhance-modal').classList.contains('hidden') ||
      Boolean(this.controller?.deadState?.active) ||
      Boolean(this.menuController?.isEditingHud) ||
      Boolean(this.menuController?.activeSubscreen)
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
    this.confirmModal?.classList.add('hidden');
    if (this.menuController?.isEditingHud) {
      this.menuController.closeHudEditor(false);
    }
    if (this.menuController?.activeSubscreen) {
      this.menuController.closeMenuSubscreen();
    }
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

  handleCollapse(cause = 'oxygen') {
    if (this.isElevatorTraveling) return;
    const lost = gameState.applySuffocationPenalty();
    this.world.exitToWorkshop();
    this.controller.resetVitals(50);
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
        : cause === 'lava'
          ? 'Cẩn thận hồ dung nham ở Tầng 5!'
          : 'Hãy nâng cấp Bình Oxy ở quầy Ông Chủ Nợ!';
    this.triggerDangerAlert(
      cause === 'lava' ? 'KIỆT SỨC VÌ DUNG NHAM — CỨU HỘ KHẨN CẤP!' : 'CẠN KIỆT OXY — BÓNG TỐI ĐANG NUỐT CHỬNG!',
      'stinger',
      3000
    );
    this.showToast(
      `${svgIcon('skull')} ${cause === 'lava' ? 'GỤC NGÃ DO DUNG NHAM!' : 'HẾT OXY!'} Đưa về Xưởng Rèn (${lostText})`,
      '#EF4444'
    );
    this.refreshHUD();
  }

  handleSuffocation() {
    this.handleCollapse('oxygen');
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
      this.showToast(`${svgIcon('hand')} Đã cầm ${pickRes.label} ([Balo] để cất • [X / Ném] để thả)`, '#34D399');
      return;
    }

    if (inter.type === 'bed') {
      this.performBedSleep();
      return;
    }

    if (inter.type === 'elev_floor') {
      sound.playElevatorButtonPress();
      this.world.pressElevatorButtonVisual(inter.floor);

      if (inter.floor === 'special') {
        if (!gameState.isSpecialTierOpenToday()) {
          this.showToast(`${svgIcon('sparkles')} Tầng Đặc Biệt chỉ mở miễn phí vào Ngày 5, 10, 15...`, '#F59E0B');
          return;
        }
        const spCfg = gameState.getSpecialTierConfig();
        if (this.world.inMine && this.world.activeTier === spCfg.tier) {
          this.showToast(`${svgIcon(spCfg.tier)} Bạn đang ở ${spCfg.name}!`, '#22D3EE');
          return;
        }
        if (gameState.setActiveMineTier(spCfg.tier)) {
          this.startElevatorTravel(spCfg.tier);
        }
        return;
      }

      const targetFloor = Number(inter.floor);
      const curFloor = this.world.inMine ? this.world.activeTier : 0;
      if (targetFloor === curFloor) {
        this.showToast(
          targetFloor === 0
            ? `${svgIcon('flame')} Bạn đang ở Xưởng Rèn rồi!`
            : `${svgIcon('pickaxe')} Bạn đang ở Hầm Mỏ Tầng ${targetFloor}!`,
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
        this.showToast(`${svgIcon('sparkles')} Đã mở khóa Tầng ${targetFloor}! Đang khởi hành...`, '#34D399');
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

    if (inter.type === 'debt' && gameState.isNight()) {
      this.showToast(`${svgIcon('moon')} Ông Chủ Nợ đã đóng cửa nghỉ ngơi Ban Đêm! Mở lại lúc 06:00 sáng.`, '#F59E0B');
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
    if (this.menuController) {
      this.menuController.openSettings();
    } else {
      this.controller.setModalOpen(true);
      this.settingsModal.classList.remove('hidden');
    }
  }

  openMultiplayerInGame() {
    if (!this.menuController) return;
    this.closeAllModals();
    this.controller.setModalOpen(true);
    this.activeModalName = 'multiplayer';
    this.genericTitle.innerHTML = `${svgIcon('globe')} Phòng Chơi Mạng P2P`;
    this.genericModal.classList.remove('hidden');
    this.menuController.renderMultiplayerPanel(this.genericBody, false);
  }

  // ============ CHẾ ĐỘ TEST MODE — BẢNG ĐIỀU KHIỂN TOÀN NĂNG ============
  _bindTestPanel() {
    if (!this.testPanelFab || !this.testPanelDrawer) return;

    // Prevent canvas swipe/look gestures when tapping or scrolling inside the drawer
    ['touchstart', 'touchmove', 'pointerdown'].forEach((evt) => {
      this.testPanelDrawer.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
      this.testPanelFab.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
    });

    this.testPanelFab.addEventListener('click', () => {
      if (!gameState.isTestMode) return;
      sound.playUiSelect();
      if (this.testPanelDrawer.classList.contains('hidden')) {
        this.openTestPanel();
      } else {
        this.closeTestPanel();
      }
    });

    this.testPanelCloseBtn?.addEventListener('click', () => {
      sound.playUiSelect();
      this.closeTestPanel();
    });

    this.testPanelTabs.forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        sound.playUiSelect();
        this.activeTestTab = tabBtn.dataset.testTab || 'teleport';
        this.testPanelTabs.forEach((b) => b.classList.toggle('active', b === tabBtn));
        this.renderTestPanelTab(this.activeTestTab);
      });
    });
  }

  syncTestModeUI() {
    const show = Boolean(gameState.isTestMode) && !this.menuController?.inMainMenu;
    this.testPanelFab?.classList.toggle('hidden', !show);
    if (!show) {
      this.closeTestPanel();
    } else if (this.testPanelDrawer && !this.testPanelDrawer.classList.contains('hidden')) {
      this.renderTestPanelTab(this.activeTestTab);
    }
  }

  openTestPanel() {
    if (!gameState.isTestMode || !this.testPanelDrawer) return;
    this.testPanelDrawer.classList.remove('hidden');
    this.testPanelTabs.forEach((b) => b.classList.toggle('active', (b.dataset.testTab || 'teleport') === this.activeTestTab));
    this.renderTestPanelTab(this.activeTestTab);
  }

  closeTestPanel() {
    this.testPanelDrawer?.classList.add('hidden');
  }

  renderTestPanelTab(tab = this.activeTestTab) {
    if (!this.testPanelBody) return;
    const body = this.testPanelBody;

    if (tab === 'teleport') {
      const normalBtns = MINE_TIERS.map(
        (t) => `<button type="button" class="test-action-btn primary" data-tp="${t.tier}">Tầng ${t.tier}</button>`
      ).join('');
      const specialBtns = SPECIAL_TIERS.map(
        (sp) => `<button type="button" class="test-action-btn amber" data-tp="${sp.tier}">${sp.name}</button>`
      ).join('');

      body.innerHTML = `
        <div class="test-section-label">Khu Vực Chính</div>
        <div class="test-btn-grid single-col">
          <button type="button" class="test-action-btn green" data-tp="workshop">${svgIcon('flame')} Dịch Chuyển Về Xưởng Rèn</button>
        </div>
        <div class="test-section-label">5 Tầng Hầm Mỏ Thường</div>
        <div class="test-btn-grid">${normalBtns}</div>
        <div class="test-section-label">4 Tầng Đặc Biệt (Mở Khóa Ngay)</div>
        <div class="test-btn-grid single-col">${specialBtns}</div>
      `;

      body.querySelectorAll('[data-tp]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sound.playElevatorArrive?.();
          const raw = btn.dataset.tp;
          const dest = raw === 'workshop' ? 'workshop' : /^\d+$/.test(raw) ? Number(raw) : raw;
          this.closeAllModals(true);
          this.hideDeathOverlay();
          this.hideBankruptGameOver();
          this.world.teleportPlayerToZone(this.controller, dest);
          this.closeTestPanel();
          this.refreshHUD();
          this.updateTimeHUD();
          const label = dest === 'workshop' ? 'Xưởng Rèn' : getTierConfig(dest).name;
          this.showToast(`${svgIcon('elevator')} Đã dịch chuyển tới ${label}!`, '#22D3EE');
        });
      });
      return;
    }

    if (tab === 'monster') {
      const activeCount = this.world.screamerManager?.screamers?.length || 0;
      body.innerHTML = `
        <div class="test-section-label">Quái Vật Hiện Tại: ${activeCount} con</div>
        <div class="test-btn-grid single-col">
          <button type="button" class="test-action-btn danger" id="btn-test-spawn-screamer">${svgIcon('skull')} Triệu Hồi Kẻ Hét (Trước Mặt 10m)</button>
          <button type="button" class="test-action-btn" id="btn-test-clear-monsters">${svgIcon('check')} Xóa Tất Cả Quái Trong Map</button>
        </div>
      `;

      document.getElementById('btn-test-spawn-screamer')?.addEventListener('click', () => {
        sound.playUiSelect();
        this.closeAllModals(true);
        this.hideDeathOverlay();
        this.hideBankruptGameOver();
        if (!this.world.inMine) {
          this.world.teleportPlayerToZone(this.controller, 1);
        }
        const spawned = this.world.spawnScreamerAhead(this.controller.position, this.controller.yaw);
        this.closeTestPanel();
        this.refreshHUD();
        if (spawned) {
          this.showToast(`${svgIcon('skull')} Đã triệu hồi Kẻ Hét trước mặt!`, '#F87171');
        } else {
          this.showToast('Không thể triệu hồi quái tại vị trí hiện tại!', '#FBBF24');
        }
      });

      document.getElementById('btn-test-clear-monsters')?.addEventListener('click', () => {
        sound.playUiSelect();
        const removed = this.world.clearAllMonsters();
        this.renderTestPanelTab('monster');
        this.showToast(`${svgIcon('check')} Đã xóa ${removed} quái vật khỏi bản đồ!`, '#34D399');
      });
      return;
    }

    if (tab === 'resources') {
      body.innerHTML = `
        <div class="test-section-label">Cấp Khoáng Sản, Vàng &amp; Đồ Thám Hiểm</div>
        <div class="test-btn-grid single-col">
          <button type="button" class="test-action-btn primary" id="btn-test-ores-99">${svgIcon('ore')} Quặng Vô Hạn (+99 Tất Cả Loại)</button>
          <button type="button" class="test-action-btn amber" id="btn-test-gold-1m">${svgIcon('gold')} +1,000,000 Vàng</button>
          <button type="button" class="test-action-btn green" id="btn-test-full-gear">${svgIcon('lantern')} Nhận Full Đồ Thám Hiểm (Đèn Dầu, Đèn Pin, La Bàn, 99 Dầu/Gậy &amp; Oxy Lv4)</button>
        </div>
      `;

      document.getElementById('btn-test-ores-99')?.addEventListener('click', () => {
        sound.playRareChime?.(true);
        const totalTypes = gameState.addAllOresCheat(99);
        this.refreshHUD();
        this.showToast(`${svgIcon('ore')} Đã thêm +99 cho toàn bộ ${totalTypes} loại quặng vào Balo!`, '#22D3EE');
      });

      document.getElementById('btn-test-gold-1m')?.addEventListener('click', () => {
        sound.playCoinSpend?.();
        gameState.addGoldCheat(1000000);
        this.world.refreshDebtSign();
        this.refreshHUD();
        this.showToast(`${svgIcon('gold')} Đã cộng +1,000,000 Vàng!`, '#FBBF24');
      });

      document.getElementById('btn-test-full-gear')?.addEventListener('click', () => {
        sound.playItemPickup?.();
        gameState.grantFullExplorationGear();
        this.controller.refillOxygen();
        this.controller.refreshLeftHandViewmodel();
        this.controller.refreshViewmodel();
        this.refreshHUD();
        this.showToast(`${svgIcon('lantern')} Đã cấp Đèn Dầu, La Bàn, Đèn Pin Quay Tay, 99 Chai Dầu, 99 Gậy Sáng & Oxy Lv4!`, '#34D399');
      });
      return;
    }

    // Tab 4: Environment & Cheats
    const isGod = Boolean(this.controller?.godMode);
    const isFullbright = Boolean(this.world?.fullbright);
    const isFreeze = Boolean(this.controller?.freezeVitals);

    body.innerHTML = `
      <div class="test-section-label">Tiện Ích Môi Trường &amp; Nhân Vật</div>
      <button type="button" class="test-toggle-row" id="btn-test-god">
        <div class="test-toggle-info">
          <strong>Bất Tử (God Mode)</strong>
          <span>Miễn nhiễm sát thương Kẻ Hét, Dung Nham, Nhũ Băng &amp; Ngạt</span>
        </div>
        <span class="test-toggle-pill ${isGod ? 'on' : ''}">${isGod ? 'BẬT' : 'TẮT'}</span>
      </button>
      <button type="button" class="test-toggle-row" id="btn-test-fullbright">
        <div class="test-toggle-info">
          <strong>Đèn Sáng Toàn Map (Fullbright)</strong>
          <span>Chiếu sáng rõ địa hình đa giác mọi tầng hang động</span>
        </div>
        <span class="test-toggle-pill ${isFullbright ? 'on' : ''}">${isFullbright ? 'BẬT' : 'TẮT'}</span>
      </button>
      <button type="button" class="test-toggle-row" id="btn-test-freeze">
        <div class="test-toggle-info">
          <strong>Đóng Băng Oxy, Đèn Dầu &amp; Đèn Pin</strong>
          <span>Giữ thanh Oxy, Đèn Dầu và Đèn Pin luôn đầy 100%</span>
        </div>
        <span class="test-toggle-pill ${isFreeze ? 'on' : ''}">${isFreeze ? 'BẬT' : 'TẮT'}</span>
      </button>
      <div class="test-section-label">Thời Gian &amp; Hồi Sinh</div>
      <div class="test-btn-grid">
        <button type="button" class="test-action-btn amber" id="btn-test-day-1">${svgIcon('sun')} Qua Ngày (+1)</button>
        <button type="button" class="test-action-btn amber" id="btn-test-day-5">${svgIcon('sun')} Qua Ngày (+5)</button>
      </div>
      <div class="test-btn-grid single-col">
        <button type="button" class="test-action-btn green" id="btn-test-revive">${svgIcon('medkit')} Hồi Sinh Ngay Tại Chỗ</button>
      </div>
    `;

    document.getElementById('btn-test-god')?.addEventListener('click', () => {
      sound.playUiSelect();
      this.controller.godMode = !this.controller.godMode;
      this.renderTestPanelTab('env');
      this.showToast(`Bất Tử (God Mode): ${this.controller.godMode ? 'BẬT' : 'TẮT'}`, '#34D399');
    });

    document.getElementById('btn-test-fullbright')?.addEventListener('click', () => {
      sound.playUiSelect();
      this.world.setFullbright(!this.world.fullbright);
      this.renderTestPanelTab('env');
      this.showToast(`Fullbright Toàn Map: ${this.world.fullbright ? 'BẬT' : 'TẮT'}`, '#22D3EE');
    });

    document.getElementById('btn-test-freeze')?.addEventListener('click', () => {
      sound.playUiSelect();
      this.controller.freezeVitals = !this.controller.freezeVitals;
      if (this.controller.freezeVitals) {
        this.controller.refillOxygen();
        if (gameState.state.exploration) {
          gameState.state.exploration.lanternFuelSec = EXPLORATION_SHOP.LANTERN_MAX_SEC;
          gameState.state.exploration.flashlightEnergy = EXPLORATION_SHOP.FLASHLIGHT_MAX_ENERGY;
        }
      }
      this.updateSurvivalHUD();
      this.renderTestPanelTab('env');
      this.showToast(`Đóng Băng Oxy, Đèn Dầu & Đèn Pin: ${this.controller.freezeVitals ? 'BẬT' : 'TẮT'}`, '#38BDF8');
    });

    document.getElementById('btn-test-day-1')?.addEventListener('click', () => {
      sound.playBedSleep?.();
      const ev = gameState.fastForwardDays(1);
      this.handleDayRolloverEffects(ev);
      this.renderTestPanelTab('env');
      this.showToast(`${svgIcon('sun')} Đã tua nhanh +1 Ngày (Ngày ${gameState.state.dayNumber})`, '#FBBF24');
    });

    document.getElementById('btn-test-day-5')?.addEventListener('click', () => {
      sound.playBedSleep?.();
      const ev = gameState.fastForwardDays(5);
      this.handleDayRolloverEffects(ev);
      this.renderTestPanelTab('env');
      this.showToast(`${svgIcon('sun')} Đã tua nhanh +5 Ngày (Ngày ${gameState.state.dayNumber})`, '#FBBF24');
    });

    document.getElementById('btn-test-revive')?.addEventListener('click', () => {
      sound.playEnhanceSuccess?.(2);
      this.controller.reviveInPlace();
      this.hideDeathOverlay();
      this.hideBankruptGameOver();
      this.controller.setModalOpen(false);
      this.refreshHUD();
      this.closeTestPanel();
      this.showToast(`${svgIcon('medkit')} Đã hồi sinh tại chỗ (100% HP, 3.5s bất tử, đẩy quái ra xa)!`, '#34D399');
    });
  }

  // ============ ÔNG CHỦ NỢ & CỬA HÀNG ĐỒ THÁM HIỂM ============
  openDebtCollector(highlightId = null, tab = 'debt') {
    if (gameState.isNight()) {
      this.controller.setModalOpen(false);
      this.showToast(`${svgIcon('moon')} Quầy Ông Chủ Nợ & Tiệm Thám Hiểm đã đóng cửa Ban Đêm!`, '#F59E0B');
      return;
    }
    this.controller.setModalOpen(true);
    this.activeModalName = 'debt';
    this.genericTitle.innerHTML = `${svgIcon('gold')} Quầy Ông Chủ Nợ &amp; Đồ Thám Hiểm Mỏ`;
    this.genericModal.classList.remove('hidden');

    const st = gameState.state;
    const ms = gameState.getCurrentDebtMilestone();
    const paidInTier = Math.max(0, ms.amount - st.debtRemaining);
    const pct = Math.min(100, Math.round((paidInTier / ms.amount) * 100));

    const tabsHtml = `
      <div class="rack-tabs" style="margin-bottom:8px">
        <button class="tab-pill ${tab === 'debt' ? 'active' : ''}" id="tab-owner-debt">${svgIcon('debt')} Trả Nợ &amp; Bán Đồ</button>
        <button class="tab-pill ${tab === 'shop' ? 'active' : ''}" id="tab-owner-shop">${svgIcon('lantern')} Đồ Thám Hiểm Mỏ</button>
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
            <div class="muted-text">Vàng hiện có: <strong style="color:#92400E">${st.gold.toLocaleString()} G</strong></div>
            <div class="muted-text">Oxy hiện tại: <strong style="color:#166534">${maxO2Min} phút / lần lặn (Tầng 2-5)</strong></div>
          </div>
          <div class="muted-text" style="text-align:right">
            Phím <strong>[F]</strong> đổi tay trái • Phím <strong>[G]</strong> / Chuột phải ném Gậy Sáng
          </div>
        </div>

        <div class="shop-grid">
          <div class="shop-card">
            <div>
              <strong>${svgIcon('lantern')} Đèn Dầu Thám Hiểm</strong>
              <div class="muted-text">Tự động cầm tay trái khi xuống mỏ. Tỏa ánh sáng mạnh &amp; rộng hơn, tối đa 2 phút 30 giây (150s).</div>
              <div class="up-bonus">${ex.hasLantern ? `Đã sở hữu • Dầu: ${formatMmSs(ex.lanternFuelSec)} / 02:30` : 'Chưa sở hữu • Giá cố định: 6,000 G'}</div>
            </div>
            ${
              ex.hasLantern
                ? `<button class="small-btn cyan" id="btn-equip-lantern">${ex.leftHandItem === 'lantern' && !gameState.isLanternInHotbar() ? `${svgIcon('check')} Đang Cầm Tay Trái` : 'Cầm Lên Tay Trái'}</button>`
                : `<button class="small-btn ${st.gold >= EXPLORATION_SHOP.LANTERN_COST ? 'amber' : ''}" id="btn-buy-lantern" ${
                    st.gold < EXPLORATION_SHOP.LANTERN_COST ? 'disabled' : ''
                  }>Mua Đèn Dầu (${EXPLORATION_SHOP.LANTERN_COST.toLocaleString()} G)</button>`
            }
          </div>

          <div class="shop-card">
            <div>
              <strong>${svgIcon('oil')} Dầu Lửa Đèn (Châm / Chai Cầm Tay)</strong>
              <div class="muted-text">Châm đầy +2 phút 30 giây (150s) vào đèn hoặc mua Chai Dầu bỏ túi (hiện có: x${ex.oilBottles || 0} chai).</div>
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
              <strong>${svgIcon('glowstick')} Gậy Phát Sáng (Glowstick)</strong>
              <div class="muted-text">Cắm lên vách gần hoặc ném xa để chiếu sáng rực rỡ &amp; đánh dấu đường vĩnh viễn. Giá gốc 500 G (+200 G/lần).</div>
              <div class="up-bonus">Trong túi: <strong>x${ex.glowsticks} gậy</strong> • Giá tiếp: ${glowCost.toLocaleString()} G</div>
            </div>
            <button class="small-btn ${st.gold >= glowCost ? 'cyan' : ''}" id="btn-buy-glow" ${
              st.gold < glowCost ? 'disabled' : ''
            }>Mua 1 Gậy Sáng (${glowCost.toLocaleString()} G)</button>
          </div>

          <div class="shop-card" style="border-color:#F59E0B">
            <div>
              <strong>${svgIcon('compass')} La Bàn Thợ Mỏ</strong>
              <div class="muted-text">Kim la bàn 3D luôn chỉ chính xác hướng về Thang Máy giúp tìm đường thoát khỏi hầm mỏ sâu.</div>
              <div class="up-bonus">${ex.hasCompass ? 'Đã sở hữu • Tự hiện hướng &amp; khoảng cách tới Thang Máy' : `Chưa sở hữu • Giá cố định: ${EXPLORATION_SHOP.COMPASS_COST.toLocaleString()} G`}</div>
            </div>
            ${
              ex.hasCompass
                ? `<button class="small-btn cyan" id="btn-equip-compass">${ex.leftHandItem === 'compass' && !gameState.isUniqueConsumableInHotbar('compass') ? `${svgIcon('check')} Đang Cầm Tay Trái` : 'Cầm Lên Tay Trái'}</button>`
                : `<button class="small-btn ${st.gold >= EXPLORATION_SHOP.COMPASS_COST ? 'amber' : ''}" id="btn-buy-compass" ${
                    st.gold < EXPLORATION_SHOP.COMPASS_COST ? 'disabled' : ''
                  }>Mua La Bàn (${EXPLORATION_SHOP.COMPASS_COST.toLocaleString()} G)</button>`
            }
          </div>

          <div class="shop-card" style="border-color:#38BDF8">
            <div>
              <strong>${svgIcon('flashlight')} Đèn Pin Quay Tay</strong>
              <div class="muted-text">Chiếu luồng sáng thẳng cực xa như đèn pin ngoài trời trong 12 giây. Giữ nút [Dùng Đồ] / [G] để quay tay sạc +${EXPLORATION_SHOP.FLASHLIGHT_CRANK_RATE} năng lượng/giây.</div>
              <div class="up-bonus">${ex.hasFlashlight ? `Đã sở hữu • Pin: ${Math.round(ex.flashlightEnergy || 0)}/${EXPLORATION_SHOP.FLASHLIGHT_MAX_ENERGY} (${ex.flashlightOn ? 'Đang BẬT' : 'Đang TẮT'})` : `Pin tối đa ${EXPLORATION_SHOP.FLASHLIGHT_MAX_ENERGY} • Giá cố định: ${EXPLORATION_SHOP.FLASHLIGHT_COST.toLocaleString()} G`}</div>
            </div>
            ${
              ex.hasFlashlight
                ? `<button class="small-btn cyan" id="btn-equip-flashlight">${ex.leftHandItem === 'flashlight' && !gameState.isUniqueConsumableInHotbar('flashlight') ? `${svgIcon('check')} Đang Cầm Tay Trái` : 'Cầm Lên Tay Trái'}</button>`
                : `<button class="small-btn ${st.gold >= EXPLORATION_SHOP.FLASHLIGHT_COST ? 'cyan' : ''}" id="btn-buy-flashlight" ${
                    st.gold < EXPLORATION_SHOP.FLASHLIGHT_COST ? 'disabled' : ''
                  }>Mua Đèn Pin (${EXPLORATION_SHOP.FLASHLIGHT_COST.toLocaleString()} G)</button>`
            }
          </div>

          <div class="shop-card">
            <div>
              <strong>${svgIcon('oxygen')} Nâng Cấp Bình Oxy</strong>
              <div class="muted-text">Tăng thời gian chịu đựng thiếu khí ở Tầng 2 đến Tầng 5 (Mặc định: 2 phút).</div>
              <div class="up-bonus">
                Cấp hiện tại: <strong>${ex.oxygenLevel}/4 (${maxO2Min} phút)</strong>
                <div style="font-size:11px;color:#cbbda6;margin-top:2px">
                  Lv1: 5p (3,000) • Lv2: 10p (45,000) • Lv3: 15p (150,000) • Lv4: 20p (500,000)
                </div>
              </div>
            </div>
            <button class="small-btn ${nextO2 && st.gold >= nextO2.cost ? 'amber' : ''}" id="btn-buy-o2" ${
              !nextO2 || st.gold < nextO2.cost ? 'disabled' : ''
            }>${nextO2 ? `Nâng ${nextO2.label} (${nextO2.cost.toLocaleString()} G)` : `${svgIcon('check')} ĐÃ ĐẠT CẤP 4 TỐI ĐA`}</button>
          </div>

          <div class="shop-card" style="border-color:#EF4444">
            <div>
              <strong>${svgIcon('medkit')} Bộ Sơ Cứu (Medkit)</strong>
              <div class="muted-text">Máu không tự hồi phục! Thao tác băng bó 8 giây để hồi từ từ +${EXPLORATION_SHOP.MEDKIT_HEAL_AMOUNT} HP.</div>
              <div class="up-bonus">Trong balo: <strong>x${ex.medkits || 0} hộp</strong> • Giá cố định: ${EXPLORATION_SHOP.MEDKIT_COST.toLocaleString()} G</div>
            </div>
            <button class="small-btn ${st.gold >= EXPLORATION_SHOP.MEDKIT_COST ? 'amber' : ''}" id="btn-buy-medkit" ${
              st.gold < EXPLORATION_SHOP.MEDKIT_COST ? 'disabled' : ''
            }>Mua Bộ Sơ Cứu (${EXPLORATION_SHOP.MEDKIT_COST.toLocaleString()} G)</button>
          </div>

          <div class="shop-card" style="border-color:#FB7185">
            <div>
              <strong>${svgIcon('bandage')} Băng Gạc Y Tế</strong>
              <div class="muted-text">Quấn nhanh trong 1.5s để hồi ngay +${EXPLORATION_SHOP.BANDAGE_HEAL_AMOUNT} HP và dập tắt hoàn toàn trạng thái Bốc Cháy.</div>
              <div class="up-bonus">Trong balo: <strong>x${ex.bandages || 0} cuộn</strong> • Giá cố định: ${EXPLORATION_SHOP.BANDAGE_COST.toLocaleString()} G</div>
            </div>
            <button class="small-btn ${st.gold >= EXPLORATION_SHOP.BANDAGE_COST ? 'green' : ''}" id="btn-buy-bandage" ${
              st.gold < EXPLORATION_SHOP.BANDAGE_COST ? 'disabled' : ''
            }>Mua Băng Gạc (${EXPLORATION_SHOP.BANDAGE_COST.toLocaleString()} G)</button>
          </div>
            ${
              !st.tools?.hasPickaxe || !st.tools?.hasHammer
                ? `<div class="shop-card" style="grid-column:1 / -1;border-color:#F59E0B">
                    <div>
                      <strong>${svgIcon('pickaxe')} Nhận Lại Dụng Cụ Đã Đánh Rơi</strong>
                      <div class="muted-text">Bạn đã ném Cuốc Đào hoặc Búa Rèn ra ngoài đất và để thất lạc. Xưởng cho mượn lại miễn phí!</div>
                    </div>
                    <div class="row-actions">
                      ${!st.tools?.hasPickaxe ? `<button class="small-btn amber" id="btn-reclaim-pick">${svgIcon('pickaxe')} Nhận Cuốc Đào (0 G)</button>` : ''}
                      ${!st.tools?.hasHammer ? `<button class="small-btn amber" id="btn-reclaim-hammer">${svgIcon('hammer')} Nhận Búa Rèn (0 G)</button>` : ''}
                    </div>
                  </div>`
                : ''
            }
        </div>
      `;

      document.getElementById('tab-owner-debt')?.addEventListener('click', () => this.openDebtCollector(highlightId, 'debt'));
      document.getElementById('tab-owner-shop')?.addEventListener('click', () => this.openDebtCollector(highlightId, 'shop'));

      document.getElementById('btn-reclaim-pick')?.addEventListener('click', () => {
        gameState.reclaimMissingTool('pickaxe');
        sound.playItemPickup();
        this.controller.refreshViewmodel();
        this.refreshHUD();
        this.showToast(`${svgIcon('pickaxe')} Đã nhận lại Cuốc Đào lên Hotbar!`, '#34D399');
        this.openDebtCollector(highlightId, 'shop');
      });

      document.getElementById('btn-reclaim-hammer')?.addEventListener('click', () => {
        gameState.reclaimMissingTool('hammer');
        sound.playItemPickup();
        this.controller.refreshViewmodel();
        this.refreshHUD();
        this.showToast(`${svgIcon('hammer')} Đã nhận lại Búa Rèn lên Hotbar!`, '#34D399');
        this.openDebtCollector(highlightId, 'shop');
      });

      document.getElementById('btn-buy-lantern')?.addEventListener('click', () => {
        const res = gameState.buyOilLantern();
        if (res.ok) {
          sound.playCoins();
          this.controller.refreshViewmodel();
          this.controller.refreshLeftHandViewmodel();
          this.showToast(`${svgIcon('lantern')} Đã mua Đèn Dầu! Tự động thắp sáng khi xuống hầm mỏ!`, '#FBBF24');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-equip-lantern')?.addEventListener('click', () => {
        gameState.equipLanternLeftHand();
        this.controller.refreshViewmodel();
        this.controller.refreshLeftHandViewmodel();
        this.refreshHUD();
        this.openDebtCollector(highlightId, 'shop');
      });

      document.getElementById('btn-buy-compass')?.addEventListener('click', () => {
        const res = gameState.buyCompass();
        if (res.ok) {
          sound.playCoins();
          this.controller.refreshViewmodel();
          this.controller.refreshLeftHandViewmodel();
          this.refreshHUD();
          this.showToast(`${svgIcon('compass')} Đã mua La Bàn Thợ Mỏ! Kim la bàn luôn chỉ về Thang Máy.`, '#FBBF24');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-equip-compass')?.addEventListener('click', () => {
        gameState.equipCompassLeftHand();
        this.controller.refreshViewmodel();
        this.controller.refreshLeftHandViewmodel();
        this.refreshHUD();
        this.openDebtCollector(highlightId, 'shop');
      });

      document.getElementById('btn-buy-flashlight')?.addEventListener('click', () => {
        const res = gameState.buyFlashlight();
        if (res.ok) {
          sound.playCoins();
          sound.playFlashlightClick();
          this.controller.refreshViewmodel();
          this.controller.refreshLeftHandViewmodel();
          this.refreshHUD();
          this.showToast(`${svgIcon('flashlight')} Đã mua Đèn Pin Quay Tay! Giữ [Dùng Đồ] / [G] để quay nạp pin.`, '#38BDF8');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-equip-flashlight')?.addEventListener('click', () => {
        gameState.equipFlashlightLeftHand();
        this.controller.refreshViewmodel();
        this.controller.refreshLeftHandViewmodel();
        this.refreshHUD();
        this.openDebtCollector(highlightId, 'shop');
      });

      document.getElementById('btn-buy-oil')?.addEventListener('click', () => {
        const res = gameState.buyOilRefill();
        if (res.ok) {
          sound.playLanternClick();
          this.controller.refreshLeftHandViewmodel();
          this.showToast(`${svgIcon('oil')} Đã châm dầu! Thời lượng đèn: ${formatMmSs(res.fuel)}`, '#34D399');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-buy-oil-bottle')?.addEventListener('click', () => {
        const res = gameState.buyOilBottle();
        if (res.ok) {
          sound.playCoins();
          this.showToast(`${svgIcon('oil')} Đã mua Chai Dầu Lửa! (Trong túi: x${res.count} — có thể cầm tay trong Balo)`, '#FBBF24');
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
          this.showToast(`${svgIcon('glowstick')} Đã mua Gậy Phát Sáng (hiện có ${res.count})!`, '#22D3EE');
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
          this.showToast(`${svgIcon('oxygen')} Đã nâng cấp lên ${res.upgrade.label}!`, '#34D399');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-buy-medkit')?.addEventListener('click', () => {
        const res = gameState.buyMedkit();
        if (res.ok) {
          sound.playCoins();
          this.showToast(`${svgIcon('medkit')} Đã mua Bộ Sơ Cứu! (Trong balo: x${res.count})`, '#34D399');
          this.openDebtCollector(highlightId, 'shop');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-buy-bandage')?.addEventListener('click', () => {
        const res = gameState.buyBandage();
        if (res.ok) {
          sound.playCoins();
          this.showToast(`${svgIcon('bandage')} Đã mua Băng Gạc Y Tế! (Trong balo: x${res.count})`, '#34D399');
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
          <h3>Nợ Còn Lại: ${st.debtRemaining.toLocaleString()} / ${ms.amount.toLocaleString()} G</h3>
          <div class="heat-gauge-wrap" style="height:18px;margin-top:6px">
            <div class="heat-gauge-fill" style="width:${pct}%;background:linear-gradient(90deg,#166534,#B8860B)"></div>
            <span class="heat-gauge-label">${pct}%</span>
          </div>
        </div>
        <div class="debt-pay-box">
          <span>Vàng hiện có: <strong>${st.gold.toLocaleString()} G</strong></span>
          <button class="small-btn green" id="btn-pay-cash" ${st.gold <= 0 ? 'disabled' : ''}>${svgIcon('gold')} Trả Hết Bằng Vàng</button>
        </div>
      </div>

      <h4 style="margin:10px 0 6px;font-family:'Cinzel',serif;color:#f6dfab">Bán Vũ Khí / Giáp trong Túi (${st.inventory.length})</h4>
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
          this.showToast(`${svgIcon('sparkles')} ĐÃ TRẢ XONG MỐC NỢ! Mở khóa Khế Ước mới!`, '#34D399');
        } else {
          this.showToast(`${svgIcon('gold')} Đã trả ${res.paid.toLocaleString()} G tiền nợ!`, '#34D399');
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
              ? `${svgIcon('sparkles')} ĐÃ XÓA SẠCH NỢ! Mở khóa khế ước mới (+${res.value.toLocaleString()} G)`
              : `${svgIcon('debt')} Đã trừ ${res.value.toLocaleString()} G vào tiền nợ!`,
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
          this.showToast(`${svgIcon('gold')} Nhận được +${res.value.toLocaleString()} G!`, '#FBBF24');
          this.openDebtCollector(null, 'debt');
        }
      });
    });
  }

  // ============ BÀN NÂNG CẤP 4 CHỈ SỐ ============
  openUpgradeTable() {
    this.activeModalName = 'upgrade';
    this.genericTitle.innerHTML = `${svgIcon('anvil')} Bàn Nâng Cấp Chỉ Số Bản Thân`;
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
          this.showToast(`${svgIcon('upgrade')} Nâng cấp lên Cấp ${res.newLevel}!`, '#38BDF8');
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
    this.genericTitle.innerHTML = `${svgIcon('trophy')} Giá Treo Vũ Khí Kỷ Niệm #${rackIndex + 1}`;
    this.genericModal.classList.remove('hidden');

    const mounted = gameState.state.wallRacks[rackIndex];
    const availItems = gameState.state.inventory.filter((i) => !i.isScrap);

    this.genericBody.innerHTML = `
      <div class="rack-tabs">
        ${[0, 1, 2, 3, 4, 5]
          .map(
            (i) => `<button class="tab-pill ${i === rackIndex ? 'active' : ''}" data-switch-rack="${i}">
              Giá #${i + 1} ${gameState.state.wallRacks[i] ? svgIcon('star') : ''}
            </button>`
          )
          .join('')}
      </div>

      ${
        mounted
          ? `
        <div class="mounted-card">
          <div>
            <h4>Đang Treo: ${mounted.name} ${mounted.enhanceLevel > 0 ? `+${mounted.enhanceLevel}` : ''}</h4>
            <p class="muted-text">Công thức: ${mounted.oreSummary || mounted.oreIds.map((id) => ORE_MAP[id]?.name || id).join(', ')} • Hoàn Hảo: ${mounted.perfection}% • Giá: ${mounted.sellValue.toLocaleString()} G</p>
          </div>
          <button class="small-btn amber" id="btn-take-rack">${svgIcon('arrow_down')} Lấy Xuống Túi Đồ</button>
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
                    <button class="small-btn green" data-mount-id="${it.id}">${svgIcon('pin')} Treo Lên Giá</button>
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
    this.genericTitle.innerHTML = `${svgIcon('elevator')} Thang Máy Hầm Mỏ &amp; Bản Đồ Khai Thác`;
    this.genericModal.classList.remove('hidden');

    const st = gameState.state;
    const currentFloor = this.world.inMine ? this.world.activeTier : 0;
    const rawView = previewTier || (this.world.inMine ? this.world.activeTier : st.activeMineTier || 1);
    const viewTier =
      typeof rawView === 'string' && SPECIAL_TIER_MAP[rawView] && gameState.isSpecialTierOpenToday()
        ? rawView
        : Number(rawView) || 1;
    const viewCfg = getTierConfig(viewTier);
    const preview = this.world.getTierCavePreview(viewTier);

    const openCellCount = preview.caveData.floorMask.reduce((acc, v) => acc + (v === 1 ? 1 : 0), 0);
    const exploredArr = st.exploredMap?.[viewTier] || [];
    const exploredOpenCount = exploredArr.filter((k) => {
      const [ix, iz] = k.split(',').map(Number);
      return preview.caveData.floorMask[iz * preview.caveData.nx + ix] === 1;
    }).length;
    const exploredPct = openCellCount > 0 ? Math.min(100, Math.round((exploredOpenCount / openCellCount) * 100)) : 0;
    const aliveRocks = preview.rocks.filter((r) => r.alive).length;

    const specialCfg = gameState.getSpecialTierConfig();
    const daysToNextSpecial = 5 - ((st.dayNumber || 1) % 5 || 5);
    const specialCardHtml = specialCfg
      ? (() => {
          const isHereSpecial = this.world.inMine && currentFloor === specialCfg.tier;
          return `
            <div class="item-row special-tier-card ${viewTier === specialCfg.tier ? 'active-row' : ''}">
              <div>
                <strong style="color:${specialCfg.crystalColor}">${svgIcon(specialCfg.tier)} ${specialCfg.name} (MIỄN PHÍ HÔM NAY)</strong>
                <div class="muted-text">${specialCfg.subtitle}</div>
                <div class="muted-text">Quặng đặc biệt: ${specialCfg.exclusiveOres.map((id) => ORE_MAP[id]?.name || id).join(' &amp; ')} • Tự đẩy về khi hết Ngày ${st.dayNumber}</div>
              </div>
              <div class="row-actions">
                <button class="small-btn" data-preview-tier="${specialCfg.tier}">${svgIcon('map')} Bản Đồ</button>
                ${
                  isHereSpecial
                    ? '<span class="lv-badge">ĐANG Ở ĐÂY</span>'
                    : `<button class="small-btn cyan" data-select-tier="${specialCfg.tier}">${this.world.inMine ? 'Chuyển Sang ĐB' : 'Xuống Tầng ĐB'} (5s)</button>`
                }
              </div>
            </div>
          `;
        })()
      : `<div class="item-row" style="border-color:rgba(6,182,212,0.4);opacity:0.85">
          <div>
            <strong style="color:#67e8f9">${svgIcon('sparkles')} Tầng Đặc Biệt Bí Ẩn (Mở Ngày 5, 10, 15...)</strong>
            <div class="muted-text">Xoay vòng miễn phí mỗi 5 ngày: Kẻ Lang Thang, Thạch Nhũ, Băng Giá, Sulfur.</div>
            <div class="muted-text">Hiện tại đang đóng • Còn <strong>${daysToNextSpecial === 5 ? 0 : daysToNextSpecial} ngày</strong> nữa mở lại.</div>
          </div>
          <span class="lv-badge">ĐANG ĐÓNG</span>
        </div>`;

    this.genericBody.innerHTML = `
      <div class="elevator-grid">
        <div class="cards-list">
          ${
            this.world.inMine
              ? `<div class="item-row active-row" style="border-color:#F59E0B">
                  <div>
                    <strong style="color:#FBBF24">${svgIcon('flame')} Xưởng Rèn Mặt Đất</strong>
                    <div class="muted-text">Quay về Lò Rèn để nấu quặng, nghỉ ngơi &amp; nạp đầy Oxy.</div>
                  </div>
                  <button class="small-btn amber" id="btn-elev-workshop">${svgIcon('arrow_up')} Về Lò Rèn (5s)</button>
                </div>`
              : ''
          }
          ${specialCardHtml}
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
                  <button class="small-btn" data-preview-tier="${t.tier}">${svgIcon('map')} Bản Đồ</button>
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
          <strong style="color:#f6dfab;display:inline-flex;align-items:center;gap:5px">${svgIcon('map')} ${viewCfg.isSpecial ? viewCfg.shortName : `Bản Đồ Tầng ${viewTier}`} • 120×120 (#${st.worldSeed})</strong>
          <canvas id="elevator-minimap" width="240" height="240" class="minimap-canvas"></canvas>
          <div class="muted-text" style="text-align:center">
            Khám phá: <strong>${exploredPct}%</strong> • Ổ quặng: <strong>${aliveRocks}/${preview.rocks.length}</strong> (hồi 120s)
          </div>
          <div class="minimap-legend">
            <span><i class="leg-dot elev"></i> Thang máy</span>
            <span><i class="leg-dot player"></i> Bạn</span>
            <span><i class="leg-dot ore"></i> Quặng</span>
            <span><i class="leg-dot glow"></i> Gậy sáng</span>
            ${viewTier === 5 ? '<span><i class="leg-dot lava"></i> Lava</span>' : ''}
            ${viewTier === 'sulfur' ? '<span style="color:#fde047"><i class="leg-dot" style="background:#eab308"></i> Axit Sulfur</span>' : ''}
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
        const val = btn.dataset.previewTier;
        this.openMineGate(SPECIAL_TIER_MAP[val] ? val : Number(val));
      });
    });

    this.genericBody.querySelectorAll('[data-select-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.selectTier;
        const tier = SPECIAL_TIER_MAP[val] ? val : Number(val);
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
          this.showToast(`${svgIcon('sparkles')} Đã mở khóa Tầng ${tier}! Bấm Xuống Tầng để đi xuống!`, '#34D399');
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
    const targetTier = isToWorkshop
      ? 0
      : typeof destination === 'string' && SPECIAL_TIER_MAP[destination]
      ? destination
      : Number(destination);
    const tierCfg = !isToWorkshop ? getTierConfig(targetTier) : null;
    const currentFloor = this.world.inMine ? this.world.activeTier : 0;
    const curOrder = !this.world.inMine ? 0 : typeof currentFloor === 'string' ? 6 : Number(currentFloor) || 0;
    const targetOrder = isToWorkshop ? 0 : typeof targetTier === 'string' ? 6 : Number(targetTier) || 1;
    const travelDir = isToWorkshop || targetOrder < curOrder ? 1 : -1;

    this.closeAllModals(true);
    this.controller.setElevatorRiding(true);
    this.world.setElevatorDoors(0, 0);
    this.world.setElevatorTravel(travelDir);
    sound.playElevatorDoor(true);

    this.controller.position.x = Math.max(-1.08, Math.min(1.08, this.controller.position.x));
    this.controller.position.z = Math.max(16.82, Math.min(18.92, this.controller.position.z));

    if (this.elevOverlay) this.elevOverlay.classList.remove('hidden');
    if (this.elevTitle) {
      this.elevTitle.innerHTML = isToWorkshop
        ? `${svgIcon('elevator')} THANG MÁY ĐANG ĐI LÊN XƯỞNG RÈN...`
        : `${svgIcon('elevator')} ĐANG XUỐNG ${tierCfg.name.toUpperCase()}...`;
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
          ? Math.round(curOrder * 60 * (1 - pct / 100))
          : Math.round((curOrder + (targetOrder - curOrder) * (pct / 100)) * 60);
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
          this.showToast(`${svgIcon('flame')} Đã lên tới Xưởng Rèn! Bình Oxy đã nạp đầy.`, '#34D399');
        } else {
          this.world.enterMineTier(targetTier);
          this.controller.position.x = Math.max(-1.08, Math.min(1.08, this.controller.position.x));
          this.controller.position.z = Math.max(16.82, Math.min(18.92, this.controller.position.z));
          if (targetTier === 1) this.controller.refillOxygen();

          const ex = gameState.state.exploration;
          if (ex.leftHandItem === 'none') {
            ex.leftHandItem = gameState._pickDefaultLeftHandItem();
            gameState.save();
          }
          this.controller.refreshViewmodel();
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
    this.genericTitle.innerHTML = `${svgIcon('bag')} Balo &amp; Túi Đồ Thợ Rèn`;
    this.genericModal.classList.remove('hidden');

    const st = gameState.state;
    const ex = st.exploration || {};
    this.genericBody.innerHTML = `
      <div class="rack-tabs">
        <button class="tab-pill ${tab === 'ores' ? 'active' : ''}" id="tab-ores">${svgIcon('ore')} Quặng (${ORES.length} loại)</button>
        <button class="tab-pill ${tab === 'gear' ? 'active' : ''}" id="tab-gear">${svgIcon('sword')} Vũ Khí &amp; Giáp (${st.inventory.length})</button>
        <button class="tab-pill ${tab === 'explore' ? 'active' : ''}" id="tab-explore">${svgIcon('lantern')} Đồ Thám Hiểm</button>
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
                        isHoldingThis ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Cầm Tay`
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
            this.controller.refreshLeftHandViewmodel();
            this.refreshHUD();
            this.closeAllModals();
            this.showToast(`${svgIcon('hand')} Đang cầm ${res.ore.name}! ([X / Ném] để thả hoặc [Balo] để cất)`, '#34D399');
          } else {
            this.showToast(res.reason, '#F87171');
          }
        });
      });
    } else if (tab === 'explore') {
      const holdCons = st.heldTool === 'consumable' ? st.heldConsumableId : null;
      const pickInBar = gameState.isToolInHotbar('pickaxe');
      const hamInBar = gameState.isToolInHotbar('hammer');
      content.innerHTML = `
        <div class="cards-list" style="margin-top:8px">
          <div class="item-row">
            <div>
              <strong>${svgIcon('pickaxe')} Cuốc Đào Thợ Mỏ</strong>
              <div class="muted-text">${!st.tools?.hasPickaxe ? 'Đã ném ra đất! Nhặt lại hoặc nhận tại Ông Chủ Nợ.' : pickInBar ? 'Đang gắn trên thanh Hotbar.' : 'Đang cất trong Balo.'}</div>
            </div>
            <div class="row-actions">
              ${
                st.tools?.hasPickaxe
                  ? `<button class="small-btn ${st.heldTool === 'pickaxe' ? 'cyan' : 'green'}" data-hold-tool="pickaxe">${
                      st.heldTool === 'pickaxe' ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Đưa Lên Hotbar`
                    }</button>`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>${svgIcon('hammer')} Búa Rèn Thủ Công</strong>
              <div class="muted-text">${!st.tools?.hasHammer ? 'Đã ném ra đất! Nhặt lại hoặc nhận tại Ông Chủ Nợ.' : hamInBar ? 'Đang gắn trên thanh Hotbar.' : 'Đang cất trong Balo.'}</div>
            </div>
            <div class="row-actions">
              ${
                st.tools?.hasHammer
                  ? `<button class="small-btn ${st.heldTool === 'hammer' ? 'cyan' : 'green'}" data-hold-tool="hammer">${
                      st.heldTool === 'hammer' ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Đưa Lên Hotbar`
                    }</button>`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>${svgIcon('lantern')} Đèn Dầu Thám Hiểm</strong>
              <div class="muted-text">${ex.hasLantern ? `Nhiên liệu: ${formatMmSs(ex.lanternFuelSec)} / 02:30 • Chỉ có 1 chiếc (chuyển tay phải sẽ bỏ khỏi tay trái)` : 'Chưa mua (Gặp Ông Chủ Nợ -> Đồ Thám Hiểm)'}</div>
            </div>
            <div class="row-actions">
              ${
                ex.hasLantern
                  ? `<button class="small-btn ${holdCons === 'lantern' ? 'cyan' : 'green'}" data-hold-cons="lantern">${
                      holdCons === 'lantern' ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Cầm Tay Phải`
                    }</button>`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>${svgIcon('flashlight')} Đèn Pin Quay Tay</strong>
              <div class="muted-text">${ex.hasFlashlight ? `Năng lượng: ${Math.round(ex.flashlightEnergy || 0)}/${EXPLORATION_SHOP.FLASHLIGHT_MAX_ENERGY} • Chiếu thẳng 12s, giữ Dùng Đồ để quay sạc +25/s` : 'Chưa mua (Gặp Ông Chủ Nợ -> Đồ Thám Hiểm, giá 30,000 G)'}</div>
            </div>
            <div class="row-actions">
              ${
                ex.hasFlashlight
                  ? `<button class="small-btn ${holdCons === 'flashlight' ? 'cyan' : 'green'}" data-hold-cons="flashlight">${
                      holdCons === 'flashlight' ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Cầm Tay Phải`
                    }</button>
                    <button class="small-btn ${ex.flashlightOn ? 'amber' : ''}" id="btn-bag-toggle-flashlight">${ex.flashlightOn ? 'Tắt Đèn' : 'Bật Đèn'}</button>`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>${svgIcon('compass')} La Bàn Thợ Mỏ</strong>
              <div class="muted-text">${ex.hasCompass ? 'Luôn chỉ hướng chính xác về Thang Máy giúp tìm đường thoát khỏi hầm mỏ.' : 'Chưa mua (Gặp Ông Chủ Nợ -> Đồ Thám Hiểm, giá 15,000 G)'}</div>
            </div>
            <div class="row-actions">
              ${
                ex.hasCompass
                  ? `<button class="small-btn ${holdCons === 'compass' ? 'cyan' : 'green'}" data-hold-cons="compass">${
                      holdCons === 'compass' ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Cầm Tay Phải`
                    }</button>`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>${svgIcon('glowstick')} Gậy Phát Sáng (Glowstick)</strong>
              <div class="muted-text">Trong balo: <strong>x${ex.glowsticks || 0} gậy</strong> • Cắm vách hoặc ném để chiếu sáng rực rỡ lâu dài.</div>
            </div>
            <div class="row-actions">
              ${
                (ex.glowsticks || 0) > 0
                  ? `<button class="small-btn ${holdCons === 'glowstick' ? 'cyan' : 'green'}" data-hold-cons="glowstick">${
                      holdCons === 'glowstick' ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Cầm Tay Phải`
                    }</button>`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>${svgIcon('oil')} Chai Dầu Lửa Dự Phòng</strong>
              <div class="muted-text">Trong balo: <strong>x${ex.oilBottles || 0} chai</strong> • Dùng để châm +2p30s cho Đèn Dầu hoặc ném ra đất.</div>
            </div>
            <div class="row-actions">
              ${
                (ex.oilBottles || 0) > 0
                  ? `<button class="small-btn ${holdCons === 'oil_bottle' ? 'cyan' : 'green'}" data-hold-cons="oil_bottle">${
                      holdCons === 'oil_bottle' ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Cầm Tay`
                    }</button>
                    ${ex.hasLantern ? `<button class="small-btn amber" id="btn-bag-use-oil">${svgIcon('oil')} Đổ Vào Đèn</button>` : ''}`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>${svgIcon('medkit')} Bộ Sơ Cứu (Medkit)</strong>
              <div class="muted-text">Trong balo: <strong>x${ex.medkits || 0} hộp</strong> • Thao tác 8s để hồi từ từ +50 HP (Mua giá 10,000 G ở Ông Chủ Nợ).</div>
            </div>
            <div class="row-actions">
              ${
                (ex.medkits || 0) > 0
                  ? `<button class="small-btn ${holdCons === 'medkit' ? 'cyan' : 'green'}" data-hold-cons="medkit">${
                      holdCons === 'medkit' ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Cầm Tay`
                    }</button>
                    <button class="small-btn amber" id="btn-bag-use-medkit">${svgIcon('medkit')} Dùng Ngay (8s)</button>`
                  : ''
              }
            </div>
          </div>

          <div class="item-row">
            <div>
              <strong>${svgIcon('bandage')} Băng Gạc Y Tế</strong>
              <div class="muted-text">Trong balo: <strong>x${ex.bandages || 0} cuộn</strong> • Quấn nhanh 1.5s hồi +35 HP &amp; dập lửa ngay lập tức (Giá 800 G).</div>
            </div>
            <div class="row-actions">
              ${
                (ex.bandages || 0) > 0
                  ? `<button class="small-btn green" id="btn-bag-use-bandage">${svgIcon('bandage')} Quấn Băng (1.5s)</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      `;

      content.querySelectorAll('[data-hold-tool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = gameState.equipToolFromBag(btn.dataset.holdTool);
          if (res.ok) {
            sound.playItemPickup();
            this.controller.refreshViewmodel();
            this.controller.refreshLeftHandViewmodel();
            this.refreshHUD();
            this.closeAllModals();
            this.showToast(`${svgIcon('hand')} Đang cầm ${res.label}! ([X / Ném] để thả)`, '#34D399');
          } else {
            this.showToast(res.reason, '#F87171');
          }
        });
      });

      content.querySelectorAll('[data-hold-cons]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = gameState.equipConsumableFromBag(btn.dataset.holdCons);
          if (res.ok) {
            sound.playItemPickup();
            this.controller.refreshViewmodel();
            this.controller.refreshLeftHandViewmodel();
            this.refreshHUD();
            this.closeAllModals();
            this.showToast(`${svgIcon('hand')} Đang cầm ${res.label} trên tay phải!`, '#34D399');
          } else {
            this.showToast(res.reason, '#F87171');
          }
        });
      });

      document.getElementById('btn-bag-toggle-flashlight')?.addEventListener('click', () => {
        this.controller.toggleFlashlightBeam();
        this.openInventory('explore');
      });

      document.getElementById('btn-bag-use-oil')?.addEventListener('click', () => {
        const res = gameState.useOilBottle(false);
        if (res.ok) {
          sound.playLanternClick();
          this.controller.refreshLeftHandViewmodel();
          this.refreshHUD();
          this.showToast(`${svgIcon('oil')} Đã đổ dầu! Đèn còn ${formatMmSs(res.fuel)}`, '#34D399');
          this.openInventory('explore');
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });

      document.getElementById('btn-bag-use-medkit')?.addEventListener('click', () => {
        this.closeAllModals();
        this.controller.startMedkitUse(false);
      });

      document.getElementById('btn-bag-use-bandage')?.addEventListener('click', () => {
        this.closeAllModals();
        this.controller.startBandageUse();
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
                                equipped ? `${svgIcon('check')} Đang Cầm` : `${svgIcon('hand')} Cầm Tay`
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
          this.controller.refreshLeftHandViewmodel();
          this.refreshHUD();
          this.closeAllModals();
          this.showToast(`${svgIcon('sword')} Đã cầm trang bị lên tay! ([X / Ném] để thả)`, '#38BDF8');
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
