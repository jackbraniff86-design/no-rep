// The screens. Four of them, picked by the address after the #:
//   #/            home
//   #/s/<station> one station: film, history, trend
//   #/c/<id>      one clip's result
//   #/c/<id>/vs   that clip against an earlier one (ghost overlay)
//   #/pay[/<station>]  Race Pass and Coach Review
//   #/welcome     back from paying

import { STATIONS, COMING } from './stations.js';
import { clock, duration, frameAt, heightCm, setHeightCm } from './pose.js';
import './inapp.js';
import { makeGradedVideo, saveVideo, recordFormat } from './export.js';
import * as store from './store.js';
import { trackVideo } from './tracker.js';
import { drawFrame, drawGhost, barChart, lineChart, COLORS } from './draw.js';
import { LINKS, PRICES, hasPass, passUntil, passEmail, claimFromUrl, askRestore, takeNote, mayFilm } from './pay.js';

const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (ms, withYear = true) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
const two = (n) => String(n).padStart(2, '0');
const scoreColor = (s) => (s >= 85 ? 'mint' : s >= 65 ? 'mustard' : 'coral');

let cleanups = [];
function cleanup() { for (const fn of cleanups) { try { fn(); } catch (e) { /* ignore */ } } cleanups = []; }

// The analysis in progress, if any.
let job = null;

async function startJob(stationKey, source, isDemo = false) {
  const st = STATIONS[stationKey];
  const signal = { cancelled: false };
  job = { station: stationKey, phase: 'model', p: 0, signal };
  render();
  try {
    const file = typeof source === 'string' ? await (await fetch(source)).blob() : source;
    const track = await trackVideo(file, {
      fps: st.fps, signal,
      onProgress: (phase, p) => {
        if (!job || job.signal !== signal) return;
        const changed = job.phase !== phase;
        job.phase = phase; job.p = p;
        if (changed) render();
        else {
          const bar = document.getElementById('job-bar');
          if (bar) bar.style.width = `${Math.round(p * 100)}%`;
        }
      },
    });
    if (signal.cancelled) return;
    const analysis = st.analyse(track);
    if (analysis.retake) {
      job = { station: stationKey, phase: 'retake', message: analysis.retake, signal };
      render();
      return;
    }
    const clip = await store.saveClip({
      id: store.newId(), station: stationKey, date: Date.now(), analysis, coaching: st.coach(analysis),
      loop: st.loop(track, analysis), isSample: isDemo, hasVideo: false, note: '',
    }, track, file);
    job = null;
    location.hash = `#/c/${clip.id}`;
  } catch (e) {
    if (signal.cancelled || e.message === 'cancelled') return;
    console.error(e);
    const offline = !navigator.onLine;
    job = {
      station: stationKey, phase: 'failed', signal,
      message: offline ? 'The tracking model needs a connection the first time. Get online and try again.' : (e.message || "That didn't work. Try another clip."),
    };
    render();
  }
}

async function addSamples(stationKey) {
  const st = STATIONS[stationKey];
  await store.clearSamples(stationKey);
  const [fresh, tired] = st.samples();
  const make = async (track, date) => {
    const analysis = st.analyse(track);
    return store.saveClip({
      id: store.newId(), station: stationKey, date, analysis, coaching: st.coach(analysis),
      loop: st.loop(track, analysis), isSample: true, hasVideo: false, note: '',
    }, track, null);
  };
  await make(fresh, Date.now() - 35 * 86400000);
  const today = await make(tired, Date.now());
  location.hash = `#/c/${today.id}`;
}

// ---------- Home ----------

// Black and white stock photos (Pexels licence), one per station, saved in app/img.
const PHOTO = { ski: 'ski', sledPush: 'sledpush', sledPull: 'sledpull', rowing: 'rowing', wallBalls: 'wallballs' };

