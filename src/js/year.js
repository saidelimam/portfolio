/**
 * Copyright year
 * The layout ships the build year in the markup as the no-JS fallback; this
 * updates the meta tag and the visible footer once the page runs. It lives in
 * its own module (rather than an inline script in layout.html) so the site can
 * serve a CSP without 'unsafe-inline' in script-src.
 */

const year = String(new Date().getFullYear());

const copyrightMeta = document.querySelector('meta[name="copyright"]');
if (copyrightMeta) {
  copyrightMeta.setAttribute(
    'content',
    copyrightMeta.getAttribute('content').replace(/\d{4}/, year)
  );
}

document.querySelectorAll('[data-current-year]').forEach((element) => {
  element.textContent = year;
});
