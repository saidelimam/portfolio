/**
 * Core transversal functionality
 * Exports initialization functions for header, scroll-to-top, smooth scrolling, performance optimizations
 * This is imported by page-specific scripts as needed
 */

// The footer/meta copyright year is shared by every page, so it updates from
// here instead of an inline script in layout.html (keeps script-src 'self').
import './year.js';
import {
  debounce,
  isInstagramBrowser,
  detectLowPerformanceDevice,
  createScrollHandler,
  initializeGlobalImageProtection,
} from './utils.js';

/**
 * Initialize performance optimizations
 * Disables animations for Opera browsers, in-app browsers, and low-performance devices
 * Also initializes global image protection
 */
export function initializePerformanceOptimizations() {
  const userAgent = navigator.userAgent || '';

  // Detect Opera browser
  const isOpera =
    (!!window.opr && !!opr.addons) || !!window.opera || userAgent.indexOf(' OPR/') >= 0;

  // Detect low-performance devices
  const isLowPerformance = detectLowPerformanceDevice();

  // Apply performance optimizations
  if (isOpera || isLowPerformance) {
    document.body.classList.add('opera-no-animations');
    if (isLowPerformance) {
      document.body.classList.add('low-performance');
    }

    // Disable smooth scrolling
    document.documentElement.style.scrollBehavior = 'auto';
  }

  // Initialize global image protection (right-click and drag prevention for all images)
  initializeGlobalImageProtection();
}

/**
 * Whether the visitor asked the system for reduced motion.
 */
function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Initialize smooth scrolling for in-page anchor links.
 * Keeps what the native jump does for keyboard and screen-reader users: focus
 * moves to the target (so the skip link really skips the navigation), and the
 * scroll is instant for visitors who asked for reduced motion.
 */
export function initializeSmoothScrolling() {
  const navigationLinks = document.querySelectorAll('a[href^="#"]');

  navigationLinks.forEach((anchor) => {
    anchor.addEventListener('click', function (e) {
      const targetId = this.getAttribute('href');
      // A bare "#" (or a malformed fragment) names no element: leave it alone
      // rather than throwing from querySelector.
      if (!targetId || targetId.length < 2) return;

      let targetElement = null;
      try {
        targetElement = document.getElementById(decodeURIComponent(targetId.slice(1)));
      } catch {
        targetElement = null;
      }
      if (!targetElement) return;

      e.preventDefault();

      targetElement.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });

      // Hand focus to the target without a second jump. Elements that are not
      // focusable get a programmatic-only tabindex for the purpose.
      if (!targetElement.matches('a[href], button, input, select, textarea, [tabindex]')) {
        targetElement.setAttribute('tabindex', '-1');
      }
      targetElement.focus({ preventScroll: true });

      // Update URL without triggering scroll
      history.pushState(null, '', targetId);
    });
  });
}

/**
 * Initialize header scroll effect
 * The dark theme keeps a single light logo and lets CSS handle nav link
 * colors, so we only toggle the `scrolled` class for the glass intensity.
 * Also wires up the responsive mobile navigation.
 */
export function initializeHeaderScrollEffect() {
  const header = document.querySelector('header');
  if (!header) return;

  let isScrolled = false;

  const updateScrolled = () => {
    const shouldBeScrolled = window.scrollY > 80;
    if (shouldBeScrolled !== isScrolled) {
      isScrolled = shouldBeScrolled;
      header.classList.toggle('scrolled', shouldBeScrolled);
    }
  };

  if (isInstagramBrowser()) {
    // Simplified, debounced handling to reduce flicker in the in-app browser
    window.addEventListener('scroll', debounce(updateScrolled, 100), { passive: true });
  } else {
    window.addEventListener('scroll', createScrollHandler(updateScrolled), { passive: true });
  }

  updateScrolled();
  initializeMobileNav();
}

/**
 * Initialize the responsive mobile navigation (hamburger toggle).
 * Toggles `nav-open` on the header and keeps ARIA state in sync.
 */
export function initializeMobileNav() {
  const header = document.querySelector('header');
  const toggle = document.querySelector('.nav-toggle');
  const navLinks = document.querySelector('.nav-links');

  if (!header || !toggle) return;

  const setOpen = (open) => {
    header.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };

  toggle.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(!header.classList.contains('nav-open'));
  });

  // Close after choosing a destination
  if (navLinks) {
    navLinks.addEventListener('click', (e) => {
      if (e.target.closest('a')) setOpen(false);
    });
  }

  // Close on outside click
  document.addEventListener('click', (e) => {
    if (header.classList.contains('nav-open') && !header.contains(e.target)) {
      setOpen(false);
    }
  });

  // Close on Escape, handing focus back to the toggle if it was in the menu
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && header.classList.contains('nav-open')) {
      const focusWasInMenu = navLinks && navLinks.contains(document.activeElement);
      setOpen(false);
      if (focusWasInMenu) toggle.focus();
    }
  });
}

