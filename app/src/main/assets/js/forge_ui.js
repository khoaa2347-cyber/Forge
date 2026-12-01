import { sound } from './audio.js';
import { ORE_MAP, RARITIES } from './data.js';
import { gameState } from './state.js';

export class ForgeAndEnhanceUI {
  constructor({ onModalClose, onItemCreated, onToast }) {
    this.onModalClose = onModalClose;
    this.onItemCreated = onItemCreated;
    this.onToast = onToast;

    this.modal = document.getElementById('forge-modal');
    this.body = document.getElementById('forge-body');
    this.stepTitle = document.getElementById('forge-step-title');

    this.enhanceModal = document.getElementById('enhance-modal');
    this.enhanceBody = document.getElementById('enhance-body');

    this.rafId = null;
    this.forgeSession = null;
    this.selectedEnhanceId = null;
  }

  stopAnimations() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  openForge() {
    const ownedCount = Object.values(gameState.state.ores).reduce((a, b) => a + b, 0);
    if (ownedCount <= 0) {
      this.onToast('Túi quặng trống! Hãy ra Hầm Mỏ đào quặng trước.', '#F87171');
      return false;
    }
    this.stopAnimations();
    this.forgeSession = {
      step: 1,
      heat: 15,
      selectedOres: [], // up to 3 ore IDs (can repeat if player has >=2 of same ore)
      moldType: 'weapon',
      chambers: { top: 45, mid: 35, bot: 20 },
      template: null,
      shapePoints: [],
      quenchProgress: 0,
      perfectionScore: 0,
    };
    this.modal.classList.remove('hidden');
    this._renderForgeStep();
    return true;
  }

  closeForge() {
    this.stopAnimations();
    this.modal.classList.add('hidden');
    this.forgeSession = null;
    this.onModalClose?.();
  }

  _renderForgeStep() {
    this.stopAnimations();
    const s = this.forgeSession;
    if (!s) return;

    const titles = {
      1: 'Bước 1/5: Thổi Gió Lò Rèn',
      2: 'Bước 2/5: Nấu Chảy & Đổ Khuôn',
      3: 'Bước 3/5: Đập Búa Định Hình (4 Nhát)',
      4: 'Bước 4/5: Tôi Thép Nước Lạnh',
      5: `Bước 5/5: Hoàn Thiện (${s.template?.category === 'armor' ? 'Gõ Nhịp Giáp' : 'Mài Sắc Vũ Khí'})`,
      6: 'Hoàn Thành Chế Tạo!',
    };
    this.stepTitle.textContent = titles[s.step] || 'Lò Rèn';

    if (s.step === 1) this._renderStep1Bellows();
    else if (s.step === 2) this._renderStep2Mold();
    else if (s.step === 3) this._renderStep3Anvil();
    else if (s.step === 4) this._renderStep4Quench();
    else if (s.step === 5) this._renderStep5Perfection();
    else if (s.step === 6) this._renderStep6Summary();
  }

