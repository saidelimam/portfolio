import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

/**
 * Vite plugin to merge layout.html with page HTML files
 * This plugin runs BEFORE other plugins that replace placeholders
 * It merges common structure from layout.html into each page HTML
 * @param {Object} options - Plugin options
 * @param {string} [options.layoutPath] - Override the default layout file path (useful for testing)
 * @returns {Object} Vite plugin object
 */
export default function layoutPlugin(options = {}) {
  // Allow overriding layout path for testing
  const defaultLayoutPath = resolve(process.cwd(), 'layout.html');
  const getLayoutPath = () => options.layoutPath || defaultLayoutPath;

  return {
    name: 'layout-merge',
    enforce: 'pre', // Run before other plugins
    transformIndexHtml(html, context) {
      try {
        const layoutPath = getLayoutPath();

        if (!existsSync(layoutPath)) {
          console.warn('Layout HTML not found at:', layoutPath);
          return html;
        }

        const layoutHTML = readFileSync(layoutPath, 'utf-8');

        // Extract head and body content from layout
        const layoutHeadMatch = layoutHTML.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
        const layoutBodyMatch = layoutHTML.match(/<body[^>]*>([\s\S]*?)<\/body>/i);

        if (!layoutHeadMatch || !layoutBodyMatch) {
          console.warn('Could not parse layout.html structure');
          return html;
        }

        const layoutHeadContent = layoutHeadMatch[1];
        const layoutBodyContent = layoutBodyMatch[1];

        // Extract head and body content from page HTML
        const pageHeadMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
        const pageBodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);

        if (!pageHeadMatch || !pageBodyMatch) {
          console.warn('Could not parse page HTML structure');
          return html;
        }

        const pageHeadContent = pageHeadMatch[1];
        const pageBodyContent = pageBodyMatch[1];

        // Extract scripts from page body
        const pageBodyScripts = [];
        const allBodyScriptsMatch = pageBodyContent.match(/<script[^>]*>[\s\S]*?<\/script>/gi);
        if (allBodyScriptsMatch) {
          pageBodyScripts.push(...allBodyScriptsMatch);
        }

        // Merge head tags: add layout tags that don't exist in page. Scripts
        // the page carries in its <head> stay there. That includes the entry
        // chunk Vite injects into the head during a build (this hook runs
        // after Vite's own HTML processing), so it must not be copied into
        // the body as well — that used to ship every page with its entry
        // <script> twice.
        const isDevServer = Boolean(context && context.server);
        const mergedHead = mergeHeadTags(
          isDevServer ? layoutHeadContent : stripDevOnlyBlocks(layoutHeadContent),
          pageHeadContent
        );

        // Merge body content: replace placeholders in layout with page content
        let mergedBody = layoutBodyContent;

        // NOTE: We no longer inject a main.js script tag here
        // Each page-specific script (home.js, photography.js, videography.js, discography.js)
        // imports what it needs from core.js internally
        // Vite handles bundling, minification, and hashing automatically in production

        // Scripts from the page body go to the layout's ADDITIONAL_SCRIPTS slot
        const additionalScripts = [...new Set(pageBodyScripts)];

        // NOTE: Script path handling for production builds
        // In development: Vite serves files as-is, relative paths work correctly
        // In production: Vite automatically processes all <script type="module"> tags:
        //   1. Bundles and minifies the JS files
        //   2. Adds content hashes to filenames (e.g., assets/main-abc123.js)
        //   3. Replaces script src paths in HTML with the actual hashed filenames
        //   4. Resolves paths relative to the source HTML file location
        // So we keep relative paths here (../src/js/ or src/js/) and let Vite handle the rest
        // The pages plugin moves files after build, but Vite has already resolved all paths correctly

        // Any other page-specific content (modals, lightboxes...) is whatever
        // is left of the page body once its header, main, footer and scripts
        // are taken out.
        const pageOtherContent = pageBodyContent
          .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, '')
          .replace(/<main[^>]*>[\s\S]*?<\/main>/gi, '')
          .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '')
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          .trim();

        // Both go into the layout's ADDITIONAL_SCRIPTS slot, page content
        // first. Anchoring on the slot (rather than on the first module
        // script in the body) keeps the modals even when a page has no body
        // script left, which is the normal case in a build: Vite has already
        // moved the entry chunk into the head by the time this hook runs.
        // A function replacer, so "$" sequences in the markup stay literal.
        const slotContent = [pageOtherContent, ...additionalScripts].filter(Boolean).join('\n    ');
        mergedBody = mergedBody.replace(/\{\{ADDITIONAL_SCRIPTS\}\}/g, () => slotContent);

        // Extract and replace {{MAIN_CONTENT}} placeholder with only the inner content (not the main tag itself)
        const pageMainMatch = pageBodyContent.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
        if (pageMainMatch) {
          mergedBody = mergedBody.replace(/\{\{MAIN_CONTENT\}\}/g, () => pageMainMatch[1]);
        }

        // Extract and replace {{NAV_LINKS}} placeholder in header
        const pageNavMatch = pageBodyContent.match(
          /<ul[^>]*class=["']nav-links["'][^>]*>([\s\S]*?)<\/ul>/i
        );
        if (pageNavMatch) {
          mergedBody = mergedBody.replace(/\{\{NAV_LINKS\}\}/g, () => pageNavMatch[1]);
        } else {
          // Replace with empty string if no nav links found
          mergedBody = mergedBody.replace(/\{\{NAV_LINKS\}\}/g, '');
        }

        // Reconstruct the HTML with merged content
        const htmlMatch = html.match(/<!doctype html>/i);
        const htmlTagMatch = html.match(/<html[^>]*>/i);
        const htmlTag = htmlTagMatch ? htmlTagMatch[0] : '<html lang="en">';
        const htmlCloseTag = html.match(/<\/html>/i) ? '</html>' : '';

        return `${htmlMatch ? htmlMatch[0] : ''}\n${htmlTag}\n  <head>\n${mergedHead}\n  </head>\n  <body>\n${mergedBody}\n  </body>\n${htmlCloseTag}`;
      } catch (error) {
        console.error('Error merging layout:', error);
        return html;
      }
    },
  };
}

