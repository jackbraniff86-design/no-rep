// Sled pull, from a side-on clip of the athlete in their box.
//
// The judge watches the near arm. Each time the hand reaches out and comes back to
// the body is one pull. For each it checks whether the body did the work (leaning or
// sitting back) or the arms did it alone, whether the body started before the arms
// bent, and whether the legs were bent. It also finds the pauses.
// It cannot see the rope, the sled or the lines on the floor.

import { Stats, angle, cutLoop, shinCm } from './pose.js';
import { prepare, peaks, argMin, argMax, progressWhen, rank, deg } from './signal.js';

/** First-pass thresholds. They need checking against real clips scored by a coach. */
export const SLED_PULL_RULES = {
  swingMin: 5,       // degrees the body must lean back during a pull, or it's arms only
  bodyBefore: 0.3,   // arms bending before the body is this far through its lean = early arms
  tallKnee: 160,     // knee angle above this at the start of a pull = standing with straight legs
  sitKnee: 150,      // typical knee angle below this, feet planted = the sit-back style
  minTracked: 0.5,
};

export const SLED_PULL_FAULTS = { arms: 'Arms only', early: 'Arms early', tall: 'Legs straight' };

// The three ways people pull. None is marked right: the style test films one length in each and
// compares the time. Guessed from the clip (feet travelling = walking back; knees bent well below
// standing = sitting back), and the athlete can correct it.
export const PULL_STYLES = { hand: 'Hand over hand', sit: 'Sit back and pull', walk: 'Walk back' };

