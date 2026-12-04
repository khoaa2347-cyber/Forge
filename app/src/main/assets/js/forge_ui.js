import { sound } from './audio.js';
import { GEAR_TEMPLATES, ORE_MAP, RARITIES, computeAlloyProfile, formatAlloyPct } from './data.js';
import { svgIcon } from './icons.js';
import { gameState } from './state.js';

const FORGE_STEPS_META = [
  { num: 1, iconName: 'flame', label: 'Thổi Lửa', pct: 0 },
  { num: 2, iconName: 'ore', label: 'Chọn Quặng', pct: 17 },
  { num: 3, iconName: 'crucible', label: 'Đổ Khuôn', pct: 33 },
  { num: 4, iconName: 'hammer', label: 'Đập 8 Búa', pct: 50 },
  { num: 5, iconName: 'grind', label: 'Mài/Gõ Nhịp', pct: 67 },
  { num: 6, iconName: 'water', label: 'Nhúng Nước & Thử Đồ', pct: 83 },
];

function drawCanvasHammer(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.55);
  // Oak handle
  ctx.fillStyle = '#5C3A21';
  ctx.strokeStyle = '#1E120A';
  ctx.lineWidth = 1.6;
  ctx.fillRect(-2.2, -1, 4.4, 15);
  ctx.strokeRect(-2.2, -1, 4.4, 15);
  // Forged steel hammer head
  ctx.fillStyle = '#CBD5E1';
  ctx.strokeStyle = '#1E293B';
  ctx.fillRect(-10, -9.5, 20, 8.5);
  ctx.strokeRect(-10, -9.5, 20, 8.5);
  // Brass ferrule accent
  ctx.fillStyle = '#D97706';
  ctx.fillRect(-3, -2, 6, 3);
  ctx.restore();
}

export class ForgeAndEnhanceUI {
  constructor({
    onModalClose,
    onItemCreated,
    onToast,
    onDangerAlert,
    onStartForge3D,
    onCloseForge3D,
    onStartStep1Bellows3D,
    onUpdateBellowsHeat3D,
    onStartStep2Crucible3D,
    onSyncCrucibleOres3D,
    onSmeltCrucible3D,
    onStartStep3Pour3D,
    onUpdatePour3D,
    onFinishPour3D,
    onStartStep4Anvil3D,
    onStartGrind3D,
    onUpdateGrind3D,
    onStopGrind3D,
    onStartArmorHammer3D,
    onHitArmorHammer3D,
    onStopArmorHammer3D,
    onStartStep6Quench3D,
    onPointerDown3D,
    onPointerMove3D,
    onPointerUp3D,
    onRunTrialCutscene,
    onOpenRackForItem,
    onOpenDebtForItem,
    onStartEnhance3D,
    onEnhanceItemChanged3D,
    onTriggerEnhanceHammer3D,
    onCloseEnhance3D,
  }) {
    this.onModalClose = onModalClose;
    this.onItemCreated = onItemCreated;
    this.onToast = onToast;
    this.onDangerAlert = onDangerAlert;
    this.onStartForge3D = onStartForge3D;
    this.onCloseForge3D = onCloseForge3D;
    this.onStartStep1Bellows3D = onStartStep1Bellows3D;
    this.onUpdateBellowsHeat3D = onUpdateBellowsHeat3D;
    this.onStartStep2Crucible3D = onStartStep2Crucible3D;
    this.onSyncCrucibleOres3D = onSyncCrucibleOres3D;
    this.onSmeltCrucible3D = onSmeltCrucible3D;
    this.onStartStep3Pour3D = onStartStep3Pour3D;
    this.onUpdatePour3D = onUpdatePour3D;
    this.onFinishPour3D = onFinishPour3D;
    this.onStartStep4Anvil3D = onStartStep4Anvil3D;
    this.onStartGrind3D = onStartGrind3D;
    this.onUpdateGrind3D = onUpdateGrind3D;
    this.onStopGrind3D = onStopGrind3D;
    this.onStartArmorHammer3D = onStartArmorHammer3D;
    this.onHitArmorHammer3D = onHitArmorHammer3D;
    this.onStopArmorHammer3D = onStopArmorHammer3D;
    this.onStartStep6Quench3D = onStartStep6Quench3D;
    this.onPointerDown3D = onPointerDown3D;
    this.onPointerMove3D = onPointerMove3D;
    this.onPointerUp3D = onPointerUp3D;
    this.onRunTrialCutscene = onRunTrialCutscene;
    this.onOpenRackForItem = onOpenRackForItem;
    this.onOpenDebtForItem = onOpenDebtForItem;
    this.onStartEnhance3D = onStartEnhance3D;
    this.onEnhanceItemChanged3D = onEnhanceItemChanged3D;
    this.onTriggerEnhanceHammer3D = onTriggerEnhanceHammer3D;
    this.onCloseEnhance3D = onCloseEnhance3D;

    this.modal = document.getElementById('forge-modal');
    this.body = document.getElementById('forge-body');
    this.stepTitle = document.getElementById('forge-step-title');
    this.progressBar = document.getElementById('forge-progress-bar');

    this.trialOverlay = document.getElementById('trial-overlay');
    this.trialBanner = document.getElementById('trial-banner');

    this.enhanceModal = document.getElementById('enhance-modal');
    this.enhanceBody = document.getElementById('enhance-body');

    this.rafId = null;
    this.cleanupFns = [];
    this.forgeSession = null;
    this.selectedEnhanceId = null;
    this.enhanceBusy = false;
  }

