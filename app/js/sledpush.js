// Sled push, from a fixed side-on phone that the athlete pushes past.
//
// There is no published "correct" shin or trunk angle for a sled push, so this judge
// does not call anything a fault. It measures: shin angle as the foot lands, trunk
// angle, which of the three arm positions is used, step rate, step length, speed and
// stops. Then it looks at what changed inside the clip, and the app compares the
// numbers with earlier clips. It cannot see the sled or the load.

import { Stats, nearSide, sideJoint, angle, fps as trackFps, LOOP_STEPS, shinCm } from './pose.js';
import { peaks, deg } from './signal.js';

export const SLED_PUSH_RULES = {
  riseBy: 8,          // degrees more upright than your own start before a stride is marked
  shortBy: 0.15,      // steps this much shorter late than early count as shortening
  stopBelow: 0.2,     // slower than this share of your moving speed = stopped
  stopFor: 0.6,       // seconds
  straightElbow: 150, // elbow angle above this = straight arms
  contactHand: 0.7,   // hands closer to the shoulder than this many shin lengths = full contact
};

export const PUSH_POSITIONS = { straight: 'Straight arms', bent: 'Bent arms', contact: 'Full contact' };

/** Speed of one stride in m/s: two steps of `len` cm over `period` seconds. */
const strideSpeed = (s) => (s.period > 0 ? (2 * s.len) / 100 / s.period : 0);

