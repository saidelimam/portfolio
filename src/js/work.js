/**
 * Work Archive JavaScript Entry Point
 * Imports LESS styles and initializes transversal functionality for /work, plus
 * the project modal so a card opens in place instead of leaving the page.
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
import {
  loadProjectsData,
  initializeArchiveProjectCards,
  openProjectFromHash,
} from './projects.js';

document.addEventListener('DOMContentLoaded', () => {
  // Mark body as loaded to show content after CSS is ready
  document.body.classList.add('loaded');

  // Performance and browser detection
  initializePerformanceOptimizations();

  // Reveal the archive cards on scroll. Not tied to the project data, so the
  // page never waits on that request before it becomes visible.
  initializeScrollReveal();

  initializeSmoothScrolling();
  initializeHeaderScrollEffect();
  initializeScrollToTop();
  initializePageLoadingSpinner();

  // Archive cards open their project's details here, on this page. The links
  // still carry /#project/<slug>, so a middle-click or a JS-less visit falls
  // back to the home page permalink. A click before the data arrives waits for it.
  initializeArchiveProjectCards();

  // Restore /work#project/<slug> on a reload or a shared archive permalink
  loadProjectsData()
    .then(() => openProjectFromHash())
    .catch((error) => console.error('Error initializing archive projects:', error));
});
