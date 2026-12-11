// Instagram, TikTok and Facebook open links in their own browser. It can't save a video to the phone and is
// unreliable with the camera, so tell people to open the page in Safari or Chrome. Shown on the landing page
// and in the app; the ✕ hides it for this visit.

const UA = navigator.userAgent || '';
const APP = /Instagram/i.test(UA) ? 'Instagram' : /musical_ly|BytedanceWebview|TikTok/i.test(UA) ? 'TikTok'
  : /FBAN|FBAV|FB_IAB/i.test(UA) ? 'Facebook' : /Snapchat/i.test(UA) ? 'Snapchat' : /\bLine\//i.test(UA) ? 'LINE' : null;

export const inAppBrowser = APP;

export function showInAppBanner() {
  if (!APP || sessionStorage.getItem('norep-inapp-hide') || document.getElementById('inapp')) return;
  const ios = /iPhone|iPad|iPod/i.test(UA);
  const el = document.createElement('div');
  el.id = 'inapp';
  el.setAttribute('role', 'status');
  el.style.cssText = 'position:sticky;top:0;z-index:50;background:#f2c230;color:#111;padding:12px 44px 12px 16px;font:600 15px/1.35 system-ui,-apple-system,sans-serif';
  el.innerHTML = `<b>You're in ${APP}'s browser.</b> It can't save your graded video. Tap <b>···</b> at the top, then
    <b>Open in ${ios ? 'external browser' : 'browser'}</b>, or <button type="button" data-copy style="font:inherit;font-weight:800;background:none;border:0;padding:0;color:inherit;text-decoration:underline;cursor:pointer">copy the link</button> into ${ios ? 'Safari' : 'Chrome'}.
    <button type="button" data-x aria-label="Hide" style="position:absolute;right:8px;top:8px;font:800 18px system-ui;background:none;border:0;color:#111;padding:6px 10px;cursor:pointer">✕</button>`;
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-x]')) { sessionStorage.setItem('norep-inapp-hide', '1'); el.remove(); }
    if (e.target.closest('[data-copy]')) {
      try { await navigator.clipboard.writeText(location.href.split('#')[0]); e.target.textContent = 'link copied'; }
      catch { prompt('Copy this link', location.href.split('#')[0]); }
    }
  });
  document.body.prepend(el);
}

showInAppBanner();
