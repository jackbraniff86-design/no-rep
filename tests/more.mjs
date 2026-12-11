// Checks for the SkiErg and sled pull judges against made-up sets where the right answer is known.
// Run: node tests/more.mjs
import { emptyFrame } from '../app/js/pose.js';
import { analyseSki, coachSki, skiLoop } from '../app/js/ski.js';
import { analyseSledPull, coachSledPull, sledPullLoop } from '../app/js/sledpull.js';
import { analyseRowing } from '../app/js/rowing.js';
import {
  skiSet, skiTrack, skiTopTime, SKI_SAMPLE_FRESH, SKI_SAMPLE_TIRED,
  sledPullSet, sledPullTrack, sledPullStartTime, SLED_PULL_SAMPLE_FRESH, SLED_PULL_SAMPLE_TIRED,
  rowingSet, rowingTrack, wallBallSet, wallBallTrack,
} from '../app/js/synthetic.js';

let failures = 0;
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const ski = (opts) => { const s = skiSet(opts); const a = analyseSki(skiTrack(s)); return { s, a, c: a.retake ? null : coachSki(a) }; };
const sled = (opts) => { const s = sledPullSet(opts); const a = analyseSledPull(sledPullTrack(s)); return { s, a, c: a.retake ? null : coachSledPull(a) }; };
const faulty = (list) => list.filter((x) => x.faults.length);
const names = (list) => [...new Set(faulty(list).flatMap((x) => x.faults))].join();
const empty = { aspect: 0.56, frames: Array.from({ length: 200 }, (_, i) => emptyFrame(i / 15)) };

console.log('SKIERG');
console.log('1. Clean piece of 20 strokes at 40');
{
  const { a, c } = ski();
  check(a.retake === null, `judged (${a.retake ?? 'ok'})`);
  check(near(a.strokes.length, 20, 1), `about 20 strokes found (got ${a.strokes.length})`);
  check(near(a.rate, 40, 1), `40 strokes a minute (got ${a.rate.toFixed(1)})`);
  check(near(a.ratio, 1.3, 0.25), `way up about 1.3 times the pull (got ${a.ratio.toFixed(2)})`);
  check(faulty(a.strokes).length === 0, `no faults (got ${faulty(a.strokes).length}: ${names(a.strokes)})`);
  check(c.fix.key === 'none' && c.score >= 90, `nothing to fix, score 90+ (got ${c.fix.key}, ${c.score})`);
  const s0 = a.strokes[0];
  console.log(`     first stroke: lean ${s0.lean.toFixed(0)}, knee ${s0.knee.toFixed(0)}, reach ${s0.reach.toFixed(2)}, behind ${s0.behind.toFixed(2)}, hands at ${s0.handsAt?.toFixed(2)}, ratio ${s0.ratio.toFixed(2)}`);
}
console.log('2. Each fault on its own');
{
  const one = (name, opts, key) => {
    const { a, c } = ski(opts);
    const share = a.retake ? 0 : a.shares[key];
    const others = a.retake ? [] : Object.entries(a.shares).filter(([k, v]) => k !== key && v > 0.2).map(([k]) => k);
    check(!a.retake && share > 0.8 && c.fix.key === key && !others.length, `${name}: flagged on ${Math.round(share * 100)}%, fix is ${c?.fix.key}${others.length ? ` (also: ${others.join()})` : ''}${a.retake ?? ''}`);
  };
  one('arms only', { lean: 15 }, 'arms');
  one('arms left behind', { handsStart: 0.6 }, 'lag');
  one('squatting', { knee: 90 }, 'squat');
  one('bowing', { lean: 82, knee: 168 }, 'bow');
  one('reaching too high', { reach: 0.8 }, 'high');
  one('hands too far back', { behind: 1.0 }, 'behind');
  one('hips too far back', { sitBack: 1.5, knee: 160 }, 'butt');
  one('bowing at a moderate fold', { lean: 50, knee: 168 }, 'bow');
}
console.log('3. Faults on some strokes only; facing left; 30 fps');
{
  const overrides = {};
  for (let k = 11; k <= 20; k++) overrides[k] = { lean: 15 };
  const { s, a, c } = ski({ overrides });
  const flagged = a.strokes.filter((x) => x.faults.includes('arms'));
  check(near(flagged.length, 10, 1), `arms only on about 10 of 20 (got ${flagged.length})`);
  check(flagged.length > 0 && near(flagged[0].t, skiTopTime(s, 11), 0.25), 'first flagged stroke is stroke 11, at the right time');
  check(c.fix.key === 'arms', `fix is arms (got ${c.fix.key})`);
  const left = ski({ facingRight: false, fps: 30, noise: 0.004 });
  check(!left.a.retake && left.a.facingRight === false && faulty(left.a.strokes).length <= 1, `facing left at 30 fps, noisy: clean (${left.a.retake ?? faulty(left.a.strokes).length + ' faulty: ' + names(left.a.strokes)})`);
  const fast = ski({ rate: 50, ratio: 1.0 });
  check(!fast.a.retake && near(fast.a.rate, 50, 1.5) && fast.c.fix.key === 'none', `50 a minute at 1.0 is fine (rate ${fast.a.rate?.toFixed(1)}, fix ${fast.c?.fix.key})`);
}
console.log('4. Clips that cannot be judged');
{
  check(analyseSki(empty).retake !== null, 'nobody in frame asks for a retake');
  check(analyseSki(skiTrack(skiSet({ strokes: 0 }))).retake !== null, 'standing still asks for a retake');
  let ok = true;
  try { analyseSki(rowingTrack(rowingSet())); analyseSki(wallBallTrack(wallBallSet())); } catch (e) { ok = false; }
  check(ok, 'other stations\' clips do not crash it');
}
console.log('5. Sample pieces and the ghost loop');
{
  const tf = skiTrack(SKI_SAMPLE_FRESH), tt = skiTrack(SKI_SAMPLE_TIRED);
  const af = analyseSki(tf), at = analyseSki(tt);
  const cf = coachSki(af), ct = coachSki(at);
  console.log(`     fresh: ${cf.verdictLine}, score ${cf.score}, fix ${cf.fix.key}, rate ${af.rate.toFixed(1)}`);
  console.log(`     tired: ${ct.verdictLine}, score ${ct.score}, fix ${ct.fix.key}, rate ${at.rate.toFixed(1)}`);
  console.log(`     tired fix: ${ct.fix.why}`);
  console.log(`     tired fatigue: ${ct.fatigueLine}`);
  check(cf.fix.key === 'none' && ct.score < cf.score && ct.fix.key === 'arms', 'tired piece scores lower, fix is arms');
  check(skiLoop(tt, at)?.length === 36, 'ghost loop cut');
}

