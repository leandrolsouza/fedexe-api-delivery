import { afterEach, expect, it, vi } from 'vitest';
import { shouldShowHighlights } from '../components/ReleaseHighlights';

afterEach(() => vi.unstubAllGlobals());

it('shows the highlights only for the target release until dismissed', () => {
  const getItem = vi.fn().mockReturnValue(null);
  vi.stubGlobal('localStorage', { getItem });
  expect(shouldShowHighlights('2.4.2')).toBe(false);
  expect(shouldShowHighlights('2.5.0')).toBe(true);
  expect(getItem).toHaveBeenCalledWith('fedexe.highlights.seen');
  getItem.mockReturnValue('2.5.0');
  expect(shouldShowHighlights('2.5.0')).toBe(false);
  expect(shouldShowHighlights('2.5.1')).toBe(false);
});

it('skips automatic highlights when local storage is unavailable', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('Unavailable');
    },
  });
  expect(shouldShowHighlights('2.5.0')).toBe(false);
});
