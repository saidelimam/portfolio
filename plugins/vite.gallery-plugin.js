import { readFileSync, readdirSync, existsSync } from 'fs';
import { resolve } from 'path';
import { sanitizeURL, sanitizeHTML } from '../utils/sanitize.js';

/**
 * Read a JPEG's pixel dimensions from its SOF marker without decoding it, so
 * gallery thumbnails can carry `width`/`height` and reserve their space before
 * the lazy image arrives (no reflow taller than the viewport).
 * @param {string} filePath - Absolute path to a JPEG
 * @returns {{width: number, height: number}|null}
 */
function readJpegSize(filePath) {
  try {
    const buffer = readFileSync(filePath);
    if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;

    let offset = 2;
    while (offset + 9 <= buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }

      const marker = buffer[offset + 1];
      // SOF0–SOF15, skipping DHT (0xC4), JPG (0xC8) and DAC (0xCC)
      const isStartOfFrame =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

      if (isStartOfFrame) {
        return {
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7),
        };
      }

      offset += 2 + buffer.readUInt16BE(offset + 2);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Generic gallery plugin for photography, videography, and discography
 * Uses component templates from src/components/ and JSON data from public/api/
 */
export default function galleryPlugin() {
  return {
    name: 'inject-gallery',
    transformIndexHtml(html, context) {
      // Determine gallery type from filename
      const filename = context.filename || context.path || '';
      let galleryType = null;
      let placeholder = null;
      let dataSource = null;
      let templatePath = null;

      if (filename.includes('photography')) {
        galleryType = 'photography';
        placeholder = '{{PHOTOS}}';
        dataSource = 'directory'; // Photography reads from directory, not JSON
        templatePath = resolve(process.cwd(), 'src/components/photography-item.html');
      } else if (filename.includes('videography')) {
        galleryType = 'videography';
        placeholder = '{{VIDEOS}}';
        dataSource = resolve(process.cwd(), 'public/api/videography.json');
        templatePath = resolve(process.cwd(), 'src/components/videography-item.html');
      } else if (filename.includes('discography')) {
        galleryType = 'discography';
        placeholder = '{{ALBUMS}}';
        dataSource = resolve(process.cwd(), 'public/api/discography.json');
        templatePath = resolve(process.cwd(), 'src/components/discography-item.html');
      } else {
        // Not a gallery page, skip
        return html;
      }

      try {
        let itemsHTML = '';

        if (galleryType === 'photography') {
          // Photography: read files from directory
          const photoDir = resolve(process.cwd(), 'public/img/photography');
          if (!existsSync(photoDir)) {
            console.warn('Photography directory not found at:', photoDir);
            return html;
          }

          const files = readdirSync(photoDir)
            .filter((file) => /\.(jpg|jpeg|webp|png)$/i.test(file))
            .sort();

          if (files.length === 0) {
            console.warn('No image files found in photography directory');
            return html;
          }

          // Group files by index (e.g., "001-ld.jpg" and "001-hd.jpg" have index "001")
          const filesByIndex = {};
          files.forEach((file) => {
            const match = file.match(/^(\d+)-(ld|hd)\.(jpg|jpeg|webp|png)$/i);
            if (match) {
              const index = match[1];
              const quality = match[2].toLowerCase();
              const ext = match[3];

              if (!filesByIndex[index]) {
                filesByIndex[index] = { ld: null, hd: null, ext: ext };
              }

              if (quality === 'ld') {
                filesByIndex[index].ld = file;
              } else if (quality === 'hd') {
                filesByIndex[index].hd = file;
              }
            }
          });

          // Load template
          const template = readFileSync(templatePath, 'utf-8');

          // Stable build order (numeric by index). The gallery shuffles its
          // tiles client-side, so each visit still gets a fresh arrangement
          // without making every build produce a different page.
          const indices = Object.keys(filesByIndex).sort((a, b) => Number(a) - Number(b));

          itemsHTML = indices
            .map((index) => {
              const fileData = filesByIndex[index];
              const alt = `Photography ${index}`;

              // Determine gallery image (prefer ld, fallback to hd if ld doesn't exist)
              const galleryImage = fileData.ld || fileData.hd;

              // Determine lightbox image (prefer hd, fallback to ld if hd doesn't exist)
              const lightboxImage = fileData.hd || fileData.ld;

              if (!galleryImage) return '';

              const gallerySrc = `/img/photography/${galleryImage}`;
              const lightboxSrc = `/img/photography/${lightboxImage}`;

              // Reserve the thumbnail's aspect ratio. Non-JPEG sources (a couple
              // of WebP thumbs) simply render without explicit dimensions.
              const size = /\.jpe?g$/i.test(galleryImage)
                ? readJpegSize(resolve(photoDir, galleryImage))
                : null;
              const sizeAttrs = size ? ` width="${size.width}" height="${size.height}"` : '';

              let itemHTML = template
                .replace(/{{INDEX}}/g, index)
                .replace(/{{ALT}}/g, alt)
                .replace(/{{IMAGE_SRC}}/g, gallerySrc)
                .replace(/{{HD_IMAGE_SRC}}/g, lightboxSrc)
                .replace(/{{SIZE_ATTRS}}/g, sizeAttrs);

              // Add consistent indentation (12 spaces)
              return '            ' + itemHTML.trim().replace(/\n/g, '\n            ');
            })
            .filter(Boolean)
            .join('\n');
        } else if (galleryType === 'videography' || galleryType === 'discography') {
          // Videography or Discography: read from JSON
          if (!existsSync(dataSource)) {
            console.warn(`Gallery data file not found at: ${dataSource}`);
            return html;
          }

          const data = JSON.parse(readFileSync(dataSource, 'utf-8'));
          if (!Array.isArray(data) || data.length === 0) {
            console.warn(`No ${galleryType} data found`);
            return html;
          }

          // Load template
          const template = readFileSync(templatePath, 'utf-8');

          // Generate HTML for each item
          if (galleryType === 'videography') {
            // Group videos by type and preserve order from JSON
            const videosByType = {};
            const typeOrder = []; // Preserve order from JSON

            data.forEach((item) => {
              const type = item.type || 'other';
              if (!videosByType[type]) {
                videosByType[type] = [];
                typeOrder.push(type); // Add type to order array when first encountered
              }
              videosByType[type].push(item);
            });

            // Generate HTML for each type section
            const typeNames = {
              demoreel: 'Demo Reels',
              film: 'Films',
              dance: 'Dance',
              '3d': '3D Animation',
              specialfx: 'Special FX',
              fashion: 'Fashion',
              travel: 'Travel',
              other: 'Other',
            };

            // Use types in the order they appear in JSON
            const sortedTypes = typeOrder;

            itemsHTML = sortedTypes
              .map((type) => {
                const typeVideos = videosByType[type];
                const typeName = typeNames[type] || type.charAt(0).toUpperCase() + type.slice(1);

                // Generate HTML for videos in this type
                const videosHTML = typeVideos
                  .map((item) => {
                    // Use cover URL directly if it's a full URL, otherwise prepend the path
                    const coverSrc =
                      item.cover &&
                      (item.cover.startsWith('http://') || item.cover.startsWith('https://'))
                        ? sanitizeURL(item.cover)
                        : sanitizeURL(`/img/videography/${item.cover}`);
                    const title = sanitizeHTML(item.title);
                    const videoId = item.videoId;
                    const project = item.project || '';

                    let itemHTML = template
                      .replace(/{{VIDEO_ID}}/g, videoId)
                      .replace(/{{TITLE}}/g, title)
                      .replace(/{{COVER_SRC}}/g, coverSrc);

                    // Add data-project attribute if project exists
                    if (project) {
                      itemHTML = itemHTML.replace(
                        /<div class="video-item"/,
                        `<div class="video-item" data-project="${sanitizeHTML(project)}"`
                      );
                    }

                    // Add consistent indentation (16 spaces for nested)
                    return (
                      '                ' + itemHTML.trim().replace(/\n/g, '\n                ')
                    );
                  })
                  .join('\n');

                // Create type section with heading. The grid (not the outer
                // section) is the list, so every list item is a direct child
                // of the list instead of being nested inside plain divs.
                return `          <div class="video-type-section" data-type="${type}">
            <h2 class="video-type-heading" data-reveal>${typeName}</h2>
            <div class="video-grid" role="list" aria-label="${typeName}" data-reveal-group>
${videosHTML}
            </div>
          </div>`;
              })
              .join('\n\n');
          } else if (galleryType === 'discography') {
            // For discography, keep the original flat structure
            itemsHTML = data
              .map((item) => {
                const title = sanitizeHTML(item.title);
                const date = item.date || '';
                const embed = item.embed || '';

                // The data stores `MM/YYYY`, but `<time datetime>` needs a
                // machine-readable `YYYY-MM`; the visible text keeps its format.
                const machineDate = /^(\d{2})\/(\d{4})$/.test(date)
                  ? `${date.slice(3)}-${date.slice(0, 2)}`
                  : date;

                // Build date HTML if date exists
                const dateHTML = date
                  ? `<time class="album-date" datetime="${machineDate}">${date}</time>`
                  : '';

                // Third-party iframes need an accessible name of their own; the
                // wrapping group label alone does not name them.
                const titledEmbed = embed.replace(
                  /<iframe\b(?![^>]*\btitle=)/i,
                  `<iframe title="Music player for ${title}"`
                );

                // Build embed HTML if embed exists
                const embedHTML = embed
                  ? `<div class="album-embed" role="group" aria-label="Music player for ${title}">
                <div class="iframe-loading">
                  <div class="loading-spinner"></div>
                </div>
                ${titledEmbed}
              </div>`
                  : '';

                let itemHTML = template
                  .replace(/{{TITLE}}/g, title)
                  .replace(/{{DATE_HTML}}/g, dateHTML)
                  .replace(/{{EMBED_HTML}}/g, embedHTML);

                // Add consistent indentation (12 spaces)
                return '            ' + itemHTML.trim().replace(/\n/g, '\n            ');
              })
              .join('\n');
          }
        }

        // Replace placeholder in HTML
        return html.replace(new RegExp(placeholder, 'g'), itemsHTML);
      } catch (error) {
        console.error(`Error in ${galleryType} gallery plugin:`, error);
        return html;
      }
    },
  };
}
