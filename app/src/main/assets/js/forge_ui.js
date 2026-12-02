import { sound } from './audio.js';
import { GEAR_TEMPLATES, ORE_MAP, RARITIES, computeAlloyProfile, formatAlloyPct } from './data.js';
import { gameState } from './state.js';

const FORGE_STEPS_META = [
  { num: 1, icon: '🔥', label: 'Thổi Lửa', pct: 0 },
  { num: 2, icon: '🪨', label: 'Chọn Quặng', pct: 17 },
  { num: 3, icon: '🏺', label: 'Đổ Khuôn', pct: 33 },
  { num: 4, icon: '🔨', label: 'Đập 4 Búa', pct: 50 },
  { num: 5, icon: '⚙️', label: 'Mài/Gõ Nhịp', pct: 67 },
  { num: 6, icon: '💧', label: 'Nhúng Nước & Thử Đồ', pct: 83 },
];

export class ForgeAndEnhanceUI {
  constructor({
    onModalClose,
    onItemCreated,
    onToast,
    onStartGrind3D,
    onUpdateGrind3D,
    onStopGrind3D,
    onStartArmorHammer3D,
    onHitArmorHammer3D,
    onStopArmorHammer3D,
    onRunTrialCutscene,
    onOpenRackForItem,
    onOpenDebtForItem,
  }) {
    this.onModalClose = onModalClose;
    this.onItemCreated = onItemCreated;
    this.onToast = onToast;
    this.onStartGrind3D = onStartGrind3D;
    this.onUpdateGrind3D = onUpdateGrind3D;
    this.onStopGrind3D = onStopGrind3D;
    this.onStartArmorHammer3D = onStartArmorHammer3D;
    this.onHitArmorHammer3D = onHitArmorHammer3D;
    this.onStopArmorHammer3D = onStopArmorHammer3D;
    this.onRunTrialCutscene = onRunTrialCutscene;
    this.onOpenRackForItem = onOpenRackForItem;
    this.onOpenDebtForItem = onOpenDebtForItem;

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
      heat: 18,
      oreBatches: [], // [{ oreId, count }] max 5 distinct ore types, unlimited count per type
      moldType: 'weapon',
      template: GEAR_TEMPLATES.dao_gam,
      shapePoints: [],
      quenchDone: false,
      perfectionScore: 0,
      createdItem: null,
    };
    this.modal.classList.remove('forge-sharpen-mode', 'forge-armor-mode');
    this.modal.classList.remove('hidden');
    this._renderForgeStep();
    return true;
  }

  closeForge() {
    this.stopAnimations();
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
          const mark = isDone ? '✓' : `${st.num}.`;
          return `<div class="fp-step ${cls}"><span>${st.icon}</span><span>${mark} ${st.label}</span></div>`;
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
      1: 'Bước 1/6: Thổi Lửa Bễ Lò (Giữ Vùng Mục Tiêu 3s)',
      2: 'Bước 2/6: Chọn & Bỏ Quặng Vào Nồi Nấu (Tối đa 5 Loại)',
      3: 'Bước 3/6: Đổ Kim Loại Lỏng Ra Khuôn',
      4: 'Bước 4/6: Đập Phôi Định Hình (4 Nhát Búa 3D)',
      5: `Bước 5/6: Hoàn Thiện (${s.template?.category === 'armor' ? 'Đập Canh Nhịp Giáp' : 'Mài Sắc Vũ Khí 10s'})`,
      6: s.createdItem ? 'Bước 6/6: Thành Phẩm Rèn Hoàn Tất!' : 'Bước 6/6: Kéo Thả Nhúng Nước Tôi Thép',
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
  // BƯỚC 1: THỔI LỬA BỄ LÒ (Thanh nhiệt dọc + Vùng mục tiêu cao + Giữ 3 giây)
  // ============================================================================
  _renderStep1Bellows() {
    const s = this.forgeSession;
    s.heat = 22;
    const TARGET_MIN = 72;
    const TARGET_MAX = 94;
    const REQUIRED_HOLD = 3.0;

    this.body.innerHTML = `
      <div class="bellows-arena">
        <div class="v-heat-col">
          <strong style="font-size:11px;color:#4ADE80">Mục tiêu</strong>
          <div class="v-heat-track">
            <div class="v-heat-target" title="Vùng nhiệt 72% - 94%"></div>
            <div class="v-heat-fill" id="v-heat-fill" style="height:${s.heat}%"></div>
          </div>
          <strong id="v-heat-pct" style="font-size:13px;color:#FBBF24">${Math.round(s.heat)}%</strong>
        </div>

        <div class="bellows-center-pane">
          <canvas id="bellows-canvas" width="290" height="190" class="mini-canvas"></canvas>
          <div id="bellows-status" class="muted-text" style="font-weight:700">Thổi đều nhịp để đưa nhiệt lên vùng xanh & giữ 3.0s!</div>
        </div>

        <div class="bellows-right-pane">
          <div style="font-size:12px;display:flex;justify-content:space-between">
            <span>Giữ trong vùng (3s):</span>
            <strong id="bellows-hold-txt" style="color:#4ADE80">0.0s / 3.0s</strong>
          </div>
          <div class="hold-progress-wrap">
            <div class="hold-progress-fill" id="bellows-hold-fill"></div>
          </div>

          <div style="font-size:11px;display:flex;justify-content:space-between;color:#CBD5E1">
            <span>Thể lực nhịp thổi:</span>
            <strong id="bellows-stam-txt">100%</strong>
          </div>
          <div class="hold-progress-wrap" style="height:12px;border-color:rgba(56,189,248,0.45)">
            <div class="hold-progress-fill" id="bellows-stam-fill" style="width:100%;background:#38BDF8"></div>
          </div>

          <button class="bellows-lever-pad" id="bellows-lever-pad">
            <span style="font-size:20px">💨 BƠM BỄ LÒ</span>
            <small style="font-weight:600;opacity:0.9">Chạm nhanh hoặc Vuốt xuống đều nhịp</small>
          </button>
        </div>
      </div>
    `;

    const canvas = document.getElementById('bellows-canvas');
    const ctx = canvas.getContext('2d');
    const heatFill = document.getElementById('v-heat-fill');
    const heatPct = document.getElementById('v-heat-pct');
    const statusEl = document.getElementById('bellows-status');
    const holdTxt = document.getElementById('bellows-hold-txt');
    const holdFill = document.getElementById('bellows-hold-fill');
    const stamTxt = document.getElementById('bellows-stam-txt');
    const stamFill = document.getElementById('bellows-stam-fill');
    const pad = document.getElementById('bellows-lever-pad');

    let holdSec = 0;
    let stamina = 100;
    let lastPumpMs = 0;
    let bellowsCompress = 0; // 0..1 animation
    let swipeStartY = null;
    let swipeTriggered = false;
    const embers = [];
    const gusts = [];

    const triggerPump = (powerMul = 1, isSwipeBoost = false) => {
      if (!this.forgeSession || this.forgeSession.step !== 1) return;
      const now = performance.now();
      const gap = lastPumpMs > 0 ? now - lastPumpMs : 250;
      bellowsCompress = 1.0;

      if (isSwipeBoost) {
        // Reward smooth swipe continuation on the same touch without spam penalty
        lastPumpMs = now;
        stamina = Math.min(100, stamina + 4);
        s.heat = Math.min(100, s.heat + 6.5 * powerMul);
        sound.playBellows();
        return;
      }

      lastPumpMs = now;

      // Rhythm check: < 90ms frantic tapping drains stamina & causes chaotic slip
      if (gap < 90) {
        stamina = Math.max(0, stamina - 16);
        s.heat = Math.max(8, s.heat - 5.0);
        sound.playBellowsPenalty();
        statusEl.textContent = '⚠️ Thổi loạn nhịp! Hãy giữ nhịp đều tay!';
        statusEl.style.color = '#F87171';
        window.AndroidBridge?.vibrate?.(30, 170);
        return;
      }

      if (stamina < 18) {
        s.heat = Math.max(8, s.heat - 2);
        sound.playBellowsPenalty();
        statusEl.textContent = '🥵 Mất sức! Nghỉ nửa giây rồi thổi đều!';
        statusEl.style.color = '#FBBF24';
        return;
      }

      // Optimal rhythm (110..360ms) gives strong boost & minimal stamina drain
      const inOptimal = gap >= 110 && gap <= 360;
      const gain = (inOptimal ? 13.0 : 9.6) * powerMul;
      stamina = Math.max(0, stamina - (inOptimal ? 3.5 : 6.5));
      s.heat = Math.min(100, s.heat + gain);

      sound.playBellows();
      window.AndroidBridge?.vibrate?.(14, 95);

      for (let i = 0; i < 4; i++) {
        gusts.push({ x: 112, y: 128 + (Math.random() - 0.5) * 10, vx: 3.6 + Math.random() * 2, life: 22 });
      }
      for (let i = 0; i < 5; i++) {
        embers.push({
          x: 185 + Math.random() * 70,
          y: 138,
          vx: (Math.random() - 0.5) * 1.8,
          vy: -1.8 - Math.random() * 2.5,
          life: 28,
        });
      }
    };

    const onDown = (e) => {
      e.preventDefault();
      swipeStartY = e.clientY;
      swipeTriggered = false;
      pad.classList.add('pumping');
      triggerPump(1.0, false);
    };
    const onMove = (e) => {
      if (swipeStartY !== null && !swipeTriggered && Math.abs(e.clientY - swipeStartY) > 28) {
        swipeTriggered = true;
        triggerPump(1.0, true);
      }
    };
    const onUp = () => {
      swipeStartY = null;
      pad.classList.remove('pumping');
    };

    pad.addEventListener('pointerdown', onDown);
    pad.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    this._registerCleanup(() => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 1) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;

      // Rapid heat decay when idle, plus stamina recovery
      const coolRate = s.heat > 65 ? 27 : 20;
      s.heat = Math.max(5, s.heat - coolRate * dt);
      stamina = Math.min(100, stamina + dt * 26);
      bellowsCompress = Math.max(0, bellowsCompress - dt * 5.2);

      // Overheat soft pushback
      if (s.heat > TARGET_MAX) {
        statusEl.textContent = '🔥 Quá nóng (>94%)! Giảm nhẹ nhịp!';
        statusEl.style.color = '#FB923C';
        holdSec = Math.max(0, holdSec - dt * 0.45);
      } else if (s.heat >= TARGET_MIN) {
        holdSec = Math.min(REQUIRED_HOLD, holdSec + dt);
        statusEl.textContent = '✅ Tuyệt vời! Giữ nguyên nhịp trong vùng xanh!';
        statusEl.style.color = '#4ADE80';
      } else {
        holdSec = Math.max(0, holdSec - dt * 0.65);
        if (s.heat < 25) {
          statusEl.textContent = '💨 Lửa sắp tắt! Thổi nhanh & đều nhịp!';
          statusEl.style.color = '#CBD5E1';
        }
      }

      // DOM sync
      heatFill.style.height = `${s.heat}%`;
      heatPct.textContent = `${Math.round(s.heat)}%`;
      holdTxt.textContent = `${holdSec.toFixed(1)}s / ${REQUIRED_HOLD.toFixed(1)}s`;
      holdFill.style.width = `${(holdSec / REQUIRED_HOLD) * 100}%`;
      stamTxt.textContent = `${Math.round(stamina)}%`;
      stamFill.style.width = `${stamina}%`;

      // Canvas Draw: Bellows Pipe + Coal Hearth + Dynamic Flames
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Stone hearth background
      ctx.fillStyle = '#292524';
      ctx.fillRect(148, 128, 128, 52);
      ctx.fillStyle = '#44403C';
      ctx.fillRect(142, 120, 140, 12);

      // Glowing coals bed
      const glowAlpha = 0.25 + (s.heat / 100) * 0.75;
      ctx.fillStyle = `rgba(255, 90, 20, ${glowAlpha})`;
      ctx.fillRect(156, 124, 112, 18);

      // Animated flames scaled by heat
      const flameH = 14 + (s.heat / 100) * 92;
      for (let f = 0; f < 5; f++) {
        const fx = 168 + f * 22 + Math.sin(now * 0.012 + f) * 4;
        const fh = flameH * (0.78 + Math.sin(now * 0.018 + f * 1.7) * 0.22);
        const grad = ctx.createLinearGradient(fx, 128, fx, 128 - fh);
        grad.addColorStop(0, '#EA580C');
        grad.addColorStop(0.55, '#FACC15');
        grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(fx - 13, 128);
        ctx.quadraticCurveTo(fx - 5, 128 - fh * 0.6, fx, 128 - fh);
        ctx.quadraticCurveTo(fx + 5, 128 - fh * 0.6, fx + 13, 128);
        ctx.fill();
      }

      // Bellows Nozzle & Leather Accordion on Left
      ctx.fillStyle = '#64748B';
      ctx.fillRect(92, 126, 62, 10);
      const compY = bellowsCompress * 16;
      ctx.fillStyle = '#7C2D12';
      ctx.beginPath();
      ctx.moveTo(20, 78 + compY);
      ctx.lineTo(94, 114);
      ctx.lineTo(94, 146);
      ctx.lineTo(20, 154);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Air gusts
      for (let i = gusts.length - 1; i >= 0; i--) {
        const g = gusts[i];
        g.x += g.vx;
        g.life -= 1;
        if (g.life <= 0) {
          gusts.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(186, 230, 253, ${g.life / 22})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(g.x, g.y);
        ctx.lineTo(g.x + 14, g.y);
        ctx.stroke();
      }

      // Sparks/Embers
      for (let i = embers.length - 1; i >= 0; i--) {
        const em = embers[i];
        em.x += em.vx;
        em.y += em.vy;
        em.life -= 1;
        if (em.life <= 0) {
          embers.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(253, 224, 71, ${em.life / 28})`;
        ctx.fillRect(em.x, em.y, 4, 4);
      }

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
  // BƯỚC 2: CHỌN & BỎ QUẶNG VÀO NỒI NẤU (Tối đa 5 loại quặng, không giới hạn SL)
  // ============================================================================
  _renderStep2Crucible() {
    const s = this.forgeSession;
    const ownedOres = Object.entries(gameState.state.ores)
      .filter(([id, count]) => count > 0 && Boolean(ORE_MAP[id]))
      .map(([id, count]) => ({ ...ORE_MAP[id], count }));

    const getBatch = (oreId) => s.oreBatches.find((b) => b.oreId === oreId);
    const totalOreCount = s.oreBatches.reduce((sum, b) => sum + b.count, 0);
    const alloy = computeAlloyProfile(s.oreBatches);
    const pctMap = Object.fromEntries(alloy.composition.map((c) => [c.oreId, c.pct]));
    const probTable = gameState.getMoldProbabilityTable(s.moldType, Math.max(1, totalOreCount));
    const maxPct = Math.max(...probTable.map((p) => p.pct));

    this.body.innerHTML = `
      <div class="mold-grid">
        <div class="mold-panel">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h4>🎒 Túi Quặng</h4>
            <small class="muted-text">Chạm để thêm vào nồi</small>
          </div>
          <div class="ore-picker-list">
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

        <div class="mold-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
            <h4>🍲 Nồi Nấu (${s.oreBatches.length}/5 loại)</h4>
            <strong style="font-size:12px;color:#FBBF24">Tổng: ${totalOreCount} quặng</strong>
          </div>

          <div class="crucible-slots">
            ${[0, 1, 2, 3, 4]
              .map((idx) => {
                const batch = s.oreBatches[idx];
                if (!batch) {
                  return `<div class="crucible-slot-row"><span class="muted-text">Ô #${idx + 1}: Trống</span></div>`;
                }
                const ore = ORE_MAP[batch.oreId];
                const maxOwned = gameState.state.ores[batch.oreId] || 0;
                const pctLabel = formatAlloyPct(pctMap[batch.oreId] || 0);
                return `
                  <div class="crucible-slot-row filled" style="border-color:${ore.color}">
                    <span style="display:flex;align-items:center;gap:5px;font-weight:700;color:${ore.color};flex-wrap:wrap">
                      <span class="dot" style="background:${ore.color}"></span>${ore.name}
                      <span class="ore-pct-badge">${pctLabel}</span>
                      <small style="color:#94A3B8">/${maxOwned}</small>
                    </span>
                    <div class="qty-controls">
                      <button class="qty-btn" data-qty-delta="${idx}:-5">-5</button>
                      <button class="qty-btn" data-qty-delta="${idx}:-1">-</button>
                      <span class="qty-val">${batch.count}</span>
                      <button class="qty-btn" data-qty-delta="${idx}:1">+</button>
                      <button class="qty-btn" data-qty-delta="${idx}:5">+5</button>
                      <button class="qty-btn danger" data-qty-remove="${idx}">✕</button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>

          ${
            totalOreCount > 0
              ? `
            <div class="alloy-preview-strip">
              <div class="alloy-swatch" style="background:linear-gradient(135deg,${alloy.primaryColor},${alloy.secondaryColor});box-shadow:0 0 10px ${alloy.emissiveColor}"></div>
              <div style="flex:1;min-width:0">
                <div style="font-size:10px;color:#94A3B8">🎨 Hợp Kim Pha Trộn (Bóng ${(alloy.alloyMetalness * 100).toFixed(0)}%)</div>
                <div style="font-weight:700;color:#F8FAFC;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${alloy.compositionText}</div>
              </div>
            </div>
          `
              : ''
          }

          <div class="mold-type-row">
            <button class="tab-pill ${s.moldType === 'weapon' ? 'active' : ''}" data-mtype="weapon">⚔️ Nhánh Vũ Khí</button>
            <button class="tab-pill ${s.moldType === 'armor' ? 'active' : ''}" data-mtype="armor">🛡️ Nhánh Giáp</button>
          </div>

          <div class="prob-corner-box">
            <div style="display:flex;justify-content:space-between;font-size:11px;color:#FDE68A">
              <strong>📊 Dự Đoán Tỉ Lệ (%) theo Tổng Quặng</strong>
              <span>${totalOreCount === 0 ? 'Bỏ quặng vào nồi' : `${totalOreCount} quặng`}</span>
            </div>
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
            🔥 NUNG CHẢY & ĐỔ KHUÔN (${totalOreCount} Quặng)
          </button>
        </div>
      </div>
    `;

    this.body.querySelectorAll('[data-add-ore]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const oreId = btn.dataset.addOre;
        const owned = gameState.state.ores[oreId] || 0;
        const existing = getBatch(oreId);
        if (existing) {
          if (existing.count < owned) existing.count += 1;
        } else if (s.oreBatches.length < 5 && owned > 0) {
          s.oreBatches.push({ oreId, count: 1 });
        }
        sound.playCoins();
        this._renderStep2Crucible();
      });
    });

    this.body.querySelectorAll('[data-qty-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [idxStr, deltaStr] = btn.dataset.qtyDelta.split(':');
        const idx = Number(idxStr);
        const delta = Number(deltaStr);
        const batch = s.oreBatches[idx];
        if (!batch) return;
        const maxOwned = gameState.state.ores[batch.oreId] || 0;
        const next = Math.min(maxOwned, batch.count + delta);
        if (next <= 0) {
          s.oreBatches.splice(idx, 1);
        } else {
          batch.count = next;
        }
        sound.playCoins();
        this._renderStep2Crucible();
      });
    });

    this.body.querySelectorAll('[data-qty-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.oreBatches.splice(Number(btn.dataset.qtyRemove), 1);
        this._renderStep2Crucible();
      });
    });

    this.body.querySelectorAll('[data-mtype]').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.moldType = btn.dataset.mtype;
        this._renderStep2Crucible();
      });
    });

    document.getElementById('btn-melt-crucible')?.addEventListener('click', () => {
      if (totalOreCount <= 0) return;
      s.template = gameState.rollTemplateFromBranch(s.moldType, totalOreCount);
      sound.playPourMolten();
      window.AndroidBridge?.vibrate?.(35, 130);
      s.step = 3;
      this._renderForgeStep();
    });
  }

  // ============================================================================
  // BƯỚC 3: ĐỔ KIM LOẠI LỎNG RA KHUÔN (Kéo thanh trượt nghiêng nồi sôi)
  // ============================================================================
  _renderStep3PourMolten() {
    const s = this.forgeSession;
    const alloy = computeAlloyProfile(s.oreBatches);
    const moltenColor = alloy.primaryColor || '#FB923C';
    const moltenAccent = alloy.secondaryColor || '#FACC15';
    const moltenGlow = alloy.emissiveColor || '#F97316';

    this.body.innerHTML = `
      <div class="landscape-split">
        <div class="landscape-pane" style="flex:1.25 1 280px">
          <canvas id="pour-canvas" width="400" height="195" class="mini-canvas"></canvas>
        </div>
        <div class="landscape-pane" style="flex:1 1 220px">
          <div style="font-size:13px">Khuôn mục tiêu: <strong style="color:#FBBF24">${s.template.name}</strong></div>
          <p class="muted-text" id="pour-hint">Kéo thanh trượt sang phải hoặc giữ nút để nghiêng nồi rót từ từ!</p>
          <div class="heat-gauge-wrap" style="height:22px">
            <div class="heat-gauge-fill" id="pour-fill-bar" style="width:0%;background:linear-gradient(90deg,#f97316,#facc15)"></div>
            <span class="heat-gauge-label" id="pour-fill-lbl">Độ đầy khuôn: 0%</span>
          </div>
          <label style="font-size:12px;width:100%">
            <span>Độ nghiêng nồi: <strong id="pour-tilt-lbl">0°</strong></span>
            <input type="range" id="pour-tilt-slider" class="pour-slider" min="0" max="100" value="0" />
          </label>
          <button class="big-action-btn orange" id="btn-hold-tilt">🏺 GIỮ ĐỂ NGHIÊNG NỒI RÓT</button>
        </div>
      </div>
    `;

    const canvas = document.getElementById('pour-canvas');
    const ctx = canvas.getContext('2d');
    const slider = document.getElementById('pour-tilt-slider');
    const tiltLbl = document.getElementById('pour-tilt-lbl');
    const fillBar = document.getElementById('pour-fill-bar');
    const fillLbl = document.getElementById('pour-fill-lbl');
    const hintEl = document.getElementById('pour-hint');
    const holdBtn = document.getElementById('btn-hold-tilt');

    let tiltVal = 0; // 0..100
    let moldFill = 0; // 0..100
    let cooledDone = false;
    let coolTimer = 0;
    let holdingBtn = false;
    let bubbleAcc = 0;
    const bubbles = [];
    const splashes = [];

    slider.addEventListener('input', () => {
      tiltVal = Number(slider.value);
    });
    holdBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      holdingBtn = true;
    });
    const stopHold = () => {
      holdingBtn = false;
    };
    window.addEventListener('pointerup', stopHold);
    window.addEventListener('pointercancel', stopHold);
    this._registerCleanup(() => {
      window.removeEventListener('pointerup', stopHold);
      window.removeEventListener('pointercancel', stopHold);
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 3) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;

      if (holdingBtn && moldFill < 100) {
        tiltVal = Math.min(82, tiltVal + dt * 65);
        slider.value = Math.round(tiltVal);
      } else if (!holdingBtn && moldFill >= 100) {
        tiltVal = Math.max(0, tiltVal - dt * 75);
        slider.value = Math.round(tiltVal);
      }

      const angleDeg = Math.round((tiltVal / 100) * 72);
      tiltLbl.textContent = `${angleDeg}°`;

      // Boiling bubbles in crucible
      bubbleAcc += dt;
      if (bubbleAcc > 0.14 && moldFill < 100) {
        bubbleAcc = 0;
        bubbles.push({
          x: -22 + Math.random() * 44,
          y: -12,
          r: 3 + Math.random() * 4,
          life: 24,
        });
        if (Math.random() < 0.35) sound.playBubble();
      }

      // Pouring logic
      const pouring = tiltVal >= 28 && moldFill < 100;
      if (pouring) {
        const rate = tiltVal > 88 ? 42 : 24 + ((tiltVal - 28) / 60) * 14;
        moldFill = Math.min(100, moldFill + rate * dt);
        if (tiltVal > 90) {
          hintEl.textContent = '⚠️ Rót quá dốc! Nghiêng nhẹ tay để tránh văng xỉ!';
          hintEl.style.color = '#FB923C';
        } else {
          hintEl.textContent = '✨ Đang rót dòng kim loại nóng chảy vào khuôn...';
          hintEl.style.color = '#FDE047';
        }
        if (Math.random() < 0.45) {
          splashes.push({
            x: 245 + (Math.random() - 0.5) * 18,
            y: 145 - (moldFill / 100) * 16,
            vx: (Math.random() - 0.5) * 3.2,
            vy: -1.5 - Math.random() * 2.5,
            life: 20,
          });
        }
      }

      if (moldFill >= 100 && !cooledDone) {
        coolTimer += dt;
        hintEl.textContent = '❄️ Đang nguội bớt thành phôi rắn...';
        hintEl.style.color = '#34D399';
        if (coolTimer >= 0.9) {
          cooledDone = true;
          sound.playAnvilHammer(1);
          s.step = 4;
          this._renderForgeStep();
          return;
        }
      }

      fillBar.style.width = `${moldFill}%`;
      fillLbl.textContent = `Độ đầy khuôn: ${Math.round(moldFill)}%`;

      // Draw scene
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Mold trough at bottom right
      ctx.fillStyle = '#334155';
      ctx.fillRect(145, 134, 210, 48);
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(160, 142, 180, 28);

      // Liquid metal inside mold blending from bright heat to custom alloy material color
      if (moldFill > 0) {
        const fillH = (moldFill / 100) * 24;
        const coolMix = Math.min(1, coolTimer / 0.9);
        ctx.save();
        ctx.shadowColor = moltenGlow;
        ctx.shadowBlur = 10 + alloy.alloyEmissiveIntensity * 25;
        ctx.fillStyle = coolMix > 0.55 ? moltenColor : '#FACC15';
        ctx.fillRect(162, 168 - fillH, 176, fillH);
        ctx.fillStyle = moltenAccent;
        ctx.globalAlpha = coolMix > 0.55 ? 0.35 : 0.6;
        ctx.fillRect(162, 168 - fillH, 176, Math.max(4, fillH * 0.35));
        ctx.restore();
      }

      // Pour stream using blended alloy colors
      if (pouring) {
        const streamW = 6 + (tiltVal / 100) * 8;
        const grad = ctx.createLinearGradient(152, 66, 245, 165);
        grad.addColorStop(0, '#FEF08A');
        grad.addColorStop(0.45, moltenColor);
        grad.addColorStop(1, moltenAccent);
        ctx.save();
        ctx.shadowColor = moltenGlow;
        ctx.shadowBlur = 12;
        ctx.strokeStyle = grad;
        ctx.lineWidth = streamW;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(132 + (tiltVal / 100) * 18, 66);
        ctx.quadraticCurveTo(210, 95, 245, 162 - (moldFill / 100) * 20);
        ctx.stroke();
        ctx.restore();
      }

      // Crucible Pot (top left)
      ctx.save();
      ctx.translate(105, 70);
      ctx.rotate((angleDeg * Math.PI) / 180);
      // Molten surface inside pot with alloy blend
      const potGrad = ctx.createLinearGradient(-30, -18, 30, -2);
      potGrad.addColorStop(0, moltenColor);
      potGrad.addColorStop(0.5, '#FB923C');
      potGrad.addColorStop(1, moltenAccent);
      ctx.fillStyle = potGrad;
      ctx.fillRect(-30, -18, 60, 16);
      // Boiling bubbles
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.y -= 0.4;
        b.life -= 1;
        if (b.life <= 0) {
          bubbles.splice(i, 1);
          continue;
        }
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * (b.life / 24), 0, Math.PI * 2);
        ctx.fill();
      }
      // Pot body
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-36, -24);
      ctx.lineTo(36, -24);
      ctx.lineTo(46, -28); // spout
      ctx.lineTo(28, 30);
      ctx.lineTo(-28, 30);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      // Splashes
      for (let i = splashes.length - 1; i >= 0; i--) {
        const sp = splashes[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vy += 0.25;
        sp.life -= 1;
        if (sp.life <= 0) {
          splashes.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(253, 224, 71, ${sp.life / 20})`;
        ctx.fillRect(sp.x, sp.y, 4, 4);
      }

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  // ============================================================================
  // BƯỚC 4: ĐẬP PHÔI ĐỊNH HÌNH 3D (Đúng 4 Lần Đập - Biến Đổi 3D Trực Quan)
  // ============================================================================
  _renderStep4Anvil3D() {
    const s = this.forgeSession;
    s.shapePoints = [];
    const alloy = computeAlloyProfile(s.oreBatches);
    const parseHex = (h) => {
      const v = parseInt((h || '#FB923C').replace('#', ''), 16) || 0xfb923c;
      return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
    };
    const pRgb = parseHex(alloy.primaryColor);
    const sRgb = parseHex(alloy.secondaryColor);
    const isArmor = s.template?.category === 'armor';

    this.body.innerHTML = `
      <div class="forge-center-col">
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:center">
          <span class="muted-text">${isArmor ? 'Chạm vào phôi giáp trên đe để đập búa định hình!' : 'Chạm vào phôi trên đe để đập búa định hình 3D!'}</span>
          <strong id="anvil-hit-badge" style="color:#FBBF24">Nhát đập: 0 / 4</strong>
          <span class="lv-badge">Mẫu: ${s.template.name}</span>
        </div>
        <canvas id="anvil-3d-canvas" width="560" height="180" class="mini-canvas"></canvas>
        <div class="muted-text" id="anvil-stage-txt">${isArmor ? 'Giai đoạn 0/4: Phôi giáp nóng đỏ trên mặt đe' : 'Giai đoạn 0/4: Phôi thô nóng đỏ vừa ra khuôn'}</div>
      </div>
    `;

    const canvas = document.getElementById('anvil-3d-canvas');
    const ctx = canvas.getContext('2d');
    const badgeEl = document.getElementById('anvil-hit-badge');
    const stageTxt = document.getElementById('anvil-stage-txt');

    const sparks = [];
    const ripples = [];
    let hammerAnim = { active: false, t: 0, tx: 280, ty: 90 };
    let rotY = 0.4;
    let shake = 0;

    // 3D faceted box helper: returns triangles with local shading
    const makeBox = (cx, cy, cz, sx, sy, sz, colorTint = 0) => {
      const hx = sx / 2;
      const hy = sy / 2;
      const hz = sz / 2;
      const v = [
        [cx - hx, cy - hy, cz - hz],
        [cx + hx, cy - hy, cz - hz],
        [cx + hx, cy + hy, cz - hz],
        [cx - hx, cy + hy, cz - hz],
        [cx - hx, cy - hy, cz + hz],
        [cx + hx, cy - hy, cz + hz],
        [cx + hx, cy + hy, cz + hz],
        [cx - hx, cy + hy, cz + hz],
      ];
      const quads = [
        [0, 1, 2, 3],
        [5, 4, 7, 6],
        [4, 0, 3, 7],
        [1, 5, 6, 2],
        [3, 2, 6, 7],
        [4, 5, 1, 0],
      ];
      return quads.map((q) => ({ pts: q.map((idx) => v[idx]), tint: colorTint }));
    };

    const buildMorphFaces = (hitCount, templateId) => {
      const faces = [];
      const armorMode = GEAR_TEMPLATES[templateId]?.category === 'armor';
      if (hitCount === 0) {
        faces.push(...makeBox(0, 0, 0, armorMode ? 1.35 : 1.5, armorMode ? 0.65 : 0.55, 0.72));
      } else if (hitCount === 1) {
        if (armorMode) {
          // Tấm phôi giáp dẹt trên đe
          faces.push(...makeBox(0, 0, 0, 1.45, 0.85, 0.55));
        } else {
          faces.push(...makeBox(0, 0, 0, 2.2, 0.36, 0.54));
        }
      } else if (hitCount === 2) {
        if (armorMode) {
          // Uốn khung thân giáp & vai giáp
          faces.push(...makeBox(0, 0, 0, 1.3, 1.05, 0.62));
          faces.push(...makeBox(-0.75, 0.25, 0, 0.36, 0.36, 0.52, 1));
          faces.push(...makeBox(0.75, 0.25, 0, 0.36, 0.36, 0.52, 1));
        } else {
          faces.push(...makeBox(-0.6, 0.04, 0, 1.35, 0.28, 0.44));
          faces.push(...makeBox(0.65, -0.04, 0, 1.35, 0.24, 0.38));
        }
      } else if (hitCount === 3) {
        if (armorMode) {
          faces.push(...makeBox(0, 0, 0, 1.4, 0.9, 0.65));
          faces.push(...makeBox(-0.85, 0.15, 0, 0.45, 0.5, 0.55, 1));
          faces.push(...makeBox(0.85, 0.15, 0, 0.45, 0.5, 0.55, 1));
        } else {
          faces.push(...makeBox(-0.85, 0, 0, 0.7, 0.18, 0.2, 1));
          faces.push(...makeBox(-0.4, 0, 0, 0.16, 0.65, 0.26, 1));
          faces.push(...makeBox(0.55, 0, 0, 1.75, 0.3, 0.14));
        }
      } else {
        // 4/4: Hình dáng 3D cuối cùng của đúng món đồ!
        if (templateId === 'dao_gam') {
          faces.push(...makeBox(-0.7, 0, 0, 0.55, 0.14, 0.14, 1));
          faces.push(...makeBox(-0.38, 0, 0, 0.14, 0.45, 0.2, 1));
          faces.push(...makeBox(0.28, 0, 0, 1.15, 0.24, 0.1));
          faces.push(...makeBox(1.0, 0, 0, 0.35, 0.12, 0.08));
        } else if (templateId === 'katana') {
          faces.push(...makeBox(-1.05, 0.06, 0, 0.7, 0.12, 0.12, 1));
          faces.push(...makeBox(-0.66, 0.04, 0, 0.1, 0.38, 0.34, 1));
          faces.push(...makeBox(0.05, 0, 0, 1.35, 0.16, 0.08));
          faces.push(...makeBox(1.1, -0.14, 0, 0.95, 0.14, 0.07));
        } else if (templateId === 'dai_dao') {
          faces.push(...makeBox(-1.15, 0, 0, 0.75, 0.16, 0.16, 1));
          faces.push(...makeBox(-0.7, 0, 0, 0.16, 0.72, 0.28, 1));
          faces.push(...makeBox(0.45, 0, 0, 2.1, 0.44, 0.14));
        } else if (templateId === 'chuy' || templateId === 'bua_chien') {
          faces.push(...makeBox(-0.55, 0, 0, 1.65, 0.14, 0.14, 1));
          faces.push(...makeBox(0.62, 0, 0, 0.72, 0.72, 0.72));
          faces.push(...makeBox(0.62, 0.48, 0, 0.22, 0.24, 0.22, 1));
          faces.push(...makeBox(0.62, -0.48, 0, 0.22, 0.24, 0.22, 1));
        } else if (templateId === 'luoi_hai') {
          faces.push(...makeBox(-0.4, 0, 0, 2.25, 0.13, 0.13, 1));
          faces.push(...makeBox(0.75, 0.32, 0, 0.34, 0.72, 0.1));
          faces.push(...makeBox(0.45, 0.76, 0, 0.72, 0.26, 0.09));
        } else if (templateId === 'mu') {
          faces.push(...makeBox(0, 0.15, 0, 1.1, 0.75, 1.05));
          faces.push(...makeBox(0, 0.65, 0, 0.22, 0.34, 1.15, 1));
          faces.push(...makeBox(0, -0.18, 0.42, 0.95, 0.35, 0.25, 1));
        } else if (templateId === 'giay' || templateId === 'ung') {
          faces.push(...makeBox(-0.35, 0.25, 0, 0.55, 0.85, 0.55));
          faces.push(...makeBox(0.15, -0.18, 0, 1.15, 0.32, 0.6, 1));
        } else if (templateId === 'quan') {
          faces.push(...makeBox(0, 0.45, 0, 1.25, 0.32, 0.58, 1));
          faces.push(...makeBox(-0.38, -0.15, 0, 0.44, 0.92, 0.52));
          faces.push(...makeBox(0.38, -0.15, 0, 0.44, 0.92, 0.52));
        } else if (templateId === 'giap_nguc') {
          faces.push(...makeBox(0, 0, 0, 1.25, 1.25, 0.68));
          faces.push(...makeBox(-0.82, 0.38, 0, 0.45, 0.45, 0.58, 1));
          faces.push(...makeBox(0.82, 0.38, 0, 0.45, 0.45, 0.58, 1));
        } else {
          // kiem
          faces.push(...makeBox(-1.05, 0, 0, 0.65, 0.14, 0.14, 1));
          faces.push(...makeBox(-0.68, 0, 0, 0.15, 0.64, 0.24, 1));
          faces.push(...makeBox(0.45, 0, 0, 1.95, 0.28, 0.11));
        }
      }
      return faces;
    };

    const project3D = (pt, ry, rx) => {
      const [x, y, z] = pt;
      // Rotate Y
      const cosY = Math.cos(ry);
      const sinY = Math.sin(ry);
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      // Rotate X (tilt slightly toward viewer)
      const cosX = Math.cos(rx);
      const sinX = Math.sin(rx);
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;
      const fov = 4.6;
      const scale = fov / (fov + z2 + 2.2);
      return {
        sx: 280 + x1 * 125 * scale,
        sy: 88 - y2 * 125 * scale,
        z: z2,
      };
    };

    const stageLabels = [
      'Giai đoạn 0/4: Phôi thô nóng đỏ vừa ra khuôn',
      'Nhát 1/4: Kéo dài và cán mỏng phôi kim loại!',
      'Nhát 2/4: Uốn sống & vát cạnh sắc bén!',
      'Nhát 3/4: Mở rộng thân & tạo ngạnh định hình!',
      'Nhát 4/4: Chốt hạ hình dáng 3D hoàn chỉnh!',
    ];

    const draw = () => {
      if (!this.forgeSession || this.forgeSession.step !== 4) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      rotY += 0.018;
      if (shake > 0) shake *= 0.82;
      const sxOff = (Math.random() - 0.5) * shake;
      const syOff = (Math.random() - 0.5) * shake;

      ctx.save();
      ctx.translate(sxOff, syOff);

      // 3D-shaded Anvil base
      ctx.fillStyle = '#334155';
      ctx.fillRect(105, 138, 350, 40);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(75, 122);
      ctx.lineTo(485, 122);
      ctx.lineTo(445, 142);
      ctx.lineTo(115, 142);
      ctx.closePath();
      ctx.fill();

      // Render 3D morphed mesh
      const hitCount = s.shapePoints.length;
      const rawFaces = buildMorphFaces(hitCount, s.template.id);
      const projectedFaces = rawFaces
        .map((f) => {
          const proj = f.pts.map((p) => project3D(p, rotY, 0.42));
          const avgZ = proj.reduce((sum, p) => sum + p.z, 0) / proj.length;
          // Backface & directional shade
          const ax = proj[1].sx - proj[0].sx;
          const ay = proj[1].sy - proj[0].sy;
          const bx = proj[2].sx - proj[0].sx;
          const by = proj[2].sy - proj[0].sy;
          const cross = ax * by - ay * bx;
          const light = Math.max(0.35, Math.min(1.0, 0.68 - avgZ * 0.25));
          return { proj, avgZ, tint: f.tint, light, visible: cross < 0 };
        })
        .sort((a, b) => b.avgZ - a.avgZ);

      const coolBlend = Math.min(0.85, hitCount * 0.21);
      for (const f of projectedFaces) {
        const baseRgb = f.tint ? sRgb : pRgb;
        const hotRgb = f.tint ? [245, 145, 45] : [255, 175, 45];
        const r = Math.round((hotRgb[0] * (1 - coolBlend) + baseRgb[0] * coolBlend) * f.light);
        const g = Math.round((hotRgb[1] * (1 - coolBlend) + baseRgb[1] * coolBlend) * f.light);
        const b = Math.round((hotRgb[2] * (1 - coolBlend) + baseRgb[2] * coolBlend) * f.light);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.52)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(f.proj[0].sx, f.proj[0].sy);
        for (let k = 1; k < f.proj.length; k++) ctx.lineTo(f.proj[k].sx, f.proj[k].sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Shockwave ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += 3.5;
        rp.alpha -= 0.05;
        if (rp.alpha <= 0) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(253, 224, 71, ${rp.alpha})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Animated Hammer Swing
      if (hammerAnim.active) {
        hammerAnim.t += 0.14;
        const swingAng = Math.sin(hammerAnim.t * Math.PI) * -0.9;
        ctx.save();
        ctx.translate(hammerAnim.tx + 46, hammerAnim.ty - 36);
        ctx.rotate(swingAng);
        ctx.fillStyle = '#78350F';
        ctx.fillRect(-5, 0, 10, 58);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(-26, -18, 52, 24);
        ctx.restore();
        if (hammerAnim.t >= 1) hammerAnim.active = false;
      }

      // Sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vy += 0.34;
        sp.life -= 1;
        if (sp.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(253, 224, 71, ${sp.life / 24})`;
        ctx.fillRect(sp.x, sp.y, 4, 4);
      }

      ctx.restore();
      this.rafId = requestAnimationFrame(draw);
    };
    this.rafId = requestAnimationFrame(draw);

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.forgeSession || this.forgeSession.step !== 4) return;
      if (s.shapePoints.length >= 4) return;
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      s.shapePoints.push({ x: nx, y: ny });

      const px = nx * canvas.width;
      const py = ny * canvas.height;
      hammerAnim = { active: true, t: 0, tx: px, ty: py };
      shake = 10;
      ripples.push({ x: px, y: py, r: 8, alpha: 0.95 });
      for (let i = 0; i < 20; i++) {
        sparks.push({
          x: px,
          y: py,
          vx: (Math.random() - 0.5) * 10,
          vy: -2.5 - Math.random() * 6,
          life: 16 + Math.random() * 10,
        });
      }

      const cnt = s.shapePoints.length;
      sound.playAnvilHammer(cnt);
      window.AndroidBridge?.vibrate?.(35, 195);
      badgeEl.textContent = `Nhát đập: ${cnt} / 4`;
      stageTxt.textContent = stageLabels[cnt] || '';

      if (cnt >= 4) {
        setTimeout(() => {
          if (this.forgeSession && this.forgeSession.step === 4) {
            this.forgeSession.step = 5;
            this._renderForgeStep();
          }
        }, 780);
      }
    });
  }

  // ============================================================================
  // BƯỚC 5: HOÀN THIỆN ĐỘ HOÀN HẢO (2 MINI-GAME RIÊNG BIỆT)
  // ============================================================================
  _renderStep5Perfection() {
    const s = this.forgeSession;
    if (s.template?.category === 'armor') {
      this._renderArmorRandomRhythm();
    } else {
      this._renderWeaponVerticalSharpen();
    }
  }

  // 5A: Vũ Khí — Bánh đá mài 3D xoay tít ở trung tâm + Thanh mài DỌC gọn bên trái (10 giây)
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
            <div class="v-sharpen-zone" id="v-sh-zone"></div>
            <div class="v-sharpen-blade" id="v-sh-blade">🗡️</div>
          </div>

          <div class="sharpen-side-stats">
            <div class="sharpen-contact-badge" id="sh-contact-badge">⬆️ Canh vùng xanh</div>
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
          <button class="bellows-lever-pad" id="btn-sharpen-hold" style="width:100%;min-height:84px;background:linear-gradient(145deg,#eab308,#b45309);border-color:#fde047">
            <span>⚡ GIỮ / THẢ MÀI SẮC</span>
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
      this.modal.classList.remove('forge-sharpen-mode');
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 5) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;
      timeLeft = Math.max(0, timeLeft - dt);

      // Vertical fishing-bar physics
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

      // Smooth erratic target movement
      if (Math.abs(bladeTarget - bladePos) < 0.05 || Math.random() < 0.028) {
        bladeTarget = 0.08 + Math.random() * 0.84;
      }
      bladePos += (bladeTarget - bladePos) * dt * 2.55;

      const inside = bladePos >= zoneBot && bladePos <= zoneBot + zoneH;
      if (inside) {
        onTargetSec += dt;
      }

      const perf = Math.min(100, Math.round((onTargetSec / 7.5) * 100));
      s.perfectionScore = perf;

      sound.setGrindContact(inside);
      this.onUpdateGrind3D?.(inside, perf);

      zoneEl.style.bottom = `${zoneBot * 100}%`;
      zoneEl.style.height = `${zoneH * 100}%`;
      zoneEl.classList.toggle('matched', inside);
      bladeEl.style.bottom = `${bladePos * 100}%`;
      timeEl.textContent = `${timeLeft.toFixed(1)}s`;
      perfEl.textContent = `${perf}%`;

      contactEl.classList.toggle('active', inside);
      contactEl.textContent = inside ? '🔥 ĐANG MÀI — TIA LỬA!' : '⬆️ Đưa vào vùng xanh';

      if (timeLeft <= 0) {
        sound.stopGrindLoop();
        this.onStopGrind3D?.();
        this.modal.classList.remove('forge-sharpen-mode');
        s.step = 6;
        this._renderForgeStep();
        return;
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  // 5B: Giáp — Đặt Giáp Lên Đe 3D + Mỗi Lần Nhấn Là Cây Búa 3D Đập Vào Giáp
  _renderArmorRandomRhythm() {
    const s = this.forgeSession;
    const TOTAL_BEATS = 6;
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
      // Keep targets nicely centered around the 3D armor on the anvil!
      const marginX = Math.max(85, w * 0.22);
      const marginY = Math.max(58, h * 0.22);
      currentRing = {
        x: marginX + Math.random() * Math.max(40, w - marginX * 2),
        y: marginY + Math.random() * Math.max(40, h - marginY * 2),
        radius: 74,
        locked: false,
      };
    };
    spawnRandomCircle();

    const finishOrNext = (pts, label, col, snd, px, py, triggerHammer = true) => {
      totalScore += pts;
      beatIndex += 1;
      const avg = Math.round(totalScore / beatIndex);
      s.perfectionScore = avg;

      if (triggerHammer) {
        this.onHitArmorHammer3D?.(avg, snd);
      }
      sound.playRhythmHit(snd);
      window.AndroidBridge?.vibrate?.(snd === 'perfect' ? 38 : 24, snd === 'perfect' ? 180 : 140);

      gradeEl.textContent = label;
      gradeEl.style.color = col;
      avgEl.textContent = `${avg}%`;
      popups.push({ x: px, y: py, text: label, color: col, life: 36 });

      if (beatIndex >= TOTAL_BEATS) {
        currentRing = null;
        setTimeout(() => {
          if (this.forgeSession && this.forgeSession.step === 5) {
            this.onStopArmorHammer3D?.();
            this.modal.classList.remove('forge-sharpen-mode', 'forge-armor-mode');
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
        }, 210);
      }
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!currentRing || currentRing.locked || beatIndex >= TOTAL_BEATS) return;
      const rect = canvas.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const py = ((e.clientY - rect.top) / rect.height) * canvas.height;
      const distToCenter = Math.hypot(px - currentRing.x, py - currentRing.y);

      // Generous touch hit radius on mobile (96px), and always strike the 3D hammer on tap!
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
      this.modal.classList.remove('forge-sharpen-mode', 'forge-armor-mode');
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 5) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (currentRing && !currentRing.locked) {
        currentRing.radius -= dt * 36;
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

        ctx.strokeStyle = Math.abs(currentRing.radius - targetR) <= 8 ? '#E879F9' : '#38BDF8';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(currentRing.x, currentRing.y, Math.max(4, currentRing.radius), 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🔨', currentRing.x, currentRing.y + 6);
      }

      // Floating grade popups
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
  // BƯỚC 6A: KÉO THẢ NHÚNG NƯỚC TÔI THÉP (Khói trắng mù mịt, sôi bọt, xèo xèo)
  // ============================================================================
  _renderStep6QuenchDrag() {
    const s = this.forgeSession;
    this.body.innerHTML = `
      <div class="forge-center-col">
        <p class="muted-text" id="quench-drag-hint">🔥 <strong>Kéo thả</strong> món đồ đang đỏ rực từ Đe sang <strong>Thùng Nước Lạnh</strong> bên phải!</p>
        <canvas id="quench-drag-canvas" width="600" height="190" class="mini-canvas"></canvas>
      </div>
    `;

    const canvas = document.getElementById('quench-drag-canvas');
    const ctx = canvas.getContext('2d');
    const hintEl = document.getElementById('quench-drag-hint');

    let itemPos = { x: 130, y: 92 };
    let dragging = false;
    let quenched = false;
    let quenchAnim = 0; // 0..1
    const steam = [];
    const bubbles = [];
    const splashes = [];

    const trough = { x: 375, y: 96, w: 175, h: 78 };

    const triggerQuench = () => {
      if (quenched) return;
      quenched = true;
      dragging = false;
      itemPos = { x: trough.x + trough.w / 2, y: trough.y + 32 };
      sound.playQuenchSizzle();
      window.AndroidBridge?.vibrate?.(70, 210);
      hintEl.innerHTML = '💨 <strong>XÈO XÈO!</strong> Đang tôi thép tạo độ cứng tối đa...';

      for (let i = 0; i < 24; i++) {
        splashes.push({
          x: itemPos.x + (Math.random() - 0.5) * 40,
          y: trough.y + 10,
          vx: (Math.random() - 0.5) * 5.2,
          vy: -2.4 - Math.random() * 4.2,
          life: 28,
        });
      }
    };

    const getCanvasPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height,
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (quenched) return;
      const p = getCanvasPos(e);
      if (Math.hypot(p.x - itemPos.x, p.y - itemPos.y) <= 88) {
        dragging = true;
        canvas.setPointerCapture?.(e.pointerId);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!dragging || quenched) return;
      const p = getCanvasPos(e);
      itemPos.x = Math.max(40, Math.min(canvas.width - 40, p.x));
      itemPos.y = Math.max(30, Math.min(canvas.height - 30, p.y));
      // Auto plunge when dragged directly into the water trough
      if (
        itemPos.x >= trough.x + 12 &&
        itemPos.x <= trough.x + trough.w - 12 &&
        itemPos.y >= trough.y
      ) {
        triggerQuench();
      }
    });

    const endDrag = () => {
      if (!dragging || quenched) return;
      dragging = false;
      if (
        itemPos.x >= trough.x - 10 &&
        itemPos.x <= trough.x + trough.w + 10 &&
        itemPos.y >= trough.y - 36
      ) {
        triggerQuench();
      } else {
        // Snap gently back to anvil
        itemPos = { x: 130, y: 92 };
      }
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    this._registerCleanup(() => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 6 || this.forgeSession.createdItem) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Left Anvil
      ctx.fillStyle = '#334155';
      ctx.fillRect(72, 134, 116, 40);
      ctx.fillStyle = '#475569';
      ctx.fillRect(54, 120, 152, 18);

      // Guide arrow
      if (!quenched) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(220, 86);
        ctx.quadraticCurveTo(295, 50, 365, 86);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#FDE68A';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Kéo nhúng vào nước ➔', 292, 56);
      }

      // Cold Water Trough (Right)
      ctx.fillStyle = '#5C3A21';
      ctx.fillRect(trough.x, trough.y, trough.w, trough.h);
      ctx.fillStyle = '#0284C7';
      ctx.fillRect(trough.x + 12, trough.y + 10, trough.w - 24, trough.h - 20);

      if (quenched) {
        quenchAnim = Math.min(1, quenchAnim + dt * 0.62);
        if (quenchAnim < 0.72) {
          for (let i = 0; i < 4; i++) {
            steam.push({
              x: trough.x + 28 + Math.random() * (trough.w - 56),
              y: trough.y + 16,
              vx: (Math.random() - 0.5) * 1.9,
              vy: -1.6 - Math.random() * 2.4,
              r: 10 + Math.random() * 14,
              life: 44,
            });
          }
          if (Math.random() < 0.7) {
            bubbles.push({
              x: trough.x + 30 + Math.random() * (trough.w - 60),
              y: trough.y + 52,
              r: 3 + Math.random() * 4,
              life: 24,
            });
          }
        } else {
          // Rise up glowing!
          itemPos.y = trough.y + 32 - ((quenchAnim - 0.72) / 0.28) * 48;
          hintEl.innerHTML = '✨ <strong>HOÀN MỸ!</strong> Món đồ đã được tôi luyện tỏa sáng!';
        }
      }

      // Draw item (glowing red -> cooled gleaming steel)
      const cooled = quenchAnim > 0.45;
      ctx.save();
      ctx.translate(itemPos.x, itemPos.y);
      if (quenchAnim > 0.72) {
        // Shining light rays
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.7)';
        ctx.lineWidth = 3;
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * Math.PI * 2 + now * 0.002;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * 20, Math.sin(ang) * 20);
          ctx.lineTo(Math.cos(ang) * 44, Math.sin(ang) * 44);
          ctx.stroke();
        }
      }
      ctx.shadowColor = cooled ? '#38BDF8' : '#FF5A1F';
      ctx.shadowBlur = cooled ? 18 : 22;
      ctx.fillStyle = cooled ? '#E2E8F0' : '#FB923C';
      ctx.fillRect(-38, -12, 76, 24);
      ctx.fillStyle = cooled ? '#60A5FA' : '#FEF08A';
      ctx.fillRect(-28, -6, 56, 12);
      ctx.restore();

      // Boiling bubbles in water
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.y -= 1.5;
        b.life -= 1;
        if (b.life <= 0) {
          bubbles.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgba(186, 230, 253, ${b.life / 24})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Water splashes
      for (let i = splashes.length - 1; i >= 0; i--) {
        const sp = splashes[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vy += 0.28;
        sp.life -= 1;
        if (sp.life <= 0) {
          splashes.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(125, 211, 252, ${sp.life / 28})`;
        ctx.fillRect(sp.x, sp.y, 4, 4);
      }

      // Dense rising white steam
      for (let i = steam.length - 1; i >= 0; i--) {
        const st = steam[i];
        st.x += st.vx;
        st.y += st.vy;
        st.r += 0.35;
        st.life -= 1;
        if (st.life <= 0) {
          steam.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(241, 245, 249, ${(st.life / 44) * 0.68})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (quenchAnim >= 1) {
        this._finishForging();
        return;
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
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
      this.modal.classList.add('hidden');
      if (this.trialBanner) {
        this.trialBanner.textContent =
          item.category === 'weapon'
            ? `⚔️ ĐANG THỬ NGHIỆM ${item.name.toUpperCase()} (Hoàn Hảo ${item.perfection}%)...`
            : `🛡️ ĐANG THỬ NGHIỆM HỘ THỂ ${item.name.toUpperCase()}...`;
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
          <h3 style="color:#FDE68A">✨ ${item.name}</h3>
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
          <button class="big-action-btn purple" id="btn-goto-enhance">✨ Đem Đi Cường Hóa +1..+10</button>
          <button class="big-action-btn cyan" id="btn-mount-rack">🏆 Treo Lên Giá Kỷ Niệm</button>
          <button class="big-action-btn orange" id="btn-sell-collector">💰 Bán Cho Ông Chủ Nợ</button>
          <button class="big-action-btn" id="btn-keep-item">🎒 Cất Túi</button>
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

  // ============ ENHANCEMENT ANVIL (+1..+10 FORGETAXX STYLE) ============
  openEnhance(preselectId = null) {
    this.selectedEnhanceId = preselectId || gameState.state.inventory.find((i) => !i.isScrap)?.id || null;
    this.enhanceModal.classList.remove('hidden');
    this._renderEnhance();
    return true;
  }

  closeEnhance() {
    this.enhanceModal.classList.add('hidden');
    this.onModalClose?.();
  }

  _renderEnhance(lastOutcomeMsg = null) {
    const items = gameState.state.inventory.filter((i) => !i.isScrap);
    const current = items.find((i) => i.id === this.selectedEnhanceId) || items[0] || null;
    if (current) this.selectedEnhanceId = current.id;

    if (!current) {
      this.enhanceBody.innerHTML = `
        <div class="forge-center-col">
          <p class="muted-text">Chưa có vũ khí hoặc giáp nào trong túi để cường hóa. Hãy rèn đồ ở Lò Rèn trước!</p>
          ${lastOutcomeMsg ? `<div class="outcome-banner fail">${lastOutcomeMsg.text || lastOutcomeMsg}</div>` : ''}
        </div>
      `;
      return;
    }

    const info = gameState.getEnhanceInfo(current);
    const plusLabel = current.enhanceLevel > 0 ? `+${current.enhanceLevel}` : '+0';
    const auraLevelClass =
      current.enhanceLevel >= 7
        ? 'aura-mythic'
        : current.enhanceLevel >= 4
        ? 'aura-rare'
        : current.enhanceLevel >= 1
        ? 'aura-glow'
        : '';

    this.enhanceBody.innerHTML = `
      <div class="enhance-layout">
        <div class="enhance-list">
          <h4>Chọn vật phẩm (${items.length})</h4>
          ${items
            .map(
              (it) => `<button class="list-item-btn ${it.id === current.id ? 'active' : ''}" data-pick-enh="${it.id}">
                <span>${it.name} ${it.enhanceLevel > 0 ? `<strong style="color:#E879F9">+${it.enhanceLevel}</strong>` : ''}</span>
                <small>${it.sellValue.toLocaleString()} G</small>
              </button>`
            )
            .join('')}
        </div>

        <div class="enhance-stage">
          ${lastOutcomeMsg ? `<div class="outcome-banner ${lastOutcomeMsg.type}">${lastOutcomeMsg.text}</div>` : ''}
          <div class="enhance-orb ${auraLevelClass}" style="border-color:${current.primaryColor}">
            <div class="enhance-plus">${plusLabel}</div>
            <div class="enhance-item-name">${current.name}</div>
            <small>${current.category === 'weapon' ? 'Công' : 'Thủ'}: ${current.currentStat} • Giá: ${current.sellValue.toLocaleString()} G</small>
          </div>
          ${
            info
              ? `
            <div class="enhance-info-box">
              <div>Mục tiêu: <strong>+${info.nextLv}</strong> • Tỉ lệ: <strong style="color:#34D399">${info.rate}%</strong></div>
              <div>Giá mới: <strong style="color:#FBBF24">${info.nextSell.toLocaleString()} G</strong> (x${info.mul})</div>
              <div class="risk-tag ${info.riskShatter ? 'danger' : 'safe'}">
                ${
                  info.riskShatter
                    ? '⚠️ Rủi ro cao (+5 trở lên): Thất bại có thể VỠ THÀNH PHẾ LIỆU hoặc tụt cấp!'
                    : '🛡️ An toàn (+1 đến +4): Thất bại chỉ tụt 1 cấp, không bị vỡ.'
                }
              </div>
            </div>
            <div class="row-actions">
              <button class="big-action-btn purple" id="btn-do-enhance">⚒️ ĐẬP CƯỜNG HÓA +${info.nextLv}</button>
              <button class="big-action-btn" id="btn-stop-enhance">✅ CHỐT THÀNH QUẢ</button>
            </div>
          `
              : `<div class="outcome-banner success">🌟 ĐÃ ĐẠT CẤP TỐI ĐA +10 HUYỀN THOẠI!</div>`
          }
        </div>
      </div>
    `;

    this.enhanceBody.querySelectorAll('[data-pick-enh]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedEnhanceId = btn.dataset.pickEnh;
        this._renderEnhance();
      });
    });

    document.getElementById('btn-stop-enhance')?.addEventListener('click', () => {
      this.closeEnhance();
    });

    document.getElementById('btn-do-enhance')?.addEventListener('click', () => {
      const res = gameState.attemptEnhance(current.id);
      this.onItemCreated?.(res.item);
      if (res.outcome === 'success') {
        sound.playEnhanceSuccess(res.item.enhanceLevel);
        window.AndroidBridge?.vibrate?.(45, 220);
        this._renderEnhance({
          type: 'success',
          text: `✨ THÀNH CÔNG! ${res.item.name} đã đạt +${res.item.enhanceLevel}!`,
        });
      } else if (res.outcome === 'shatter') {
        sound.playShatter();
        window.AndroidBridge?.vibrate?.(90, 255);
        this.selectedEnhanceId = null;
        this._renderEnhance({
          type: 'fail',
          text: `💥 RẮC! Món đồ đã nứt vỡ thành Phế Liệu (${res.item.sellValue} G)!`,
        });
      } else {
        sound.playEnhanceFail();
        window.AndroidBridge?.vibrate?.(45, 160);
        this._renderEnhance({
          type: 'warn',
          text: `💢 THẤT BẠI! Vật phẩm bị tụt xuống +${res.item.enhanceLevel}.`,
        });
      }
    });
  }
}