export function analyseSledPull(track, rules = SLED_PULL_RULES) {
  const out = {
    station: 'sledPull', tracked: 0, retake: null, pulls: [], breaks: [], side: 'left', facingRight: true,
    rate: 0, cycle: 0, cycleSD: 0, restTotal: 0, workTime: 0, swing: 0, walks: false, shares: {},
    earlyRate: null, lateRate: null, rope: 0, lengthTime: 0, style: null, earlyCycle: null, lateCycle: null,
  };
  const fail = (why) => { out.retake = why; return out; };
  if (track.frames.length < 30) return fail('That clip is too short to judge. Film at least one full length of pulling.');
  const { side, tracked, P, share, n, t, unit } = prepare(track, ['hip', 'kn', 'an', 'sh', 'wr']);
  out.side = side; out.tracked = tracked;
  if (tracked < rules.minTracked) {
    return fail('I lost you for too much of that clip. Film side-on with your whole body in frame, and keep other people out of the shot.');
  }
  if (!(unit > 0.02)) return fail("You're too small in the frame. Move the phone closer.");
  const armsKnown = share.el >= 0.5;

  let facing = 0;
  for (let i = 0; i < n; i++) facing += P.wr.x[i] - P.hip.x[i];
  const f = facing >= 0 ? 1 : -1;
  out.facingRight = f > 0;

  const reach = [], body = [], knee = [], elbow = [];
  for (let i = 0; i < n; i++) {
    reach.push((P.wr.x[i] - P.an.x[i]) * f / unit);                                        // hand in front of the feet: follows the rope
    body.push(deg(Math.atan2((P.an.x[i] - P.sh.x[i]) * f, P.sh.y[i] - P.an.y[i])));        // whole-body lean back
    knee.push(angle([P.hip.x[i], P.hip.y[i]], [P.kn.x[i], P.kn.y[i]], [P.an.x[i], P.an.y[i]]));
    elbow.push(angle([P.sh.x[i], P.sh.y[i]], [P.el.x[i], P.el.y[i]], [P.wr.x[i], P.wr.y[i]]));
  }
  const { tops, range } = peaks(reach);
  if (range < 0.5) return fail("I couldn't see your hands reaching out and pulling in. Film side-on, with the arm nearest the camera in view.");
  out.walks = (Stats.percentile(P.an.x, 0.95) - Stats.percentile(P.an.x, 0.05)) / unit > 2;

  for (let k = 0; k + 1 < tops.length; k++) {
    const b = tops[k + 1];
    const end = argMin(reach, tops[k], b);
    const travel = reach[tops[k]] - reach[end];
    if (travel < 0.4) continue;
    // The pull starts when the hand last left the reach position (it may have waited there).
    let a = tops[k];
    for (let i = end; i >= tops[k]; i--) if (reach[i] >= reach[tops[k]] - 0.1 * travel) { a = i; break; }
    const pull = t[end] - t[a];
    if (pull < 0.1) continue;
    const swing = body[argMax(body, a, end)] - body[a];
    let bodyAt = null;
    if (armsKnown && swing >= rules.swingMin) {
      const eMax = elbow[argMax(elbow, a, end)], eMin = elbow[argMin(elbow, a, end)];
      if (eMax - eMin >= 25) {
        bodyAt = progressWhen((i) => (eMax - elbow[i]) / (eMax - eMin), (i) => (body[i] - body[a]) / swing, a, end, 0.25);
      }
    }
    const faults = [];
    if (swing < rules.swingMin) faults.push('arms');
    if (bodyAt !== null && bodyAt < rules.bodyBefore) faults.push('early');
    if (knee[a] > rules.tallKnee) faults.push('tall');
    out.pulls.push({
      id: out.pulls.length, t: t[a], pull, cycle: t[b] - t[a], top: k, swing, bodyAt, knee: knee[a], faults, rope: travel * shinCm(),
      afterBreak: false, verdict: faults.length === 0 ? 'good' : faults.length === 1 ? 'close' : 'noRep',
    });
  }
  const S = out.pulls;
  // A pull's cycle runs from its own start to the start of the next one.
  for (let i = 0; i + 1 < S.length; i++) if (S[i + 1].top === S[i].top + 1) S[i].cycle = S[i + 1].t - S[i].t;
  if (S.length < 4) return fail("I couldn't find enough pulls in that clip. Film at least one full length, side-on.");

  // Pauses: a gap between pulls much longer than this athlete's normal rhythm.
  const median = Stats.median(S.map((s) => s.cycle));
  const limit = Math.max(1.8 * median, median + 1.0);
  const working = [];
  S.forEach((s, i) => {
    if (s.cycle > limit) {
      out.breaks.push({ afterPull: i, t: s.t + median, seconds: s.cycle - median });
      if (S[i + 1]) S[i + 1].afterBreak = true;
    } else working.push(s.cycle);
  });
  out.cycle = working.length ? Stats.median(working) : median;
  out.cycleSD = Stats.sd(working);
  out.rate = 60 / out.cycle;
  out.restTotal = out.breaks.reduce((x, b) => x + b.seconds, 0);
  out.workTime = S.reduce((x, s) => x + s.cycle, 0) - out.restTotal;
  out.swing = Stats.median(S.map((s) => s.swing));
  out.rope = Stats.median(S.map((s) => s.rope));
  // First pull starting to last pull finishing: the time for the length, if the clip holds one whole length.
  out.lengthTime = S[S.length - 1].t + S[S.length - 1].pull - S[0].t;
  const kneeMid = Stats.median(S.map((s) => s.knee));
  out.style = out.walks ? 'walk' : kneeMid < rules.sitKnee ? 'sit' : 'hand';
  for (const key of Object.keys(SLED_PULL_FAULTS)) out.shares[key] = S.filter((s) => s.faults.includes(key)).length / S.length;
  if (S.length >= 9) {
    const third = Math.floor(S.length / 3);
    const pace = (list) => 60 / Stats.mean(list.map((s) => Math.min(s.cycle, limit)));
    out.earlyRate = pace(S.slice(0, third));
    out.lateRate = pace(S.slice(-third));
    out.earlyCycle = 60 / out.earlyRate;
    out.lateCycle = 60 / out.lateRate;
  }
  return out;
}

export const sledPullClean = (a) => a.pulls.filter((s) => s.faults.length === 0).length;
export const sledPullRestShare = (a) => (a.workTime + a.restTotal > 0 ? a.restTotal / (a.workTime + a.restTotal) : 0);

export function sledPullLoop(track, a) {
  const usable = a.pulls.filter((s) => s.cycle < a.cycle * 1.5);
  if (!usable.length) return null;
  const s = usable.reduce((b, x) => (Math.abs(x.swing - a.swing) < Math.abs(b.swing - a.swing) ? x : b));
  return cutLoop(track, a.side, a.facingRight, s.t, s.t + s.cycle);
}

const WEIGHT = { arms: 30, early: 22, tall: 14 };

