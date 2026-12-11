/**
 * Photography Gallery JavaScript Entry Point
 * Imports LESS styles and initializes transversal functionality and lightbox
 */

// Import LESS styles for processing by Vite
import '../styles/main.less';
import {
  initializePerformanceOptimizations,
  initializeSmoothScrolling,
  initializeHeaderScrollEffect,
  initializeScrollToTop,
  initializePageLoadingSpinner,
} from './core.js';
import { initializeScrollReveal } from './reveal.js';
import { preventImageDragAndRightClick } from './utils.js';
import {
  setModalOpen,
  removeModalOpen,
  activateFocusTrap,
  deactivateFocusTrap,
  stepBackOverDialogEntry,
} from './modals.js';

// Initialize transversal functionality on DOM load
document.addEventListener('DOMContentLoaded', () => {
  // Mark body as loaded to show content after CSS is ready
  document.body.classList.add('loaded');

  // Performance and browser detection
  initializePerformanceOptimizations();

  initializeSmoothScrolling();
  initializeHeaderScrollEffect();
  initializeScrollToTop();
  initializePageLoadingSpinner();

  // Vary the gallery order per visit, then wire the lightbox to that order
  shufflePhotoMosaic();
  initializeGalleryLightbox();

  // Reveal page header on scroll
  initializeScrollReveal();
});

// Animation duration in milliseconds
const SWIPE_ANIMATION_DURATION = 200;

let currentPhotoIndex = 0;
let allPhotos = [];
let touchStartX = null;
let touchStartY = null;
let touchEndX = null;
let touchEndY = null;
const preloadedImages = new Set(); // Track preloaded image URLs

/**
 * Shuffle the mosaic tiles so each visit shows a different arrangement. The
 * build emits a stable order (cacheable, no diff churn); this restores the
 * per-visit variety the gallery is meant to have.
 */
function shufflePhotoMosaic() {
  const mosaic = document.querySelector('.photo-mosaic');
  if (!mosaic) return;

  const tiles = Array.from(mosaic.children);
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }

  const fragment = document.createDocumentFragment();
  tiles.forEach((tile) => fragment.appendChild(tile));
  mosaic.appendChild(fragment);
}

/**
 * Initialize the gallery lightbox functionality
 */
function initializeGalleryLightbox() {
  const photoItems = document.querySelectorAll('.photo-item');
  const modal = document.getElementById('image-modal');
  const modalImg = modal?.querySelector('.image-modal-img');

  if (!modal || !modalImg) {
    console.warn('Lightbox: Modal or modal image not found');
    return;
  }

  if (photoItems.length === 0) {
    console.warn('Lightbox: No photo items found');
    return;
  }

  // Store all photos in array for navigation, keeping each tile tied to its own
  // entry so a tile that is missing an image cannot shift the lightbox index.
  allPhotos = Array.from(photoItems)
    .map((item) => {
      const img = item.querySelector('img');
      const hdSrc = item.getAttribute('data-hd-src');
      return {
        item,
        src: hdSrc || img?.getAttribute('src'), // Use HD version for lightbox, fallback to gallery image
        alt: img?.getAttribute('alt') || '',
      };
    })
    .filter((photo) => photo.src);

  // The tiles are buttons, so clicks (and Enter/Space) arrive natively.
  allPhotos.forEach((photo, index) => {
    photo.item.addEventListener('click', () => {
      openPhotoModal(index);
    });

    // Start fetching the full-size photo as soon as the visitor shows intent
    // (pointer over the tile, a touch beginning, keyboard focus), which buys a
    // few hundred milliseconds before the click without downloading every
    // full-size file up front.
    const warm = () => preloadImage(photo.src);
    photo.item.addEventListener('pointerenter', warm, { passive: true });
    photo.item.addEventListener('touchstart', warm, { passive: true });
    photo.item.addEventListener('focus', warm);
  });

  // Wire the lightbox controls (close + previous/next)
  const closeButton = modal.querySelector('.image-modal-close');
  const prevButton = modal.querySelector('.image-modal-prev');
  const nextButton = modal.querySelector('.image-modal-next');
  if (closeButton) closeButton.addEventListener('click', () => closeImageModal());
  if (prevButton) prevButton.addEventListener('click', navigateToPrevious);
  if (nextButton) nextButton.addEventListener('click', navigateToNext);

  // Close only on the backdrop: the enlarged photo is a viewing surface, not a
  // dismiss control, and clicking it is an easy mis-click.
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.classList.contains('image-modal-backdrop')) {
      closeImageModal();
    }
  });

  // The browser's Back button (and Android's back gesture) closes the viewer
  // instead of leaving the gallery: opening it adds a history entry.
  window.addEventListener('popstate', () => {
    if (modal.classList.contains('active')) {
      closeImageModal({ fromHistory: true });
    }
  });

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
    if (modal.classList.contains('active')) {
      if (e.key === 'Escape') {
        closeImageModal();
      } else if (e.key === 'ArrowLeft') {
        navigateToPrevious();
      } else if (e.key === 'ArrowRight') {
        navigateToNext();
      }
    }
  });

  // Touch/swipe navigation
  modal.addEventListener('touchstart', handleTouchStart, { passive: true });
  modal.addEventListener('touchmove', handleTouchMove, { passive: true });
  modal.addEventListener('touchend', handleTouchEnd, { passive: true });
}

