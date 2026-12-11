// Made-up stick figures. Used two ways: the tests check the judges against sets
// where the right answer is known, and the app's "sample set" shows the whole
// flow without filming.

import { J, emptyFrame } from './pose.js';

function noiseSource(seed, size) {
  let s = BigInt(seed);
  const mask = (1n << 64n) - 1n;
  return () => {
    s = (s * 6364136223846793005n + 1442695040888963407n) & mask;
    return (Number((s >> 33n) % 20001n) / 10000 - 1) * size;
  };
}
const ease = (x) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2;

function put(f, rand, nearIsLeft, name, p) {
  const near = { an: [J.lAn, J.rAn], kn: [J.lKn, J.rKn], hip: [J.lHip, J.rHip], sh: [J.lSh, J.rSh], el: [J.lEl, J.rEl], wr: [J.lWr, J.rWr] }[name];
  const a = nearIsLeft ? near[0] : near[1], b = nearIsLeft ? near[1] : near[0];
  f.p[a] = [p[0] + rand(), p[1] + rand(), 0.9];
  f.p[b] = [p[0] + 0.008 + rand(), p[1] + rand(), 0.4];
}

// ---------- Wall balls ----------

export function wallBallSet(opts = {}) {
  return {
    reps: 20, fps: 15, cycle: 2.0, slowBy: 0, margins: [0.15], restAfter: {}, noThrow: [],
    noise: 0.003, seed: 7, facingRight: true, aspect: 9 / 16, ...opts,
  };
}

function wbTimetable(s) {
  const starts = [], lengths = [];
  let t = 1.0;
  for (let r = 0; r < s.reps; r++) {
    const len = s.cycle + s.slowBy * r / Math.max(1, s.reps - 1);
    starts.push(t); lengths.push(len);
    t += len + (s.restAfter[r + 1] || 0);
  }
  return { starts, lengths, end: t + 1.0 };
}

/** Clip time of the bottom of a rep (1-based), for checking timestamps in tests. */
export function wallBallBottomTime(s, rep) {
  const { starts, lengths } = wbTimetable(s);
  return starts[rep - 1] + 0.35 * lengths[rep - 1];
}

export function wallBallTrack(s) {
  const rand = noiseSource(s.seed, s.noise);
  const { starts, lengths, end } = wbTimetable(s);
  const shin = 0.2, thigh = 0.2, torso = 0.25;
  const dir = s.facingRight ? 1 : -1;
  const ankle = [s.aspect / 2 - dir * 0.03, 0.12];
  const frames = [];
  const count = Math.floor(end * s.fps);
  for (let i = 0; i <= count; i++) {
    const time = i / s.fps;
    let depth = 1, reach = 0;
    let r = -1;
    for (let k = 0; k < starts.length; k++) if (starts[k] <= time) r = k;
    if (r >= 0 && time < starts[r] + lengths[r]) {
      const phase = (time - starts[r]) / lengths[r];
      const bottom = -(s.margins.length ? s.margins[Math.min(r, s.margins.length - 1)] : 0.15);
      if (phase < 0.35) depth = 1 + (bottom - 1) * ease(phase / 0.35);
      else if (phase < 0.6) depth = bottom + (1 - bottom) * ease((phase - 0.35) / 0.25);
      if (!s.noThrow.includes(r + 1)) {
        if (phase > 0.5 && phase <= 0.7) reach = ease((phase - 0.5) / 0.2);
        else if (phase > 0.7) reach = 1 - ease((phase - 0.7) / 0.25);
      }
    }
    const q = Math.min(1, Math.max(0, 1 - depth));
    const a = 0.4 * q, lean = 0.5 * q;
    const knee = [ankle[0] + dir * shin * Math.sin(a), ankle[1] + shin * Math.cos(a)];
    const dy = depth * shin;
    const hip = [knee[0] - dir * Math.sqrt(Math.max(0, thigh * thigh - dy * dy)), knee[1] + dy];
    const shoulder = [hip[0] + dir * torso * Math.sin(lean), hip[1] + torso * Math.cos(lean)];
    const wrist = [shoulder[0] + dir * 0.08 * (1 - reach * 0.5), shoulder[1] + 0.02 + reach * 0.26];
    const elbow = [(shoulder[0] + wrist[0]) / 2 + dir * 0.04 * (1 - reach), (shoulder[1] + wrist[1]) / 2 - 0.03 * (1 - reach)];
    const f = emptyFrame(time);
    const nearIsLeft = !s.facingRight;
    put(f, rand, nearIsLeft, 'an', ankle);
    put(f, rand, nearIsLeft, 'kn', knee);
    put(f, rand, nearIsLeft, 'hip', hip);
    put(f, rand, nearIsLeft, 'sh', shoulder);
    put(f, rand, nearIsLeft, 'el', elbow);
    put(f, rand, nearIsLeft, 'wr', wrist);
    f.p[J.nose] = [shoulder[0] + dir * 0.03 + rand(), shoulder[1] + 0.09 + rand(), 0.9];
    f.p[J.neck] = [shoulder[0] + rand(), shoulder[1] + 0.01 + rand(), 0.9];
    frames.push(f);
  }
  return { aspect: s.aspect, frames };
}

