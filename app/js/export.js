// The graded video: the clip with the skeleton, the score, each stroke or rep as it happens, and the one fix,
// drawn into a portrait 720 x 1280 canvas and recorded in real time with MediaRecorder. Made on the phone, like
// everything else; nothing is uploaded. Played back at normal speed, so a 40 second clip takes 40 seconds.

import { frameAt, seen } from './pose.js';
import { drawBones, COLORS, VERDICT } from './draw.js';

const W = 720, H = 1280;
const FONT = 'system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
const SCORE_COLOR = (s) => (s >= 85 ? COLORS.mint : s >= 65 ? COLORS.mustard : COLORS.coral);

/** The first format this browser can record: MP4 on iPhones and recent Chrome, WebM otherwise. */
export function recordFormat() {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const type = types.find((t) => MediaRecorder.isTypeSupported(t));
  return type ? { type, ext: type.startsWith('video/mp4') ? 'mp4' : 'webm' } : null;
}

function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fill();
}

// The crop: as wide as the box allows (in units of the clip's height), centred on where the athlete moves.
const crops = new WeakMap();
function cropWindow(track, boxAspect) {
  if (crops.has(track)) return crops.get(track);
  const aspect = track.aspect, cw = Math.min(aspect, boxAspect * 1.15);
  const xs = [];
  for (const f of track.frames) for (const p of f.p) if (p && p[2] >= 0.3) xs.push(p[0]);
  xs.sort((a, b) => a - b);
  const mid = xs.length ? (xs[Math.floor(xs.length * 0.05)] + xs[Math.floor(xs.length * 0.95)]) / 2 : aspect / 2;
  const out = { x0: Math.min(aspect - cw, Math.max(0, mid - cw / 2)), cw };
  crops.set(track, out);
  return out;
}

/**
 * One frame of the graded video at time t.
 * card: { station, score, verdict, fix, fixGood, items: [{ t, verdict, name, detail }], legend: { verdict: label } }
 */
