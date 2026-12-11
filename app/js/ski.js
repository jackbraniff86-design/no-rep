// SkiErg, from a side-on clip.
//
// There is no rep standard on the SkiErg, so nothing here is a "no-rep". The judge
// checks each stroke for how the pull is made: hands not too high at the top, the
// trunk folding (a crunch, not arms only, not a squat, not a straight-leg bow), the
// hands coming down with the trunk, a finish beside the thighs. Each fault is a leak:
// energy that doesn't reach the handles, so time lost in the race. The faults follow
// Concept2's list of common SkiErg errors. It cannot see the monitor, so no split.

import { Stats, angle, cutLoop, shinCm } from './pose.js';
import { prepare, peaks, argMin, argMax, progressWhen, rank, deg } from './signal.js';

/** First-pass thresholds. They need checking against real clips scored by a coach. */
export const SKI_RULES = {
  highOver: 0.35,    // shin lengths the hands may start above the nose (Concept2: slightly above the eyes)
  behindOver: 0.3,   // shin lengths the hands may finish behind the hip (Concept2: alongside the thighs)
  leanMin: 25,       // degrees the trunk must fold forward, or it's an arms-only pull
  bowLean: 40,       // a fold this deep with straight legs is a bow (Concept2: hinging with no knee bend)
  buttBack: 1.1,     // shin lengths the hips may sit behind the ankles at the bottom (Concept2: butt too far out)
  bowKnee: 150,      // "straight legs" means the knee never bends past this
  squatKnee: 105,    // knee angle below this is a squat
  handsBy: 0.2,      // with the trunk half folded, the hands must be at least this far down
  minTracked: 0.5,
};

export const SKI_FAULTS = {
  arms: 'Arms only', lag: 'Arms left behind', squat: 'Squatting', bow: 'Bowing',
  high: 'Reaching too high', behind: 'Hands too far back', butt: 'Hips too far back',
};

export function analyseSki(track, rules = SKI_RULES) {
  const out = {
    station: 'ski', tracked: 0, retake: null, strokes: [], side: 'left', facingRight: true,
    rate: 0, ratio: 0, periodSD: 0, lean: 0, shares: {},
    earlyRate: null, lateRate: null, earlyLean: null, lateLean: null,
  };
  const fail = (why) => { out.retake = why; return out; };
  if (track.frames.length < 30) return fail('That clip is too short to judge. Film at least ten strokes.');
  const { side, tracked, P, nose, n, t, unit } = prepare(track, ['hip', 'kn', 'an', 'sh', 'wr']);
  out.side = side; out.tracked = tracked;
  if (tracked < rules.minTracked) {
    return fail('I lost you for too much of that clip. Film side-on with your whole body in frame, hands included at the top of the pull.');
  }
  if (!(unit > 0.02)) return fail("You're too small in the frame. Move the phone closer.");

  let facing = 0;
  for (let i = 0; i < n; i++) facing += (P.wr.x[i] - P.hip.x[i]) + (P.sh.x[i] - P.hip.x[i]);
  const f = facing >= 0 ? 1 : -1;
  out.facingRight = f > 0;

  const hands = [], lean = [], knee = [];
  for (let i = 0; i < n; i++) {
    hands.push((P.wr.y[i] - P.an.y[i]) / unit);                                           // height of the hands
    lean.push(deg(Math.atan2((P.sh.x[i] - P.hip.x[i]) * f, P.sh.y[i] - P.hip.y[i])));     // trunk fold, + is forward
    knee.push(angle([P.hip.x[i], P.hip.y[i]], [P.kn.x[i], P.kn.y[i]], [P.an.x[i], P.an.y[i]]));
  }
  const { tops, range } = peaks(hands);
  if (range < 1.0) return fail("I couldn't see your hands going up and down. Film side-on, and include some full strokes.");

  for (let k = 0; k + 1 < tops.length; k++) {
    const a = tops[k], b = tops[k + 1];
    if (t[b] - t[a] > 6) continue;                               // a stop, not a stroke
    const fin = argMin(hands, a, b);
    const drive = t[fin] - t[a], recovery = t[b] - t[fin];
    const travel = hands[a] - hands[fin];
    if (drive < 0.12 || recovery < 0.12 || travel < 0.8) continue;
    const iLean = argMax(lean, a, b);
    const leanMax = lean[iLean], swing = leanMax - lean[a];
    const kneeMin = knee[argMin(knee, a, b)];
    const hipsBack = (P.an.x[iLean] - P.hip.x[iLean]) * f / unit;
    const reach = nose ? (P.wr.y[a] - nose.y[a]) / unit : (P.wr.y[a] - P.sh.y[a]) / unit - 0.45;
    let behind = -Infinity;
    for (let i = Math.max(a, fin - 1); i <= Math.min(b, fin + 1); i++) behind = Math.max(behind, (P.hip.x[i] - P.wr.x[i]) * f / unit);
    // With the trunk half folded, how far down were the hands?
    const handsAt = swing >= 10
      ? progressWhen((i) => (lean[i] - lean[a]) / swing, (i) => (hands[a] - hands[i]) / travel, a, Math.max(fin, iLean), 0.5)
      : null;
    const faults = [];
    if (leanMax < rules.leanMin) faults.push('arms');
    if (handsAt !== null && handsAt < rules.handsBy) faults.push('lag');
    if (kneeMin < rules.squatKnee) faults.push('squat');
    if (leanMax > rules.bowLean && kneeMin > rules.bowKnee) faults.push('bow');
    if (hipsBack > rules.buttBack) faults.push('butt');
    if (reach > rules.highOver) faults.push('high');
    if (behind > rules.behindOver) faults.push('behind');
    out.strokes.push({
      id: out.strokes.length, t: t[a], drive, recovery, ratio: recovery / drive,
      lean: leanMax, knee: kneeMin, reach, behind, hipsBack, handsAt, faults,
      verdict: faults.length === 0 ? 'good' : faults.length === 1 ? 'close' : 'noRep',
    });
  }
  const S = out.strokes;
  if (S.length < 4) return fail("I couldn't find enough full strokes in that clip. Film at least ten strokes, side-on.");

  const periods = S.map((s) => s.drive + s.recovery);
  out.rate = 60 / Stats.median(periods);
  out.periodSD = Stats.sd(periods);
  out.ratio = Stats.median(S.map((s) => s.ratio));
  out.lean = Stats.median(S.map((s) => s.lean));
  for (const key of Object.keys(SKI_FAULTS)) out.shares[key] = S.filter((s) => s.faults.includes(key)).length / S.length;
  if (S.length >= 9) {
    const third = Math.floor(S.length / 3);
    const early = S.slice(0, third), late = S.slice(-third);
    out.earlyRate = 60 / Stats.mean(early.map((s) => s.drive + s.recovery));
    out.lateRate = 60 / Stats.mean(late.map((s) => s.drive + s.recovery));
    out.earlyLean = Stats.mean(early.map((s) => s.lean));
    out.lateLean = Stats.mean(late.map((s) => s.lean));
  }
  return out;
}

