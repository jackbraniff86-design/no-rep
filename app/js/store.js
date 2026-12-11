// Clip history, kept in the browser on this device (IndexedDB). Nothing is uploaded.
// Three boxes: "clips" (the analysis), "tracks" (the tracked joints), "videos" (the file).

const DB = 'norep', VERSION = 1;
let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('clips')) db.createObjectStore('clips', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks');
        if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(stores, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    result = work(tx);
  });
}
const ask = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

/** Every clip, oldest first. */
export async function allClips() {
  const db = await open();
  const list = await ask(db.transaction('clips').objectStore('clips').getAll());
  return list.sort((a, b) => a.date - b.date);
}

export async function getClip(id) {
  const db = await open();
  return ask(db.transaction('clips').objectStore('clips').get(id));
}

export async function getTrack(id) {
  const db = await open();
  return ask(db.transaction('tracks').objectStore('tracks').get(id));
}

export async function getVideo(id) {
  const db = await open();
  return ask(db.transaction('videos').objectStore('videos').get(id));
}

/** Saves a clip. If the video is too big for the browser's storage, the analysis is kept without it. */
export async function saveClip(clip, track, video) {
  clip.hasVideo = false;
  await run(['clips', 'tracks'], 'readwrite', (tx) => {
    tx.objectStore('clips').put(clip);
    tx.objectStore('tracks').put(track, clip.id);
  });
  if (video) {
    try {
      await run(['videos'], 'readwrite', (tx) => { tx.objectStore('videos').put(video, clip.id); });
      clip.hasVideo = true;
      await run(['clips'], 'readwrite', (tx) => { tx.objectStore('clips').put(clip); });
    } catch (e) {
      console.warn('Video not stored', e);
    }
  }
  return clip;
}

export async function setNote(id, note) {
  const clip = await getClip(id);
  if (!clip) return;
  clip.note = note;
  await run(['clips'], 'readwrite', (tx) => { tx.objectStore('clips').put(clip); });
}

/** The style the athlete says they used, when the app's guess was wrong. Empty clears it. */
export async function setStyle(id, style) {
  const clip = await getClip(id);
  if (!clip) return;
  clip.style = style || null;
  await run(['clips'], 'readwrite', (tx) => { tx.objectStore('clips').put(clip); });
}

export async function deleteClip(id) {
  await run(['clips', 'tracks', 'videos'], 'readwrite', (tx) => {
    tx.objectStore('clips').delete(id);
    tx.objectStore('tracks').delete(id);
    tx.objectStore('videos').delete(id);
  });
}

export async function clearSamples(station) {
  for (const c of await allClips()) if (c.isSample && c.station === station) await deleteClip(c.id);
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