  stopAnimations() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    while (this.cleanupFns.length > 0) {
      const fn = this.cleanupFns.pop();
      try {
        fn();
      } catch (_e) {
        // Ignore cleanup error
      }
    }
    sound.stopGrindLoop();
    this.onStopGrind3D?.();
    this.onStopArmorHammer3D?.();
  }

  _registerCleanup(fn) {
    this.cleanupFns.push(fn);
  }

  _bind3DPointerStage(stageEl, onCustomMove = null) {
    if (!stageEl) return;
    const toNDC = (e) => ({
      ndcX: (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
      ndcY: -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1,
    });
    const onDown = (e) => {
      e.preventDefault();
      stageEl.setPointerCapture?.(e.pointerId);
      const { ndcX, ndcY } = toNDC(e);
      this.onPointerDown3D?.(ndcX, ndcY, e.clientX, e.clientY);
    };
    const onMove = (e) => {
      const { ndcX, ndcY } = toNDC(e);
      const res = this.onPointerMove3D?.(ndcX, ndcY, e.clientX, e.clientY);
      if (onCustomMove) onCustomMove(res, e);
    };
    const onUp = () => {
      this.onPointerUp3D?.();
    };

    stageEl.addEventListener('pointerdown', onDown);
    stageEl.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    this._registerCleanup(() => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      this.onPointerUp3D?.();
    });
  }

  _stopPropagationOnHud(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.hud-interact-stop').forEach((el) => {
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
    });
  }

  openForge() {
    const ownedCount = Object.entries(gameState.state.ores).reduce(
      (sum, [id, count]) => (ORE_MAP[id] && count > 0 ? sum + count : sum),
      0
    );
    if (ownedCount <= 0) {
      this.onToast('Túi quặng trống! Hãy ra Hầm Mỏ đào quặng trước.', '#F87171');
      return false;
    }
    this.stopAnimations();
    this.forgeSession = {
      step: 1,
      heat: 20,
      oreBatches: [],
      moldType: 'weapon',
      template: GEAR_TEMPLATES.dao_gam,
      pourQuality: 100,
      shapePoints: [],
      quenchDone: false,
      perfectionScore: 0,
      createdItem: null,
    };
    this.onStartForge3D?.();
    this.modal.classList.remove('forge-sharpen-mode', 'forge-armor-mode');
    this.modal.classList.remove('hidden');
    this._renderForgeStep();
    return true;
  }

  closeForge() {
    this.stopAnimations();
    this.onCloseForge3D?.();
    this.modal.classList.remove('forge-sharpen-mode', 'forge-armor-mode');
    this.modal.classList.add('hidden');
    this.trialOverlay?.classList.add('hidden');
    this.forgeSession = null;
    this.onModalClose?.();
  }

  _renderProgressBar() {
    if (!this.progressBar || !this.forgeSession) return;
    const s = this.forgeSession;
    const isAllComplete = Boolean(s.createdItem);
    const pct = isAllComplete ? 100 : FORGE_STEPS_META[s.step - 1]?.pct ?? 0;

    this.progressBar.innerHTML = `
      <div class="fp-track-row">
        <div class="fp-track">
          <div class="fp-track-fill" style="width:${pct}%"></div>
        </div>
        <span class="fp-pct-badge">${pct}%</span>
      </div>
      <div class="fp-steps-row">
        ${FORGE_STEPS_META.map((st) => {
          const isDone = isAllComplete || st.num < s.step;
          const isActive = !isAllComplete && st.num === s.step;
          const cls = isDone ? 'done' : isActive ? 'active' : '';
          const mark = isDone ? svgIcon('check') : `${st.num}.`;
          return `<div class="fp-step ${cls}"><span>${svgIcon(st.iconName)}</span><span>${mark} ${st.label}</span></div>`;
        }).join('')}
      </div>
    `;
  }

  _renderForgeStep() {
    this.stopAnimations();
    this.modal.classList.remove('forge-sharpen-mode', 'forge-armor-mode');
    const s = this.forgeSession;
    if (!s) return;

    this._renderProgressBar();

    const titles = {
      1: 'Bước 1/6: Vuốt Quạt Gió 3D Thổi Lửa Lò (Giữ Vùng Xanh 3s)',
      2: 'Bước 2/6: Thả Quặng Vào Chậu Nung 3D (Tối đa 5 Loại)',
      3: 'Bước 3/6: Nghiêng Chậu Đổ Khuôn 3D (Canh Vùng Xanh)',
      4: 'Bước 4/6: Chạm Trực Tiếp Lên Phôi 3D Đập 8 Búa',
      5: `Bước 5/6: Hoàn Thiện 3D (${s.template?.category === 'armor' ? 'Đập Canh Nhịp Giáp' : 'Mài Sắc Vũ Khí 10s'})`,
      6: s.createdItem ? 'Bước 6/6: Thành Phẩm Rèn Hoàn Tất!' : 'Bước 6/6: Kéo Xuống Nhúng Thùng Nước 3D',
    };
    this.stepTitle.textContent = titles[s.step] || 'Lò Rèn 6 Bước';

    if (s.step === 1) this._renderStep1Bellows();
    else if (s.step === 2) this._renderStep2Crucible();
    else if (s.step === 3) this._renderStep3PourMolten();
    else if (s.step === 4) this._renderStep4Anvil3D();
    else if (s.step === 5) this._renderStep5Perfection();
    else if (s.step === 6) {
      if (s.createdItem) this._renderStep6Summary();
      else this._renderStep6QuenchDrag();
    }
  }

  // ============================================================================
  // BƯỚC 1: VUỐT QUẠT GIÓ 3D TRỰC TIẾP TRONG CẢNH (Giữ nhiệt vùng xanh 3.0s)
  // ============================================================================
  _renderStep1Bellows() {
    const s = this.forgeSession;
    s.heat = 22;
    const TARGET_MIN = 72;
    const TARGET_MAX = 94;
    const REQUIRED_HOLD = 3.0;

    this.modal.classList.add('forge-sharpen-mode');

    this.body.innerHTML = `
      <div class="inworld-3d-stage" id="bellows-3d-stage">
        <div class="inworld-top-pill hud-interact-stop" id="bellows-status">
          ${svgIcon('arrow_swap')} Chạm vào <strong>Tay Cầm Quạt Gió 3D</strong> phát sáng và <strong>VUỐT LÊN / XUỐNG</strong>!
        </div>

        <div class="inworld-bellows-left-hint">
          <div class="swipe-gesture-badge">${svgIcon('arrow_swap')} VUỐT TAY CẦM<br/>LÊN / XUỐNG</div>
        </div>

        <div class="sharpen-left-dock hud-interact-stop" style="left:auto;right:max(10px, env(safe-area-inset-right));gap:10px;">
          <div class="v-heat-col" style="flex:0 0 50px">
            <strong style="font-size:10px;color:#4ADE80">Mục tiêu</strong>
            <div class="v-heat-track" style="height:142px;width:26px">
              <div class="v-heat-target"></div>
              <div class="v-heat-fill" id="v-heat-fill" style="height:${s.heat}%"></div>
            </div>
            <strong id="v-heat-pct" style="font-size:12px;color:#FBBF24">${Math.round(s.heat)}%</strong>
          </div>

          <div class="sharpen-side-stats" style="width:138px">
            <div class="sharpen-stat-chip">
              <small>Giữ nhiệt (3s)</small>
              <strong id="bellows-hold-txt" style="color:#4ADE80">0.0s / 3.0s</strong>
            </div>
            <div class="hold-progress-wrap" style="height:14px">
              <div class="hold-progress-fill" id="bellows-hold-fill"></div>
            </div>
            <div class="sharpen-stat-chip">
              <small>Nhịp thổi</small>
              <strong id="bellows-stam-txt" style="color:#38BDF8">100%</strong>
            </div>
            <div class="hold-progress-wrap" style="height:10px;border-color:rgba(56,189,248,0.45)">
              <div class="hold-progress-fill" id="bellows-stam-fill" style="width:100%;background:#38BDF8"></div>
            </div>
            <small class="muted-text" style="font-size:10px;line-height:1.25">Kéo tay cầm bễ vàng trên Quạt Gió 3D lên/xuống để bơm lửa</small>
          </div>
        </div>
      </div>
    `;

    const stageEl = document.getElementById('bellows-3d-stage');
    const heatFill = document.getElementById('v-heat-fill');
    const heatPct = document.getElementById('v-heat-pct');
    const statusEl = document.getElementById('bellows-status');
    const holdTxt = document.getElementById('bellows-hold-txt');
    const holdFill = document.getElementById('bellows-hold-fill');
    const stamTxt = document.getElementById('bellows-stam-txt');
    const stamFill = document.getElementById('bellows-stam-fill');

    this._stopPropagationOnHud(stageEl);

    let holdSec = 0;
    let stamina = 100;
    let lastSoundMs = 0;
    let lastInhaleMs = 0;
    let missNoticeTimer = 0;

    this.onStartStep1Bellows3D?.({
      onSwipeStroke: (amount, dir) => {
        if (!this.forgeSession || this.forgeSession.step !== 1) return;
        const now = performance.now();
        if (dir === 'down') {
          if (stamina < 10) {
            statusEl.innerHTML = `${svgIcon('wind')} Mất sức nhẹ! Kéo lên hít gió rồi vuốt xuống!`;
            statusEl.style.color = '#FBBF24';
            return;
          }
          const boost = Math.min(20, amount * 54);
          s.heat = Math.min(100, s.heat + boost);
          stamina = Math.max(0, stamina - amount * 12);
          if (now - lastSoundMs > 135) {
            lastSoundMs = now;
            sound.playBellows();
            window.AndroidBridge?.vibrate?.(12, 90);
          }
        } else {
          // Upward stroke opens bellows & recovers rhythm stamina cleanly
          stamina = Math.min(100, stamina + amount * 32);
          if (now - lastInhaleMs > 170) {
            lastInhaleMs = now;
            sound.playBellowsInhale();
          }
        }
      },
      onMissTap: () => {
        missNoticeTimer = 1.6;
        statusEl.innerHTML = `${svgIcon('hand')} Hãy chạm vào <strong>Tay Cầm Quạt Gió 3D</strong> phát sáng vàng rồi vuốt lên/xuống!`;
        statusEl.style.color = '#FDE047';
      },
    });

    this._bind3DPointerStage(stageEl);

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 1) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;

      const coolRate = s.heat > 65 ? 24 : 18;
      s.heat = Math.max(6, s.heat - coolRate * dt);
      stamina = Math.min(100, stamina + dt * 24);
      if (missNoticeTimer > 0) missNoticeTimer -= dt;

      this.onUpdateBellowsHeat3D?.(s.heat);

      if (s.heat > TARGET_MAX) {
        holdSec = Math.max(0, holdSec - dt * 0.4);
        if (missNoticeTimer <= 0) {
          statusEl.innerHTML = `${svgIcon('flame')} Quá nóng (>94%)! Giảm nhẹ nhịp vuốt!`;
          statusEl.style.color = '#FB923C';
        }
      } else if (s.heat >= TARGET_MIN) {
        holdSec = Math.min(REQUIRED_HOLD, holdSec + dt);
        if (missNoticeTimer <= 0) {
          statusEl.innerHTML = `${svgIcon('check')} Chuẩn! Giữ đều nhịp trong vùng xanh!`;
          statusEl.style.color = '#4ADE80';
        }
      } else {
        holdSec = Math.max(0, holdSec - dt * 0.6);
        if (missNoticeTimer <= 0) {
          statusEl.innerHTML =
            s.heat < 30
              ? `${svgIcon('wind')} Vuốt tay cầm Quạt Gió 3D lên / xuống để thổi bùng lửa lò!`
              : `${svgIcon('flame')} Tiếp tục vuốt đều lên vùng xanh (72%-94%)!`;
          statusEl.style.color = '#F8FAFC';
        }
      }

      heatFill.style.height = `${s.heat}%`;
      heatPct.textContent = `${Math.round(s.heat)}%`;
      holdTxt.textContent = `${holdSec.toFixed(1)}s / ${REQUIRED_HOLD.toFixed(1)}s`;
      holdFill.style.width = `${(holdSec / REQUIRED_HOLD) * 100}%`;
      stamTxt.textContent = `${Math.round(stamina)}%`;
      stamFill.style.width = `${stamina}%`;

      if (holdSec >= REQUIRED_HOLD) {
        sound.playEnhanceSuccess(2);
        window.AndroidBridge?.vibrate?.(45, 180);
        s.step = 2;
        this._renderForgeStep();
        return;
      }

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  // ============================================================================
  // BƯỚC 2: BỎ QUẶNG VÀO CHẬU NUNG 3D (Rơi vật lý + Kẹp sắt đưa vào lò)
  // ============================================================================
  _renderStep2Crucible() {
    this.modal.classList.add('forge-sharpen-mode');
    this.onStartStep2Crucible3D?.();

    this.body.innerHTML = `
      <div class="inworld-3d-stage" id="crucible-3d-stage">
        <div class="crucible-floating-dock hud-interact-stop" id="crucible-floating-dock"></div>
        <div class="inworld-top-pill" id="crucible-3d-hint" style="right:14px;left:auto;transform:none;">
          ${svgIcon('crucible')} Nhìn từ trên cao xuống Chậu Nung 3D — Chạm quặng để thả rơi vào chậu!
        </div>
      </div>
    `;

    this._stopPropagationOnHud(document.getElementById('crucible-3d-stage'));
    this._updateStep2DrawerDOM(false);
  }

  _updateStep2DrawerDOM(smelting = false) {
    const s = this.forgeSession;
    const dock = document.getElementById('crucible-floating-dock');
    const hintEl = document.getElementById('crucible-3d-hint');
    if (!s || !dock) return;

    if (smelting) {
      dock.classList.add('smelting-dim');
      if (hintEl) {
        hintEl.innerHTML = `${svgIcon('flame')} Kẹp sắt 3D đang gắp Chậu Nung đưa vào Lò Than làm tan chảy quặng...`;
        hintEl.style.color = '#FDE047';
      }
      return;
    }

    const ownedOres = Object.entries(gameState.state.ores)
      .filter(([id, count]) => count > 0 && Boolean(ORE_MAP[id]))
      .map(([id, count]) => ({ ...ORE_MAP[id], count }));

    const getBatch = (oreId) => s.oreBatches.find((b) => b.oreId === oreId);
    const totalOreCount = s.oreBatches.reduce((sum, b) => sum + b.count, 0);
    const alloy = computeAlloyProfile(s.oreBatches);
    const pctMap = Object.fromEntries(alloy.composition.map((c) => [c.oreId, c.pct]));
    const probTable = gameState.getMoldProbabilityTable(s.moldType, Math.max(1, totalOreCount));
    const maxPct = Math.max(...probTable.map((p) => p.pct));

    dock.innerHTML = `
      <div class="crucible-dock-section">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong style="font-size:12px;color:#FED7AA">${svgIcon('bag')} Túi Quặng</strong>
          <small class="muted-text" style="font-size:10px">Chạm để thả vào chậu 3D</small>
        </div>
        <div class="ore-picker-list compact">
          ${ownedOres
            .map((o) => {
              const used = getBatch(o.id)?.count || 0;
              const avail = o.count - used;
              const r = RARITIES[o.rarity] || RARITIES.common;
              const fullTypes = s.oreBatches.length >= 5 && used === 0;
              return `<button class="ore-chip" data-add-ore="${o.id}" ${avail <= 0 || fullTypes ? 'disabled' : ''} style="border-color:${r.border}">
                <span class="dot" style="background:${o.color}"></span>
                <span>${o.name}</span>
                <small>x${avail}</small>
              </button>`;
            })
            .join('')}
        </div>
      </div>

      <div class="crucible-dock-section">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong style="font-size:12px;color:#FDE68A">${svgIcon('crucible')} Trong Chậu (${s.oreBatches.length}/5 loại)</strong>
          <strong style="font-size:11px;color:#FBBF24">Tổng: ${totalOreCount}</strong>
        </div>
        <div class="crucible-slots compact">
          ${
            s.oreBatches.length === 0
              ? '<div class="crucible-slot-row"><span class="muted-text">Chậu đang trống — hãy chọn quặng ở trên</span></div>'
              : s.oreBatches
                  .map((batch, idx) => {
                    const ore = ORE_MAP[batch.oreId];
                    const pctLabel = formatAlloyPct(pctMap[batch.oreId] || 0);
                    return `
                      <div class="crucible-slot-row filled" style="border-color:${ore.color}">
                        <span style="display:flex;align-items:center;gap:4px;font-weight:700;color:${ore.color}">
                          <span class="dot" style="background:${ore.color}"></span>${ore.name}
                          <span class="ore-pct-badge">${pctLabel}</span>
                        </span>
                        <div class="qty-controls">
                          <button class="qty-btn" data-qty-delta="${idx}:-5">-5</button>
                          <button class="qty-btn" data-qty-delta="${idx}:-1">-</button>
                          <span class="qty-val">${batch.count}</span>
                          <button class="qty-btn" data-qty-delta="${idx}:1">+</button>
                          <button class="qty-btn" data-qty-delta="${idx}:5">+5</button>
                          <button class="qty-btn danger" data-qty-remove="${idx}" aria-label="Xóa">${svgIcon('close')}</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>

      ${
        totalOreCount > 0
          ? `<div class="alloy-preview-strip">
              <div class="alloy-swatch" style="background:linear-gradient(135deg,${alloy.primaryColor},${alloy.secondaryColor});box-shadow:0 0 8px ${alloy.emissiveColor}"></div>
              <div style="flex:1;min-width:0;font-size:10px">
                <div style="color:#94A3B8">${svgIcon('sparkles')} Hợp Kim (Bóng ${(alloy.alloyMetalness * 100).toFixed(0)}%)</div>
                <div style="font-weight:700;color:#F8FAFC;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${alloy.compositionText}</div>
              </div>
            </div>`
          : ''
      }

      <div class="mold-type-row">
        <button class="tab-pill ${s.moldType === 'weapon' ? 'active' : ''}" data-mtype="weapon">${svgIcon('sword')} Vũ Khí</button>
        <button class="tab-pill ${s.moldType === 'armor' ? 'active' : ''}" data-mtype="armor">${svgIcon('shield')} Giáp</button>
      </div>

      <div class="prob-corner-box">
        <div class="prob-grid">
          ${probTable
            .map(
              (row) => `<div class="prob-pill ${row.pct === maxPct && totalOreCount > 0 ? 'top' : ''}">
                <span>${row.template.name}</span>
                <strong>${row.pct}%</strong>
              </div>`
            )
            .join('')}
        </div>
      </div>

      <button class="big-action-btn orange" id="btn-melt-crucible" ${totalOreCount === 0 ? 'disabled' : ''}>
        ${svgIcon('flame')} NUNG CHẢY VÀO LÒ (${totalOreCount} Quặng)
      </button>
    `;

    this.onSyncCrucibleOres3D?.(s.oreBatches);

    dock.querySelectorAll('[data-add-ore]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const oreId = btn.dataset.addOre;
        const owned = gameState.state.ores[oreId] || 0;
        const existing = getBatch(oreId);
        if (existing) {
          if (existing.count < owned) existing.count += 1;
        } else if (s.oreBatches.length < 5 && owned > 0) {
          s.oreBatches.push({ oreId, count: 1 });
        }
        this._updateStep2DrawerDOM(false);
      });
    });

    dock.querySelectorAll('[data-qty-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [idxStr, deltaStr] = btn.dataset.qtyDelta.split(':');
        const idx = Number(idxStr);
        const delta = Number(deltaStr);
        const batch = s.oreBatches[idx];
        if (!batch) return;
        const maxOwned = gameState.state.ores[batch.oreId] || 0;
        const next = Math.min(maxOwned, batch.count + delta);
        if (next <= 0) s.oreBatches.splice(idx, 1);
        else batch.count = next;
        this._updateStep2DrawerDOM(false);
      });
    });

    dock.querySelectorAll('[data-qty-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.oreBatches.splice(Number(btn.dataset.qtyRemove), 1);
        this._updateStep2DrawerDOM(false);
      });
    });

    dock.querySelectorAll('[data-mtype]').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.moldType = btn.dataset.mtype;
        this._updateStep2DrawerDOM(false);
      });
    });

    document.getElementById('btn-melt-crucible')?.addEventListener('click', () => {
      if (totalOreCount <= 0) return;
      s.template = gameState.rollTemplateFromBranch(s.moldType, totalOreCount);
      sound.playPourMolten();
      window.AndroidBridge?.vibrate?.(35, 130);
      this._updateStep2DrawerDOM(true);
      this.onSmeltCrucible3D?.(alloy, () => {
        if (!this.forgeSession || this.forgeSession.step !== 2) return;
        this.forgeSession.step = 3;
        this._renderForgeStep();
      });
    });
  }

  // ============================================================================
  // BƯỚC 3: ĐỔ KHUÔN 3D VỚI VÙNG XANH NGẪU NHIÊN (Tràn khuôn / Nguội dần)
  // ============================================================================
  _renderStep3PourMolten() {
    const s = this.forgeSession;
    const alloy = computeAlloyProfile(s.oreBatches);

    // Random green target tilt zone per forge session (e.g. 34%..58%, width 18%)
    const greenMin = 0.34 + Math.random() * 0.24;
    const greenMax = greenMin + 0.18;

    this.modal.classList.add('forge-sharpen-mode');
    this.onStartStep3Pour3D?.({ template: s.template, alloy, greenMin, greenMax });

    this.body.innerHTML = `
      <div class="inworld-3d-stage" id="pour-3d-stage">
        <div class="inworld-top-pill hud-interact-stop" id="pour-hint">
          ${svgIcon('crucible')} Nghiêng chậu 3D giữ trong <strong>VÙNG XANH</strong> để rót chuẩn vào khuôn <strong>${s.template.name}</strong>!
        </div>

        <div class="pour-floating-hud hud-interact-stop">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px">
            <span>Khuôn: <strong style="color:#FBBF24">${s.template.name}</strong></span>
            <span>Chất lượng: <strong id="pour-qual-lbl" style="color:#34D399">100%</strong></span>
          </div>

          <div class="heat-gauge-wrap" style="height:20px;max-width:none">
            <div class="heat-gauge-fill" id="pour-fill-bar" style="width:0%;background:linear-gradient(90deg,#f97316,#facc15)"></div>
            <span class="heat-gauge-label" id="pour-fill-lbl">Độ đầy khuôn: 0%</span>
          </div>

          <div style="font-size:11px;display:flex;justify-content:space-between;color:#CBD5E1">
            <span>Góc nghiêng chậu 3D: <strong id="pour-tilt-lbl" style="color:#FDE047">0°</strong></span>
            <span style="color:#4ADE80">Mục tiêu: ${Math.round(greenMin * 81)}°–${Math.round(greenMax * 81)}°</span>
          </div>

          <div class="pour-tilt-meter">
            <div class="pour-zone-cool" style="left:16%;width:${(greenMin - 0.16) * 100}%"></div>
            <div class="pour-zone-green" style="left:${greenMin * 100}%;width:${(greenMax - greenMin) * 100}%"></div>
            <div class="pour-zone-overflow" style="left:${greenMax * 100}%;width:${(1 - greenMax) * 100}%"></div>
            <div class="pour-tilt-needle" id="pour-tilt-needle" style="left:0%"></div>
          </div>

          <input type="range" id="pour-tilt-slider" class="pour-slider" style="max-width:none" min="0" max="100" value="0" />
          <small class="muted-text" style="font-size:10px;text-align:center">Kéo thanh trượt hoặc vuốt lên/xuống trên màn hình 3D để nghiêng chậu</small>
        </div>
      </div>
    `;

    const stageEl = document.getElementById('pour-3d-stage');
    const slider = document.getElementById('pour-tilt-slider');
    const needle = document.getElementById('pour-tilt-needle');
    const tiltLbl = document.getElementById('pour-tilt-lbl');
    const fillBar = document.getElementById('pour-fill-bar');
    const fillLbl = document.getElementById('pour-fill-lbl');
    const qualLbl = document.getElementById('pour-qual-lbl');
    const hintEl = document.getElementById('pour-hint');

    this._stopPropagationOnHud(stageEl);

    let tiltNorm = 0; // 0..1
    let fillNorm = 0; // 0..1
    let coolRatio = 0;
    let overflowPenalty = 0;
    let coolPenalty = 0;
    let finishing = false;
    let bubbleAcc = 0;

    slider.addEventListener('input', () => {
      if (finishing) return;
      tiltNorm = Number(slider.value) / 100;
    });

    this._bind3DPointerStage(stageEl, (deltaNorm) => {
      if (finishing || typeof deltaNorm !== 'number') return;
      tiltNorm = Math.max(0, Math.min(1, tiltNorm + deltaNorm));
      slider.value = Math.round(tiltNorm * 100);
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 3) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;

      let zoneState = 'idle';
      if (!finishing) {
        if (tiltNorm >= 0.16 && fillNorm < 1) {
          if (tiltNorm > greenMax) {
            zoneState = 'overflow';
            fillNorm = Math.min(1, fillNorm + 0.35 * dt);
            overflowPenalty = Math.min(42, overflowPenalty + 22 * dt);
            hintEl.innerHTML = `${svgIcon('warning')} <strong>NGHIÊNG QUÁ DỐC!</strong> Kim loại tràn văng ra khỏi khuôn!`;
            hintEl.style.color = '#FB7185';
          } else if (tiltNorm >= greenMin) {
            zoneState = 'green';
            fillNorm = Math.min(1, fillNorm + 0.29 * dt);
            coolRatio = Math.max(0, coolRatio - 0.12 * dt);
            hintEl.innerHTML = `${svgIcon('check')} <strong>HOÀN HẢO!</strong> Dòng kim loại nóng chảy rót chuẩn vào khuôn!`;
            hintEl.style.color = '#4ADE80';
          } else {
            zoneState = 'cool';
            fillNorm = Math.min(1, fillNorm + 0.13 * dt);
            coolRatio = Math.min(1, coolRatio + 0.32 * dt);
            coolPenalty = Math.min(35, coolPenalty + 14 * dt);
            hintEl.innerHTML = `${svgIcon('water')} <strong>RÓT QUÁ CHẬM!</strong> Kim loại nguội dần — nghiêng vào vùng xanh!`;
            hintEl.style.color = '#38BDF8';
          }
          bubbleAcc += dt;
          if (bubbleAcc > 0.18) {
            bubbleAcc = 0;
            sound.playBubble();
          }
        } else if (fillNorm < 1) {
          hintEl.innerHTML = `${svgIcon('crucible')} Kéo thanh trượt hoặc vuốt xuống để nghiêng chậu vào <strong>Vùng Xanh</strong>!`;
          hintEl.style.color = '#F8FAFC';
        }
      }

      const qual = Math.max(40, Math.round(100 - overflowPenalty - coolPenalty));
      s.pourQuality = qual;

      this.onUpdatePour3D?.({ tiltNorm, fillNorm, coolRatio, zoneState });

      needle.style.left = `${tiltNorm * 100}%`;
      tiltLbl.textContent = `${Math.round(tiltNorm * 81)}°`;
      fillBar.style.width = `${fillNorm * 100}%`;
      fillLbl.textContent = `Độ đầy khuôn: ${Math.round(fillNorm * 100)}%`;
      qualLbl.textContent = `${qual}%`;
      qualLbl.style.color = qual >= 85 ? '#34D399' : qual >= 65 ? '#FBBF24' : '#F87171';

      if (fillNorm >= 1 && !finishing) {
        finishing = true;
        tiltNorm = 0;
        slider.value = 0;
        slider.disabled = true;
        hintEl.innerHTML = `${svgIcon('water')} Khuôn đã đầy! Đang làm nguội tạo phôi rắn để đưa lên Đe...`;
        hintEl.style.color = '#34D399';
        this.onFinishPour3D?.(() => {
          if (!this.forgeSession || this.forgeSession.step !== 3) return;
          sound.playAnvilHammer(1);
          this.forgeSession.step = 4;
          this._renderForgeStep();
        });
        return;
      }

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  // ============================================================================
  // BƯỚC 4: ĐẬP PHÔI ĐỊNH HÌNH 3D BẰNG RAYCASTING TRỰC TIẾP TRÊN ĐE
  // ============================================================================
  _renderStep4Anvil3D() {
    const s = this.forgeSession;
    s.shapePoints = [];
    const alloy = computeAlloyProfile(s.oreBatches);
    const isArmor = s.template?.category === 'armor';

    this.modal.classList.add('forge-sharpen-mode');

    this.body.innerHTML = `
      <div class="inworld-3d-stage" id="anvil-3d-stage">
        <div class="armor-top-pill hud-interact-stop" style="margin:6px auto;width:fit-content;">
          <span>Mẫu: <strong style="color:#FBBF24">${s.template.name}</strong></span>
          <span>Nhát đập: <strong id="anvil-hit-badge" style="color:#4ADE80">0 / 8</strong></span>
          <span id="anvil-stage-txt" style="color:#FDE68A">${svgIcon('hand')} Chạm trực tiếp lên khối phôi 3D trên Đe!</span>
        </div>
      </div>
    `;

    const stageEl = document.getElementById('anvil-3d-stage');
    const badgeEl = document.getElementById('anvil-hit-badge');
    const stageTxt = document.getElementById('anvil-stage-txt');

    this._stopPropagationOnHud(stageEl);

    const stageLabels = [
      `${svgIcon('hand')} Chạm trực tiếp lên khối phôi 3D trên Đe!`,
      `${svgIcon('hammer')} Nhát 1/8: Phá thô & làm nóng đều mặt phôi!`,
      `${svgIcon('hammer')} Nhát 2/8: Kéo dãn & tán phẳng phôi nóng!`,
      `${svgIcon('hammer')} Nhát 3/8: Nén chặt thớ kim loại trung tâm!`,
      `${svgIcon('hammer')} Nhát 4/8: Dàn rộng đường viền phôi!`,
      `${svgIcon('hammer')} Nhát 5/8: Lõm định hình thớ kim loại!`,
      `${svgIcon('hammer')} Nhát 6/8: Rèn gọn phần ${isArmor ? 'vòm giáp!' : 'mũi & thân!'}`,
      `${svgIcon('hammer')} Nhát 7/8: Tạo sống & đường nét ${isArmor ? 'tấm giáp!' : 'lưỡi vũ khí!'}`,
      `${svgIcon('sparkles')} Nhát 8/8: Hoàn tất định hình phôi trên Đe!`,
    ];

    this.onStartStep4Anvil3D?.({
      template: s.template,
      alloy,
      onBilletHit: ({ nx, ny, hitCount }) => {
        if (!this.forgeSession || this.forgeSession.step !== 4) return;
        s.shapePoints.push({ x: nx, y: ny });
        badgeEl.textContent = `${hitCount} / 8`;
        stageTxt.innerHTML = stageLabels[hitCount] || '';
        stageTxt.style.color = hitCount >= 8 ? '#34D399' : '#FDE047';

        if (hitCount >= 8) {
          setTimeout(() => {
            if (this.forgeSession && this.forgeSession.step === 4) {
              this.forgeSession.step = 5;
              this._renderForgeStep();
            }
          }, 760);
        }
      },
      onBilletMiss: () => {
        stageTxt.innerHTML = `${svgIcon('warning')} Hãy chạm trúng lên khối phôi đỏ nằm trên mặt Đe!`;
        stageTxt.style.color = '#FB923C';
      },
    });

    this._bind3DPointerStage(stageEl);
  }

  // ============================================================================
  // BƯỚC 5: HOÀN THIỆN ĐỘ HOÀN HẢO (Đá Mài 3D / Đập Canh Nhịp Giáp 3D)
  // ============================================================================
  _renderStep5Perfection() {
    const s = this.forgeSession;
    if (s.template?.category === 'armor') {
      this._renderArmorRandomRhythm();
    } else {
      this._renderWeaponVerticalSharpen();
    }
  }

  _combinePerfectionScore(step5Score) {
    const pourQual = this.forgeSession?.pourQuality ?? 100;
    return Math.max(12, Math.min(100, Math.round(pourQual * 0.25 + step5Score * 0.75)));
  }

  // 5A: Vũ Khí — Bánh đá mài 3D xoay tít + Thanh mài DỌC
  _renderWeaponVerticalSharpen() {
    const s = this.forgeSession;
    const alloy = computeAlloyProfile(s.oreBatches);
    const previewItem = {
      templateId: s.template.id,
      primaryColor: alloy.primaryColor,
      secondaryColor: alloy.secondaryColor,
      emissiveColor: alloy.emissiveColor,
      alloyMetalness: alloy.alloyMetalness,
      alloyRoughness: alloy.alloyRoughness,
      alloyEmissiveIntensity: alloy.alloyEmissiveIntensity,
      enhanceLevel: 0,
      isScrap: false,
      shapeProfile: { lengthScale: 1, widthScale: 1, thicknessScale: 1 },
    };

    this.modal.classList.add('forge-sharpen-mode');
    this.onStartGrind3D?.(previewItem);
    sound.startGrindLoop();

    this.body.innerHTML = `
      <div class="sharpen-3d-hud">
        <div class="sharpen-left-dock">
          <div class="v-sharpen-track side-dock" id="v-sh-track">
            <div class="v-sharpen-zone" id="v-sh-zone" style="bottom:35%;height:30%"></div>
            <div class="v-sharpen-blade" id="v-sh-blade" style="bottom:50%"><span class="v-sharpen-blade-icon">${svgIcon('sword')}</span></div>
          </div>

          <div class="sharpen-side-stats">
            <div class="sharpen-contact-badge" id="sh-contact-badge">${svgIcon('arrow_up')} Canh vùng xanh</div>
            <div class="sharpen-stat-chip">
              <small>Thời gian</small>
              <strong id="sh-time" style="color:#38BDF8">10.0s</strong>
            </div>
            <div class="sharpen-stat-chip">
              <small>Hoàn Hảo</small>
              <strong id="sh-perf" style="color:#34D399">0%</strong>
            </div>
            <small class="muted-text" style="font-size:10px;line-height:1.25">Giữ nút phải để ép lưỡi vào đá mài 3D</small>
          </div>
        </div>

        <div class="sharpen-bottom-pad">
          <button class="bellows-lever-pad" id="btn-sharpen-hold" style="width:100%;min-height:84px;background:linear-gradient(145deg,#d97706,#92400e);border-color:#fde047">
            <span>${svgIcon('bolt')} GIỮ / THẢ MÀI SẮC</span>
            <small>Ép lưỡi vào đá mài 3D</small>
          </button>
        </div>
      </div>
    `;

    const trackEl = document.getElementById('v-sh-track');
    const zoneEl = document.getElementById('v-sh-zone');
    const bladeEl = document.getElementById('v-sh-blade');
    const contactEl = document.getElementById('sh-contact-badge');
    const timeEl = document.getElementById('sh-time');
    const perfEl = document.getElementById('sh-perf');
    const btn = document.getElementById('btn-sharpen-hold');

    let holding = false;
    let zoneBot = 0.35;
    const zoneH = 0.3;
    let zoneVel = 0;

    let bladePos = 0.5;
    let bladeTarget = 0.72;
    let timeLeft = 10.0;
    let onTargetSec = 0;

    zoneEl.style.bottom = `${zoneBot * 100}%`;
    zoneEl.style.height = `${zoneH * 100}%`;
    bladeEl.style.bottom = `${bladePos * 100}%`;

    const press = (e) => {
      e.preventDefault();
      holding = true;
    };
    const release = () => {
      holding = false;
    };

    btn.addEventListener('pointerdown', press);
    trackEl.addEventListener('pointerdown', press);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    this._registerCleanup(() => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      sound.stopGrindLoop();
      this.onStopGrind3D?.();
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 5) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;
      timeLeft = Math.max(0, timeLeft - dt);

      const accel = holding ? 3.1 : -2.65;
      zoneVel += accel * dt;
      zoneVel *= 0.91;
      zoneBot += zoneVel * dt;
      if (zoneBot < 0) {
        zoneBot = 0;
        zoneVel = Math.abs(zoneVel) * 0.25;
      }
      if (zoneBot > 1 - zoneH) {
        zoneBot = 1 - zoneH;
        zoneVel = -Math.abs(zoneVel) * 0.25;
      }

      if (Math.abs(bladeTarget - bladePos) < 0.05 || Math.random() < 0.028) {
        bladeTarget = 0.08 + Math.random() * 0.84;
      }
      bladePos += (bladeTarget - bladePos) * dt * 2.55;

      const inside = bladePos >= zoneBot && bladePos <= zoneBot + zoneH;
      if (inside) onTargetSec += dt;

      const step5Perf = Math.min(100, Math.round((onTargetSec / 7.5) * 100));
      const combined = this._combinePerfectionScore(step5Perf);
      s.perfectionScore = combined;

      sound.setGrindContact(inside);
      this.onUpdateGrind3D?.(inside, step5Perf);

      zoneEl.style.bottom = `${zoneBot * 100}%`;
      zoneEl.style.height = `${zoneH * 100}%`;
      zoneEl.classList.toggle('matched', inside);
      bladeEl.style.bottom = `${bladePos * 100}%`;
      timeEl.textContent = `${timeLeft.toFixed(1)}s`;
      perfEl.textContent = `${combined}%`;

      contactEl.classList.toggle('active', inside);
      contactEl.innerHTML = inside
        ? `${svgIcon('flame')} ĐANG MÀI — TIA LỬA!`
        : `${svgIcon('arrow_up')} Đưa vào vùng xanh`;

      if (timeLeft <= 0) {
        sound.stopGrindLoop();
        this.onStopGrind3D?.();
        s.step = 6;
        this._renderForgeStep();
        return;
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  // 5B: Giáp — Đặt Giáp Lên Đe 3D + Mỗi Lần Nhấn Là Cây Búa 3D Đập Vào Giáp (8 nhịp tốc độ nhanh ngẫu nhiên)
  _renderArmorRandomRhythm() {
    const s = this.forgeSession;
    const TOTAL_BEATS = 8;
    const alloy = computeAlloyProfile(s.oreBatches);
    const previewItem = {
      templateId: s.template.id,
      primaryColor: alloy.primaryColor,
      secondaryColor: alloy.secondaryColor,
      emissiveColor: alloy.emissiveColor,
      alloyMetalness: alloy.alloyMetalness,
      alloyRoughness: alloy.alloyRoughness,
      alloyEmissiveIntensity: alloy.alloyEmissiveIntensity,
      enhanceLevel: 0,
      isScrap: false,
      shapeProfile: { lengthScale: 1, widthScale: 1, thicknessScale: 1 },
    };

    this.modal.classList.add('forge-sharpen-mode', 'forge-armor-mode');
    this.onStartArmorHammer3D?.(previewItem);

    this.body.innerHTML = `
      <div class="armor-3d-hud">
        <div class="armor-top-pill">
          <span>Vòng nhịp: <strong id="ry-beat" style="color:#38BDF8">1/${TOTAL_BEATS}</strong></span>
          <span>Đánh giá: <strong id="ry-grade" style="color:#FBBF24">Chạm vòng để Búa đập Giáp!</strong></span>
          <span>Hoàn Hảo: <strong id="ry-avg" style="color:#34D399">0%</strong></span>
        </div>
        <canvas id="armor-rhythm-canvas" class="armor-hit-canvas"></canvas>
      </div>
    `;

    const canvas = document.getElementById('armor-rhythm-canvas');
    const ctx = canvas.getContext('2d');
    const beatEl = document.getElementById('ry-beat');
    const gradeEl = document.getElementById('ry-grade');
    const avgEl = document.getElementById('ry-avg');

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
      } else {
        canvas.width = 640;
        canvas.height = 240;
      }
    };
    syncCanvasSize();
    window.addEventListener('resize', syncCanvasSize);

    let beatIndex = 0;
    let totalScore = 0;
    const targetR = 30;
    let currentRing = null;
    const popups = [];

    const spawnRandomCircle = () => {
      syncCanvasSize();
      const w = canvas.width;
      const h = canvas.height;
      const marginX = Math.max(85, w * 0.22);
      const marginY = Math.max(58, h * 0.22);
      // Fast randomized shrink speed per beat (52..96 px/s) for dynamic rhythm
      const randomSpeed = 52 + Math.random() * 44;
      currentRing = {
        x: marginX + Math.random() * Math.max(40, w - marginX * 2),
        y: marginY + Math.random() * Math.max(40, h - marginY * 2),
        radius: 78 + Math.random() * 14,
        speed: randomSpeed,
        locked: false,
      };
    };
    spawnRandomCircle();

    const finishOrNext = (pts, label, col, snd, px, py, triggerHammer = true) => {
      totalScore += pts;
      beatIndex += 1;
      const step5Avg = Math.round(totalScore / beatIndex);
      const combined = this._combinePerfectionScore(step5Avg);
      s.perfectionScore = combined;

      if (triggerHammer) {
        this.onHitArmorHammer3D?.(step5Avg, snd);
      }
      sound.playRhythmHit(snd);
      window.AndroidBridge?.vibrate?.(snd === 'perfect' ? 38 : 24, snd === 'perfect' ? 180 : 140);

      gradeEl.textContent = label;
      gradeEl.style.color = col;
      avgEl.textContent = `${combined}%`;
      popups.push({ x: px, y: py, text: label, color: col, life: 36 });

      if (beatIndex >= TOTAL_BEATS) {
        currentRing = null;
        setTimeout(() => {
          if (this.forgeSession && this.forgeSession.step === 5) {
            this.onStopArmorHammer3D?.();
            this.forgeSession.step = 6;
            this._renderForgeStep();
          }
        }, 560);
      } else {
        beatEl.textContent = `${beatIndex + 1}/${TOTAL_BEATS}`;
        setTimeout(() => {
          if (this.forgeSession && this.forgeSession.step === 5) {
            spawnRandomCircle();
          }
        }, 140);
      }
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!currentRing || currentRing.locked || beatIndex >= TOTAL_BEATS) return;
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      const distToCenter = Math.hypot(px - currentRing.x, py - currentRing.y);

      if (distToCenter > 96) return;

      currentRing.locked = true;
      const ringDiff = Math.abs(currentRing.radius - targetR);

      if (ringDiff <= 7.5) {
        finishOrNext(100, 'Hoàn Hảo!', '#E879F9', 'perfect', currentRing.x, currentRing.y, true);
      } else if (ringDiff <= 15.5) {
        finishOrNext(82, 'Tuyệt Vời!', '#34D399', 'great', currentRing.x, currentRing.y, true);
      } else if (ringDiff <= 26) {
        finishOrNext(58, 'Tốt', '#60A5FA', 'good', currentRing.x, currentRing.y, true);
      } else {
        finishOrNext(24, 'Lệch Nhịp', '#F87171', 'bad', currentRing.x, currentRing.y, true);
      }
    });

    this._registerCleanup(() => {
      window.removeEventListener('resize', syncCanvasSize);
      this.onStopArmorHammer3D?.();
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 5) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (currentRing && !currentRing.locked) {
        currentRing.radius -= dt * (currentRing.speed || 64);
        if (currentRing.radius <= 6) {
          currentRing.locked = true;
          finishOrNext(18, 'Quá Trễ', '#F87171', 'bad', currentRing.x, currentRing.y, false);
        }
      }

      if (currentRing) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.2)';
        ctx.beginPath();
        ctx.arc(currentRing.x, currentRing.y, targetR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(currentRing.x, currentRing.y, targetR, 0, Math.PI * 2);
        ctx.stroke();

        const speedTint = (currentRing.speed || 60) >= 76 ? '#FB923C' : '#38BDF8';
        ctx.strokeStyle = Math.abs(currentRing.radius - targetR) <= 8 ? '#E879F9' : speedTint;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(currentRing.x, currentRing.y, Math.max(4, currentRing.radius), 0, Math.PI * 2);
        ctx.stroke();

        drawCanvasHammer(ctx, currentRing.x, currentRing.y);
      }

      for (let i = popups.length - 1; i >= 0; i--) {
        const p = popups[i];
        p.y -= 0.9;
        p.life -= 1;
        if (p.life <= 0) {
          popups.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = p.life / 36;
        ctx.fillStyle = p.color;
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 4;
        ctx.fillText(p.text, p.x, p.y);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      }

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  // ============================================================================
  // BƯỚC 6A: NHÚNG NƯỚC TÔI THÉP 3D (Kéo xuống thùng nước -> Khói trắng -> Nhấc lên)
  // ============================================================================
  _renderStep6QuenchDrag() {
    const s = this.forgeSession;
    const alloy = computeAlloyProfile(s.oreBatches);
    const previewItem = {
      templateId: s.template.id,
      category: s.template.category,
      primaryColor: alloy.primaryColor,
      secondaryColor: alloy.secondaryColor,
      emissiveColor: alloy.emissiveColor,
      alloyMetalness: alloy.alloyMetalness,
      alloyRoughness: alloy.alloyRoughness,
      alloyEmissiveIntensity: alloy.alloyEmissiveIntensity,
      enhanceLevel: 0,
      isScrap: false,
      shapeProfile: { lengthScale: 1, widthScale: 1, thicknessScale: 1 },
    };

    this.modal.classList.add('forge-sharpen-mode');

    this.body.innerHTML = `
      <div class="inworld-3d-stage" id="quench-3d-stage">
        <div class="inworld-top-pill hud-interact-stop" id="quench-drag-hint">
          ${svgIcon('arrow_down')} Chạm và <strong>KÉO XUỐNG</strong> để nhúng món đồ rực lửa vào <strong>Thùng Nước 3D</strong>!
        </div>

        <div class="quench-bottom-pill hud-interact-stop" id="quench-progress-card">
          <div style="display:flex;justify-content:space-between;font-size:12px">
            <span id="quench-phase-lbl" style="color:#BAE6FD;font-weight:800">Chờ nhúng nước...</span>
            <strong id="quench-pct-lbl" style="color:#FDE047">0%</strong>
          </div>
          <div class="heat-gauge-wrap" style="height:14px;max-width:none">
            <div class="heat-gauge-fill" id="quench-prog-bar" style="width:0%;background:linear-gradient(90deg,#0ea5e9,#34d399)"></div>
          </div>
        </div>
      </div>
    `;

    const stageEl = document.getElementById('quench-3d-stage');
    const hintEl = document.getElementById('quench-drag-hint');
    const phaseLbl = document.getElementById('quench-phase-lbl');
    const pctLbl = document.getElementById('quench-pct-lbl');
    const progBar = document.getElementById('quench-prog-bar');

    this._stopPropagationOnHud(stageEl);

    this.onStartStep6Quench3D?.({
      previewItem,
      onProgress: (prog, phase) => {
        const pct = Math.round(prog * 100);
        progBar.style.width = `${pct}%`;
        pctLbl.textContent = `${pct}%`;
        if (phase === 'boiling') {
          phaseLbl.innerHTML = `${svgIcon('water')} XÈO XÈO! Hơi nước bốc nghi ngút...`;
          hintEl.innerHTML = `${svgIcon('water')} <strong>XÈO XÈO!</strong> Đang tôi thép tạo độ cứng tối đa...`;
          hintEl.style.color = '#7DD3FC';
        } else if (phase === 'lifting') {
          phaseLbl.innerHTML = `${svgIcon('sparkles')} Tự động nhấc thành phẩm lên...`;
          hintEl.innerHTML = `${svgIcon('sparkles')} <strong>TUYỆT MỸ!</strong> Món đồ sáng bóng đang được nhấc ra khỏi nước!`;
          hintEl.style.color = '#FDE047';
        } else if (phase === 'showcase') {
          phaseLbl.innerHTML = `${svgIcon('star')} Tôi luyện hoàn tất!`;
        }
      },
      onComplete: () => {
        if (this.forgeSession && this.forgeSession.step === 6 && !this.forgeSession.createdItem) {
          this._finishForging();
        }
      },
    });

    this._bind3DPointerStage(stageEl);
  }

  _finishForging() {
    const s = this.forgeSession;
    if (!s || s.createdItem) return;
    const item = gameState.createForgedItem({
      oreBatches: s.oreBatches,
      template: s.template,
      shapePoints: s.shapePoints,
      perfectionScore: s.perfectionScore,
    });
    if (!item) {
      this.onToast('Không đủ quặng để hoàn thành vật phẩm!', '#F87171');
      this.closeForge();
      return;
    }
    s.createdItem = item;
    this.onItemCreated?.(item);

    if (this.onRunTrialCutscene) {
      this.stopAnimations();
      this.modal.classList.remove('forge-sharpen-mode', 'forge-armor-mode');
      this.modal.classList.add('hidden');
      if (this.trialBanner) {
        this.trialBanner.innerHTML =
          item.category === 'weapon'
            ? `${svgIcon('sword')} ĐANG THỬ NGHIỆM ${item.name.toUpperCase()} (Hoàn Hảo ${item.perfection}%)...`
            : `${svgIcon('shield')} ĐANG THỬ NGHIỆM HỘ THỂ ${item.name.toUpperCase()}...`;
      }
      this.trialOverlay?.classList.remove('hidden');

      this.onRunTrialCutscene(item, () => {
        this.trialOverlay?.classList.add('hidden');
        if (!this.forgeSession) return;
        sound.playEnhanceSuccess(2);
        this.modal.classList.remove('hidden');
        this._renderForgeStep();
      });
    } else {
      sound.playEnhanceSuccess(2);
      this.onCloseForge3D?.();
      this._renderForgeStep();
    }
  }

  // BƯỚC 6B: BẢNG TỔNG KẾT THÀNH PHẨM & HÀNH ĐỘNG (Cường hóa / Treo giá / Bán nợ)
  _renderStep6Summary() {
    const item = this.forgeSession?.createdItem;
    if (!item) {
      this.closeForge();
      return;
    }
    const compList = item.alloyComposition || computeAlloyProfile(item.oreBatches).composition;

    this.body.innerHTML = `
      <div class="forge-center-col">
        <div class="created-badge" style="border-color:${item.primaryColor};box-shadow:0 0 28px ${item.emissiveColor || item.primaryColor}">
          <h3 style="color:#FDE68A">${svgIcon('sparkles')} ${item.name}</h3>
          <div class="alloy-recipe-list">
            ${compList
              .map(
                (c) => `<span class="alloy-pill" style="border-color:${c.color}">
                  <span class="dot" style="background:${c.color}"></span>
                  <span>${c.name} <strong>${formatAlloyPct(c.pct)}</strong></span>
                  <small class="muted-text">(${c.count})</small>
                </span>`
              )
              .join('')}
          </div>
          <div class="stat-pills">
            <span>Độ Hoàn Hảo: <strong style="color:#34D399">${item.perfection}%</strong></span>
            <span>${item.category === 'weapon' ? 'Sức Công' : 'Sức Thủ'}: <strong style="color:#F87171">${item.currentStat}</strong></span>
            <span>Tốc Độ: <strong style="color:#38BDF8">${item.speedStat}</strong></span>
            <span>Giá Bán Dự Kiến: <strong style="color:#FBBF24">${item.sellValue.toLocaleString()} G</strong></span>
          </div>
        </div>
        <div class="row-actions">
          <button class="big-action-btn purple" id="btn-goto-enhance">${svgIcon('sparkles')} Đem Đi Cường Hóa +1..+10</button>
          <button class="big-action-btn cyan" id="btn-mount-rack">${svgIcon('trophy')} Treo Lên Giá Kỷ Niệm</button>
          <button class="big-action-btn orange" id="btn-sell-collector">${svgIcon('gold')} Bán Cho Ông Chủ Nợ</button>
          <button class="big-action-btn" id="btn-keep-item">${svgIcon('bag')} Cất Túi</button>
        </div>
      </div>
    `;

    document.getElementById('btn-goto-enhance').addEventListener('click', () => {
      const id = item.id;
      this.closeForge();
      this.openEnhance(id);
    });
    document.getElementById('btn-mount-rack').addEventListener('click', () => {
      const created = item;
      this.closeForge();
      this.onOpenRackForItem?.(created);
    });
    document.getElementById('btn-sell-collector').addEventListener('click', () => {
      const created = item;
      this.closeForge();
      this.onOpenDebtForItem?.(created);
    });
    document.getElementById('btn-keep-item').addEventListener('click', () => {
      this.closeForge();
    });
  }

  // ============ IN-WORLD 3D ENHANCEMENT ANVIL (+1..+10) ============
  openEnhance(preselectId = null) {
    this.enhanceBusy = false;
    const items = gameState.state.inventory.filter((i) => !i.isScrap);
    const chosen = items.find((i) => i.id === preselectId) || items[0] || null;
    this.selectedEnhanceId = chosen?.id || null;
    this.enhanceModal.classList.add('enhance-3d-mode');
    this.enhanceModal.classList.remove('hidden');
    this.onStartEnhance3D?.(chosen);
    this._renderEnhance();
    return true;
  }

  closeEnhance() {
    this.enhanceBusy = false;
    this.enhanceModal.classList.add('hidden');
    this.enhanceModal.classList.remove('enhance-3d-mode');
    this.onCloseEnhance3D?.();
    this.onModalClose?.();
  }

  _renderEnhance(lastOutcomeMsg = null) {
    const items = gameState.state.inventory.filter((i) => !i.isScrap);
    const current = items.find((i) => i.id === this.selectedEnhanceId) || items[0] || null;
    if (current) this.selectedEnhanceId = current.id;

    if (!current) {
      this.onEnhanceItemChanged3D?.(null);
      this.enhanceBody.innerHTML = `
        <div class="enhance-3d-shell">
          ${lastOutcomeMsg ? `<div class="outcome-banner ${lastOutcomeMsg.type || 'fail'} enhance-3d-banner">${lastOutcomeMsg.text || lastOutcomeMsg}</div>` : ''}
          <div class="enhance-3d-right" style="margin:auto">
            <p class="muted-text">Chưa có vũ khí hoặc giáp nào trong túi để cường hóa. Hãy rèn đồ ở Lò Rèn trước!</p>
            <button class="big-action-btn" id="btn-stop-enhance-empty">${svgIcon('check')} ĐÓNG BÀN CƯỜNG HÓA</button>
          </div>
        </div>
      `;
      document.getElementById('btn-stop-enhance-empty')?.addEventListener('click', () => this.closeEnhance());
      return;
    }

    const info = gameState.getEnhanceInfo(current);
    const plusLabel = current.enhanceLevel > 0 ? `+${current.enhanceLevel}` : '+0';
    const shatterPct = info ? Math.round((info.shatterRate || 0) * 100) : 0;

    this.enhanceBody.innerHTML = `
      <div class="enhance-3d-shell">
        ${lastOutcomeMsg ? `<div class="outcome-banner ${lastOutcomeMsg.type} enhance-3d-banner">${lastOutcomeMsg.text}</div>` : ''}

        <div class="enhance-3d-left">
          <div style="font-size:11px;font-weight:800;color:#E9D5FF">Chọn trang bị (${items.length})</div>
          ${items
            .map(
              (it) => `<button class="list-item-btn ${it.id === current.id ? 'active' : ''}" data-pick-enh="${it.id}">
                <span>${it.name} ${it.enhanceLevel > 0 ? `<strong style="color:#E879F9">+${it.enhanceLevel}</strong>` : ''}</span>
                <small>${it.sellValue.toLocaleString()} G</small>
              </button>`
            )
            .join('')}
        </div>

        <div class="enhance-3d-right">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <strong style="color:#F8FAFC;font-size:13px">${current.name} <span style="color:#E879F9">${plusLabel}</span></strong>
            <span style="font-size:11px;color:#FBBF24;font-weight:800">${current.sellValue.toLocaleString()} G</span>
          </div>
          <div class="muted-text">${current.category === 'weapon' ? 'Sức Công' : 'Sức Thủ'}: <strong style="color:#38BDF8">${current.currentStat}</strong> • Hoàn hảo: ${current.perfection}%</div>
          ${
            info
              ? `
            <div class="enhance-info-box">
              <div>Mục tiêu: <strong style="color:#E879F9">+${info.nextLv}</strong> • Thành công: <strong style="color:#34D399">${info.rate}%</strong></div>
              <div>Giá mới: <strong style="color:#FBBF24">${info.nextSell.toLocaleString()} G</strong> (x${info.mul})</div>
              <div class="risk-tag ${info.riskShatter ? 'danger' : 'safe'}">
                ${
                  info.riskShatter
                    ? `${svgIcon('warning')} Tỉ lệ vỡ: <strong>${shatterPct}%</strong> (Thất bại còn lại chỉ tụt 1 cấp)`
                    : `${svgIcon('shield')} An toàn 0% vỡ (+1 đến +4): Thất bại chỉ tụt 1 cấp.`
                }
              </div>
            </div>
            <div class="row-actions">
              <button class="big-action-btn purple" id="btn-do-enhance" ${this.enhanceBusy ? 'disabled' : ''}>${svgIcon('anvil')} ĐẬP +${info.nextLv} (${info.rate}%)</button>
              <button class="big-action-btn" id="btn-stop-enhance" ${this.enhanceBusy ? 'disabled' : ''}>${svgIcon('check')} CHỐT ĐỒ</button>
            </div>
          `
              : `<div class="outcome-banner success">${svgIcon('star')} ĐÃ ĐẠT CẤP TỐI ĐA +10 HUYỀN THOẠI!</div>
                 <button class="big-action-btn" id="btn-stop-enhance">${svgIcon('check')} CHỐT THÀNH QUẢ</button>`
          }
        </div>
      </div>
    `;

    this.enhanceBody.querySelectorAll('[data-pick-enh]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.enhanceBusy) return;
        this.selectedEnhanceId = btn.dataset.pickEnh;
        const picked = gameState.state.inventory.find((i) => i.id === this.selectedEnhanceId) || null;
        this.onEnhanceItemChanged3D?.(picked);
        this._renderEnhance();
      });
    });

    document.getElementById('btn-stop-enhance')?.addEventListener('click', () => {
      if (this.enhanceBusy) return;
      this.closeEnhance();
    });

    document.getElementById('btn-do-enhance')?.addEventListener('click', () => {
      if (this.enhanceBusy) return;
      this.enhanceBusy = true;
      const doBtn = document.getElementById('btn-do-enhance');
      const stopBtn = document.getElementById('btn-stop-enhance');
      if (doBtn) doBtn.disabled = true;
      if (stopBtn) stopBtn.disabled = true;

      const res = gameState.attemptEnhance(current.id);
      if (!res.ok) {
        this.enhanceBusy = false;
        this._renderEnhance();
        return;
      }

      const fireOutcome = () => {
        this.enhanceBusy = false;
        this.onItemCreated?.(res.item);
        if (res.outcome === 'success') {
          sound.playEnhanceSuccess(res.item.enhanceLevel);
          window.AndroidBridge?.vibrate?.(45, 220);
          this._renderEnhance({
            type: 'success',
            text: `${svgIcon('sparkles')} THÀNH CÔNG! ${res.item.name} đã đạt +${res.item.enhanceLevel}!`,
          });
        } else if (res.outcome === 'shatter') {
          sound.playShatter();
          window.AndroidBridge?.vibrate?.(90, 255);
          this.selectedEnhanceId = null;
          this.onDangerAlert?.('RẮC! TRANG BỊ ĐÃ NỨT VỠ THÀNH PHẾ LIỆU!', 'shatter', 2600);
          this._renderEnhance({
            type: 'fail',
            text: `${svgIcon('skull')} RẮC! Món đồ đã nứt vỡ thành Phế Liệu (${res.item.sellValue} G)!`,
          });
        } else {
          sound.playEnhanceFail();
          window.AndroidBridge?.vibrate?.(45, 160);
          this.onDangerAlert?.(`CƯỜNG HÓA THẤT BẠI! TỤT XUỐNG +${res.item.enhanceLevel}`, 'warn', 1700);
          this._renderEnhance({
            type: 'warn',
            text: `${svgIcon('warning')} THẤT BẠI! Vật phẩm bị tụt xuống +${res.item.enhanceLevel}.`,
          });
        }
      };

      if (this.onTriggerEnhanceHammer3D) {
        this.onTriggerEnhanceHammer3D(res.outcome, res.item, fireOutcome);
      } else {
        this.onEnhanceItemChanged3D?.(res.item);
        fireOutcome();
      }
    });
  }
}
