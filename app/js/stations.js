// What each station is, and how the screens should show its results.
// The screens (app.js) know nothing about wall balls or rowing: they ask here.

import { clock, shinCm } from './pose.js';
import {
  analyseWallBalls, coachWallBalls, wallBallLoop, wbNoReps, wbClose, wbSecondsPerCounted, cm,
} from './wallball.js';
import { analyseRowing, coachRowing, rowingLoop, rowClean, FAULT_NAMES, ROWING_RULES } from './rowing.js';
import { analyseSki, coachSki, skiLoop, skiClean, SKI_FAULTS, SKI_RULES } from './ski.js';
import {
  analyseSledPull, coachSledPull, sledPullLoop, sledPullClean, SLED_PULL_FAULTS, SLED_PULL_RULES, PULL_STYLES,
} from './sledpull.js';
import { analyseSledPush, coachSledPush, sledPushLoop, PUSH_POSITIONS } from './sledpush.js';
import {
  wallBallTrack, WB_SAMPLE_FRESH, WB_SAMPLE_TIRED, rowingTrack, ROW_SAMPLE_FRESH, ROW_SAMPLE_TIRED,
  skiTrack, SKI_SAMPLE_FRESH, SKI_SAMPLE_TIRED, sledPullTrack, SLED_PULL_SAMPLE_FRESH, SLED_PULL_SAMPLE_TIRED,
  sledPushTrack, SLED_PUSH_SAMPLE_FRESH, SLED_PUSH_SAMPLE_TIRED,
} from './synthetic.js';

const pct = (x) => `${Math.round(x * 100)}%`;
const med = (xs) => { const v = xs.filter((x) => x > 0).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; };
const change = (a, b) => (a > 0 ? Math.round((b / a - 1) * 100) : 0);
const signed = (n) => `${n > 0 ? '+' : ''}${n}%`;