async function home() {
  const clips = await store.allClips();
  const tiles = Object.values(STATIONS).sort((a, b) => a.number - b.number).map((st) => {
    const last = clips.filter((c) => c.station === st.key).pop();
    return `<a class="tile photo big" href="#/s/${st.key}" style="--img:url(img/${PHOTO[st.key]}.jpg)">
      <div class="row"><span class="kicker">Station ${two(st.number)} · Side-on</span><span class="arrow">↗</span></div>
      <div class="tile-title">${st.name}</div>
      ${last ? `<div class="row left"><span class="huge">${last.coaching.score}</span>
          <span><span class="kicker">Last set</span><br><b>${esc(last.coaching.verdictLine)}</b></span></div>
          <p class="strong">Fix: ${esc(last.coaching.fix.title)}</p>`
        : `<p class="strong">${st.blurb}</p>`}
    </a>`;
  }).join('');
  const coming = COMING.map((c) => `<div class="tile panel slim row">
      <span class="num">${two(c.number)}</span>
      <span class="grow"><b>${c.name}</b><br><span class="dim">${c.measures}</span></span>
      <span class="pill ${c.phase === 'Next' ? 'lilac' : ''}">${c.phase}</span></div>`).join('');
  app.innerHTML = `
    <p class="kicker top">No Rep</p>
    <h1>Film a set.<br>Fix <em>one</em> thing.</h1>
    ${tiles}
    ${hasPass() ? '' : `<a class="tile panel row" href="#/pay"><span><span class="kicker">Race Pass · 12 weeks</span><br><b>Unlimited clips on every station. One payment, nothing renews.</b></span><span class="stat">£24.99</span></a>`}
    <p class="kicker section">Coming next</p>
    ${coming}
    <p class="small dim">${hasPass() ? `Race Pass active until ${day(passUntil())}.` : 'Your first clip on each station is free. Already bought a Race Pass? <a href="#/pay" style="text-decoration:underline">Restore it</a>.'}</p>
    <p class="small dim">Your video is analysed on this phone and never uploaded. To keep this on your home screen, use Share, then Add to Home Screen.</p>
    <p class="small dim">Not affiliated with or endorsed by HYROX. <a href="../" style="text-decoration:underline">About No Rep</a> · <a href="../legal.html" style="text-decoration:underline">Terms and privacy</a></p>`;
}

// ---------- Station ----------

function jobTile(stationKey) {
  if (!job || job.station !== stationKey) return '';
  if (job.phase === 'model' || job.phase === 'tracking') {
    const label = job.phase === 'model' ? 'Getting the tracker ready' : 'Tracking your joints';
    return `<div class="tile mint"><div class="row"><span class="kicker">${label}</span>
        <button class="x" data-act="cancel-job" aria-label="Cancel">✕</button></div>
      <div class="bar"><div id="job-bar" style="width:${Math.round(job.p * 100)}%"></div></div>
      <p>${job.phase === 'model' ? 'A one-off download of about 9 MB the first time.' : "This happens on your phone. The video isn't uploaded. Keep this screen open."}</p></div>`;
  }
  return `<div class="tile mustard"><div class="row"><span class="kicker">${job.phase === 'retake' ? 'Retake needed' : "That didn't work"}</span>
      <button class="x" data-act="cancel-job" aria-label="Dismiss">✕</button></div>
    <p class="strong">${esc(job.message)}</p></div>`;
}