/**
 * Add scroll-to-top functionality.
 * The layout ships the button; this only creates one for a page that lacks it,
 * so there is never a second, invisible copy in the DOM.
 */
export function initializeScrollToTop() {
  let scrollToTopButton = document.querySelector('.scroll-to-top');

  if (!scrollToTopButton) {
    scrollToTopButton = document.createElement('button');
    scrollToTopButton.type = 'button';
    // Build the chevron as an inline SVG that references the sprite symbol
    // (#i-chevron-up). Using the DOM API (not innerHTML) keeps this injection safe.
    const svgNS = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(svgNS, 'svg');
    icon.setAttribute('class', 'icon');
    icon.setAttribute('aria-hidden', 'true');
    const iconUse = document.createElementNS(svgNS, 'use');
    iconUse.setAttribute('href', '#i-chevron-up');
    icon.appendChild(iconUse);
    scrollToTopButton.appendChild(icon);
    scrollToTopButton.className = 'scroll-to-top';
    scrollToTopButton.setAttribute('aria-label', 'Scroll to top');
    document.body.appendChild(scrollToTopButton);
  }

  // Show/hide button based on scroll position. It only appears once the hero
  // or page header is mostly out of view, where it is actually useful.
  const updateVisibility = () => {
    scrollToTopButton.classList.toggle('visible', window.scrollY > window.innerHeight * 0.6);
  };
  window.addEventListener('scroll', createScrollHandler(updateVisibility), { passive: true });
  updateVisibility();

  // Scroll to top functionality. Focus moves to the main landmark so keyboard
  // users continue from the top of the page instead of from a hidden button.
  scrollToTopButton.addEventListener('click', function () {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
    const main = document.getElementById('main-content');
    if (main) main.focus({ preventScroll: true });
  });
}

/**
 * Initialize page loading spinner for internal navigation.
 * The overlay only appears when a page navigation is actually under way and
 * slow enough to notice: a click another handler already took over (a project
 * card opening its modal in place, say), a modified click that opens a new tab,
 * a same-page anchor or a download never shows it, and a fast navigation
 * finishes before the short show delay so the page does not flash.
 */
export function initializePageLoadingSpinner() {
  const spinner = document.getElementById('page-loading-spinner');

  if (!spinner) return;

  const SHOW_DELAY = 250; // ms before a pending navigation is worth signalling
  const SAFETY_TIMEOUT = 5000; // ms after which the overlay always clears

  let showTimer = null;
  let hideTimer = null;

  function hideSpinner() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    showTimer = null;
    hideTimer = null;
    spinner.classList.remove('active');
  }

  function scheduleSpinner() {
    hideSpinner();
    showTimer = setTimeout(() => {
      spinner.classList.add('active');
      // Never leave the page covered if the navigation stalls or is cancelled
      hideTimer = setTimeout(hideSpinner, SAFETY_TIMEOUT);
    }, SHOW_DELAY);
  }

  /**
   * Whether following this link will load another document in this tab.
   */
  function startsPageNavigation(link, event) {
    if (event.defaultPrevented) return false;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return false;
    }
    if (link.target && link.target !== '_self') return false;
    if (link.hasAttribute('download')) return false;

    const href = link.getAttribute('href');
    if (!href || href.startsWith('#')) return false;

    let url;
    try {
      url = new URL(href, window.location.href);
    } catch {
      return false;
    }
    if (url.origin !== window.location.origin) return false;

    // Same document, different fragment: the browser only scrolls.
    if (url.pathname === window.location.pathname && url.search === window.location.search) {
      return false;
    }
    return true;
  }

  // Bubble phase, so handlers on the link itself have already had their say
  // (and could call preventDefault) by the time this runs.
  document.addEventListener('click', function (e) {
    const link = e.target.closest('a');
    if (!link || !startsPageNavigation(link, e)) return;
    scheduleSpinner();
  });

  // Hide spinner immediately on initialization (in case page was restored from cache)
  hideSpinner();

  // Handle clicks on spinner backdrop to hide spinner
  const backdrop = spinner.querySelector('.page-loading-backdrop');
  if (backdrop) {
    backdrop.addEventListener('click', hideSpinner);
  }

  // Hide spinner when navigating backwards/forwards using browser navigation
  window.addEventListener('popstate', hideSpinner);

  // pageshow also fires when the page comes back from the back/forward cache,
  // where the overlay would otherwise still be showing from the click that left.
  window.addEventListener('pageshow', hideSpinner);
  window.addEventListener('pagehide', hideSpinner);
}