export function analyseSledPush(track, rules = SLED_PUSH_RULES) {
  const frames = track.frames;
  const side = nearSide(track);
  const out = {
    station: 'sledPush', tracked: 0, retake: null, strides: [], stops: [], side, facingRight: true,
    speed: 0, stepRate: 0, stepLen: 0, trunk: 0, shin: 0, position: null, stopTotal: 0, periodSD: 0,
    earlyTrunk: null, lateTrunk: null, earlyLen: null, lateLen: null, earlyRate: null, lateRate: null,
    earlySpeed: null, lateSpeed: null,
  };
  const fail = (why) => { out.retake = why; return out; };
  const short = 'I only saw you for a moment. Stand the phone still, side-on to the lane and far enough back that several metres of it are in shot.';
  if (frames.length < 30) return fail('That clip is too short to judge. Film at least one full push past the phone.');

  // 1. Joints per frame. Unlike the other stations the athlete walks in and out of shot,
  //    so keep track of which frames really saw them.
  const n = frames.length, t = frames.map((f) => f.t);
  const keys = ['hip', 'kn', 'an', 'sh', 'el', 'wr'];
  const raw = {};
  for (const k of keys) raw[k] = { x: [], y: [] };
  const valid = [], arms = [];
  for (const f of frames) {
    const p = {};
    for (const k of keys) { p[k] = sideJoint(f, side, k); raw[k].x.push(p[k] ? p[k][0] : null); raw[k].y.push(p[k] ? p[k][1] : null); }
    valid.push(!!(p.hip && p.kn && p.an && p.sh));
    arms.push(!!(p.el && p.wr));
  }
  out.tracked = valid.filter(Boolean).length / n;
  const rate = trackFps(track);
  const half = Math.max(1, Math.round(0.07 * rate));
  const P = {};
  for (const k of keys) P[k] = { x: Stats.smooth(Stats.fillGaps(raw[k].x), half), y: Stats.smooth(Stats.fillGaps(raw[k].y), half) };

  // 2. Passes: stretches where the athlete was in shot, bridging blips of up to 0.3 s.
  const runs = [];
  const gapMax = Math.round(0.3 * rate);
  let start = -1, last = -1;
  for (let i = 0; i < n; i++) {
    if (!valid[i]) continue;
    if (start < 0) start = i;
    else if (i - last > gapMax) { runs.push([start, last]); start = i; }
    last = i;
  }
  if (start >= 0) runs.push([start, last]);
  const passes = runs.filter(([a, b]) => t[b] - t[a] >= 1.0);
  if (!passes.length || passes.reduce((s, [a, b]) => s + t[b] - t[a], 0) < 2) return fail(short);

  const shins = [];
  for (let i = 0; i < n; i++) if (valid[i]) shins.push(Math.hypot(P.kn.x[i] - P.an.x[i], P.kn.y[i] - P.an.y[i]));
  const unit = Stats.median(shins);
  if (!(unit > 0.02)) return fail("You're too small in the frame. Move the phone a little closer.");

  // 3. Each pass: direction, speed, stops, strides.
  const moving = [];
  let sawTravel = false, facing = 0;
  for (const [a, b] of passes) {
    const dx = P.hip.x[b] - P.hip.x[a];
    if (Math.abs(dx) / unit < 1.5) continue;              // stood in shot without going anywhere
    sawTravel = true;
    const f = dx >= 0 ? 1 : -1;
    facing += dx;
    const w = Math.max(1, Math.round(0.25 * rate));
    const speed = [];
    for (let i = a; i <= b; i++) {
      const i0 = Math.max(a, i - w), i1 = Math.min(b, i + w);
      speed.push((P.hip.x[i1] - P.hip.x[i0]) * f / unit / Math.max(1e-6, t[i1] - t[i0]));
    }
    const ref = Stats.percentile(speed, 0.75);
    const stopped = speed.map((v) => v < rules.stopBelow * ref);
    const stops = [];
    for (let i = a, s = -1; i <= b + 1; i++) {
      const on = i <= b && stopped[i - a];
      if (on && s < 0) s = i;
      if (!on && s >= 0) { if (t[i - 1] - t[s] >= rules.stopFor) stops.push([s, i - 1]); s = -1; }
    }
    for (const [s, e] of stops) out.stops.push({ t: t[s], seconds: t[e] - t[s] });
    for (let i = a; i <= b; i++) if (!stopped[i - a]) moving.push(speed[i - a]);

    const rel = [];
    for (let i = a; i <= b; i++) rel.push((P.an.x[i] - P.hip.x[i]) * f / unit);     // foot in front of the hip
    const { tops, range } = peaks(rel);
    if (range < 0.5) continue;
    for (let k = 0; k + 1 < tops.length; k++) {
      const i0 = a + tops[k], i1 = a + tops[k + 1];
      const trunk = [];
      for (let i = i0; i <= i1; i++) trunk.push(deg(Math.atan2(P.sh.y[i] - P.hip.y[i], (P.sh.x[i] - P.hip.x[i]) * f)));
      const hasStop = stops.some(([s, e]) => s <= i1 && e >= i0);
      out.strides.push({
        id: out.strides.length, t: t[i0], period: t[i1] - t[i0], hasStop, afterBreak: false, faults: [],
        trunk: Stats.median(trunk),
        shin: deg(Math.atan2(P.kn.y[i0] - P.an.y[i0], (P.kn.x[i0] - P.an.x[i0]) * f)),
        len: (P.hip.x[i1] - P.hip.x[i0]) * f / unit / 2 * (shinCm() / 100) * 100,       // centimetres a step
        verdict: 'good',
      });
    }
  }
  if (!sawTravel) return fail("I couldn't see you moving across the shot. Keep the phone still and push past it, rather than having someone follow you.");
  const S = out.strides;
  if (S.length < 3) return fail("I couldn't find enough steps. Stand the phone further back so at least six steps are in shot, side-on.");
  out.facingRight = facing >= 0;

  // 4. Summary.
  S.forEach((s, i) => { if (i > 0 && S[i - 1].hasStop) s.afterBreak = true; });
  const clean = S.filter((s) => !s.hasStop);
  const use = clean.length >= 2 ? clean : S;
  const period = Stats.median(use.map((s) => s.period));
  out.stepRate = 120 / period;
  out.periodSD = Stats.sd(use.map((s) => s.period));
  out.stepLen = Stats.median(use.map((s) => s.len));
  out.speed = Stats.median(moving) * (shinCm() / 100);
  out.trunk = Stats.median(S.map((s) => s.trunk));
  out.shin = Stats.median(S.map((s) => s.shin));
  out.stopTotal = out.stops.reduce((x, s) => x + s.seconds, 0);
  for (const s of S) s.speed = strideSpeed(s);

  const elbows = [], hands = [];
  for (let i = 0; i < n; i++) {
    if (!valid[i] || !arms[i]) continue;
    elbows.push(angle([P.sh.x[i], P.sh.y[i]], [P.el.x[i], P.el.y[i]], [P.wr.x[i], P.wr.y[i]]));
    hands.push(Math.hypot(P.wr.x[i] - P.sh.x[i], P.wr.y[i] - P.sh.y[i]) / unit);
  }
  if (elbows.length >= shins.length * 0.5) {
    const el = Stats.median(elbows), hand = Stats.median(hands);
    out.position = el > rules.straightElbow ? 'straight' : hand < rules.contactHand ? 'contact' : 'bent';
  }

  // Against your own start: strides where you had come up by more than a few degrees.
  const lead = S.slice(0, Math.max(2, Math.floor(S.length / 3)));
  const base = Stats.median(lead.map((s) => s.trunk));
  for (const s of S) if (s.trunk > base + rules.riseBy) { s.verdict = 'close'; s.faults.push('rise'); }

  if (S.length >= 4) {
    const part = S.length >= 9 ? Math.floor(S.length / 3) : Math.floor(S.length / 2);
    const early = S.slice(0, part), late = S.slice(-part);
    const moved = (list) => { const m = list.filter((s) => !s.hasStop); return m.length ? m : list; };
    out.earlyTrunk = Stats.mean(early.map((s) => s.trunk));
    out.lateTrunk = Stats.mean(late.map((s) => s.trunk));
    out.earlyLen = Stats.mean(moved(early).map((s) => s.len));
    out.lateLen = Stats.mean(moved(late).map((s) => s.len));
    out.earlyRate = 120 / Stats.mean(moved(early).map((s) => s.period));
    out.lateRate = 120 / Stats.mean(moved(late).map((s) => s.period));
    out.earlySpeed = Stats.mean(moved(early).map((s) => s.speed));
    out.lateSpeed = Stats.mean(moved(late).map((s) => s.speed));
  }
  return out;
}

