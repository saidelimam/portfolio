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
 * Decorative line art for a card's header, varied by discipline. It is drawn with
 * currentColor so the card's accent token tints it, and kept deliberately quiet
 * (strokes, no fills) so it reads as texture behind the project's own mark.
 */
function projectArtwork(type) {
  const open =
    '<svg class="project-art-svg" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">';

  if (type === 'dev') {
    return `${open}
      <path opacity=".28" d="M0 40H400M0 80H400M0 120H400M0 160H400" />
      <path opacity=".18" d="M40 0V200M100 0V200M160 0V200M220 0V200M280 0V200M340 0V200" />
      <path opacity=".85" stroke-width="2.4" d="M154 64 120 100 154 136M246 64 280 100 246 136" />
      <circle cx="200" cy="100" r="16" opacity=".5" />
      <circle cx="200" cy="100" r="3.5" fill="currentColor" stroke="none" />
      <circle cx="120" cy="100" r="2.5" fill="currentColor" stroke="none" />
      <circle cx="280" cy="100" r="2.5" fill="currentColor" stroke="none" />
    </svg>`;
  }

  if (type === 'film') {
    // A 35mm strip on the diagonal, with the frame windows fading out towards
    // the crop, and an iris behind it: the lens and the film, the two halves of
    // the craft. Everything sits above the card art's bottom fade.
    return `${open}
      <g transform="rotate(-14 310 66)" opacity=".55">
        <rect x="210" y="14" width="238" height="104" rx="9" />
        <path d="M222 28H436" stroke-width="7" stroke-dasharray="7 11" opacity=".7" />
        <path d="M222 104H436" stroke-width="7" stroke-dasharray="7 11" opacity=".7" />
        <rect x="228" y="44" width="58" height="44" rx="5" opacity=".9" />
        <rect x="300" y="44" width="58" height="44" rx="5" opacity=".55" />
        <rect x="372" y="44" width="58" height="44" rx="5" opacity=".3" />
      </g>
      <circle cx="138" cy="82" r="52" opacity=".22" />
      <path d="M168 82 153 108 123 108 108 82 123 56 153 56Z" opacity=".8" />
      <path d="M168 82 186.9 99.8M153 108 147 133.2M123 108 98.2 115.4M108 82 89.1 64.2M123 56 129 30.8M153 56 177.8 48.6" opacity=".38" />
      <circle cx="138" cy="82" r="5" fill="currentColor" stroke="none" opacity=".85" />
      <path d="M0 148H400" opacity=".16" />
    </svg>`;
  }

  if (type === 'music') {
    return `${open}
      <g opacity=".75" stroke-width="7">
        <path d="M36 132V88" />
        <path d="M64 144V58" />
        <path d="M92 124V74" />
        <path d="M120 150V46" />
        <path d="M148 116V80" />
        <path d="M176 138V62" />
        <path d="M204 108V90" />
        <path d="M232 148V54" />
        <path d="M260 120V78" />
        <path d="M288 142V60" />
        <path d="M316 112V86" />
        <path d="M344 134V70" />
      </g>
      <path opacity=".25" d="M0 168H400" />
    </svg>`;
  }

  if (type === 'community') {
    return `${open}
      <path opacity=".4" d="M84 62 182 104 122 158M182 104 302 70M302 70 336 152M336 152 122 158M302 70 122 158" />
      <circle cx="182" cy="104" r="18" opacity=".5" />
      <circle cx="84" cy="62" r="7" opacity=".8" />
      <circle cx="302" cy="70" r="7" opacity=".8" />
      <circle cx="122" cy="158" r="7" opacity=".8" />
      <circle cx="336" cy="152" r="7" opacity=".8" />
      <circle cx="182" cy="104" r="4" fill="currentColor" stroke="none" />
    </svg>`;
  }

  return `${open}
    <path opacity=".3" d="M32 128C96 84 132 148 196 108s108-64 172-20" />
    <path opacity=".5" d="M32 156C96 112 132 176 196 136s108-64 172-20" />
    <circle cx="196" cy="108" r="6" fill="currentColor" stroke="none" />
  </svg>`;
}

/**
 * Small brand mark for a card: the project's own icon when it has one, the
 * discipline glyph otherwise.
 */
function projectMark(project) {
  return project.icon
    ? `<img src="${sanitizeURL(iconSource(project.icon))}" alt="" class="project-card-icon">`
    : `<svg class="icon" aria-hidden="true"><use href="#i-${getProjectTypeIcon(project.type)}" /></svg>`;
}

/**
 * Shared card shell: `trigger` is the card's activator — a button on the home
 * grid, a permalink on the archive.
 */
function cardHTML(project, { trigger, extraIndex }) {
  const typeIcon = getProjectTypeIcon(project.type);
  const capitalizedType = project.type
    ? project.type.charAt(0).toUpperCase() + project.type.slice(1).toLowerCase()
    : '';
  const folded = typeof extraIndex === 'number';
  const cardAttributes = folded
    ? `class="project-card project-type-${project.type} project-card-extra" style="--extra-delay:${extraIndex * 70}ms"`
    : `class="project-card project-type-${project.type}" data-reveal`;
  const firstLink = project.links && project.links.length > 0 ? project.links[0] : null;

  return `<li ${cardAttributes}>
                      <div class="project-card-art" aria-hidden="true">
                          ${projectArtwork(project.type)}
                      </div>
                      <span class="project-card-mark">${projectMark(project)}</span>
                      <div class="project-card-body">
                          <div class="project-card-meta">
                              <span class="project-card-type">
                                  <svg class="icon" aria-hidden="true"><use href="#i-${typeIcon}" /></svg>${capitalizedType}
                              </span>
                              ${project.date ? `<span class="project-card-date">${sanitizeHTML(project.date)}</span>` : ''}
                          </div>
                          <h3 class="project-card-title">${trigger}</h3>
                          <p class="project-card-desc">${project.description}</p>
                          <div class="project-card-footer">
                              <span class="project-card-open">View project</span>
                              ${
                                firstLink
                                  ? `<a href="${sanitizeURL(firstLink.url)}" target="_blank" class="project-link" rel="noopener noreferrer">${sanitizeHTML(firstLink.text)}</a>`
                                  : ''
                              }
                          </div>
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
  const slug = projectSlug(project);
  return cardHTML(project, {
    trigger: `<a class="project-card-trigger" href="/#project/${slug}" aria-haspopup="dialog">${sanitizeHTML(project.title)}</a>`,
  });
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

        const renderHomeCard = (project, index, extraIndex) =>
          cardHTML(project, {
            extraIndex,
            trigger: `<button type="button" class="project-card-trigger" data-project-trigger="${index}" aria-haspopup="dialog">${sanitizeHTML(project.title)}</button>`,
          });

        const featuredHTML = featured
          .map(({ project, index }) => renderHomeCard(project, index))
          .join('\n');
        const remainingHTML = remaining
          .map(({ project, index }, extraIndex) => renderHomeCard(project, index, extraIndex))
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
