// Rowing, from a side-on clip.
//
// There is no rep standard on the rower, so nothing here is a "no-rep". The judge
// checks each stroke for the order things happen in (legs, then body, then arms on
// the drive; arms, body, then knees on the way back), the positions at the catch and
// the finish, and the rhythm. It cannot see the monitor, so it knows nothing about pace.

import { Stats, nearSide, sideJoint, angle, fps as trackFps, cutLoop } from './pose.js';

/** First-pass thresholds. They need checking against real clips scored by a coach. */
export const ROWING_RULES = {
  armsBefore: 0.6,     // arms bending before the legs are this far through the push = early arms
  bodyBefore: 0.3,     // back opening before the legs are this far through the push = early body
  bodyOverBy: 0.4,     // on the way back, the body must be this far over before the knees bend
  shinPast: 8,         // degrees the shin may pass vertical at the catch
  laybackMax: 35,      // degrees of lean back at the finish before it counts as too much
  laybackMin: 2,       // less than this and the body never opened
  rushBelow: 1.1,      // recovery shorter than this many drives = rushing the slide
  minTracked: 0.5,
};

const deg = (rad) => rad * 180 / Math.PI;

export function analyseRowing(track, rules = ROWING_RULES) {
  const frames = track.frames;
  const side = nearSide(track);
  const out = {
    station: 'rowing', tracked: 0, retake: null, strokes: [], side, facingRight: true,
    rate: 0, ratio: 0, drive: 0, periodSD: 0, shares: {},
    earlyRate: null, lateRate: null, earlyRatio: null, lateRatio: null,
  };
  const fail = (why) => { out.retake = why; return out; };
  if (frames.length < 30) return fail('That clip is too short to judge. Film at least ten strokes.');

  // 1. Joint positions per frame, gaps bridged and lightly smoothed.
  const keys = ['hip', 'kn', 'an', 'sh', 'el', 'wr'];
  const raw = {};
  for (const k of keys) raw[k] = { x: [], y: [], n: 0 };
  let core = 0;
  for (const f of frames) {
    let all = true;
    for (const k of keys) {
      const p = sideJoint(f, side, k);
      raw[k].x.push(p ? p[0] : null);
      raw[k].y.push(p ? p[1] : null);
      if (p) raw[k].n++;
      else if (k === 'hip' || k === 'kn' || k === 'an' || k === 'sh') all = false;
    }
    if (all) core++;
  }
  out.tracked = core / frames.length;
  if (out.tracked < rules.minTracked) {
    return fail('I lost you for too much of that clip. Film side-on, level with the seat, with the whole machine and your whole body in frame.');
  }
  const rate = trackFps(track);
  const half = Math.max(1, Math.round(0.07 * rate));
  const P = {};
  for (const k of keys) {
    P[k] = { x: Stats.smooth(Stats.fillGaps(raw[k].x), half), y: Stats.smooth(Stats.fillGaps(raw[k].y), half) };
  }
  const armsKnown = raw.el.n >= frames.length * 0.5 && raw.wr.n >= frames.length * 0.5;
  const n = frames.length;
  const t = frames.map((f) => f.t);

  const shinLen = [];
  let facing = 0;
  for (let i = 0; i < n; i++) {
    shinLen.push(Math.hypot(P.kn.x[i] - P.an.x[i], P.kn.y[i] - P.an.y[i]));
    facing += P.an.x[i] - P.hip.x[i];
  }
  const unit = Stats.median(shinLen);
  if (!(unit > 0.02)) return fail("You're too small in the frame. Move the phone closer.");
  const f = facing >= 0 ? 1 : -1;
  out.facingRight = f > 0;

  // 2. Signals.
  const seat = [], elbow = [], lean = [], shin = [], handle = [];
  for (let i = 0; i < n; i++) {
    seat.push((P.an.x[i] - P.hip.x[i]) * f / unit);                       // small at the catch, large at the finish
    handle.push((P.an.x[i] - P.wr.x[i]) * f / unit);                      // how far the hands are behind the feet
    elbow.push(angle([P.sh.x[i], P.sh.y[i]], [P.el.x[i], P.el.y[i]], [P.wr.x[i], P.wr.y[i]]));
    lean.push(deg(Math.atan2((P.sh.x[i] - P.hip.x[i]) * f, P.sh.y[i] - P.hip.y[i])));   // + is leaning towards the feet
    shin.push(deg(Math.atan2((P.kn.x[i] - P.an.x[i]) * f, P.kn.y[i] - P.an.y[i])));      // + is knee past the ankle
  }

  // 3. Find the catches: the lowest point of each visit to the front of the slide.
  const lo = Stats.percentile(seat, 0.05), hi = Stats.percentile(seat, 0.95);
  if (hi - lo < 0.5) {
    return fail("I couldn't see the seat moving up and down the slide. Film side-on, and include some full strokes.");
  }
  const mid = lo + 0.5 * (hi - lo);
  const catches = [];
  let cur = -1;
  for (let i = 0; i < n; i++) {
    if (seat[i] < mid) {
      if (cur < 0 || seat[i] < seat[cur]) cur = i;
    } else if (cur >= 0) { catches.push(cur); cur = -1; }
  }
  if (cur >= 0) catches.push(cur);

  // 4. Judge each stroke, catch to catch.
  for (let k = 0; k + 1 < catches.length; k++) {
    const c0 = catches[k], c1 = catches[k + 1];
    if (t[c1] - t[c0] > 8) continue;                     // a stop, not a stroke
    let fin = c0, sMaxI = c0;
    for (let i = c0; i <= c1; i++) {
      if (seat[i] > seat[sMaxI]) sMaxI = i;
      if (armsKnown ? handle[i] > handle[fin] : seat[i] > seat[fin]) fin = i;
    }
    // Real rowers often sit still at the finish. Take the moment the hands (or seat)
    // first arrive there, not a random frame during the pause.
    {
      const sig = armsKnown ? handle : seat;
      const reach = sig[fin] - 0.05 * (sig[fin] - sig[c0]);
      for (let i = c0; i <= fin; i++) if (sig[i] >= reach) { fin = i; break; }
    }
    const drive = t[fin] - t[c0], recovery = t[c1] - t[fin];
    const travel = seat[sMaxI] - seat[c0];
    if (drive < 0.15 || recovery < 0.15 || travel < 0.3) continue;
    const L = (i) => (seat[i] - seat[c0]) / travel;
    // How far through the leg push were you when `progress` first reached a quarter?
    // Read between frames, so a low frame rate doesn't shift the answer.
    const legsWhen = (progress) => {
      for (let i = c0; i <= fin; i++) {
        const v = progress(i);
        if (v >= 0.25) {
          if (i === c0) return 0;
          const prev = progress(i - 1);
          const w = v > prev ? (0.25 - prev) / (v - prev) : 1;
          return Math.max(0, Math.min(1, L(i - 1) + (L(i) - L(i - 1)) * w));
        }
      }
      return null;
    };

    // Arms: how far through the leg push were you when the elbows started to bend?
    let armsAt = null;
    let eMax = -Infinity, eMin = Infinity;
    if (armsKnown) {
      for (let i = c0; i <= fin; i++) eMax = Math.max(eMax, elbow[i]);
      for (let i = c0; i <= c1; i++) eMin = Math.min(eMin, elbow[i]);
      if (eMax - eMin >= 25) {
        armsAt = legsWhen((i) => (eMax - elbow[i]) / (eMax - eMin));
      }
    }
    // Body: how far through the leg push were you when the back started to open?
    let bodyAt = null;
    const swing = lean[c0] - lean[fin];
    if (swing >= 10) {
      bodyAt = legsWhen((i) => (lean[c0] - lean[i]) / swing);
    }
    // Way back: when the knees start to bend, are the arms out and the body over?
    let kneesEarly = false, kneesBody = null, kneesArms = null;
    const back = lean[c1] - lean[fin];
    for (let i = fin + 1; i <= c1; i++) {
      if (L(i) <= 0.85) {
        const bodyOver = back >= 10 ? (lean[i] - lean[fin]) / back : 1;
        const armsBent = armsKnown && eMax - eMin >= 25 ? (eMax - elbow[i]) / (eMax - eMin) : 0;
        kneesEarly = bodyOver < rules.bodyOverBy || armsBent > 0.35;
        kneesBody = bodyOver; kneesArms = armsBent;
        break;
      }
    }
    const layback = -lean[fin];
    const faults = [];
    if (armsAt !== null && armsAt < rules.armsBefore) faults.push('arms');
    if (bodyAt !== null && bodyAt < rules.bodyBefore) faults.push('body');
    if (kneesEarly) faults.push('knees');
    if (shin[c0] > rules.shinPast) faults.push('over');
    if (layback > rules.laybackMax) faults.push('layback');
    if (layback < rules.laybackMin) faults.push('closed');
    if (recovery / drive < rules.rushBelow) faults.push('rush');
    out.strokes.push({
      id: out.strokes.length, t: t[c0], tFinish: t[fin], drive, recovery, ratio: recovery / drive,
      armsAt, bodyAt, kneesEarly, kneesBody, kneesArms, shin: shin[c0], layback, faults,
      verdict: faults.length === 0 ? 'good' : faults.length === 1 ? 'close' : 'noRep',
    });
  }
  if (out.strokes.length < 4) {
    return fail("I couldn't find enough full strokes in that clip. Film at least ten strokes, side-on.");
  }

  // 5. Summary.
  const S = out.strokes;
  const periods = S.map((s) => s.drive + s.recovery);
  const period = Stats.median(periods);
  out.rate = 60 / period;
  out.periodSD = Stats.sd(periods);
  out.ratio = Stats.median(S.map((s) => s.ratio));
  out.drive = Stats.median(S.map((s) => s.drive));
  for (const key of ['arms', 'body', 'knees', 'over', 'layback', 'closed', 'rush']) {
    out.shares[key] = S.filter((s) => s.faults.includes(key)).length / S.length;
  }
  if (S.length >= 9) {
    const third = Math.floor(S.length / 3);
    const early = S.slice(0, third), late = S.slice(-third);
    out.earlyRate = 60 / Stats.mean(early.map((s) => s.drive + s.recovery));
    out.lateRate = 60 / Stats.mean(late.map((s) => s.drive + s.recovery));
    out.earlyRatio = Stats.mean(early.map((s) => s.ratio));
    out.lateRatio = Stats.mean(late.map((s) => s.ratio));
  }
  return out;
}

