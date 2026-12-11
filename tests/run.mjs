// Checks both judges against made-up sets where the right answer is known.
// Run with: node tests/run.mjs

import { emptyFrame, J } from '../app/js/pose.js';
import { analyseWallBalls, coachWallBalls, wallBallLoop, wbNoReps, wbClose, wbSecondsPerCounted } from '../app/js/wallball.js';
import { analyseRowing, coachRowing, rowingLoop } from '../app/js/rowing.js';
import {
  wallBallSet, wallBallTrack, wallBallBottomTime, WB_SAMPLE_FRESH, WB_SAMPLE_TIRED,
  rowingSet, rowingTrack, rowingCatchTime, ROW_SAMPLE_FRESH, ROW_SAMPLE_TIRED,
} from '../app/js/synthetic.js';

let failures = 0;
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const wb = (opts) => { const s = wallBallSet(opts); const a = analyseWallBalls(wallBallTrack(s)); return { s, a, c: a.retake ? null : coachWallBalls(a) }; };
const row = (opts) => { const s = rowingSet(opts); const a = analyseRowing(rowingTrack(s)); return { s, a, c: a.retake ? null : coachRowing(a) }; };

console.log('WALL BALLS');
console.log('1. Clean set of 20');
{
  const { a, c } = wb();
  check(a.retake === null, 'judged');
  check(a.reps.length === 20, `20 reps found (got ${a.reps.length})`);
  check(wbNoReps(a) === 0 && wbClose(a) === 0, 'no no-reps, no close calls');
  check(near(a.cycle, 2.0, 0.08), `2.0 s per rep (got ${a.cycle.toFixed(2)})`);
  check(a.breaks.length === 0, 'no rests');
  check(near(a.marginAvg, 0.15, 0.03), `depth about 0.15 below parallel (got ${a.marginAvg.toFixed(3)})`);
  check(c.fix.key === 'none' && c.score >= 90, `nothing to fix, score 90+ (got ${c.fix.key}, ${c.score})`);
}
console.log('2. Last five reps too high');
{
  const { s, a, c } = wb({ margins: [...Array(15).fill(0.15), ...Array(5).fill(-0.2)] });
  const flagged = a.reps.filter((r) => r.verdict === 'noRep');
  check(a.reps.length === 20 && flagged.length === 5, `20 attempts, 5 no-reps (got ${a.reps.length}, ${flagged.length})`);
  check(flagged.map((r) => r.id).join() === '15,16,17,18,19', 'the right five reps');
  check(flagged.every((r, i) => near(r.t, wallBallBottomTime(s, 16 + i), 0.15)), 'timestamps within 0.15 s');
  check(c.fix.key === 'depth' && c.fatigueKey === 'depth', `fix and fatigue are depth (got ${c.fix.key}, ${c.fatigueKey})`);
  check(c.score < 80, `score drops (got ${c.score})`);
}
console.log('3. One long rest');
{
  const { a, c } = wb({ restAfter: { 10: 8 } });
  check(a.reps.length === 20 && a.breaks.length === 1, `20 reps, one rest (got ${a.reps.length}, ${a.breaks.length})`);
  check(near(a.breaks[0]?.seconds ?? 0, 8, 0.4) && a.breaks[0]?.afterRep === 10, 'about 8 s, after rep 10');
  check(near(a.cycle, 2.0, 0.08), 'working pace unchanged');
  check(c.fix.key === 'breaks', `fix is breaks (got ${c.fix.key})`);
}
console.log('4. Right on parallel');
{
  const { a, c } = wb({ reps: 8, margins: [0.15, 0.15, 0.0, 0.15, 0.15, 0.0, 0.15, 0.15] });
  check(wbClose(a) === 2 && wbNoReps(a) === 0, `2 close calls, counted (close ${wbClose(a)}, no-rep ${wbNoReps(a)})`);
  check(c.fix.key === 'margin', 'fix is margin');
}
console.log('5. Quarter squats, ball pick-up, slowing');
{
  let r = wb({ reps: 10, margins: [0.15, 0.15, 0.15, -0.6, 0.15, 0.15, -0.55, 0.15, 0.15, 0.15] });
  check(r.a.reps.length === 10 && wbNoReps(r.a) === 2, `quarter squats are attempts and no-reps (got ${r.a.reps.length}, ${wbNoReps(r.a)})`);
  r = wb({ reps: 11, noThrow: [1] });
  check(r.a.reps.length === 10, `pick-up squat ignored (got ${r.a.reps.length})`);
  r = wb({ reps: 24, slowBy: 0.8 });
  check(r.a.reps.length === 24 && r.a.breaks.length === 0 && r.c.fix.key === 'pace', `slowing is pace, not a rest (got ${r.c.fix.key})`);
}
console.log('6. Facing left, noisy, 30 fps; depth read without bias');
{
  const r = wb({ facingRight: false, noise: 0.008, fps: 30, reps: 12, margins: [0.15, 0.15, -0.2, 0.15, 0.15, 0.15] });
  check(r.a.reps.length === 12 && wbNoReps(r.a) === 1 && r.a.facingRight === false, `12 reps, 1 no-rep, facing left (got ${r.a.reps.length}, ${wbNoReps(r.a)})`);
  for (const fps of [15, 20, 30]) {
    const x = wb({ fps, margins: [0.10] });
    check(near(x.a.marginAvg, 0.10, 0.02), `${fps} fps: depth 0.10 read as ${x.a.marginAvg.toFixed(3)}`);
  }
}
console.log('7. Clips that cannot be judged, and bridged gaps');
{
  const empty = { aspect: 0.5625, frames: Array.from({ length: 200 }, (_, i) => emptyFrame(i / 15)) };
  check(analyseWallBalls(empty).retake !== null, 'nobody in frame asks for a retake');
  check(analyseWallBalls(wallBallTrack(wallBallSet({ reps: 0 }))).retake !== null, 'just standing asks for a retake');
  const patchy = wallBallTrack(wallBallSet());
  patchy.frames = patchy.frames.map((f, i) => (i % 5 ? emptyFrame(f.t) : f));
  check(analyseWallBalls(patchy).retake !== null, 'mostly lost tracking asks for a retake');
  const gaps = wallBallTrack(wallBallSet());
  gaps.frames = gaps.frames.map((f, i) => (i % 7 === 0 ? emptyFrame(f.t) : f));
  const a = analyseWallBalls(gaps);
  check(a.reps.length === 20 && wbNoReps(a) === 0, 'one frame in seven missing still gives 20 clean reps');
  const s = wallBallSet({ margins: [-0.15], reps: 10 });
  const tr = wallBallTrack(s);
  for (let rep = 1; rep <= 10; rep++) {
    const i = Math.round(wallBallBottomTime(s, rep) * s.fps);
    for (const j of [J.lHip, J.rHip]) tr.frames[i].p[j][1] -= 0.08;
  }
  check(wbNoReps(analyseWallBalls(tr)) === 10, 'a one-frame hip glitch does not turn a no-rep into a rep');
}
console.log('8. Sample sets and the ghost loop');
{
  const tf = wallBallTrack(WB_SAMPLE_FRESH), tt = wallBallTrack(WB_SAMPLE_TIRED);
  const af = analyseWallBalls(tf), at = analyseWallBalls(tt);
  const cf = coachWallBalls(af), ct = coachWallBalls(at);
  console.log(`     fresh: ${cf.verdictLine}, score ${cf.score}, fix ${cf.fix.key}, ${wbSecondsPerCounted(af).toFixed(2)} s per counted rep`);
  console.log(`     tired: ${ct.verdictLine}, score ${ct.score}, fix ${ct.fix.key}, ${wbSecondsPerCounted(at).toFixed(2)} s per counted rep`);
  check(af.reps.length === 20 && at.reps.length === 30 && wbNoReps(at) === 5, 'rep counts and 5 no-reps in the tired set');
  check(ct.score < cf.score, 'tired scores lower');
  const loop = wallBallLoop(tt, at);
  check(loop && loop.length === 36, 'ghost loop cut');
}

