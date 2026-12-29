import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { analytics } from './analytics';

describe('analytics', () => {
  const track = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    track.mockClear();
    window.BaharAnalytics = { track, trackButtonClick: vi.fn(), trackError: vi.fn() };
  });

  afterEach(() => {
    analytics.flush();
    vi.useRealTimers();
    delete window.BaharAnalytics;
  });

  it('should send one volume event for a slider drag, with the last value', () => {
    for (const volume of [80, 70, 60, 50]) {
      analytics.stemVolumeChanged('bass', volume);
    }
    expect(track).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);

    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('Stem Volume Changed', { stem_name: 'bass', volume: 50 });
  });

  it('should keep events of different stems apart', () => {
    analytics.stemVolumeChanged('bass', 40);
    analytics.stemVolumeChanged('drums', 90);
    vi.advanceTimersByTime(500);

    expect(track).toHaveBeenCalledTimes(2);
  });

  it('should send one seek event with the first start time and the last target', () => {
    analytics.seeked(10, 20, 100);
    analytics.seeked(20, 35, 100);
    analytics.seeked(35, 60, 100);
    vi.advanceTimersByTime(500);

    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('Seeked', { from_time: 10, to_time: 60, duration: 100 });
  });

  it('should send waiting events before the back event', () => {
    analytics.masterVolumeChanged(30);
    analytics.backToUpload(12);

    expect(track.mock.calls.map(call => call[0])).toEqual(['Master Volume Changed', 'Back to Upload']);
  });
});
