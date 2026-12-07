import * as THREE from '../vendor/three.module.min.js';

const CLIP_DURATIONS = {
  idle: 3.6,
  walk: 1.55,
  lunge: 0.82,
  attack: 2.35,
  roar: 2.6,
  finisher: 3.4,
  stunned: 2.5,
};

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function expApproach(cur, target, rate, dt) {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function catmullRomValue(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function sampleLoopClip(keys, defaultPose, phase, out) {
  const n = keys.length;
  if (n === 0) {
    Object.assign(out, defaultPose);
    return;
  }
  const u = ((phase % 1) + 1) % 1;
  let i1 = n - 1;
  for (let i = 0; i < n && u >= keys[i].time; i++) {
    i1 = i;
  }
  const i2 = (i1 + 1) % n;
  const i0 = (i1 - 1 + n) % n;
  const i3 = (i2 + 1) % n;
  const t1 = keys[i1].time;
  const t2 = i2 === 0 ? keys[0].time + 1 : keys[i2].time;
  const span = Math.max(1e-5, t2 - t1);
  const cur = u < t1 ? u + 1 : u;
  const alpha = clamp01((cur - t1) / span);

  const p0 = keys[i0].pose;
  const p1 = keys[i1].pose;
  const p2 = keys[i2].pose;
  const p3 = keys[i3].pose;
  const propNames = Object.keys(defaultPose);
  for (let k = 0; k < propNames.length; k++) {
    const prop = propNames[k];
    const def = defaultPose[prop];
    out[prop] = catmullRomValue(p0[prop] ?? def, p1[prop] ?? def, p2[prop] ?? def, p3[prop] ?? def, alpha);
  }
}

function sampleOnceClip(keys, defaultPose, phase, out) {
  const n = keys.length;
  if (n === 0) {
    Object.assign(out, defaultPose);
    return;
  }
  const u = clamp01(phase);
  const propNames = Object.keys(defaultPose);
  if (u <= keys[0].time) {
    const p = keys[0].pose;
    for (let k = 0; k < propNames.length; k++) {
      const prop = propNames[k];
      out[prop] = p[prop] ?? defaultPose[prop];
    }
    return;
  }
  if (u >= keys[n - 1].time) {
    const p = keys[n - 1].pose;
    for (let k = 0; k < propNames.length; k++) {
      const prop = propNames[k];
      out[prop] = p[prop] ?? defaultPose[prop];
    }
    return;
  }
  let i1 = 0;
  for (let i = 0; i < n - 1 && u >= keys[i].time; i++) {
    i1 = i;
  }
  const i2 = Math.min(n - 1, i1 + 1);
  const i0 = Math.max(0, i1 - 1);
  const i3 = Math.min(n - 1, i2 + 1);
  const t1 = keys[i1].time;
  const t2 = keys[i2].time;
  const span = Math.max(1e-5, t2 - t1);
  const alpha = clamp01((u - t1) / span);

  const p0 = keys[i0].pose;
  const p1 = keys[i1].pose;
  const p2 = keys[i2].pose;
  const p3 = keys[i3].pose;
  for (let k = 0; k < propNames.length; k++) {
    const prop = propNames[k];
    const def = defaultPose[prop];
    out[prop] = catmullRomValue(p0[prop] ?? def, p1[prop] ?? def, p2[prop] ?? def, p3[prop] ?? def, alpha);
  }
}

function swingEnvelope(phase, peak = 0.42) {
  const u = clamp01(phase);
  if (u <= 0 || u >= 1) return 0;
  if (u < peak) {
    const r = u / peak;
    return r * r * r;
  }
  const r = (u - peak) / (1 - peak);
  return Math.cos(r * Math.PI * 0.5) * (1 - r * 0.15);
}

function getAttackSubTimers(phase) {
  const sec = (((phase % 1) + 1) % 1) * 2.35;
  const windup = smoothstep(0, 0.14, sec) * (1 - smoothstep(0.16, 0.28, sec));
  const swipe = swingEnvelope(clamp01((sec - 0.15) / 0.38), 0.36);
  const momentumLunge = swingEnvelope(clamp01((sec - 0.2) / 0.48), 0.34);
  const haltSettle = smoothstep(0.5, 0.66, sec) * (1 - smoothstep(0.82, 0.98, sec));
  const walkWeight = smoothstep(0.78, 0.96, sec) * (1 - smoothstep(2.35 - 0.16, 2.35, sec));
  const walkPhase = clamp01((sec - 0.85) / 1.5);
  return { sec, windup, swipe, momentumLunge, haltSettle, walkWeight, walkPhase };
}

function evalFaceState(expr, anim, phase, totalElapsed) {
  const s = ((phase % 1) + 1) % 1;
  if (expr === 'stalker') {
    const r = Math.sin(totalElapsed * 2.1) * 0.04;
    return { jawOpen: 0.24 + r, jawStretch: 0.28 + r * 0.5, browFurrow: 0.22, upperLipSnarl: 0.15, cheekTension: 0.35, asymmetry: 0, tremor: 0.02 };
  }
  if (expr === 'roar') {
    return { jawOpen: 0.96 + 0.06 * Math.sin(totalElapsed * 26), jawStretch: 1, browFurrow: 0.88, upperLipSnarl: 0.85, cheekTension: 0.95, asymmetry: 0.05 * Math.sin(totalElapsed * 9), tremor: 0.72 };
  }
  if (expr === 'snarl') {
    return { jawOpen: 0.44 + 0.05 * Math.sin(totalElapsed * 7), jawStretch: 0.48, browFurrow: 0.95, upperLipSnarl: 0.92, cheekTension: 0.82, asymmetry: 0.65, tremor: 0.24 };
  }
  if (expr === 'frenzy') {
    return { jawOpen: 1, jawStretch: 1, browFurrow: 0.98, upperLipSnarl: 0.96 + 0.05 * Math.sin(totalElapsed * 34), cheekTension: 1, asymmetry: 0.28 * Math.sin(totalElapsed * 14), tremor: 0.95 };
  }
  if (expr === 'recoil') {
    return { jawOpen: 0.08, jawStretch: 0.12, browFurrow: 0.78, upperLipSnarl: 0.48, cheekTension: 0.65, asymmetry: -0.55, tremor: 0.35 };
  }
  switch (anim) {
    case 'idle': {
      const b = Math.sin(s * Math.PI * 2);
      const t = Math.pow(Math.max(0, Math.sin(s * Math.PI * 6)), 8) * 0.16;
      return { jawOpen: 0.24 + b * 0.045 + t * 0.3, jawStretch: 0.3 + b * 0.03, browFurrow: 0.24 + t, upperLipSnarl: 0.14 + t * 0.5, cheekTension: 0.38 + b * 0.06, asymmetry: t * 0.5, tremor: 0.03 + t * 0.4 };
    }
    case 'walk': {
      const r = Math.abs(Math.sin(s * Math.PI * 2));
      return { jawOpen: 0.34 + r * 0.09, jawStretch: 0.4 + r * 0.08, browFurrow: 0.56 + r * 0.12, upperLipSnarl: 0.42 + r * 0.1, cheekTension: 0.55 + r * 0.1, asymmetry: Math.sin(s * Math.PI * 2) * 0.18, tremor: 0.1 };
    }
    case 'lunge': {
      const r = 0.5 + 0.5 * Math.sin(s * Math.PI * 2);
      return { jawOpen: 0.78 + r * 0.18, jawStretch: 0.85 + r * 0.15, browFurrow: 0.95, upperLipSnarl: 0.86 + r * 0.12, cheekTension: 0.94, asymmetry: Math.sin(s * Math.PI * 4) * 0.15, tremor: 0.55 };
    }
    case 'attack': {
      const st = getAttackSubTimers(s);
      const o = Math.max(st.swipe, st.momentumLunge);
      const a = st.walkWeight * Math.abs(Math.sin(st.walkPhase * Math.PI * 2)) * 0.08;
      return { jawOpen: 0.32 + o * 0.62 + a, jawStretch: 0.38 + o * 0.56 + a * 0.5, browFurrow: 0.65 + o * 0.33, upperLipSnarl: 0.48 + o * 0.46, cheekTension: 0.58 + o * 0.38, asymmetry: o * 0.52 + st.walkWeight * Math.sin(st.walkPhase * Math.PI * 2) * 0.14, tremor: 0.14 + o * 0.6 };
    }
    case 'roar': {
      const r = smoothstep(0.02, 0.14, s) * (1 - smoothstep(0.24, 0.34, s));
      const o = smoothstep(0.22, 0.34, s) * (1 - smoothstep(0.78, 0.98, s));
      return { jawOpen: 0.28 + r * 0.3 + o * 0.72, jawStretch: 0.3 + r * 0.28 + o * 0.7, browFurrow: 0.45 + Math.max(r * 0.4, o * 0.55), upperLipSnarl: 0.25 + r * 0.35 + o * 0.72, cheekTension: 0.4 + Math.max(r * 0.4, o * 0.6), asymmetry: o * 0.08 * Math.sin(totalElapsed * 15), tremor: r * 0.55 + o * 0.92 };
    }
    case 'finisher': {
      const r = smoothstep(0.02, 0.22, s);
      const o = smoothstep(0.45, 0.64, s) * (1 - smoothstep(0.84, 0.98, s));
      const a = Math.max(r * 0.55, o);
      return { jawOpen: lerp(0.38, 1, a), jawStretch: lerp(0.42, 1, a), browFurrow: lerp(0.62, 1, a), upperLipSnarl: lerp(0.48, 0.98, a), cheekTension: lerp(0.55, 1, a), asymmetry: Math.sin(s * Math.PI * 8) * 0.18 * (1 - o), tremor: 0.28 + a * 0.68 };
    }
    case 'stunned': {
      const twitch = Math.sin(totalElapsed * 28) * 0.14;
      return { jawOpen: 0.22 + Math.abs(twitch) * 0.35, jawStretch: 0.24, browFurrow: 0.95, upperLipSnarl: 0.72, cheekTension: 0.85, asymmetry: -0.48 + twitch * 1.4, tremor: 0.85 };
    }
    default:
      return { jawOpen: 0.25, jawStretch: 0.3, browFurrow: 0.3, upperLipSnarl: 0.2, cheekTension: 0.4, asymmetry: 0, tremor: 0.05 };
  }
}

const DEFAULT_POSE = {
  rootZ: 0,
  lowerTorsoX: 0,
  lowerTorsoY: 1.24,
  lowerTorsoRotX: 0.06,
  lowerTorsoRotY: 0,
  lowerTorsoRotZ: 0,
  spineLowerX: 0.25,
  spineLowerY: 0,
  spineLowerZ: 0,
  upperTorsoRotX: 0.3,
  upperTorsoRotY: 0,
  upperTorsoRotZ: 0,
  chestRotX: 0.34,
  chestRotY: 0,
  chestRotZ: 0,
  neckRotX: -0.38,
  neckRotY: 0,
  headRotX: -0.34,
  headRotY: 0.04,
  headRotZ: 0,
  lUpperArmX: -0.82,
  lUpperArmY: -0.06,
  lUpperArmZ: 0.14,
  lLowerArmX: -0.45,
  lLowerArmZ: -0.06,
  lHandX: 0.16,
  lHandZ: 0,
  lFingerCurl: 0.34,
  lFingerSpread: 0.16,
  rUpperArmX: -0.78,
  rUpperArmY: 0.08,
  rUpperArmZ: -0.14,
  rLowerArmX: -0.48,
  rLowerArmZ: 0.06,
  rHandX: 0.18,
  rHandZ: 0,
  rFingerCurl: 0.36,
  rFingerSpread: 0.14,
  lUpperLegX: -0.52,
  lUpperLegZ: 0.04,
  lLowerLegX: 1.04,
  lFootX: -0.52,
  lFootZ: 0,
  rUpperLegX: -0.58,
  rUpperLegZ: -0.04,
  rLowerLegX: 1.1,
  rFootX: -0.52,
  rFootZ: 0,
};

const WALK_KEYS = [
  { time: 0, pose: { lowerTorsoX: -0.035, lowerTorsoY: 1.2, lowerTorsoRotX: 0.09, lowerTorsoRotY: 0.16, lowerTorsoRotZ: 0.05, spineLowerX: 0.27, spineLowerY: -0.07, upperTorsoRotX: 0.33, upperTorsoRotY: -0.14, upperTorsoRotZ: -0.03, chestRotX: 0.35, chestRotY: -0.08, neckRotX: -0.39, headRotX: -0.34, headRotY: 0.09, headRotZ: -0.04, lUpperLegX: -0.92, lLowerLegX: 1.56, lFootX: -0.34, rUpperLegX: -0.26, rLowerLegX: 0.88, rFootX: -0.58, rUpperArmX: -1.14, rUpperArmZ: -0.16, rLowerArmX: -0.62, rHandX: 0.06, rFingerCurl: 0.44, lUpperArmX: -0.48, lUpperArmZ: 0.18, lLowerArmX: -0.48, lHandX: 0.34, lFingerCurl: 0.32 } },
  { time: 0.125, pose: { lowerTorsoX: 0.01, lowerTorsoY: 1.15, lowerTorsoRotX: 0.11, lowerTorsoRotY: 0.12, lowerTorsoRotZ: 0.02, spineLowerX: 0.29, spineLowerY: -0.05, upperTorsoRotX: 0.36, upperTorsoRotY: -0.1, upperTorsoRotZ: -0.02, chestRotX: 0.37, chestRotY: -0.06, neckRotX: -0.42, headRotX: -0.36, headRotY: 0.05, headRotZ: -0.02, lUpperLegX: -0.78, lLowerLegX: 0.96, lFootX: -0.22, rUpperLegX: -0.32, rLowerLegX: 1.02, rFootX: -0.68, rUpperArmX: -1.04, rUpperArmZ: -0.15, rLowerArmX: -0.48, rHandX: 0.18, lUpperArmX: -0.64, lUpperArmZ: 0.17, lLowerArmX: -0.66, lHandX: 0.28 } },
  { time: 0.25, pose: { lowerTorsoX: 0.042, lowerTorsoY: 1.21, lowerTorsoRotX: 0.07, lowerTorsoRotY: -0.02, lowerTorsoRotZ: -0.04, spineLowerX: 0.24, spineLowerY: 0.02, upperTorsoRotX: 0.29, upperTorsoRotY: 0.02, upperTorsoRotZ: 0.02, chestRotX: 0.32, chestRotY: 0.02, neckRotX: -0.37, headRotX: -0.33, headRotY: -0.04, headRotZ: 0.02, lUpperLegX: -0.54, lLowerLegX: 1.08, lFootX: -0.54, rUpperLegX: -0.58, rLowerLegX: 1.32, rFootX: -0.42, rUpperArmX: -0.74, rUpperArmZ: -0.15, rLowerArmX: -0.46, rHandX: 0.26, lUpperArmX: -0.88, lUpperArmZ: 0.16, lLowerArmX: -0.74, lHandX: 0.14 } },
  { time: 0.375, pose: { lowerTorsoX: 0.045, lowerTorsoY: 1.24, lowerTorsoRotX: 0.08, lowerTorsoRotY: -0.11, lowerTorsoRotZ: -0.05, spineLowerX: 0.25, spineLowerY: 0.05, upperTorsoRotX: 0.31, upperTorsoRotY: 0.1, upperTorsoRotZ: 0.03, chestRotX: 0.34, chestRotY: 0.06, neckRotX: -0.38, headRotX: -0.34, headRotY: -0.08, headRotZ: 0.04, lUpperLegX: -0.38, lLowerLegX: 0.92, lFootX: -0.54, rUpperLegX: -0.88, rLowerLegX: 1.62, rFootX: -0.28, rUpperArmX: -0.56, rUpperArmZ: -0.17, rLowerArmX: -0.44, rHandX: 0.32, lUpperArmX: -1.06, lUpperArmZ: 0.15, lLowerArmX: -0.68, lHandX: 0.08 } },
  { time: 0.5, pose: { lowerTorsoX: 0.035, lowerTorsoY: 1.2, lowerTorsoRotX: 0.09, lowerTorsoRotY: -0.16, lowerTorsoRotZ: -0.05, spineLowerX: 0.27, spineLowerY: 0.07, upperTorsoRotX: 0.33, upperTorsoRotY: 0.14, upperTorsoRotZ: 0.03, chestRotX: 0.35, chestRotY: 0.08, neckRotX: -0.39, headRotX: -0.34, headRotY: -0.09, headRotZ: 0.04, rUpperLegX: -0.92, rLowerLegX: 1.56, rFootX: -0.34, lUpperLegX: -0.26, lLowerLegX: 0.88, lFootX: -0.58, lUpperArmX: -1.14, lUpperArmZ: 0.16, lLowerArmX: -0.62, lHandX: 0.06, lFingerCurl: 0.44, rUpperArmX: -0.48, rUpperArmZ: -0.18, rLowerArmX: -0.48, rHandX: 0.34, rFingerCurl: 0.32 } },
  { time: 0.625, pose: { lowerTorsoX: -0.01, lowerTorsoY: 1.15, lowerTorsoRotX: 0.11, lowerTorsoRotY: -0.12, lowerTorsoRotZ: -0.02, spineLowerX: 0.29, spineLowerY: 0.05, upperTorsoRotX: 0.36, upperTorsoRotY: 0.1, upperTorsoRotZ: 0.02, chestRotX: 0.37, chestRotY: 0.06, neckRotX: -0.42, headRotX: -0.36, headRotY: -0.05, headRotZ: 0.02, rUpperLegX: -0.78, rLowerLegX: 0.96, rFootX: -0.22, lUpperLegX: -0.32, lLowerLegX: 1.02, lFootX: -0.68, lUpperArmX: -1.04, lUpperArmZ: 0.15, lLowerArmX: -0.48, lHandX: 0.18, rUpperArmX: -0.64, rUpperArmZ: -0.17, rLowerArmX: -0.66, rHandX: 0.28 } },
  { time: 0.75, pose: { lowerTorsoX: -0.042, lowerTorsoY: 1.21, lowerTorsoRotX: 0.07, lowerTorsoRotY: 0.02, lowerTorsoRotZ: 0.04, spineLowerX: 0.24, spineLowerY: -0.02, upperTorsoRotX: 0.29, upperTorsoRotY: -0.02, upperTorsoRotZ: -0.02, chestRotX: 0.32, chestRotY: -0.02, neckRotX: -0.37, headRotX: -0.33, headRotY: 0.04, headRotZ: -0.02, rUpperLegX: -0.54, rLowerLegX: 1.08, rFootX: -0.54, lUpperLegX: -0.58, lLowerLegX: 1.32, lFootX: -0.42, lUpperArmX: -0.74, lUpperArmZ: 0.15, lLowerArmX: -0.46, lHandX: 0.26, rUpperArmX: -0.88, rUpperArmZ: -0.16, rLowerArmX: -0.74, rHandX: 0.14 } },
  { time: 0.875, pose: { lowerTorsoX: -0.045, lowerTorsoY: 1.24, lowerTorsoRotX: 0.08, lowerTorsoRotY: 0.11, lowerTorsoRotZ: 0.05, spineLowerX: 0.25, spineLowerY: -0.05, upperTorsoRotX: 0.31, upperTorsoRotY: -0.1, upperTorsoRotZ: -0.03, chestRotX: 0.34, chestRotY: -0.06, neckRotX: -0.38, headRotX: -0.34, headRotY: 0.08, headRotZ: -0.04, rUpperLegX: -0.38, rLowerLegX: 0.92, rFootX: -0.54, lUpperLegX: -0.88, lLowerLegX: 1.62, lFootX: -0.28, lUpperArmX: -0.56, lUpperArmZ: 0.17, lLowerArmX: -0.44, lHandX: 0.32, rUpperArmX: -1.06, rUpperArmZ: -0.15, rLowerArmX: -0.68, rHandX: 0.08 } },
];

const LUNGE_KEYS = [
  { time: 0, pose: { lowerTorsoX: -0.04, lowerTorsoY: 1.2, lowerTorsoRotX: 0.25, lowerTorsoRotY: 0.22, lowerTorsoRotZ: 0.07, spineLowerX: 0.3, spineLowerY: -0.1, upperTorsoRotX: 0.44, upperTorsoRotY: -0.26, upperTorsoRotZ: -0.07, chestRotX: 0.38, chestRotY: -0.14, neckRotX: -0.6, headRotX: -0.54, headRotY: 0.16, headRotZ: -0.06, lUpperLegX: -1.32, lLowerLegX: 1.66, lFootX: 0.08, rUpperLegX: 0.22, rLowerLegX: 0.88, rFootX: 0.1, rUpperArmX: -2.2, rUpperArmZ: -0.24, rLowerArmX: -1.48, rHandX: -0.22, rFingerCurl: 0.32, rFingerSpread: 0.46, lUpperArmX: 0.48, lUpperArmZ: 0.28, lLowerArmX: -1.04, lHandX: 0.26, lFingerCurl: 0.28, lFingerSpread: 0.42 } },
  { time: 0.125, pose: { lowerTorsoX: 0, lowerTorsoY: 1.32, lowerTorsoRotX: 0.26, lowerTorsoRotY: 0.12, lowerTorsoRotZ: 0.02, spineLowerX: 0.28, spineLowerY: -0.05, upperTorsoRotX: 0.4, upperTorsoRotY: -0.14, upperTorsoRotZ: -0.03, chestRotX: 0.36, chestRotY: -0.06, neckRotX: -0.56, headRotX: -0.5, headRotY: 0.08, lUpperLegX: -1.08, lLowerLegX: 1.12, lFootX: -0.2, rUpperLegX: -0.14, rLowerLegX: 1.32, rFootX: 0.04, rUpperArmX: -1.55, rUpperArmZ: -0.28, rLowerArmX: -1.16, rHandX: -0.08, lUpperArmX: -0.28, lUpperArmZ: 0.3, lLowerArmX: -1.24, lHandX: 0.12 } },
  { time: 0.25, pose: { lowerTorsoX: 0.04, lowerTorsoY: 1.14, lowerTorsoRotX: 0.28, lowerTorsoRotY: -0.08, lowerTorsoRotZ: -0.05, spineLowerX: 0.32, spineLowerY: 0.05, upperTorsoRotX: 0.46, upperTorsoRotY: 0.1, upperTorsoRotZ: 0.04, chestRotX: 0.4, chestRotY: 0.05, neckRotX: -0.62, headRotX: -0.54, headRotY: -0.05, lUpperLegX: -0.74, lLowerLegX: 1.24, lFootX: -0.46, rUpperLegX: -0.72, rLowerLegX: 1.68, rFootX: -0.12, rUpperArmX: -0.58, rUpperArmZ: -0.28, rLowerArmX: -1.04, rHandX: 0.2, lUpperArmX: -1.35, lUpperArmZ: 0.26, lLowerArmX: -1.36, lHandX: -0.12 } },
  { time: 0.375, pose: { lowerTorsoX: 0.045, lowerTorsoY: 1.18, lowerTorsoRotX: 0.26, lowerTorsoRotY: -0.18, lowerTorsoRotZ: -0.06, spineLowerX: 0.31, spineLowerY: 0.08, upperTorsoRotX: 0.44, upperTorsoRotY: 0.2, upperTorsoRotZ: 0.06, chestRotX: 0.38, chestRotY: 0.1, neckRotX: -0.6, headRotX: -0.52, headRotY: -0.12, lUpperLegX: -0.16, lLowerLegX: 0.94, lFootX: -0.24, rUpperLegX: -1.18, rLowerLegX: 1.72, rFootX: 0.05, rUpperArmX: 0.14, rUpperArmZ: -0.28, rLowerArmX: -0.98, rHandX: 0.24, lUpperArmX: -1.96, lUpperArmZ: 0.24, lLowerArmX: -1.46, lHandX: -0.2 } },
  { time: 0.5, pose: { lowerTorsoX: 0.04, lowerTorsoY: 1.2, lowerTorsoRotX: 0.25, lowerTorsoRotY: -0.22, lowerTorsoRotZ: -0.07, spineLowerX: 0.3, spineLowerY: 0.1, upperTorsoRotX: 0.44, upperTorsoRotY: 0.26, upperTorsoRotZ: 0.07, chestRotX: 0.38, chestRotY: 0.14, neckRotX: -0.6, headRotX: -0.54, headRotY: -0.16, headRotZ: 0.06, rUpperLegX: -1.32, rLowerLegX: 1.66, rFootX: 0.08, lUpperLegX: 0.22, lLowerLegX: 0.88, lFootX: 0.1, lUpperArmX: -2.2, lUpperArmZ: 0.24, lLowerArmX: -1.48, lHandX: -0.22, lFingerCurl: 0.32, lFingerSpread: 0.46, rUpperArmX: 0.48, rUpperArmZ: -0.28, rLowerArmX: -1.04, rHandX: 0.26, rFingerCurl: 0.28, rFingerSpread: 0.42 } },
  { time: 0.625, pose: { lowerTorsoX: 0, lowerTorsoY: 1.32, lowerTorsoRotX: 0.26, lowerTorsoRotY: -0.12, lowerTorsoRotZ: -0.02, spineLowerX: 0.28, spineLowerY: 0.05, upperTorsoRotX: 0.4, upperTorsoRotY: 0.14, upperTorsoRotZ: 0.03, chestRotX: 0.36, chestRotY: 0.06, neckRotX: -0.56, headRotX: -0.5, headRotY: -0.08, rUpperLegX: -1.08, rLowerLegX: 1.12, rFootX: -0.2, lUpperLegX: -0.14, lLowerLegX: 1.32, lFootX: 0.04, lUpperArmX: -1.55, lUpperArmZ: 0.28, lLowerArmX: -1.16, lHandX: -0.08, rUpperArmX: -0.28, rUpperArmZ: -0.3, rLowerArmX: -1.24, rHandX: 0.12 } },
  { time: 0.75, pose: { lowerTorsoX: -0.04, lowerTorsoY: 1.14, lowerTorsoRotX: 0.28, lowerTorsoRotY: 0.08, lowerTorsoRotZ: 0.05, spineLowerX: 0.32, spineLowerY: -0.05, upperTorsoRotX: 0.46, upperTorsoRotY: -0.1, upperTorsoRotZ: -0.04, chestRotX: 0.4, chestRotY: -0.05, neckRotX: -0.62, headRotX: -0.54, headRotY: 0.05, rUpperLegX: -0.74, rLowerLegX: 1.24, rFootX: -0.46, lUpperLegX: -0.72, lLowerLegX: 1.68, lFootX: -0.12, lUpperArmX: -0.58, lUpperArmZ: 0.28, lLowerArmX: -1.04, lHandX: 0.2, rUpperArmX: -1.35, rUpperArmZ: -0.26, rLowerArmX: -1.36, rHandX: -0.12 } },
  { time: 0.875, pose: { lowerTorsoX: -0.045, lowerTorsoY: 1.18, lowerTorsoRotX: 0.26, lowerTorsoRotY: 0.18, lowerTorsoRotZ: 0.06, spineLowerX: 0.31, spineLowerY: -0.08, upperTorsoRotX: 0.44, upperTorsoRotY: -0.2, upperTorsoRotZ: -0.06, chestRotX: 0.38, chestRotY: -0.1, neckRotX: -0.6, headRotX: -0.52, headRotY: 0.12, rUpperLegX: -0.16, rLowerLegX: 0.94, rFootX: -0.24, lUpperLegX: -1.18, lLowerLegX: 1.72, lFootX: 0.05, lUpperArmX: 0.14, lUpperArmZ: 0.28, lLowerArmX: -0.98, lHandX: 0.24, rUpperArmX: -1.96, rUpperArmZ: -0.24, rLowerArmX: -1.46, rHandX: -0.2 } },
];

const ROAR_KEYS = [
  { time: 0, pose: { lowerTorsoY: 1.14, lowerTorsoRotX: 0.14, spineLowerX: 0.28, upperTorsoRotX: 0.36, chestRotX: 0.38, neckRotX: -0.3, headRotX: -0.22, lUpperLegX: -0.72, lUpperLegZ: 0.18, lLowerLegX: 1.32, lFootX: -0.54, rUpperLegX: -0.72, rUpperLegZ: -0.18, rLowerLegX: 1.32, rFootX: -0.54, lUpperArmX: -1.18, lUpperArmZ: 0.36, lLowerArmX: -1.45, lLowerArmZ: -0.35, rUpperArmX: -1.18, rUpperArmZ: -0.36, rLowerArmX: -1.45, rLowerArmZ: 0.35 } },
  { time: 0.14, pose: { lowerTorsoY: 0.9, lowerTorsoRotX: 0.24, spineLowerX: 0.34, upperTorsoRotX: 0.42, chestRotX: 0.44, neckRotX: -0.18, headRotX: -0.08, lUpperLegX: -1.06, lUpperLegZ: 0.34, lLowerLegX: 1.74, lFootX: -0.62, rUpperLegX: -1.06, rUpperLegZ: -0.34, rLowerLegX: 1.74, rFootX: -0.62, lUpperArmX: -1.28, lUpperArmY: -0.12, lUpperArmZ: 0.42, lLowerArmX: -2.28, lLowerArmZ: -0.54, lHandX: -0.22, lHandZ: -0.2, lFingerCurl: 0.72, rUpperArmX: -1.28, rUpperArmY: 0.12, rUpperArmZ: -0.42, rLowerArmX: -2.28, rLowerArmZ: 0.54, rHandX: -0.22, rHandZ: 0.2, rFingerCurl: 0.72 } },
  { time: 0.25, pose: { lowerTorsoY: 0.91, lowerTorsoRotX: 0.22, spineLowerX: 0.32, upperTorsoRotX: 0.4, chestRotX: 0.42, neckRotX: -0.22, headRotX: -0.14, lUpperLegX: -1.02, lUpperLegZ: 0.34, lLowerLegX: 1.7, lFootX: -0.6, rUpperLegX: -1.02, rUpperLegZ: -0.34, rLowerLegX: 1.7, rFootX: -0.6, lUpperArmX: -1.32, lUpperArmY: -0.14, lUpperArmZ: 0.44, lLowerArmX: -2.26, lLowerArmZ: -0.52, lHandX: -0.22, lHandZ: -0.18, lFingerCurl: 0.68, rUpperArmX: -1.32, rUpperArmY: 0.14, rUpperArmZ: -0.44, rLowerArmX: -2.26, rLowerArmZ: 0.52, rHandX: -0.22, rHandZ: 0.18, rFingerCurl: 0.68 } },
  { time: 0.4, pose: { lowerTorsoY: 1.24, lowerTorsoRotX: -0.12, spineLowerX: 0.08, upperTorsoRotX: 0.02, chestRotX: 0.04, neckRotX: -0.66, headRotX: -0.7, lUpperLegX: -0.62, lUpperLegZ: 0.22, lLowerLegX: 1.04, lFootX: -0.46, rUpperLegX: -0.62, rUpperLegZ: -0.22, rLowerLegX: 1.04, rFootX: -0.46, lUpperArmX: -0.84, lUpperArmY: -0.22, lUpperArmZ: 1.12, lLowerArmX: -0.42, lHandX: -0.38, lFingerCurl: 0.16, lFingerSpread: 0.68, rUpperArmX: -0.84, rUpperArmY: 0.22, rUpperArmZ: -1.12, rLowerArmX: -0.42, rHandX: -0.38, rFingerCurl: 0.16, rFingerSpread: 0.68 } },
  { time: 0.7, pose: { lowerTorsoY: 1.22, lowerTorsoRotX: -0.08, spineLowerX: 0.1, upperTorsoRotX: 0.06, chestRotX: 0.08, neckRotX: -0.62, headRotX: -0.64, lUpperLegX: -0.64, lUpperLegZ: 0.2, lLowerLegX: 1.08, lFootX: -0.48, rUpperLegX: -0.64, rUpperLegZ: -0.2, rLowerLegX: 1.08, rFootX: -0.48, lUpperArmX: -0.82, lUpperArmY: -0.18, lUpperArmZ: 0.96, lLowerArmX: -0.46, lHandX: -0.3, lFingerCurl: 0.22, lFingerSpread: 0.58, rUpperArmX: -0.82, rUpperArmY: 0.18, rUpperArmZ: -0.96, rLowerArmX: -0.46, rHandX: -0.3, rFingerCurl: 0.22, rFingerSpread: 0.58 } },
  { time: 0.88, pose: { lowerTorsoY: 1.2, lowerTorsoRotX: 0.08, spineLowerX: 0.25, upperTorsoRotX: 0.3, chestRotX: 0.34, neckRotX: -0.38, headRotX: -0.34, lUpperLegX: -0.6, lUpperLegZ: 0.1, lLowerLegX: 1.14, lFootX: -0.52, rUpperLegX: -0.62, rUpperLegZ: -0.1, rLowerLegX: 1.16, rFootX: -0.52, lUpperArmX: -0.92, lUpperArmZ: 0.26, lLowerArmX: -0.62, rUpperArmX: -0.92, rUpperArmZ: -0.26, rLowerArmX: -0.62 } },
];

const FINISHER_KEYS = [
  { time: 0, pose: { rootZ: 0 } },
  { time: 0.18, pose: { rootZ: 0.62, lowerTorsoY: 1.22, lowerTorsoRotX: 0.04, lowerTorsoRotY: 0.1, spineLowerX: 0.2, upperTorsoRotX: 0.24, upperTorsoRotY: -0.08, chestRotX: 0.28, neckRotX: -0.28, headRotX: -0.18, lUpperLegX: -0.72, lLowerLegX: 1.24, rUpperLegX: -0.44, rLowerLegX: 0.96, lUpperArmX: -0.92, lUpperArmZ: 0.22, lLowerArmX: -0.58, rUpperArmX: -0.92, rUpperArmZ: -0.22, rLowerArmX: -0.58 } },
  { time: 0.3, pose: { rootZ: 0.78, lowerTorsoY: 1.04, lowerTorsoRotX: 0.22, lowerTorsoRotY: 0.14, spineLowerX: 0.26, upperTorsoRotX: 0.32, upperTorsoRotY: -0.18, chestRotX: 0.34, neckRotX: -0.34, headRotX: -0.18, headRotY: 0.12, lUpperLegX: -0.88, lUpperLegZ: 0.14, lLowerLegX: 1.44, rUpperLegX: -0.54, rUpperLegZ: -0.14, rLowerLegX: 1.14, lUpperArmX: -1.56, lUpperArmZ: 0.34, lLowerArmX: -0.28, lHandX: -0.24, lFingerSpread: 0.48, rUpperArmX: -0.66, rUpperArmZ: -0.32, rLowerArmX: -0.92 } },
  { time: 0.5, pose: { rootZ: 0.78, lowerTorsoY: 1.26, lowerTorsoRotX: -0.06, lowerTorsoRotY: -0.08, spineLowerX: 0.12, upperTorsoRotX: 0.14, upperTorsoRotY: 0.06, chestRotX: 0.18, neckRotX: -0.42, headRotX: -0.32, lUpperLegX: -0.54, lUpperLegZ: 0.1, lLowerLegX: 1.02, rUpperLegX: -1.08, rUpperLegZ: -0.12, rLowerLegX: 1.58, rFootX: -0.22, lUpperArmX: -2.62, lUpperArmZ: 0.42, lLowerArmX: -1.28, lLowerArmZ: -0.35, lHandX: -0.2, lFingerCurl: 0.35, lFingerSpread: 0.55, rUpperArmX: -2.62, rUpperArmZ: -0.42, rLowerArmX: -1.28, rLowerArmZ: 0.35, rHandX: -0.2, rFingerCurl: 0.35, rFingerSpread: 0.55 } },
  { time: 0.66, pose: { rootZ: 0.86, lowerTorsoY: 0.96, lowerTorsoRotX: 0.28, spineLowerX: 0.36, upperTorsoRotX: 0.44, chestRotX: 0.42, neckRotX: -0.48, headRotX: -0.36, lUpperLegX: -0.88, lUpperLegZ: 0.18, lLowerLegX: 1.5, rUpperLegX: -0.78, rUpperLegZ: -0.18, rLowerLegX: 1.42, lUpperArmX: -1.58, lUpperArmZ: 0.18, lLowerArmX: -0.38, lHandX: -0.35, lFingerCurl: 0.65, rUpperArmX: -1.58, rUpperArmZ: -0.18, rLowerArmX: -0.38, rHandX: -0.35, rFingerCurl: 0.65 } },
  { time: 0.78, pose: { rootZ: 0.7, lowerTorsoY: 1.12, lowerTorsoRotX: 0.1, spineLowerX: 0.2, upperTorsoRotX: 0.22, chestRotX: 0.24, neckRotX: -0.58, headRotX: -0.52, lUpperLegX: -0.74, lLowerLegX: 1.28, rUpperLegX: -0.68, rLowerLegX: 1.24, lUpperArmX: -1.05, lUpperArmZ: 0.46, lLowerArmX: -0.65, rUpperArmX: -1.05, rUpperArmZ: -0.46, rLowerArmX: -0.65 } },
  { time: 0.9, pose: { rootZ: 0.24, lowerTorsoY: 1.2, lUpperLegX: -0.64, lLowerLegX: 1.18, rUpperLegX: -0.48, rLowerLegX: 1.02, lUpperArmX: -0.88, lLowerArmX: -0.52, rUpperArmX: -0.88, rLowerArmX: -0.52 } },
];

const ATTACK_KEYS = [
  { time: 0, pose: { rootZ: 0, lowerTorsoY: 1.2, lUpperLegX: -0.92, lLowerLegX: 1.56, lFootX: -0.34, rUpperLegX: -0.26, rLowerLegX: 0.88, rFootX: -0.58, rUpperArmX: -1.14, rUpperArmZ: -0.16, rLowerArmX: -0.62, lUpperArmX: -0.48, lUpperArmZ: 0.18, lLowerArmX: -0.48 } },
  { time: 0.18, pose: { rootZ: -0.06, lowerTorsoY: 1.08, lowerTorsoRotX: 0.08, lowerTorsoRotY: -0.1, lowerTorsoRotZ: 0.04, spineLowerX: 0.18, spineLowerY: -0.08, upperTorsoRotX: 0.22, upperTorsoRotY: -0.18, upperTorsoRotZ: 0.06, chestRotX: 0.24, chestRotY: -0.1, neckRotX: -0.32, headRotX: -0.26, headRotY: 0.28, lUpperLegX: -0.78, lLowerLegX: 1.44, lFootX: -0.64, rUpperLegX: -0.72, rLowerLegX: 1.42, rFootX: -0.68, rUpperArmX: -1.12, rUpperArmY: 0.15, rUpperArmZ: -0.78, rLowerArmX: -1.56, rHandX: 0.28, rFingerCurl: 0.68, lUpperArmX: -1.18, lUpperArmZ: 0.28, lLowerArmX: -0.88, lHandX: 0.12 } },
  { time: 0.38, pose: { rootZ: 0.4, lowerTorsoY: 1.15, lowerTorsoRotX: 0.16, lowerTorsoRotY: 0.08, lowerTorsoRotZ: -0.04, spineLowerX: 0.26, spineLowerY: 0.06, upperTorsoRotX: 0.34, upperTorsoRotY: 0.12, upperTorsoRotZ: -0.06, chestRotX: 0.34, chestRotY: 0.06, neckRotX: -0.54, headRotX: -0.44, headRotY: -0.18, lUpperLegX: -0.92, lLowerLegX: 1.32, lFootX: -0.4, rUpperLegX: -0.22, rLowerLegX: 0.86, rFootX: -0.58, rUpperArmX: -1.96, rUpperArmY: -0.1, rUpperArmZ: 0.14, rLowerArmX: -0.28, rHandX: -0.42, rHandZ: 0.22, rFingerCurl: 0.18, rFingerSpread: 0.68, lUpperArmX: -0.18, lUpperArmZ: 0.32, lLowerArmX: -0.96, lHandX: 0.24 } },
  { time: 0.53, pose: { rootZ: 0.54, lowerTorsoY: 1.1, lowerTorsoRotX: 0.22, lowerTorsoRotY: 0.12, lowerTorsoRotZ: -0.05, spineLowerX: 0.3, spineLowerY: 0.08, upperTorsoRotX: 0.38, upperTorsoRotY: 0.14, upperTorsoRotZ: -0.08, chestRotX: 0.36, chestRotY: 0.08, neckRotX: -0.6, headRotX: -0.5, headRotY: -0.24, lUpperLegX: -0.98, lLowerLegX: 1.48, lFootX: -0.48, rUpperLegX: -0.16, rLowerLegX: 0.84, rFootX: -0.6, rUpperArmX: -1.04, rUpperArmY: -0.12, rUpperArmZ: 0.28, rLowerArmX: -0.48, rHandX: -0.22, rFingerCurl: 0.24, rFingerSpread: 0.45, lUpperArmX: 0.24, lUpperArmZ: 0.32, lLowerArmX: -1.02, lHandX: 0.3 } },
  { time: 0.76, pose: { rootZ: 0.1, lowerTorsoY: 1.14, lowerTorsoRotX: 0.1, lowerTorsoRotY: 0.06, spineLowerX: 0.27, upperTorsoRotX: 0.34, upperTorsoRotY: 0.04, chestRotX: 0.36, neckRotX: -0.42, headRotX: -0.36, headRotY: -0.04, lUpperLegX: -0.78, lLowerLegX: 1.38, lFootX: -0.52, rUpperLegX: -0.46, rLowerLegX: 1.1, rFootX: -0.58, rUpperArmX: -0.98, rUpperArmZ: -0.02, rLowerArmX: -0.66, rHandX: 0.14, lUpperArmX: -0.64, lUpperArmZ: 0.2, lLowerArmX: -0.66 } },
  { time: 1, pose: { rootZ: 0, lowerTorsoY: 1.2, lowerTorsoRotX: 0.09, lowerTorsoRotY: 0.16, lowerTorsoRotZ: 0.05, spineLowerX: 0.27, spineLowerY: -0.07, upperTorsoRotX: 0.33, upperTorsoRotY: -0.14, upperTorsoRotZ: -0.03, chestRotX: 0.35, chestRotY: -0.08, neckRotX: -0.39, headRotX: -0.34, headRotY: 0.09, headRotZ: -0.04, lUpperLegX: -0.92, lLowerLegX: 1.56, lFootX: -0.34, rUpperLegX: -0.26, rLowerLegX: 0.88, rFootX: -0.58, rUpperArmX: -1.14, rUpperArmZ: -0.16, rLowerArmX: -0.62, rHandX: 0.06, rFingerCurl: 0.44, lUpperArmX: -0.48, lUpperArmZ: 0.18, lLowerArmX: -0.48, lHandX: 0.34, lFingerCurl: 0.32 } },
];

const _cordTop = new THREE.Vector3();
const _cordBottom = new THREE.Vector3();
const _cordMid = new THREE.Vector3();
const _cordDelta = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _cordQuat = new THREE.Quaternion();
const _leftFootWorld = new THREE.Vector3();
const _rightFootWorld = new THREE.Vector3();
const _scratchAttackPose = { ...DEFAULT_POSE };
const _scratchWalkPose = { ...DEFAULT_POSE };

function evalBodyPose(anim, phase, totalElapsed, out) {
  Object.assign(out, DEFAULT_POSE);
  switch (anim) {
    case 'idle': {
      const b0 = Math.sin(phase * Math.PI * 2);
      const b1 = Math.sin(phase * Math.PI * 2 - 0.5);
      const b2 = Math.sin(phase * Math.PI * 2 - 1);
      const b3 = Math.sin(phase * Math.PI * 2 - 1.5);
      const sway = Math.sin(phase * Math.PI * 2);
      const twitch = Math.pow(Math.max(0, Math.sin(phase * Math.PI * 5)), 14) * 0.055;
      out.lowerTorsoY = 1.22 + b0 * 0.02;
      out.lowerTorsoX = sway * 0.022;
      out.lowerTorsoRotX = 0.07 + b0 * 0.025;
      out.lowerTorsoRotY = sway * 0.05;
      out.lowerTorsoRotZ = Math.cos(phase * Math.PI * 2) * 0.022;
      out.spineLowerX = 0.25 + b1 * 0.045;
      out.spineLowerY = -sway * 0.025;
      out.upperTorsoRotX = 0.3 + b2 * 0.055;
      out.upperTorsoRotY = -sway * 0.04;
      out.upperTorsoRotZ = Math.cos(phase * Math.PI * 2 - 0.5) * 0.025;
      out.chestRotX = 0.34 + b2 * 0.06;
      out.neckRotX = -0.36 - b3 * 0.055;
      out.headRotX = -0.32 - b3 * 0.05 + twitch * 0.4;
      out.headRotY = 0.08 + Math.sin(phase * Math.PI * 2 - 0.9) * 0.08;
      out.headRotZ = -0.14 + twitch;
      out.rUpperLegX = -0.64 - b0 * 0.045;
      out.rLowerLegX = 1.18 + b0 * 0.09;
      out.rFootX = -0.54 - b0 * 0.045;
      out.lUpperLegX = -0.46 + b0 * 0.04;
      out.lLowerLegX = 1 - b0 * 0.08;
      out.lFootX = -0.54 + b0 * 0.04;
      out.lUpperArmX = -0.84 - b1 * 0.065;
      out.lUpperArmZ = 0.15 + b2 * 0.035;
      out.lLowerArmX = -0.48 - b2 * 0.14;
      out.lHandX = 0.18 + b3 * 0.14;
      out.lFingerCurl = 0.34 + b3 * 0.1;
      out.rUpperArmX = -0.78 - b1 * 0.07;
      out.rUpperArmZ = -0.14 - b2 * 0.035;
      out.rLowerArmX = -0.52 - b2 * 0.15;
      out.rHandX = 0.2 + b3 * 0.14;
      out.rFingerCurl = 0.38 + b3 * 0.1;
      break;
    }
    case 'walk':
      sampleLoopClip(WALK_KEYS, DEFAULT_POSE, phase, out);
      break;
    case 'lunge':
      sampleLoopClip(LUNGE_KEYS, DEFAULT_POSE, phase, out);
      break;
    case 'attack': {
      const st = getAttackSubTimers(phase);
      const r = clamp01(st.sec / 0.85);
      sampleOnceClip(ATTACK_KEYS, DEFAULT_POSE, r, _scratchAttackPose);
      sampleLoopClip(WALK_KEYS, DEFAULT_POSE, st.walkPhase, _scratchWalkPose);
      const w = st.walkWeight;
      const keys = Object.keys(out);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        out[k] = w <= 0 ? _scratchAttackPose[k] : lerp(_scratchAttackPose[k], _scratchWalkPose[k], w);
      }
      break;
    }
    case 'roar': {
      sampleLoopClip(ROAR_KEYS, DEFAULT_POSE, phase, out);
      const shake1 = smoothstep(0.05, 0.14, phase) * (1 - smoothstep(0.24, 0.32, phase));
      const shake2 = smoothstep(0.26, 0.36, phase) * (1 - smoothstep(0.72, 0.86, phase));
      const jx = (shake1 * 0.55 + shake2) * Math.sin(totalElapsed * 44) * 0.032;
      const jy = (shake1 * 0.55 + shake2) * Math.cos(totalElapsed * 33) * 0.028;
      out.upperTorsoRotZ += jy * 0.6;
      out.chestRotX += jx * 0.4;
      out.headRotX += jx;
      out.headRotY += jy * 1.4;
      out.lUpperArmX += jx * 0.7;
      out.rUpperArmX -= jx * 0.7;
      break;
    }
    case 'finisher': {
      sampleLoopClip(FINISHER_KEYS, DEFAULT_POSE, phase, out);
      const slam = smoothstep(0.56, 0.68, phase) * (1 - smoothstep(0.78, 0.86, phase));
      out.headRotX += slam * Math.sin(totalElapsed * 38) * 0.035;
      out.upperTorsoRotZ += slam * Math.cos(totalElapsed * 30) * 0.025;
      break;
    }
    case 'stunned': {
      const sway = Math.sin(totalElapsed * 5.8);
      const shudder = Math.sin(totalElapsed * 29) * 0.045;
      out.lowerTorsoY = 1.12 + Math.abs(sway) * 0.04;
      out.lowerTorsoRotX = 0.22;
      out.lowerTorsoRotY = sway * 0.16;
      out.lowerTorsoRotZ = sway * 0.06;
      out.spineLowerX = 0.34;
      out.upperTorsoRotX = 0.42;
      out.chestRotX = 0.46;
      out.neckRotX = -0.18;
      out.headRotX = -0.12 + Math.sin(totalElapsed * 14) * 0.08;
      out.headRotY = Math.sin(totalElapsed * 11) * 0.28 + shudder;
      out.headRotZ = Math.cos(totalElapsed * 13) * 0.18;
      out.lUpperArmX = -2.05;
      out.lUpperArmY = -0.18;
      out.lUpperArmZ = 0.22;
      out.lLowerArmX = -1.78 + shudder;
      out.lLowerArmZ = -0.68;
      out.lHandX = -0.25;
      out.lFingerCurl = 0.72;
      out.rUpperArmX = -2.05;
      out.rUpperArmY = 0.18;
      out.rUpperArmZ = -0.22;
      out.rLowerArmX = -1.78 - shudder;
      out.rLowerArmZ = 0.68;
      out.rHandX = -0.25;
      out.rFingerCurl = 0.72;
      out.lUpperLegX = -0.78;
      out.lUpperLegZ = 0.14;
      out.lLowerLegX = 1.38;
      out.lFootX = -0.56;
      out.rUpperLegX = -0.66;
      out.rUpperLegZ = -0.14;
      out.rLowerLegX = 1.24;
      out.rFootX = -0.56;
      break;
    }
    default:
      break;
  }
}

function applyArmPose(arm, shX, shY, shZ, elX, elZ, wrX, wrZ, curl, spread) {
  arm.shoulder.rotation.set(shX, shY, shZ);
  arm.elbow.rotation.set(elX, 0, elZ);
  arm.wrist.rotation.set(wrX, 0, wrZ);
  const side = arm.side;
  for (let i = 0; i < arm.fingers.length; i++) {
    const f = arm.fingers[i];
    const splay = (i - 2) * spread * 0.22 * side;
    const baseCurl = i === 0 ? -curl * 0.45 : -curl * 0.72;
    f.base.rotation.x = baseCurl;
    if (i > 0) {
      f.base.rotation.z = side * ((i - 2) * 0.16) + splay;
    }
    f.mid.rotation.x = -0.26 - curl * 0.85;
    f.tip.rotation.x = -0.22 - curl * 0.45;
  }
}

function applyLegPose(leg, hipX, hipZ, kneeX, ankleX, ankleZ) {
  leg.hip.rotation.set(hipX, 0, hipZ);
  leg.knee.rotation.set(kneeX, 0, 0);
  leg.ankle.rotation.set(ankleX, 0, ankleZ);
}

class ScreamerAnimator {
  constructor(rig, onFootstep = null) {
    this.rig = rig;
    this.onFootstep = onFootstep;
    this.currentPose = { ...DEFAULT_POSE };
    this.fromPose = { ...DEFAULT_POSE };
    this.targetPose = { ...DEFAULT_POSE };
    this.currentFace = {
      jawOpen: 0.24,
      jawStretch: 0.28,
      browFurrow: 0.22,
      upperLipSnarl: 0.15,
      cheekTension: 0.35,
      asymmetry: 0,
      tremor: 0.02,
    };
    this.animTime = 0;
    this.totalElapsed = 0;
    this.lastAnim = 'idle';
    this.lastPhase = 0;
    this.blendProgress = 1;
    this.blendDuration = 0.22;
    this.smoothedGroundY = 0;
    this.update(0, 'idle', 'auto', 1, true);
  }

  update(dt, anim = 'idle', expr = 'auto', speed = 1, paused = false) {
    const step = Math.min(dt, 0.15);
    if (anim !== this.lastAnim) {
      Object.assign(this.fromPose, this.currentPose);
      this.blendProgress = 0;
      this.animTime = 0;
      this.lastPhase = 0;
      this.lastAnim = anim;
    }
    const dur = CLIP_DURATIONS[anim] || 1.5;
    const prevPhase = ((this.animTime % dur) / dur + 1) % 1;
    if (!paused) {
      this.animTime += step * speed;
      this.totalElapsed += step * speed;
      if (this.blendProgress < 1) {
        this.blendProgress = Math.min(1, this.blendProgress + step / this.blendDuration);
      }
    }
    const phase = ((this.animTime % dur) / dur + 1) % 1;

    if (!paused && this.onFootstep && (anim === 'walk' || anim === 'lunge')) {
      const crossedZero = phase < prevPhase;
      const crossedHalf = prevPhase < 0.5 && phase >= 0.5;
      if (crossedZero || crossedHalf) {
        this.onFootstep(anim === 'lunge');
      }
    }
    this.lastPhase = phase;

    evalBodyPose(anim, phase, this.totalElapsed, this.targetPose);
    const blend = step === 0 ? 1 : smoothstep(0, 1, this.blendProgress);
    const propNames = Object.keys(this.currentPose);
    for (let i = 0; i < propNames.length; i++) {
      const k = propNames[i];
      this.currentPose[k] = blend >= 1 ? this.targetPose[k] : lerp(this.fromPose[k], this.targetPose[k], blend);
    }

    const p = this.currentPose;
    const rig = this.rig;
    const r15 = rig.r15;

    rig.root.position.set(0, 0, p.rootZ);
    r15.LowerTorso.position.set(p.lowerTorsoX, p.lowerTorsoY, -0.14);
    r15.LowerTorso.rotation.set(p.lowerTorsoRotX, p.lowerTorsoRotY, p.lowerTorsoRotZ);
    rig.spineLower.rotation.set(p.spineLowerX, p.spineLowerY, p.spineLowerZ);
    r15.UpperTorso.rotation.set(p.upperTorsoRotX, p.upperTorsoRotY, p.upperTorsoRotZ);
    rig.chest.rotation.set(p.chestRotX, p.chestRotY, p.chestRotZ);
    rig.neck.rotation.set(p.neckRotX, p.neckRotY, 0);
    r15.Head.rotation.set(p.headRotX, p.headRotY, p.headRotZ);

    applyArmPose(
      rig.leftArm,
      p.lUpperArmX, p.lUpperArmY, p.lUpperArmZ,
      p.lLowerArmX, p.lLowerArmZ,
      p.lHandX, p.lHandZ,
      p.lFingerCurl, p.lFingerSpread
    );
    applyArmPose(
      rig.rightArm,
      p.rUpperArmX, p.rUpperArmY, p.rUpperArmZ,
      p.rLowerArmX, p.rLowerArmZ,
      p.rHandX, p.rHandZ,
      p.rFingerCurl, p.rFingerSpread
    );
    applyLegPose(rig.leftLeg, p.lUpperLegX, p.lUpperLegZ, p.lLowerLegX, p.lFootX, p.lFootZ);
    applyLegPose(rig.rightLeg, p.rUpperLegX, p.rUpperLegZ, p.rLowerLegX, p.rFootX, p.rFootZ);

    const targetFace = evalFaceState(expr, anim, phase, this.totalElapsed);
    const fRate = step === 0 ? 100 : 14;
    const fStep = step || 0.016;
    this.currentFace.jawOpen = expApproach(this.currentFace.jawOpen, targetFace.jawOpen, fRate, fStep);
    this.currentFace.jawStretch = expApproach(this.currentFace.jawStretch, targetFace.jawStretch, fRate, fStep);
    this.currentFace.browFurrow = expApproach(this.currentFace.browFurrow, targetFace.browFurrow, fRate, fStep);
    this.currentFace.upperLipSnarl = expApproach(this.currentFace.upperLipSnarl, targetFace.upperLipSnarl, fRate, fStep);
    this.currentFace.cheekTension = expApproach(this.currentFace.cheekTension, targetFace.cheekTension, fRate, fStep);
    this.currentFace.asymmetry = expApproach(this.currentFace.asymmetry, targetFace.asymmetry, fRate, fStep);
    this.currentFace.tremor = expApproach(this.currentFace.tremor, targetFace.tremor, fRate, fStep);

    const f = this.currentFace;
    const jitter = f.tremor * Math.sin(this.totalElapsed * 46) * 0.022;
    if (rig.skullMesh.morphTargetInfluences) {
      rig.skullMesh.morphTargetInfluences[0] = clamp01(f.browFurrow);
      rig.skullMesh.morphTargetInfluences[1] = clamp01(f.upperLipSnarl + jitter * 2);
      rig.skullMesh.morphTargetInfluences[2] = clamp01(f.cheekTension);
      rig.skullMesh.morphTargetInfluences[3] = f.asymmetry;
    }
    rig.jaw.rotation.x = 0.04 + f.jawOpen * 0.52 + jitter;
    rig.jaw.rotation.z = f.asymmetry * 0.06;
    rig.jaw.position.set(0, -0.012 - f.jawStretch * 0.058, 0.006);

    this.updateCheekCord(rig.leftCheekCord, -1, f.jawOpen, f.jawStretch);
    this.updateCheekCord(rig.rightCheekCord, 1, f.jawOpen, f.jawStretch);

    rig.root.updateMatrixWorld(true);
    rig.leftLeg.foot.getWorldPosition(_leftFootWorld);
    rig.rightLeg.foot.getWorldPosition(_rightFootWorld);
    const entityY = rig.entityGroup ? rig.entityGroup.position.y : 0;
    const footMinLocalY = Math.min(_leftFootWorld.y, _rightFootWorld.y) - entityY;
    const liftOffset = 0.115 - footMinLocalY;
    const clampedLift = Math.max(anim === 'lunge' ? -0.04 : -0.18, Math.min(0.28, liftOffset));
    this.smoothedGroundY = step === 0 ? clampedLift : expApproach(this.smoothedGroundY, clampedLift, 24, step);
    rig.root.position.y = Math.max(this.smoothedGroundY, liftOffset - 0.005);
  }

  updateCheekCord(mesh, side, jawOpen, jawStretch) {
    _cordTop.set(side * 0.056, 0.018, 0.052);
    const angle = 0.04 + jawOpen * 0.52;
    const oy = -0.105;
    const oz = 0.058;
    const ry = oy * Math.cos(angle) - oz * Math.sin(angle);
    const rz = oy * Math.sin(angle) + oz * Math.cos(angle);
    _cordBottom.set(side * 0.046, -0.012 - jawStretch * 0.058 + ry, 0.006 + rz);
    _cordMid.addVectors(_cordTop, _cordBottom).multiplyScalar(0.5);
    _cordDelta.subVectors(_cordBottom, _cordTop);
    const len = _cordDelta.length();
    if (len > 0.001) {
      _cordDelta.divideScalar(len);
      _cordQuat.setFromUnitVectors(_upAxis, _cordDelta);
      mesh.position.copy(_cordMid);
      mesh.quaternion.copy(_cordQuat);
      const thickness = Math.max(0.62, 1 - (jawOpen + jawStretch) * 0.18);
      mesh.scale.set(thickness, len, thickness);
    }
  }
}

function buildSculptedSegment(length, rTop, rMid, rBot, fluteFreq, fluteAmp, segRad = 14, segH = 10) {
  const geo = new THREE.CylinderGeometry(1, 1, length, segRad, segH, false);
  geo.translate(0, -length * 0.5, 0);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.min(1, Math.max(0, -y / length));
    const angle = Math.atan2(z, x);
    let rBase;
    if (t < 0.5) {
      const k = t / 0.5;
      const s = k * k * (3 - 2 * k);
      rBase = rTop * (1 - s) + rMid * s;
    } else {
      const k = (t - 0.5) / 0.5;
      const s = k * k * (3 - 2 * k);
      rBase = rMid * (1 - s) + rBot * s;
    }
    const flare = Math.sin(t * Math.PI);
    const joint = Math.exp(-Math.pow(t * 7.5, 2)) * 0.18 + Math.exp(-Math.pow((1 - t) * 7.5, 2)) * 0.2;
    const flute = Math.cos(angle * fluteFreq + t * 0.65);
    const rad = (rBase * (1 + joint) + flute * fluteAmp * (0.45 + 0.55 * flare)) * Math.pow(Math.max(0.08, flare), 0.18);
    const d = Math.hypot(x, z);
    let nx = x;
    let nz = z;
    if (d > 1e-4) {
      nx = (x / d) * rad;
      nz = (z / d) * rad * 0.9;
    }
    pos.setXYZ(i, nx, y, nz);
    const shade = 1 - (Math.max(0, -flute) * 0.35 + (1 - flare) * 0.12) * 0.38;
    col[i * 3] = shade;
    col[i * 3 + 1] = shade * 0.96;
    col[i * 3 + 2] = shade * 0.93;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildSkullGeometry() {
  const geo = new THREE.SphereGeometry(1, 36, 28);
  const pos = geo.attributes.position;
  const n = pos.count;
  const basePos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const mBrow = new Float32Array(n * 3);
  const mSnarl = new Float32Array(n * 3);
  const mCheek = new Float32Array(n * 3);
  const mAsym = new Float32Array(n * 3);

  for (let i = 0; i < n; i++) {
    const sx = pos.getX(i);
    const sy = pos.getY(i);
    const sz = pos.getZ(i);
    let x = sx * 0.098;
    let y = sy * 0.165 + 0.075;
    let z = sz * 0.118;

    if (sy < 0.2 && sz > 0) {
      const k = Math.max(0, 0.2 - sy);
      x *= 1 - k * 0.18;
    }
    if (sy > 0.22 && sz > 0.05) {
      const k = Math.sin(Math.min(1, (sy - 0.22) / 0.78) * Math.PI);
      z += k * 0.022;
      y += k * 0.015;
    }

    const eyeL = Math.hypot((x + 0.041) / 0.027, (y - 0.058) / 0.029);
    const eyeR = Math.hypot((x - 0.041) / 0.027, (y - 0.058) / 0.029);
    const eyeMin = Math.min(eyeL, eyeR);
    let eyePit = 0;
    if (sz > 0.15 && eyeMin < 1.25) {
      eyePit = Math.pow(Math.max(0, 1 - eyeMin / 1.25), 1.6);
      z -= eyePit * 0.058;
      y -= eyePit * 0.006;
    }

    const brow =
      Math.exp(-Math.pow((y - 0.092) / 0.02, 2)) *
      Math.max(0, sz) *
      Math.exp(-Math.pow((Math.abs(x) - 0.036) / 0.042, 2));
    z += brow * 0.022;

    const nasal = Math.exp(-Math.pow(x / 0.014, 2)) * Math.exp(-Math.pow((y - 0.045) / 0.035, 2)) * Math.max(0, sz);
    z += nasal * 0.012;

    const cheek = Math.exp(-Math.pow((Math.abs(x) - 0.056) / 0.022, 2)) * Math.exp(-Math.pow((y - 0.005) / 0.075, 2)) * Math.max(0, sz);
    z += cheek * 0.022;

    let mawPit = 0;
    if (sz > 0.12 && y < 0.035 && y > -0.09) {
      const k = Math.hypot(Math.abs(x) / 0.041, (y + 0.022) / 0.056);
      if (k < 1.05) {
        mawPit = Math.pow(Math.max(0, 1 - k / 1.05), 1.35);
        z -= mawPit * 0.092;
      }
    }
    if (sz < -0.2 && sy < 0.1) {
      x *= 0.88;
      z += 0.015;
    }

    basePos[i * 3] = x;
    basePos[i * 3 + 1] = y;
    basePos[i * 3 + 2] = z;

    const cavity = Math.min(1, eyePit * 1.15 + mawPit * 1.35);
    const hl = brow * 0.12 + (sy > 0.35 ? 0.08 : 0);
    col[i * 3] = Math.max(0.03, Math.min(1.05, 0.96 - cavity * 0.92 + hl));
    col[i * 3 + 1] = Math.max(0.02, Math.min(1.02, 0.92 - cavity * 0.9 + hl));
    col[i * 3 + 2] = Math.max(0.02, Math.min(1, 0.89 - cavity * 0.88 + hl));

    const b1 = Math.exp(-Math.pow((y - 0.088) / 0.032, 2)) * Math.exp(-Math.pow(x / 0.068, 2)) * Math.max(0, sz);
    const b2 = Math.max(0, 1 - Math.abs(x) / 0.065);
    mBrow[i * 3] = x - Math.sign(x) * b1 * 0.011;
    mBrow[i * 3 + 1] = y - b1 * (0.014 + b2 * 0.012);
    mBrow[i * 3 + 2] = z + b1 * 0.016;

    const s1 = Math.exp(-Math.pow((y - 0.024) / 0.026, 2)) * Math.exp(-Math.pow(x / 0.055, 2)) * Math.max(0, sz);
    mSnarl[i * 3] = x + Math.sign(x) * s1 * 0.008;
    mSnarl[i * 3 + 1] = y + s1 * 0.022;
    mSnarl[i * 3 + 2] = z + s1 * 0.014;

    const c1 = Math.exp(-Math.pow((Math.abs(x) - 0.055) / 0.03, 2)) * Math.exp(-Math.pow((y + 0.01) / 0.065, 2)) * Math.max(0, sz);
    mCheek[i * 3] = x - Math.sign(x) * c1 * 0.011;
    mCheek[i * 3 + 1] = y - c1 * 0.018;
    mCheek[i * 3 + 2] = z - c1 * 0.008;

    const sideSign = x >= 0 ? 1 : -1;
    const a1 = Math.max(0, sz) * Math.exp(-Math.pow((y - 0.04) / 0.08, 2));
    mAsym[i * 3] = x;
    mAsym[i * 3 + 1] = y + sideSign * a1 * 0.015;
    mAsym[i * 3 + 2] = z + sideSign * a1 * 0.006;
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(basePos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.morphAttributes.position = [
    new THREE.Float32BufferAttribute(mBrow, 3),
    new THREE.Float32BufferAttribute(mSnarl, 3),
    new THREE.Float32BufferAttribute(mCheek, 3),
    new THREE.Float32BufferAttribute(mAsym, 3),
  ];
  geo.morphTargetsRelative = false;
  geo.computeVertexNormals();
  return geo;
}

function buildMandibleGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.054, 0.01, -0.015),
    new THREE.Vector3(-0.048, -0.085, 0.035),
    new THREE.Vector3(-0.028, -0.155, 0.082),
    new THREE.Vector3(0, -0.172, 0.095),
    new THREE.Vector3(0.028, -0.155, 0.082),
    new THREE.Vector3(0.048, -0.085, 0.035),
    new THREE.Vector3(0.054, 0.01, -0.015),
  ]);
  const geo = new THREE.TubeGeometry(curve, 24, 0.019, 10, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y < -0.11) pos.setZ(i, z + 0.004);
    pos.setX(i, x * 0.95);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildClawGeometry(length, baseRadius) {
  const geo = new THREE.ConeGeometry(baseRadius, length, 7, 4);
  geo.translate(0, -length * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.min(1, Math.max(0, -y / length));
    pos.setZ(i, z - Math.pow(t, 1.8) * length * 0.34);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildHandRig(side, skinMat, tendonMat, clawMat, disposables) {
  const wristGroup = new THREE.Group();
  const palmGeo = new THREE.BoxGeometry(0.092, 0.145, 0.032, 3, 4, 2);
  palmGeo.translate(0, -0.072, 0);
  const pPos = palmGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    const x = pPos.getX(i);
    const y = pPos.getY(i);
    const z = pPos.getZ(i);
    const t = Math.min(1, Math.max(0, -y / 0.145));
    const widthMul = 0.62 + t * 0.52;
    const ridge = z > 0 ? Math.pow(Math.abs(Math.sin((x / 0.046) * Math.PI * 2.5)), 2) * 0.008 : 0;
    pPos.setXYZ(i, x * widthMul, y, z * (1 - t * 0.2) + ridge);
  }
  palmGeo.computeVertexNormals();
  disposables.push(palmGeo);
  wristGroup.add(new THREE.Mesh(palmGeo, skinMat));

  const defs = [
    { x: side * -0.048, y: -0.058, z: 0.01, len1: 0.088, len2: 0.072, r: 0.011, yaw: side * -0.58, splay: side * -0.35 },
    { x: side * -0.034, y: -0.14, z: 0.004, len1: 0.135, len2: 0.105, r: 0.011, yaw: 0, splay: side * -0.18 },
    { x: 0, y: -0.146, z: 0.006, len1: 0.155, len2: 0.118, r: 0.0115, yaw: 0, splay: 0 },
    { x: side * 0.026, y: -0.142, z: 0.004, len1: 0.142, len2: 0.108, r: 0.0105, yaw: 0, splay: side * 0.15 },
    { x: side * 0.046, y: -0.132, z: 0, len1: 0.112, len2: 0.086, r: 0.0095, yaw: 0, splay: side * 0.32 },
  ];
  const fingers = [];
  const knuckleGeo = new THREE.SphereGeometry(0.012, 6, 6);
  disposables.push(knuckleGeo);

  for (const def of defs) {
    const base = new THREE.Group();
    base.position.set(def.x, def.y, def.z);
    base.rotation.z = def.splay;
    base.rotation.y = def.yaw;
    const k1 = new THREE.Mesh(knuckleGeo, tendonMat);
    k1.scale.setScalar(def.r / 0.011);
    base.add(k1);

    const g1 = buildSculptedSegment(def.len1, def.r, def.r * 0.72, def.r * 0.88, 3, 0.0018, 8, 5);
    disposables.push(g1);
    base.add(new THREE.Mesh(g1, skinMat));

    const mid = new THREE.Group();
    mid.position.set(0, -def.len1, 0);
    mid.rotation.x = -0.32;
    base.add(mid);
    const k2 = new THREE.Mesh(knuckleGeo, tendonMat);
    k2.scale.setScalar((def.r * 0.82) / 0.011);
    mid.add(k2);

    const g2 = buildSculptedSegment(def.len2, def.r * 0.84, def.r * 0.58, def.r * 0.62, 3, 0.0012, 8, 4);
    disposables.push(g2);
    mid.add(new THREE.Mesh(g2, skinMat));

    const tip = new THREE.Group();
    tip.position.set(0, -def.len2, 0);
    tip.rotation.x = -0.25;
    mid.add(tip);
    const gClaw = buildClawGeometry(def.len2 * 0.72, def.r * 0.64);
    disposables.push(gClaw);
    tip.add(new THREE.Mesh(gClaw, clawMat));

    wristGroup.add(base);
    fingers.push({ base, mid, tip });
  }
  return { wristGroup, fingers };
}

function hashNoise2D(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hashNoise2D(xi, yi);
  const b = hashNoise2D(xi + 1, yi);
  const c = hashNoise2D(xi, yi + 1);
  const d = hashNoise2D(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2D(x, y, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

let _sharedTextures = null;

function getSharedScreamerTextures() {
  if (_sharedTextures) return _sharedTextures;

  const size = 256;
  const cAlbedo = document.createElement('canvas');
  cAlbedo.width = size;
  cAlbedo.height = size;
  const ctxA = cAlbedo.getContext('2d');
  const imgA = ctxA.createImageData(size, size);

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const ctxB = cBump.getContext('2d');
  const imgB = ctxB.createImageData(size, size);

  const cRough = document.createElement('canvas');
  cRough.width = size;
  cRough.height = size;
  const ctxR = cRough.getContext('2d');
  const imgR = ctxR.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const idx = (y * size + x) * 4;
      const striation = Math.sin(nx * Math.PI * 26 + fbm2D(nx * 8, ny * 4, 3) * 4.5) * 0.5 + 0.5;
      const fine = fbm2D(nx * 42, ny * 10, 3);
      const blotch = fbm2D(nx * 12 + 3.1, ny * 12 + 7.4, 4);
      const vein = Math.pow(1 - Math.abs(fbm2D(nx * 16 + 11.3, ny * 16 + 2.7, 3) * 2 - 1), 5);
      const val = Math.min(1, Math.max(0, striation * 0.42 + fine * 0.36 + blotch * 0.22));
      const r = 132 + val * 82 - vein * 34;
      const g = 114 + val * 82 - vein * 42;
      const b = 104 + val * 78 - vein * 38;
      imgA.data[idx] = Math.min(255, Math.max(0, Math.round(r)));
      imgA.data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      imgA.data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      imgA.data[idx + 3] = 255;

      const bv = Math.round(val * 255);
      imgB.data[idx] = bv;
      imgB.data[idx + 1] = bv;
      imgB.data[idx + 2] = bv;
      imgB.data[idx + 3] = 255;

      const rv = Math.round(Math.min(1, Math.max(0.2, 0.86 - val * 0.36 - vein * 0.08)) * 255);
      imgR.data[idx] = rv;
      imgR.data[idx + 1] = rv;
      imgR.data[idx + 2] = rv;
      imgR.data[idx + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  const skinAlbedo = new THREE.CanvasTexture(cAlbedo);
  skinAlbedo.colorSpace = THREE.SRGBColorSpace;
  skinAlbedo.wrapS = THREE.RepeatWrapping;
  skinAlbedo.wrapT = THREE.RepeatWrapping;

  const skinBump = new THREE.CanvasTexture(cBump);
  skinBump.wrapS = THREE.RepeatWrapping;
  skinBump.wrapT = THREE.RepeatWrapping;

  const skinRoughness = new THREE.CanvasTexture(cRough);
  skinRoughness.wrapS = THREE.RepeatWrapping;
  skinRoughness.wrapT = THREE.RepeatWrapping;

  const cShadow = document.createElement('canvas');
  cShadow.width = 128;
  cShadow.height = 128;
  const ctxS = cShadow.getContext('2d');
  const grad = ctxS.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.82)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctxS.fillStyle = grad;
  ctxS.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(cShadow);

  _sharedTextures = { skinAlbedo, skinBump, skinRoughness, contactShadow };
  return _sharedTextures;
}

function buildScreamerRig(entityGroup) {
  const tex = getSharedScreamerTextures();
  const disposables = [];

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd9cfbf,
    map: tex.skinAlbedo,
    bumpMap: tex.skinBump,
    bumpScale: 0.022,
    roughnessMap: tex.skinRoughness,
    roughness: 0.72,
    metalness: 0.03,
    vertexColors: false,
  });
  const skullMat = new THREE.MeshStandardMaterial({
    color: 0xe6ddd0,
    map: tex.skinAlbedo,
    bumpMap: tex.skinBump,
    bumpScale: 0.02,
    roughnessMap: tex.skinRoughness,
    roughness: 0.66,
    metalness: 0.03,
    vertexColors: true,
  });
  const tendonMat = new THREE.MeshStandardMaterial({
    color: 0x9b8278,
    map: tex.skinAlbedo,
    bumpMap: tex.skinBump,
    bumpScale: 0.028,
    roughness: 0.56,
    metalness: 0.04,
  });
  const clawMat = new THREE.MeshStandardMaterial({ color: 0x241b19, roughness: 0.34, metalness: 0.12 });
  const mawInnerMat = new THREE.MeshStandardMaterial({
    color: 0x030101,
    roughness: 0.98,
    metalness: 0,
    envMapIntensity: 0.04,
    side: THREE.DoubleSide,
  });
  const teethMat = new THREE.MeshStandardMaterial({ color: 0xd4c8b2, roughness: 0.26, metalness: 0.06 });
  disposables.push(skinMat, skullMat, tendonMat, clawMat, mawInnerMat, teethMat);

  const root = new THREE.Group();
  root.name = 'ScreamerRoot';

  const shadowPlane = new THREE.PlaneGeometry(1.9, 2.2);
  shadowPlane.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: tex.contactShadow,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  disposables.push(shadowPlane, shadowMat);
  const shadowMesh = new THREE.Mesh(shadowPlane, shadowMat);
  shadowMesh.position.set(0, 0.015, 0.1);
  root.add(shadowMesh);

  const LowerTorso = new THREE.Group();
  LowerTorso.name = 'LowerTorso';
  LowerTorso.position.set(0, 1.15, -0.14);
  root.add(LowerTorso);

  const pelvisGeo = buildSculptedSegment(0.24, 0.14, 0.115, 0.13, 6, 0.012, 14, 8);
  pelvisGeo.translate(0, 0.12, 0);
  disposables.push(pelvisGeo);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, skinMat);
  pelvisMesh.scale.set(1.18, 1, 0.88);
  LowerTorso.add(pelvisMesh);

  const hipBallGeo = new THREE.SphereGeometry(0.056, 8, 8);
  disposables.push(hipBallGeo);
  for (const s of [-1, 1]) {
    const hb = new THREE.Mesh(hipBallGeo, skinMat);
    hb.position.set(s * 0.115, 0.06, -0.02);
    hb.scale.set(0.62, 1.35, 1.05);
    hb.rotation.z = s * -0.32;
    LowerTorso.add(hb);
  }

  const spineLower = new THREE.Group();
  spineLower.position.set(0, 0.1, -0.02);
  spineLower.rotation.x = 0.24;
  LowerTorso.add(spineLower);

  const spLGeo = buildSculptedSegment(0.32, 0.105, 0.088, 0.11, 8, 0.011, 14, 8);
  spLGeo.translate(0, 0.32, 0);
  disposables.push(spLGeo);
  const spLMesh = new THREE.Mesh(spLGeo, tendonMat);
  spLMesh.scale.set(1.05, 1, 0.85);
  spineLower.add(spLMesh);

  const UpperTorso = new THREE.Group();
  UpperTorso.name = 'UpperTorso';
  UpperTorso.position.set(0, 0.29, 0.01);
  UpperTorso.rotation.x = 0.28;
  spineLower.add(UpperTorso);

  const spMGeo = buildSculptedSegment(0.32, 0.145, 0.125, 0.095, 8, 0.012, 16, 8);
  spMGeo.translate(0, 0.32, 0);
  disposables.push(spMGeo);
  const spMMesh = new THREE.Mesh(spMGeo, skinMat);
  spMMesh.scale.set(1.22, 1, 0.9);
  UpperTorso.add(spMMesh);

  const chest = new THREE.Group();
  chest.position.set(0, 0.29, 0.01);
  chest.rotation.x = 0.32;
  UpperTorso.add(chest);

  const chestGeo = buildSculptedSegment(0.32, 0.145, 0.15, 0.115, 8, 0.012, 16, 10);
  chestGeo.translate(0, 0.28, 0);
  disposables.push(chestGeo);
  const chestMesh = new THREE.Mesh(chestGeo, tendonMat);
  chestMesh.scale.set(1.16, 1, 0.82);
  chest.add(chestMesh);

  const humpGeo = new THREE.SphereGeometry(0.145, 12, 10);
  disposables.push(humpGeo);
  const hump = new THREE.Mesh(humpGeo, skinMat);
  hump.position.set(0, 0.21, -0.095);
  hump.scale.set(1.15, 1.05, 0.85);
  chest.add(hump);

  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const y = 0.23 - t * 0.24;
    const rx = 0.178 - Math.abs(t - 0.35) * 0.075;
    const rz = 0.145 - Math.abs(t - 0.35) * 0.055;
    const rad = 0.0135 - t * 0.002;
    for (const s of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.025, y + 0.02, -0.115),
        new THREE.Vector3(s * rx, y - 0.01, -0.02),
        new THREE.Vector3(s * rx * 0.88, y - 0.038, 0.088),
        new THREE.Vector3(s * (0.028 + t * 0.02), y - 0.048, rz),
      ]);
      const ribGeo = new THREE.TubeGeometry(curve, 12, rad, 6, false);
      disposables.push(ribGeo);
      const rib = new THREE.Mesh(ribGeo, skinMat);
      if (i < 4) {
        chest.add(rib);
      } else {
        rib.position.y += 0.26;
        UpperTorso.add(rib);
      }
    }
  }

  for (const s of [-1, 1]) {
    const clavCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.025, 0.28, 0.085),
      new THREE.Vector3(s * 0.13, 0.305, 0.06),
      new THREE.Vector3(s * 0.23, 0.285, -0.01),
    ]);
    const clavGeo = new THREE.TubeGeometry(clavCurve, 10, 0.017, 6, false);
    disposables.push(clavGeo);
    chest.add(new THREE.Mesh(clavGeo, skinMat));
  }

  const spineSpikeGeo = new THREE.ConeGeometry(0.015, 0.052, 5);
  spineSpikeGeo.rotateX(-Math.PI * 0.56);
  disposables.push(spineSpikeGeo);
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Mesh(spineSpikeGeo, tendonMat);
    sp.position.set(0, 0.29 - i * 0.062, -0.155 - Math.sin(i * 0.55) * 0.025);
    sp.rotation.x = -0.3 + i * 0.12;
    sp.scale.setScalar(0.85 + Math.sin(i * 0.8) * 0.25);
    chest.add(sp);
  }
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(spineSpikeGeo, tendonMat);
    sp.position.set(0, 0.26 - i * 0.068, -0.125);
    sp.scale.setScalar(0.72);
    UpperTorso.add(sp);
  }

  const neck = new THREE.Group();
  neck.position.set(0, 0.3, 0.02);
  neck.rotation.x = -0.35;
  chest.add(neck);

  const neckGeo = buildSculptedSegment(0.21, 0.072, 0.066, 0.088, 6, 0.01, 12, 8);
  neckGeo.translate(0, 0.21, 0);
  disposables.push(neckGeo);
  neck.add(new THREE.Mesh(neckGeo, tendonMat));

  for (const s of [-1, 1]) {
    const nCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.052, 0.19, -0.02),
      new THREE.Vector3(s * 0.045, 0.1, 0.045),
      new THREE.Vector3(s * 0.018, 0, 0.078),
    ]);
    const nGeo = new THREE.TubeGeometry(nCurve, 10, 0.014, 6, false);
    disposables.push(nGeo);
    neck.add(new THREE.Mesh(nGeo, skinMat));
  }

  const Head = new THREE.Group();
  Head.name = 'Head';
  Head.position.set(0, 0.19, 0.035);
  Head.rotation.x = -0.32;
  neck.add(Head);

  const skullGeo = buildSkullGeometry();
  disposables.push(skullGeo);
  const skullMesh = new THREE.Mesh(skullGeo, skullMat);
  Head.add(skullMesh);

  // Glowing Red Eye Orbs (active during 25s post-stun flashlight immunity)
  const immunityEyeGeo = new THREE.SphereGeometry(0.0155, 10, 8);
  const immunityEyeHaloGeo = new THREE.SphereGeometry(0.024, 10, 8);
  const immunityEyeMat = new THREE.MeshBasicMaterial({
    color: 0xff2626,
    transparent: true,
    opacity: 0.96,
  });
  const immunityEyeHaloMat = new THREE.MeshBasicMaterial({
    color: 0xff0000,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  disposables.push(immunityEyeGeo, immunityEyeHaloGeo, immunityEyeMat, immunityEyeHaloMat);
  const immunityEyesGroup = new THREE.Group();
  immunityEyesGroup.visible = false;
  for (const s of [-1, 1]) {
    const core = new THREE.Mesh(immunityEyeGeo, immunityEyeMat);
    core.position.set(s * 0.041, 0.056, 0.062);
    const halo = new THREE.Mesh(immunityEyeHaloGeo, immunityEyeHaloMat);
    halo.position.copy(core.position);
    immunityEyesGroup.add(core, halo);
  }
  Head.add(immunityEyesGroup);

  const upperMawGeo = new THREE.SphereGeometry(0.068, 12, 10);
  disposables.push(upperMawGeo);
  const upperMaw = new THREE.Mesh(upperMawGeo, mawInnerMat);
  upperMaw.position.set(0, -0.01, 0.025);
  upperMaw.scale.set(0.62, 1.35, 0.85);
  Head.add(upperMaw);

  const toothGeo = new THREE.ConeGeometry(0.0042, 0.018, 5);
  disposables.push(toothGeo);
  for (let i = -5; i <= 5; i++) {
    const a = (i / 5.5) * 1.15;
    const tMesh = new THREE.Mesh(toothGeo, teethMat);
    tMesh.position.set(Math.sin(a) * 0.033, 0.008, 0.066 + Math.cos(a) * 0.028);
    tMesh.rotation.x = Math.PI - 0.14;
    tMesh.rotation.z = -a * 0.15;
    tMesh.scale.setScalar(0.8 + (1 - Math.abs(i) / 6) * 0.45);
    Head.add(tMesh);
  }

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.015, 0.005);
  Head.add(jaw);
  const jawGeo = buildMandibleGeometry();
  disposables.push(jawGeo);
  jaw.add(new THREE.Mesh(jawGeo, skinMat));

  const lowerMawGeo = new THREE.SphereGeometry(0.042, 10, 8);
  disposables.push(lowerMawGeo);
  const lowerMaw = new THREE.Mesh(lowerMawGeo, mawInnerMat);
  lowerMaw.position.set(0, -0.068, 0.042);
  lowerMaw.scale.set(0.68, 1.55, 0.72);
  jaw.add(lowerMaw);

  for (let i = -5; i <= 5; i++) {
    const f = i / 5;
    const a = f * 1.1;
    const tMesh = new THREE.Mesh(toothGeo, teethMat);
    tMesh.position.set(Math.sin(a) * 0.031, -0.145 + Math.abs(f) * 0.048, 0.054 + Math.cos(a) * 0.03);
    tMesh.rotation.x = 0.18;
    tMesh.scale.setScalar(0.68 + (1 - Math.abs(i) / 6) * 0.36);
    jaw.add(tMesh);
  }

  const cordGeo = new THREE.CylinderGeometry(0.014, 0.011, 1, 7, 3);
  disposables.push(cordGeo);
  const leftCheekCord = new THREE.Mesh(cordGeo, tendonMat);
  const rightCheekCord = new THREE.Mesh(cordGeo, tendonMat);
  Head.add(leftCheekCord, rightCheekCord);

  const buildArm = (side) => {
    const label = side === -1 ? 'Right' : 'Left';
    const shoulder = new THREE.Group();
    shoulder.name = `${label}UpperArm`;
    shoulder.position.set(side * 0.235, 0.255, -0.01);
    chest.add(shoulder);

    const shBallGeo = new THREE.SphereGeometry(0.072, 10, 8);
    disposables.push(shBallGeo);
    const shBall = new THREE.Mesh(shBallGeo, skinMat);
    shBall.scale.set(0.95, 1.15, 0.95);
    shoulder.add(shBall);

    const upperArm = new THREE.Group();
    shoulder.add(upperArm);
    const uaGeo = buildSculptedSegment(0.68, 0.058, 0.042, 0.052, 4, 0.008, 12, 10);
    disposables.push(uaGeo);
    upperArm.add(new THREE.Mesh(uaGeo, skinMat));

    const elbow = new THREE.Group();
    elbow.name = `${label}LowerArm`;
    elbow.position.set(0, -0.68, 0);
    upperArm.add(elbow);

    const elBallGeo = new THREE.SphereGeometry(0.048, 8, 8);
    disposables.push(elBallGeo);
    const elBall = new THREE.Mesh(elBallGeo, skinMat);
    elBall.scale.set(0.86, 1.25, 1.08);
    elBall.position.z = -0.01;
    elbow.add(elBall);

    const forearm = new THREE.Group();
    elbow.add(forearm);
    const faGeo = buildSculptedSegment(0.76, 0.048, 0.036, 0.044, 2, 0.011, 12, 10);
    disposables.push(faGeo);
    forearm.add(new THREE.Mesh(faGeo, skinMat));

    const wrist = new THREE.Group();
    wrist.name = `${label}Hand`;
    wrist.position.set(0, -0.76, 0);
    forearm.add(wrist);

    const { wristGroup, fingers } = buildHandRig(side, skinMat, tendonMat, clawMat, disposables);
    wrist.add(wristGroup);
    return { side, shoulder, upperArm, elbow, forearm, wrist, fingers };
  };

  const rightArm = buildArm(-1);
  const leftArm = buildArm(1);

  const buildLeg = (side) => {
    const label = side === -1 ? 'Right' : 'Left';
    const hip = new THREE.Group();
    hip.name = `${label}UpperLeg`;
    hip.position.set(side * 0.135, -0.03, 0.02);
    LowerTorso.add(hip);

    const thigh = new THREE.Group();
    hip.add(thigh);
    const thGeo = buildSculptedSegment(0.58, 0.074, 0.052, 0.06, 4, 0.009, 12, 10);
    disposables.push(thGeo);
    thigh.add(new THREE.Mesh(thGeo, skinMat));

    const knee = new THREE.Group();
    knee.name = `${label}LowerLeg`;
    knee.position.set(0, -0.58, 0);
    thigh.add(knee);

    const knBallGeo = new THREE.SphereGeometry(0.056, 8, 8);
    disposables.push(knBallGeo);
    const knBall = new THREE.Mesh(knBallGeo, skinMat);
    knBall.scale.set(0.82, 1.22, 1.08);
    knBall.position.z = 0.01;
    knee.add(knBall);

    const shin = new THREE.Group();
    knee.add(shin);
    const shGeo = buildSculptedSegment(0.7, 0.054, 0.034, 0.042, 3, 0.009, 12, 10);
    disposables.push(shGeo);
    shin.add(new THREE.Mesh(shGeo, skinMat));

    const ankle = new THREE.Group();
    ankle.name = `${label}Foot`;
    ankle.position.set(0, -0.7, 0);
    shin.add(ankle);

    const anBallGeo = new THREE.SphereGeometry(0.039, 8, 8);
    disposables.push(anBallGeo);
    const anBall = new THREE.Mesh(anBallGeo, skinMat);
    anBall.scale.set(0.82, 1.08, 1.18);
    ankle.add(anBall);

    const foot = new THREE.Group();
    ankle.add(foot);
    const heelGeo = new THREE.ConeGeometry(0.025, 0.09, 6);
    heelGeo.rotateX(-Math.PI * 0.52);
    disposables.push(heelGeo);
    const heel = new THREE.Mesh(heelGeo, skinMat);
    heel.position.set(0, -0.02, -0.042);
    foot.add(heel);

    const footPlateGeo = buildSculptedSegment(0.22, 0.038, 0.032, 0.042, 4, 0.006, 10, 6);
    footPlateGeo.rotateX(-Math.PI * 0.38);
    disposables.push(footPlateGeo);
    const footPlate = new THREE.Mesh(footPlateGeo, skinMat);
    footPlate.scale.set(1.08, 0.72, 1);
    foot.add(footPlate);

    const toeAngles = [-0.36, -0.1, 0.14, 0.36];
    const toeLens = [0.125, 0.148, 0.138, 0.112];
    for (let i = 0; i < 4; i++) {
      const toe = new THREE.Group();
      toe.position.set(side * (i - 1.5) * 0.022, -0.088, 0.165);
      toe.rotation.y = side * toeAngles[i];
      toe.rotation.x = -Math.PI * 0.485;
      const tGeo = buildSculptedSegment(toeLens[i], 0.011, 0.0085, 0.0075, 3, 0.0015, 7, 4);
      disposables.push(tGeo);
      toe.add(new THREE.Mesh(tGeo, skinMat));
      const cGeo = buildClawGeometry(0.072, 0.0085);
      disposables.push(cGeo);
      const claw = new THREE.Mesh(cGeo, clawMat);
      claw.position.set(0, -toeLens[i], 0);
      claw.rotation.x = -0.22;
      toe.add(claw);
      foot.add(toe);
    }

    return { side, hip, thigh, knee, shin, ankle, foot };
  };

  const rightLeg = buildLeg(-1);
  const leftLeg = buildLeg(1);

  const r15 = {
    LowerTorso,
    UpperTorso,
    Head,
    LeftUpperArm: leftArm.shoulder,
    LeftLowerArm: leftArm.elbow,
    LeftHand: leftArm.wrist,
    RightUpperArm: rightArm.shoulder,
    RightLowerArm: rightArm.elbow,
    RightHand: rightArm.wrist,
    LeftUpperLeg: leftLeg.hip,
    LeftLowerLeg: leftLeg.knee,
    LeftFoot: leftLeg.ankle,
    RightUpperLeg: rightLeg.hip,
    RightLowerLeg: rightLeg.knee,
    RightFoot: rightLeg.ankle,
  };

  return {
    entityGroup,
    root,
    pelvis: LowerTorso,
    spineLower,
    spineMid: UpperTorso,
    chest,
    neck,
    head: Head,
    skullMesh,
    jaw,
    leftCheekCord,
    rightCheekCord,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    r15,
    immunityEyesGroup,
    immunityEyeMat,
    immunityEyeHaloMat,
    dispose() {
      for (const d of disposables) {
        d.dispose?.();
      }
    },
  };
}