  _renderStep1Bellows() {
    const s = this.forgeSession;
    this.body.innerHTML = `
      <div class="landscape-split">
        <div class="landscape-pane">
          <div class="furnace-visual" id="furnace-glow">
            <div class="furnace-flame"></div>
            <span>🔥 Lò Than Rực Lửa</span>
          </div>
          <div class="heat-gauge-wrap">
            <div class="heat-gauge-fill" id="heat-fill" style="width:${s.heat}%"></div>
            <span class="heat-gauge-label" id="heat-label">${Math.round(s.heat)}%</span>
          </div>
        </div>
        <div class="landscape-pane">
          <p class="muted-text">Nhấp liên tục hoặc giữ nút Thổi Bễ để đẩy nhiệt độ lò đạt <strong>100%</strong>!</p>
          <button class="big-action-btn orange" id="btn-bellows">💨 THỔI BỄ LÒ RÈN</button>
        </div>
      </div>
    `;

    const fill = document.getElementById('heat-fill');
    const label = document.getElementById('heat-label');
    const flame = document.getElementById('furnace-glow');
    const btn = document.getElementById('btn-bellows');
    let holding = false;

    const release = () => {
      holding = false;
    };

    const pump = (amount) => {
      if (!this.forgeSession || this.forgeSession.step !== 1) return;
      sound.playBellows();
      window.AndroidBridge?.vibrate?.(15, 90);
      this.forgeSession.heat = Math.min(100, this.forgeSession.heat + amount);
      if (this.forgeSession.heat >= 100) {
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
        this.forgeSession.step = 2;
        this._renderForgeStep();
      }
    };

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      holding = true;
      pump(14);
    });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    let lastT = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      if (!this.forgeSession || this.forgeSession.step !== 1) {
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
        return;
      }
      if (holding) {
        this.forgeSession.heat = Math.min(100, this.forgeSession.heat + dt * 38);
      } else {
        this.forgeSession.heat = Math.max(10, this.forgeSession.heat - dt * 7);
      }
      fill.style.width = `${this.forgeSession.heat}%`;
      label.textContent = `${Math.round(this.forgeSession.heat)}%`;
      flame.style.boxShadow = `0 0 ${12 + this.forgeSession.heat * 0.4}px rgba(255, 107, 26, 0.85)`;
      if (this.forgeSession.heat >= 100) {
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
        this.forgeSession.step = 2;
        this._renderForgeStep();
        return;
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _renderStep2Mold() {
    const s = this.forgeSession;
    const ownedOres = Object.entries(gameState.state.ores)
      .filter(([, count]) => count > 0)
      .map(([id, count]) => ({ ...ORE_MAP[id], count }));

    const getUsedCount = (id) => s.selectedOres.filter((x) => x === id).length;

    const previewTemplate = gameState.determineTemplateFromMold(s.moldType, s.chambers);
    s.template = previewTemplate;

    this.body.innerHTML = `
      <div class="mold-grid">
        <div class="mold-panel">
          <h4>1. Chọn tối đa 3 Quặng (${s.selectedOres.length}/3)</h4>
          <div class="selected-slots">
            ${[0, 1, 2]
              .map((idx) => {
                const oid = s.selectedOres[idx];
                const ore = oid ? ORE_MAP[oid] : null;
                return `<button class="ore-slot ${ore ? 'filled' : ''}" data-remove-idx="${idx}" style="${
                  ore ? `border-color:${ore.color};color:${ore.color}` : ''
                }">${ore ? `${ore.name} ✕` : '+ Trống'}</button>`;
              })
              .join('')}
          </div>
          <div class="ore-picker-list">
            ${ownedOres
              .map((o) => {
                const avail = o.count - getUsedCount(o.id);
                const r = RARITIES[o.rarity];
                return `<button class="ore-chip" data-ore-id="${o.id}" ${avail <= 0 ? 'disabled' : ''} style="border-color:${r.border}">
                  <span class="dot" style="background:${o.color}"></span>
                  <span>${o.name}</span>
                  <small>x${avail}</small>
                </button>`;
              })
              .join('')}
          </div>
        </div>

        <div class="mold-panel">
          <h4>2. Điều Tiết Đổ Khuôn Lớn</h4>
          <div class="mold-type-row">
            <button class="tab-pill ${s.moldType === 'weapon' ? 'active' : ''}" data-mtype="weapon">⚔️ Khuôn Vũ Khí</button>
            <button class="tab-pill ${s.moldType === 'armor' ? 'active' : ''}" data-mtype="armor">🛡️ Khuôn Giáp</button>
          </div>
          <div class="chamber-sliders">
            <label>
              <span>${s.moldType === 'weapon' ? 'Khoang Lưỡi / Đầu' : 'Khoang Mũ / Đỉnh'} (${s.chambers.top}%)</span>
              <input type="range" min="10" max="90" value="${s.chambers.top}" data-ch="top" />
            </label>
            <label>
              <span>${s.moldType === 'weapon' ? 'Khoang Thân Kiếm' : 'Khoang Thân Giáp'} (${s.chambers.mid}%)</span>
              <input type="range" min="10" max="90" value="${s.chambers.mid}" data-ch="mid" />
            </label>
            <label>
              <span>${s.moldType === 'weapon' ? 'Khoang Chuôi / Cán' : 'Khoang Tay / Ủng'} (${s.chambers.bot}%)</span>
              <input type="range" min="10" max="90" value="${s.chambers.bot}" data-ch="bot" />
            </label>
          </div>
          <div class="mold-preview-card">
            <span>Khuôn tạo thành:</span>
            <strong id="mold-result-name">${previewTemplate.name}</strong>
          </div>
          <button class="big-action-btn orange" id="btn-pour-mold" ${s.selectedOres.length === 0 ? 'disabled' : ''}>
            🔥 ĐỔ KIM LOẠI NÓNG CHẢY
          </button>
        </div>
      </div>
    `;

    this.body.querySelectorAll('[data-ore-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (s.selectedOres.length >= 3) return;
        s.selectedOres.push(btn.dataset.oreId);
        sound.playCoins();
        this._renderStep2Mold();
      });
    });

    this.body.querySelectorAll('[data-remove-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.removeIdx);
        if (s.selectedOres[idx]) {
          s.selectedOres.splice(idx, 1);
          this._renderStep2Mold();
        }
      });
    });

    this.body.querySelectorAll('[data-mtype]').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.moldType = btn.dataset.mtype;
        this._renderStep2Mold();
      });
    });

    this.body.querySelectorAll('[data-ch]').forEach((input) => {
      input.addEventListener('input', () => {
        s.chambers[input.dataset.ch] = Number(input.value);
        const t = gameState.determineTemplateFromMold(s.moldType, s.chambers);
        s.template = t;
        document.getElementById('mold-result-name').textContent = t.name;
        input.previousElementSibling.textContent = input.previousElementSibling.textContent.replace(
          /\(\d+%\)/,
          `(${input.value}%)`
        );
      });
    });

    document.getElementById('btn-pour-mold')?.addEventListener('click', () => {
      if (s.selectedOres.length === 0) return;
      sound.playPourMolten();
      window.AndroidBridge?.vibrate?.(35, 130);
      s.step = 3;
      this._renderForgeStep();
    });
  }

  _renderStep3Anvil() {
    const s = this.forgeSession;
    this.body.innerHTML = `
      <div class="forge-center-col">
        <p class="muted-text">Chạm vào <strong>4 điểm bất kỳ</strong> trên phôi nóng để định hình (${s.shapePoints.length}/4 nhát búa).</p>
        <canvas id="anvil-canvas" width="520" height="165" class="mini-canvas"></canvas>
        <div class="muted-text" id="anvil-hint">Vị trí đập sẽ thay đổi hình dáng 3D và tỉ lệ Công / Tốc độ!</div>
      </div>
    `;

    const canvas = document.getElementById('anvil-canvas');
    const ctx = canvas.getContext('2d');
    const sparks = [];

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Anvil block
      ctx.fillStyle = '#334155';
      ctx.fillRect(60, 118, 400, 38);
      ctx.fillStyle = '#475569';
      ctx.fillRect(40, 106, 440, 16);

      // Hot deformable billet shaped by hits
      const hits = s.shapePoints;
      const avgY = hits.length ? hits.reduce((a, b) => a + b.y, 0) / hits.length : 0.5;
      const wFactor = 0.88 + (1 - avgY) * 0.25;
      const hFactor = 0.85 + avgY * 0.35;

      const bx = 260;
      const by = 78;
      const bw = 270 * wFactor;
      const bh = 42 * hFactor;

      const grad = ctx.createLinearGradient(bx - bw / 2, by, bx + bw / 2, by);
      grad.addColorStop(0, '#FF4500');
      grad.addColorStop(0.5, '#FBBF24');
      grad.addColorStop(1, '#EA580C');
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(bx - bw / 2, by + bh / 2);
      ctx.lineTo(bx - bw * 0.4, by - bh / 2);
      ctx.lineTo(bx + bw * 0.42, by - bh / 2);
      ctx.lineTo(bx + bw / 2 + 24, by);
      ctx.lineTo(bx + bw * 0.42, by + bh / 2);
      ctx.closePath();
      ctx.fill();

      // Hammer dents
      hits.forEach((pt, idx) => {
        const px = pt.x * canvas.width;
        const py = pt.y * canvas.height;
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#FFF';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText(`#${idx + 1}`, px - 7, py - 14);
      });

      // Sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vy += 0.32;
        sp.life -= 1;
        if (sp.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(253, 224, 71, ${sp.life / 24})`;
        ctx.fillRect(sp.x, sp.y, 4, 4);
      }

      if (this.forgeSession?.step === 3) {
        this.rafId = requestAnimationFrame(draw);
      }
    };
    this.rafId = requestAnimationFrame(draw);

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.forgeSession || this.forgeSession.step !== 3) return;
      if (s.shapePoints.length >= 4) return;
      const rect = canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      s.shapePoints.push({ x: nx, y: ny });

      for (let i = 0; i < 18; i++) {
        sparks.push({
          x: nx * canvas.width,
          y: ny * canvas.height,
          vx: (Math.random() - 0.5) * 9,
          vy: -2 - Math.random() * 6,
          life: 16 + Math.random() * 10,
        });
      }
      sound.playAnvilHammer(s.shapePoints.length);
      window.AndroidBridge?.vibrate?.(32, 190);
      this.stepTitle.textContent = `Bước 3/5: Đập Búa Định Hình (${s.shapePoints.length}/4)`;

      if (s.shapePoints.length >= 4) {
        setTimeout(() => {
          if (this.forgeSession && this.forgeSession.step === 3) {
            this.forgeSession.step = 4;
            this._renderForgeStep();
          }
        }, 420);
      }
    });
  }

  _renderStep4Quench() {
    const s = this.forgeSession;
    this.body.innerHTML = `
      <div class="landscape-split">
        <div class="landscape-pane">
          <canvas id="quench-canvas" width="380" height="155" class="mini-canvas"></canvas>
        </div>
        <div class="landscape-pane">
          <p class="muted-text">Nhấn nút để nhúng phôi đỏ rực vào <strong>Thùng Nước Lạnh</strong> tôi thép!</p>
          <button class="big-action-btn cyan" id="btn-quench">💧 NHÚNG NƯỚC TÔI THÉP</button>
        </div>
      </div>
    `;

    const canvas = document.getElementById('quench-canvas');
    const ctx = canvas.getContext('2d');
    const steam = [];
    let plunging = false;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Water trough
      ctx.fillStyle = '#5C3A21';
      ctx.fillRect(70, 86, 240, 62);
      ctx.fillStyle = '#0284C7';
      ctx.fillRect(82, 95, 216, 44);

      if (plunging) {
        s.quenchProgress = Math.min(1, s.quenchProgress + 0.025);
        for (let i = 0; i < 3; i++) {
          steam.push({
            x: 150 + Math.random() * 80,
            y: 92,
            vx: (Math.random() - 0.5) * 1.6,
            vy: -1.4 - Math.random() * 2,
            r: 8 + Math.random() * 12,
            life: 36,
          });
        }
      }

      // Hot blade dipping down
      const bladeY = 20 + s.quenchProgress * 76;
      const coolColor = s.quenchProgress > 0.65 ? '#94A3B8' : '#FB923C';
      ctx.fillStyle = coolColor;
      ctx.fillRect(135, bladeY, 110, 24);

      // Steam clouds
      for (let i = steam.length - 1; i >= 0; i--) {
        const st = steam[i];
        st.x += st.vx;
        st.y += st.vy;
        st.r += 0.25;
        st.life -= 1;
        if (st.life <= 0) {
          steam.splice(i, 1);
          continue;
        }
        ctx.fillStyle = `rgba(226, 232, 240, ${(st.life / 36) * 0.55})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (s.quenchProgress >= 1) {
        setTimeout(() => {
          if (this.forgeSession && this.forgeSession.step === 5) return;
          if (this.forgeSession && this.forgeSession.step === 4) {
            this.forgeSession.step = 5;
            this._renderForgeStep();
          }
        }, 480);
        return;
      }

      if (this.forgeSession?.step === 4) {
        this.rafId = requestAnimationFrame(draw);
      }
    };
    this.rafId = requestAnimationFrame(draw);

    document.getElementById('btn-quench').addEventListener('click', (e) => {
      if (plunging) return;
      plunging = true;
      e.target.disabled = true;
      e.target.textContent = '💨 Đang tôi thép...';
      sound.playQuenchSizzle();
      window.AndroidBridge?.vibrate?.(55, 160);
    });
  }

  _renderStep5Perfection() {
    const s = this.forgeSession;
    if (s.template?.category === 'armor') {
      this._renderArmorRhythm();
    } else {
      this._renderWeaponFishingSharpen();
    }
  }

  _renderWeaponFishingSharpen() {
    const s = this.forgeSession;
    this.body.innerHTML = `
      <div class="forge-center-col">
        <p class="muted-text">Giữ nút <strong>Mài Sắc</strong> để giữ vùng sáng khớp với biểu tượng 🗡️ trong <strong>6 giây</strong>!</p>
        <div class="sharpen-stats">
          <span>Thời gian: <strong id="sh-time">6.0s</strong></span>
          <span>Độ Hoàn Hảo: <strong id="sh-perf">0%</strong></span>
        </div>
        <div class="sharpen-track" id="sh-track">
          <div class="sharpen-zone" id="sh-zone"></div>
          <div class="sharpen-blade" id="sh-blade">🗡️</div>
        </div>
        <button class="big-action-btn amber" id="btn-sharpen-hold">⚡ GIỮ ĐỂ ĐẨY ĐÁ MÀI</button>
      </div>
    `;

    const zoneEl = document.getElementById('sh-zone');
    const bladeEl = document.getElementById('sh-blade');
    const timeEl = document.getElementById('sh-time');
    const perfEl = document.getElementById('sh-perf');
    const btn = document.getElementById('btn-sharpen-hold');

    let holding = false;
    let zonePos = 0.35; // 0..0.72
    const zoneWidth = 0.28;
    let zoneVel = 0;

    let bladePos = 0.5;
    let bladeTarget = 0.7;
    let timeLeft = 6.0;
    let onTargetSec = 0;
    let tickSoundAcc = 0;

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      holding = true;
    });
    const release = () => (holding = false);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 5) {
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
        return;
      }
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;
      timeLeft = Math.max(0, timeLeft - dt);

      // Physics for player-controlled zone
      const accel = holding ? 2.8 : -2.5;
      zoneVel += accel * dt;
      zoneVel *= 0.92;
      zonePos += zoneVel * dt;
      if (zonePos < 0) {
        zonePos = 0;
        zoneVel = Math.abs(zoneVel) * 0.3;
      }
      if (zonePos > 1 - zoneWidth) {
        zonePos = 1 - zoneWidth;
        zoneVel = -Math.abs(zoneVel) * 0.3;
      }

      // Smooth organic movement for blade marker
      if (Math.abs(bladeTarget - bladePos) < 0.05 || Math.random() < 0.025) {
        bladeTarget = 0.08 + Math.random() * 0.84;
      }
      bladePos += (bladeTarget - bladePos) * dt * 2.4;

      const inside = bladePos >= zonePos && bladePos <= zonePos + zoneWidth;
      if (inside) {
        onTargetSec += dt;
        tickSoundAcc += dt;
        if (tickSoundAcc >= 0.18) {
          tickSoundAcc = 0;
          sound.playAnvilHammer(4);
        }
      }

      const perf = Math.min(100, Math.round((onTargetSec / 4.8) * 100));
      s.perfectionScore = perf;

      zoneEl.style.left = `${zonePos * 100}%`;
      zoneEl.style.width = `${zoneWidth * 100}%`;
      zoneEl.classList.toggle('matched', inside);
      bladeEl.style.left = `${bladePos * 100}%`;
      timeEl.textContent = `${timeLeft.toFixed(1)}s`;
      perfEl.textContent = `${perf}%`;

      if (timeLeft <= 0) {
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
        this._finishForging();
        return;
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  _renderArmorRhythm() {
    const s = this.forgeSession;
    this.body.innerHTML = `
      <div class="landscape-split">
        <div class="landscape-pane">
          <canvas id="rhythm-canvas" width="220" height="155" class="mini-canvas"></canvas>
        </div>
        <div class="landscape-pane">
          <p class="muted-text">Gõ đúng nhịp <strong>6 lần</strong> khi vòng sáng thu vào vòng tròn vàng!</p>
          <div class="sharpen-stats">
            <span>Nhịp: <strong id="ry-beat">1/6</strong></span>
            <span>Đánh giá: <strong id="ry-grade" style="color:#FBBF24">Sẵn sàng</strong></span>
          </div>
          <button class="big-action-btn orange" id="btn-rhythm-tap">🔨 GÕ NHỊP RÈN GIÁP</button>
        </div>
      </div>
    `;

    const canvas = document.getElementById('rhythm-canvas');
    const ctx = canvas.getContext('2d');
    const beatEl = document.getElementById('ry-beat');
    const gradeEl = document.getElementById('ry-grade');
    const tapBtn = document.getElementById('btn-rhythm-tap');

    let beatIndex = 0;
    let radius = 68;
    const targetR = 26;
    let totalScore = 0;
    let beatLocked = false;

    const scoreBeat = (manualTap) => {
      if (beatLocked || beatIndex >= 6) return;
      beatLocked = true;
      const diff = Math.abs(radius - targetR);
      let pts = 25;
      let label = 'Xấu';
      let col = '#F87171';
      let snd = 'bad';

      if (manualTap) {
        if (diff <= 6) {
          pts = 100;
          label = 'Hoàn Hảo!';
          col = '#E879F9';
          snd = 'perfect';
        } else if (diff <= 13) {
          pts = 82;
          label = 'Tuyệt Vời!';
          col = '#34D399';
          snd = 'great';
        } else if (diff <= 23) {
          pts = 58;
          label = 'Tốt';
          col = '#60A5FA';
          snd = 'good';
        }
      }

      totalScore += pts;
      sound.playRhythmHit(snd);
      window.AndroidBridge?.vibrate?.(25, 140);
      gradeEl.textContent = label;
      gradeEl.style.color = col;

      beatIndex += 1;
      if (beatIndex >= 6) {
        s.perfectionScore = Math.round(totalScore / 6);
        setTimeout(() => this._finishForging(), 350);
        return;
      }
      beatEl.textContent = `${beatIndex + 1}/6`;
      radius = 70;
      setTimeout(() => {
        beatLocked = false;
      }, 120);
    };

    tapBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      scoreBeat(true);
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.forgeSession || this.forgeSession.step !== 5) return;
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;

      if (!beatLocked) {
        radius -= dt * 44;
        if (radius <= 8) {
          scoreBeat(false);
        }
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const cx = 110;
      const cy = 78;
      // Target ring
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, targetR, 0, Math.PI * 2);
      ctx.stroke();

      // Shrinking ring
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, radius), 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🛡️', cx, cy + 6);

      if (beatIndex < 6) {
        this.rafId = requestAnimationFrame(loop);
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  _finishForging() {
    const s = this.forgeSession;
    if (!s) return;
    const item = gameState.createForgedItem({
      selectedOres: s.selectedOres,
      template: s.template,
      shapePoints: s.shapePoints,
      perfectionScore: s.perfectionScore,
    });
    s.createdItem = item;
    s.step = 6;
    sound.playEnhanceSuccess(1);
    this.onItemCreated?.(item);
    this._renderForgeStep();
  }

  _renderStep6Summary() {
    const item = this.forgeSession?.createdItem;
    if (!item) {
      this.closeForge();
      return;
    }
    const oreNames = item.oreIds.map((id) => ORE_MAP[id]?.name || id).join(' • ');
    this.body.innerHTML = `
      <div class="forge-center-col">
        <div class="created-badge" style="border-color:${item.primaryColor}">
          <h3>${item.name}</h3>
          <p class="muted-text">${oreNames}</p>
          <div class="stat-pills">
            <span>Độ Hoàn Hảo: <strong style="color:#34D399">${item.perfection}%</strong></span>
            <span>${item.category === 'weapon' ? 'Công' : 'Thủ'}: <strong>${item.currentStat}</strong></span>
            <span>Tốc độ: <strong>${item.speedStat}</strong></span>
            <span>Giá bán: <strong style="color:#FBBF24">${item.sellValue.toLocaleString()} G</strong></span>
          </div>
        </div>
        <div class="row-actions">
          <button class="big-action-btn purple" id="btn-goto-enhance">✨ ĐƯA LÊN ĐE CƯỜNG HÓA (+10)</button>
          <button class="big-action-btn" id="btn-keep-item">🎒 CẤT VÀO TÚI ĐỒ</button>
        </div>
      </div>
    `;

    document.getElementById('btn-goto-enhance').addEventListener('click', () => {
      const id = item.id;
      this.closeForge();
      this.openEnhance(id);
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
          ${lastOutcomeMsg ? `<div class="outcome-banner fail">${lastOutcomeMsg}</div>` : ''}
        </div>
      `;
      return;
    }

    const info = gameState.getEnhanceInfo(current);
    const plusLabel = current.enhanceLevel > 0 ? `+${current.enhanceLevel}` : '+0';
    const auraLevelClass = current.enhanceLevel >= 7 ? 'aura-mythic' : current.enhanceLevel >= 4 ? 'aura-rare' : current.enhanceLevel >= 1 ? 'aura-glow' : '';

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
              <div>Mục tiêu: <strong>+${info.nextLv}</strong></div>
              <div>Tỉ lệ thành công: <strong style="color:#34D399">${info.rate}%</strong></div>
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