export const WB_SAMPLE_FRESH = wallBallSet({
  reps: 20, cycle: 2.1, slowBy: 0.2, seed: 11,
  margins: [0.2, 0.2, 0.18, 0.2, 0.17, 0.18, 0.15, 0.16, 0.14, 0.15, 0.12, 0.13, 0.11, 0.12, 0.1, 0.11, 0.09, 0.1, 0.09, 0.1],
});
export const WB_SAMPLE_TIRED = wallBallSet({
  reps: 30, cycle: 2.0, slowBy: 0.5, seed: 23, restAfter: { 20: 9 },
  margins: [0.2, 0.2, 0.2, 0.18, 0.18, 0.17, 0.16, 0.15, 0.15, 0.14,
    0.13, 0.13, 0.12, 0.12, 0.1, 0.1, 0.09, 0.02, 0.09, 0.08,
    0.12, 0.09, -0.09, 0.08, -0.12, 0.01, -0.15, -0.1, 0.08, -0.18],
});

// ---------- Rowing ----------

export function rowingSet(opts = {}) {
  return {
    strokes: 20, fps: 15, rate: 26, ratio: 1.8,
    armsStart: 0.6, armsDur: 0.4,     // when in the drive the arms start, and how long they take (share of the drive)
    bodyStart: 0.3,                   // when in the drive the back starts to open
    kneesStart: 0.45,                 // when on the way back the knees start to bend
    sCatch: 0.105,                    // how close the seat gets to the feet (0.105 = shins upright)
    layback: 20,                      // degrees leaning back at the finish
    slowBy: 0,                        // strokes a minute lost by the last stroke
    overrides: {},                    // 1-based stroke number -> any of the settings above, for that stroke only
    noise: 0.002, seed: 5, facingRight: true, aspect: 16 / 9, ...opts,
  };
}

function rowTimetable(s) {
  const list = [];
  let t = 1.0;
  for (let k = 0; k < s.strokes; k++) {
    const o = { ...s, ...(s.overrides[k + 1] || {}) };
    const rate = o.rate - s.slowBy * k / Math.max(1, s.strokes - 1);
    const period = 60 / rate;
    const drive = period / (1 + o.ratio);
    list.push({ start: t, drive, period, o });
    t += period;
  }
  return { list, end: t + 1.0 };
}

export function rowingCatchTime(s, stroke) {
  return rowTimetable(s).list[stroke - 1].start;
}