/**
 * Remove blocks marked `data-dev-only` from the layout head. They exist for the
 * dev server, where Vite injects the stylesheet from JavaScript and the page
 * would otherwise flash unstyled; a build links the stylesheet in the head, so
 * shipping them would only hide the page until the scripts had run (and leave
 * it blank for anyone without JavaScript).
 */
function stripDevOnlyBlocks(headContent) {
  return headContent.replace(
    /<(style|script)\b[^>]*\sdata-dev-only\b[^>]*>[\s\S]*?<\/\1>\s*/gi,
    ''
  );
}

/**
 * Merge head tags from layout and page
 * Page tags override layout tags when they have the same key (meta name, property, etc.)
 */
function mergeHeadTags(layoutHead, pageHead) {
  // Split both into individual tags
  const layoutTags = extractTags(layoutHead);
  const pageTags = extractTags(pageHead);

  // Create a map to store merged tags by key
  // Add layout tags first
  const mergedTagMap = new Map();

  // First, add all layout tags
  layoutTags.forEach((layoutTag) => {
    const key = getTagKey(layoutTag);
    if (key) {
      mergedTagMap.set(key, layoutTag);
    }
  });

  // Then, add page tags (this will override layout tags with the same key)
  pageTags.forEach((pageTag) => {
    const key = getTagKey(pageTag);
    if (key) {
      mergedTagMap.set(key, pageTag); // Overrides layout tag if same key
    }
  });

  // Convert map to array (page tags have overridden layout tags at this point)
  const merged = Array.from(mergedTagMap.values());

  // Add any tags without keys (unkeyed tags) - add page tags first, then layout
  pageTags.forEach((pageTag) => {
    const key = getTagKey(pageTag);
    if (!key && !merged.includes(pageTag)) {
      merged.push(pageTag);
    }
  });

  layoutTags.forEach((layoutTag) => {
    const key = getTagKey(layoutTag);
    if (!key && !merged.includes(layoutTag)) {
      merged.push(layoutTag);
    }
  });

  // Sort tags: title first, then meta, then links, then scripts, then others
  return sortHeadTags(merged).join('\n    ');
}

/**
 * Extract individual tags from head content
 */
