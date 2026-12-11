// Paying. The first clip you film on each station is free; after that you need the Race
// Pass (12 weeks, one payment). Payment is a Stripe Payment Link, which sends you back
// here with ?paid=race&session=cs_...
//
// The Box server checks that session with Stripe and keeps the pass against the buyer's
// email (11 Dec 2026). This phone keeps a copy so the app works offline. On another phone
// the buyer asks for a link by email (?restore=...), which the server checks again.
// If the server can't be reached straight after paying, the pass is switched on here anyway
// and checked again on the next visit, so nobody who paid is ever locked out.

export const PRICES = { race: '£24.99', review: '£39' };
export const LINKS = {
  race: 'https://buy.stripe.com/8x26oJ729d7i3p1aaa8bS2e',
  review: 'https://buy.stripe.com/7sYfZj3PX2sEbVx3LM8bS2f',
};
const API = 'https://www.aiathlete.co.uk/api/no-rep';
const KEY = 'norep-pass';
const DAYS = 84;

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}
const save = (p) => localStorage.setItem(KEY, JSON.stringify(p));
export const passUntil = () => read().until || 0;
export const passEmail = () => read().email || '';
export const hasPass = () => passUntil() > Date.now();

async function post(path, body) {
  try {
    const r = await fetch(`${API}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ...j };
  } catch (e) {
    return { status: 0, error: "Couldn't reach the server. Check your connection." };
  }
}
// The server couldn't answer (down, offline, or payments not set up): not the same as "no".
const unreachable = (r) => r.status === 0 || r.status >= 500;

/** A message for the pay screen after something didn't work, read once. */
let note = '';
export const takeNote = () => { const n = note; note = ''; return n; };

/**
 * On arrival: back from Stripe (?paid=race&session=...) or from a restore link (?restore=...).
 * Returns the screen to show, or null for none. Also re-checks a pass switched on while the server was unreachable.
 */
export async function claimFromUrl() {
  const q = new URLSearchParams(location.search);
  const session = q.get('session') || '', token = q.get('restore') || '';
  const tidy = (hash) => history.replaceState(null, '', `${location.pathname}${hash}`);

  if (q.get('paid') === 'race' && /^cs_(live|test)_[A-Za-z0-9]+$/.test(session)) {
    const r = await post('claim', { session });
    if (r.ok) { save({ until: r.until, email: r.email, session, checked: true }); tidy('#/welcome'); return 'welcome'; }
    if (unreachable(r)) {
      const was = read();
      if (was.session !== session) save({ until: Math.max(Date.now(), was.until || 0) + DAYS * 864e5, email: was.email || '', session, checked: false });
      tidy('#/welcome');
      return 'welcome';
    }
    note = r.error || "We couldn't find that payment.";
    tidy('#/pay');
    return 'pay';
  }
  if (token) {
    const r = await post('redeem', { token });
    if (r.ok) { save({ until: r.until, email: r.email, checked: true }); tidy('#/welcome'); return 'welcome'; }
    note = r.error || "That link didn't work. Ask for a new one.";
    tidy('#/pay');
    return 'pay';
  }
  // A pass switched on while the server couldn't be reached: check it now, quietly. Only a firm "no" removes it.
  const p = read();
  if (p.session && p.checked === false) {
    const r = await post('claim', { session: p.session });
    if (r.ok) save({ until: r.until, email: r.email, session: p.session, checked: true });
    else if (!unreachable(r)) localStorage.removeItem(KEY);
  }
  return null;
}

/** Ask for a link that switches the pass on in this browser. Always says the same, whether or not they bought. */
export async function askRestore(email) {
  const r = await post('restore', { email });
  return r.ok ? { ok: true } : { ok: false, error: r.error || "That didn't work. Try again." };
}

/** May this phone analyse another clip of its own on this station? */
export const mayFilm = (history) => hasPass() || !history.some((c) => !c.isSample);
