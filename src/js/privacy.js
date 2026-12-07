/**
 * Privacy page behaviour
 * Scroll-to-top button and header background, moved out of an inline script in
 * pages/privacy.html so the site can serve a CSP without 'unsafe-inline' in
 * script-src.
 */

import './year.js';

const scrollButton = document.querySelector('.scroll-to-top');
if (scrollButton) {
  const toggleScrollButton = () => {
    if (window.pageYOffset > 300) {
      scrollButton.classList.add('visible');
      scrollButton.style.display = 'flex';
    } else {
      scrollButton.classList.remove('visible');
    }
  };

  scrollButton.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  window.addEventListener('scroll', toggleScrollButton);
  toggleScrollButton();
}

const header = document.querySelector('header');
if (header) {
  window.addEventListener('scroll', () => {
    if (window.pageYOffset > 50) {
      header.classList.add('scrolled');
    } else {
      header.classList.remove('scrolled');
    }
  });
}