export function coachSledPull(a) {
  const n = a.pulls.length;
  const count = (key) => a.pulls.filter((s) => s.faults.includes(key)).length;
  const rest = sledPullRestShare(a);
  const texts = {
    arms: () => ({
      title: 'Pull with your hips, not your arms',
      why: `On ${count('arms')} of your ${n} pulls your body barely moved, so your arms and grip did it all. Grip is what gives out first on this station.`,
      cue: 'Sit back into every pull. Arms are hooks that finish it.',
      drill: 'Next session: 2 lengths at a light load, arms kept long, moving the sled only by sitting and leaning back. Then 2 lengths normally.',
    }),
    early: () => ({
      title: 'Hips first, arms finish',
      why: `On ${count('early')} of your ${n} pulls your elbows bent before your body had started to lean back. The big muscles came in late, after your arms had taken the load.`,
      cue: 'Lean, then pull. Keep your arms long until your weight is going back.',
      drill: 'Next session: 2 lengths counting "lean, pull" out loud on every stroke, at a load you can move easily.',
    }),
    tall: () => ({
      title: 'Bend your knees and sit into it',
      why: `On ${count('tall')} of your ${n} pulls your legs were straight when the pull began. Standing tall leaves you nothing to push the floor with.`,
      cue: 'Knees bent, weight in your heels, chest up.',
      drill: 'Next session: 2 lengths starting every pull from a quarter squat. Film it and check the knees.',
    }),
    breaks: () => ({
      title: 'Plan your pauses',
      why: `You stopped ${a.breaks.length} time${a.breaks.length === 1 ? '' : 's'} for ${Math.round(a.restTotal)} seconds in total, which is ${Math.round(rest * 100)}% of the clip. The sled stops dead each time, and starting it again is the hardest pull.`,
      cue: 'Short pause before you need it, hands on the rope, then go.',
      drill: 'Next session: pull in blocks of six with a two-breath pause, and keep that pattern for the whole length.',
    }),
  };

  const ranked = rank(a.shares, WEIGHT);
  let key = ranked.key, size = ranked.size;
  if (a.breaks.length && rest > 0.15 && 40 * rest > size) { key = 'breaks'; size = 40 * rest; }
  const rhythm = a.cycle > 0 ? Math.min(10, (a.cycleSD / a.cycle) * 40) : 0;
  const score = Math.min(100, Math.max(0, Math.round(100 - ranked.penalty - Math.min(20, rest * 60) - rhythm)));
  const fix = key
    ? { key, ...texts[key](), secondsPer100: 0 }
    : {
      key: 'none', title: 'Nothing leaking. Now test it heavy',
      why: 'Your body started every pull, your arms finished it, and you kept moving.',
      cue: 'Same pull, at race load.',
      drill: 'Next session: film a length at race load straight after a 1 km run. That is where the pull turns into arms only.',
      secondsPer100: 0,
    };

  let fatigueKey = null, fatigueLine = null;
  if (a.earlyRate !== null) {
    const signs = [];
    const third = Math.floor(n / 3);
    if (a.earlyRate - a.lateRate > 3) {
      signs.push({ key: 'pace', size: (a.earlyRate - a.lateRate) / 3, line: `Pace went first: you dropped from ${Math.round(a.earlyRate)} to ${Math.round(a.lateRate)} pulls a minute.` });
    }
    const lateBreaks = a.breaks.filter((b) => b.afterPull >= n - third - 1).length;
    if (lateBreaks > 0 && lateBreaks >= a.breaks.length - lateBreaks) {
      signs.push({ key: 'breaks', size: 1 + lateBreaks, line: 'You needed to stop as you tired: your pauses came late in the clip.' });
    }
    const faultsIn = (list) => Stats.mean(list.map((s) => s.faults.length));
    const fe = faultsIn(a.pulls.slice(0, third)), fl = faultsIn(a.pulls.slice(-third));
    if (fl - fe > 0.4) signs.push({ key: 'order', size: (fl - fe) / 0.4, line: 'Technique went first: your last third had more faults per pull than your first.' });
    const top = signs.reduce((b, s) => (!b || s.size > b.size ? s : b), null);
    if (top) { fatigueKey = top.key; fatigueLine = top.line; }
    else fatigueLine = 'Nothing broke down across this clip. Film a heavier or later one to find your limit.';
  }
  const clean = sledPullClean(a);
  return { score, verdictLine: `${n} pulls, ${clean === n ? 'all clean' : `${clean} clean`}`, fix, fatigueKey, fatigueLine };
}
