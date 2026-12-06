import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { sanitizeHTML, sanitizeURL } from '../utils/sanitize.js';
import { getProjectTypeIcon } from '../utils/project-icons.js';

// How many cards the "Featured projects" grid shows before the rest are folded
// behind the expand toggle. Projects are listed newest first in
// public/api/projects.json, so the first cards are the latest ones.
const FEATURED_PROJECT_COUNT = 6;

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
    ? `<img src="${project.icon}" alt="${project.title} icon" class="project-icon">`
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
        // below the grid, centered, and only exists when something is folded.
        const toggleHTML =
          remaining.length > 0
            ? `
          <div class="projects-extra" id="projects-extra">
            <ul class="projects-grid" role="list" aria-label="More projects">
${remainingHTML}
            </ul>
          </div>
          <div class="projects-expand">
            <button type="button" class="projects-expand-toggle" aria-expanded="false" aria-controls="projects-extra">
              <span class="projects-expand-label">Show all projects</span>
              <span class="projects-expand-icon" aria-hidden="true"></span>
            </button>
          </div>`
            : '';

        const projectsHTML = `          <ul class="projects-grid" role="list" aria-label="Project cards" data-reveal-group>
${featuredHTML}
          </ul>${toggleHTML}`;

        return html.replace(/{{PROJECTS}}/, projectsHTML);
      } catch (error) {
        console.error('Error in projects plugin:', error);
        return html;
      }
    },
  };
}
