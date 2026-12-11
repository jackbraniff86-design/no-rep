// Pose tracking in the browser with Google's MediaPipe. The model is downloaded
// once (about 9 MB) and then runs on this device: the video is never uploaded.

import { J, emptyFrame } from './pose.js';

const VERSION = '0.10.14';
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

// MediaPipe landmark number -> our joint.
const MAP = [
  [0, J.nose], [11, J.lSh], [12, J.rSh], [13, J.lEl], [14, J.rEl], [15, J.lWr], [16, J.rWr],
  [23, J.lHip], [24, J.rHip], [25, J.lKn], [26, J.rKn], [27, J.lAn], [28, J.rAn],
];
const MIN_VISIBILITY = 0.3;

let landmarkerPromise = null;
// The tracker's clock must only ever go up, even from one video to the next.
let lastStamp = 0;

function loadLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const { PoseLandmarker, FilesetResolver } = await import(`${LIB}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${LIB}/wasm`);
      const make = (delegate) => PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'VIDEO',
        numPoses: 2,
      });
      try { return await make('GPU'); } catch (e) { return make('CPU'); }
    })();
    landmarkerPromise.catch(() => { landmarkerPromise = null; });
  }
  return landmarkerPromise;
}

const once = (el, event, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => { cleanup(); resolve('timeout'); }, ms);
  const ok = () => { cleanup(); resolve('ok'); };
  const bad = () => { cleanup(); reject(new Error("I couldn't read that video.")); };
  const cleanup = () => { clearTimeout(timer); el.removeEventListener(event, ok); el.removeEventListener('error', bad); };
  el.addEventListener(event, ok, { once: true });
  el.addEventListener('error', bad, { once: true });
});

/**
 * Tracks a video. `source` is a Blob/File or a URL.
 * onProgress gets ('model' | 'tracking', 0..1). `signal.cancelled` stops it.
 */
export async function trackVideo(source, { fps = 20, onProgress = () => {}, signal = {} } = {}) {
  onProgress('model', 0);
  const landmarker = await loadLandmarker();

  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  try {
    video.load();
    if (video.readyState < 2) await once(video, 'loadeddata', 20000);
    if (!video.videoWidth || !isFinite(video.duration)) throw new Error("I couldn't read that video.");
    const aspect = video.videoWidth / video.videoHeight;
    const total = video.duration;
    const frames = [];
    const step = 1 / fps;
    const base = lastStamp + 1000;
    for (let t = 0; t < total; t += step) {
      if (signal.cancelled) throw new Error('cancelled');
      video.currentTime = t;
      await once(video, 'seeked', 3000);
      lastStamp = Math.max(lastStamp + 1, base + Math.round(t * 1000));
      const result = landmarker.detectForVideo(video, lastStamp);
      const frame = emptyFrame(+t.toFixed(4));
      // With more than one person in shot, take the one who fills most of the frame.
      let best = null, bestHeight = -1;
      for (const person of result.landmarks || []) {
        const ys = person.filter((p) => (p.visibility ?? 1) >= MIN_VISIBILITY).map((p) => p.y);
        if (!ys.length) continue;
        const h = Math.max(...ys) - Math.min(...ys);
        if (h > bestHeight) { bestHeight = h; best = person; }
      }
      if (best) {
        for (const [theirs, mine] of MAP) {
          const p = best[theirs];
          const c = p.visibility ?? 1;
          if (c >= MIN_VISIBILITY) frame.p[mine] = [+(p.x * aspect).toFixed(4), +(1 - p.y).toFixed(4), +c.toFixed(2)];
        }
        const l = frame.p[J.lSh], r = frame.p[J.rSh];
        if (l && r) frame.p[J.neck] = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, Math.min(l[2], r[2])];
      }
      frames.push(frame);
      onProgress('tracking', Math.min(1, t / total));
    }
    onProgress('tracking', 1);
    return { aspect, frames };
  } finally {
    video.removeAttribute('src');
    video.load();
    if (typeof source !== 'string') URL.revokeObjectURL(url);
  }
}
