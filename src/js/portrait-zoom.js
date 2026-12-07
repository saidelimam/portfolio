/**
 * Portrait viewer for touch devices.
 *
 * Tapping the hero portrait lifts a copy of it above a blurred, dimmed page and
 * scales it up from the exact spot the thumbnail occupies (a FLIP transform),
 * so it reads as the same picture growing rather than a new window appearing.
 * Tapping anywhere drops it back onto the hero and restores the page.
 *
 * The trigger is only wired up for coarse pointers (phones and tablets); mouse
 * users keep the plain portrait. Escape also closes, and reduced-motion
 * visitors get the enlarged picture with a plain fade instead of the zoom.
 */

const MOBILE_QUERY = '(hover: none) and (pointer: coarse)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const OPEN_MS = 460;
const CLOSE_MS = 300;
const OPEN_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
const CLOSE_EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';

export function initializePortraitZoom() {
  const frame = document.querySelector('.profile-picture');
  const image = frame ? frame.querySelector('img') : null;
  if (!frame || !image || typeof window.matchMedia !== 'function') return;

  const mobile = window.matchMedia(MOBILE_QUERY);
  const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);

  let overlay = null;
  let clone = null;
  let isVisible = false;
  let scrollPosition = 0;
  let settleTimer = 0;

  const isMobile = () => mobile.matches;

  /** Mark the portrait as a button for touch, and undo that anywhere else. */
  function applyTriggerState() {
    if (isMobile()) {
      frame.classList.add('is-tappable');
      frame.setAttribute('role', 'button');
      frame.setAttribute('tabindex', '0');
      frame.setAttribute('aria-label', 'View portrait photo larger');
      frame.setAttribute('aria-expanded', String(isVisible));
      return;
    }

    if (isVisible) close();
    frame.classList.remove('is-tappable');
    frame.removeAttribute('role');
    frame.removeAttribute('tabindex');
    frame.removeAttribute('aria-label');
    frame.removeAttribute('aria-expanded');
  }

  /** Build the overlay once, then reuse it for every open. */
  function buildOverlay() {
    overlay = document.createElement('div');
    overlay.className = 'portrait-zoom';
    overlay.setAttribute('aria-hidden', 'true');

    const backdrop = document.createElement('div');
    backdrop.className = 'portrait-zoom-backdrop';

    const hint = document.createElement('span');
    hint.className = 'portrait-zoom-hint';
    hint.textContent = 'Tap anywhere to close';

    clone = document.createElement('img');
    clone.className = 'portrait-zoom-image';
    clone.alt = '';
    clone.decoding = 'async';
    clone.draggable = false;

    overlay.append(backdrop, clone, hint);
    overlay.addEventListener('click', close);
    document.body.appendChild(overlay);
  }

  /** Largest square that still leaves the page visible around it. */
  function targetGeometry() {
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    const size = Math.round(Math.min(width * 0.86, height * 0.58));
    return {
      size,
      left: Math.round((width - size) / 2),
      top: Math.round((height - size) / 2),
    };
  }

  /** Freeze the page in place so a stray swipe cannot scroll it underneath. */
  function lockScroll() {
    scrollPosition = window.scrollY || window.pageYOffset || 0;
    const style = document.body.style;
    style.position = 'fixed';
    style.top = `-${scrollPosition}px`;
    style.left = '0';
    style.right = '0';
    style.width = '100%';
  }

  function unlockScroll() {
    const style = document.body.style;
    style.position = '';
    style.top = '';
    style.left = '';
    style.right = '';
    style.width = '';
    window.scrollTo(0, scrollPosition);
  }

  function open() {
    if (isVisible || !isMobile()) return;

    // The measured rect is where the zoom has to start: the real, on-screen
    // thumbnail, whatever the layout or scroll position happens to be.
    const from = image.getBoundingClientRect();
    if (!from.width || !from.height) return;

    if (!overlay) buildOverlay();
    window.clearTimeout(settleTimer);

    const target = targetGeometry();
    overlay.style.setProperty('--zoom-size', `${target.size}px`);
    clone.src = image.currentSrc || image.src;
    clone.style.transition = 'none';
    clone.style.transform = '';

    isVisible = true;
    lockScroll();
    frame.classList.add('is-zoomed');
    frame.setAttribute('aria-expanded', 'true');
    overlay.classList.add('is-visible');

    if (reducedMotion.matches) {
      window.requestAnimationFrame(() => {
        if (isVisible) overlay.classList.add('is-open');
      });
      return;
    }

    // Start on the thumbnail, then release the transform on the next frame so
    // the browser has a painted "before" frame to animate away from.
    const dx = from.left - target.left;
    const dy = from.top - target.top;
    const scale = from.width / target.size;
    clone.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
    clone.getBoundingClientRect();

    window.requestAnimationFrame(() => {
      if (!isVisible) return;
      overlay.classList.add('is-open');
      clone.style.transition = `transform ${OPEN_MS}ms ${OPEN_EASE}`;
      clone.style.transform = 'translate(0, 0) scale(1)';
    });
  }

  function close() {
    if (!isVisible) return;
    isVisible = false;
    window.clearTimeout(settleTimer);
    overlay.classList.remove('is-open');
    frame.setAttribute('aria-expanded', 'false');

    const settle = () => {
      overlay.classList.remove('is-visible');
      clone.style.transition = 'none';
      clone.style.transform = '';
      frame.classList.remove('is-zoomed');
      unlockScroll();
    };

    if (reducedMotion.matches) {
      settleTimer = window.setTimeout(settle, 180);
      return;
    }

    // Shrink back onto the thumbnail as it sits under the (still locked) page.
    const to = image.getBoundingClientRect();
    const target = targetGeometry();
    const dx = to.left - target.left;
    const dy = to.top - target.top;
    const scale = to.width / target.size;
    clone.style.transition = `transform ${CLOSE_MS}ms ${CLOSE_EASE}`;
    clone.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
    settleTimer = window.setTimeout(settle, CLOSE_MS + 20);
  }

  function toggle() {
    if (isVisible) close();
    else open();
  }

  frame.addEventListener('click', () => {
    if (isMobile()) toggle();
  });

  frame.addEventListener('keydown', (event) => {
    if (!isMobile() || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    toggle();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isVisible) {
      event.preventDefault();
      close();
    }
  });

  mobile.addEventListener?.('change', applyTriggerState);
  applyTriggerState();
}