export function paintCard(ctx, vid, track, card, t) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);

  // Header: brand, station, score, verdict.
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = COLORS.coral; ctx.font = `900 22px ${FONT}`;
  ctx.fillText('NO REP', 36, 62);
  ctx.fillStyle = COLORS.dim; ctx.font = `700 22px ${FONT}`;
  ctx.fillText(card.station.toUpperCase(), 36 + ctx.measureText('NO REP ').width + 12, 62);
  roundRect(ctx, 36, 84, 132, 132, 26, SCORE_COLOR(card.score));
  ctx.fillStyle = '#111'; ctx.font = `900 72px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText(String(card.score), 102, 176);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff'; ctx.font = `900 34px ${FONT}`;
  wrap(ctx, card.verdict, W - 36 - 196).slice(0, 3).forEach((l, i) => ctx.fillText(l, 192, 130 + i * 40));

  // The clip, fitted into the middle, with the skeleton over it.
  // A landscape clip is cropped to a window around the athlete, so they fill the frame.
  const box = { x: 0, y: 244, w: W, h: 760 };
  const aspect = track.aspect;
  const { x0, cw } = cropWindow(track, box.w / box.h);
  const s = Math.min(box.w / cw, box.h);
  const vw = cw * s, vh = s;
  const vx = box.x + (box.w - vw) / 2, vy = box.y + (box.h - vh) / 2;
  if (vid && vid.readyState >= 2 && vid.videoWidth) {
    const k = vid.videoWidth / aspect;
    ctx.drawImage(vid, x0 * k, 0, cw * k, vid.videoHeight, vx, vy, vw, vh);
  }
  const frame = frameAt(track, t);
  if (frame) {
    const point = (j) => { const p = seen(frame, j, 0.2); return p ? [vx + ((p[0] - x0) / cw) * vw, vy + (1 - p[1]) * vh] : null; };
    const width = Math.max(4, vw * 0.012);
    drawBones(ctx, point, COLORS.mustard, width, width * 2.4);
  }

  // The latest stroke or rep, as a label over the bottom of the clip.
  const done = card.items.filter((i) => i.t <= t + 0.05);
  const now = done[done.length - 1];
  if (now && t - now.t < 2.5) {
    const label = `${now.name} · ${now.detail || card.legend[now.verdict] || ''}`.replace(/ · $/, '');
    ctx.font = `900 30px ${FONT}`;
    const lw = Math.min(W - 72, ctx.measureText(label).width + 48);
    roundRect(ctx, (W - lw) / 2, vy + vh - 84, lw, 60, 30, VERDICT[now.verdict] || COLORS.panel);
    ctx.fillStyle = '#111'; ctx.textAlign = 'center';
    ctx.fillText(label, W / 2, vy + vh - 43, W - 100);
    ctx.textAlign = 'left';
  }

  // The strip: one chip per stroke or rep, coloured once it has happened.
  const n = card.items.length, gap = 6;
  const chipW = Math.min(56, (W - 72 - gap * (n - 1)) / Math.max(1, n));
  const sx = (W - (chipW * n + gap * (n - 1))) / 2;
  card.items.forEach((it, i) => {
    const on = it.t <= t + 0.05;
    roundRect(ctx, sx + i * (chipW + gap), 1024, chipW, 40, Math.min(12, chipW / 3), on ? (VERDICT[it.verdict] || COLORS.panel) : '#1d1d1f');
    if (chipW >= 26) {
      ctx.fillStyle = on ? '#111' : '#555'; ctx.font = `800 ${Math.round(Math.min(20, chipW * 0.45))}px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), sx + i * (chipW + gap) + chipW / 2, 1051);
      ctx.textAlign = 'left';
    }
  });

  // The one fix.
  roundRect(ctx, 36, 1088, W - 72, 150, 26, card.fixGood ? COLORS.mint : COLORS.mustard);
  ctx.fillStyle = '#111'; ctx.font = `800 20px ${FONT}`;
  ctx.fillText('THE ONE FIX', 64, 1128);
  ctx.font = `900 34px ${FONT}`;
  wrap(ctx, card.fix, W - 128).slice(0, 2).forEach((l, i) => ctx.fillText(l, 64, 1172 + i * 40));

  ctx.fillStyle = COLORS.dim; ctx.font = `700 18px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('Graded on No Rep · film a station, fix one thing', W / 2, 1266);
  ctx.textAlign = 'left';
}

/** Records the graded video. Resolves to a File. onProgress(0..1). Stops early if signal.cancelled. */
export async function makeGradedVideo({ videoBlob, track, card, onProgress = () => {}, signal = {} }) {
  const fmt = recordFormat();
  if (!fmt) throw new Error("This browser can't make a video. Try Safari or Chrome.");
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');

  const url = videoBlob ? URL.createObjectURL(videoBlob) : null;
  const vid = document.createElement('video');
  vid.muted = true; vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.preload = 'auto';
  // iPhones won't decode a video that isn't in the page, so it sits in the corner, invisible.
  vid.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
  document.body.appendChild(vid);
  const total = track.frames.length ? track.frames[track.frames.length - 1].t : 0;

  try {
    if (url) {
      vid.src = url;
      await new Promise((ok, fail) => { vid.onloadeddata = ok; vid.onerror = () => fail(new Error("Couldn't read the video.")); });
    }
    paintCard(ctx, vid, track, card, 0);
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: fmt.type, videoBitsPerSecond: 5_000_000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((ok) => { rec.onstop = ok; });
    rec.start(250);

    // Play through, then hold the last frame for a moment so the result can be read.
    const start = performance.now();
    if (url) await vid.play();
    const clock = () => (url ? vid.currentTime : (performance.now() - start) / 1000);
    await new Promise((done) => {
      let endAt = null;
      const step = () => {
        if (signal.cancelled) { done(); return; }
        const t = Math.min(clock(), total);
        paintCard(ctx, vid, track, card, t);
        onProgress(Math.min(1, t / Math.max(0.1, total)));
        const finished = url ? vid.ended || t >= total - 0.02 : t >= total;
        if (finished && endAt === null) endAt = performance.now() + 1500;
        if (endAt !== null && performance.now() >= endAt) { done(); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    rec.stop();
    stream.getTracks().forEach((tr) => tr.stop());
    await stopped;
    if (signal.cancelled) throw new Error('cancelled');
    const blob = new Blob(chunks, { type: fmt.type.split(';')[0] });
    const name = `no-rep-${card.station.toLowerCase().replace(/[^a-z]+/g, '-')}-${card.score}.${fmt.ext}`;
    return new File([blob], name, { type: blob.type });
  } finally {
    vid.pause();
    vid.remove();
    if (url) URL.revokeObjectURL(url);
  }
}

/** Hands the file to the share sheet (Save Video on an iPhone), or downloads it. Needs a fresh tap. */
export async function saveVideo(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'closed'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return 'downloaded';
}
