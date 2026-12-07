import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { sanitizeHTML, sanitizeURL } from '../utils/sanitize.js';
import { getProjectTypeIcon } from '../utils/project-icons.js';

// How many cards the "Featured projects" grid shows before the rest are folded
// behind the expand toggle. Projects are listed newest first in
// public/api/projects.json, so the first cards are the latest ones.
const FEATURED_PROJECT_COUNT = 6;

/**
 * Project icons in projects.json are stored without a leading slash
 * ("img/icon/simtx.webp"). That resolves against the site root on the home page
 * but not on /work, where it would point at /work/img/... and 404, so make the
 * path root-absolute before it reaches the markup.
 */
function iconSource(icon) {
  if (!icon) return '';
  return /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(icon) ? icon : `/${icon}`;
}

/**
 * Render one project card. `index` is the position among visible projects, which
 * is the index the runtime modal reads from the fetched JSON, so the folded
 * cards keep their place in that list.
 * `extraIndex` marks a card that starts folded and staggers its entrance when
 * the remainder is expanded.
 */
function renderCard(project, index, extraIndex) {
  const typeIcon = getProjectTypeIcon(project.type);

  const projectIcon = project.icon
    ? `<img src="${sanitizeURL(iconSource(project.icon))}" alt="${project.title} icon" class="project-icon">`
    : `<svg class="icon" aria-hidden="true"><use href="#i-${typeIcon}" /></svg>`;

  // Capitalize project type for tooltip
  const capitalizedType = project.type
    ? project.type.charAt(0).toUpperCase() + project.type.slice(1).toLowerCase()
    : '';

  const folded = typeof extraIndex === 'number';
  // A time token, so the entrance stagger needs no calc()/unit math in CSS.
  const cardAttributes = folded
    ? `class="project-card project-card-extra" style="--extra-delay:${extraIndex * 70}ms"`
    : 'class="project-card" data-reveal';

  return `                    <li ${cardAttributes} data-project="${index}">
                      <div class="project-card-overlay"></div>
                      <div class="project-type-icon project-type-${project.type} tooltip-container">
                          <svg class="icon" aria-hidden="true"><use href="#i-${typeIcon}" /></svg>
                          <div class="tooltip tooltip-left" aria-hidden="true">${capitalizedType}</div>
                      </div>
                      <div class="project-header">
                          ${projectIcon}
                          <h3 class="project-card-title">
                              <button type="button" class="project-card-trigger" data-project-trigger="${index}" aria-haspopup="dialog">${sanitizeHTML(project.title)}</button>
                          </h3>
                      </div>
                      ${project.date ? `<span class="project-date">${sanitizeHTML(project.date)}</span>` : ''}
                      <p>${project.description}</p>
                      <div class="project-links">
                          ${
                            project.links && project.links.length > 0
                              ? `<a href="${sanitizeURL(project.links[0].url)}" target="_blank" class="project-link" rel="noopener noreferrer">${sanitizeHTML(project.links[0].text)}</a>`
                              : ''
                          }
                      </div>
                  </li>`;
}

/**
 * Stable slug for a project permalink. Stored in projects.json so links survive
 * reordering; the derived fallback keeps older data files working.
 */