export const rowClean = (a) => a.strokes.filter((s) => s.faults.length === 0).length;

/** Cut the stroke closest to the clip's typical rhythm, for the ghost overlay. */
export function rowingLoop(track, a) {
  if (!a.strokes.length) return null;
  const s = a.strokes.reduce((b, x) => (Math.abs(x.ratio - a.ratio) < Math.abs(b.ratio - a.ratio) ? x : b));
  return cutLoop(track, a.side, a.facingRight, s.t, s.t + s.drive + s.recovery);
}

export const FAULT_NAMES = {
  arms: 'Arms early', body: 'Back early', knees: 'Knees early', over: 'Over-reaching',
  layback: 'Leaning back too far', closed: 'Not opening up', rush: 'Rushing the slide',
};

const WEIGHT = { arms: 30, knees: 22, rush: 22, body: 18, over: 12, layback: 10, closed: 10 };

export function coachRowing(a) {
  const n = a.strokes.length;
  const count = (key) => a.strokes.filter((s) => s.faults.includes(key)).length;
  // Averages are taken over the strokes that had the fault, not the whole piece.
  const avg = (key, fault) => Stats.mean(a.strokes.filter((s) => s.faults.includes(fault)).map((s) => s[key]).filter((v) => v !== null));
  const texts = {
    arms: () => ({
      title: 'Legs first, arms last',
      why: `On ${count('arms')} of your ${n} strokes your arms started pulling when your legs were only about ${Math.round(avg('armsAt', 'arms') * 100)}% through the push. Your arms are doing work your legs should be doing, and they tire first.`,
      cue: 'Arms stay long like ropes until your legs are nearly flat.',
      drill: 'Next session: 10 strokes legs only, 10 with legs and body, 10 full strokes. Three rounds, easy pace.',
    }),
    body: () => ({
      title: 'Hold your body until the legs are down',
      why: `On ${count('body')} of your ${n} strokes your back started to open almost as soon as you pushed. The legs are the strongest part of the stroke, so let them go first.`,
      cue: 'Push the machine away with your feet. Shoulders stay in front of your hips until the legs are nearly flat.',
      drill: 'Next session: 3 lots of 15 legs-only strokes, body angle fixed, then row normally for a minute.',
    }),
    knees: () => ({
      title: 'Hands away before the knees come up',
      why: `On ${count('knees')} of your ${n} strokes your knees started to bend before your arms were out and your body was over. That makes the handle climb over your knees and rushes the way back.`,
      cue: 'Arms, body, then slide.',
      drill: 'Next session: 2 minutes of pause strokes. Stop for one second with arms straight and body over, then let the knees bend.',
    }),
    rush: () => ({
      title: 'Slow the slide',
      why: `Your way back took ${a.ratio.toFixed(1)} times as long as your push. Aim for nearer twice as long: the way back is your rest, and rushing it costs you breath without moving the boat.`,
      cue: 'Push fast, come back slow. Count "one" out, "two, three" back.',
      drill: 'Next session: 3 lots of 2 minutes at 22 strokes a minute, pushing just as hard each stroke.',
    }),
    over: () => ({
      title: 'Stop at shins vertical',
      why: `On ${count('over')} of your ${n} strokes your knees went past your ankles at the front, by about ${Math.round(avg('shin', 'over'))} degrees on average. That is a weak place to push from.`,
      cue: 'Stop when your shins are upright.',
      drill: 'Next session: row 2 minutes looking at your shins in a mirror or your phone, stopping each stroke at upright.',
    }),
    layback: () => ({
      title: 'Lean back less at the finish',
      why: `On ${count('layback')} of your ${n} strokes you leaned back about ${Math.round(avg('layback', 'layback'))} degrees. A small lean is enough, and the extra costs you time getting back up.`,
      cue: 'Finish tall, shoulders just behind your hips.',
      drill: 'Next session: 2 minutes at an easy pace, finishing every stroke at "11 o\'clock" and no further.',
    }),
    closed: () => ({
      title: 'Open your body at the finish',
      why: `On ${count('closed')} of your ${n} strokes your shoulders never got behind your hips, so the stroke ended short.`,
      cue: 'Swing back to just past upright before the arms finish.',
      drill: 'Next session: 10 strokes with legs and body only, arms straight, feeling the swing. Then 10 full strokes. Three rounds.',
    }),
  };

  let bestKey = null, bestSize = 0, penalty = 0;
  for (const key of Object.keys(WEIGHT)) {
    const share = a.shares[key] || 0;
    penalty += WEIGHT[key] * share;
    if (share >= 0.25 && WEIGHT[key] * share > bestSize) { bestKey = key; bestSize = WEIGHT[key] * share; }
  }
  const period = 60 / a.rate;
  penalty += Math.min(10, (a.periodSD / period) * 60);
  const score = Math.min(100, Math.max(0, Math.round(100 - penalty)));

  const fix = bestKey
    ? { key: bestKey, ...texts[bestKey](), secondsPer100: 0 }
    : {
      key: 'none', title: 'Nothing leaking. Now test it tired',
      why: 'Your legs, body and arms fired in the right order, and your rhythm held.',
      cue: 'Same stroke, later in the session.',
      drill: "Next session: film the last 300 metres of a hard 1,000. That's where the order falls apart.",
      secondsPer100: 0,
    };

  let fatigueKey = null, fatigueLine = null;
  if (a.earlyRate !== null) {
    const signs = [];
    if (a.earlyRate - a.lateRate > 1.5) {
      signs.push({ key: 'pace', size: (a.earlyRate - a.lateRate) / 1.5, line: `Stroke rate went first: you dropped from ${Math.round(a.earlyRate)} to ${Math.round(a.lateRate)} strokes a minute.` });
    }
    if (a.earlyRatio - a.lateRatio > 0.2) {
      signs.push({ key: 'rush', size: (a.earlyRatio - a.lateRatio) / 0.2, line: 'Rhythm went first: you started rushing the way back as you tired.' });
    }
    const third = Math.floor(n / 3);
    const faultsIn = (list) => Stats.mean(list.map((s) => s.faults.length));
    const fe = faultsIn(a.strokes.slice(0, third)), fl = faultsIn(a.strokes.slice(-third));
    if (fl - fe > 0.4) {
      signs.push({ key: 'order', size: (fl - fe) / 0.4, line: 'Technique went first: your last third had more faults per stroke than your first.' });
    }
    const top = signs.reduce((b, s) => (!b || s.size > b.size ? s : b), null);
    if (top) { fatigueKey = top.key; fatigueLine = top.line; }
    else fatigueLine = 'Nothing broke down across this piece. Film a longer or later one to find your limit.';
  }

  const clean = rowClean(a);
  const verdictLine = `${n} strokes, ${clean === n ? 'all clean' : `${clean} clean`}`;
  return { score, verdictLine, fix, fatigueKey, fatigueLine };
}
