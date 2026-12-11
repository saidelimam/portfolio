/**
 * Privacy page behaviour
 * Scroll-to-top button and header background, moved out of an inline script in
 * pages/privacy.html so the site can serve a CSP without 'unsafe-inline' in
 * script-src.
 */

import './year.js';

const reducedMotion =
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const scrollButton = document.querySelector('.scroll-to-top');
const header = document.querySelector('header');

let ticking = false;
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const y = window.scrollY;
    if (scrollButton) scrollButton.classList.toggle('visible', y > 300);
    if (header) header.classList.toggle('scrolled', y > 50);
  });
}

if (scrollButton) {
  scrollButton.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  });
}

window.addEventListener('scroll', onScroll, { passive: true });
onScroll();