async function station(key) {
  const st = STATIONS[key];
  if (!st) { location.hash = '#/'; return; }
  const history = (await store.allClips()).filter((c) => c.station === key);
  let body = '';
  if (!history.length) {
    body = `<div class="tile lilac"><span class="kicker">How to film it</span>
      ${st.howTo.map((t, i) => `<div class="step"><b>${i + 1}</b><span>${t}</span></div>`).join('')}
      <p class="strong">${st.promise}</p></div>`;
  } else {
    if (history.length >= 2) {
      const pts = history.map((c) => ({ v: st.trend(c.analysis).v, label: day(c.date, false) }));
      const last = st.trend(history[history.length - 1].analysis);
      const change = pts[pts.length - 1].v - pts[0].v;
      const improved = last.better === 'down' ? change <= 0 : change >= 0;
      body += `<div class="tile ${improved ? 'mint' : 'mustard'}"><span class="kicker">${st.trendTitle}</span>
        <div class="row left"><span class="huge">${last.text}</span><b>${st.trendChange(change)}</b></div>
        ${lineChart(pts)}<p class="small">${st.trendNote}</p></div>`;
    }
    const keys = history.map((c) => c.coaching.fatigueKey).filter(Boolean);
    if (keys.length >= 2) {
      const counts = {};
      for (const k of keys) counts[k] = (counts[k] || 0) + 1;
      const [top, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      body += `<div class="tile lilac"><span class="kicker">What breaks first</span>
        <p class="lead">${st.fatigueNames[top] || 'Form'} goes first in ${n} of your ${history.length} clips.</p></div>`;
    }
    body += `<p class="kicker section">Your clips</p>` + [...history].reverse().map((c) => `
      <a class="tile panel slim row" href="#/c/${c.id}">
        <span class="score ${scoreColor(c.coaching.score)}">${c.coaching.score}</span>
        <span class="grow"><b>${day(c.date)}</b>${c.isSample ? ` <span class="pill">${c.hasVideo ? 'Demo' : 'Sample'}</span>` : ''}<br>
          <span class="dim">${esc(c.coaching.verdictLine)}</span></span>
        <span class="dim">›</span></a>`).join('');
    if (history.some((c) => c.isSample)) body += `<button class="link" data-act="clear-samples">Clear the sample and demo clips</button>`;
  }
  const busy = job && job.station === key && (job.phase === 'model' || job.phase === 'tracking');
  const open = mayFilm(history);
  const filmBtn = open
    ? `<label class="btn coral ${busy ? 'off' : ''}"><input type="file" accept="video/*" capture="environment" data-act="pick" hidden ${busy ? 'disabled' : ''}>Film a set</label>`
    : `<a class="btn coral" href="#/pay/${key}">Film a set</a>`;
  const chooseBtn = open
    ? `<label class="btn panel ${busy ? 'off' : ''}"><input type="file" accept="video/*" data-act="pick" hidden ${busy ? 'disabled' : ''}>Choose a video</label>`
    : `<a class="btn panel" href="#/pay/${key}">Choose a video</a>`;
  app.innerHTML = `
    <div class="banner" style="--img:url(img/${PHOTO[key]}.jpg)">
      <a class="back" href="#/" aria-label="Back">‹</a>
      <div><p class="kicker">Station ${two(st.number)}</p>
      <h1>${st.name === st.italic ? `<em>${st.name}</em>` : st.name.replace(st.italic, `<em>${st.italic}</em>`)}</h1></div>
    </div>
    ${jobTile(key)}
    ${heightTile()}
    ${filmBtn}
    ${open && !hasPass() ? '<p class="small dim">Your first clip on this station is free.</p>' : ''}
    ${!open ? '<p class="small dim">You have used your free clip on this station. The Race Pass gives you unlimited clips on every station for 12 weeks, for £24.99.</p>' : ''}
    <div class="two">
      ${chooseBtn}
      <button class="btn panel" data-act="samples">Try a sample set</button>
    </div>
    ${st.demo ? `<button class="btn panel ${busy ? 'off' : ''}" data-act="demo">Try it on a real video</button>
    <p class="small dim">${st.demo.note}</p>` : ''}
    ${st.styles ? styleTest(st, history) : ''}
    ${body}`;
  app.onchange = (e) => {
    if (e.target.dataset.act === 'pick' && e.target.files[0]) startJob(key, e.target.files[0]);
    if (e.target.dataset.act === 'height') { setHeightCm(e.target.value); render(); }
  };
  app.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'samples') addSamples(key);
    if (act === 'demo' && !busy) startJob(key, st.demo.url, true);
    if (act === 'clear-samples') { await store.clearSamples(key); render(); }
    if (act === 'cancel-job') { if (job) job.signal.cancelled = true; job = null; render(); }
  };
}

// The style used on a sled clip: what the athlete picked, else the app's guess.
const styleOfClip = (st, clip) => clip.style || st.styleOf(clip.analysis);

