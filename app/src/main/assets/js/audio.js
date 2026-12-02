class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.noiseBuffer = null;
    this.grindNodes = null;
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
    const len = this.ctx.sampleRate * 1.5;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
  }

  _ready() {
    if (!this.enabled) return false;
    this.init();
    return Boolean(this.ctx);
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
    gain.connect(this.ctx.destination);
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
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playPickaxeSwing() {
    this._noise(0.11, 650, 0.8, 0.08, 'bandpass');
  }

  playMineHit() {
    this._tone(210 + Math.random() * 55, 85, 0.11, 'triangle', 0.22);
    this._tone(1100 + Math.random() * 260, 620, 0.07, 'sine', 0.1);
    this._noise(0.08, 1600, 1.5, 0.14, 'highpass');
  }

  playRockBreak() {
    this._tone(140, 42, 0.26, 'sawtooth', 0.2);
    this._noise(0.28, 420, 0.9, 0.24, 'lowpass');
    this._tone(320, 120, 0.15, 'triangle', 0.12, 0.04);
  }

  playRareChime(isMythic = false) {
    if (isMythic) {
      const notes = [659.25, 830.61, 987.77, 1318.5];
      notes.forEach((n, idx) => {
        this._tone(n, n * 1.01, 0.45, 'sine', 0.15, idx * 0.065);
        this._tone(n * 2, n * 2, 0.3, 'triangle', 0.05, idx * 0.065);
      });
    } else {
      this._tone(783.99, 783.99, 0.28, 'sine', 0.14, 0);
      this._tone(1046.5, 1046.5, 0.35, 'sine', 0.15, 0.07);
    }
  }

  playBellows() {
    this._noise(0.24, 540, 1.3, 0.16, 'bandpass');
    this._tone(100, 175, 0.16, 'sine', 0.06);
  }

  playBellowsPenalty() {
    this._tone(190, 95, 0.22, 'sawtooth', 0.12);
    this._noise(0.16, 320, 1.0, 0.1, 'lowpass');
  }

  playPourMolten() {
    this._noise(0.35, 360, 1.8, 0.1, 'lowpass');
    this._tone(180, 130, 0.25, 'sine', 0.07);
  }

  playBubble() {
    const f = 220 + Math.random() * 140;
    this._tone(f, f * 1.45, 0.09, 'sine', 0.06);
  }

  playGrindTick() {
    this._noise(0.08, 2800 + Math.random() * 900, 1.8, 0.09, 'bandpass');
    this._tone(1100 + Math.random() * 300, 950, 0.06, 'triangle', 0.04);
  }

  startGrindLoop() {
    this.stopGrindLoop();
    if (!this._ready() || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Continuous stone wheel whirring + metal friction screech
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = this.noiseBuffer;
    noiseSrc.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3200, now);
    filter.Q.setValueAtTime(2.6, now);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1480, now);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.0, now);

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.008, now);

    noiseSrc.connect(filter);
    filter.connect(masterGain);
    osc.connect(oscGain);
    oscGain.connect(filter);
    masterGain.connect(this.ctx.destination);

    noiseSrc.start(now);
    osc.start(now);

    this.grindNodes = { noiseSrc, osc, filter, oscGain, masterGain, active: false };
  }

  setGrindContact(inContact) {
    if (!this.grindNodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    const { filter, osc, oscGain, masterGain } = this.grindNodes;
    if (inContact) {
      const pitchJitter = 1420 + Math.random() * 340;
      filter.frequency.setTargetAtTime(3600 + Math.random() * 600, now, 0.04);
      osc.frequency.setTargetAtTime(pitchJitter, now, 0.03);
      oscGain.gain.setTargetAtTime(0.22, now, 0.03);
      masterGain.gain.setTargetAtTime(0.16, now, 0.03);
    } else {
      filter.frequency.setTargetAtTime(620, now, 0.05);
      oscGain.gain.setTargetAtTime(0.0, now, 0.04);
      masterGain.gain.setTargetAtTime(0.012, now, 0.05);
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
    this._noise(0.22, 1650, 0.85, 0.24, 'bandpass');
    this._tone(680, 210, 0.22, 'sine', 0.14);
  }

  playDummyChop(isCritical = false) {
    this._noise(0.16, 480, 0.9, 0.28, 'lowpass');
    this._tone(190, 55, 0.2, 'triangle', 0.26);
    if (isCritical) {
      this._tone(1120, 1760, 0.28, 'sine', 0.16, 0.02);
      this._tone(1580, 2240, 0.35, 'triangle', 0.12, 0.05);
      this._noise(0.25, 3900, 1.4, 0.18, 'highpass', 0.02);
    }
  }

  playArmorDeflect() {
    // Crisp metallic KENG + energy barrier resonance
    this._tone(740, 710, 0.52, 'triangle', 0.24);
    this._tone(1290, 1245, 0.45, 'sine', 0.19);
    this._tone(2120, 2060, 0.34, 'sine', 0.13);
    this._tone(420, 880, 0.32, 'sine', 0.11, 0.03);
    this._noise(0.1, 3200, 1.6, 0.22, 'highpass');
  }

  playAnvilHammer(pitchBoost = 0) {
    const base = 740 + pitchBoost * 55;
    this._tone(base, base * 0.96, 0.42, 'triangle', 0.22);
    this._tone(base * 1.52, base * 1.48, 0.36, 'sine', 0.14);
    this._tone(base * 2.4, base * 2.35, 0.22, 'sine', 0.08);
    this._noise(0.06, 2400, 2.0, 0.16, 'highpass');
  }

  playQuenchSizzle() {
    this._noise(1.15, 2300, 0.65, 0.26, 'bandpass');
    this._noise(0.9, 4400, 1.0, 0.16, 'highpass', 0.08);
    this._tone(340, 110, 0.28, 'sine', 0.1);
  }

  playRhythmHit(grade) {
    const map = {
      perfect: [880, 1320],
      great: [740, 1110],
      good: [520, 780],
      bad: [190, 120],
    };
    const [a, b] = map[grade] || map.good;
    this._tone(a, b, 0.18, grade === 'bad' ? 'sawtooth' : 'sine', 0.16);
  }

  playEnhanceSuccess(level) {
    const root = 440 * Math.pow(1.06, level);
    this._tone(root, root, 0.22, 'triangle', 0.18, 0);
    this._tone(root * 1.25, root * 1.25, 0.24, 'triangle', 0.18, 0.07);
    this._tone(root * 1.5, root * 1.5, 0.42, 'sine', 0.2, 0.14);
  }

  playEnhanceFail() {
    this._tone(260, 110, 0.3, 'sawtooth', 0.18);
    this._tone(180, 75, 0.36, 'triangle', 0.15, 0.06);
  }

  playShatter() {
    this._noise(0.38, 2800, 0.8, 0.26, 'highpass');
    this._tone(520, 90, 0.32, 'sawtooth', 0.2);
    this._tone(880, 140, 0.25, 'square', 0.1, 0.05);
  }

  playCoins() {
    this._tone(1318.5, 1318.5, 0.14, 'sine', 0.14, 0);
    this._tone(1760, 1760, 0.24, 'sine', 0.15, 0.06);
  }

  playFootstep() {
    this._noise(0.045, 280, 1.2, 0.045, 'lowpass');
  }
}

export const sound = new SoundEngine();
