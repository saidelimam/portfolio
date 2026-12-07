/**
 * Home Page JavaScript Entry Point
 * Imports LESS styles and initializes transversal functionality, home-specific features,
 * and background animations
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
import { createScrollHandler } from './utils.js';
import { initializeScrollReveal } from './reveal.js';
import {
  loadProjectsData,
  initializeProjectCards,
  initializeProjectsExpansion,
  openProjectFromHash,
} from './projects.js';
import { BackgroundAnimation } from './background-canvas.js';
import { initializePortraitZoom } from './portrait-zoom.js';

// Constants
const ANIMATION_PAUSE_SCROLL_THRESHOLD = 500; // Pause animations when scrolling past this pixel value

// Global instance of background animation
let bgAnimation = null;

// Wait for DOM to be fully loaded
document.addEventListener('DOMContentLoaded', async function () {
  // Mark body as loaded to show content after CSS is ready
  document.body.classList.add('loaded');

  // Performance and browser detection
  initializePerformanceOptimizations();

  initializeSmoothScrolling();
  initializeHeaderScrollEffect();
  initializeScrollToTop();
  initializePageLoadingSpinner();
  initializeBackgroundAnimations();

  // Initialize projects module using imported functions
  try {
    // Load project data from JSON
    await loadProjectsData();
    // Initialize project cards after data is loaded
    initializeProjectCards();
    // Wire the toggle that unfolds the projects beyond the featured six
    initializeProjectsExpansion();
    // Restore a shared permalink (#project/<slug>) straight into its modal
    openProjectFromHash();
  } catch (error) {
    console.error('Error initializing projects:', error);
  }

  // Initialize home-specific features
  initializeAboutReadMore();
  initializePortraitFallback();
  // Touch devices: tap the portrait to enlarge it over a blurred page
  initializePortraitZoom();

  // Reveal sections on scroll (IntersectionObserver based)
  initializeScrollReveal();
});

/**
 * Initialize "Read more" functionality for about description
 */
export function initializeAboutReadMore() {
  const readMoreLink = document.querySelector('.about-read-more');
  if (!readMoreLink) return;

  readMoreLink.addEventListener('click', function (e) {
    e.preventDefault();
    const container = this.closest('.about-description-container');
    const truncated = container.querySelector('.about-description-truncated');
    const full = container.querySelector('.about-description-full');

    if (truncated && full) {
      const isExpanded = truncated.style.display === 'none';

      if (isExpanded) {
        // Collapse
        truncated.style.display = 'inline';
        full.style.display = 'none';
        this.textContent = 'Read more';
        this.setAttribute('aria-label', 'Read more about me');
      } else {
        // Expand
        truncated.style.display = 'none';
        full.style.display = 'inline';
        this.textContent = 'Read less';
        this.setAttribute('aria-label', 'Read less about me');
      }
    }
  });
}

/**
 * Hide the portrait block if the image cannot load. This replaces the inline
 * `onerror` attribute the markup used to carry, so the page needs no inline
 * script at all and the CSP can forbid them.
 */
export function initializePortraitFallback() {
  const portrait = document.querySelector('.profile-picture img');
  if (!portrait) return;

  const hidePortrait = () => {
    const wrapper = portrait.parentElement;
    if (wrapper) wrapper.style.display = 'none';
  };

  if (portrait.complete && portrait.naturalWidth === 0) {
    hidePortrait();
  } else {
    portrait.addEventListener('error', hidePortrait, { once: true });
  }
}

/**
 * Initialize background animations control based on scroll position
 * Pauses all animations (body gradient, cinematic background, lights, dust particles)
 * when user scrolls past the threshold
 */
function initializeBackgroundAnimations() {
  // Skip the animated canvas on devices/preferences where motion is costly
  // or unwanted — the static hero light-glows still provide depth.
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lowPerformance =
    document.body.classList.contains('low-performance') ||
    document.body.classList.contains('opera-no-animations');

  if (prefersReducedMotion || lowPerformance || prefersReducedData()) {
    return;
  }

  const startCanvas = () => {
    // Initialize the new canvas-based background animation
    bgAnimation = new BackgroundAnimation('background-canvas');
    bgAnimation.start();

    const scrollHandler = createScrollHandler(() => {
      const scrollY = window.scrollY;
      const shouldPause = scrollY > ANIMATION_PAUSE_SCROLL_THRESHOLD;

      // Add/remove class to body to pause all animations via CSS:
      // - Body gradient animation (gradientShift)
      if (shouldPause) {
        if (!document.body.classList.contains('animations-paused')) {
          document.body.classList.add('animations-paused');
          if (bgAnimation) bgAnimation.stop();
        }
      } else {
        if (document.body.classList.contains('animations-paused')) {
          document.body.classList.remove('animations-paused');
          if (bgAnimation) bgAnimation.start();
        }
      }
    });

    window.addEventListener('scroll', scrollHandler, { passive: true });
  };

  // Let the hero paint first: a full-screen canvas that repaints every frame
  // would otherwise compete with the page's own first paint.
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(startCanvas, { timeout: 2000 });
  } else {
    window.setTimeout(startCanvas, 200);
  }
}

/**
 * Honour Save-Data and the reduced-data media query: the canvas is decoration,
 * so it stays off for visitors who asked to save bandwidth.
 */
function prefersReducedData() {
  const connection = navigator.connection;
  if (connection && connection.saveData) return true;
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-data: reduce)').matches
  );
}