export function rowingTrack(s) {
  const rand = noiseSource(s.seed, s.noise);
  const { list, end } = rowTimetable(s);
  const shin = 0.2, thigh = 0.2, torso = 0.25, arm = 0.27, sFinish = 0.385;
  const f = s.facingRight ? 1 : -1;
  const ankle = [s.aspect / 2 + f * 0.2, 0.25];
  const frames = [];
  const count = Math.floor(end * s.fps);
  for (let i = 0; i <= count; i++) {
    const time = i / s.fps;
    let L = 0, B = 0, A = 0;
    let o = list.length ? list[0].o : s;
    let k = -1;
    for (let j = 0; j < list.length; j++) if (list[j].start <= time) k = j;
    if (k >= 0) {
      const st = list[k];
      o = st.o;
      const into = time - st.start;
      if (into < st.drive) {
        const p = into / st.drive;
        L = ease(p / 0.6);
        B = ease((p - o.bodyStart) / 0.5);
        A = ease((p - o.armsStart) / o.armsDur);
      } else if (into < st.period) {
        const q = (into - st.drive) / (st.period - st.drive);
        A = 1 - ease(q / 0.3);
        B = 1 - ease((q - 0.15) / 0.4);
        L = 1 - ease((q - o.kneesStart) / (1 - o.kneesStart));
        // settle into the NEXT stroke's catch position if it differs
        const next = list[k + 1] ? list[k + 1].o : o;
        o = { ...o, sCatch: o.sCatch + (next.sCatch - o.sCatch) * (1 - L) };
      } else {
        o = list[k + 1] ? list[k + 1].o : o;
      }
    }
    const seat = o.sCatch + (sFinish - o.sCatch) * L;
    const hip = [ankle[0] - f * seat, ankle[1] + 0.03];
    // Knee: where a shin from the ankle and a thigh from the hip meet, above the line between them.
    const dx = hip[0] - ankle[0], dy = hip[1] - ankle[1];
    const d = Math.min(Math.hypot(dx, dy), shin + thigh - 1e-6);
    const along = (shin * shin - thigh * thigh + d * d) / (2 * d);
    const up = Math.sqrt(Math.max(0, shin * shin - along * along));
    const ux = dx / d, uy = dy / d;
    const knee = [ankle[0] + ux * along + (f > 0 ? uy : -uy) * up, ankle[1] + uy * along + Math.abs(ux) * up];
    const phi = (25 - (25 + o.layback) * B) * Math.PI / 180;
    const shoulder = [hip[0] + f * torso * Math.sin(phi), hip[1] + torso * Math.cos(phi)];
    const reach = arm * (1 - 0.55 * A);
    const wy = hip[1] + 0.13;
    const wrist = [shoulder[0] + f * Math.sqrt(Math.max(0, reach * reach - (shoulder[1] - wy) ** 2)), wy];
    const mx = (shoulder[0] + wrist[0]) / 2, my = (shoulder[1] + wrist[1]) / 2;
    const drop = Math.sqrt(Math.max(0, (arm / 2) ** 2 - (reach / 2) ** 2));
    const elbow = [mx - f * drop * 0.3, my - drop];
    const fr = emptyFrame(time);
    const nearIsLeft = !s.facingRight;
    put(fr, rand, nearIsLeft, 'an', ankle);
    put(fr, rand, nearIsLeft, 'kn', knee);
    put(fr, rand, nearIsLeft, 'hip', hip);
    put(fr, rand, nearIsLeft, 'sh', shoulder);
    put(fr, rand, nearIsLeft, 'el', elbow);
    put(fr, rand, nearIsLeft, 'wr', wrist);
    fr.p[J.nose] = [shoulder[0] + f * 0.03 + rand(), shoulder[1] + 0.09 + rand(), 0.9];
    fr.p[J.neck] = [shoulder[0] + rand(), shoulder[1] + 0.01 + rand(), 0.9];
    frames.push(fr);
  }
  return { aspect: s.aspect, frames };
}

export const ROW_SAMPLE_FRESH = rowingSet({ strokes: 24, rate: 26, ratio: 1.8, seed: 31, overrides: { 9: { armsStart: 0, armsDur: 0.5 } } });
const tiredOverrides = {};
for (let k = 13; k <= 30; k++) tiredOverrides[k] = { armsStart: 0, armsDur: 0.5, ...(k >= 22 ? { ratio: 1.0, kneesStart: 0.05 } : {}) };
export const ROW_SAMPLE_TIRED = rowingSet({ strokes: 30, rate: 29, ratio: 1.5, slowBy: 4, seed: 37, overrides: tiredOverrides });

// ---------- Shared standing figure ----------

const RAD = Math.PI / 180;

/** Ankle, knee and hip of a standing figure whose knee is bent by `bend` degrees. */
function legs(ankle, f, bend, shinShare) {
  const shin = 0.2, thigh = 0.2;
  const s = bend * shinShare * RAD, th = bend * (1 - shinShare) * RAD;
  const knee = [ankle[0] + f * shin * Math.sin(s), ankle[1] + shin * Math.cos(s)];
  const hip = [knee[0] - f * thigh * Math.sin(th), knee[1] + thigh * Math.cos(th)];
  return { knee, hip };
}

function standingFrame(time, rand, facingRight, j) {
  const f = facingRight ? 1 : -1;
  const fr = emptyFrame(time);
  const nearIsLeft = !facingRight;
  for (const k of ['an', 'kn', 'hip', 'sh', 'el', 'wr']) put(fr, rand, nearIsLeft, k, j[k]);
  fr.p[J.nose] = [j.nose[0] + rand(), j.nose[1] + rand(), 0.9];
  fr.p[J.neck] = [j.sh[0] + rand(), j.sh[1] + 0.01 + rand(), 0.9];
  return fr;
}

// ---------- SkiErg ----------