function styleTile(st, clip) {
  const guess = st.styleOf(clip.analysis), now = styleOfClip(st, clip);
  return `<div class="tile panel style-tile"><div class="row"><span class="kicker">Style</span>
      <span class="small dim">${clip.style ? 'You set this' : guess ? "The app's guess. Tap to correct it." : 'Not seen. Tap the one you used.'}</span></div>
    <div class="seg" style="grid-template-columns:repeat(${Object.keys(st.styles).length},1fr);margin-top:10px">
      ${Object.entries(st.styles).map(([k, label]) => `<button data-act="style" data-style="${k}" class="${now === k ? 'on' : ''}">${label}</button>`).join('')}</div></div>`;
}

function paceTile(p) {
  return `<div class="tile panel"><span class="kicker">${p.title}</span>${barChart(p)}<p class="small dim">${p.caption}</p></div>`;
}

// The style test: one clip per style, compared on speed. Real clips only, not samples.
function styleTest(st, history) {
  const real = history.filter((c) => !c.isSample);
  const by = {};
  for (const c of real) {
    const k = styleOfClip(st, c), sc = st.styleScore(c.analysis);
    if (!k || !sc) continue;
    if (!by[k] || (sc.better === 'up' ? sc.v > by[k].v : sc.v < by[k].v)) by[k] = { ...sc, date: c.date };
  }
  const tried = Object.keys(by);
  const better = tried.length ? by[tried[0]].better : 'up';
  const best = tried.sort((x, y) => (better === 'up' ? by[y].v - by[x].v : by[x].v - by[y].v))[0];
  const rows = Object.entries(st.styles).map(([k, label]) => {
    const r = by[k];
    const gap = r && best && k !== best ? Math.abs(Math.round((r.v / by[best].v - 1) * 100)) : 0;
    return `<div class="row" style="padding:8px 0;border-top:1px solid #222">
      <b>${label}</b><span>${r ? `<b>${r.text}</b>${k === best && tried.length > 1 ? ' · fastest' : gap ? ` · ${gap}% ${better === 'up' ? 'slower' : 'longer'}` : ''}` : '<span style="opacity:0.6">Not filmed yet</span>'}</span></div>`;
  }).join('');
  const verdict = tried.length >= 2
    ? `<p class="lead">${st.styles[best]} is your fastest so far.</p>`
    : `<p class="strong">Which style is fastest for you? Nobody can tell you that from a textbook: film one ${st.key === 'sledPull' ? 'length' : 'push'} in each and find out.</p>`;
  return `<div class="tile mustard"><span class="kicker">Style test · ${st.styleWhat}</span>${verdict}${rows}
    <p class="small" style="margin-top:10px">${st.styleHow} Best clip in each style counts. After filming, check the style on the result is right.</p></div>`;
}

// Height, asked once: it turns the tracking's shin lengths into real centimetres.
function heightTile() {
  const h = heightCm();
  return `<label class="tile panel slim row height">
    <span class="grow"><b>Your height</b><br><span class="dim small">${h ? 'Used to turn the tracking into centimetres.' : 'Add it so distances are in real centimetres.'}</span></span>
    <input type="number" inputmode="numeric" min="120" max="230" step="1" placeholder="178" value="${h || ''}" data-act="height" aria-label="Your height in centimetres"><b>cm</b></label>`;
}

// ---------- Paying ----------

