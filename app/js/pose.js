// Pose data and small maths helpers shared by every station.
//
// A track is { aspect, frames }. A frame is { t, p } where p holds one entry per
// joint: [x, y, confidence] or null. x and y are in units of image height and
// y points up, so a portrait 9:16 clip has x in 0..0.5625 and y in 0..1.

export const J = {
  nose: 0, neck: 1,
  lSh: 2, rSh: 3, lEl: 4, rEl: 5, lWr: 6, rWr: 7,
  lHip: 8, rHip: 9, lKn: 10, rKn: 11, lAn: 12, rAn: 13,
};
export const JOINTS = 14;

export const SIDE = {
  left: { sh: J.lSh, el: J.lEl, wr: J.lWr, hip: J.lHip, kn: J.lKn, an: J.lAn },
  right: { sh: J.rSh, el: J.rEl, wr: J.rWr, hip: J.rHip, kn: J.rKn, an: J.rAn },
};
export const other = (side) => (side === 'left' ? 'right' : 'left');

export function emptyFrame(t) {
  return { t, p: new Array(JOINTS).fill(null) };
}

/** The joint if it was seen with at least minC confidence. */
export function seen(f, j, minC = 0.15) {
  const p = f.p[j];
  return p && p[2] >= minC ? p : null;
}

/** Near-side joint, falling back to the far side when the near one is hidden. */
export function sideJoint(f, side, key) {
  return seen(f, SIDE[side][key]) || seen(f, SIDE[other(side)][key]);
}

/** The side the tracker saw best over the whole clip. */
export function nearSide(track) {
  let l = 0, r = 0;
  for (const f of track.frames) {
    for (const j of [J.lHip, J.lKn, J.lAn]) l += f.p[j] ? f.p[j][2] : 0;
    for (const j of [J.rHip, J.rKn, J.rAn]) r += f.p[j] ? f.p[j][2] : 0;
  }
  return l >= r ? 'left' : 'right';
}

export function duration(track) {
  return track.frames.length ? track.frames[track.frames.length - 1].t : 0;
}

export function fps(track) {
  const fr = track.frames;
  if (fr.length < 2) return 15;
  const span = fr[fr.length - 1].t - fr[0].t;
  return span > 0 ? (fr.length - 1) / span : 15;
}

export function frameAt(track, t) {
  const fr = track.frames;
  if (!fr.length) return null;
  const i = Math.round((t - fr[0].t) * fps(track));
  return fr[Math.min(Math.max(0, i), fr.length - 1)];
}

/** Angle at b, in degrees, between the lines b-a and b-c. */
export function angle(a, b, c) {
  const v1x = a[0] - b[0], v1y = a[1] - b[1], v2x = c[0] - b[0], v2y = c[1] - b[1];
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (d === 0) return 180;
  return Math.acos(Math.min(1, Math.max(-1, (v1x * v2x + v1y * v2y) / d))) * 180 / Math.PI;
}

export const Stats = {
  percentile(a, p) {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    const pos = p * (s.length - 1);
    const lo = Math.floor(pos), hi = Math.ceil(pos);
    return s[lo] + (s[hi] - s[lo]) * (pos - lo);
  },
  median(a) { return Stats.percentile(a, 0.5); },
  mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; },
  sd(a) {
    if (a.length < 2) return 0;
    const m = Stats.mean(a);
    return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1));
  },
  /** Fill gaps (null) by straight lines between the nearest known values. */
  fillGaps(a) {
    const out = new Array(a.length).fill(0);
    const known = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== null && a[i] !== undefined) known.push(i);
    if (!known.length) return out;
    const first = known[0], last = known[known.length - 1];
    let k = 0;
    for (let i = 0; i < a.length; i++) {
      if (i <= first) out[i] = a[first];
      else if (i >= last) out[i] = a[last];
      else {
        while (known[k + 1] < i) k++;
        const i0 = known[k], i1 = known[k + 1];
        out[i] = i === i1 ? a[i1] : a[i0] + (a[i1] - a[i0]) * ((i - i0) / (i1 - i0));
      }
    }
    return out;
  },
  /** Centred moving average, `half` samples either side. */
  smooth(a, half) {
    if (half <= 0 || a.length < 3) return a;
    return a.map((_, i) => {
      const lo = Math.max(0, i - half), hi = Math.min(a.length - 1, i + half);
      let s = 0;
      for (let j = lo; j <= hi; j++) s += a[j];
      return s / (hi - lo + 1);
    });
  },
  /** Replace any single sample that jumps away from both neighbours by more than `over`. */
  despike(a, over) {
    if (a.length < 3) return a;
    const out = [...a];
    for (let i = 1; i < a.length - 1; i++) {
      const mid = (a[i - 1] + a[i + 1]) / 2;
      if (Math.abs(a[i] - mid) > over && Math.abs(a[i - 1] - a[i + 1]) < over) out[i] = mid;
    }
    return out;
  },
};