function extractTags(headContent) {
  const tags = [];

  // Strip HTML comments up front. They aren't carried into the merged head, and
  // a comment containing tag-like prose (e.g. an example "<link>" or the word
  // "<noscript>" in an explanatory note) would otherwise be matched by the tag
  // patterns below — corrupting extraction and, in the noscript case, spawning a
  // bogus block that swallows real markup. The layout head is comment-heavy and
  // those comments sit right next to the async/noscript tags, so this matters.
  const withoutComments = headContent.replace(/<!--[\s\S]*?-->/g, '');

  // Pull <noscript> blocks out first and strip them from the working copy.
  // Their inner <link>/<meta> fallbacks must NOT be extracted as standalone
  // tags: doing so duplicates them and lets a plain fallback collide with —
  // and overwrite — its async primary (they share the rel+href key). That
  // silently strips `media="print" onload="this.media='all'"`, turning the
  // non-blocking font loads back into render-blocking ones.
  const noscriptPattern = /<noscript[^>]*>[\s\S]*?<\/noscript>/gi;
  const noscriptMatches = withoutComments.match(noscriptPattern) || [];
  tags.push(...noscriptMatches);
  const withoutNoscript = withoutComments.replace(noscriptPattern, '');

  // Match the remaining tag types outside of any <noscript>
  const tagPatterns = [
    /<title[^>]*>[\s\S]*?<\/title>/gi,
    /<meta[^>]*\/?>/gi,
    /<link[^>]*\/?>/gi,
    /<style[^>]*>[\s\S]*?<\/style>/gi,
    /<script[^>]*>[\s\S]*?<\/script>/gi,
  ];

  tagPatterns.forEach((pattern) => {
    const matches = withoutNoscript.match(pattern);
    if (matches) {
      tags.push(...matches);
    }
  });

  return tags;
}

/**
 * Get a unique key for a tag to identify duplicates
 */
function getTagKey(tag) {
  // Extract tag name
  const tagNameMatch = tag.match(/<(\w+)/i);
  if (!tagNameMatch) return null;

  const tagName = tagNameMatch[1].toLowerCase();

  // For specific tags, use attributes as key
  if (tagName === 'meta') {
    const nameMatch = tag.match(/name=["']([^"']+)["']/i);
    const propertyMatch = tag.match(/property=["']([^"']+)["']/i);
    const httpEquivMatch = tag.match(/http-equiv=["']([^"']+)["']/i);

    if (nameMatch) return `meta:name:${nameMatch[1]}`;
    if (propertyMatch) return `meta:property:${propertyMatch[1]}`;
    if (httpEquivMatch) return `meta:http-equiv:${httpEquivMatch[1]}`;
    return null;
  }

  if (tagName === 'link') {
    const relMatch = tag.match(/rel=["']([^"']+)["']/i);
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    const hreflangMatch = tag.match(/hreflang=["']([^"']+)["']/i);
    // Alternate links (hreflang) often share the same rel+href, so key them by
    // their hreflang value to keep each language/region variant distinct.
    if (relMatch && hreflangMatch) return `link:rel:${relMatch[1]}:hreflang:${hreflangMatch[1]}`;
    if (relMatch && hrefMatch) return `link:rel:${relMatch[1]}:href:${hrefMatch[1]}`;
    if (relMatch) return `link:rel:${relMatch[1]}`;
    return null;
  }

  if (tagName === 'title') return 'title';
  if (tagName === 'style') {
    // A dev-only block is its own slot, so it never displaces (or is displaced
    // by) the critical inline <style> that every page keeps.
    if (/\sdata-dev-only\b/i.test(tag)) return 'style:dev-only';
    return 'style:inline';
  }
  // Keep every <noscript> fallback distinct — collapsing them under one key
  // would drop all but the last (e.g. lose the font fallbacks, keep only FA).
  if (tagName === 'noscript') return null;

  return `tag:${tagName}`;
}

/**
 * Sort head tags in a logical order
 */
function sortHeadTags(tags) {
  // Classify by the LEADING element only. Substring matching would misclassify
  // a <noscript> wrapper (which contains an inner <link>/<meta>) as both a link
  // AND a noscript tag, pushing it into two buckets and duplicating it.
  const leadTag = (tag) => {
    const match = tag.trimStart().match(/^<\s*([a-z0-9]+)/i);
    return match ? match[1].toLowerCase() : '';
  };
  const isType = (tag, name) => leadTag(tag) === name;

  const sorted = [];

  // Title first
  const title = tags.find((tag) => isType(tag, 'title'));
  if (title) sorted.push(title);

  // charset meta next
  const charset = tags.find((tag) => isType(tag, 'meta') && /charset/i.test(tag));
  if (charset) sorted.push(charset);

  // Remaining meta, then links, styles, and finally script/noscript
  sorted.push(...tags.filter((tag) => isType(tag, 'meta') && !/charset/i.test(tag)));
  sorted.push(...tags.filter((tag) => isType(tag, 'link')));
  sorted.push(...tags.filter((tag) => isType(tag, 'style')));
  sorted.push(...tags.filter((tag) => isType(tag, 'script') || isType(tag, 'noscript')));

  // Anything left over (unknown tag types), preserving order and de-duping
  tags.forEach((tag) => {
    if (!sorted.includes(tag)) {
      sorted.push(tag);
    }
  });

  return sorted;
}