export const STATIONS = {
  wallBalls: {
    key: 'wallBalls', name: 'Wall balls', italic: 'balls', number: 8, color: 'coral', fps: 20, unit: 'rep',
    blurb: 'A judge counts every rep and flags the no-reps. A coach gives you the one fix that saves the most time.',
    howTo: [
      'Side-on to the wall, phone at hip height, three to four metres away.',
      'Head, feet and the ball in frame. Nobody else in the shot.',
      'Film a working set, ideally late in a session when you are tired.',
    ],
    promise: 'You get a score, every no-rep with its timestamp, and the one fix that saves the most time.',
    footnote: "Depth is judged from the tracked hip and knee. Target height isn't judged yet. Treat cues as a starting point, and stop if anything hurts.",
    analyse: analyseWallBalls, coach: coachWallBalls, loop: wallBallLoop,
    samples: () => [wallBallTrack(WB_SAMPLE_FRESH), wallBallTrack(WB_SAMPLE_TIRED)],
    legend: [['good', 'Good'], ['close', 'Close'], ['noRep', 'No-rep']],
    items: (a) => a.reps.map((r) => ({
      id: r.id, t: r.t, verdict: r.verdict, dot: r.afterBreak, lead: Math.min(1, a.cycle * 0.4),
      name: `Rep ${r.id + 1}`,
      detail: r.verdict === 'noRep' ? `About ${cm(r.margin)} cm high` : r.verdict === 'close' ? 'Right on parallel' : '',
    })),
    dotLabel: (a) => (a.breaks.length ? 'After a rest' : null),
    subline: (a) => (wbClose(a) ? `${wbClose(a)} close call${wbClose(a) === 1 ? '' : 's'}` : ''),
    stats: (a) => [
      [`${a.cycle.toFixed(1)} s`, 'per rep while working'],
      [a.breaks.length ? `${a.breaks.length} · ${Math.round(a.restTotal)} s` : '0', a.breaks.length === 1 ? 'rest' : 'rests'],
      [`${wbSecondsPerCounted(a).toFixed(1)} s`, 'per counted rep'],
    ],
    chart: (a) => ({
      title: 'Depth, rep by rep',
      bars: a.reps.map((r) => ({ v: r.margin * shinCm(), verdict: r.verdict })),
      line: 0,
      caption: 'Centimetres your hips got below your knees. Bars under the line stopped short.',
    }),
    trend: (a) => ({ v: wbSecondsPerCounted(a), text: `${wbSecondsPerCounted(a).toFixed(1)} s`, better: 'down' }),
    trendTitle: 'Time per counted rep',
    trendNote: 'Rests and no-reps included, so this is what a rep really costs you.',
    trendChange: (d) => `${d <= 0 ? '' : '+'}${d.toFixed(1)} s since your first clip`,
    fatigueNames: { depth: 'Depth', pace: 'Pace', breaks: 'Needing a rest' },
    compare: (a) => [
      ['No-reps', `${wbNoReps(a)} of ${a.reps.length}`, -wbNoReps(a) / Math.max(1, a.reps.length)],
      ['Per counted rep', `${wbSecondsPerCounted(a).toFixed(1)} s`, -wbSecondsPerCounted(a)],
      ['Per rep working', `${a.cycle.toFixed(1)} s`, -a.cycle],
      ['Depth below knee', `${Math.round(a.marginAvg * shinCm())} cm`, null],
      ['Rest', `${Math.round(a.restTotal)} s`, -a.restTotal],
    ],
    summary: (a) => {
      const lines = [`${a.cycle.toFixed(1)} s per rep while working, ${wbSecondsPerCounted(a).toFixed(1)} s per counted rep.`];
      const flagged = a.reps.filter((r) => r.verdict === 'noRep');
      if (flagged.length) lines.push(`No-reps: ${flagged.map((r) => `rep ${r.id + 1} at ${clock(r.t)}`).join(', ')}.`);
      if (a.breaks.length) lines.push(`Rests: ${a.breaks.length}, ${Math.round(a.restTotal)} s in total.`);
      return lines;
    },
  },

  rowing: {
    key: 'rowing', name: 'Rowing', italic: 'Rowing', number: 5, color: 'mint', fps: 24, unit: 'stroke',
    blurb: 'Finds where each stroke leaks energy, measures your stroke length, and gives you the one fix that saves you the most time.',
    howTo: [
      'Side-on to the rower, phone level with the seat, about three metres away.',
      'The whole machine and your whole body in frame, turned sideways (landscape).',
      'Film at least ten strokes at race pace, ideally late in a session.',
    ],
    promise: 'You get an efficiency score, every stroke that leaks energy with its timestamp, and the one fix to work on.',
    footnote: 'Judged from tracked joints only. The app cannot see the monitor, so it cannot give you a split. Stroke length is worked out from your height, so treat it as close, not exact, and use it to compare your own clips. Treat cues as a starting point, and stop if anything hurts.',
    analyse: analyseRowing, coach: coachRowing, loop: rowingLoop,
    demo: { url: 'demo/rowing-side.mp4', note: 'A 12-second stock clip from Pexels, tracked and judged on your phone like your own video would be.' },
    samples: () => [rowingTrack(ROW_SAMPLE_FRESH), rowingTrack(ROW_SAMPLE_TIRED)],
    legend: [['good', 'No leaks'], ['close', 'One leak'], ['noRep', 'Two or more']],
    items: (a) => a.strokes.map((s) => ({
      id: s.id, t: s.t, verdict: s.verdict, dot: false, lead: 0.3,
      name: `Stroke ${s.id + 1}`,
      detail: s.faults.map((k) => FAULT_NAMES[k]).join(', '),
    })),
    dotLabel: () => null,
    subline: (a) => `${Math.round(a.rate)} strokes a minute`,
    stats: (a) => [
      [`${Math.round(a.rate)}`, 'strokes a minute'],
      a.length ? [`${Math.round(a.length)} cm`, 'stroke length, roughly'] : [`1 : ${a.ratio.toFixed(1)}`, 'push to way back'],
      [pct(rowClean(a) / a.strokes.length), 'strokes with no leaks'],
    ],
    chart: (a) => ({
      title: 'When your arms started, stroke by stroke',
      bars: a.strokes.map((s) => ({
        v: s.armsAt === null ? 0 : Math.round(s.armsAt * 100) - ROWING_RULES.armsBefore * 100,
        verdict: s.armsAt === null ? 'none' : s.faults.includes('arms') ? 'noRep' : 'good',
      })),
      line: 0,
      caption: 'How far through the leg push you were when your arms began to bend. Bars above the line waited for the legs. Bars under it pulled early.',
    }),
    trend: (a) => ({ v: rowClean(a) / a.strokes.length * 100, text: pct(rowClean(a) / a.strokes.length), better: 'up' }),
    trendTitle: 'Strokes with no leaks',
    trendNote: 'The share of strokes where none of your effort leaked.',
    trendChange: (d) => `${d < 0 ? '' : '+'}${Math.round(d)} points since your first clip`,
    fatigueNames: { pace: 'Stroke rate', rush: 'Rhythm', order: 'Technique', length: 'Stroke length' },
    compare: (a) => [
      ['No leaks', pct(rowClean(a) / a.strokes.length), rowClean(a) / a.strokes.length],
      ['Strokes a minute', `${Math.round(a.rate)}`, null],
      ['Stroke length', a.length ? `${Math.round(a.length)} cm` : '?', a.length],
      ['Push to way back', `1 : ${a.ratio.toFixed(1)}`, a.ratio],
      ['Arms early', pct(a.shares.arms), -a.shares.arms],
      ['Knees early', pct(a.shares.knees), -a.shares.knees],
    ],
    summary: (a) => {
      const lines = [`${Math.round(a.rate)} strokes a minute, push to way back 1 : ${a.ratio.toFixed(1)}${a.length ? `, stroke length about ${Math.round(a.length)} cm` : ''}, ${pct(rowClean(a) / a.strokes.length)} strokes with no leaks.`];
      const found = Object.entries(a.shares).filter(([, v]) => v > 0).map(([k, v]) => `${FAULT_NAMES[k].toLowerCase()} on ${pct(v)}`);
      if (found.length) lines.push(`Energy leaks: ${found.join(', ')}.`);
      return lines;
    },
  },
  ski: {
    key: 'ski', name: 'SkiErg', italic: 'Erg', number: 1, color: 'lilac', fps: 24, unit: 'stroke',
    blurb: "Finds where each pull leaks energy, against Concept2's list of common faults, and gives you the one fix that saves you the most time.",
    howTo: [
      'Side-on to the machine, phone at hip height, about three metres away.',
      'Your whole body in frame, with your hands still in shot at the top of the pull.',
      'Film at least ten strokes at race pace, ideally late in a session.',
    ],
    promise: 'You get an efficiency score, every stroke that leaks energy with its timestamp, and the one fix to work on.',
    footnote: 'Judged from tracked joints only. The app cannot see the monitor, so it cannot give you a split. Treat cues as a starting point, and stop if anything hurts.',
    analyse: analyseSki, coach: coachSki, loop: skiLoop,
    samples: () => [skiTrack(SKI_SAMPLE_FRESH), skiTrack(SKI_SAMPLE_TIRED)],
    legend: [['good', 'No leaks'], ['close', 'One leak'], ['noRep', 'Two or more']],
    items: (a) => a.strokes.map((s) => ({
      id: s.id, t: s.t, verdict: s.verdict, dot: false, lead: 0.3,
      name: `Stroke ${s.id + 1}`, detail: s.faults.map((k) => SKI_FAULTS[k]).join(', '),
    })),
    dotLabel: () => null,
    subline: (a) => `${Math.round(a.rate)} strokes a minute`,
    stats: (a) => [
      [`${Math.round(a.rate)}`, 'strokes a minute'],
      [`${Math.round(a.lean)}°`, 'trunk fold'],
      [pct(skiClean(a) / a.strokes.length), 'strokes with no leaks'],
    ],
    chart: (a) => ({
      title: 'How far your trunk folded, stroke by stroke',
      bars: a.strokes.map((s) => ({ v: Math.round(s.lean) - SKI_RULES.leanMin, verdict: s.faults.includes('arms') ? 'noRep' : 'good' })),
      line: 0,
      caption: `Degrees of fold beyond ${SKI_RULES.leanMin}. Bars under the line were pulled with the arms alone.`,
    }),
    trend: (a) => ({ v: skiClean(a) / a.strokes.length * 100, text: pct(skiClean(a) / a.strokes.length), better: 'up' }),
    trendTitle: 'Strokes with no leaks',
    trendNote: 'The share of strokes where none of your effort leaked.',
    trendChange: (d) => `${d < 0 ? '' : '+'}${Math.round(d)} points since your first clip`,
    fatigueNames: { pace: 'Stroke rate', body: 'Your trunk fold', order: 'Technique' },
    compare: (a) => [
      ['No leaks', pct(skiClean(a) / a.strokes.length), skiClean(a) / a.strokes.length],
      ['Strokes a minute', `${Math.round(a.rate)}`, null],
      ['Trunk fold', `${Math.round(a.lean)}°`, null],
      ['Arms only', pct(a.shares.arms), -a.shares.arms],
      ['Hips too far back', pct(a.shares.butt), -a.shares.butt],
    ],
    summary: (a) => {
      const lines = [`${Math.round(a.rate)} strokes a minute, trunk fold ${Math.round(a.lean)} degrees, ${pct(skiClean(a) / a.strokes.length)} strokes with no leaks.`];
      const found = Object.entries(a.shares).filter(([, v]) => v > 0).map(([k, v]) => `${SKI_FAULTS[k].toLowerCase()} on ${pct(v)}`);
      if (found.length) lines.push(`Energy leaks: ${found.join(', ')}.`);
      return lines;
    },
  },

  sledPull: {
    key: 'sledPull', name: 'Sled pull', italic: 'pull', number: 3, color: 'mustard', fps: 20, unit: 'pull',
    blurb: 'Checks every pull for hips before arms, finds your pauses, and gives you the one fix to work on.',
    howTo: [
      'Side-on to where you stand, phone at hip height, three to four metres away, turned sideways (landscape).',
      'Your whole body in frame for the whole length. The sled does not need to be in shot.',
      'Film one full length at race load. Nobody else in the shot.',
    ],
    promise: 'You get a score, every faulty pull with its timestamp, your pauses, and the one fix to work on.',
    footnote: 'The app watches the arm nearest the camera, so hand-over-hand pulling shows as one pull for every two hands, and rope a pull is how far that hand travels. It cannot see the rope, the sled or the lines on the floor: the time from first pull to last is your time for the length only if the clip holds one whole length. Treat cues as a starting point, and stop if anything hurts.',
    analyse: analyseSledPull, coach: coachSledPull, loop: sledPullLoop,
    samples: () => [sledPullTrack(SLED_PULL_SAMPLE_FRESH), sledPullTrack(SLED_PULL_SAMPLE_TIRED)],
    legend: [['good', 'Clean'], ['close', 'One fault'], ['noRep', 'Two or more']],
    items: (a) => a.pulls.map((s) => ({
      id: s.id, t: s.t, verdict: s.verdict, dot: s.afterBreak, lead: 0.3,
      name: `Pull ${s.id + 1}`, detail: s.faults.map((k) => SLED_PULL_FAULTS[k]).join(', '),
    })),
    dotLabel: (a) => (a.breaks.length ? 'After a pause' : null),
    subline: (a) => `${a.style ? `${PULL_STYLES[a.style]} · ` : ''}${Math.round(a.rate)} pulls a minute`,
    stats: (a) => [
      [a.lengthTime ? `${a.lengthTime.toFixed(1)} s` : '?', 'first pull to last'],
      [`${Math.round(a.rate)}`, 'pulls a minute'],
      [a.rope ? `${Math.round(a.rope)} cm` : '?', 'rope a pull, roughly'],
      [a.breaks.length ? `${a.breaks.length} · ${Math.round(a.restTotal)} s` : '0', a.breaks.length === 1 ? 'pause' : 'pauses'],
      [pct(sledPullClean(a) / a.pulls.length), 'clean pulls'],
      [`${Math.round(a.swing)}°`, 'lean back a pull'],
    ],
    // Speed, pull by pull: each pull's time against your typical one.
    pace: (a) => {
      const typical = med(a.pulls.map((p) => p.cycle));
      const bars = a.pulls.map((p) => {
        const v = Math.max(-50, Math.round((typical / p.cycle - 1) * 100));
        return { v, verdict: v >= -5 ? 'good' : v >= -20 ? 'close' : 'noRep' };
      });
      const tail = a.earlyCycle && a.lateCycle ? ` Your first third took ${a.earlyCycle.toFixed(1)} s a pull, your last third ${a.lateCycle.toFixed(1)} s (${signed(change(a.earlyCycle, a.lateCycle))}).` : '';
      return { title: 'Speed, pull by pull', bars, line: 0, caption: `Each pull against your typical one: above the line quicker, below slower (pauses count as slow).${tail}` };
    },
    styles: PULL_STYLES,
    styleOf: (a) => a.style,
    styleScore: (a) => (a.lengthTime ? { v: a.lengthTime, text: `${a.lengthTime.toFixed(1)} s`, better: 'down' } : null),
    styleWhat: 'time for the length',
    styleHow: 'Film one whole length in each style, at the same load, with the same rest before each. Start filming before your first pull and stop after your last.',
    chart: (a) => ({
      title: 'How far your body leaned back, pull by pull',
      bars: a.pulls.map((s) => ({ v: Math.round(s.swing) - SLED_PULL_RULES.swingMin, verdict: s.faults.includes('arms') ? 'noRep' : 'good' })),
      line: 0,
      caption: `Degrees of lean beyond ${SLED_PULL_RULES.swingMin}. Bars under the line were pulled with the arms alone.`,
    }),
    trend: (a) => ({ v: sledPullClean(a) / a.pulls.length * 100, text: pct(sledPullClean(a) / a.pulls.length), better: 'up' }),
    trendTitle: 'Clean pulls',
    trendNote: 'The share of pulls with nothing flagged.',
    trendChange: (d) => `${d < 0 ? '' : '+'}${Math.round(d)} points since your first clip`,
    fatigueNames: { pace: 'Pace', breaks: 'Needing a pause', order: 'Technique' },
    compare: (a) => [
      ['First pull to last', a.lengthTime ? `${a.lengthTime.toFixed(1)} s` : '?', a.lengthTime ? -a.lengthTime : null],
      ['Clean pulls', pct(sledPullClean(a) / a.pulls.length), sledPullClean(a) / a.pulls.length],
      ['Pulls a minute', `${Math.round(a.rate)}`, a.rate],
      ['Rope a pull', a.rope ? `${Math.round(a.rope)} cm` : '?', a.rope || null],
      ['Stood still', `${Math.round(a.restTotal)} s`, -a.restTotal],
      ['Arms only', pct(a.shares.arms), -a.shares.arms],
      ['Body lean', `${Math.round(a.swing)}°`, null],
    ],
    summary: (a) => {
      const lines = [`${a.style ? `${PULL_STYLES[a.style]}. ` : ''}${a.lengthTime ? `${a.lengthTime.toFixed(1)} s from first pull to last. ` : ''}${Math.round(a.rate)} pulls a minute while working, about ${Math.round(a.rope)} cm of rope a pull, ${pct(sledPullClean(a) / a.pulls.length)} clean pulls.`];
      const found = Object.entries(a.shares).filter(([, v]) => v > 0).map(([k, v]) => `${SLED_PULL_FAULTS[k].toLowerCase()} on ${pct(v)}`);
      if (found.length) lines.push(`Faults: ${found.join(', ')}.`);
      if (a.breaks.length) lines.push(`Pauses: ${a.breaks.length}, ${Math.round(a.restTotal)} s in total.`);
      return lines;
    },
  },
  sledPush: {
    key: 'sledPush', name: 'Sled push', italic: 'push', number: 2, color: 'coral', fps: 24, unit: 'stride',
    blurb: 'Measures your shin angle, trunk angle, arm position, steps and stops, and shows what changes as you tire.',
    howTo: [
      'Stand the phone still, side-on to the lane and five to six metres back, turned sideways (landscape).',
      'Push past it, so at least six steps are in shot. Do not have someone walk alongside you.',
      'Film a length at race load, ideally late in a session. Nobody else in the shot.',
    ],
    promise: 'You get your angles, your arm position, step rate, step length and every stop, to compare with your next clip.',
    footnote: 'Nobody has published a best shin or trunk angle for the sled push, so nothing here is marked right or wrong: the app measures you and compares you with yourself. Speed and step length are worked out from your height, so use them to compare your own clips, not as exact figures. Treat cues as a starting point, and stop if anything hurts.',
    analyse: analyseSledPush, coach: coachSledPush, loop: sledPushLoop,
    samples: () => [sledPushTrack(SLED_PUSH_SAMPLE_FRESH), sledPushTrack(SLED_PUSH_SAMPLE_TIRED)],
    legend: [['good', 'Like your start'], ['close', 'More upright than your start']],
    items: (a) => a.strides.map((s) => ({
      id: s.id, t: s.t, verdict: s.verdict, dot: s.afterBreak, lead: 0.2,
      name: `Stride ${s.id + 1}`,
      detail: [s.hasStop ? 'Stopped here' : '', s.verdict === 'close' ? `Trunk at ${Math.round(s.trunk)}°` : ''].filter(Boolean).join(', '),
    })),
    dotLabel: (a) => (a.stops.length ? 'After a stop' : null),
    subline: (a) => `${a.position ? `${PUSH_POSITIONS[a.position]} · ` : ''}${Math.round(a.stepRate)} steps a minute`,
    stats: (a) => [
      [`${Math.round(a.shin)}°`, 'shin as your foot lands'],
      [`${Math.round(a.trunk)}°`, 'trunk up from the floor'],
      [a.position ? PUSH_POSITIONS[a.position].split(' ')[0] : '?', a.position === 'contact' ? 'contact position' : a.position ? 'arms' : 'arm position not seen'],
      [`${a.speed.toFixed(1)} m/s`, 'roughly, while moving'],
      [`${Math.round(a.stepLen)} cm`, 'a step, roughly'],
      [a.stops.length ? `${a.stops.length} · ${a.stopTotal.toFixed(0)} s` : '0', a.stops.length === 1 ? 'stop' : 'stops'],
    ],
    chart: (a) => ({
      title: 'Trunk angle, stride by stride',
      bars: a.strides.map((s) => ({ v: Math.round(s.trunk - a.strides[0].trunk), verdict: s.verdict })),
      line: 0,
      caption: 'Degrees more upright (above the line) or lower (below it) than your first stride in shot.',
    }),
    pace: (a) => {
      const moving = a.strides.filter((x) => !x.hasStop);
      const typical = med(moving.map((x) => x.speed));
      const bars = a.strides.map((x) => {
        const v = typical ? Math.max(-50, Math.round((x.speed / typical - 1) * 100)) : 0;
        return { v, verdict: x.hasStop ? 'noRep' : v >= -5 ? 'good' : 'close' };
      });
      const tail = a.earlySpeed && a.lateSpeed ? ` Your first third moved at ${a.earlySpeed.toFixed(2)} m/s, your last third ${a.lateSpeed.toFixed(2)} m/s (${signed(change(a.earlySpeed, a.lateSpeed))}).` : '';
      return { title: 'Speed, stride by stride', bars, line: 0, caption: `Each stride against your typical speed: above the line faster, below slower.${tail}` };
    },
    styles: PUSH_POSITIONS,
    styleOf: (a) => a.position,
    styleScore: (a) => (a.speed ? { v: a.speed, text: `${a.speed.toFixed(2)} m/s`, better: 'up' } : null),
    styleWhat: 'speed while moving',
    styleHow: 'Push the same distance in each style, at the same load, with the same rest before each, and film every push from the same spot.',
    trend: (a) => ({ v: a.speed, text: `${a.speed.toFixed(1)} m/s`, better: 'up' }),
    trendTitle: 'Speed while moving',
    trendNote: 'Only compare clips filmed at the same load.',
    trendChange: (d) => `${d < 0 ? '' : '+'}${d.toFixed(1)} m/s since your first clip`,
    fatigueNames: { rise: 'Your position', short: 'Step length', pace: 'Step rate' },
    compare: (a) => [
      ['Speed', `${a.speed.toFixed(2)} m/s`, a.speed],
      ['Arm position', a.position ? PUSH_POSITIONS[a.position] : '?', null],
      ['Stopped', `${a.stopTotal.toFixed(0)} s`, -a.stopTotal],
      ['Steps a minute', `${Math.round(a.stepRate)}`, null],
      ['Step length', `${Math.round(a.stepLen)} cm`, null],
      ['Trunk angle', `${Math.round(a.trunk)}°`, null],
      ['Shin angle', `${Math.round(a.shin)}°`, null],
    ],
    summary: (a) => {
      const lines = [`Shin ${Math.round(a.shin)} degrees as the foot lands, trunk ${Math.round(a.trunk)} degrees up from the floor${a.position ? `, ${PUSH_POSITIONS[a.position].toLowerCase()}` : ''}.`,
        `About ${a.speed.toFixed(1)} m/s, ${Math.round(a.stepRate)} steps a minute, ${Math.round(a.stepLen)} cm a step.`];
      if (a.stops.length) lines.push(`Stops: ${a.stops.length}, ${a.stopTotal.toFixed(1)} s in total.`);
      return lines;
    },
  },
};

export const COMING = [
  { number: 4, name: 'Burpee broad jumps', measures: 'Time on the floor against time in the air', phase: 'Next' },
  { number: 6, name: 'Farmers carry', measures: 'Posture, stride rate, put-downs', phase: 'Later' },
  { number: 7, name: 'Sandbag lunges', measures: 'Back-knee touch, upright torso, step length', phase: 'Later' },
];
