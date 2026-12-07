import { sound } from './audio.js';
import { svgIcon } from './icons.js';
import { gameState, generateRandomWorldSeed } from './state.js';

const HUD_LABELS = {
  joy: 'Cần Điều Hướng (Joystick)',
  mine: 'Nút Đào / Đập',
  interact: 'Nút Tương Tác',
  jump: 'Nút Nhảy',
  crouch: 'Nút Ngồi / Đứng',
  sprint: 'Nút Đi Bộ / Chạy',
  use: 'Nút Dùng Đồ',
  hotbar: 'Thanh Trang Bị (4 Ô)',
  vitals: 'Đồng Hồ Máu & Thể Lực',
  swap_left: 'Nút Đổi Tay Trái',
  throw: 'Nút Ném Đồ',
  bandage: 'Nút Băng Gạc (Bandage)',
  stow_bag: 'Nút Cất Balo',
  bag: 'Nút Balo',
  settings: 'Nút Cài Đặt',
};

const SETTINGS_META = {
  graphicsQuality: {
    title: 'Chất Lượng Đồ Họa',
    desc: 'Điều chỉnh độ phân giải kết xuất 3D và mật độ ánh sáng trong xưởng rèn & hang động. Giảm xuống Trung Bình hoặc Thấp giúp giữ mượt 60 FPS trên máy yếu.',
  },
  fov: {
    title: 'Góc Nhìn Camera (FOV)',
    desc: 'Mở rộng hoặc thu hẹp tầm nhìn góc thứ nhất. Giá trị chuẩn khuyến nghị từ 72° đến 85°.',
  },
  brightness: {
    title: 'Độ Sáng Thế Giới 3D (Brightness)',
    desc: 'Điều chỉnh độ sáng và phơi sáng của riêng cảnh 3D (Xưởng Rèn & Hầm Mỏ) từ 50% đến 200%, giữ nguyên độ nét của các nút HUD.',
  },
  fullscreen: {
    title: 'Chế Độ Toàn Màn Hình',
    desc: 'Ẩn thanh điều hướng hệ thống để tận dụng toàn bộ không gian màn hình khi rèn đồ và thám hiểm mỏ.',
  },
  sensitivity: {
    title: 'Độ Nhạy Xoay Camera',
    desc: 'Tăng hoặc giảm tốc độ xoay góc nhìn khi vuốt màn hình cảm ứng hoặc di chuyển chuột.',
  },
  alwaysShowTouch: {
    title: 'Hiển Thị Nút Cảm Ứng',
    desc: 'Luôn hiển thị Joystick và các nút thao tác trên màn hình, hoặc chỉ tự động bật khi phát hiện chạm cảm ứng.',
  },
  sprintMode: {
    title: 'Trạng Thái Chạy Nhanh',
    desc: 'Chuyển nhanh giữa Đi Bộ tiết kiệm bước hoặc Chạy Nhanh để di chuyển dọc các đường hầm dài.',
  },
  soundEnabled: {
    title: 'Âm Thanh Trò Chơi',
    desc: 'Bật hoặc tắt toàn bộ hiệu ứng tiếng búa đập, tiếng cuốc đá, tiếng lửa lò và âm thanh giao diện.',
  },
  sfxVolume: {
    title: 'Âm Lượng Hiệu Ứng (SFX)',
    desc: 'Điều chỉnh cường độ âm thanh tổng thể từ 0% đến 100% cho loa ngoài hoặc tai nghe.',
  },
  hudGlobalScale: {
    title: 'Kích Thước Nút Chung',
    desc: 'Phóng to hoặc thu nhỏ đồng loạt toàn bộ nút bấm HUD trên màn hình.',
  },
  hudOpacity: {
    title: 'Độ Đậm Nút HUD',
    desc: 'Điều chỉnh độ trong suốt của các nút điều khiển cảm ứng để nhìn rõ cảnh hang động phía sau.',
  },
  hudEditorBtn: {
    title: 'Chỉnh Vị Trí & Cỡ Từng Nút',
    desc: 'Mở chế độ kéo-thả trực tiếp trên màn hình. Bạn có thể kéo từng nút (kể cả Joystick) đến bất kỳ vị trí nào và chỉnh kích thước riêng.',
  },
  hudResetBtn: {
    title: 'Khôi Phục Bố Cục Mặc Định',
    desc: 'Đưa tất cả các nút cảm ứng, nút Balo, Cài Đặt và Joystick trở về vị trí ban đầu.',
  },
  playerName: {
    title: 'Tên Thợ Rèn',
    desc: 'Tên hiển thị trên bảng tên 3D phía trên nhân vật của bạn khi chơi mạng cùng bạn bè.',
  },
  worldSeed: {
    title: 'Hạt Giống Thế Giới (World Seed)',
    desc: 'Mã định danh tạo cấu trúc 5 tầng hang động, vị trí quặng và rương báu. Hai người chơi cùng Seed sẽ vào chung bản đồ.',
  },
  returnMenu: {
    title: 'Về Menu Chính',
    desc: 'Lưu tiến độ hiện tại và quay trở lại màn hình tiêu đề ngoài game để chọn Chơi Mới hoặc Chơi Mạng.',
  },
  resetData: {
    title: 'Đặt Lại Toàn Bộ Dữ Liệu',
    desc: 'Xóa sạch vàng, nợ, quặng, trang bị đã rèn và nâng cấp để bắt đầu lại từ con số 0.',
  },
};

export class MenuAndSettingsController {
  constructor({
    world,
    controller,
    multiplayer,
    onEnterGame,
    onReturnMainMenu,
    onFovChange,
    onBrightnessChange,
    onGraphicsQualityChange,
    onResetWorldRequested,
    onNewSeedRequested,
    onRefreshHUD,
    onRefreshTouch,
    onShowToast,
    onConfirmContract,
    onTestModeEntered,
    onExitTestModeReset,
  }) {
    this.world = world;
    this.controller = controller;
    this.multiplayer = multiplayer;
    this.onEnterGame = onEnterGame;
    this.onReturnMainMenu = onReturnMainMenu;
    this.onFovChange = onFovChange;
    this.onBrightnessChange = onBrightnessChange;
    this.onGraphicsQualityChange = onGraphicsQualityChange;
    this.onResetWorldRequested = onResetWorldRequested;
    this.onNewSeedRequested = onNewSeedRequested;
    this.onRefreshHUD = onRefreshHUD;
    this.onRefreshTouch = onRefreshTouch;
    this.onShowToast = onShowToast;
    this.onConfirmContract = onConfirmContract;
    this.onTestModeEntered = onTestModeEntered;
    this.onExitTestModeReset = onExitTestModeReset;

    this.activeSettingsCat = 'display';
    this.focusedKey = 'graphicsQuality';
    this.inMainMenu = true;
    this.activeSubscreen = null; // null | 'new' | 'continue' | 'multi'
    this.isEditingHud = false;
    this.selectedHudId = 'mine';
    this._latestOffer = '';
    this._latestAnswer = '';

    this.mainMenuOverlay = document.getElementById('main-menu-overlay');
    this.menuSubpanel = document.getElementById('menu-subpanel');
    this.menuSubTitle = document.getElementById('menu-sub-title');
    this.menuSubBody = document.getElementById('menu-sub-body');

    this.settingsModal = document.getElementById('settings-modal');
    this.settingsCatRail = document.getElementById('settings-cat-rail');
    this.settingsListEl = document.getElementById('settings-options-list');

    this.hudEditorOverlay = document.getElementById('hud-editor-overlay');
    this.hudEditorSelectedEl = document.getElementById('hud-editor-selected');
    this.hudEditorScaleSlider = document.getElementById('hud-editor-scale');
    this.hudEditorScaleVal = document.getElementById('hud-editor-scale-val');
    this.hudEditorOpacitySlider = document.getElementById('hud-editor-opacity');
    this.hudEditorOpacityVal = document.getElementById('hud-editor-opacity-val');

    this._bindMainMenu();
    this._bindSettingsEvents();
    this._bindHudEditorEvents();
    this.applyHudLayout();
    this.openMainMenu();
  }