function projectSlug(project) {
  if (project.slug) return project.slug;
  return String(project.title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Render one card for the /work archive. Unlike the home cards (which open a
 * modal by index) each archive card is a plain link to the project's permalink
 * on the home page, so it can be opened in a new tab and shared.
 */
function renderArchiveCard(project) {
  const typeIcon = getProjectTypeIcon(project.type);
  const slug = projectSlug(project);

  const projectIcon = project.icon
    ? `<img src="${sanitizeURL(iconSource(project.icon))}" alt="" class="project-icon">`
    : `<svg class="icon" aria-hidden="true"><use href="#i-${typeIcon}" /></svg>`;

  const capitalizedType = project.type
    ? project.type.charAt(0).toUpperCase() + project.type.slice(1).toLowerCase()
    : '';

  return `                    <li class="project-card" data-project="${slug}">
                      <div class="project-card-overlay"></div>
                      <div class="project-type-icon project-type-${project.type} tooltip-container">
                          <svg class="icon" aria-hidden="true"><use href="#i-${typeIcon}" /></svg>
                          <div class="tooltip tooltip-left" aria-hidden="true">${capitalizedType}</div>
                      </div>
                      <div class="project-header">
                          ${projectIcon}
                          <h3 class="project-card-title">
                              <a class="project-card-trigger" href="/#project/${slug}">${sanitizeHTML(project.title)}</a>
                          </h3>
                      </div>
                      ${project.date ? `<span class="project-date">${sanitizeHTML(project.date)}</span>` : ''}
                      <p>${project.description}</p>
                      <div class="project-links">
                          ${
                            project.links && project.links.length > 0
                              ? `<a href="${sanitizeURL(project.links[0].url)}" target="_blank" class="project-link" rel="noopener noreferrer">${sanitizeHTML(project.links[0].text)}</a>`
                              : ''
                          }
                      </div>
                  </li>`;
}

export default function projectsPlugin() {
  return {
    name: 'inject-projects',
    transformIndexHtml(html) {
      try {
        const projectsPath = resolve(process.cwd(), 'public/api/projects.json');

        if (!existsSync(projectsPath)) {
          console.warn('Projects JSON not found at:', projectsPath);
          return html;
        }

        const projectsData = JSON.parse(readFileSync(projectsPath, 'utf-8'));

        if (projectsData.length === 0) return html;

        // Filter out hidden projects (only show projects where hidden is false or doesn't exist)
        const visibleProjects = projectsData.filter((project) => project.hidden !== true);

        if (visibleProjects.length === 0) return html;

        // Keep the author's (newest-first) order and pair each project with the
        // index the runtime uses to open its modal.
        const indexed = visibleProjects.map((project, index) => ({ project, index }));
        const featured = indexed.slice(0, FEATURED_PROJECT_COUNT);
        const remaining = indexed.slice(FEATURED_PROJECT_COUNT);

        const featuredHTML = featured
          .map(({ project, index }) => renderCard(project, index))
          .join('\n');
        const remainingHTML = remaining
          .map(({ project, index }, extraIndex) => renderCard(project, index, extraIndex))
          .join('\n');

        // The remainder is folded into a max-height panel; the toggle lives
        // below the grid, centered. The archive link is always present, so the
        // full list stays reachable even when nothing is folded.
        const panelHTML =
          remaining.length > 0
            ? `
          <div class="projects-extra" id="projects-extra">
            <ul class="projects-grid" role="list" aria-label="More projects">
${remainingHTML}
            </ul>
          </div>`
            : '';
        const toggleButtonHTML =
          remaining.length > 0
            ? `
            <button type="button" class="projects-expand-toggle" aria-expanded="false" aria-controls="projects-extra">
              <span class="projects-expand-label">Show all projects</span>
              <span class="projects-expand-icon" aria-hidden="true"></span>
            </button>`
            : '';
        const toggleHTML = `${panelHTML}
          <div class="projects-expand">${toggleButtonHTML}
            <a class="projects-view-all" href="/work">All work</a>
          </div>`;

        const projectsHTML = `          <ul class="projects-grid" role="list" aria-label="Project cards" data-reveal-group>
${featuredHTML}
          </ul>${toggleHTML}`;

        let output = html.replace(/{{PROJECTS}}/, projectsHTML);

        // The archive page asks for every visible project instead of the
        // featured six, each card linking to its stable permalink.
        if (output.includes('{{ALL_PROJECTS}}')) {
          const archiveHTML = `          <ul class="projects-grid" role="list" aria-label="All projects">
${indexed.map(({ project }) => renderArchiveCard(project)).join('\n')}
          </ul>`;
          output = output.replace(/{{ALL_PROJECTS}}/, archiveHTML);
        }

        return output;
      } catch (error) {
        console.error('Error in projects plugin:', error);
        return html;
      }
    },
  };
}