export function skiSet(opts = {}) {
  return {
    strokes: 20, fps: 15, rate: 40, ratio: 1.3,
    lean: 45,            // degrees the trunk folds forward at the bottom
    knee: 140,           // knee angle at the bottom
    reach: 0.2,          // shin lengths the hands start above the nose
    behind: 0.1,         // shin lengths the hands finish behind the hip
    handsStart: 0.05,    // when in the pull the hands start to come down
    sitBack: 0,          // shin lengths the hips are pushed back behind the ankles at the bottom
    slowBy: 0,
    overrides: {},
    noise: 0.002, seed: 11, facingRight: true, aspect: 9 / 16, ...opts,
  };
}

function skiTimetable(s) {
  const list = [];
  let t = 1.0;
  for (let k = 0; k < s.strokes; k++) {
    const o = { ...s, ...(s.overrides[k + 1] || {}) };
    const period = 60 / (o.rate - s.slowBy * k / Math.max(1, s.strokes - 1));
    list.push({ start: t, drive: period / (1 + o.ratio), period, o });
    t += period;
  }
  return { list, end: t + 1.0 };
}
export const skiTopTime = (s, stroke) => skiTimetable(s).list[stroke - 1].start;

export function skiTrack(s) {
  const rand = noiseSource(s.seed, s.noise);
  const { list, end } = skiTimetable(s);
  const f = s.facingRight ? 1 : -1;
  const ankle = [s.aspect / 2 - f * 0.05, 0.1];
  const frames = [];
  for (let i = 0; i <= Math.floor(end * s.fps); i++) {
    const time = i / s.fps;
    let D = 0, H = 0, o = list.length ? list[0].o : s, k = -1;
    for (let j = 0; j < list.length; j++) if (list[j].start <= time) k = j;
    if (k >= 0) {
      const st = list[k];
      o = st.o;
      const into = time - st.start;
      if (into < st.drive) {
        const p = into / st.drive;
        D = ease(p);
        H = ease((p - o.handsStart) / (1 - o.handsStart));
      } else if (into < st.period) {
        const q = (into - st.drive) / (st.period - st.drive);
        D = 1 - ease(q); H = 1 - ease(q);
        const next = list[k + 1] ? list[k + 1].o : o;
        o = { ...o, reach: o.reach + (next.reach - o.reach) * q };
      } else o = list[k + 1] ? list[k + 1].o : o;
    }
    const { knee, hip: hip0 } = legs(ankle, f, 10 + (170 - o.knee) * D, 0.4);
    const hip = [hip0[0] - f * o.sitBack * 0.2 * D, hip0[1]];
    const lean = (5 + (o.lean - 5) * D) * RAD;
    const sh = [hip[0] + f * 0.25 * Math.sin(lean), hip[1] + 0.25 * Math.cos(lean)];
    const nose = [sh[0] + f * 0.03, sh[1] + 0.09];
    const top = [sh[0] + f * 0.12, nose[1] + o.reach * 0.2];
    const fin = [hip[0] - f * o.behind * 0.2, hip[1] - 0.02];
    const wr = [top[0] + (fin[0] - top[0]) * H, top[1] + (fin[1] - top[1]) * H];
    const el = [(sh[0] + wr[0]) / 2 - f * 0.04, (sh[1] + wr[1]) / 2];
    frames.push(standingFrame(time, rand, s.facingRight, { an: ankle, kn: knee, hip, sh, el, wr, nose }));
  }
  return { aspect: s.aspect, frames };
}

export const SKI_SAMPLE_FRESH = skiSet({ strokes: 26, rate: 40, seed: 41, overrides: { 12: { lean: 18 } } });
const skiTired = {};
for (let k = 14; k <= 34; k++) skiTired[k] = { lean: 18, ...(k >= 25 ? { ratio: 0.6 } : {}) };
export const SKI_SAMPLE_TIRED = skiSet({ strokes: 34, rate: 43, slowBy: 6, seed: 43, overrides: skiTired });

// ---------- Sled pull ----------

export function sledPullSet(opts = {}) {
  return {
    pulls: 20, fps: 15, cycle: 1.5, slowBy: 0,   // slowBy: seconds added to the cycle by the last pull
    swing: 30,           // degrees the trunk leans back during a pull
    knee: 130,           // knee angle
    armsStart: 0.4,      // when in the pull the elbows start to bend
    bodyStart: 0,        // when in the pull the body starts to lean back
    restAfter: {},       // 1-based pull number -> seconds stood still afterwards
    overrides: {},
    noise: 0.002, seed: 17, facingRight: true, aspect: 16 / 9, ...opts,
  };
}