  // =========================================================================
  // MAIN MENU & SUB-SCREENS
  // =========================================================================
  _bindMainMenu() {
    const btnNew = document.getElementById('menu-btn-new');
    const btnCont = document.getElementById('menu-btn-continue');
    const btnMulti = document.getElementById('menu-btn-multi');
    const btnTest = document.getElementById('menu-btn-test');
    const buttons = [btnNew, btnCont, btnMulti, btnTest].filter(Boolean);

    const selectBtn = (btn) => {
      buttons.forEach((b) => b.classList.toggle('selected', b === btn));
    };

    buttons.forEach((btn) => {
      btn.addEventListener('pointerenter', () => selectBtn(btn));
    });

    btnNew?.addEventListener('click', () => {
      sound.init();
      sound.playUiSelect();
      selectBtn(btnNew);
      this.openMenuSubscreen('new');
    });

    btnCont?.addEventListener('click', () => {
      sound.init();
      sound.playUiSelect();
      selectBtn(btnCont);
      this.openMenuSubscreen('continue');
    });

    btnMulti?.addEventListener('click', () => {
      sound.init();
      sound.playUiSelect();
      selectBtn(btnMulti);
      this.openMenuSubscreen('multi');
    });

    btnTest?.addEventListener('click', () => {
      sound.init();
      sound.playUiSelect();
      selectBtn(btnTest);
      gameState.enterTestMode();
      this.onTestModeEntered?.();
      this.enterGame();
      this.onShowToast?.(`${svgIcon('wrench')} Đã vào Chế Độ TEST MODE (Save riêng)!`, '#22D3EE');
    });

    document.getElementById('btn-menu-sub-back')?.addEventListener('click', () => {
      sound.playUiSelect();
      this.closeMenuSubscreen();
    });
  }

  openMainMenu() {
    if (gameState.isTestMode) {
      gameState.exitTestMode();
      this.onExitTestModeReset?.();
    }
    this.inMainMenu = true;
    this.closeMenuSubscreen();
    this.settingsModal?.classList.add('hidden');
    this.mainMenuOverlay?.classList.remove('hidden');
    document.body.classList.add('in-main-menu');
    this.controller.setMainMenuActive(true);
    this.controller.setModalOpen(false);

    const contBtn = document.getElementById('menu-btn-continue');
    const saveHint = document.getElementById('menu-save-hint');
    const hasSave = gameState.hasSaveFile;
    if (contBtn) {
      contBtn.classList.toggle('muted-disabled', !hasSave);
    }
    if (saveHint) {
      const st = gameState.state;
      saveHint.textContent = hasSave
        ? `Hồ sơ: ${st.settings.playerName || 'Thợ Rèn'} • ${st.gold.toLocaleString()} G • Tầng ${st.unlockedMineTier}/5 • Seed #${st.worldSeed}`
        : 'Chưa có dữ liệu lưu cũ • Chọn CHƠI MỚI để bắt đầu hành trình!';
    }
  }

  enterGame() {
    this.inMainMenu = false;
    this.closeMenuSubscreen();
    this.mainMenuOverlay?.classList.add('hidden');
    document.body.classList.remove('in-main-menu');
    this.controller.setMainMenuActive(false);
    this.controller.setModalOpen(false);
    this.applyHudLayout();
    this.onRefreshTouch?.();
    this.onRefreshHUD?.();
    this.onEnterGame?.();
  }

  closeMenuSubscreen() {
    this.activeSubscreen = null;
    this.menuSubpanel?.classList.add('hidden');
  }

  openMenuSubscreen(type) {
    this.activeSubscreen = type;
    if (!this.menuSubpanel || !this.menuSubBody) return;
    this.menuSubpanel.classList.remove('hidden');

    if (type === 'new') {
      this._renderNewPlaySubscreen();
    } else if (type === 'continue') {
      this._renderContinueSubscreen();
    } else if (type === 'multi') {
      this._renderMultiplayerSubscreen(this.menuSubBody, true);
    }
  }