function pay(stationKey) {
  const st = STATIONS[stationKey];
  const problem = takeNote();
  app.innerHTML = `
    <a class="back" href="${st ? `#/s/${st.key}` : '#/'}" aria-label="Back">‹</a>
    ${problem ? `<div class="tile mustard"><span class="kicker">That didn't work</span><p class="strong">${esc(problem)}</p></div>` : ''}
    <p class="kicker">Keep going</p>
    <h1>Stop leaking <em>time.</em></h1>
    <p class="lead">Every station you lose energy on costs you time on the next run. Find the leak, fix it, and prove it clip against clip.</p>
    <div class="tile mustard">
      <div class="row"><span class="kicker">Race Pass · 12 weeks</span><span class="kicker">One payment</span></div>
      <div class="row left"><span class="huge">${PRICES.race}</span></div>
      <p class="strong">Unlimited clips on every station for a full race build. Your energy leaks, the one fix that saves you the most time, and your progress clip against clip.</p>
      <a class="btn"  href="${LINKS.race}">Get the Race Pass</a>
      <p class="small">No subscription, nothing renews. Buy it on the phone you film with. We email you a link to use it on another phone too.</p>
    </div>
    <div class="tile coral">
      <div class="row"><span class="kicker">Coach Review · one station</span></div>
      <div class="row left"><span class="huge">${PRICES.review}</span></div>
      <p class="strong">Jack Braniff watches your clip and the app's numbers and sends you a short video: where you are leaking energy and time, and what to fix first.</p>
      <a class="btn"  href="${LINKS.review}">Book a Coach Review</a>
      <p class="small">Jack emails you within 24 hours of paying to collect your clip.</p>
    </div>
    <form class="tile panel" id="restore" novalidate>
      <span class="kicker">Already bought a Race Pass?</span>
      <p class="strong">Put in the email you paid with and we'll send a link that switches it on here.</p>
      <input type="email" name="email" autocomplete="email" placeholder="Your email" required class="field">
      <button class="btn panel" type="submit" style="margin-top:10px">Restore my pass</button>
      <p class="small dim" data-msg></p>
    </form>
    <p class="small dim">Payments are taken by Stripe. Your first clip on each station stays free. <b>14-day money-back promise</b> on the Race Pass. By buying you agree to our <a href="../legal.html#paying" style="text-decoration:underline">terms</a>; see <a href="../legal.html#refunds" style="text-decoration:underline">refunds</a> and <a href="../legal.html#privacy" style="text-decoration:underline">privacy</a>.</p>`;
  const form = app.querySelector('#restore');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const msg = form.querySelector('[data-msg]'), btn = form.querySelector('button');
    const email = form.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Enter the email you paid with.'; return; }
    btn.disabled = true; btn.textContent = 'Sending…';
    const r = await askRestore(email);
    btn.disabled = false; btn.textContent = 'Restore my pass';
    msg.textContent = r.ok ? 'If that email bought a Race Pass, a link is on its way. Open it on this phone.' : r.error;
  };
}

function welcome() {
  app.innerHTML = `
    <p class="kicker top">Race Pass</p>
    <h1>You're <em>in.</em></h1>
    <div class="tile mint"><span class="kicker">Active until</span>
      <div class="row left"><span class="huge">${day(passUntil(), false)}</span></div>
      <p class="strong">Unlimited clips on every station. Film a set, fix one thing, then film it again.</p>
      ${passEmail() ? `<p class="small">We've emailed ${esc(passEmail())} a link to use it on another phone or browser.</p>` : ''}</div>
    <a class="btn coral" href="#/">Pick a station</a>`;
}

// ---------- Result ----------

async function result(id) {
  const clip = await store.getClip(id);
  if (!clip) { location.hash = '#/'; return; }
  const st = STATIONS[clip.station];
  const [track, video, all] = await Promise.all([store.getTrack(id), clip.hasVideo ? store.getVideo(id) : null, store.allClips()]);
  const a = clip.analysis, c = clip.coaching;
  const items = st.items(a);
  const flagged = items.filter((i) => i.verdict !== 'good' || i.detail);
  const others = all.filter((x) => x.station === clip.station && x.id !== id);
  const chart = st.chart(a);
  const dotLabel = st.dotLabel(a);
  const total = duration(track);
  const videoUrl = video ? URL.createObjectURL(video) : null;
  if (videoUrl) cleanups.push(() => URL.revokeObjectURL(videoUrl));
  const maxW = `min(100%, calc(62vh * ${track.aspect.toFixed(4)}))`;

  app.innerHTML = `
    <a class="back" href="#/s/${clip.station}" aria-label="Back">‹</a>
    <div class="row left head">
      <span class="scorebox ${scoreColor(c.score)}">${c.score}</span>
      <span><span class="kicker">${day(clip.date)}${clip.isSample ? (clip.hasVideo ? ' · Demo' : ' · Sample') : ''}</span>
        <div class="verdict">${esc(c.verdictLine)}</div>
        <span class="dim">${esc(st.subline(a))}</span></span>
    </div>
    <div class="tile ${c.fix.key === 'none' ? 'mint' : 'mustard'} big">
      <div class="row"><span class="kicker">The one fix</span>
        ${c.fix.secondsPer100 >= 2 ? `<span class="pill white">About ${Math.round(c.fix.secondsPer100)} s over 100 reps</span>` : ''}</div>
      <div class="fix-title">${esc(c.fix.title)}</div>
      <p class="strong">${esc(c.fix.why)}</p>
      <hr>
      <span class="kicker">Cue</span><p class="lead">${esc(c.fix.cue)}</p>
      <span class="kicker">Drill</span><p class="strong">${esc(c.fix.drill)}</p>
    </div>
    <p class="kicker section">Every ${st.unit}</p>
    <div class="player" style="aspect-ratio:${track.aspect.toFixed(4)};width:${maxW}">
      ${videoUrl ? `<video src="${videoUrl}" muted playsinline preload="auto"></video>` : ''}
      <canvas></canvas>
      <button class="play" data-act="play" aria-label="Play or pause">▶</button>
      <span class="time">0:00</span>
    </div>
    <div class="strip">${items.map((i) => `<button class="rep ${i.verdict}" data-t="${i.t}" data-lead="${i.lead}"
        aria-label="${i.name}${i.detail ? `, ${esc(i.detail)}` : ''}, at ${clock(i.t)}">${i.id + 1}${i.dot ? '<i></i>' : ''}</button>`).join('')}</div>
    <div class="legend">${st.legend.map(([k, label]) => `<span><i class="${k}"></i>${label}</span>`).join('')}
      ${dotLabel ? `<span><i class="dot"></i>${dotLabel}</span>` : ''}</div>
    ${recordFormat() ? `<div class="tile coral" id="export"><span class="kicker">Post it</span>
      <p class="strong">Save this clip with your score, every ${st.unit} and the one fix drawn on it.</p>
      <button class="btn"  data-act="export">Make my graded video</button>
      <p class="small">Made on this phone at normal speed, so it takes as long as your clip. Keep this screen open.</p></div>` : ''}
    ${flagged.length ? `<div class="tile panel list">${flagged.map((i) => `<button class="line" data-t="${i.t}" data-lead="${i.lead}">
        <b>${i.name}</b><span class="dim mono">${clock(i.t)}</span><span class="grow right">${esc(i.detail)}</span><span>▶</span></button>`).join('')}</div>` : ''}
    ${st.styles ? styleTile(st, clip) : ''}
    ${st.pace ? paceTile(st.pace(a)) : ''}
    <div class="tile panel"><span class="kicker">${chart.title}</span>${barChart(chart)}<p class="small dim">${chart.caption}</p></div>
    <div class="three">${st.stats(a).map(([v, label]) => `<div class="tile panel slim"><div class="stat">${v}</div><span class="small dim">${label}</span></div>`).join('')}</div>
    ${c.fatigueLine ? `<div class="tile lilac"><span class="kicker">As you tired</span><p class="lead">${esc(c.fatigueLine)}</p></div>` : ''}
    ${others.length ? `<a class="tile coral row" href="#/c/${id}/vs"><span><span class="kicker">Compare</span>
        <p class="lead">Ghost overlay against an earlier clip</p></span><span class="arrow">↗</span></a>` : ''}
    <div class="tile panel"><span class="kicker">Coach</span>
      <textarea rows="2" placeholder="Add a note to this clip">${esc(clip.note || '')}</textarea>
      <button class="link white" data-act="share">Send analysis</button></div>
    <p class="small dim">${st.footnote}</p>
    <button class="link" data-act="delete">Delete this clip</button>`;

  // Playback: the video if there is one, otherwise a plain clock driving the skeleton.
  const vid = app.querySelector('video');
  const canvas = app.querySelector('canvas');
  const playBtn = app.querySelector('.play');
  const timeEl = app.querySelector('.time');
  let playing = false, clockT = 0, lastStamp = null, raf = 0, exporting = null, made = null;
  const now = () => (vid ? vid.currentTime : clockT);
  const setPlaying = (on) => {
    playing = on;
    playBtn.textContent = on ? '❚❚' : '▶';
    if (vid) { if (on) vid.play().catch(() => {}); else vid.pause(); }
    lastStamp = null;
  };
  const seek = (t) => {
    const to = Math.min(Math.max(0, t), total);
    if (vid) vid.currentTime = to; else clockT = to;
  };
  if (vid) vid.addEventListener('ended', () => setPlaying(false));
  const tick = (stamp) => {
    if (!vid && playing) {
      if (lastStamp !== null) clockT += (stamp - lastStamp) / 1000;
      lastStamp = stamp;
      if (clockT >= total) { clockT = total; setPlaying(false); }
    }
    drawFrame(canvas, track, frameAt(track, now()), {
      color: vid ? COLORS.mustard : COLORS.ink, kneeLine: clip.station === 'wallBalls', side: a.side,
    });
    timeEl.textContent = clock(now());
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  cleanups.push(() => { cancelAnimationFrame(raf); if (vid) vid.pause(); if (exporting) exporting.cancelled = true; });

  const note = app.querySelector('textarea');
  note.oninput = () => store.setNote(id, note.value);
  app.onchange = null;
  app.onclick = async (e) => {
    const jump = e.target.closest('[data-t]');
    if (jump) {
      seek(parseFloat(jump.dataset.t) - parseFloat(jump.dataset.lead || '0.5'));
      setPlaying(true);
      app.querySelector('.player').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'style') {
      const pick = e.target.closest('[data-style]').dataset.style;
      clip.style = pick === st.styleOf(a) ? null : pick;
      await store.setStyle(id, clip.style);
      app.querySelector('.style-tile').outerHTML = styleTile(st, clip);
      return;
    }
    if (act === 'export' || act === 'save-export') {
      const btn = e.target.closest('[data-act]');
      if (act === 'save-export' && made) { await saveVideo(made); return; }
      if (exporting) { exporting.cancelled = true; return; }
      setPlaying(false);
      exporting = { cancelled: false };
      const tick = (p) => { btn.textContent = `Making your video… ${Math.round(p * 100)}% (tap to stop)`; };
      tick(0);
      try {
        made = await makeGradedVideo({
          videoBlob: video, track, signal: exporting, onProgress: tick,
          card: {
            station: st.name, score: c.score, verdict: c.verdictLine, fix: c.fix.title, fixGood: c.fix.key === 'none',
            items, legend: Object.fromEntries(st.legend),
          },
        });
        btn.dataset.act = 'save-export';
        btn.textContent = 'Save or share the video';
        btn.insertAdjacentHTML('afterend', '<p class="small" style="margin-top:8px">On an iPhone, pick Save Video to put it in Photos.</p>');
      } catch (err) {
        btn.textContent = 'Make my graded video';
        if (err.message !== 'cancelled') { console.error(err); alert(err.message || "Couldn't make the video."); }
      } finally { exporting = null; }
      return;
    }
    if (act === 'play') {
      if (!playing && now() >= total - 0.1) seek(0);
      setPlaying(!playing);
    }
    if (act === 'delete' && confirm("Delete this clip and its video? This can't be undone.")) {
      await store.deleteClip(id);
      location.hash = `#/s/${clip.station}`;
    }
    if (act === 'share') {
      const text = [
        `${st.name}, ${day(clip.date)}`, `Score ${c.score}. ${c.verdictLine}.`, ...st.summary(a),
        `Fix: ${c.fix.title}. ${c.fix.why}`, c.fatigueLine, note.value ? `Note: ${note.value}` : null,
      ].filter(Boolean).join('\n');
      try {
        if (navigator.share) await navigator.share({ text });
        else { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; }
      } catch (err) { /* the share sheet was closed */ }
    }
  };
}