function sledPullTimetable(s) {
  const list = [];
  let t = 1.0;
  for (let k = 0; k < s.pulls; k++) {
    const o = { ...s, ...(s.overrides[k + 1] || {}) };
    const cycle = o.cycle + s.slowBy * k / Math.max(1, s.pulls - 1);
    list.push({ start: t, cycle, o });
    t += cycle + (s.restAfter[k + 1] || 0);
  }
  return { list, end: t + 1.0 };
}
export const sledPullStartTime = (s, pull) => sledPullTimetable(s).list[pull - 1].start;

export function sledPullTrack(s) {
  const rand = noiseSource(s.seed, s.noise);
  const { list, end } = sledPullTimetable(s);
  const f = s.facingRight ? 1 : -1;
  const ankle = [s.aspect / 2 - f * 0.2, 0.2];
  const frames = [];
  for (let i = 0; i <= Math.floor(end * s.fps); i++) {
    const time = i / s.fps;
    let A = 0, B = 0, o = list.length ? list[0].o : s, k = -1;
    for (let j = 0; j < list.length; j++) if (list[j].start <= time) k = j;
    if (k >= 0) {
      const st = list[k];
      o = st.o;
      const into = time - st.start;
      if (into < st.cycle * 0.5) {
        const p = into / (st.cycle * 0.5);
        B = ease((p - o.bodyStart) / 0.6);
        A = ease((p - o.armsStart) / (1 - o.armsStart));
      } else if (into < st.cycle) {
        const q = (into - st.cycle * 0.5) / (st.cycle * 0.5);
        A = 1 - ease(q / 0.8); B = 1 - ease(q / 0.8);
      } else o = list[k + 1] ? list[k + 1].o : o;
    }
    const { knee, hip } = legs(ankle, f, 180 - o.knee, 0.3);
    const back = o.swing * B * RAD;
    const sh = [hip[0] - f * 0.25 * Math.sin(back), hip[1] + 0.25 * Math.cos(back)];
    const wr = [sh[0] + f * (1.2 - 1.1 * A) * 0.2, sh[1] - 0.08];
    const d = Math.hypot(wr[0] - sh[0], wr[1] - sh[1]);
    const drop = Math.sqrt(Math.max(0, 0.135 * 0.135 - (d / 2) * (d / 2)));
    const el = [(sh[0] + wr[0]) / 2, (sh[1] + wr[1]) / 2 - drop];
    frames.push(standingFrame(time, rand, s.facingRight, { an: ankle, kn: knee, hip, sh, el, wr, nose: [sh[0] + f * 0.03, sh[1] + 0.09] }));
  }
  return { aspect: s.aspect, frames };
}

export const SLED_PULL_SAMPLE_FRESH = sledPullSet({ pulls: 24, cycle: 1.4, seed: 51, overrides: { 10: { swing: 0 } } });
const pullTired = {};
for (let k = 11; k <= 28; k++) pullTired[k] = { swing: 0 };
export const SLED_PULL_SAMPLE_TIRED = sledPullSet({ pulls: 28, cycle: 1.4, slowBy: 0.5, seed: 53, overrides: pullTired, restAfter: { 16: 5, 23: 7 } });

// ---------- Sled push ----------

export function sledPushSet(opts = {}) {
  return {
    fps: 15, stepRate: 90,      // steps a minute
    stepLen: 1.4,               // shin lengths a step (1.4 = 56 cm)
    trunk: 40, trunkEnd: null,  // trunk angle up from the floor, at the start and (if set) by the end
    stepLenEnd: null,           // step length by the end, if it changes
    arms: 'contact',            // 'straight' | 'bent' | 'contact'
    stops: [],                  // [{ at: seconds of pushing done, seconds: how long stood still }]
    still: false,               // true = never moves across the shot
    noise: 0.001, seed: 23, facingRight: true, aspect: 16 / 9, ...opts,
  };
}

