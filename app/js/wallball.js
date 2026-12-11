// Wall balls, from a side-on clip: the judge pass and the coaching pass.
//
// "Depth" is how far the hip joint sits above the knee joint, in shin lengths.
// Standing is about +1.0, zero is thighs parallel. The standard is hips below
// knees, so a rep needs depth at or below zero at the bottom.
//
// Target height is NOT judged: pose tracking sees the athlete, not the ball.

import { Stats, nearSide, sideJoint, seen, J, fps as trackFps, cutLoop, shinCm } from './pose.js';

/** First-pass thresholds. They need checking against real clips scored by a coach. */
export const WALL_BALL_RULES = {
  noRepBelow: -0.05,   // margin below this is a no-rep (hips clearly above the knees)
  closeBelow: 0.05,    // margin below this (but not a no-rep) is a close call
  throwReach: 0.5,     // wrists must rise this far above the shoulder (shin lengths) to count as a throw
  minTracked: 0.5,     // below this share of tracked frames the clip is not judged
};

/** Shin lengths to centimetres, from the athlete's height (or a 40 cm shin). Only used to make depth readable. */
export const cm = (shins) => Math.round(Math.abs(shins) * shinCm());

export function analyseWallBalls(track, rules = WALL_BALL_RULES) {
  const frames = track.frames;
  const side = nearSide(track);
  const out = {
    station: 'wallBalls', tracked: 0, retake: null, reps: [], breaks: [],
    cycle: 0, cycleSD: 0, workTime: 0, restTotal: 0, marginAvg: 0, marginSD: 0,
    earlyMargin: null, lateMargin: null, earlyCycle: null, lateCycle: null,
    facingRight: true, side,
  };
  const fail = (why) => { out.retake = why; return out; };
  if (frames.length < 20) return fail('That clip is too short to judge. Film at least five reps.');

  // 1. Raw signals per frame.
  const depthRaw = [], shins = [], thighs = [], reachRaw = [];
  let facing = 0, known = 0;
  for (const f of frames) {
    const hip = sideJoint(f, side, 'hip'), knee = sideJoint(f, side, 'kn'), ankle = sideJoint(f, side, 'an');
    if (hip && knee) {
      known++;
      depthRaw.push(hip[1] - knee[1]);
      thighs.push(Math.hypot(hip[0] - knee[0], hip[1] - knee[1]));
      facing += knee[0] - hip[0];
      if (ankle) shins.push(Math.hypot(knee[0] - ankle[0], knee[1] - ankle[1]));
    } else depthRaw.push(null);
    const shoulder = sideJoint(f, side, 'sh');
    const wrists = [seen(f, J.lWr), seen(f, J.rWr)].filter(Boolean);
    reachRaw.push(shoulder && wrists.length ? Math.max(...wrists.map((w) => w[1])) - shoulder[1] : null);
  }
  out.tracked = known / frames.length;
  out.facingRight = facing >= 0;
  if (out.tracked < rules.minTracked) {
    return fail('I lost you for too much of that clip. Film side-on with your whole body in frame, and keep other people out of the shot.');
  }

  // 2. Body scale: shin length, or thigh length if the ankles were hidden.
  const unit = shins.length >= frames.length / 4 ? Stats.median(shins) : Stats.percentile(thighs, 0.9);
  if (!(unit > 0.02)) return fail("You're too small in the frame. Move the phone closer: about three to four metres away.");

  // 3. Clean depth signal. Smoothing rounds off the bottom of each squat and would call
  // good reps high, so depth at the bottom is read from the unsmoothed signal with spikes removed.
  const rate = trackFps(track);
  const half = Math.max(1, Math.round(0.1 * rate));
  const filled = Stats.fillGaps(depthRaw);
  const depth = Stats.smooth(filled, half).map((v) => v / unit);
  const sharp = Stats.despike(filled, 0.15 * unit).map((v) => v / unit);
  const bottomHalf = Math.floor(0.035 * rate);
  const stand = Stats.percentile(depth, 0.9);
  if (!(stand > 0.5)) {
    return fail("I couldn't see you stand up fully. Check the camera is side-on and your feet and head are both in frame.");
  }

  // 4. Find every dip below standing height. A dip still open at the end is unfinished, so not judged.
  const dips = [];
  const enter = 0.85 * stand;
  let cur = null;
  for (let i = 0; i < depth.length; i++) {
    if (depth[i] < enter) {
      if (!cur) cur = { start: i, end: i, bottom: i, min: depth[i] };
      cur.end = i;
      if (depth[i] < cur.min) { cur.min = depth[i]; cur.bottom = i; }
    } else if (cur) { dips.push(cur); cur = null; }
  }

  // 5. Keep the dips that are squats followed by a throw.
  const bottoms = [];
  dips.forEach((d, n) => {
    const secs = frames[d.end].t - frames[d.start].t;
    if (!(d.min < 0.75 * stand) || secs < 0.2) return;
    const tB = frames[d.bottom].t;
    const nextB = n + 1 < dips.length ? frames[dips[n + 1].bottom].t : Infinity;
    const until = Math.min(nextB, tB + 2.5);
    let seenN = 0, total = 0, best = -Infinity;
    for (let j = d.bottom; j < frames.length && frames[j].t <= until; j++) {
      total++;
      if (reachRaw[j] !== null) { seenN++; best = Math.max(best, reachRaw[j] / unit); }
    }
    const armsVisible = total > 0 && seenN / total >= 0.3;
    if (armsVisible && best < rules.throwReach) return;   // a squat with no throw: picking the ball up
    const lo = Math.max(d.start - half, 0), hi = Math.min(d.end + half, sharp.length - 1);
    let at = lo;
    for (let j = lo; j <= hi; j++) if (sharp[j] < sharp[at]) at = j;
    const a = Math.max(lo, at - bottomHalf), b = Math.min(hi, at + bottomHalf);
    bottoms.push({ i: at, depth: Stats.mean(sharp.slice(a, b + 1)) });
  });
  if (!bottoms.length) {
    return fail("I couldn't find any wall ball reps in that clip. Film side-on, whole body in frame, and include the throw.");
  }

  // 6. Cycles and rests.
  const times = bottoms.map((b) => frames[b.i].t);
  const cycles = times.map((t, k) => (k === 0 ? null : t - times[k - 1]));
  const all = cycles.filter((c) => c !== null);
  const rough = Stats.median(all);
  const breakOver = Math.max(1.6 * rough, rough + 1.2);
  const working = all.filter((c) => c <= breakOver);
  out.cycle = working.length ? Stats.median(working) : rough;
  out.cycleSD = Stats.sd(working);
  bottoms.forEach((b, k) => {
    const margin = -b.depth;
    const verdict = margin < rules.noRepBelow ? 'noRep' : margin < rules.closeBelow ? 'close' : 'good';
    const isBreak = (cycles[k] || 0) > breakOver && all.length >= 3;
    if (isBreak) out.breaks.push({ t: times[k - 1], seconds: cycles[k] - out.cycle, afterRep: k });
    out.reps.push({ id: k, t: times[k], margin, verdict, cycle: cycles[k], afterBreak: isBreak });
  });
  out.restTotal = out.breaks.reduce((s, b) => s + b.seconds, 0);
  out.workTime = times[times.length - 1] - times[0];

  // 7. Depth summary and the first-third against last-third split.
  const margins = out.reps.map((r) => r.margin);
  out.marginAvg = Stats.mean(margins);
  out.marginSD = Stats.sd(margins);
  if (out.reps.length >= 6) {
    const third = Math.floor(out.reps.length / 3);
    const early = out.reps.slice(0, third), late = out.reps.slice(-third);
    out.earlyMargin = Stats.mean(early.map((r) => r.margin));
    out.lateMargin = Stats.mean(late.map((r) => r.margin));
    const ec = early.filter((r) => !r.afterBreak && r.cycle !== null).map((r) => r.cycle);
    const lc = late.filter((r) => !r.afterBreak && r.cycle !== null).map((r) => r.cycle);
    if (ec.length && lc.length) { out.earlyCycle = Stats.mean(ec); out.lateCycle = Stats.mean(lc); }
  }
  return out;
}

