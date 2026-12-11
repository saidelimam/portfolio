import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent } from '@testing-library/dom';
import { initializeVideoGallery } from '../../src/js/videography.js';

/**
 * Two video items shaped like src/components/videography-item.html output.
 */
function setupDOM() {
  document.body.innerHTML = `
    <div class="video-grid" role="list">
      <div class="video-item" role="listitem" data-video-id="abc123">
        <div class="video-cover" role="button" tabindex="0" aria-label="Play video: First film">
          <img src="/img/first.jpg" alt="Cover image for First film" />
          <div class="play-button" aria-hidden="true"></div>
        </div>
      </div>
      <div class="video-item" role="listitem" data-video-id="def456">
        <div class="video-cover" role="button" tabindex="0" aria-label="Play video: Second film">
          <img src="/img/second.jpg" alt="Cover image for Second film" />
          <div class="play-button" aria-hidden="true"></div>
        </div>
      </div>
    </div>
  `;
}

describe('Videography player', () => {
  let items;

  beforeEach(() => {
    setupDOM();
    initializeVideoGallery();
    items = document.querySelectorAll('.video-item');
  });

  it('starts the video when the cover is clicked', () => {
    fireEvent.click(items[0].querySelector('.video-cover'));

    const iframe = items[0].querySelector('iframe');
    expect(iframe).not.toBeNull();
    expect(iframe.getAttribute('src')).toContain('/embed/abc123');
    expect(iframe.title).toBe('First film');
  });

  it.each(['Enter', ' '])('starts the video from the keyboard (%j)', (key) => {
    const cover = items[1].querySelector('.video-cover');
    cover.focus();

    // This used to throw a ReferenceError, leaving keyboard users unable to play anything
    expect(() => fireEvent.keyDown(cover, { key })).not.toThrow();

    const iframe = items[1].querySelector('iframe');
    expect(iframe).not.toBeNull();
    expect(iframe.getAttribute('src')).toContain('/embed/def456');
    // Focus follows into the player instead of falling to the page body
    expect(document.activeElement).toBe(iframe);
  });

  it('stops the previous video when another one starts', () => {
    fireEvent.click(items[0].querySelector('.video-cover'));
    fireEvent.click(items[1].querySelector('.video-cover'));

    expect(items[0].querySelector('iframe')).toBeNull();
    expect(items[0].querySelector('.video-cover').style.display).toBe('');
    expect(items[1].querySelector('iframe')).not.toBeNull();
  });
});