export function sledPushTrack(s) {
  const rand = noiseSource(s.seed, s.noise);
  const u = 0.1;                                   // shin length: a camera stood well back
  const f = s.facingRight ? 1 : -1;
  const width = s.aspect + 0.3;                    // starts and ends just out of shot
  const ground = 0.15, hipH = 0.17;
  const armReach = { straight: 0.1325, bent: 0.1, contact: 0.055 }[s.arms];
  const frames = [];
  let dist = 0, phase = 0, moved = 0;              // distance covered, stride phase, seconds of pushing done
  const stops = s.stops.map((x) => ({ ...x, left: x.seconds }));
  for (let i = 0; i < 4000; i++) {
    const time = i / s.fps;
    const prog = Math.min(1, dist / width);
    const stepLen = s.stepLenEnd === null ? s.stepLen : s.stepLen + (s.stepLenEnd - s.stepLen) * prog;
    const trunk = (s.trunkEnd === null ? s.trunk : s.trunk + (s.trunkEnd - s.trunk) * prog) * RAD;
    const a = 0.6 * stepLen * u;                   // how far the foot gets in front of and behind the hip
    const foot = (ph) => (ph < 0.6
      ? [a * (1 - 2 * ph / 0.6), 0]
      : [a * (-1 + 2 * (ph - 0.6) / 0.4), 0.03 * Math.sin(Math.PI * (ph - 0.6) / 0.4)]);
    const hipX = (s.still ? s.aspect / 2 : (f > 0 ? -0.15 + dist : s.aspect + 0.15 - dist));
    const hip = [hipX, ground + hipH];
    const leg = (ph) => {
      const [rx, lift] = foot(ph);
      const an = [hip[0] + f * rx, ground + lift];
      const dx = an[0] - hip[0], dy = an[1] - hip[1];
      const d = Math.min(Math.hypot(dx, dy), 2 * u - 1e-6);
      const h = Math.sqrt(Math.max(0, u * u - (d / 2) * (d / 2)));
      let px = dy / d, py = -dx / d;
      if (px * f < 0) { px = -px; py = -py; }
      return { an, kn: [hip[0] + dx / 2 + px * h, hip[1] + dy / 2 + py * h] };
    };
    const near = leg(phase), far = leg((phase + 0.5) % 1);
    const sh = [hip[0] + f * 0.125 * Math.cos(trunk), hip[1] + 0.125 * Math.sin(trunk)];
    const wr = [sh[0] + f * armReach * Math.cos(10 * RAD), sh[1] - armReach * Math.sin(10 * RAD)];
    const drop = Math.sqrt(Math.max(0, 0.0675 * 0.0675 - (armReach / 2) * (armReach / 2)));
    const el = [(sh[0] + wr[0]) / 2, (sh[1] + wr[1]) / 2 - drop];
    const nose = [sh[0] + f * 0.035, sh[1] + 0.02];

    const fr = emptyFrame(time);
    const inShot = (p) => p[0] >= 0 && p[0] <= s.aspect;
    const nearIsLeft = !s.facingRight;
    const set = (name, p, farP) => {
      const ids = { an: [J.lAn, J.rAn], kn: [J.lKn, J.rKn], hip: [J.lHip, J.rHip], sh: [J.lSh, J.rSh], el: [J.lEl, J.rEl], wr: [J.lWr, J.rWr] }[name];
      const A = nearIsLeft ? ids[0] : ids[1], B = nearIsLeft ? ids[1] : ids[0];
      if (inShot(p)) fr.p[A] = [p[0] + rand(), p[1] + rand(), 0.9];
      if (inShot(farP)) fr.p[B] = [farP[0] + rand(), farP[1] + rand(), 0.1];     // far side: seen, but never preferred
    };
    set('an', near.an, far.an); set('kn', near.kn, far.kn);
    set('hip', hip, hip); set('sh', sh, sh); set('el', el, el); set('wr', wr, wr);
    if (inShot(nose)) fr.p[J.nose] = [nose[0] + rand(), nose[1] + rand(), 0.9];
    frames.push(fr);

    if (s.still) { if (time > 8) break; phase = (phase + s.stepRate / 120 / s.fps) % 1; continue; }
    if (dist >= width) break;
    const stop = stops.find((x) => moved >= x.at && x.left > 0);
    if (stop) { stop.left -= 1 / s.fps; continue; }
    moved += 1 / s.fps;
    phase = (phase + s.stepRate / 120 / s.fps) % 1;
    dist += stepLen * u * s.stepRate / 60 / s.fps;
  }
  return { aspect: s.aspect, frames };
}

export const SLED_PUSH_SAMPLE_FRESH = sledPushSet({ seed: 61, stepRate: 96, stepLen: 1.5, trunk: 38 });
export const SLED_PUSH_SAMPLE_TIRED = sledPushSet({ seed: 63, stepRate: 84, stepLen: 1.35, stepLenEnd: 1.0, trunk: 40, trunkEnd: 58, stops: [{ at: 6.5, seconds: 2.5 }] });
