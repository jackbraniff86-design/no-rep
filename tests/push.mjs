// Checks for the sled push judge against made-up pushes where the right answer is known.
// Run: node tests/push.mjs
import { emptyFrame } from '../app/js/pose.js';
import { analyseSledPush, coachSledPush, sledPushLoop } from '../app/js/sledpush.js';
import {
  sledPushSet, sledPushTrack, SLED_PUSH_SAMPLE_FRESH, SLED_PUSH_SAMPLE_TIRED,
  rowingSet, rowingTrack, wallBallSet, wallBallTrack,
} from '../app/js/synthetic.js';

let failures = 0;
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const push = (opts) => { const s = sledPushSet(opts); const a = analyseSledPush(sledPushTrack(s)); return { s, a, c: a.retake ? null : coachSledPush(a) }; };

console.log('SLED PUSH');
console.log('1. Steady push past the phone');
{
  const { a, c } = push();
  check(a.retake === null, `judged (${a.retake ?? 'ok'})`);
  check(a.strides.length >= 4, `at least 4 strides found (got ${a.strides.length})`);
  check(near(a.stepRate, 90, 5), `90 steps a minute (got ${a.stepRate.toFixed(1)})`);
  check(near(a.stepLen, 56, 6), `56 cm steps (got ${a.stepLen.toFixed(1)})`);
  check(near(a.speed, 0.84, 0.08), `0.84 m/s (got ${a.speed.toFixed(2)})`);
  check(near(a.trunk, 40, 3), `trunk 40 degrees (got ${a.trunk.toFixed(1)})`);
  check(a.shin > 20 && a.shin < 120, `a shin angle is reported (got ${a.shin.toFixed(0)})`);
  check(a.position === 'contact', `full contact position (got ${a.position})`);
  check(a.stops.length === 0 && a.strides.every((s) => s.verdict === 'good'), `no stops, nothing marked (stops ${a.stops.length})`);
  check(c.fix.key === 'none' && c.score >= 90, `nothing to fix, score 90+ (got ${c.fix.key}, ${c.score})`);
}
console.log('2. The three positions, and trunk angles');
{
  for (const arms of ['straight', 'bent', 'contact']) { const { a } = push({ arms }); check(!a.retake && a.position === arms, `${arms} arms recognised (got ${a.retake ?? a.position})`); }
  for (const trunk of [25, 55, 70]) { const { a } = push({ trunk }); check(!a.retake && near(a.trunk, trunk, 3), `trunk ${trunk} read as ${a.retake ?? a.trunk.toFixed(1)}`); }
  const low = push({ stepLen: 1.0, stepRate: 110 });
  check(!low.a.retake && near(low.a.stepLen, 40, 5) && near(low.a.stepRate, 110, 6), `short quick steps: ${low.a.stepLen?.toFixed(0)} cm at ${low.a.stepRate?.toFixed(0)}`);
}
console.log('3. Stopping, coming up, shortening');
{
  const st = push({ stops: [{ at: 4, seconds: 2 }] });
  check(!st.a.retake && st.a.stops.length === 1 && near(st.a.stopTotal, 2, 0.6), `one stop of about 2 s (got ${st.a.stops.length}, ${st.a.stopTotal?.toFixed(1)} s)`);
  check(near(st.a.stepRate, 90, 6), `step rate while moving still 90 (got ${st.a.stepRate?.toFixed(1)})`);
  check(st.c.fix.key === 'stops', `fix is the stop (got ${st.c?.fix.key})`);
  const up = push({ trunk: 35, trunkEnd: 60 });
  check(!up.a.retake && up.a.lateTrunk - up.a.earlyTrunk > 8 && up.c.fix.key === 'rise', `coming up is found (rise ${(up.a.lateTrunk - up.a.earlyTrunk).toFixed(1)}, fix ${up.c?.fix.key})`);
  check(up.a.strides.some((s) => s.verdict === 'close') && up.a.strides[0].verdict === 'good', 'late strides marked, first one not');
  const sh = push({ stepLen: 1.5, stepLenEnd: 0.9 });
  check(!sh.a.retake && sh.c.fix.key === 'short', `shortening steps found (${sh.a.earlyLen?.toFixed(0)} to ${sh.a.lateLen?.toFixed(0)} cm, fix ${sh.c?.fix.key})`);
}
console.log('4. Facing left, noisy, 30 fps');
{
  const { a, c } = push({ facingRight: false, fps: 30, noise: 0.002 });
  check(!a.retake && a.facingRight === false, `judged facing left (${a.retake ?? 'ok'})`);
  check(near(a.stepRate, 90, 6) && near(a.trunk, 40, 4) && a.stops.length === 0, `same numbers (rate ${a.stepRate?.toFixed(1)}, trunk ${a.trunk?.toFixed(1)}, stops ${a.stops?.length})`);
  check(c.fix.key === 'none', `nothing to fix (got ${c?.fix.key})`);
}
console.log('5. Clips that cannot be judged');
{
  const empty = { aspect: 1.78, frames: Array.from({ length: 200 }, (_, i) => emptyFrame(i / 15)) };
  check(analyseSledPush(empty).retake !== null, 'nobody in shot asks for a retake');
  check(analyseSledPush(sledPushTrack(sledPushSet({ still: true }))).retake !== null, 'walking on the spot (a following camera) asks for a retake');
  let ok = true;
  try { analyseSledPush(rowingTrack(rowingSet())); analyseSledPush(wallBallTrack(wallBallSet())); } catch (e) { ok = false; console.log(e); }
  check(ok, "other stations' clips do not crash it");
}
console.log('6. Sample pushes and the ghost loop');
{
  const tf = sledPushTrack(SLED_PUSH_SAMPLE_FRESH), tt = sledPushTrack(SLED_PUSH_SAMPLE_TIRED);
  const af = analyseSledPush(tf), at = analyseSledPush(tt);
  const cf = coachSledPush(af), ct = coachSledPush(at);
  console.log(`     fresh: ${cf.verdictLine}, score ${cf.score}, fix ${cf.fix.key}, ${af.speed.toFixed(2)} m/s, ${af.stepRate.toFixed(0)} steps/min, ${af.stepLen.toFixed(0)} cm, trunk ${af.trunk.toFixed(0)}, shin ${af.shin.toFixed(0)}`);
  console.log(`     tired: ${ct.verdictLine}, score ${ct.score}, fix ${ct.fix.key}, ${at.speed.toFixed(2)} m/s, ${at.stepRate.toFixed(0)} steps/min, ${at.stepLen.toFixed(0)} cm, trunk ${at.trunk.toFixed(0)}`);
  console.log(`     tired fix: ${ct.fix.why}`);
  console.log(`     tired fatigue: ${ct.fatigueLine}`);
  check(cf.fix.key === 'none' && ct.score < cf.score && ct.fix.key === 'stops', 'tired push scores lower, fix is the stop');
  check(sledPushLoop(tt, at)?.length === 36 && sledPushLoop(tf, af)?.length === 36, 'ghost loops cut');
  check(JSON.stringify(tt).length < 1_500_000, `track size ${Math.round(JSON.stringify(tt).length / 1024)} KB`);
}
console.log('\nSpeed and style');
{
  const { a } = push({});
  const typical = a.strides.map((x) => x.speed).sort((x, y) => x - y)[Math.floor(a.strides.length / 2)];
  check(near(typical, 0.84, 0.08), `each stride's speed is about 0.84 m/s (90 steps a minute of 56 cm): ${typical.toFixed(2)}`);
  const slow = push({ stepLenEnd: 1.0 }).a;
  check(slow.lateSpeed < slow.earlySpeed * 0.9, `shorter steps late show as slower: ${slow.earlySpeed.toFixed(2)} -> ${slow.lateSpeed.toFixed(2)} m/s`);
  check(push({ arms: 'straight' }).a.position === 'straight' && push({ arms: 'bent' }).a.position === 'bent', 'arm position is the push style');
}
console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