/** One typical stride for the ghost overlay, with the hips held still so the figure walks on the spot. */
export function sledPushLoop(track, a) {
  const usable = a.strides.filter((s) => !s.hasStop);
  if (!usable.length) return null;
  const s = usable.reduce((b, x) => (Math.abs(x.trunk - a.trunk) < Math.abs(b.trunk - a.trunk) ? x : b));
  const win = track.frames.filter((f) => f.t >= s.t && f.t <= s.t + s.period && sideJoint(f, a.side, 'hip') && sideJoint(f, a.side, 'an') && sideJoint(f, a.side, 'kn'));
  if (win.length < 3) return null;
  const unit = Stats.median(win.map((f) => { const k = sideJoint(f, a.side, 'kn'), an = sideJoint(f, a.side, 'an'); return Math.hypot(k[0] - an[0], k[1] - an[1]); }));
  const floor = Math.min(...win.map((f) => sideJoint(f, a.side, 'an')[1]));
  if (!(unit > 0)) return null;
  const flip = a.facingRight ? 1 : -1;
  const out = [];
  for (let i = 0; i < LOOP_STEPS; i++) {
    const f = win[Math.min(win.length - 1, Math.round(i * (win.length - 1) / (LOOP_STEPS - 1)))];
    const hipX = sideJoint(f, a.side, 'hip')[0];
    out.push(f.p.map((p) => (p && p[2] >= 0.15 ? [+(((p[0] - hipX) / unit) * flip).toFixed(3), +((p[1] - floor) / unit).toFixed(3), +p[2].toFixed(2)] : null)));
  }
  return out;
}

