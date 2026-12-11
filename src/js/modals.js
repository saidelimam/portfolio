/**
 * Modal utilities
 * Shared functionality for all modals (project modals, lightbox, etc.)
 */

import { pauseAllMedia, hideIframeSpinner } from './utils.js';

// Animation constants
const SWIPE_ANIMATION_DURATION = 300;
const SWIPE_SNAP_BACK_DURATION = 300;
const SWIPE_CLOSE_THRESHOLD = 100;
const SWIPE_MAX_DRAG = 150;

// Selector for elements that can receive keyboard focus inside a dialog
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Element that had focus before the dialog opened (so we can restore it on close)
let previouslyFocusedElement = null;
// Track the active keydown trap handler per modal so it can be removed on close
const focusTrapHandlers = new WeakMap();

/**
 * List the currently visible, focusable elements within a container.
 * @param {HTMLElement} container
 * @returns {HTMLElement[]}
 */
function getFocusableElements(container) {
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetWidth > 0 || el.offsetHeight > 0 || el === document.activeElement
  );
}

/**
 * Move focus into a modal and trap Tab/Shift+Tab within it.
 * Remembers the previously focused element so it can be restored on close.
 * @param {HTMLElement} modal - The modal element
 */
export function activateFocusTrap(modal) {
  if (!modal) return;

  previouslyFocusedElement = document.activeElement;

  // Defer until the open animation/content paint has settled before focusing
  requestAnimationFrame(() => {
    const focusables = getFocusableElements(modal);
    const target = modal.querySelector('.modal-close') || focusables[0] || modal;
    if (target && typeof target.focus === 'function') {
      target.focus();
    }
  });

  const handler = (e) => {
    if (e.key !== 'Tab') return;

    const focusables = getFocusableElements(modal);
    if (focusables.length === 0) {
      e.preventDefault();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  modal.addEventListener('keydown', handler);
  focusTrapHandlers.set(modal, handler);
}

/**
 * Release a modal's focus trap and restore focus to the element that was
 * focused before the modal opened.
 * @param {HTMLElement} modal - The modal element
 */
export function deactivateFocusTrap(modal) {
  if (modal) {
    const handler = focusTrapHandlers.get(modal);
    if (handler) {
      modal.removeEventListener('keydown', handler);
      focusTrapHandlers.delete(modal);
    }
  }

  if (previouslyFocusedElement && typeof previouslyFocusedElement.focus === 'function') {
    previouslyFocusedElement.focus();
  }
  previouslyFocusedElement = null;
}

/**
 * Step back over the history entry a dialog pushed when it opened, keeping
 * keyboard focus where the dialog just put it. Traversing back to an entry
 * whose URL has a fragment (#main-content, #about...) makes the browser focus
 * that fragment's target, which would otherwise undo the focus restore.
 */
export function stepBackOverDialogEntry() {
  const focusTarget = document.activeElement;
  if (focusTarget && focusTarget !== document.body && typeof focusTarget.focus === 'function') {
    window.addEventListener(
      'popstate',
      () => {
        // The browser restores the entry's state (and focuses its fragment)
        // right after dispatching popstate, so restore focus one task later.
        setTimeout(() => {
          if (focusTarget.isConnected) focusTarget.focus({ preventScroll: true });
        }, 0);
      },
      { once: true }
    );
  }
  history.back();
}

/**
 * Set modal open state by adding classes to html and body
 */
export function setModalOpen() {
  document.documentElement.classList.add('modal-open');
  document.body.classList.add('modal-open');
}

/**
 * Remove modal open state by removing classes from html and body
 */
export function removeModalOpen() {
  document.documentElement.classList.remove('modal-open');
  document.body.classList.remove('modal-open');
}

/**
 * Reset modal inline styles to ensure clean state for animations
 * @param {HTMLElement} modal - The modal element
 * @param {HTMLElement} modalContent - The modal content element
 */
export function resetModalStyles(modal, modalContent) {
  if (modal) {
    modal.style.transition = '';
    modal.style.opacity = '';
    modal.style.visibility = '';
    modal.style.backgroundColor = '';
    modal.style.backdropFilter = '';
    modal.style.webkitBackdropFilter = '';
  }
  if (modalContent) {
    modalContent.style.transition = '';
    modalContent.style.transform = '';
  }
}

/**
 * Close a modal by removing active class and clearing state
 * @param {string} modalId - The ID of the modal to close
 * @param {HTMLElement} [contentElement] - Optional content element to pause media in
 * @param {string} [closeMethod='button'] - How the modal was closed: 'swipe' for swipe-down, 'button' for button/click outside
 */
export function closeModal(modalId, contentElement = null, closeMethod = 'button') {
  const modal = document.getElementById(modalId);
  if (!modal) return;

  // Get modal content element
  const modalContent =
    contentElement ||
    modal.querySelector('.modal-content') ||
    document.getElementById('modal-content');

  // Pause all media if content element is provided
  if (modalContent) {
    pauseAllMedia(modalContent);
  }

  if (closeMethod === 'swipe') {
    // Swipe-down animation: already handled by initializeModalTouchSwipe
    // Just ensure the modal is properly closed
    modal.classList.remove('active');
    removeModalOpen();
  } else {
    // Button/click outside: zoom-out fade animation
    // Reset styles to ensure CSS transitions work properly
    resetModalStyles(modal, modalContent);

    // Trigger the CSS zoom-out fade animation
    modal.classList.remove('active');
    removeModalOpen();
  }
}

/**
 * Open a modal by adding active class and setting state
 * @param {string} modalId - The ID of the modal to open
 */
export function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;

  modal.classList.add('active');
  setModalOpen();
}

// Close handlers are bound once per modal element. Opening a modal re-runs the
// initialiser, so without this the Escape and backdrop listeners would stack up
// and a single press would close the dialog several times over.
const closeHandlerState = new WeakMap();
const boundCloseButtons = new WeakSet();

/**
 * Initialize modal close handlers (click outside, Escape key, close button)
 * Safe to call again each time a modal opens; handlers are not duplicated.
 * @param {string} modalId - The ID of the modal
 * @param {Function} closeCallback - Callback function to call when closing
 * @param {string} [closeButtonSelector] - Selector for close button (default: '.modal-close')
 */
export function initializeModalCloseHandlers(
  modalId,
  closeCallback,
  closeButtonSelector = '.modal-close'
) {
  const modal = document.getElementById(modalId);
  if (!modal) return;

  let state = closeHandlerState.get(modal);

  if (!state) {
    state = {
      close: closeCallback,
      onBackdropClick(event) {
        if (event.target === modal) {
          state.close();
        }
      },
      onEscape(event) {
        if (event.key === 'Escape' && modal.classList.contains('active')) {
          state.close();
        }
      },
    };

    closeHandlerState.set(modal, state);
    modal.addEventListener('click', state.onBackdropClick);
    document.addEventListener('keydown', state.onEscape);
  } else {
    // A reopened modal passes a fresh callback: keep the listeners, swap it in.
    state.close = closeCallback;
  }

  // The close button is rebuilt with the modal content on every open, so bind
  // it whenever a node appears that has not been wired up yet.
  const closeButton = modal.querySelector(closeButtonSelector);
  if (closeButton && !boundCloseButtons.has(closeButton)) {
    boundCloseButtons.add(closeButton);
    closeButton.addEventListener('click', () => state.close());
  }
}

/**
 * Initialize browser navigation support for modals
 * Closes modal when browser back button is pressed
 * @param {string} modalId - The ID of the modal
 * @param {Function} closeCallback - Callback function to call when closing
 * @param {HTMLElement} [contentElement] - Optional content element to pause media in
 */
export function initializeModalNavigation(modalId, closeCallback, contentElement = null) {
  window.addEventListener('popstate', function (event) {
    const modal = document.getElementById(modalId);

    if (modal && modal.classList.contains('active')) {
      // Pause all media if content element is provided
      if (contentElement) {
        pauseAllMedia(contentElement);
      }

      closeCallback();
    }
  });
}

/**
 * Handle iframe loading spinner for a modal
 * @param {HTMLElement} container - Container element that has the iframe and spinner
 */
export function handleModalIframeSpinner(container) {
  const iframe = container.querySelector('iframe');
  const loadingSpinner = container.querySelector('.iframe-loading');

  if (iframe && loadingSpinner) {
    // Hide spinner when iframe loads
    iframe.addEventListener('load', () => {
      hideIframeSpinner(loadingSpinner);
    });

    // Fallback: hide spinner after 5 seconds if iframe doesn't load
    setTimeout(() => {
      hideIframeSpinner(loadingSpinner);
    }, 5000);
  }
}

// The gesture listeners live on the modal's persistent content element, which is
// kept across opens, so they are bound once and reused (only the callback moves).
const touchSwipeState = new WeakMap();

/**
 * Initialize touch swipe-down to close modal on mobile
 * Only works when modal content is scrolled to the top
 * Safe to call again each time a modal opens; gesture listeners are not duplicated.
 * @param {string} modalId - The ID of the modal
 * @param {Function} closeCallback - Callback function to call when closing
 */
export function initializeModalTouchSwipe(modalId, closeCallback) {
  const modal = document.getElementById(modalId);
  const modalContent = document.getElementById('modal-content');

  if (!modal || !modalContent) return;

  let touchStartY = 0;
  let touchCurrentY = 0;
  let isDragging = false;
  let scrollAtTop = false;

  // Check if device supports touch
  const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (!isTouchDevice) return;

  const existingSwipeState = touchSwipeState.get(modalContent);
  if (existingSwipeState) {
    existingSwipeState.close = closeCallback;
    return;
  }

  const swipeState = { close: closeCallback };
  touchSwipeState.set(modalContent, swipeState);

  /**
   * Reset touch state
   */
  function resetTouchState() {
    touchStartY = 0;
    touchCurrentY = 0;
  }

  /**
   * Snap modal back to original position
   */
  function snapBack() {
    modalContent.style.transition = 'transform 0.3s ease-out';
    modalContent.style.transform = '';
    modal.style.transition = 'background-color 0.3s ease-out';
    modal.style.backgroundColor = '';

    setTimeout(() => {
      modalContent.style.transition = '';
      modal.style.transition = '';
    }, SWIPE_SNAP_BACK_DURATION);
  }

  /**
   * Animate modal close with slide-down
   */
  function animateClose(deltaY) {
    modalContent.style.transition = 'transform 0.3s ease-out';
    modalContent.style.transform = `scale(1) translateY(100vh)`;
    modal.style.transition =
      'background-color 0.3s ease-out, backdrop-filter 0.3s ease-out, -webkit-backdrop-filter 0.3s ease-out, opacity 0.3s ease-out';
    modal.style.backgroundColor = 'rgba(0, 0, 0, 0)';
    modal.style.backdropFilter = 'blur(0px)';
    modal.style.webkitBackdropFilter = 'blur(0px)';
    modal.style.opacity = '0';

    setTimeout(() => {
      const modalElement = document.getElementById(modalId);

      // Disable transitions before final state changes
      modalElement.style.transition = 'none';
      modalContent.style.transition = 'none';
      modalElement.style.visibility = 'hidden';
      modalContent.style.transform = 'scale(0.8) translateY(100vh)';

      // Close modal
      closeModal(modalId, modalContent, 'swipe');

      // Reset styles for next opening
      requestAnimationFrame(() => {
        modalContent.style.transform = '';
        modal.style.backgroundColor = '';
        modal.style.backdropFilter = '';
        modal.style.webkitBackdropFilter = '';

        setTimeout(() => {
          resetModalStyles(modalElement, modalContent);
        }, 50);
      });

      swipeState.close('swipe');
    }, SWIPE_ANIMATION_DURATION);
  }

  // Touch start - only allow if scrolled to top
  modalContent.addEventListener(
    'touchstart',
    function (e) {
      scrollAtTop = modalContent.scrollTop === 0;

      if (scrollAtTop && e.touches.length === 1) {
        touchStartY = e.touches[0].clientY;
        isDragging = true;
        modalContent.style.transition = 'none';
      }
    },
    { passive: true }
  );

  // Touch move - drag modal down
  modalContent.addEventListener(
    'touchmove',
    function (e) {
      if (!isDragging || !scrollAtTop) return;

      touchCurrentY = e.touches[0].clientY;
      const deltaY = touchCurrentY - touchStartY;

      if (deltaY > 0) {
        modalContent.style.transform = `scale(1) translateY(${deltaY}px)`;

        const opacity = Math.max(0, 1 - deltaY / SWIPE_MAX_DRAG);
        modal.style.backgroundColor = `rgba(0, 0, 0, ${0.8 * opacity})`;

        e.preventDefault();
      }
    },
    { passive: false }
  );

  // Touch end - close if dragged far enough, otherwise snap back
  modalContent.addEventListener(
    'touchend',
    function () {
      if (!isDragging) return;

      isDragging = false;
      const deltaY = touchCurrentY - touchStartY;

      if (deltaY > SWIPE_CLOSE_THRESHOLD) {
        animateClose(deltaY);
      } else {
        snapBack();
      }

      resetTouchState();
    },
    { passive: true }
  );

  // Reset if touch is cancelled
  modalContent.addEventListener(
    'touchcancel',
    function () {
      if (isDragging) {
        isDragging = false;
        snapBack();
        resetTouchState();
      }
    },
    { passive: true }
  );
}
