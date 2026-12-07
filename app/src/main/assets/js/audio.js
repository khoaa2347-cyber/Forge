const AUDIO_CLIP_URLS = {
  woodSteps: [
    'audio/step_wood_1.wav',
    'audio/step_wood_2.wav',
    'audio/step_wood_3.wav',
    'audio/step_wood_4.wav',
  ],
  caveSteps: [
    'audio/step_cave_1.wav',
    'audio/step_cave_2.wav',
    'audio/step_cave_3.wav',
  ],
  mineImpacts: [
    'audio/mine_impact_1.wav',
    'audio/mine_impact_2.wav',
    'audio/mine_impact_3.wav',
  ],
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.enabled = true;
    this.volume = 1.0;
    this.noiseBuffer = null;
    this.grindNodes = null;
    this.buffers = {
      woodSteps: [],
      caveSteps: [],
      mineImpacts: [],
    };
    this._loadingPromise = null;
    this._woodIndex = 0;
    this._lastCaveIdx = -1;
    this._lastMineIdx = -1;
    this._activeMineNode = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    // Master dynamics chain prevents clipping when multiple SFX overlap on mobile speakers
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
    this.compressor.knee.setValueAtTime(14, this.ctx.currentTime);
    this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
    this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
    this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.enabled ? 0.92 * this.volume : 0, this.ctx.currentTime);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 1.5);
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.preloadClips();
  }

  preloadClips() {
    if (!this.ctx || this._loadingPromise || typeof fetch !== 'function') {
      return this._loadingPromise;
    }
    const loadGroup = async (key, urls) => {
      const loaded = await Promise.all(
        urls.map(async (url) => {
          try {
            const res = await fetch(url);
            if (!res.ok) return null;
            const arr = await res.arrayBuffer();
            return await this.ctx.decodeAudioData(arr);
          } catch (_e) {
            return null;
          }
        })
      );
      this.buffers[key] = loaded.filter(Boolean);
    };

    this._loadingPromise = Promise.all([
      loadGroup('woodSteps', AUDIO_CLIP_URLS.woodSteps),
      loadGroup('caveSteps', AUDIO_CLIP_URLS.caveSteps),
      loadGroup('mineImpacts', AUDIO_CLIP_URLS.mineImpacts),
    ]).catch(() => {});
    return this._loadingPromise;
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.enabled ? 0.92 * this.volume : 0, this.ctx.currentTime);
    }
    if (!this.enabled) {
      this.stopGrindLoop();
    }
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.enabled ? 0.92 * this.volume : 0, this.ctx.currentTime);
    }
  }

  playUiSelect() {
    this._tone(520, 680, 0.045, 'triangle', 0.08);
  }

  _ready() {
    if (!this.enabled) return false;
    this.init();
    return Boolean(this.ctx);
  }

  _dest() {
    return this.compressor || this.ctx?.destination;
  }

  _playBuffer(buffer, gainVal = 0.65, playbackRate = 1.0, delay = 0) {
    if (!this._ready() || !buffer) return null;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(playbackRate, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);

    src.connect(gain);
    gain.connect(this._dest());
    src.start(now);
    return { src, gain };
  }

  _pickRandomIndex(length, lastIndex) {
    if (length <= 1) return 0;
    let idx = Math.floor(Math.random() * length);
    if (idx === lastIndex) {
      idx = (idx + 1 + Math.floor(Math.random() * (length - 1))) % length;
    }
    return idx;
  }

  _tone(freq, endFreq, duration, type = 'triangle', gainPeak = 0.18, delay = 0) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this._dest());
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _noise(duration, filterFreq, q = 1.2, gainPeak = 0.16, filterType = 'bandpass', delay = 0) {
    if (!this._ready() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._dest());
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playPickaxeSwing(hasTarget = false) {
    if (hasTarget) {
      // Short subtle wind-up whoosh leading into the stone impact sample
      this._noise(0.065, 580, 0.9, 0.055, 'bandpass');
    } else {
      this._noise(0.12, 660, 0.85, 0.09, 'bandpass');
    }
  }

  playMineHit(cooldownSec = 0.48) {
    const list = this.buffers.mineImpacts;
    const leadDelay = Math.min(0.028, cooldownSec * 0.06);

    // Smoothly fade out any overlapping rapid-mining tail to avoid mud/clipping
    if (this._activeMineNode && this.ctx) {
      try {
        const t = this.ctx.currentTime;
        this._activeMineNode.gain.gain.cancelScheduledValues(t);
        this._activeMineNode.gain.gain.setValueAtTime(this._activeMineNode.gain.gain.value, t);
        this._activeMineNode.gain.gain.linearRampToValueAtTime(0.001, t + 0.025);
        this._activeMineNode.src.stop(t + 0.03);
      } catch (_e) {
        // Ignore already stopped source
      }
      this._activeMineNode = null;
    }

    if (list.length > 0) {
      const idx = this._pickRandomIndex(list.length, this._lastMineIdx);
      this._lastMineIdx = idx;
      const rate = 0.96 + Math.random() * 0.09;
      this._activeMineNode = this._playBuffer(list[idx], 0.72, rate, leadDelay);
      return;
    }

    // Fallback synth if buffer decode hasn't completed yet
    this._tone(210 + Math.random() * 55, 85, 0.11, 'triangle', 0.22, leadDelay);
    this._tone(1100 + Math.random() * 260, 620, 0.07, 'sine', 0.1, leadDelay);
    this._noise(0.08, 1600, 1.5, 0.14, 'highpass', leadDelay);
  }

  playRockBreak() {
    // Delayed slightly after initial pickaxe stone impact so both read distinctly
    this._tone(135, 40, 0.28, 'sawtooth', 0.18, 0.065);
    this._noise(0.3, 440, 0.95, 0.22, 'lowpass', 0.065);
    this._tone(310, 110, 0.16, 'triangle', 0.11, 0.1);
  }

  playRareChime(isMythic = false) {
    if (isMythic) {
      const notes = [659.25, 830.61, 987.77, 1318.5];
      notes.forEach((n, idx) => {
        this._tone(n, n * 1.01, 0.45, 'sine', 0.14, 0.08 + idx * 0.065);
        this._tone(n * 2, n * 2, 0.3, 'triangle', 0.045, 0.08 + idx * 0.065);
      });
    } else {
      this._tone(783.99, 783.99, 0.28, 'sine', 0.13, 0.08);
      this._tone(1046.5, 1046.5, 0.35, 'sine', 0.14, 0.15);
    }
  }

  playBellows() {
    this._noise(0.24, 520, 1.25, 0.17, 'bandpass');
    this._tone(98, 172, 0.16, 'sine', 0.065);
  }

  playBellowsInhale() {
    this._noise(0.14, 340, 1.0, 0.08, 'bandpass');
    this._tone(135, 92, 0.12, 'sine', 0.04);
  }

  playBellowsPenalty() {
    this._tone(190, 95, 0.22, 'sawtooth', 0.12);
    this._noise(0.16, 320, 1.0, 0.1, 'lowpass');
  }

  playOreClink(pitchShift = 0) {
    const f = 920 + pitchShift * 95 + Math.random() * 140;
    this._tone(f, f * 0.88, 0.085, 'triangle', 0.11);
    this._tone(f * 1.68, f * 1.62, 0.06, 'sine', 0.06, 0.006);
  }

  playPourMolten() {
    this._noise(0.35, 360, 1.8, 0.11, 'lowpass');
    this._tone(180, 130, 0.25, 'sine', 0.075);
  }

  playBubble() {
    const f = 220 + Math.random() * 140;
    this._tone(f, f * 1.45, 0.09, 'sine', 0.055);
  }

  playWaterPlunge() {
    this._noise(0.28, 720, 0.75, 0.2, 'bandpass');
    this._tone(240, 95, 0.18, 'sine', 0.14);
    this._tone(420, 260, 0.14, 'triangle', 0.08, 0.04);
  }

  playGrindTick() {
    this._noise(0.08, 2500 + Math.random() * 700, 1.8, 0.08, 'bandpass');
    this._tone(1050 + Math.random() * 260, 880, 0.06, 'triangle', 0.038);
  }

  startGrindLoop() {
    this.stopGrindLoop();
    if (!this._ready() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Continuous stone wheel whirring + crisp steel grind hiss (balanced for mobile speakers)
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    noiseSrc.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.Q.setValueAtTime(2.2, now);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(980, now);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.0, now);

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.018, now);

    noiseSrc.connect(filter);
    filter.connect(masterGain);
    osc.connect(oscGain);
    oscGain.connect(filter);
    masterGain.connect(this._dest());

    noiseSrc.start(now);
    osc.start(now);

    this.grindNodes = { noiseSrc, osc, filter, oscGain, masterGain, active: false };
  }

  setGrindContact(inContact) {
    if (!this.grindNodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    const { filter, osc, oscGain, masterGain } = this.grindNodes;
    if (inContact) {
      const pitchJitter = 920 + Math.random() * 260;
      filter.frequency.setTargetAtTime(2750 + Math.random() * 520, now, 0.04);
      osc.frequency.setTargetAtTime(pitchJitter, now, 0.03);
      oscGain.gain.setTargetAtTime(0.14, now, 0.03);
      masterGain.gain.setTargetAtTime(0.15, now, 0.03);
    } else {
      filter.frequency.setTargetAtTime(520, now, 0.05);
      oscGain.gain.setTargetAtTime(0.0, now, 0.04);
      masterGain.gain.setTargetAtTime(0.02, now, 0.05);
    }
    this.grindNodes.active = inContact;
  }

  stopGrindLoop() {
    if (!this.grindNodes) return;
    try {
      this.grindNodes.noiseSrc.stop();
      this.grindNodes.osc.stop();
      this.grindNodes.noiseSrc.disconnect();
      this.grindNodes.osc.disconnect();
      this.grindNodes.masterGain.disconnect();
    } catch (_e) {
      // Ignore already stopped audio nodes
    }
    this.grindNodes = null;
  }

  playSwordSlash() {
    this._noise(0.21, 1650, 0.85, 0.2, 'bandpass');
    this._tone(680, 210, 0.21, 'sine', 0.13);
  }

  playDummyChop(isCritical = false) {
    this._noise(0.16, 480, 0.9, 0.26, 'lowpass');
    this._tone(190, 55, 0.2, 'triangle', 0.24);
    if (isCritical) {
      this._tone(1120, 1760, 0.28, 'sine', 0.15, 0.02);
      this._tone(1580, 2240, 0.35, 'triangle', 0.11, 0.05);
      this._noise(0.25, 3900, 1.4, 0.16, 'highpass', 0.02);
    }
  }

  playArmorDeflect() {
    this._tone(740, 710, 0.52, 'triangle', 0.22);
    this._tone(1290, 1245, 0.45, 'sine', 0.17);
    this._tone(2120, 2060, 0.34, 'sine', 0.12);
    this._tone(420, 880, 0.32, 'sine', 0.1, 0.03);
    this._noise(0.1, 3200, 1.6, 0.2, 'highpass');
  }

  playAnvilHammer(pitchBoost = 0, delay = 0) {
    const base = 740 + pitchBoost * 55;
    this._tone(base, base * 0.96, 0.4, 'triangle', 0.21, delay);
    this._tone(base * 1.52, base * 1.48, 0.34, 'sine', 0.13, delay);
    this._tone(base * 2.4, base * 2.35, 0.2, 'sine', 0.075, delay);
    this._noise(0.06, 2400, 2.0, 0.15, 'highpass', delay);
  }

  playQuenchSizzle() {
    this._noise(1.05, 2300, 0.65, 0.24, 'bandpass');
    this._noise(0.85, 4200, 1.0, 0.14, 'highpass', 0.08);
    this._tone(340, 110, 0.26, 'sine', 0.09);
  }

  playRhythmHit(grade) {
    if (grade === 'bad') {
      // Missed timing: light dull clunk
      this._tone(185, 105, 0.2, 'sawtooth', 0.14);
      this._noise(0.08, 380, 1.1, 0.1, 'lowpass');
      return;
    }
    // Brief hammer swing whoosh at t=0, followed by grade chime at 3D anvil contact (~70ms)
    this._noise(0.055, 620, 0.9, 0.06, 'bandpass', 0);
    const map = {
      perfect: [880, 1320],
      great: [740, 1110],
      good: [520, 780],
    };
    const [a, b] = map[grade] || map.good;
    this._tone(a, b, 0.2, 'sine', 0.14, 0.068);
  }

  playArmorAnvilImpact(grade) {
    const boost = grade === 'perfect' ? 3 : grade === 'great' ? 2 : grade === 'good' ? 1 : -2;
    this.playAnvilHammer(boost);
  }

  playEnhanceSuccess(level) {
    const root = 440 * Math.pow(1.06, level);
    this._tone(root, root, 0.22, 'triangle', 0.17, 0);
    this._tone(root * 1.25, root * 1.25, 0.24, 'triangle', 0.17, 0.07);
    this._tone(root * 1.5, root * 1.5, 0.42, 'sine', 0.19, 0.14);
  }

  playEnhanceFail() {
    this._tone(260, 110, 0.3, 'sawtooth', 0.17);
    this._tone(180, 75, 0.36, 'triangle', 0.14, 0.06);
  }

  playShatter() {
    this._noise(0.38, 2800, 0.8, 0.24, 'highpass');
    this._tone(520, 90, 0.32, 'sawtooth', 0.19);
    this._tone(880, 140, 0.25, 'square', 0.09, 0.05);
  }

  playCoins() {
    this._tone(1318.5, 1318.5, 0.14, 'sine', 0.13, 0);
    this._tone(1760, 1760, 0.24, 'sine', 0.14, 0.06);
  }

  playFootstep(surface = 'wood') {
    if (surface === 'cave') {
      const cave = this.buffers.caveSteps;
      if (cave.length > 0) {
        const idx = this._pickRandomIndex(cave.length, this._lastCaveIdx);
        this._lastCaveIdx = idx;
        const rate = 0.95 + Math.random() * 0.1;
        this._playBuffer(cave[idx], 0.62, rate);
        return;
      }
      this._noise(0.055, 420, 1.3, 0.055, 'bandpass');
      return;
    }

    const wood = this.buffers.woodSteps;
    if (wood.length > 0) {
      const idx = this._woodIndex % wood.length;
      this._woodIndex = (this._woodIndex + 1) % wood.length;
      const rate = 0.97 + Math.random() * 0.06;
      this._playBuffer(wood[idx], 0.56, rate);
      return;
    }
    this._noise(0.045, 280, 1.2, 0.045, 'lowpass');
  }

  playElevatorDoor(closing = true) {
    this._noise(0.32, closing ? 320 : 440, 1.4, 0.16, 'bandpass');
    this._tone(closing ? 160 : 120, closing ? 95 : 195, 0.28, 'sawtooth', 0.11);
    this._tone(closing ? 240 : 320, closing ? 180 : 380, 0.12, 'triangle', 0.07, 0.2);
  }

  playWorkshopDoor(opening = true) {
    if (opening) {
      // Heavy oak creak + iron latch lift
      this._noise(0.18, 380, 1.8, 0.11, 'bandpass', 0);
      this._tone(165, 215, 0.22, 'triangle', 0.09, 0.02);
      this._tone(320, 410, 0.1, 'sine', 0.05, 0.04);
    } else {
      // Solid wooden door thud + iron latch click
      this._noise(0.14, 240, 1.2, 0.13, 'lowpass', 0.06);
      this._tone(130, 62, 0.15, 'triangle', 0.14, 0.06);
      this._tone(520, 340, 0.055, 'square', 0.05, 0.11);
    }
  }

  playElevatorArrive() {
    this._tone(659.25, 659.25, 0.22, 'sine', 0.16, 0);
    this._tone(880.0, 880.0, 0.45, 'sine', 0.18, 0.12);
  }

  playChestOpen() {
    this._noise(0.14, 520, 1.0, 0.12, 'lowpass');
    this._tone(523.25, 523.25, 0.18, 'triangle', 0.16, 0.04);
    this._tone(659.25, 659.25, 0.2, 'triangle', 0.16, 0.11);
    this._tone(783.99, 783.99, 0.24, 'sine', 0.18, 0.18);
    this._tone(1046.5, 1046.5, 0.42, 'sine', 0.2, 0.25);
  }

  playGlowstickThrow() {
    this._tone(1250, 1650, 0.06, 'triangle', 0.12, 0);
    this._noise(0.12, 920, 0.85, 0.11, 'bandpass', 0.02);
  }

  playLavaBurn() {
    this._noise(0.52, 1950, 0.85, 0.24, 'bandpass');
    this._tone(160, 72, 0.36, 'sawtooth', 0.2);
  }

  playOxygenWarn() {
    this._tone(880, 740, 0.11, 'sine', 0.14, 0);
  }

  playLanternClick() {
    this._tone(480, 660, 0.07, 'triangle', 0.11);
  }

  playFlashlightClick() {
    this._tone(720, 960, 0.05, 'triangle', 0.12, 0);
    this._noise(0.035, 1800, 1.4, 0.07, 'bandpass', 0.01);
  }

  playFlashlightCrankTick(chargeRatio = 0.5) {
    if (!this._ready()) return;
    const baseHz = 210 + Math.max(0, Math.min(1, chargeRatio)) * 240;
    this._tone(baseHz, baseHz * 1.28, 0.055, 'sawtooth', 0.065, 0);
    this._noise(0.04, 1350, 1.5, 0.045, 'bandpass', 0.005);
  }

  playElevatorButtonPress() {
    this._tone(520, 780, 0.06, 'triangle', 0.14, 0);
    this._tone(960, 880, 0.07, 'sine', 0.1, 0.025);
  }

  playElevatorPulleyTick() {
    this._noise(0.075, 290, 1.3, 0.09, 'bandpass');
    this._tone(128, 92, 0.09, 'triangle', 0.07);
  }

  playItemPickup() {
    this._tone(540, 810, 0.09, 'sine', 0.13, 0);
    this._tone(920, 1180, 0.11, 'triangle', 0.1, 0.04);
  }

  playItemStow() {
    this._noise(0.07, 680, 1.0, 0.09, 'bandpass');
    this._tone(480, 320, 0.1, 'triangle', 0.1, 0.01);
  }

  playItemThrow() {
    this._noise(0.11, 880, 0.9, 0.11, 'bandpass');
    this._tone(460, 210, 0.12, 'sine', 0.1);
  }

  playOreBounce() {
    this._tone(360 + Math.random() * 140, 190, 0.055, 'triangle', 0.075);
  }

  playHeartbeatWarn() {
    if (!this._ready()) return;
    // Double low lub-dub chest thump + tense sub tremor
    this._tone(64, 34, 0.16, 'sine', 0.34, 0);
    this._tone(96, 48, 0.11, 'triangle', 0.14, 0);
    this._tone(58, 30, 0.22, 'sine', 0.28, 0.2);
    this._tone(88, 42, 0.12, 'triangle', 0.11, 0.2);
  }

  playHorrorStinger() {
    if (!this._ready()) return;
    // Dissonant forged-iron screech + deep cave dread sub-drop
    this._tone(72, 32, 0.52, 'sawtooth', 0.16, 0);
    this._tone(610, 445, 0.42, 'triangle', 0.12, 0.02);
    this._tone(646, 472, 0.42, 'sine', 0.1, 0.03);
    this._noise(0.36, 1750, 2.2, 0.15, 'bandpass', 0.01);
  }

  playLogWhisper() {
    if (!this._ready()) return;
    // Soft smoky breeze + faint tarnished brass bell overtone
    this._noise(0.18, 920, 1.4, 0.04, 'bandpass', 0);
    this._tone(440, 426, 0.22, 'sine', 0.045, 0.02);
  }

  playMedkitOpen() {
    if (!this._ready()) return;
    this._tone(340, 520, 0.07, 'triangle', 0.14, 0);
    this._noise(0.14, 1100, 1.2, 0.1, 'bandpass', 0.04);
  }

  playMedkitWrapTick() {
    if (!this._ready()) return;
    this._noise(0.18, 720, 1.1, 0.09, 'bandpass', 0);
    this._tone(210, 260, 0.09, 'sine', 0.06, 0.02);
  }

  playMedkitComplete() {
    if (!this._ready()) return;
    this._noise(0.12, 2200, 1.6, 0.08, 'highpass', 0);
    this._tone(440, 440, 0.18, 'sine', 0.14, 0.04);
    this._tone(554.37, 554.37, 0.2, 'sine', 0.15, 0.12);
    this._tone(659.25, 659.25, 0.34, 'triangle', 0.16, 0.2);
  }

  playFireSizzleTick() {
    if (!this._ready()) return;
    this._noise(0.32, 1650 + Math.random() * 550, 0.9, 0.09, 'bandpass', 0);
    this._tone(115 + Math.random() * 25, 78, 0.18, 'sawtooth', 0.045, 0.02);
  }

  playYouDiedHorror() {
    if (!this._ready()) return;
    // Deep dread sub-boom + dissonant bowed brass toll
    this._tone(58, 28, 1.6, 'sine', 0.32, 0);
    this._tone(87.31, 79, 1.45, 'sawtooth', 0.11, 0.06);
    this._tone(123.47, 110, 1.5, 'triangle', 0.12, 0.12);
    this._noise(0.95, 580, 1.6, 0.14, 'lowpass', 0.04);
  }

  playBedSleep() {
    if (!this._ready()) return;
    this._tone(261.63, 261.63, 0.36, 'sine', 0.12, 0);
    this._tone(329.63, 329.63, 0.42, 'sine', 0.11, 0.14);
    this._tone(392.0, 392.0, 0.65, 'triangle', 0.12, 0.3);
  }

  playIceCrack() {
    if (!this._ready()) return;
    this._noise(0.24, 3400, 1.8, 0.22, 'highpass', 0);
    this._tone(1680, 620, 0.18, 'triangle', 0.16, 0.01);
    this._tone(920, 280, 0.24, 'sawtooth', 0.1, 0.06);
  }

  playSculkPulse() {
    if (!this._ready()) return;
    this._tone(190, 96, 0.38, 'sine', 0.085, 0);
    this._tone(540, 680, 0.28, 'triangle', 0.045, 0.03);
  }

  playSulfurBubble() {
    if (!this._ready()) return;
    this._tone(240, 480, 0.14, 'sine', 0.09, 0);
    this._noise(0.14, 980, 1.4, 0.06, 'bandpass', 0.02);
  }

  updateListener(camera) {
    if (!this.ctx || !camera) return;
    const listener = this.ctx.listener;
    if (!listener) return;
    const t = this.ctx.currentTime;
    const pos = camera.position;
    // Camera local forward is (0, 0, -1), up is (0, 1, 0)
    const m = camera.matrixWorld?.elements;
    const fx = m ? -m[8] : 0;
    const fy = m ? -m[9] : 0;
    const fz = m ? -m[10] : -1;
    const ux = m ? m[4] : 0;
    const uy = m ? m[5] : 1;
    const uz = m ? m[6] : 0;

    if (typeof listener.positionX !== 'undefined') {
      listener.positionX.setValueAtTime(pos.x, t);
      listener.positionY.setValueAtTime(pos.y, t);
      listener.positionZ.setValueAtTime(pos.z, t);
      listener.forwardX.setValueAtTime(fx, t);
      listener.forwardY.setValueAtTime(fy, t);
      listener.forwardZ.setValueAtTime(fz, t);
      listener.upX.setValueAtTime(ux, t);
      listener.upY.setValueAtTime(uy, t);
      listener.upZ.setValueAtTime(uz, t);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(pos.x, pos.y, pos.z);
      listener.setOrientation?.(fx, fy, fz, ux, uy, uz);
    }
  }

  _createSpatialOut(worldPos, refDistance = 2.4, maxDistance = 28, rolloff = 1.25) {
    const dest = this.compressor || this.masterGain;
    if (!worldPos || typeof this.ctx.createPanner !== 'function') {
      return dest;
    }
    const panner = this.ctx.createPanner();
    try {
      panner.panningModel = 'HRTF';
    } catch (_e) {
      panner.panningModel = 'equalpower';
    }
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = rolloff;
    const t = this.ctx.currentTime;
    if (typeof panner.positionX !== 'undefined') {
      panner.positionX.setValueAtTime(worldPos.x, t);
      panner.positionY.setValueAtTime(worldPos.y ?? 1.2, t);
      panner.positionZ.setValueAtTime(worldPos.z, t);
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(worldPos.x, worldPos.y ?? 1.2, worldPos.z);
    }
    panner.connect(dest);
    return panner;
  }

  _getDistortionCurve(amount = 48) {
    if (this._distCurve && this._distAmount === amount) return this._distCurve;
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    this._distCurve = curve;
    this._distAmount = amount;
    return curve;
  }

  playScreamerRoar(worldPos = null) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = this._createSpatialOut(worldPos, 3.0, 34, 1.05);

    // 1. Sawtooth + FM synthesis piercing shriek sweep
    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(390, now);
    carrier.frequency.exponentialRampToValueAtTime(980, now + 0.16);
    carrier.frequency.exponentialRampToValueAtTime(640, now + 0.55);
    carrier.frequency.exponentialRampToValueAtTime(240, now + 1.15);

    const mod = ctx.createOscillator();
    mod.type = 'triangle';
    mod.frequency.setValueAtTime(34, now);
    mod.frequency.linearRampToValueAtTime(52, now + 0.35);
    mod.frequency.linearRampToValueAtTime(24, now + 1.1);

    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(160, now);
    modGain.gain.exponentialRampToValueAtTime(320, now + 0.25);
    modGain.gain.exponentialRampToValueAtTime(70, now + 1.15);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this._getDistortionCurve(42);
    shaper.oversample = '2x';

    const shriekFilter = ctx.createBiquadFilter();
    shriekFilter.type = 'bandpass';
    shriekFilter.frequency.setValueAtTime(1150, now);
    shriekFilter.frequency.exponentialRampToValueAtTime(1650, now + 0.25);
    shriekFilter.frequency.exponentialRampToValueAtTime(680, now + 1.15);
    shriekFilter.Q.value = 1.6;

    const shriekGain = ctx.createGain();
    shriekGain.gain.setValueAtTime(0.001, now);
    shriekGain.gain.linearRampToValueAtTime(0.36, now + 0.06);
    shriekGain.gain.exponentialRampToValueAtTime(0.18, now + 0.72);
    shriekGain.gain.exponentialRampToValueAtTime(0.001, now + 1.22);

    carrier.connect(shaper);
    shaper.connect(shriekFilter);
    shriekFilter.connect(shriekGain);
    shriekGain.connect(out);

    // 2. Cavernous deep growl & echo layer
    const sub = ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(52, now + 1.2);

    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(320, now);
    subFilter.Q.value = 1.4;

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.34, now + 0.08);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.28);

    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(out);

    // 3. Delayed cave echo tail
    const delay = ctx.createDelay(0.4);
    delay.delayTime.setValueAtTime(0.16, now);
    const echoGain = ctx.createGain();
    echoGain.gain.setValueAtTime(0.34, now);
    shriekGain.connect(delay);
    delay.connect(echoGain);
    echoGain.connect(out);

    carrier.start(now);
    mod.start(now);
    sub.start(now);
    carrier.stop(now + 1.25);
    mod.stop(now + 1.25);
    sub.stop(now + 1.32);
  }

  playScreamerWhoosh(worldPos = null) {
    if (!this._ready() || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = this._createSpatialOut(worldPos, 2.2, 24, 1.3);

    // Heavy cutting air whoosh (filtered white noise fast frequency sweep)
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.24);
    filter.Q.value = 1.45;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.38, now + 0.045);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    src.start(now);
    src.stop(now + 0.3);

    // Low impact air displacement punch
    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(140, now + 0.03);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.001, now);
    tGain.gain.linearRampToValueAtTime(0.24, now + 0.05);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    thud.connect(tGain);
    tGain.connect(out);
    thud.start(now + 0.02);
    thud.stop(now + 0.26);
  }

  playScreamerFootstep(worldPos = null, heavy = true) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = this._createSpatialOut(worldPos, 2.0, heavy ? 25 : 18, 1.35);

    const thud = ctx.createOscillator();
    thud.type = 'sine';
    const startHz = heavy ? 96 + Math.random() * 14 : 78 + Math.random() * 10;
    thud.frequency.setValueAtTime(startHz, now);
    thud.frequency.exponentialRampToValueAtTime(32, now + (heavy ? 0.13 : 0.1));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.3 : 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.15 : 0.11));

    thud.connect(gain);
    gain.connect(out);
    thud.start(now);
    thud.stop(now + 0.16);

    if (this.noiseBuffer) {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const nFilt = ctx.createBiquadFilter();
      nFilt.type = 'lowpass';
      nFilt.frequency.setValueAtTime(heavy ? 360 : 240, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(heavy ? 0.11 : 0.05, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      nSrc.connect(nFilt);
      nFilt.connect(nGain);
      nGain.connect(out);
      nSrc.start(now);
      nSrc.stop(now + 0.1);
    }
  }

  playScreamerBlinded(worldPos = null) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = this._createSpatialOut(worldPos, 2.5, 28, 1.15);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(1620, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.45);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.68);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.95);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this._getDistortionCurve(36);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, now);
    filter.Q.value = 2.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.98);

    osc.connect(shaper);
    shaper.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  playBandageWrap() {
    if (!this._ready()) return;
    this._noise(0.18, 940, 1.25, 0.11, 'bandpass', 0);
    this._noise(0.18, 1180, 1.35, 0.1, 'bandpass', 0.28);
    this._noise(0.16, 1320, 1.4, 0.1, 'bandpass', 0.56);
    this._tone(440, 620, 0.14, 'triangle', 0.09, 0.65);
  }
}

export const sound = new SoundEngine();