// ---------- Compare ----------

async function compare(id) {
  const today = await store.getClip(id);
  if (!today) { location.hash = '#/'; return; }
  const st = STATIONS[today.station];
  const others = (await store.allClips()).filter((x) => x.station === today.station && x.id !== id);
  if (!others.length) { location.hash = `#/c/${id}`; return; }
  const first = others[0];
  const best = others.reduce((b, x) => (x.coaching.score > b.coaching.score ? x : b));
  let against = first;

  const draw = () => {
    const rowsNow = st.compare(today.analysis), rowsThen = st.compare(against.analysis);
    const arrow = (better) => (better === 0 ? '' : `<i class="${better > 0 ? 'up' : 'down'}" aria-label="${better > 0 ? 'better' : 'worse'}">${better > 0 ? '↗' : '↘'}</i>`);
    const rows = [`<div class="line"><span class="grow">Score</span><span class="then">${against.coaching.score}</span>
        <span class="now">${today.coaching.score}${arrow(today.coaching.score - against.coaching.score)}</span></div>`]
      .concat(rowsNow.map(([label, text, good], i) => `<div class="line"><span class="grow">${label}</span>
        <span class="then">${rowsThen[i][1]}</span>
        <span class="now">${text}${good === null ? '' : arrow(Math.abs(good - rowsThen[i][2]) < 1e-9 ? 0 : good - rowsThen[i][2])}</span></div>`));
    app.innerHTML = `
      <a class="back" href="#/c/${id}" aria-label="Back">‹</a>
      <p class="kicker">Compare</p>
      <h1>You against <em>you</em></h1>
      ${best.id !== first.id ? `<div class="seg"><button data-pick="first" class="${against.id === first.id ? 'on' : ''}">First clip</button>
        <button data-pick="best" class="${against.id === best.id ? 'on' : ''}">Best clip</button></div>` : ''}
      <div class="tile panel">
        ${today.loop ? '<canvas class="ghost"></canvas>' : '<p class="strong">Nothing to overlay for this clip.</p>'}
        <div class="legend"><span><i class="bar-white"></i>${day(today.date, false)}</span><span><i class="bar-lilac"></i>${day(against.date, false)}</span></div>
        <p class="small dim">One typical ${st.unit} from each clip, lined up at the ankle and slowed down.</p>
      </div>
      <div class="tile panel list table">
        <div class="line head"><span class="grow"></span><span class="then">${day(against.date, false)}</span><span class="now">${day(today.date, false)}</span></div>
        ${rows.join('')}
      </div>`;
    cleanup();
    const canvas = app.querySelector('canvas.ghost');
    if (canvas) {
      const period = 2.6;
      let raf = 0;
      const tick = (stamp) => {
        drawGhost(canvas, today.loop, against.loop, ((stamp / 1000) % period) / period);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      cleanups.push(() => cancelAnimationFrame(raf));
    }
  };
  draw();
  app.onchange = null;
  app.onclick = (e) => {
    const pick = e.target.closest('[data-pick]')?.dataset.pick;
    if (pick) { against = pick === 'best' ? best : first; draw(); }
  };
}

// ---------- Router ----------

async function render() {
  cleanup();
  app.onclick = null;
  app.onchange = null;
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  try {
    if (parts[0] === 's') await station(parts[1]);
    else if (parts[0] === 'pay') pay(parts[1]);
    else if (parts[0] === 'welcome') welcome();
    else if (parts[0] === 'c' && parts[2] === 'vs') await compare(parts[1]);
    else if (parts[0] === 'c') await result(parts[1]);
    else await home();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<a class="back" href="#/" aria-label="Back">‹</a><div class="tile mustard"><span class="kicker">Something went wrong</span>
      <p class="strong">${esc(e.message || e)}</p></div>`;
  }
}

let lastHash = null;
window.addEventListener('hashchange', () => {
  if (location.hash !== lastHash) { lastHash = location.hash; window.scrollTo(0, 0); }
  render();
});
// Back from paying, or from a restore link: check with the server before the first screen.
claimFromUrl().finally(() => { lastHash = location.hash; render(); });

// For testing from the console: analyse a video by address.
window.noRep = { analyseUrl: (url, stationKey = 'wallBalls') => startJob(stationKey, url) };
