// Drawing: the tracked skeleton on a canvas, and small charts as SVG.

import { J, seen } from './pose.js';

export const COLORS = {
  coral: '#ff6b5e', mint: '#7fe0b5', mustard: '#f2c230', lilac: '#c4b0ff',
  ink: '#ffffff', black: '#000000', panel: '#161616', dim: '#8a8a8e',
};
export const VERDICT = { good: COLORS.mint, close: COLORS.mustard, noRep: COLORS.coral, none: '#3a3a3c' };

const BONES = [
  [J.nose, J.neck], [J.lSh, J.rSh], [J.lHip, J.rHip],
  [J.lSh, J.lEl], [J.lEl, J.lWr], [J.rSh, J.rEl], [J.rEl, J.rWr],
  [J.lSh, J.lHip], [J.rSh, J.rHip],
  [J.lHip, J.lKn], [J.lKn, J.lAn], [J.rHip, J.rKn], [J.rKn, J.rAn],
];

/** point(j) returns [x, y] in canvas pixels, or null. */
export function drawBones(ctx, point, color, width, headRadius) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [a, b] of BONES) {
    const pa = point(a), pb = point(b);
    if (!pa || !pb) continue;
    ctx.moveTo(pa[0], pa[1]);
    ctx.lineTo(pb[0], pb[1]);
  }
  ctx.stroke();
  for (let j = 2; j < 14; j++) {
    const p = point(j);
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p[0], p[1], width * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  const n = point(J.nose);
  if (n) { ctx.beginPath(); ctx.arc(n[0], n[1], headRadius, 0, Math.PI * 2); ctx.fill(); }
}

/** Sizes a canvas for sharp drawing and returns its 2D context in CSS pixels. */
export function fitCanvas(canvas) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

/** One frame of a clip: skeleton, plus the knee line for wall balls. */
export function drawFrame(canvas, track, frame, { color, kneeLine, side }) {
  const { ctx, w, h } = fitCanvas(canvas);
  if (!frame) return;
  const point = (j) => {
    const p = seen(frame, j, 0.2);
    return p ? [p[0] / track.aspect * w, (1 - p[1]) * h] : null;
  };
  if (kneeLine) {
    const kn = point(side === 'left' ? J.lKn : J.rKn) || point(side === 'left' ? J.rKn : J.lKn);
    const hip = point(side === 'left' ? J.lHip : J.rHip) || point(side === 'left' ? J.rHip : J.lHip);
    if (kn && hip) {
      ctx.strokeStyle = hip[1] >= kn[1] ? COLORS.mint : 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(0, kn[1]); ctx.lineTo(w, kn[1]); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  const width = Math.max(3, w * 0.012);
  drawBones(ctx, point, color, width, width * 2.4);
}

/** Ghost overlay: today's loop in white, the earlier clip's loop in lilac behind it. */
export function drawGhost(canvas, today, ghost, phase) {
  const { ctx, w, h } = fitCanvas(canvas);
  const step = Math.min(today.length - 1, Math.floor(phase * today.length));
  // Figures are in shin lengths with the ankle at the origin. Find a scale that fits both.
  let minX = 0, maxX = 0, maxY = 1;
  for (const loop of [today, ghost]) {
    if (!loop) continue;
    for (const f of loop) for (const p of f) if (p) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); maxY = Math.max(maxY, p[1]); }
  }
  const scale = Math.min(h / (maxY + 0.9), w / (maxX - minX + 1.2));
  const ox = w / 2 - ((minX + maxX) / 2) * scale, oy = h - scale * 0.35;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, oy); ctx.lineTo(w, oy); ctx.stroke();
  const mapper = (loop) => {
    const f = loop[Math.min(step, loop.length - 1)];
    return (j) => (f[j] && f[j][2] >= 0.2 ? [ox + f[j][0] * scale, oy - f[j][1] * scale] : null);
  };
  const width = Math.max(4, w * 0.014);
  if (ghost && ghost.length) drawBones(ctx, mapper(ghost), COLORS.lilac, width * 1.5, width * 2.6);
  drawBones(ctx, mapper(today), COLORS.ink, width, width * 2.2);
}

/** Bars above and below a line. bars: [{ v, verdict }]. */
export function barChart({ bars, line = 0 }) {
  const W = 320, H = 150, padL = 30, padB = 16, padT = 6;
  const vals = bars.map((b) => b.v);
  let lo = Math.min(line, ...vals), hi = Math.max(line, ...vals);
  if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
  const span = hi - lo;
  hi += span * 0.08; lo -= span * 0.08;
  const y = (v) => padT + (hi - v) / (hi - lo) * (H - padT - padB);
  const bw = (W - padL - 4) / Math.max(1, bars.length);
  const rects = bars.map((b, i) => {
    const y0 = y(Math.max(b.v, line)), y1 = y(Math.min(b.v, line));
    return `<rect x="${(padL + i * bw + bw * 0.12).toFixed(1)}" y="${y0.toFixed(1)}" width="${(bw * 0.76).toFixed(1)}" height="${Math.max(1.5, y1 - y0).toFixed(1)}" rx="2" fill="${VERDICT[b.verdict] || VERDICT.none}"/>`;
  }).join('');
  const ticks = [hi - span * 0.08, line, lo + span * 0.08].map((v) =>
    `<text x="${padL - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="${COLORS.dim}">${Math.round(v)}</text>`).join('');
  const every = bars.length > 20 ? 10 : 5;
  const labels = bars.map((_, i) => ((i + 1) % every === 0
    ? `<text x="${(padL + i * bw + bw / 2).toFixed(1)}" y="${H - 3}" text-anchor="middle" font-size="10" fill="${COLORS.dim}">${i + 1}</text>` : '')).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">${rects}
    <line x1="${padL}" x2="${W}" y1="${y(line).toFixed(1)}" y2="${y(line).toFixed(1)}" stroke="#fff" stroke-width="1.5"/>${ticks}${labels}</svg>`;
}

/** A line through one value per clip. points: [{ v, label }]. Drawn in white on a dark panel. */
export function lineChart(points) {
  const W = 320, H = 120, pad = 14, padB = 20;
  const vals = points.map((p) => p.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
  const m = (hi - lo) * 0.25; lo -= m; hi += m;
  const x = (i) => (points.length === 1 ? W / 2 : pad + i * (W - 2 * pad) / (points.length - 1));
  const y = (v) => pad + (hi - v) / (hi - lo) * (H - pad - padB);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="5" fill="#fff"/>`).join('');
  const first = points[0], last = points[points.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend chart">
    <path d="${path}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${dots}
    <text x="${pad}" y="${H - 4}" font-size="11" font-weight="700" fill="#9a9a9a">${first.label}</text>
    <text x="${W - pad}" y="${H - 4}" text-anchor="end" font-size="11" font-weight="700" fill="#9a9a9a">${last.label}</text></svg>`;
}