console.log('\nSLED PULL');
console.log('6. Clean length of 20 pulls');
{
  const { a, c } = sled();
  check(a.retake === null, `judged (${a.retake ?? 'ok'})`);
  check(near(a.pulls.length, 19, 1), `about 19 pulls found (got ${a.pulls.length})`);
  check(near(a.rate, 40, 1.5), `40 pulls a minute (got ${a.rate.toFixed(1)})`);
  check(a.breaks.length === 0, `no pauses (got ${a.breaks.length})`);
  check(faulty(a.pulls).length === 0, `no faults (got ${faulty(a.pulls).length}: ${names(a.pulls)})`);
  check(c.fix.key === 'none' && c.score >= 90, `nothing to fix, score 90+ (got ${c.fix.key}, ${c.score})`);
  const s0 = a.pulls[0];
  console.log(`     first pull: swing ${s0.swing.toFixed(1)}, body at ${s0.bodyAt?.toFixed(2)}, knee ${s0.knee.toFixed(0)}, pull ${s0.pull.toFixed(2)} s`);
}
console.log('7. Each fault on its own');
{
  const one = (name, opts, key) => {
    const { a, c } = sled(opts);
    const share = a.retake ? 0 : a.shares[key];
    const others = a.retake ? [] : Object.entries(a.shares).filter(([k, v]) => k !== key && v > 0.2).map(([k]) => k);
    check(!a.retake && share > 0.8 && c.fix.key === key && !others.length, `${name}: flagged on ${Math.round(share * 100)}%, fix is ${c?.fix.key}${others.length ? ` (also: ${others.join()})` : ''}${a.retake ?? ''}`);
  };
  one('arms only', { swing: 0 }, 'arms');
  one('arms early', { armsStart: 0, bodyStart: 0.4 }, 'early');
  one('legs straight', { knee: 172 }, 'tall');
}
console.log('8. Pauses; faults on some pulls only; facing left; 30 fps');
{
  const { s, a, c } = sled({ pulls: 24, restAfter: { 8: 6, 16: 8 } });
  check(a.breaks.length === 2, `two pauses found (got ${a.breaks.length})`);
  check(near(a.restTotal, 14, 1.5), `about 14 s stood still (got ${a.restTotal.toFixed(1)})`);
  check(near(a.rate, 40, 1.5), `pace while working still 40 (got ${a.rate.toFixed(1)})`);
  check(faulty(a.pulls).length === 0, `the pauses add no faults (got ${names(a.pulls)})`);
  check(c.fix.key === 'breaks', `fix is the pauses (got ${c.fix.key})`);
  const after = a.pulls.find((p) => p.afterBreak);
  check(after && near(after.t, sledPullStartTime(s, 9), 0.3), 'pull after the first pause starts at the right time');
  const overrides = {};
  for (let k = 11; k <= 20; k++) overrides[k] = { swing: 0 };
  const some = sled({ overrides });
  const flagged = some.a.pulls.filter((x) => x.faults.includes('arms'));
  check(near(flagged.length, 9.5, 1.5) && some.c.fix.key === 'arms', `arms only on the second half (got ${flagged.length}, fix ${some.c.fix.key})`);
  check(flagged.length > 0 && near(flagged[0].t, sledPullStartTime(some.s, 11), 0.45), 'first flagged pull is pull 11, at the right time (an arms-only pull starts when the arms do)');
  const left = sled({ facingRight: false, fps: 30, noise: 0.004 });
  check(!left.a.retake && left.a.facingRight === false && faulty(left.a.pulls).length <= 1, `facing left at 30 fps, noisy: clean (${left.a.retake ?? faulty(left.a.pulls).length + ' faulty: ' + names(left.a.pulls)})`);
}
console.log('9. Clips that cannot be judged');
{
  check(analyseSledPull(empty).retake !== null, 'nobody in frame asks for a retake');
  check(analyseSledPull(sledPullTrack(sledPullSet({ pulls: 0 }))).retake !== null, 'standing still asks for a retake');
  let ok = true;
  try { analyseSledPull(rowingTrack(rowingSet())); analyseSledPull(wallBallTrack(wallBallSet())); analyseRowing(sledPullTrack(sledPullSet())); } catch (e) { ok = false; }
  check(ok, 'other stations\' clips do not crash it');
}
console.log('10. Sample lengths and the ghost loop');
{
  const tf = sledPullTrack(SLED_PULL_SAMPLE_FRESH), tt = sledPullTrack(SLED_PULL_SAMPLE_TIRED);
  const af = analyseSledPull(tf), at = analyseSledPull(tt);
  const cf = coachSledPull(af), ct = coachSledPull(at);
  console.log(`     fresh: ${cf.verdictLine}, score ${cf.score}, fix ${cf.fix.key}, rate ${af.rate.toFixed(1)}`);
  console.log(`     tired: ${ct.verdictLine}, score ${ct.score}, fix ${ct.fix.key}, rate ${at.rate.toFixed(1)}, pauses ${at.breaks.length}`);
  console.log(`     tired fix: ${ct.fix.why}`);
  console.log(`     tired fatigue: ${ct.fatigueLine}`);
  check(cf.fix.key === 'none' && ct.score < cf.score && ct.fix.key === 'arms' && at.breaks.length === 2, 'tired length scores lower, fix is arms, two pauses');
  check(sledPullLoop(tt, at)?.length === 36, 'ghost loop cut');
}
console.log('\nSled pull speed and style');
{
  const { a } = sled({});
  check(a.lengthTime > 28 && a.lengthTime < 31, `20 pulls 1.5 s apart: first pull to last about 29 s (${a.lengthTime.toFixed(1)})`);
  check(a.rope > 20 && a.rope < 150, `rope a pull is a sensible length: ${Math.round(a.rope)} cm`);
  check(a.style === 'sit', 'bent knees and a big lean is sitting back');
  check(sled({ knee: 170 }).a.style === 'hand', 'straight legs is hand over hand');
  check(sled({ slowBy: 1 }).a.lateCycle > sled({ slowBy: 1 }).a.earlyCycle + 0.4, 'slowing down shows in the time a pull');
}
console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