export const wbNoReps = (a) => a.reps.filter((r) => r.verdict === 'noRep').length;
export const wbClose = (a) => a.reps.filter((r) => r.verdict === 'close').length;
/** Seconds per counted rep including rests and no-reps: the number that matters on race day. */
export function wbSecondsPerCounted(a) {
  const counted = a.reps.length - wbNoReps(a);
  return counted > 0 && a.reps.length > 1 ? (a.workTime + a.cycle) / counted : a.cycle;
}

/** Cut the rep closest to the clip's typical depth, for the ghost overlay. */
export function wallBallLoop(track, a) {
  const ok = a.reps.filter((r) => r.verdict !== 'noRep');
  const pool = ok.length ? ok : a.reps;
  if (!pool.length || !(a.cycle > 0)) return null;
  const target = Stats.median(pool.map((r) => r.margin));
  const rep = pool.reduce((best, r) => (Math.abs(r.margin - target) < Math.abs(best.margin - target) ? r : best));
  return cutLoop(track, a.side, a.facingRight, rep.t - 0.4 * a.cycle, rep.t + 0.6 * a.cycle);
}

// The coaching pass: fixed rules, so the same clip always gets the same answer.
export function coachWallBalls(a) {
  const attempts = a.reps.length, n = Math.max(1, attempts);
  const noReps = wbNoReps(a), close = wbClose(a);
  const noRepRate = noReps / n, closeRate = close / n;
  const fixes = [];

  if (noReps > 0) {
    const late = a.reps.slice(-Math.max(1, Math.floor(attempts / 3))).filter((r) => r.verdict === 'noRep').length;
    const when = late * 2 > noReps && attempts >= 6
      ? 'Most of them came in the last third, when you were tired.'
      : 'They were spread through the set.';
    const worst = Math.min(...a.reps.filter((r) => r.verdict === 'noRep').map((r) => r.margin));
    fixes.push({
      key: 'depth', title: 'Hit depth every rep',
      why: `${noReps} of your ${attempts} reps stopped above parallel, the highest by about ${cm(worst)} cm. ${when} On race day each one is a rep you do twice.`,
      cue: 'Hips below knees, then stand. Feel the bottom before you drive.',
      drill: 'Next session: 3 sets of 15 with a ball or low box behind you, set just below knee height. Touch it on every rep.',
      secondsPer100: noRepRate * 100 * a.cycle,
    });
  }
  if (close > 0) {
    fixes.push({
      key: 'margin', title: 'Buy yourself a margin on depth',
      why: `${close} of your ${attempts} reps were right on parallel. I counted them, but a race judge standing to one side might not.`,
      cue: 'Sit a touch lower than feels needed. A couple of centimetres is enough.',
      drill: 'Next session: film one set of 20 and aim for zero close calls, even if it costs you a little speed.',
      secondsPer100: closeRate * 100 * a.cycle * 0.5,
    });
  }
  // Short planned rests are good tactics. Long ones, or lots of them, cost time.
  const excessRest = a.breaks.reduce((s, b) => s + Math.max(0, b.seconds - 4), 0);
  if (excessRest > 0) {
    const longest = Math.max(...a.breaks.map((b) => b.seconds));
    const big = attempts >= 30;
    fixes.push({
      key: 'breaks', title: 'Plan short breaks before you fail',
      why: `You stopped ${a.breaks.length === 1 ? 'once' : `${a.breaks.length} times`} for ${Math.round(a.restTotal)} seconds in total, the longest ${Math.round(longest)} seconds. Long rests usually mean you went until you had to stop.`,
      cue: 'Break early, on a number you chose. Three breaths, then go.',
      drill: `Next session: ${big ? '50' : '30'} reps in sets of ${big ? '15, 15, 10, 10' : '10'} with exactly three breaths between sets. Film it and compare the total time.`,
      secondsPer100: excessRest / n * 100,
    });
  }
  if (a.earlyCycle !== null && a.lateCycle !== null && a.lateCycle - a.earlyCycle > 0.12) {
    fixes.push({
      key: 'pace', title: 'Hold your rhythm',
      why: `Your reps slowed from ${a.earlyCycle.toFixed(1)} seconds each at the start to ${a.lateCycle.toFixed(1)} at the end.`,
      cue: 'Catch and sink in one move. One smooth count per rep.',
      drill: 'Next session: 6 minutes, 12 reps at the top of every minute, all at the same tempo. Film the last minute.',
      secondsPer100: (a.lateCycle - a.earlyCycle) * 50,
    });
  }
  if (a.marginAvg > 0.45 && noReps === 0) {
    fixes.push({
      key: 'tooDeep', title: "You're squatting deeper than you need",
      why: `Your hips drop about ${cm(a.marginAvg)} cm below your knees on a typical rep. Just below the knee is a good rep, and the extra travel adds up over 100.`,
      cue: 'Hips just below knees, then straight back up.',
      drill: 'Next session: 3 sets of 15 to a ball or box set just below knee height, to learn where the bottom is.',
      secondsPer100: 5,
    });
  }
  const best = fixes.reduce((b, f) => (!b || f.secondsPer100 > b.secondsPer100 ? f : b), null);
  const fix = best && best.secondsPer100 >= 2 ? best : {
    key: 'none', title: 'Nothing leaking. Now test it tired',
    why: "Every rep hit depth, your rhythm held and you didn't need a long rest.",
    cue: 'Same reps, later in the session.',
    drill: "Next session: film a set at the end of your workout, after a run. That's where race time leaks.",
    secondsPer100: 0,
  };

  // Score out of 100: the standard is half of it, rhythm 30, holding form 20.
  const standard = Math.max(0, 1 - noRepRate * 1.5 - closeRate * 0.4);
  const cv = a.cycle > 0 ? a.cycleSD / a.cycle : 0;
  const restShare = a.workTime > 0 ? Math.min(0.5, a.restTotal / a.workTime) : 0;
  const rhythm = Math.max(0, 1 - cv * 2.5 - restShare);
  let hold = 1;
  if (a.earlyCycle !== null && a.lateCycle !== null && a.cycle > 0) hold -= Math.max(0, a.lateCycle - a.earlyCycle) / a.cycle * 2;
  if (a.earlyMargin !== null && a.lateMargin !== null) hold -= Math.max(0, a.earlyMargin - a.lateMargin) * 1.5;
  hold = Math.max(0, hold);
  const score = Math.min(100, Math.max(0, Math.round(100 * (0.5 * standard + 0.3 * rhythm + 0.2 * hold))));

  // Fatigue: what went first.
  let fatigueKey = null, fatigueLine = null;
  if (attempts >= 6) {
    const signs = [];
    if (a.earlyMargin !== null && a.earlyMargin - a.lateMargin > 0.06) {
      signs.push({ key: 'depth', size: (a.earlyMargin - a.lateMargin) / 0.06, line: `Depth went first: your last third was about ${cm(a.earlyMargin - a.lateMargin)} cm shallower than your first.` });
    }
    if (a.earlyCycle !== null && a.lateCycle - a.earlyCycle > 0.12) {
      signs.push({ key: 'pace', size: (a.lateCycle - a.earlyCycle) / 0.12, line: `Pace went first: your last third was ${(a.lateCycle - a.earlyCycle).toFixed(1)} seconds a rep slower than your first.` });
    }
    const third = Math.floor(attempts / 3);
    const lateBreaks = a.breaks.filter((b) => b.afterRep >= attempts - third).length;
    if (lateBreaks > 0 && a.breaks.length - lateBreaks === 0) {
      signs.push({ key: 'breaks', size: 1.5, line: 'Breaks came first: you held together until the last third, then had to stop.' });
    }
    const top = signs.reduce((b, s) => (!b || s.size > b.size ? s : b), null);
    if (top) { fatigueKey = top.key; fatigueLine = top.line; }
    else fatigueLine = 'Nothing broke down across this set. Film a longer or later one to find your limit.';
  }

  const verdictLine = noReps === 0
    ? `${attempts} reps, all counted`
    : `${attempts - noReps} counted, ${noReps} no-rep${noReps === 1 ? '' : 's'}`;
  return { score, verdictLine, fix, fatigueKey, fatigueLine };
}
