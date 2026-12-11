// What each station is, and how the screens should show its results.
// The screens (app.js) know nothing about wall balls or rowing: they ask here.

import { clock } from './pose.js';
import {
  analyseWallBalls, coachWallBalls, wallBallLoop, wbNoReps, wbClose, wbSecondsPerCounted, cm, SHIN_CM,
} from './wallball.js';
import { analyseRowing, coachRowing, rowingLoop, rowClean, FAULT_NAMES, ROWING_RULES } from './rowing.js';
import { analyseSki, coachSki, skiLoop, skiClean, SKI_FAULTS, SKI_RULES } from './ski.js';
import {
  analyseSledPull, coachSledPull, sledPullLoop, sledPullClean, SLED_PULL_FAULTS, SLED_PULL_RULES,
} from './sledpull.js';
import {
  wallBallTrack, WB_SAMPLE_FRESH, WB_SAMPLE_TIRED, rowingTrack, ROW_SAMPLE_FRESH, ROW_SAMPLE_TIRED,
  skiTrack, SKI_SAMPLE_FRESH, SKI_SAMPLE_TIRED, sledPullTrack, SLED_PULL_SAMPLE_FRESH, SLED_PULL_SAMPLE_TIRED,
} from './synthetic.js';

const pct = (x) => `${Math.round(x * 100)}%`;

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
      bars: a.reps.map((r) => ({ v: r.margin * SHIN_CM, verdict: r.verdict })),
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
      ['Depth below knee', `${Math.round(a.marginAvg * SHIN_CM)} cm`, null],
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
    blurb: 'Checks every stroke for legs, body, arms in the right order, and finds the fault that costs you most.',
    howTo: [
      'Side-on to the rower, phone level with the seat, about three metres away.',
      'The whole machine and your whole body in frame, turned sideways (landscape).',
      'Film at least ten strokes at race pace, ideally late in a session.',
    ],
    promise: 'You get a score, every faulty stroke with its timestamp, and the one fix to work on.',
    footnote: 'Judged from tracked joints only. The app cannot see the monitor, so it knows nothing about your pace. Treat cues as a starting point, and stop if anything hurts.',
    analyse: analyseRowing, coach: coachRowing, loop: rowingLoop,
    demo: { url: 'demo/rowing-side.mp4', note: 'A 12-second stock clip from Pexels, tracked and judged on your phone like your own video would be.' },
    samples: () => [rowingTrack(ROW_SAMPLE_FRESH), rowingTrack(ROW_SAMPLE_TIRED)],
    legend: [['good', 'Clean'], ['close', 'One fault'], ['noRep', 'Two or more']],
    items: (a) => a.strokes.map((s) => ({
      id: s.id, t: s.t, verdict: s.verdict, dot: false, lead: 0.3,
      name: `Stroke ${s.id + 1}`,
      detail: s.faults.map((k) => FAULT_NAMES[k]).join(', '),
    })),
    dotLabel: () => null,
    subline: (a) => `${Math.round(a.rate)} strokes a minute`,
    stats: (a) => [
      [`${Math.round(a.rate)}`, 'strokes a minute'],
      [`1 : ${a.ratio.toFixed(1)}`, 'push to way back'],
      [pct(rowClean(a) / a.strokes.length), 'clean strokes'],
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
    trendTitle: 'Clean strokes',
    trendNote: 'The share of strokes with nothing flagged.',
    trendChange: (d) => `${d < 0 ? '' : '+'}${Math.round(d)} points since your first clip`,
    fatigueNames: { pace: 'Stroke rate', rush: 'Rhythm', order: 'Technique' },
    compare: (a) => [
      ['Clean strokes', pct(rowClean(a) / a.strokes.length), rowClean(a) / a.strokes.length],
      ['Strokes a minute', `${Math.round(a.rate)}`, null],
      ['Push to way back', `1 : ${a.ratio.toFixed(1)}`, a.ratio],
      ['Arms early', pct(a.shares.arms), -a.shares.arms],
      ['Knees early', pct(a.shares.knees), -a.shares.knees],
    ],
    summary: (a) => {
      const lines = [`${Math.round(a.rate)} strokes a minute, push to way back 1 : ${a.ratio.toFixed(1)}, ${pct(rowClean(a) / a.strokes.length)} clean strokes.`];
      const found = Object.entries(a.shares).filter(([, v]) => v > 0).map(([k, v]) => `${FAULT_NAMES[k].toLowerCase()} on ${pct(v)}`);
      if (found.length) lines.push(`Faults: ${found.join(', ')}.`);
      return lines;
    },
  },
  ski: {
    key: 'ski', name: 'SkiErg', italic: 'Erg', number: 1, color: 'lilac', fps: 24, unit: 'stroke',
    blurb: 'Checks every stroke for a pull made by your body, not just your arms, and finds the fault that costs you most.',
    howTo: [
      'Side-on to the machine, phone at hip height, about three metres away.',
      'Your whole body in frame, with your hands still in shot at the top of the pull.',
      'Film at least ten strokes at race pace, ideally late in a session.',
    ],
    promise: 'You get a score, every faulty stroke with its timestamp, and the one fix to work on.',
    footnote: 'Judged from tracked joints only. The app cannot see the monitor, so it knows nothing about your pace. Treat cues as a starting point, and stop if anything hurts.',
    analyse: analyseSki, coach: coachSki, loop: skiLoop,
    samples: () => [skiTrack(SKI_SAMPLE_FRESH), skiTrack(SKI_SAMPLE_TIRED)],
    legend: [['good', 'Clean'], ['close', 'One fault'], ['noRep', 'Two or more']],
    items: (a) => a.strokes.map((s) => ({
      id: s.id, t: s.t, verdict: s.verdict, dot: false, lead: 0.3,
      name: `Stroke ${s.id + 1}`, detail: s.faults.map((k) => SKI_FAULTS[k]).join(', '),
    })),
    dotLabel: () => null,
    subline: (a) => `${Math.round(a.rate)} strokes a minute`,
    stats: (a) => [
      [`${Math.round(a.rate)}`, 'strokes a minute'],
      [`${Math.round(a.lean)}°`, 'trunk fold'],
      [pct(skiClean(a) / a.strokes.length), 'clean strokes'],
    ],
    chart: (a) => ({
      title: 'How far your trunk folded, stroke by stroke',
      bars: a.strokes.map((s) => ({ v: Math.round(s.lean) - SKI_RULES.leanMin, verdict: s.faults.includes('arms') ? 'noRep' : 'good' })),
      line: 0,
      caption: `Degrees of fold beyond ${SKI_RULES.leanMin}. Bars under the line were pulled with the arms alone.`,
    }),
    trend: (a) => ({ v: skiClean(a) / a.strokes.length * 100, text: pct(skiClean(a) / a.strokes.length), better: 'up' }),
    trendTitle: 'Clean strokes',
    trendNote: 'The share of strokes with nothing flagged.',
    trendChange: (d) => `${d < 0 ? '' : '+'}${Math.round(d)} points since your first clip`,
    fatigueNames: { pace: 'Stroke rate', body: 'Your trunk fold', order: 'Technique' },
    compare: (a) => [
      ['Clean strokes', pct(skiClean(a) / a.strokes.length), skiClean(a) / a.strokes.length],
      ['Strokes a minute', `${Math.round(a.rate)}`, null],
      ['Trunk fold', `${Math.round(a.lean)}°`, null],
      ['Arms only', pct(a.shares.arms), -a.shares.arms],
      ['Rushing back up', pct(a.shares.rush), -a.shares.rush],
    ],
    summary: (a) => {
      const lines = [`${Math.round(a.rate)} strokes a minute, trunk fold ${Math.round(a.lean)} degrees, ${pct(skiClean(a) / a.strokes.length)} clean strokes.`];
      const found = Object.entries(a.shares).filter(([, v]) => v > 0).map(([k, v]) => `${SKI_FAULTS[k].toLowerCase()} on ${pct(v)}`);
      if (found.length) lines.push(`Faults: ${found.join(', ')}.`);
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
    footnote: 'The app watches the arm nearest the camera, so hand-over-hand pulling shows as one pull for every two hands. It cannot see the rope, the sled or the lines on the floor. Treat cues as a starting point, and stop if anything hurts.',
    analyse: analyseSledPull, coach: coachSledPull, loop: sledPullLoop,
    samples: () => [sledPullTrack(SLED_PULL_SAMPLE_FRESH), sledPullTrack(SLED_PULL_SAMPLE_TIRED)],
    legend: [['good', 'Clean'], ['close', 'One fault'], ['noRep', 'Two or more']],
    items: (a) => a.pulls.map((s) => ({
      id: s.id, t: s.t, verdict: s.verdict, dot: s.afterBreak, lead: 0.3,
      name: `Pull ${s.id + 1}`, detail: s.faults.map((k) => SLED_PULL_FAULTS[k]).join(', '),
    })),
    dotLabel: (a) => (a.breaks.length ? 'After a pause' : null),
    subline: (a) => `${Math.round(a.rate)} pulls a minute${a.walks ? ', walking back' : ''}`,
    stats: (a) => [
      [`${Math.round(a.rate)}`, 'pulls a minute'],
      [a.breaks.length ? `${a.breaks.length} · ${Math.round(a.restTotal)} s` : '0', a.breaks.length === 1 ? 'pause' : 'pauses'],
      [pct(sledPullClean(a) / a.pulls.length), 'clean pulls'],
    ],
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
      ['Clean pulls', pct(sledPullClean(a) / a.pulls.length), sledPullClean(a) / a.pulls.length],
      ['Pulls a minute', `${Math.round(a.rate)}`, a.rate],
      ['Stood still', `${Math.round(a.restTotal)} s`, -a.restTotal],
      ['Arms only', pct(a.shares.arms), -a.shares.arms],
      ['Body lean', `${Math.round(a.swing)}°`, null],
    ],
    summary: (a) => {
      const lines = [`${Math.round(a.rate)} pulls a minute while working, ${pct(sledPullClean(a) / a.pulls.length)} clean pulls.`];
      const found = Object.entries(a.shares).filter(([, v]) => v > 0).map(([k, v]) => `${SLED_PULL_FAULTS[k].toLowerCase()} on ${pct(v)}`);
      if (found.length) lines.push(`Faults: ${found.join(', ')}.`);
      if (a.breaks.length) lines.push(`Pauses: ${a.breaks.length}, ${Math.round(a.restTotal)} s in total.`);
      return lines;
    },
  },
};

export const COMING = [
  { number: 2, name: 'Sled push', measures: 'Body angle, step length, stops', phase: 'Next' },
  { number: 4, name: 'Burpee broad jumps', measures: 'Time on the floor against time in the air', phase: 'Later' },
  { number: 6, name: 'Farmers carry', measures: 'Posture, stride rate, put-downs', phase: 'Later' },
  { number: 7, name: 'Sandbag lunges', measures: 'Back-knee touch, upright torso, step length', phase: 'Later' },
];
