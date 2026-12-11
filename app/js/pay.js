// Paying. The first clip you film on each station is free; after that you need the Race
// Pass (12 weeks, one payment). Payment is a Stripe Payment Link, which sends you back
// here with ?paid=race&session=cs_... and the pass is kept on this phone.
//
// This is honest-customer protection only: there is no server checking the session, so
// someone who copies the return address could unlock it. Fine while the app is small;
// a server check (Stripe webhook or session lookup) is needed before it matters.

export const PRICES = { race: '£24.99', review: '£39' };
export const LINKS = {
  race: 'https://buy.stripe.com/8x26oJ729d7i3p1aaa8bS2e',
  review: 'https://buy.stripe.com/7sYfZj3PX2sEbVx3LM8bS2f',
};
const KEY = 'norep-pass';
const DAYS = 84;

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}
export const passUntil = () => read().until || 0;
export const hasPass = () => passUntil() > Date.now();

/** On the way back from Stripe: start (or extend) the pass, tidy the address. */
export function claimFromUrl() {
  const q = new URLSearchParams(location.search);
  const session = q.get('session') || '';
  if (q.get('paid') !== 'race' || !/^cs_(live|test)_/.test(session)) return false;
  const was = read();
  if (was.session !== session) {
    const until = Math.max(Date.now(), was.until || 0) + DAYS * 864e5;
    localStorage.setItem(KEY, JSON.stringify({ until, session }));
  }
  history.replaceState(null, '', `${location.pathname}#/welcome`);
  return true;
}

/** May this phone analyse another clip of its own on this station? */
export const mayFilm = (history) => hasPass() || !history.some((c) => !c.isSample);
