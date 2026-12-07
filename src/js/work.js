/**
 * Work Archive JavaScript Entry Point
 * Imports LESS styles and initializes transversal functionality for /work.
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

document.addEventListener('DOMContentLoaded', () => {
  // Mark body as loaded to show content after CSS is ready
  document.body.classList.add('loaded');

  // Performance and browser detection
  initializePerformanceOptimizations();

  initializeSmoothScrolling();
  initializeHeaderScrollEffect();
  initializeScrollToTop();
  initializePageLoadingSpinner();

  // Reveal the archive cards on scroll
  initializeScrollReveal();
});