export function coachSledPush(a) {
  const n = a.strides.length;
  const rise = a.earlyTrunk === null ? 0 : a.lateTrunk - a.earlyTrunk;
  const shorter = a.earlyLen === null || a.earlyLen <= 0 ? 0 : 1 - a.lateLen / a.earlyLen;
  const position = a.position ? PUSH_POSITIONS[a.position].toLowerCase() : null;

  const candidates = [];
  if (a.stops.length) {
    candidates.push({
      key: 'stops', size: 30 + 5 * a.stopTotal,
      title: 'Keep the sled moving',
      why: `You stopped ${a.stops.length === 1 ? 'once' : `${a.stops.length} times`}, for ${a.stopTotal.toFixed(1)} seconds in total. A stopped sled is the heaviest it gets: every restart costs more than slowing down would have.`,
      cue: 'Slow your steps before you stop them. Small steps still count.',
      drill: 'Next session: push the same load for the same distance at a pace you can hold without a single stop, then build the pace from there.',
    });
  }
  if (rise >= SLED_PUSH_RULES.riseBy) {
    candidates.push({
      key: 'rise', size: 20 + rise,
      title: 'Stay as low as you started',
      why: `Your trunk came up by about ${Math.round(rise)} degrees between the start and the end of the clip. The more upright you get, the more of your push goes down into the floor rather than along it.`,
      cue: 'Eyes on the floor a metre ahead. Hips stay behind your shoulders.',
      drill: 'Next session: film the last length of a hard set and compare the trunk angle with this clip.',
    });
  }
  if (shorter >= SLED_PUSH_RULES.shortBy) {
    candidates.push({
      key: 'short', size: 15 + shorter * 60,
      title: 'Hold your step length',
      why: `Your steps went from about ${Math.round(a.earlyLen)} cm to ${Math.round(a.lateLen)} cm. Shorter steps at the same rate mean the sled is slowing down.`,
      cue: 'Push the floor away behind you. Finish each step before the next.',
      drill: 'Next session: lay a marker every 60 cm for five metres and step to the markers under load.',
    });
  }
  const top = candidates.reduce((b, c) => (!b || c.size > b.size ? c : b), null);
  const fix = top
    ? { key: top.key, title: top.title, why: top.why, cue: top.cue, drill: top.drill, secondsPer100: 0 }
    : {
      key: 'none', title: 'Nothing changed. Now compare',
      why: `You held your position and your steps from start to finish${position ? `, pushing with ${position}` : ''}. Nobody has published a best shin or trunk angle for the sled push, so these numbers are for comparing against your next clip.`,
      cue: 'Same shape, heavier or later.',
      drill: 'Next session: film the same push at race load after a 1 km run, then lay the two clips over each other.',
      secondsPer100: 0,
    };

  const rhythm = a.stepRate > 0 ? Math.min(10, (a.periodSD / (120 / a.stepRate)) * 40) : 0;
  const score = Math.min(100, Math.max(0, Math.round(
    100 - Math.min(30, a.stops.length * 8 + a.stopTotal * 2) - Math.min(20, Math.max(0, rise - 3) * 1.5)
    - Math.min(15, Math.max(0, shorter) * 60) - rhythm)));

  let fatigueKey = null, fatigueLine = null;
  if (a.earlyTrunk !== null) {
    const signs = [];
    if (rise >= 5) signs.push({ key: 'rise', size: rise / 5, line: `Your position went first: your trunk came up from ${Math.round(a.earlyTrunk)} to ${Math.round(a.lateTrunk)} degrees.` });
    if (shorter >= 0.1) signs.push({ key: 'short', size: shorter / 0.1, line: `Your step length went first: from ${Math.round(a.earlyLen)} cm to ${Math.round(a.lateLen)} cm.` });
    if (a.earlyRate - a.lateRate > 8) signs.push({ key: 'pace', size: (a.earlyRate - a.lateRate) / 8, line: `Your step rate went first: from ${Math.round(a.earlyRate)} to ${Math.round(a.lateRate)} steps a minute.` });
    const first = signs.reduce((b, s) => (!b || s.size > b.size ? s : b), null);
    if (first) { fatigueKey = first.key; fatigueLine = first.line; }
    else fatigueLine = 'Nothing broke down across this clip. Film a heavier or later push to find your limit.';
  }
  const stopsText = a.stops.length ? `, ${a.stops.length} stop${a.stops.length === 1 ? '' : 's'}` : ', no stops';
  return { score, verdictLine: `${n * 2} steps${stopsText}`, fix, fatigueKey, fatigueLine };
}