/**
 * Open photo modal at specific index
 */
function openPhotoModal(index) {
  const modal = document.getElementById('image-modal');
  const modalContent = modal?.querySelector('.image-modal-content');
  const modalImg = modal?.querySelector('.image-modal-img');

  if (!modal || !modalContent || !modalImg || !allPhotos[index]) return;

  currentPhotoIndex = index;
  const photo = allPhotos[index];

  // Show spinner
  modalContent.classList.remove('image-loaded');

  // Set image source and alt
  modalImg.setAttribute('src', photo.src);
  modalImg.setAttribute('alt', photo.alt || '');

  // Hide spinner when image is loaded
  if (modalImg.complete) {
    // Image already loaded (from cache)
    modalContent.classList.add('image-loaded');
  } else {
    // Wait for image to load
    modalImg.addEventListener(
      'load',
      () => {
        modalContent.classList.add('image-loaded');
      },
      { once: true }
    );

    // Fallback: hide spinner after timeout
    setTimeout(() => {
      modalContent.classList.add('image-loaded');
    }, 5000);
  }

  // Apply touch-aware image protection (selectstart only prevented for mouse events, not touch)
  preventImageDragAndRightClick(modalImg, () => !touchStartX && !touchEndX);

  // Show modal - backdrop will animate automatically
  const wasOpen = modal.classList.contains('active');
  modal.classList.add('active');
  setModalOpen();

  if (!wasOpen) {
    history.pushState({ lightbox: true }, '');
    // Move focus into the dialog and trap it for keyboard users
    activateFocusTrap(modal);
  }

  preloadNeighbours(index);
}

/**
 * Fetch one full-size photo into the HTTP cache, once.
 * @param {string} src
 */
function preloadImage(src) {
  if (!src || preloadedImages.has(src)) return;

  // Never spend a visitor's metered data on full-size previews they did not ask for.
  const connection = navigator.connection;
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || '')) return;

  preloadedImages.add(src);
  const img = new Image();
  img.decoding = 'async';
  img.onerror = () => preloadedImages.delete(src);
  img.src = src;
}

/**
 * Warm the photos either side of the one on screen, so the next swipe or arrow
 * press shows a picture instead of a spinner.
 * @param {number} index
 */
function preloadNeighbours(index) {
  if (allPhotos.length < 2) return;
  const next = allPhotos[(index + 1) % allPhotos.length];
  const previous = allPhotos[(index - 1 + allPhotos.length) % allPhotos.length];
  preloadImage(next.src);
  preloadImage(previous.src);
}

/**
 * Navigate to previous photo
 */
function navigateToPrevious() {
  const modal = document.getElementById('image-modal');
  const modalImg = modal?.querySelector('.image-modal-img');

  if (!modalImg || allPhotos.length === 0) return;

  // Prevent multiple navigations during animation
  if (
    modalImg.classList.contains('slide-out-left') ||
    modalImg.classList.contains('slide-out-right')
  ) {
    return;
  }

  // Animate slide out
  modalImg.classList.add('slide-out-right');

  // Wait for animation to complete, then change image
  setTimeout(() => {
    const modalContent = modal?.querySelector('.image-modal-content');

    // Show spinner
    if (modalContent) {
      modalContent.classList.remove('image-loaded');
    }

    modalImg.classList.remove('slide-out-right');
    currentPhotoIndex = (currentPhotoIndex - 1 + allPhotos.length) % allPhotos.length;
    const photo = allPhotos[currentPhotoIndex];
    preloadNeighbours(currentPhotoIndex);

    // Change image src without removing the modal
    modalImg.setAttribute('src', photo.src);
    modalImg.setAttribute('alt', photo.alt || '');

    // Reset position for slide in
    modalImg.style.transform = 'translateX(0)';

    // Hide spinner when image is loaded
    if (modalImg.complete) {
      if (modalContent) {
        modalContent.classList.add('image-loaded');
      }
    } else {
      const handleLoad = () => {
        if (modalContent) {
          modalContent.classList.add('image-loaded');
        }
      };
      modalImg.addEventListener('load', handleLoad, { once: true });
      setTimeout(() => {
        if (modalContent) {
          modalContent.classList.add('image-loaded');
        }
      }, 5000);
    }

    // Trigger slide in animation
    requestAnimationFrame(() => {
      modalImg.classList.add('slide-in-left');
      setTimeout(() => {
        modalImg.classList.remove('slide-in-left');
      }, SWIPE_ANIMATION_DURATION);
    });
  }, SWIPE_ANIMATION_DURATION);
}