export const skiClean = (a) => a.strokes.filter((s) => s.faults.length === 0).length;

export function skiLoop(track, a) {
  if (!a.strokes.length) return null;
  const s = a.strokes.reduce((b, x) => (Math.abs(x.lean - a.lean) < Math.abs(b.lean - a.lean) ? x : b));
  return cutLoop(track, a.side, a.facingRight, s.t, s.t + s.drive + s.recovery);
}

const WEIGHT = { arms: 26, lag: 24, squat: 16, bow: 16, butt: 14, high: 12, behind: 12 };

export function coachSki(a) {
  const n = a.strokes.length;
  const count = (key) => a.strokes.filter((s) => s.faults.includes(key)).length;
  const avg = (field, fault) => Stats.mean(a.strokes.filter((s) => s.faults.includes(fault)).map((s) => s[field]));
  const texts = {
    arms: () => ({
      title: 'Pull with your body, not your arms',
      why: `On ${count('arms')} of your ${n} strokes your trunk folded only about ${Math.round(avg('lean', 'arms'))} degrees. Your arms and shoulders are doing the pull on their own: small muscles burning energy for little distance, and they fade long before the 1,000 metres are up.`,
      cue: 'Crunch your ribs towards your hips and let your bodyweight drop onto the handles.',
      drill: 'Next session: 3 lots of 15 strokes with your arms locked at a slight bend, moving only by folding at the hips. Then ski normally for a minute.',
    }),
    lag: () => ({
      title: 'Bring your hands down with your body',
      why: `On ${count('lag')} of your ${n} strokes your trunk was half way down while your hands had barely moved. The fold is the strongest part of the pull, and that energy went into nothing.`,
      cue: 'Hands and ribs start together. Keep your elbows bent and the handles close.',
      drill: 'Next session: 2 minutes easy, pausing for a second at the top of each stroke, then starting hands and hips at the same moment.',
    }),
    squat: () => ({
      title: 'Hinge, do not squat',
      why: `On ${count('squat')} of your ${n} strokes your knees bent to about ${Math.round(avg('knee', 'squat'))} degrees. That is a squat, and standing back up from it every stroke is work that does not reach the handles.`,
      cue: 'Hips back, soft knees. Think quarter squat at the most.',
      drill: 'Next session: 3 lots of 20 strokes watching your knees in a mirror or on your phone, keeping them just unlocked.',
    }),
    bow: () => ({
      title: 'Soften your knees',
      why: `On ${count('bow')} of your ${n} strokes you folded about ${Math.round(avg('lean', 'bow'))} degrees with straight legs. That is a bow: it loads your lower back and takes your legs out of the pull.`,
      cue: 'Let your knees bend a little as your hips go back.',
      drill: 'Next session: 3 lots of 20 strokes finishing each one in a quarter squat, chest over your thighs.',
    }),
    butt: () => ({
      title: 'Keep your hips over your feet',
      why: `On ${count('butt')} of your ${n} strokes your hips pushed about ${Math.round(avg('hipsBack', 'butt') * shinCm())} cm behind your ankles. Your weight goes backwards instead of down onto the handles, so you spend energy holding your balance rather than pulling.`,
      cue: 'Crunch down, not back. Hips stay roughly over your heels.',
      drill: 'Next session: 3 lots of 20 strokes standing a few centimetres closer to the machine, feeling your weight drop through the handles.',
    }),
    high: () => ({
      title: 'Start with your hands lower',
      why: `On ${count('high')} of your ${n} strokes your hands started about ${Math.round(avg('reach', 'high') * shinCm())} cm above your nose. Reaching that high adds no useful pull: it costs time and energy and loads your shoulders before the pull begins.`,
      cue: 'Hands just above eye level, elbows bent.',
      drill: 'Next session: 2 minutes easy, stopping your hands at eye level every stroke.',
    }),
    behind: () => ({
      title: 'Finish at your thighs',
      why: `On ${count('behind')} of your ${n} strokes your hands swung about ${Math.round(avg('behind', 'behind') * shinCm())} cm behind your hips. The handles do no work back there, and it is further to come back from.`,
      cue: 'Stop your hands beside your thighs, then go straight back up.',
      drill: 'Next session: 2 minutes easy, brushing your thighs with your thumbs at the finish and going no further.',
    }),
  };

  const { key, penalty } = rank(a.shares, WEIGHT);
  const period = 60 / a.rate;
  const score = Math.min(100, Math.max(0, Math.round(100 - penalty - Math.min(10, (a.periodSD / period) * 60))));
  const fix = key
    ? { key, ...texts[key](), secondsPer100: 0 }
    : {
      key: 'none', title: 'Nothing leaking. Now test it tired',
      why: 'Your trunk did the work, your hands came down with it, and your rhythm held.',
      cue: 'Same stroke, later in the session.',
      drill: "Next session: film the last 300 metres of a hard 1,000. That's where the pull turns into arms only.",
      secondsPer100: 0,
    };

  let fatigueKey = null, fatigueLine = null;
  if (a.earlyRate !== null) {
    const signs = [];
    if (a.earlyRate - a.lateRate > 2) {
      signs.push({ key: 'pace', size: (a.earlyRate - a.lateRate) / 2, line: `Stroke rate went first: you dropped from ${Math.round(a.earlyRate)} to ${Math.round(a.lateRate)} strokes a minute.` });
    }
    if (a.earlyLean - a.lateLean > 8) {
      signs.push({ key: 'body', size: (a.earlyLean - a.lateLean) / 8, line: `Your body went first: your trunk fold shrank from ${Math.round(a.earlyLean)} to ${Math.round(a.lateLean)} degrees, leaving more to your arms.` });
    }
    const third = Math.floor(n / 3);
    const faultsIn = (list) => Stats.mean(list.map((s) => s.faults.length));
    const fe = faultsIn(a.strokes.slice(0, third)), fl = faultsIn(a.strokes.slice(-third));
    if (fl - fe > 0.4) signs.push({ key: 'order', size: (fl - fe) / 0.4, line: 'Technique went first: your last third had more faults per stroke than your first.' });
    const top = signs.reduce((b, s) => (!b || s.size > b.size ? s : b), null);
    if (top) { fatigueKey = top.key; fatigueLine = top.line; }
    else fatigueLine = 'Nothing broke down across this piece. Film a longer or later one to find your limit.';
  }
  const leaks = n - skiClean(a);
  return { score, verdictLine: `${n} strokes, ${leaks === 0 ? 'no energy leaks' : `${leaks} leaking energy`}`, fix, fatigueKey, fatigueLine };
}