export function createScreamerEntity({ onFootstep = null, scale = 1.0 } = {}) {
  const entityGroup = new THREE.Group();
  entityGroup.name = 'TheScreamer';
  const rig = buildScreamerRig(entityGroup);
  rig.root.scale.setScalar(scale);
  entityGroup.add(rig.root);

  entityGroup.traverse((obj) => {
    if (obj.isMesh) {
      const isAdditiveHalo = obj.material?.blending === THREE.AdditiveBlending;
      obj.castShadow = !isAdditiveHalo;
      obj.receiveShadow = !isAdditiveHalo;
    }
  });

  const animator = new ScreamerAnimator(rig, onFootstep);

  const state = {
    anim: 'idle',
    expr: 'auto',
    speed: 1.0,
    immuneActive: false,
    immunePulsePhase: 0,
  };

  const headWorldTmp = new THREE.Vector3();
  const chestWorldTmp = new THREE.Vector3();

  return {
    root: entityGroup,
    modelRoot: rig.root,
    rig,
    animator,
    setAnim(anim, expr = 'auto', speed = 1.0) {
      state.anim = anim || 'idle';
      state.expr = expr || 'auto';
      state.speed = Number(speed) || 1.0;
    },
    getAnim() {
      return state.anim;
    },
    setStunImmunityVisual(active, timeLeft = 0) {
      state.immuneActive = Boolean(active);
      rig.immunityEyesGroup.visible = state.immuneActive;
      if (state.immuneActive) {
        const pulse = 0.78 + 0.22 * Math.sin(performance.now() * 0.012);
        const fade = timeLeft > 0 && timeLeft < 3.0 ? Math.max(0.25, timeLeft / 3.0) : 1.0;
        rig.immunityEyeMat.opacity = 0.96 * fade;
        rig.immunityEyeHaloMat.opacity = 0.42 * pulse * fade;
      }
    },
    update(dt, paused = false) {
      animator.update(dt, state.anim, state.expr, state.speed, paused);
    },
    getWorldHeadPosition(out = headWorldTmp) {
      rig.head.getWorldPosition(out);
      return out;
    },
    getWorldChestPosition(out = chestWorldTmp) {
      rig.chest.getWorldPosition(out);
      return out;
    },
    dispose() {
      rig.dispose();
    },
  };
}
