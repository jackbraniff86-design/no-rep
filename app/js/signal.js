// Shared first steps for the stroke-based judges (SkiErg, sled pull):
// pull the joints out of a track, bridge gaps, smooth, and find the repeating cycle.

import { J, Stats, nearSide, sideJoint, seen, fps as trackFps } from './pose.js';

export const deg = (rad) => rad * 180 / Math.PI;

/**
 * Returns { side, tracked, P, share, nose, n, t, unit }.
 * P[k] = { x: [], y: [] } for hip, kn, an, sh, el, wr, smoothed.
 * tracked = share of frames where every joint in `core` was seen.
 * unit = the shin length, the ruler everything else is measured in.
 */
export function prepare(track, core) {
  const frames = track.frames;
  const side = nearSide(track);
  const keys = ['hip', 'kn', 'an', 'sh', 'el', 'wr'];
  const raw = {};
  for (const k of keys) raw[k] = { x: [], y: [], n: 0 };
  const noseRaw = { x: [], y: [], n: 0 };
  let ok = 0;
  for (const f of frames) {
    let all = true;
    for (const k of keys) {
      const p = sideJoint(f, side, k);
      raw[k].x.push(p ? p[0] : null);
      raw[k].y.push(p ? p[1] : null);
      if (p) raw[k].n++;
      else if (core.includes(k)) all = false;
    }
    const nose = seen(f, J.nose);
    noseRaw.x.push(nose ? nose[0] : null);
    noseRaw.y.push(nose ? nose[1] : null);
    if (nose) noseRaw.n++;
    if (all) ok++;
  }
  const n = frames.length;
  const half = Math.max(1, Math.round(0.07 * trackFps(track)));
  const tidy = (r) => ({ x: Stats.smooth(Stats.fillGaps(r.x), half), y: Stats.smooth(Stats.fillGaps(r.y), half) });
  const P = {}, share = {};
  for (const k of keys) { P[k] = tidy(raw[k]); share[k] = n ? raw[k].n / n : 0; }
  const shins = [];
  for (let i = 0; i < n; i++) shins.push(Math.hypot(P.kn.x[i] - P.an.x[i], P.kn.y[i] - P.an.y[i]));
  return {
    side, tracked: n ? ok / n : 0, P, share, n,
    nose: n && noseRaw.n >= n * 0.5 ? tidy(noseRaw) : null,
    t: frames.map((f) => f.t), unit: Stats.median(shins),
  };
}

/** The highest point of each visit to the top half of a signal, and the signal's range. */
export function peaks(sig) {
  const lo = Stats.percentile(sig, 0.05), hi = Stats.percentile(sig, 0.95);
  const mid = lo + 0.5 * (hi - lo);
  const tops = [];
  let cur = -1;
  for (let i = 0; i < sig.length; i++) {
    if (sig[i] > mid) {
      if (cur < 0 || sig[i] > sig[cur]) cur = i;
    } else if (cur >= 0) { tops.push(cur); cur = -1; }
  }
  if (cur >= 0) tops.push(cur);
  return { tops, range: hi - lo };
}

export function argMin(sig, a, b) { let m = a; for (let i = a; i <= b; i++) if (sig[i] < sig[m]) m = i; return m; }
export function argMax(sig, a, b) { let m = a; for (let i = a; i <= b; i++) if (sig[i] > sig[m]) m = i; return m; }

/**
 * Where was `other` (0..1 progress) at the moment `lead` first reached `level`,
 * between frames a and b? Read between frames so a low frame rate doesn't shift it.
 */
export function progressWhen(lead, other, a, b, level) {
  for (let i = a; i <= b; i++) {
    const v = lead(i);
    if (v >= level) {
      if (i === a) return Math.max(0, Math.min(1, other(i)));
      const prev = lead(i - 1);
      const w = v > prev ? (level - prev) / (v - prev) : 1;
      return Math.max(0, Math.min(1, other(i - 1) + (other(i) - other(i - 1)) * w));
    }
  }
  return null;
}

/** Shared scoring: weights x share of strokes, biggest leak with at least a quarter of strokes wins. */
export function rank(shares, weights) {
  let key = null, size = 0, penalty = 0;
  for (const k of Object.keys(weights)) {
    const s = shares[k] || 0;
    penalty += weights[k] * s;
    if (s >= 0.25 && weights[k] * s > size) { key = k; size = weights[k] * s; }
  }
  return { key, size, penalty };
}
