/**
 * Projects Module
 * Handles modal functionality for static project cards
 */

import {
  sanitizeHTML,
  sanitizeURL,
  sanitizeEmbed,
  pauseAllMedia,
  getProjectTypeIcon,
} from './utils.js';
import {
  setModalOpen,
  removeModalOpen,
  initializeModalCloseHandlers,
  initializeModalNavigation,
  handleModalIframeSpinner,
  initializeModalTouchSwipe,
  closeModal,
  resetModalStyles,
  activateFocusTrap,
  deactivateFocusTrap,
  stepBackOverDialogEntry,
} from './modals.js';

// Project data loaded from JSON file
let projectsData = [];

/**
 * Stable slug for a project permalink. The JSON stores it; the derived fallback
 * keeps older data files working.
 */
function projectSlug(project) {
  if (!project) return '';
  if (project.slug) return project.slug;
  return String(project.title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// One shared request: every caller (cards, permalinks, archive links) awaits
// the same promise instead of fetching the file again.
let projectsDataPromise = null;

/**
 * Load project data from JSON file
 */
function loadProjectsData() {
  if (!projectsDataPromise) {
    projectsDataPromise = fetch('/api/projects.json')
      .then((response) => {
        if (!response.ok) {
          throw new Error('Failed to load projects data');
        }
        return response.json();
      })
      .then((allProjects) => {
        // Filter out hidden projects (only show projects where hidden is false or doesn't exist)
        projectsData = allProjects.filter((project) => project.hidden !== true);
        return projectsData;
      })
      .catch((error) => {
        console.error('Error loading projects data:', error);
        // Let a later click try again instead of caching the failure
        projectsDataPromise = null;
        return [];
      });
  }
  return projectsDataPromise;
}

/**
 * Initialize project cards by wiring their accessible trigger buttons.
 * Each card exposes a real <button class="project-card-trigger"> whose hit area
 * is stretched across the whole card (via CSS), so pointer users can click
 * anywhere while keyboard/screen-reader users get a proper, focusable button.
 * Cards can be wired before the project data has arrived: a click waits for it.
 */
function initializeProjectCards() {
  const triggers = document.querySelectorAll('.project-card-trigger');

  triggers.forEach((trigger) => {
    const index = parseInt(trigger.dataset.projectTrigger, 10);
    if (Number.isNaN(index)) return;

    // Native <button> handles both click and Enter/Space key activation
    trigger.addEventListener('click', () => {
      if (projectsData[index]) {
        openProjectModal(index);
        return;
      }
      trigger.setAttribute('aria-busy', 'true');
      loadProjectsData().then(() => {
        trigger.removeAttribute('aria-busy');
        openProjectModal(index);
      });
    });
  });
}

/**
 * Initialize the toggle that unfolds the projects beyond the featured six.
 * The folded cards live in a collapsed, inert panel so keyboard focus never
 * lands inside it; expanding measures the content, animates the panel open and
 * then releases the height clamp so hover lifts and shadows are not clipped.
 */
function initializeProjectsExpansion() {
  const toggle = document.querySelector('.projects-expand-toggle');
  const panel = document.getElementById('projects-extra');
  if (!toggle || !panel) return;

  const label = toggle.querySelector('.projects-expand-label');

  const isExpanded = () => toggle.getAttribute('aria-expanded') === 'true';

  panel.inert = true;

  /**
   * Drop the height clamp once the panel has finished growing, so the folded
   * cards' hover lifts and shadows are no longer clipped. Driven by the panel's
   * own `max-height` transition, so the timing lives in the stylesheet alone and
   * cannot drift from a hard-coded duration.
   */
  function releaseClamp() {
    panel.removeEventListener('transitionend', handleTransitionEnd);
    panel.removeEventListener('transitioncancel', handleTransitionEnd);
    if (!isExpanded()) return;
    panel.style.maxHeight = 'none';
    panel.style.overflow = 'visible';
  }

  function handleTransitionEnd(event) {
    if (event.target !== panel || event.propertyName !== 'max-height') return;
    releaseClamp();
  }

  function expand() {
    panel.inert = false;
    panel.style.overflow = 'hidden';
    panel.style.maxHeight = panel.scrollHeight + 'px';
    panel.classList.add('is-expanded');
    toggle.setAttribute('aria-expanded', 'true');
    if (label) label.textContent = 'Show fewer projects';

    panel.addEventListener('transitionend', handleTransitionEnd);
    panel.addEventListener('transitioncancel', handleTransitionEnd);

    // When the stylesheet gives the panel no duration (motion disabled) the
    // transition never runs, so there would be no `transitionend` to release it.
    const duration = parseFloat(getComputedStyle(panel).transitionDuration) || 0;
    if (duration === 0) releaseClamp();
  }

  function collapse() {
    panel.removeEventListener('transitionend', handleTransitionEnd);
    panel.removeEventListener('transitioncancel', handleTransitionEnd);
    panel.style.overflow = 'hidden';
    panel.style.maxHeight = panel.scrollHeight + 'px';
    // Force a reflow so the panel animates from its measured height to zero.
    void panel.offsetHeight;
    panel.classList.remove('is-expanded');
    toggle.setAttribute('aria-expanded', 'false');
    panel.style.maxHeight = '0px';
    panel.inert = true;
    if (label) label.textContent = 'Show all projects';
  }

  toggle.addEventListener('click', (event) => {
    // Keyboard activation (Enter/Space) reports detail 0; a pointer click
    // carries its click count. Only keyboard users need the focus move, since
    // they are the ones who would otherwise lose their place when a whole
    // panel of cards appears elsewhere on the page.
    const fromKeyboard = event.detail === 0;

    if (isExpanded()) {
      // Folding makes the panel inert, which would drop focus to the document
      // body. Hand it back to the toggle instead.
      const focusInsidePanel = panel.contains(document.activeElement);
      collapse();
      if (focusInsidePanel) toggle.focus({ preventScroll: true });
      return;
    }

    expand();

    if (fromKeyboard) {
      const firstCard = panel.querySelector('.project-card-trigger');
      if (firstCard) firstCard.focus({ preventScroll: true });
    }
  });
}

/**
 * Open project modal with detailed information
 */
function openProjectModal(projectIndex, { updateHistory = true } = {}) {
  const modal = document.getElementById('project-modal');
  const modalContent = document.getElementById('modal-content');

  if (!modal || !modalContent) return;

  // Reset any inline styles that might interfere with animations
  // This ensures normal animations work even after swipe-close
  const project = projectsData[projectIndex];
  if (!project) return;

  resetModalStyles(modal, modalContent);

  // Sanitize all input
  const title = sanitizeHTML(project.title || '');
  const headline = sanitizeHTML(project.headline || '');
  const rawType = project.type || '';
  const type = rawType
    ? sanitizeHTML(rawType.charAt(0).toUpperCase() + rawType.slice(1).toLowerCase())
    : '';
  const date = sanitizeHTML(project.date || '');
  const credits = sanitizeHTML(project.credits || '');
  const details = sanitizeHTML(project.details || '');

  // Sanitize URLs
  const iconURL = sanitizeURL(project.icon);
  const snapshotURL = sanitizeURL(project.snapshot);

  // Create modal content HTML
  const typeIcon = getProjectTypeIcon(project.type);
  const typeClass = rawType && /^[a-z-]+$/.test(rawType) ? ` modal-type-${rawType}` : '';

  const modalHTML = `
    <div class="modal-shell${typeClass}">
      <div class="modal-header">
        <div class="modal-heading">
          <span class="modal-mark" aria-hidden="true">
            ${
              project.icon
                ? `<img src="${iconURL}" alt="" class="modal-mark-icon">`
                : `<svg class="icon" aria-hidden="true"><use href="#i-${typeIcon}" /></svg>`
            }
          </span>
          <div class="modal-heading-text">
            ${
              type
                ? `<span class="modal-chip"><svg class="icon" aria-hidden="true"><use href="#i-${typeIcon}" /></svg>${type}</span>`
                : ''
            }
            <h2 class="modal-title" id="modal-title">${title}</h2>
            ${date ? `<p class="modal-date-line">${date}</p>` : ''}
          </div>
        </div>
        <button class="modal-close" aria-label="Close details"><svg class="icon" aria-hidden="true"><use href="#i-xmark" /></svg></button>
      </div>
      <div class="modal-body">
        ${
          project.embed
            ? `<div class="${project.type === 'film' ? 'modal-embed-responsive' : 'modal-embed'}">
        <div class="iframe-loading">
          <div class="loading-spinner"></div>
        </div>
        ${sanitizeEmbed(project.embed)}
      </div>`
            : `<p class="modal-description">${headline}</p>`
        }
        <div class="modal-content-wrapper">
          <div class="modal-details">
            <h3>Project details</h3>
            ${credits ? `<p class="modal-credits"><strong>Credits</strong>${credits}</p>` : ''}
            <p class="modal-details-text" id="modal-description">${details}</p>
          </div>
          ${project.snapshot ? `<img src="${snapshotURL}" alt="${title} snapshot" class="modal-screenshot" draggable="false">` : ''}
        </div>
        ${
          project.tags && project.tags.length
            ? `<div class="modal-technologies">
          <h3>Tags</h3>
          <div class="tech-tags">
            ${project.tags.map((tag) => `<span class="tech-tag">${sanitizeHTML(tag)}</span>`).join('')}
          </div>
        </div>`
            : ''
        }
        ${
          project.links && project.links.length
            ? `<div class="modal-links">
          <h3>Links</h3>
          <div class="project-links">
            ${project.links.map((link) => `<a href="${sanitizeURL(link.url)}" class="project-link" target="_blank" rel="noopener noreferrer">${sanitizeHTML(link.text)}</a>`).join('')}
          </div>
        </div>`
            : ''
        }
      </div>
    </div>
  `;

  // Set modal content
  modalContent.innerHTML = modalHTML;

  // Show modal
  modal.classList.add('active');
  setModalOpen();

  // Add a browser history entry with the project's stable permalink, so the
  // open project can be copied, bookmarked and restored on a later visit.
  if (updateHistory) {
    const slug = projectSlug(project);
    history.pushState(
      { modalOpen: true, projectIndex: projectIndex, slug },
      '',
      slug ? `#project/${slug}` : `#${projectIndex}`
    );
  }

  // Scroll modal content to top
  modalContent.scrollTop = 0;

  // Handle iframe loading with delay to wait for animation to complete
  if (project.embed) {
    const embedContainer = modalContent.querySelector('.modal-embed, .modal-embed-responsive');
    if (embedContainer) {
      // Find all iframes in the embed container
      const iframes = embedContainer.querySelectorAll('iframe, embed, object');

      if (iframes.length > 0) {
        // Store original src values and clear them temporarily
        const originalSources = Array.from(iframes).map((iframe) => {
          const src = iframe.getAttribute('src') || iframe.getAttribute('data');
          if (src) {
            iframe.removeAttribute('src');
            if (iframe.hasAttribute('data')) {
              iframe.removeAttribute('data');
            }
          }
          return src;
        });

        // Wait for modal animation to complete (300ms + 50ms buffer)
        setTimeout(() => {
          // Restore src attributes to start loading iframes
          iframes.forEach((iframe, index) => {
            if (originalSources[index]) {
              // Restore src or data attribute based on element type
              if (iframe.tagName === 'IFRAME' || iframe.tagName === 'EMBED') {
                iframe.setAttribute('src', originalSources[index]);
              } else if (iframe.tagName === 'OBJECT') {
                iframe.setAttribute('data', originalSources[index]);
              }
            }
          });

          // Handle loading spinner
          handleModalIframeSpinner(embedContainer);
        }, 350);
      } else {
        // If no embed elements, handle spinner immediately
        handleModalIframeSpinner(embedContainer);
      }
    }
  }

  // Initialize modal close handlers
  initializeModalCloseHandlers('project-modal', closeProjectModal);

  // Initialize touch swipe-down to close on mobile
  initializeModalTouchSwipe('project-modal', closeProjectModal);

  // Move focus into the dialog and trap it there for keyboard users
  activateFocusTrap(modal);
}

/**
 * Close project modal
 * @param {string} [closeMethod='button'] - How the modal was closed: 'swipe' for swipe-down, 'button' for button/click outside
 */
function closeProjectModal(closeMethod = 'button') {
  const modal = document.getElementById('project-modal');
  const modalContent = document.getElementById('modal-content');

  // Use the generic closeModal function from modals.js
  closeModal('project-modal', modalContent, closeMethod);

  // Release the focus trap and return focus to the card that opened the modal
  deactivateFocusTrap(modal);

  // Opening the modal pushed a history entry for its permalink. Step back over
  // it rather than overwriting it, or the visitor's next Back press would land
  // on this same page and appear to do nothing. A deep link (opened without a
  // pushed entry) only needs the fragment removed.
  if (history.state && history.state.modalOpen) {
    stepBackOverDialogEntry();
  } else if (window.location.hash.startsWith('#project/')) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

/**
 * The project index behind a permalink href, or -1 when it points elsewhere.
 */
function projectIndexFromHref(href) {
  const match = String(href || '').match(/#project\/([^#/?]+)\/?$/);
  if (!match) return -1;
  const slug = decodeURIComponent(match[1]);
  return projectsData.findIndex((project) => projectSlug(project) === slug);
}

/**
 * Wire the /work archive cards. Their hrefs point at the home permalink so
 * middle-click, a new tab and a JS-less visit still work, but a plain click
 * opens the project modal right here on the archive page instead of navigating
 * away from the list the visitor is browsing.
 */
function initializeArchiveProjectCards() {
  document.querySelectorAll('a.project-card-trigger').forEach((link) => {
    if (!/#project\//.test(link.getAttribute('href') || '')) return;

    link.addEventListener('click', (event) => {
      // Let modified clicks (new tab, new window, download) keep their default.
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      event.preventDefault();

      loadProjectsData().then(() => {
        const index = projectIndexFromHref(link.getAttribute('href'));
        if (index === -1) {
          // Unknown project (or the data failed to load): follow the link.
          window.location.href = link.href;
          return;
        }
        openProjectModal(index);
      });
    });
  });
}

/**
 * Initialize browser navigation support for modals
 */
function initializeProjectModalNavigation() {
  const modalContent = document.getElementById('modal-content');
  if (!modalContent) return; // DOM not ready yet

  initializeModalNavigation(
    'project-modal',
    () => {
      pauseAllMedia(modalContent);
      const modal = document.getElementById('project-modal');
      if (modal) {
        modal.classList.remove('active');
      }
      removeModalOpen();
      deactivateFocusTrap(modal);
    },
    modalContent
  );
}

/**
 * Follow `#project/<slug>` changes made without a reload — a pasted permalink,
 * a link to another project from the current page, or a jump from the archive.
 */
function initializeProjectPermalinkNavigation() {
  window.addEventListener('hashchange', () => {
    if (window.location.hash.startsWith('#project/')) {
      openProjectFromHash();
    }
  });
}

// Initialize modal navigation support when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initializeProjectModalNavigation);
  document.addEventListener('DOMContentLoaded', initializeProjectPermalinkNavigation);
} else {
  // DOM already loaded
  initializeProjectModalNavigation();
  initializeProjectPermalinkNavigation();
}

/**
 * Open a project from its permalink (`#project/<slug>`). Returns true when the
 * hash matched a project, so callers can tell a deep link from a plain visit.
 */
function openProjectFromHash() {
  const match = window.location.hash.match(/^#project\/(.+)$/);
  if (!match) return false;

  const slug = decodeURIComponent(match[1]);
  const index = projectsData.findIndex((project) => projectSlug(project) === slug);
  if (index === -1) return false;

  openProjectModal(index, { updateHistory: false });
  return true;
}

// Export functions as ESM module exports
export {
  loadProjectsData,
  initializeProjectCards,
  initializeProjectsExpansion,
  initializeArchiveProjectCards,
  openProjectModal,
  openProjectFromHash,
};
