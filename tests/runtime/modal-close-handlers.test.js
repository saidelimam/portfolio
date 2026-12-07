import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent } from '@testing-library/dom';
import { initializeModalCloseHandlers } from '../../src/js/modals.js';

describe('Modal close handlers', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="test-modal" class="modal active">
        <div class="modal-content">
          <button class="modal-close">Close</button>
        </div>
      </div>
    `;
  });

  const modal = () => document.getElementById('test-modal');

  it('closes once per action when initialised repeatedly', () => {
    const staleCallback = vi.fn();
    const closeCallback = vi.fn();

    initializeModalCloseHandlers('test-modal', staleCallback);
    initializeModalCloseHandlers('test-modal', closeCallback);

    // Escape: only the latest callback, exactly once
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeCallback).toHaveBeenCalledTimes(1);
    expect(staleCallback).not.toHaveBeenCalled();

    // Backdrop click (the event target is the modal itself)
    fireEvent.click(modal());
    expect(closeCallback).toHaveBeenCalledTimes(2);

    // Close button
    modal().querySelector('.modal-close').click();
    expect(closeCallback).toHaveBeenCalledTimes(3);
    expect(staleCallback).not.toHaveBeenCalled();
  });

  it('does not stack listeners when the content is rebuilt on reopen', () => {
    const closeCallback = vi.fn();
    initializeModalCloseHandlers('test-modal', closeCallback);

    modal().querySelector('.modal-content').innerHTML =
      '<button class="modal-close">Close</button>';
    initializeModalCloseHandlers('test-modal', closeCallback);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeCallback).toHaveBeenCalledTimes(1);

    modal().querySelector('.modal-close').click();
    expect(closeCallback).toHaveBeenCalledTimes(2);
  });

  it('leaves an inactive modal alone when Escape is pressed elsewhere', () => {
    const closeCallback = vi.fn();
    initializeModalCloseHandlers('test-modal', closeCallback);
    modal().classList.remove('active');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeCallback).not.toHaveBeenCalled();
  });

  it('ignores a backdrop click that lands on the content', () => {
    const closeCallback = vi.fn();
    initializeModalCloseHandlers('test-modal', closeCallback);

    fireEvent.click(modal().querySelector('.modal-content'));
    expect(closeCallback).not.toHaveBeenCalled();
  });
});