// One rep or stroke, cut out and normalised for the ghost overlay: a fixed number
// of steps, ankle at the origin, shin 1 long, flipped to face right.
export const LOOP_STEPS = 36;

export function cutLoop(track, side, facingRight, t0, t1) {
  const fr = track.frames;
  if (fr.length < 3 || t1 <= t0) return null;
  const win = fr.filter((f) => f.t >= t0 && f.t <= t1);
  const ankles = win.map((f) => sideJoint(f, side, 'an')).filter(Boolean);
  const shins = [];
  for (const f of win) {
    const k = sideJoint(f, side, 'kn'), a = sideJoint(f, side, 'an');
    if (k && a) shins.push(Math.hypot(k[0] - a[0], k[1] - a[1]));
  }
  if (!ankles.length || !shins.length) return null;
  const ax = Stats.median(ankles.map((p) => p[0])), ay = Stats.median(ankles.map((p) => p[1]));
  const unit = Stats.median(shins);
  if (!(unit > 0)) return null;
  const flip = facingRight ? 1 : -1;
  const out = [];
  let idx = 0;
  for (let s = 0; s < LOOP_STEPS; s++) {
    const t = t0 + (t1 - t0) * s / (LOOP_STEPS - 1);
    while (idx + 1 < fr.length - 1 && fr[idx + 1].t < t) idx++;
    const f0 = fr[idx], f1 = fr[Math.min(idx + 1, fr.length - 1)];
    const span = f1.t - f0.t;
    const w = span > 0 ? Math.min(1, Math.max(0, (t - f0.t) / span)) : 0;
    const pts = [];
    for (let j = 0; j < JOINTS; j++) {
      const p0 = seen(f0, j), p1 = seen(f1, j);
      let p = null;
      if (p0 && p1) p = [p0[0] + (p1[0] - p0[0]) * w, p0[1] + (p1[1] - p0[1]) * w, Math.min(p0[2], p1[2])];
      else p = p0 || p1;
      pts.push(p ? [+(((p[0] - ax) / unit) * flip).toFixed(3), +((p[1] - ay) / unit).toFixed(3), +p[2].toFixed(2)] : null);
    }
    out.push(pts);
  }
  return out;
}

export function clock(seconds) {
  const s = Math.floor(Math.max(0, seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---- Body size ----
// The tracker measures in shin lengths. Your height turns that into centimetres: knee height is about 0.285 of
// standing height and ankle height about 0.039 (Drillis and Contini anthropometric ratios), so knee to ankle is
// about 0.246 of height. Without a height we assume a 40 cm shin (someone about 163 cm tall).
const HEIGHT_KEY = 'norep-height';
export const SHIN_RATIO = 0.246;
export const DEFAULT_SHIN_CM = 40;
const box = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export function heightCm() {
  const v = Number(box()?.getItem(HEIGHT_KEY));
  return v >= 120 && v <= 230 ? v : 0;
}
export function setHeightCm(v) {
  const n = Math.round(Number(v));
  if (n >= 120 && n <= 230) box()?.setItem(HEIGHT_KEY, String(n)); else box()?.removeItem(HEIGHT_KEY);
  return heightCm();
}
/** Shin length in cm: from the saved height if there is one, else the 40 cm assumption. */
export const shinCm = () => (heightCm() ? heightCm() * SHIN_RATIO : DEFAULT_SHIN_CM);