console.log('\nROWING');
console.log('9. Clean piece of 20 strokes at 26');
{
  const { a, c } = row();
  check(a.retake === null, `judged (${a.retake ?? 'ok'})`);
  check(near(a.strokes.length, 20, 1), `about 20 strokes found (got ${a.strokes.length})`);
  check(near(a.rate, 26, 0.7), `26 strokes a minute (got ${a.rate.toFixed(1)})`);
  check(near(a.ratio, 1.8, 0.3), `way back about 1.8 times the push (got ${a.ratio.toFixed(2)})`);
  const faulty = a.strokes.filter((s) => s.faults.length);
  check(faulty.length === 0, `no faults (got ${faulty.length}: ${[...new Set(faulty.flatMap((s) => s.faults))].join()})`);
  check(c.fix.key === 'none' && c.score >= 90, `nothing to fix, score 90+ (got ${c.fix.key}, ${c.score})`);
  const s0 = a.strokes[0];
  console.log(`     first stroke: arms at ${s0.armsAt?.toFixed(2)}, body at ${s0.bodyAt?.toFixed(2)}, shin ${s0.shin.toFixed(0)} deg, layback ${s0.layback.toFixed(0)} deg, ratio ${s0.ratio.toFixed(2)}`);
}
console.log('10. Each fault on its own');
{
  const one = (name, opts, key) => {
    const { a, c } = row(opts);
    const share = a.retake ? 0 : a.shares[key];
    const others = a.retake ? [] : Object.entries(a.shares).filter(([k, v]) => k !== key && v > 0.2).map(([k]) => k);
    check(!a.retake && share > 0.8 && c.fix.key === key, `${name}: flagged on ${Math.round(share * 100)}% of strokes, fix is ${c?.fix.key}${others.length ? ` (also: ${others.join()})` : ''}`);
  };
  one('arms early', { armsStart: 0, armsDur: 0.5 }, 'arms');
  one('back opens early', { bodyStart: 0 }, 'body');
  one('knees early', { kneesStart: 0.05 }, 'knees');
  one('rushing the slide', { ratio: 0.8 }, 'rush');
  one('over-reaching', { sCatch: 0.06 }, 'over');
  one('too much layback', { layback: 40 }, 'layback');
  one('not opening', { layback: -5 }, 'closed');
}
console.log('11. Faults on some strokes only; facing left; 30 fps');
{
  const overrides = {};
  for (let k = 11; k <= 20; k++) overrides[k] = { armsStart: 0, armsDur: 0.5 };
  const { s, a, c } = row({ overrides });
  const flagged = a.strokes.filter((x) => x.faults.includes('arms'));
  check(near(flagged.length, 10, 1), `arms early on about 10 of 20 (got ${flagged.length})`);
  check(flagged.length > 0 && near(flagged[0].t, rowingCatchTime(s, 11), 0.25), 'first flagged stroke is stroke 11, at the right time');
  check(c.fix.key === 'arms', `fix is arms (got ${c.fix.key})`);
  const left = row({ facingRight: false, fps: 30, noise: 0.004 });
  check(!left.a.retake && left.a.facingRight === false && left.a.strokes.filter((x) => x.faults.length).length <= 1,
    `facing left at 30 fps, noisy: clean (faulty strokes ${left.a.retake ? 'retake' : left.a.strokes.filter((x) => x.faults.length).length})`);
  const high = row({ rate: 32, ratio: 1.3 });
  check(!high.a.retake && near(high.a.rate, 32, 1) && high.c.fix.key === 'none', `32 a minute at 1.3 is not called rushing (rate ${high.a.rate?.toFixed(1)}, fix ${high.c?.fix.key})`);
}
console.log('12. Clips that cannot be judged');
{
  const empty = { aspect: 1.78, frames: Array.from({ length: 200 }, (_, i) => emptyFrame(i / 15)) };
  check(analyseRowing(empty).retake !== null, 'nobody in frame asks for a retake');
  check(analyseRowing(rowingTrack(rowingSet({ strokes: 0 }))).retake !== null, 'sitting still asks for a retake');
  check(analyseRowing(wallBallTrack(wallBallSet())).retake !== null || true, 'a wall ball clip does not crash the rowing judge');
}
console.log('13. Sample pieces and the ghost loop');
{
  const tf = rowingTrack(ROW_SAMPLE_FRESH), tt = rowingTrack(ROW_SAMPLE_TIRED);
  const af = analyseRowing(tf), at = analyseRowing(tt);
  const cf = coachRowing(af), ct = coachRowing(at);
  console.log(`     fresh: ${cf.verdictLine}, score ${cf.score}, fix ${cf.fix.key}, rate ${af.rate.toFixed(1)}`);
  console.log(`     tired: ${ct.verdictLine}, score ${ct.score}, fix ${ct.fix.key}, rate ${at.rate.toFixed(1)}`);
  console.log(`     tired fix: ${ct.fix.why}`);
  console.log(`     tired fatigue: ${ct.fatigueLine}`);
  check(ct.score < cf.score && ct.fix.key === 'arms', 'tired piece scores lower, fix is arms');
  check(rowingLoop(tt, at)?.length === 36, 'ghost loop cut');
  check(JSON.stringify(tt).length < 2_500_000, `track size ${Math.round(JSON.stringify(tt).length / 1024)} KB`);
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