/**
 * Navigate to next photo
 */
function navigateToNext() {
  const modal = document.getElementById('image-modal');
  const modalImg = modal?.querySelector('.image-modal-img');

  if (!modalImg || allPhotos.length === 0) return;

  // Prevent multiple navigations during animation
  if (
    modalImg.classList.contains('slide-out-left') ||
    modalImg.classList.contains('slide-out-right')
  ) {
    return;
  }

  // Animate slide out
  modalImg.classList.add('slide-out-left');

  // Wait for animation to complete, then change image
  setTimeout(() => {
    const modalContent = modal?.querySelector('.image-modal-content');

    // Show spinner
    if (modalContent) {
      modalContent.classList.remove('image-loaded');
    }

    modalImg.classList.remove('slide-out-left');
    currentPhotoIndex = (currentPhotoIndex + 1) % allPhotos.length;
    const photo = allPhotos[currentPhotoIndex];
    preloadNeighbours(currentPhotoIndex);

    // Change image src without removing the modal
    modalImg.setAttribute('src', photo.src);
    modalImg.setAttribute('alt', photo.alt || '');

    // Reset position for slide in
    modalImg.style.transform = 'translateX(0)';

    // Hide spinner when image is loaded
    if (modalImg.complete) {
      if (modalContent) {
        modalContent.classList.add('image-loaded');
      }
    } else {
      const handleLoad = () => {
        if (modalContent) {
          modalContent.classList.add('image-loaded');
        }
      };
      modalImg.addEventListener('load', handleLoad, { once: true });
      setTimeout(() => {
        if (modalContent) {
          modalContent.classList.add('image-loaded');
        }
      }, 5000);
    }

    // Trigger slide in animation
    requestAnimationFrame(() => {
      modalImg.classList.add('slide-in-right');
      setTimeout(() => {
        modalImg.classList.remove('slide-in-right');
      }, SWIPE_ANIMATION_DURATION);
    });
  }, SWIPE_ANIMATION_DURATION);
}

/**
 * Close the image modal
 * @param {Object} [options]
 * @param {boolean} [options.fromHistory=false] - The visitor pressed Back, so
 *   the viewer's history entry is already gone.
 */
function closeImageModal({ fromHistory = false } = {}) {
  const modal = document.getElementById('image-modal');
  if (!modal || !modal.classList.contains('active')) return;

  const modalContent = modal.querySelector('.image-modal-content');

  // Hide spinner when closing modal
  if (modalContent) {
    modalContent.classList.add('image-loaded');
  }

  modal.classList.remove('active');
  removeModalOpen();

  // Release the focus trap and return focus to the photo tile that opened it
  deactivateFocusTrap(modal);

  // Drop the entry the viewer added, so Back leaves the gallery next time
  if (!fromHistory && history.state && history.state.lightbox) {
    stepBackOverDialogEntry();
  }
}

/**
 * Handle touch start event
 */
function handleTouchStart(e) {
  const modal = document.getElementById('image-modal');
  if (!modal?.classList.contains('active')) return;

  // Get the first touch point
  const touch = e.touches[0];
  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
}

/**
 * Handle touch move event
 */
function handleTouchMove(e) {
  if (touchStartX === null || touchStartY === null) return;

  // Get current touch position
  const touch = e.touches[0];
  touchEndX = touch.clientX;
  touchEndY = touch.clientY;
}

/**
 * Handle touch end event and detect swipe gesture
 */
function handleTouchEnd() {
  const modal = document.getElementById('image-modal');
  const isActive = modal?.classList.contains('active');
  const hasGesture =
    touchStartX !== null && touchStartY !== null && touchEndX !== null && touchEndY !== null;

  if (isActive && hasGesture) {
    const deltaX = touchEndX - touchStartX;
    const deltaY = touchEndY - touchStartY;

    // Minimum swipe distance (in pixels) to trigger navigation
    const minSwipeDistance = 50;

    // Check if it's a horizontal swipe (more horizontal than vertical)
    if (Math.abs(deltaX) > Math.abs(deltaY)) {
      // Swipe left (negative deltaX) = next photo
      if (deltaX < -minSwipeDistance) {
        navigateToNext();
      }
      // Swipe right (positive deltaX) = previous photo
      else if (deltaX > minSwipeDistance) {
        navigateToPrevious();
      }
    }
  }

  // Always reset, so a tap that never moved cannot leave stale coordinates
  touchStartX = null;
  touchStartY = null;
  touchEndX = null;
  touchEndY = null;
}