  _renderNewPlaySubscreen() {
    this.menuSubTitle.textContent = 'KHỞI TẠO XƯỞNG MỚI';
    const st = gameState.state;
    let chosenDiff = 'normal';
    const defaultSeed = generateRandomWorldSeed();

    this.menuSubBody.innerHTML = `
      <div class="subscreen-grid">
        <div class="subscreen-card">
          <h3>Hồ Sơ Thợ Rèn &amp; Mỏ</h3>
          <div class="rpg-row focused">
            <span class="rpg-row-label">Tên Thợ Rèn</span>
            <input type="text" id="np-player-name" class="rpg-input" maxlength="18" value="${(st.settings.playerName || 'Thợ Rèn').replace(/"/g, '&quot;')}" />
          </div>
          <div class="rpg-row">
            <span class="rpg-row-label">Mã Hạt Giống (World Seed)</span>
            <div class="rpg-row-control">
              <input type="text" id="np-seed-input" class="rpg-input" style="width:110px" maxlength="12" value="${defaultSeed}" />
              <button class="small-btn" id="np-rand-seed" aria-label="Ngẫu nhiên Seed">${svgIcon('dice')}</button>
            </div>
          </div>
          <div class="rpg-row">
            <span class="rpg-row-label">Chế Độ Khởi Đầu</span>
            <div class="rpg-row-control">
              <button class="tab-pill" data-np-diff="relaxed">Thư Giãn</button>
              <button class="tab-pill active" data-np-diff="normal">Chuẩn</button>
              <button class="tab-pill" data-np-diff="hardcore">Khắc Nghiệt</button>
            </div>
          </div>
          ${
            gameState.hasSaveFile
              ? `<div class="outcome-banner warn" style="font-size:12px">${svgIcon('warning')} Tạo xưởng mới sẽ ghi đè dữ liệu lưu hiện tại (${st.gold.toLocaleString()} G, ${st.inventory.length} trang bị).</div>`
              : ''
          }
        </div>
        <div class="subscreen-card">
          <h3>Chi Tiết Khởi Đầu</h3>
          <p class="muted-text" id="np-diff-desc">Chuẩn Thợ Rèn: Khởi đầu với 150 G, khế ước nợ 10,000 G và túi quặng đồng/sắt non cơ bản.</p>
          <div class="stat-pills" style="justify-content:flex-start">
            <span>${svgIcon('pickaxe')} 5 Tầng hang đa giác</span>
            <span>${svgIcon('flame')} 6 Bước rèn thủ công</span>
            <span>${svgIcon('sparkles')} Đe cường hóa +10</span>
          </div>
          <button class="big-action-btn orange" id="btn-np-launch" style="margin-top:auto">${svgIcon('flame')} KHỞI HÀNH NGAY</button>
        </div>
      </div>
    `;

    const descMap = {
      relaxed: 'Thư Giãn: Nhận sẵn 450 G, thêm quặng Đồng/Sắt và 2 Gậy Phát Sáng để khám phá thoải mái.',
      normal: 'Chuẩn Thợ Rèn: Khởi đầu với 150 G, khế ước nợ 10,000 G và túi quặng cơ bản.',
      hardcore: 'Khắc Nghiệt: Chỉ 60 G vốn ban đầu và món nợ khởi điểm 15,000 G đầy thử thách.',
    };

    this.menuSubBody.querySelectorAll('[data-np-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        chosenDiff = btn.dataset.npDiff;
        sound.playUiSelect();
        this.menuSubBody.querySelectorAll('[data-np-diff]').forEach((b) => b.classList.toggle('active', b === btn));
        const dEl = document.getElementById('np-diff-desc');
        if (dEl) dEl.textContent = descMap[chosenDiff];
      });
    });

    document.getElementById('np-rand-seed')?.addEventListener('click', () => {
      const inp = document.getElementById('np-seed-input');
      if (inp) inp.value = generateRandomWorldSeed();
    });

    document.getElementById('btn-np-launch')?.addEventListener('click', () => {
      const pName = document.getElementById('np-player-name')?.value || 'Thợ Rèn';
      const seedVal = document.getElementById('np-seed-input')?.value || generateRandomWorldSeed();
      gameState.startNewGame({ seed: seedVal, difficulty: chosenDiff, playerName: pName });
      this.onResetWorldRequested?.();
      this.enterGame();
      this.onShowToast?.(`${svgIcon('flame')} Chào mừng ${gameState.state.settings.playerName} đến Xưởng Rèn!`, '#FBBF24');
    });
  }

  _renderContinueSubscreen() {
    this.menuSubTitle.textContent = 'TIẾP TỤC HÀNH TRÌNH';
    const st = gameState.state;
    const ms = gameState.getCurrentDebtMilestone();
    const hasSave = gameState.hasSaveFile;

    this.menuSubBody.innerHTML = `
      <div class="subscreen-grid">
        <div class="subscreen-card">
          <h3>Hồ Sơ Lưu Hiện Tại</h3>
          <div class="rpg-row focused">
            <span class="rpg-row-label">Thợ Rèn</span>
            <strong>${st.settings.playerName || 'Thợ Rèn'}</strong>
          </div>
          <div class="rpg-row">
            <span class="rpg-row-label">Vàng Trong Túi</span>
            <strong style="color:#FBBF24">${st.gold.toLocaleString()} G</strong>
          </div>
          <div class="rpg-row">
            <span class="rpg-row-label">Khế Ước Nợ (${ms.title})</span>
            <strong style="color:#FCA5A5">Còn ${st.debtRemaining.toLocaleString()} G</strong>
          </div>
          <div class="rpg-row">
            <span class="rpg-row-label">Tiến Độ Hầm Mỏ</span>
            <strong style="color:#6EE7B7">Mở Tầng ${st.unlockedMineTier}/5 • Seed #${st.worldSeed}</strong>
          </div>
        </div>
        <div class="subscreen-card">
          <h3>Thành Tích Xưởng Rèn</h3>
          <div class="rpg-row">
            <span class="rpg-row-label">Số Trang Bị Trong Balo</span>
            <strong>${st.inventory.length} món</strong>
          </div>
          <div class="rpg-row">
            <span class="rpg-row-label">Đá Đã Đào / Đồ Đã Rèn</span>
            <strong>${st.lifetimeStats.rocksBroken} / ${st.lifetimeStats.itemsForged}</strong>
          </div>
          <div class="rpg-row">
            <span class="rpg-row-label">Cường Hóa Cao Nhất</span>
            <strong style="color:#C084FC">+${st.lifetimeStats.maxEnhance}</strong>
          </div>
          ${
            !hasSave
              ? '<div class="muted-text">Chưa có bản lưu trước đó — vào game sẽ tự tạo hồ sơ mới.</div>'
              : ''
          }
          <button class="big-action-btn cyan" id="btn-cont-enter" style="margin-top:auto">${svgIcon('anvil')} VÀO XƯỞNG RÈN</button>
        </div>
      </div>
    `;

    document.getElementById('btn-cont-enter')?.addEventListener('click', () => {
      sound.playUiSelect();
      this.enterGame();
    });
  }

  // Shared Multiplayer Lobby renderer (used both from Main Menu and in-game MP badge)
  renderMultiplayerPanel(targetEl, showEnterGameBtn = false) {
    this._renderMultiplayerSubscreen(targetEl, showEnterGameBtn);
  }

  _renderMultiplayerSubscreen(container, showEnterGameBtn) {
    if (this.menuSubTitle && container === this.menuSubBody) {
      this.menuSubTitle.textContent = 'CHƠI MẠNG P2P (KHÔNG CẦN SERVER)';
    }
    const mp = this.multiplayer;
    const summary = mp.getStatusSummary();
    const peers = mp.getPeersList();

    container.innerHTML = `
      <div class="subscreen-grid">
        <div class="subscreen-card">
          <h3>1. Kết Nối Nhanh Cùng Thiết Bị (Nhiều Tab)</h3>
          <div class="rpg-row">
            <span class="rpg-row-label">Tên Của Bạn</span>
            <input type="text" id="mp-name-input" class="rpg-input" style="width:150px" maxlength="18" value="${(gameState.state.settings.playerName || 'Thợ Rèn').replace(/"/g, '&quot;')}" />
          </div>
          <div class="rpg-row">
            <span class="rpg-row-label">Mã Phòng Tab (VD: HAM1)</span>
            <div class="rpg-row-control">
              <input type="text" id="mp-tab-room" class="rpg-input" style="width:82px;text-transform:uppercase" maxlength="10" value="${summary.roomCode || 'HAM1'}" />
              <button class="small-btn green" id="btn-mp-tab-host">Tạo</button>
              <button class="small-btn cyan" id="btn-mp-tab-join">Vào</button>
            </div>
          </div>

          <h3 style="margin-top:6px">2. Kết Nối Từ Xa P2P (WebRTC DataChannel)</h3>
          <div class="row-actions" style="justify-content:flex-start">
            <button class="small-btn amber" id="btn-mp-rtc-offer">${svgIcon('signal')} Tạo Mã Mời (Chủ Phòng)</button>
            <button class="small-btn cyan" id="btn-mp-rtc-join">${svgIcon('link')} Nhập Mã Mời (Khách)</button>
          </div>
          <textarea id="mp-signal-box" class="mp-textarea" placeholder="Mã Offer / Answer WebRTC (TR1:...) hiển thị hoặc dán tại đây...">${this._latestAnswer || this._latestOffer}</textarea>
          <div class="row-actions" style="justify-content:flex-start">
            <button class="small-btn" id="btn-mp-copy-signal">${svgIcon('copy')} Sao Chép Mã</button>
            <button class="small-btn purple" id="btn-mp-accept-answer">${svgIcon('check')} Chủ Phòng: Dán Answer &amp; Kết Nối</button>
          </div>
        </div>

        <div class="subscreen-card">
          <h3>Trạng Thái Phòng &amp; Đồng Đội (${peers.length + 1})</h3>
          <div class="outcome-banner ${summary.connected ? 'success' : 'warn'}" style="font-size:12px">
            ${
              summary.connected
                ? `<span class="dot" style="background:#4ADE80"></span> Đã kết nối (${summary.mode === 'broadcast' ? 'Tab Cùng Máy' : 'WebRTC P2P'}) • Seed #${summary.worldSeed}`
                : `<span class="dot" style="background:#94A3B8"></span> Chế độ Ngoại Tuyến • Tạo phòng hoặc tham gia ở cột bên trái`
            }
          </div>
          <div class="cards-list" id="mp-peers-list" style="max-height:130px;overflow-y:auto">
            <div class="mp-peer-pill">
              <span>${svgIcon('anvil')} <strong>${gameState.state.settings.playerName || 'Thợ Rèn'}</strong> (Bạn)</span>
              <span class="lv-badge">${summary.role === 'host' ? 'Chủ Phòng' : summary.role === 'guest' ? 'Khách' : 'Sẵn Sàng'}</span>
            </div>
            ${peers
              .map(
                (p) => `
              <div class="mp-peer-pill">
                <span>${svgIcon('pickaxe')} <strong>${p.name}</strong></span>
                <span class="muted-text">${p.inMine ? `Tầng ${p.tier}` : 'Xưởng Rèn'}</span>
              </div>`
              )
              .join('')}
          </div>
          <div class="rpg-row" style="padding:4px 8px">
            <input type="text" id="mp-chat-input" class="rpg-input" style="flex:1;min-height:34px" placeholder="Nhắn tin nhanh cho đồng đội..." />
            <button class="small-btn cyan" id="btn-mp-send-chat" ${!summary.connected ? 'disabled' : ''}>Gửi</button>
          </div>
          <div class="row-actions" style="margin-top:auto;justify-content:space-between">
            <button class="small-btn danger" id="btn-mp-disconnect" ${!summary.connected ? 'disabled' : ''}>Ngắt Kết Nối</button>
            ${
              showEnterGameBtn
                ? `<button class="big-action-btn orange" id="btn-mp-enter-world">${svgIcon('pickaxe')} VÀO GAME CHUNG</button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    const syncName = () => {
      const n = document.getElementById('mp-name-input')?.value?.trim() || 'Thợ Rèn';
      gameState.state.settings.playerName = n.slice(0, 18);
      gameState.save();
      mp.setLocalName(gameState.state.settings.playerName);
      return gameState.state.settings.playerName;
    };

    const connectTabRoom = (asHost) => {
      try {
        const name = syncName();
        const code = document.getElementById('mp-tab-room')?.value || 'HAM1';
        mp.startLocalTabRoom(code, gameState.state.worldSeed, name, asHost);
        this.onShowToast?.(
          asHost
            ? `${svgIcon('globe')} Đã tạo phòng Tab "${mp.roomCode}"! Mở tab khác và bấm Vào cùng mã để chơi chung.`
            : `${svgIcon('globe')} Đã vào phòng Tab "${mp.roomCode}"! Đang đồng bộ với chủ phòng...`,
          '#34D399'
        );
        this._renderMultiplayerSubscreen(container, showEnterGameBtn);
      } catch (err) {
        this.onShowToast?.(err.message, '#F87171');
      }
    };

    document.getElementById('btn-mp-tab-host')?.addEventListener('click', () => connectTabRoom(true));
    document.getElementById('btn-mp-tab-join')?.addEventListener('click', () => connectTabRoom(false));

    document.getElementById('btn-mp-rtc-offer')?.addEventListener('click', async () => {
      const box = document.getElementById('mp-signal-box');
      if (box) box.value = 'Đang tạo mã mời P2P (ICE)...';
      try {
        const name = syncName();
        const offer = await mp.createHostOffer(gameState.state.worldSeed, name);
        this._latestOffer = offer;
        this._latestAnswer = '';
        if (box) box.value = offer;
        this.onShowToast?.(`${svgIcon('signal')} Đã tạo mã Offer! Hãy sao chép gửi cho bạn bè.`, '#FBBF24');
      } catch (err) {
        if (box) box.value = '';
        this.onShowToast?.(`Lỗi tạo mã WebRTC: ${err.message}`, '#F87171');
      }
    });

    document.getElementById('btn-mp-rtc-join')?.addEventListener('click', async () => {
      const box = document.getElementById('mp-signal-box');
      const raw = box?.value?.trim();
      if (!raw) {
        this.onShowToast?.('Hãy dán mã Offer (TR1:...) của chủ phòng vào ô mã trước!', '#F87171');
        return;
      }
      try {
        const name = syncName();
        const { answerCode, hostName, seed } = await mp.joinWithHostOffer(raw, name);
        this._latestAnswer = answerCode;
        if (box) box.value = answerCode;
        this.onShowToast?.(`${svgIcon('link')} Đã ghép với ${hostName} (Seed #${seed})! Gửi mã Answer vừa tạo lại cho chủ phòng.`, '#34D399');
      } catch (err) {
        this.onShowToast?.(`Mã Offer không hợp lệ: ${err.message}`, '#F87171');
      }
    });

    document.getElementById('btn-mp-accept-answer')?.addEventListener('click', async () => {
      const raw = document.getElementById('mp-signal-box')?.value?.trim();
      if (!raw) {
        this.onShowToast?.('Hãy dán mã Answer của khách vào ô mã!', '#F87171');
        return;
      }
      try {
        const guest = await mp.acceptGuestAnswer(raw);
        this.onShowToast?.(`${svgIcon('check')} Đang hoàn tất kết nối P2P với ${guest}!`, '#34D399');
        this._renderMultiplayerSubscreen(container, showEnterGameBtn);
      } catch (err) {
        this.onShowToast?.(`Lỗi nhận Answer: ${err.message}`, '#F87171');
      }
    });

    document.getElementById('btn-mp-copy-signal')?.addEventListener('click', async () => {
      const val = document.getElementById('mp-signal-box')?.value?.trim();
      if (!val) return;
      try {
        await navigator.clipboard?.writeText(val);
        this.onShowToast?.(`${svgIcon('copy')} Đã sao chép mã P2P!`, '#38BDF8');
      } catch (_e) {
        document.getElementById('mp-signal-box')?.select();
        this.onShowToast?.('Hãy nhấn giữ để chép mã trong ô.', '#FBBF24');
      }
    });

    document.getElementById('btn-mp-send-chat')?.addEventListener('click', () => {
      syncName();
      const inp = document.getElementById('mp-chat-input');
      if (inp && mp.sendChat(inp.value)) {
        this.onShowToast?.(`${svgIcon('chat')} Bạn: ${inp.value.trim()}`, '#38BDF8');
        inp.value = '';
      }
    });

    document.getElementById('btn-mp-disconnect')?.addEventListener('click', () => {
      mp.disconnect();
      this._latestOffer = '';
      this._latestAnswer = '';
      this.onShowToast?.('Đã ngắt kết nối phòng chơi mạng.', '#94A3B8');
      this._renderMultiplayerSubscreen(container, showEnterGameBtn);
    });

    document.getElementById('btn-mp-enter-world')?.addEventListener('click', () => {
      syncName();
      this.enterGame();
    });
  }

  refreshMultiplayerBadge() {
    const badge = document.getElementById('hud-mp-badge');
    const txt = document.getElementById('hud-mp-text');
    const sum = this.multiplayer.getStatusSummary();
    if (badge && txt) {
      badge.classList.toggle('hidden', !sum.connected);
      if (sum.connected) {
        txt.textContent = `${sum.roomCode || 'P2P'} • ${sum.peerCount + 1} người`;
      }
    }
    if (this.activeSubscreen === 'multi' && this.menuSubBody && !this.menuSubpanel?.classList.contains('hidden')) {
      const peersList = document.getElementById('mp-peers-list');
      if (peersList) {
        const peers = this.multiplayer.getPeersList();
        peersList.innerHTML = `
          <div class="mp-peer-pill">
            <span>${svgIcon('anvil')} <strong>${gameState.state.settings.playerName || 'Thợ Rèn'}</strong> (Bạn)</span>
            <span class="lv-badge">${sum.role === 'host' ? 'Chủ Phòng' : 'Khách'}</span>
          </div>
          ${peers
            .map(
              (p) => `
            <div class="mp-peer-pill">
              <span>${svgIcon('pickaxe')} <strong>${p.name}</strong></span>
              <span class="muted-text">${p.inMine ? `Tầng ${p.tier}` : 'Xưởng Rèn'}</span>
            </div>`
            )
            .join('')}
        `;
      }
    }
  }

  // =========================================================================
  // DARK RPG 3-COLUMN SETTINGS
  // =========================================================================
  _bindSettingsEvents() {
    this.settingsCatRail?.querySelectorAll('[data-set-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playUiSelect();
        this.activeSettingsCat = btn.dataset.setCat;
        this.renderSettings();
      });
    });
  }

  openSettings() {
    this.controller.setModalOpen(true);
    this.settingsModal?.classList.remove('hidden');
    this.renderSettings();
  }

  _setFocusDescription(key, currentValText = '') {
    this.focusedKey = key;
    const meta = SETTINGS_META[key] || { title: 'Cài Đặt', desc: 'Tùy chỉnh hệ thống.' };
    const tEl = document.getElementById('set-desc-title');
    const bEl = document.getElementById('set-desc-body');
    const vEl = document.getElementById('set-desc-val');
    if (tEl) tEl.textContent = meta.title;
    if (bEl) bEl.textContent = meta.desc;
    if (vEl) {
      vEl.textContent = currentValText ? `Giá trị hiện tại: ${currentValText}` : '';
      vEl.classList.toggle('hidden', !currentValText);
    }
    this.settingsListEl?.querySelectorAll('.rpg-row').forEach((r) => {
      r.classList.toggle('focused', r.dataset.metaKey === key);
    });
  }

  _updateGpuLoadMeter() {
    const q = gameState.state.settings.graphicsQuality || 'high';
    const box = document.getElementById('settings-gpu-load');
    const lbl = document.getElementById('gpu-load-label');
    const bars = document.getElementById('gpu-load-bars');
    if (!box || !lbl || !bars) return;
    const cfg = {
      low: { text: 'Nhẹ (Tiết Kiệm Pin)', bars: 2 },
      medium: { text: 'Cân Bằng', bars: 3 },
      high: { text: 'Cao (Sắc Nét)', bars: 4 },
    }[q] || { text: 'Cao', bars: 4 };
    lbl.textContent = cfg.text;
    bars.querySelectorAll('i').forEach((el, idx) => {
      el.classList.toggle('on', idx < cfg.bars);
    });
  }

  renderSettings() {
    const s = gameState.state.settings;
    const seedHead = document.getElementById('set-header-seed');
    if (seedHead) seedHead.textContent = `Seed #${gameState.state.worldSeed}`;

    this.settingsCatRail?.querySelectorAll('[data-set-cat]').forEach((b) => {
      b.classList.toggle('active', b.dataset.setCat === this.activeSettingsCat);
    });
    this._updateGpuLoadMeter();

    if (!this.settingsListEl) return;
    const cat = this.activeSettingsCat;

    if (cat === 'display') {
      const qLabels = { low: 'Thấp', medium: 'Trung Bình', high: 'Cao' };
      const qVal = qLabels[s.graphicsQuality] || 'Cao';
      const brightPct = Math.round((s.brightness ?? 1.0) * 100);
      this.settingsListEl.innerHTML = `
        <div class="rpg-row focused" data-meta-key="graphicsQuality">
          <span class="rpg-row-label">Chất Lượng Đồ Họa</span>
          <div class="rpg-stepper">
            <button class="rpg-step-arrow" data-step="quality:-1">&lt;</button>
            <span class="rpg-step-val" id="set-val-quality">${qVal}</span>
            <button class="rpg-step-arrow" data-step="quality:1">&gt;</button>
          </div>
        </div>
        <div class="rpg-row" data-meta-key="brightness">
          <span class="rpg-row-label">Độ Sáng 3D (Brightness)</span>
          <div class="rpg-slider-wrap">
            <input type="range" id="set-brightness" min="50" max="200" step="5" value="${brightPct}" />
            <span class="rpg-slider-num" id="set-brightness-val">${brightPct}%</span>
          </div>
        </div>
        <div class="rpg-row" data-meta-key="fov">
          <span class="rpg-row-label">Góc Nhìn (FOV)</span>
          <div class="rpg-slider-wrap">
            <input type="range" id="set-fov" min="60" max="110" step="1" value="${s.fov}" />
            <span class="rpg-slider-num" id="set-fov-val">${s.fov}°</span>
          </div>
        </div>
        <div class="rpg-row" data-meta-key="fullscreen">
          <span class="rpg-row-label">Toàn Màn Hình</span>
          <div class="rpg-stepper">
            <button class="rpg-step-arrow" data-step="fullscreen:-1">&lt;</button>
            <span class="rpg-step-val" id="set-val-fs">${s.fullscreen ? 'Bật' : 'Tắt'}</span>
            <button class="rpg-step-arrow" data-step="fullscreen:1">&gt;</button>
          </div>
        </div>
      `;
      this._setFocusDescription('graphicsQuality', qVal);
    } else if (cat === 'controls') {
      this.settingsListEl.innerHTML = `
        <div class="rpg-row focused" data-meta-key="sensitivity">
          <span class="rpg-row-label">Độ Nhạy Xoay Camera</span>
          <div class="rpg-slider-wrap">
            <input type="range" id="set-sens" min="0.3" max="3.0" step="0.1" value="${s.sensitivity}" />
            <span class="rpg-slider-num" id="set-sens-val">${Number(s.sensitivity).toFixed(1)}x</span>
          </div>
        </div>
        <div class="rpg-row" data-meta-key="alwaysShowTouch">
          <span class="rpg-row-label">Hiển Thị Nút Cảm Ứng</span>
          <div class="rpg-stepper">
            <button class="rpg-step-arrow" data-step="touch:-1">&lt;</button>
            <span class="rpg-step-val">${s.alwaysShowTouch ? 'Luôn Hiện' : 'Tự Động'}</span>
            <button class="rpg-step-arrow" data-step="touch:1">&gt;</button>
          </div>
        </div>
        <div class="rpg-row" data-meta-key="sprintMode">
          <span class="rpg-row-label">Trạng Thái Chạy Nhanh</span>
          <div class="rpg-stepper">
            <button class="rpg-step-arrow" data-step="sprint:-1">&lt;</button>
            <span class="rpg-step-val">${this.controller.sprinting ? 'Đang Chạy' : 'Đi Bộ'}</span>
            <button class="rpg-step-arrow" data-step="sprint:1">&gt;</button>
          </div>
        </div>
      `;
      this._setFocusDescription('sensitivity', `${Number(s.sensitivity).toFixed(1)}x`);
    } else if (cat === 'audio') {
      const volPct = Math.round((s.sfxVolume ?? 1.0) * 100);
      this.settingsListEl.innerHTML = `
        <div class="rpg-row focused" data-meta-key="soundEnabled">
          <span class="rpg-row-label">Âm Thanh Tổng Thể</span>
          <div class="rpg-stepper">
            <button class="rpg-step-arrow" data-step="sound:-1">&lt;</button>
            <span class="rpg-step-val">${s.soundEnabled ? 'Bật' : 'Tắt'}</span>
            <button class="rpg-step-arrow" data-step="sound:1">&gt;</button>
          </div>
        </div>
        <div class="rpg-row" data-meta-key="sfxVolume">
          <span class="rpg-row-label">Âm Lượng Hiệu Ứng (SFX)</span>
          <div class="rpg-slider-wrap">
            <input type="range" id="set-sfx-vol" min="0" max="100" step="5" value="${volPct}" />
            <span class="rpg-slider-num" id="set-sfx-val">${volPct}%</span>
          </div>
        </div>
      `;
      this._setFocusDescription('soundEnabled', s.soundEnabled ? 'Bật' : 'Tắt');
    } else if (cat === 'hud') {
      const hl = s.hudLayout || { globalScale: 1.0, opacity: 0.95 };
      const gsPct = Math.round((hl.globalScale ?? 1.0) * 100);
      const opPct = Math.round((hl.opacity ?? 0.95) * 100);
      this.settingsListEl.innerHTML = `
        <div class="rpg-row focused" data-meta-key="hudGlobalScale">
          <span class="rpg-row-label">Kích Thước Nút Chung (50%-150%)</span>
          <div class="rpg-slider-wrap">
            <input type="range" id="set-hud-gscale" min="50" max="150" step="5" value="${gsPct}" />
            <span class="rpg-slider-num" id="set-hud-gscale-val">${gsPct}%</span>
          </div>
        </div>
        <div class="rpg-row" data-meta-key="hudOpacity">
          <span class="rpg-row-label">Độ Mờ Nút Cảm Ứng (20%-100%)</span>
          <div class="rpg-slider-wrap">
            <input type="range" id="set-hud-opacity" min="20" max="100" step="5" value="${opPct}" />
            <span class="rpg-slider-num" id="set-hud-opacity-val">${opPct}%</span>
          </div>
        </div>
        <button class="rpg-action-row accent" data-meta-key="hudEditorBtn" id="btn-open-hud-editor">
          <span>${svgIcon('layout')} Chỉnh Vị Trí &amp; Kích Thước Từng Nút Trên Màn Hình</span>
          <strong>Mở Trình Chỉnh ${svgIcon('arrow_right')}</strong>
        </button>
        <button class="rpg-action-row" data-meta-key="hudResetBtn" id="btn-reset-hud-layout">
          <span>${svgIcon('reset')} Khôi Phục Vị Trí &amp; Kích Thước Mặc Định</span>
          <span>Đặt Lại</span>
        </button>
      `;
      this._setFocusDescription('hudGlobalScale', `${gsPct}%`);
    } else {
      this.settingsListEl.innerHTML = `
        <div class="rpg-row focused" data-meta-key="playerName">
          <span class="rpg-row-label">Tên Thợ Rèn</span>
          <input type="text" id="set-player-name" class="rpg-input" style="width:155px" maxlength="18" value="${(s.playerName || 'Thợ Rèn').replace(/"/g, '&quot;')}" />
        </div>
        <div class="rpg-row" data-meta-key="worldSeed">
          <span class="rpg-row-label">Hạt Giống Mỏ: #${gameState.state.worldSeed}</span>
          <button class="small-btn green" id="btn-new-seed">${svgIcon('dice')} Tạo Mỏ Mới</button>
        </div>
        <button class="rpg-action-row accent" data-meta-key="returnMenu" id="btn-return-main-menu">
          <span>${svgIcon('home')} Lưu &amp; Quay Về Menu Chính</span>
          <span>Menu ${svgIcon('arrow_right')}</span>
        </button>
        <button class="rpg-action-row danger" data-meta-key="resetData" id="btn-reset-data">
          <span>${svgIcon('trash')} Đặt Lại Toàn Bộ Dữ Liệu Chơi</span>
          <span>Xóa Lưu</span>
        </button>
      `;
      this._setFocusDescription('playerName', s.playerName || 'Thợ Rèn');
    }

    this._wireSettingsRowListeners();
  }

  _wireSettingsRowListeners() {
    this.settingsListEl?.querySelectorAll('[data-meta-key]').forEach((row) => {
      const key = row.dataset.metaKey;
      row.addEventListener('pointerdown', () => this._setFocusDescription(key));
      row.addEventListener('pointerenter', () => this._setFocusDescription(key));
    });

    this.settingsListEl?.querySelectorAll('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [prop, dirStr] = btn.dataset.step.split(':');
        const dir = Number(dirStr);
        const s = gameState.state.settings;
        sound.playUiSelect();

        if (prop === 'quality') {
          const order = ['low', 'medium', 'high'];
          const curIdx = Math.max(0, order.indexOf(s.graphicsQuality || 'high'));
          const nextQ = order[(curIdx + dir + order.length) % order.length];
          s.graphicsQuality = nextQ;
          gameState.save();
          this.onGraphicsQualityChange?.(nextQ);
          this.renderSettings();
          this._setFocusDescription('graphicsQuality', nextQ);
        } else if (prop === 'fullscreen') {
          s.fullscreen = !s.fullscreen;
          gameState.save();
          if (window.AndroidBridge?.setFullscreen) {
            window.AndroidBridge.setFullscreen(Boolean(s.fullscreen));
          }
          this.renderSettings();
          this._setFocusDescription('fullscreen', s.fullscreen ? 'Bật' : 'Tắt');
        } else if (prop === 'touch') {
          s.alwaysShowTouch = !s.alwaysShowTouch;
          gameState.save();
          this.onRefreshTouch?.();
          this.renderSettings();
          this._setFocusDescription('alwaysShowTouch', s.alwaysShowTouch ? 'Luôn Hiện' : 'Tự Động');
        } else if (prop === 'sprint') {
          this.controller.setSprinting(!this.controller.sprinting);
          this.renderSettings();
          this._setFocusDescription('sprintMode', this.controller.sprinting ? 'Đang Chạy' : 'Đi Bộ');
        } else if (prop === 'sound') {
          s.soundEnabled = !s.soundEnabled;
          sound.setEnabled(s.soundEnabled);
          gameState.save();
          this.renderSettings();
          this._setFocusDescription('soundEnabled', s.soundEnabled ? 'Bật' : 'Tắt');
        }
      });
    });

    document.getElementById('set-brightness')?.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      const val = Math.max(0.5, Math.min(2.0, pct / 100));
      gameState.state.settings.brightness = val;
      const valEl = document.getElementById('set-brightness-val');
      if (valEl) valEl.textContent = `${pct}%`;
      this.onBrightnessChange?.(val);
      gameState.saveSettings();
      this._setFocusDescription('brightness', `${pct}%`);
    });

    document.getElementById('set-fov')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      gameState.state.settings.fov = v;
      document.getElementById('set-fov-val').textContent = `${v}°`;
      this.onFovChange?.(v);
      gameState.save();
      this._setFocusDescription('fov', `${v}°`);
    });

    document.getElementById('set-sens')?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      gameState.state.settings.sensitivity = v;
      document.getElementById('set-sens-val').textContent = `${v.toFixed(1)}x`;
      gameState.save();
      this._setFocusDescription('sensitivity', `${v.toFixed(1)}x`);
    });

    document.getElementById('set-sfx-vol')?.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      gameState.state.settings.sfxVolume = pct / 100;
      sound.setVolume(pct / 100);
      document.getElementById('set-sfx-val').textContent = `${pct}%`;
      gameState.save();
      this._setFocusDescription('sfxVolume', `${pct}%`);
    });

    document.getElementById('set-hud-gscale')?.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      gameState.state.settings.hudLayout.globalScale = pct / 100;
      document.getElementById('set-hud-gscale-val').textContent = `${pct}%`;
      gameState.save();
      this.applyHudLayout();
      this._setFocusDescription('hudGlobalScale', `${pct}%`);
    });

    document.getElementById('set-hud-opacity')?.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      gameState.state.settings.hudLayout.opacity = pct / 100;
      document.getElementById('set-hud-opacity-val').textContent = `${pct}%`;
      gameState.save();
      this.applyHudLayout();
      this._setFocusDescription('hudOpacity', `${pct}%`);
    });

    document.getElementById('btn-open-hud-editor')?.addEventListener('click', () => {
      sound.playUiSelect();
      this.openHudEditor();
    });

    document.getElementById('btn-reset-hud-layout')?.addEventListener('click', () => {
      gameState.resetHudLayout();
      this.applyHudLayout();
      this.renderSettings();
      this.onShowToast?.(`${svgIcon('reset')} Đã đặt lại toàn bộ vị trí & cỡ nút mặc định!`, '#34D399');
    });

    document.getElementById('set-player-name')?.addEventListener('change', (e) => {
      const next = e.target.value.trim().slice(0, 18) || 'Thợ Rèn';
      gameState.state.settings.playerName = next;
      this.multiplayer.setLocalName(next);
      gameState.save();
    });

    document.getElementById('btn-new-seed')?.addEventListener('click', () => {
      this.onNewSeedRequested?.();
      this.renderSettings();
    });

    document.getElementById('btn-return-main-menu')?.addEventListener('click', () => {
      gameState.save();
      this.settingsModal?.classList.add('hidden');
      this.onReturnMainMenu?.();
      this.openMainMenu();
    });

    document.getElementById('btn-reset-data')?.addEventListener('click', async () => {
      const confirmed = this.onConfirmContract
        ? await this.onConfirmContract({
            title: 'Xóa Toàn Bộ Dữ Liệu Xưởng Rèn',
            body: 'Bạn có chắc muốn xóa toàn bộ dữ liệu (Vàng, Nợ, Quặng, Vũ khí, Nâng cấp) và ký lại khế ước từ đầu?',
            confirmText: 'Xóa & Chơi Lại',
            cancelText: 'Giữ Lại',
          })
        : false;
      if (confirmed) {
        this.onResetWorldRequested?.(true);
        this.settingsModal?.classList.add('hidden');
        this.controller.setModalOpen(false);
        this.onShowToast?.(`${svgIcon('trash')} Đã đặt lại toàn bộ dữ liệu!`, '#60A5FA');
      }
    });
  }

  // =========================================================================
  // INTERACTIVE HUD POSITION & SIZE CUSTOMIZER
  // =========================================================================
  applyHudLayout() {
    const hl = gameState.state.settings.hudLayout || { globalScale: 1.0, opacity: 0.95, items: {} };
    const globalScale = typeof hl.globalScale === 'number' ? hl.globalScale : 1.0;
    const opacity = typeof hl.opacity === 'number' ? hl.opacity : 0.95;
    const items = hl.items || {};

    const touchEl = document.getElementById('touch-controls');
    if (touchEl) touchEl.style.opacity = String(opacity);

    document.querySelectorAll('[data-hud-id]').forEach((el) => {
      const id = el.dataset.hudId;
      const cfg = items[id] || {};
      const itemScale = typeof cfg.scale === 'number' ? cfg.scale : 1.0;
      const combinedScale = Math.max(0.5, Math.min(1.5, globalScale * itemScale));

      if (typeof cfg.xPct === 'number' && typeof cfg.yPct === 'number') {
        el.style.position = 'fixed';
        el.style.left = `${cfg.xPct.toFixed(2)}%`;
        el.style.top = `${cfg.yPct.toFixed(2)}%`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.margin = '0';
        el.style.transform = `translate(-50%, -50%) scale(${combinedScale.toFixed(3)})`;
      } else {
        el.style.position = '';
        el.style.left = '';
        el.style.top = '';
        el.style.right = '';
        el.style.bottom = '';
        el.style.margin = '';
        el.style.transform = combinedScale === 1 ? '' : `scale(${combinedScale.toFixed(3)})`;
      }
    });
  }

  openHudEditor() {
    this.isEditingHud = true;
    this.settingsModal?.classList.add('hidden');
    this.controller.setModalOpen(false);
    this.controller.setHudEditing(true);
    document.body.classList.add('hud-editing');
    this.hudEditorOverlay?.classList.remove('hidden');
    const opPct = Math.round((gameState.state.settings.hudLayout?.opacity ?? 0.95) * 100);
    if (this.hudEditorOpacitySlider) this.hudEditorOpacitySlider.value = String(opPct);
    if (this.hudEditorOpacityVal) this.hudEditorOpacityVal.textContent = `${opPct}%`;
    this._selectHudEditorItem(this.selectedHudId);
  }

  closeHudEditor(reopenSettings = true) {
    if (!this.isEditingHud) return;
    this.isEditingHud = false;
    this.controller.setHudEditing(false);
    document.body.classList.remove('hud-editing');
    this.hudEditorOverlay?.classList.add('hidden');
    document.querySelectorAll('[data-hud-id].hud-edit-selected').forEach((el) => el.classList.remove('hud-edit-selected'));
    this.applyHudLayout();
    if (reopenSettings) {
      this.activeSettingsCat = 'hud';
      this.openSettings();
    }
  }

  _selectHudEditorItem(hudId) {
    this.selectedHudId = hudId;
    document.querySelectorAll('[data-hud-id]').forEach((el) => {
      el.classList.toggle('hud-edit-selected', el.dataset.hudId === hudId);
    });
    const itemCfg = gameState.state.settings.hudLayout?.items?.[hudId] || {};
    const sc = Math.max(0.5, Math.min(1.5, typeof itemCfg.scale === 'number' ? itemCfg.scale : 1.0));
    if (this.hudEditorSelectedEl) {
      this.hudEditorSelectedEl.textContent = `Đang chọn: ${HUD_LABELS[hudId] || hudId}`;
    }
    if (this.hudEditorScaleSlider) this.hudEditorScaleSlider.value = String(sc);
    if (this.hudEditorScaleVal) this.hudEditorScaleVal.textContent = `${Math.round(sc * 100)}%`;
  }

  _bindHudEditorEvents() {
    let draggingEl = null;
    let draggingId = null;
    let dragPointerId = null;
    let offsetPxX = 0;
    let offsetPxY = 0;

    document.querySelectorAll('[data-hud-id]').forEach((el) => {
      el.addEventListener('pointerdown', (e) => {
        if (!this.isEditingHud) return;
        e.preventDefault();
        e.stopPropagation();
        draggingEl = el;
        draggingId = el.dataset.hudId;
        dragPointerId = e.pointerId;
        this._selectHudEditorItem(draggingId);
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        offsetPxX = e.clientX - cx;
        offsetPxY = e.clientY - cy;
        el.setPointerCapture?.(e.pointerId);
      });

      el.addEventListener('pointermove', (e) => {
        if (!this.isEditingHud || draggingEl !== el || e.pointerId !== dragPointerId) return;
        e.preventDefault();
        const vw = Math.max(320, window.innerWidth);
        const vh = Math.max(240, window.innerHeight);
        const cx = e.clientX - offsetPxX;
        const cy = e.clientY - offsetPxY;
        const xPct = Math.max(6, Math.min(94, (cx / vw) * 100));
        const yPct = Math.max(8, Math.min(92, (cy / vh) * 100));
        gameState.updateHudLayoutItem(draggingId, { xPct, yPct });
        this.applyHudLayout();
      });

      const endDrag = (e) => {
        if (draggingEl === el && e.pointerId === dragPointerId) {
          draggingEl = null;
          draggingId = null;
          dragPointerId = null;
        }
      };
      el.addEventListener('pointerup', endDrag);
      el.addEventListener('pointercancel', endDrag);
    });

    this.hudEditorScaleSlider?.addEventListener('input', (e) => {
      if (!this.isEditingHud || !this.selectedHudId) return;
      const sc = Number(e.target.value);
      if (this.hudEditorScaleVal) this.hudEditorScaleVal.textContent = `${Math.round(sc * 100)}%`;
      gameState.updateHudLayoutItem(this.selectedHudId, { scale: sc });
      this.applyHudLayout();
    });

    this.hudEditorOpacitySlider?.addEventListener('input', (e) => {
      if (!this.isEditingHud) return;
      const pct = Number(e.target.value);
      if (this.hudEditorOpacityVal) this.hudEditorOpacityVal.textContent = `${pct}%`;
      if (!gameState.state.settings.hudLayout) {
        gameState.state.settings.hudLayout = { globalScale: 1.0, opacity: 0.95, items: {} };
      }
      gameState.state.settings.hudLayout.opacity = pct / 100;
      gameState.save();
      this.applyHudLayout();
    });

    document.getElementById('btn-hud-reset-one')?.addEventListener('click', () => {
      if (!this.selectedHudId) return;
      gameState.resetHudLayout(this.selectedHudId);
      this.applyHudLayout();
      this._selectHudEditorItem(this.selectedHudId);
      this.onShowToast?.(`${svgIcon('reset')} Đã đặt lại ${HUD_LABELS[this.selectedHudId] || 'nút'}!`, '#38BDF8');
    });

    document.getElementById('btn-hud-reset-all')?.addEventListener('click', () => {
      gameState.resetHudLayout();
      this.applyHudLayout();
      const opPct = Math.round((gameState.state.settings.hudLayout?.opacity ?? 0.95) * 100);
      if (this.hudEditorOpacitySlider) this.hudEditorOpacitySlider.value = String(opPct);
      if (this.hudEditorOpacityVal) this.hudEditorOpacityVal.textContent = `${opPct}%`;
      this._selectHudEditorItem(this.selectedHudId);
      this.onShowToast?.(`${svgIcon('reset')} Đã đưa toàn bộ nút về vị trí mặc định!`, '#38BDF8');
    });

    document.getElementById('btn-hud-save-exit')?.addEventListener('click', () => {
      this.closeHudEditor(true);
      this.onShowToast?.(`${svgIcon('check')} Đã lưu bố cục nút HUD!`, '#34D399');
    });
  }
}
