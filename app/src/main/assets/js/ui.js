import { sound } from './audio.js';
import { MINE_TIERS, ORES, ORE_MAP, RARITIES, UPGRADE_DEFS } from './data.js';
import { gameState } from './state.js';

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
    this.toolEl = document.getElementById('hud-tool-label');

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
    document.getElementById('btn-open-bag')?.addEventListener('click', () => this.openInventory());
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

    document.getElementById('btn-swap-tool')?.addEventListener('click', () => {
      gameState.cycleHeldTool();
      this.controller.refreshViewmodel();
      this.refreshHUD();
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

    document.getElementById('btn-reset-data')?.addEventListener('click', () => {
      if (window.confirm('Bạn có chắc muốn xóa toàn bộ dữ liệu (Vàng, Nợ, Quặng, Vũ khí, Nâng cấp) và chơi lại từ đầu?')) {
        gameState.resetAll();
        this.world.refreshDebtSign();
        this.world.refreshAllWallRacks();
        this.world.applyMineTierVisuals(1);
        this.controller.refreshViewmodel();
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

    const toolNames = {
      pickaxe: '⛏️ Cuốc Đào',
      hammer: '🔨 Búa Rèn',
      weapon: '⚔️ Trang Bị',
    };
    if (this.toolEl) this.toolEl.textContent = toolNames[st.heldTool] || '⛏️ Cuốc Đào';
  }

  updateTargetHUD(target, inMine) {
    const tierCfg = MINE_TIERS[gameState.state.activeMineTier - 1];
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
      this.targetTitle.textContent = `🪨 Tảng Đá Tầng ${r.tier}`;
      this.targetHpWrap.classList.remove('hidden');
      const pct = Math.max(0, Math.min(100, (r.hp / r.maxHp) * 100));
      this.targetHpFill.style.width = `${pct}%`;
      this.targetHint.textContent = `HP: ${Math.ceil(r.hp)} / ${r.maxHp} • Chạm [Đào]`;
      this.interactBtn?.classList.remove('pulse');
    } else if (target.type === 'interactable') {
      const inter = target.interactable;
      this.targetTitle.textContent = inter.label;
      this.targetHpWrap.classList.add('hidden');
      this.targetHint.textContent = `[E] ${inter.actionText}`;
      this.interactBtn?.classList.add('pulse');
    }
  }

  spawnOrePopups(ores) {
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
      el.textContent = `+1 ${ore.name} (${r.label})`;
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
    }, 2600);
  }

  isAnyModalOpen() {
    return (
      !this.genericModal.classList.contains('hidden') ||
      !this.settingsModal.classList.contains('hidden') ||
      !document.getElementById('forge-modal').classList.contains('hidden') ||
      !document.getElementById('enhance-modal').classList.contains('hidden')
    );
  }

  closeAllModals() {
    this.genericModal.classList.add('hidden');
    this.settingsModal.classList.add('hidden');
    this.forgeUI.stopAnimations();
    document.getElementById('forge-modal').classList.add('hidden');
    document.getElementById('enhance-modal').classList.add('hidden');
    this.activeModalName = null;
    this.controller.setModalOpen(false);
  }

  handleStationInteract(inter) {
    if (!inter) return;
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

  // ============ ÔNG CHỦ NỢ (DEBT COLLECTOR) ============
  openDebtCollector(highlightId = null) {
    this.controller.setModalOpen(true);
    this.genericTitle.textContent = '💰 Quầy Giao Dịch — Ông Chủ Nợ';
    this.genericModal.classList.remove('hidden');

    const st = gameState.state;
    const ms = gameState.getCurrentDebtMilestone();
    const paidInTier = Math.max(0, ms.amount - st.debtRemaining);
    const pct = Math.min(100, Math.round((paidInTier / ms.amount) * 100));

    this.genericBody.innerHTML = `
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
        this.openDebtCollector();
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
          this.openDebtCollector();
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
          this.openDebtCollector();
        }
      });
    });
  }

  // ============ BÀN NÂNG CẤP 4 CHỈ SỐ ============
  openUpgradeTable() {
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

  // ============ CỔNG HẦM MỎ (5 TẦNG ĐỘ SÂU) ============
  openMineGate() {
    this.genericTitle.textContent = '⛏️ Hầm Mỏ 5 Tầng Độ Sâu';
    this.genericModal.classList.remove('hidden');

    const st = gameState.state;
    this.genericBody.innerHTML = `
      <div class="cards-list">
        ${MINE_TIERS.map((t) => {
          const unlocked = t.tier <= st.unlockedMineTier;
          const active = t.tier === st.activeMineTier;
          const canUnlock = t.tier === st.unlockedMineTier + 1 && st.gold >= t.unlockCost;
          return `
            <div class="item-row ${active ? 'active-row' : ''}">
              <div>
                <strong style="color:${t.crystalColor}">${t.name}</strong>
                <div class="muted-text">${t.subtitle} • Máu đá: ${t.rockHp}</div>
                <div class="muted-text">Tỉ lệ rơi: Phổ thông ${t.rarityWeights.common}% | Khá ${t.rarityWeights.uncommon}% | Hiếm ${t.rarityWeights.rare}% | Thần thoại ${t.rarityWeights.mythic}%</div>
              </div>
              <div>
                ${
                  active
                    ? '<span class="lv-badge">ĐANG Ở TẦNG NÀY</span>'
                    : unlocked
                    ? `<button class="small-btn green" data-select-tier="${t.tier}">Chuyển Tới</button>`
                    : `<button class="small-btn ${canUnlock ? 'amber' : ''}" data-unlock-tier="${t.tier}" ${
                        t.tier > st.unlockedMineTier + 1 ? 'disabled' : ''
                      }>Mở Khóa (${t.unlockCost.toLocaleString()} G)</button>`
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    this.genericBody.querySelectorAll('[data-select-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = Number(btn.dataset.selectTier);
        if (gameState.setActiveMineTier(tier)) {
          this.world.applyMineTierVisuals(tier);
          this.onMineTierChanged?.(tier);
          this.showToast(`Đã xuống Tầng ${tier}!`, '#34D399');
          this.closeAllModals();
        }
      });
    });

    this.genericBody.querySelectorAll('[data-unlock-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tier = Number(btn.dataset.unlockTier);
        const res = gameState.unlockMineTier(tier);
        if (res.ok) {
          sound.playEnhanceSuccess(3);
          this.world.applyMineTierVisuals(tier);
          this.onMineTierChanged?.(tier);
          this.showToast(`🎉 Đã mở khóa Tầng ${tier}!`, '#34D399');
          this.openMineGate();
        } else {
          this.showToast(res.reason, '#F87171');
        }
      });
    });
  }

  // ============ TÚI ĐỒ & KHO QUẶNG ============
  openInventory(tab = 'ores') {
    this.closeAllModals();
    this.controller.setModalOpen(true);
    this.genericTitle.textContent = '🎒 Túi Đồ Thợ Rèn';
    this.genericModal.classList.remove('hidden');

    const st = gameState.state;
    this.genericBody.innerHTML = `
      <div class="rack-tabs">
        <button class="tab-pill ${tab === 'ores' ? 'active' : ''}" id="tab-ores">🪨 Quặng (21 loại)</button>
        <button class="tab-pill ${tab === 'gear' ? 'active' : ''}" id="tab-gear">⚔️ Vũ Khí & Giáp (${st.inventory.length})</button>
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
            return `
              <div class="ore-bag-card ${count === 0 ? 'empty' : ''}" style="border-color:${r.border}">
                <div class="ore-head">
                  <span class="dot" style="background:${o.color}"></span>
                  <strong style="color:${r.color}">${o.name}</strong>
                </div>
                <div class="muted-text">${r.label} • x${count}</div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      content.innerHTML =
        st.inventory.length === 0
          ? '<p class="muted-text">Chưa có món đồ nào. Hãy rèn tại Lò Rèn!</p>'
          : `<div class="cards-list">
              ${st.inventory
                .map((it) => {
                  const plus = it.enhanceLevel > 0 ? `+${it.enhanceLevel}` : '';
                  const equipped = st.equippedItemId === it.id;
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
                                equipped ? 'Đang Cầm' : 'Cầm Tay'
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
          this.controller.refreshViewmodel();
          this.openInventory('gear');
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
  }
}
