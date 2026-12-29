declare global {
  interface Window {
    BaharAnalytics?: {
      track: (eventName: string, properties?: Record<string, unknown>) => void;
      trackButtonClick: (buttonName: string, location?: string, properties?: Record<string, unknown>) => void;
      trackError: (errorType: string, errorMessage: string, location?: string) => void;
    };
  }
}

// A slider fires a change for every step of a drag. Events of one gesture are merged
// into one event, sent when the control has been still for this long.
const SETTLE_MS = 500;

const pending = new Map<string, {
  timer: ReturnType<typeof setTimeout>;
  event: string;
  properties: Record<string, unknown>;
}>();

const send = (key: string) => {
  const entry = pending.get(key);
  if (!entry) return;
  clearTimeout(entry.timer);
  pending.delete(key);
  analytics.track(entry.event, entry.properties);
};

/**
 * Sends one event for a burst of calls with the same key. The properties come from the
 * last call, except the names in keepFirst, which keep the value of the first call.
 */
const trackSettled = (
  key: string,
  event: string,
  properties: Record<string, unknown>,
  keepFirst: string[] = []
) => {
  const previous = pending.get(key);
  const merged = { ...properties };
  if (previous) {
    clearTimeout(previous.timer);
    for (const name of keepFirst) {
      merged[name] = previous.properties[name];
    }
  }
  pending.set(key, { timer: setTimeout(() => send(key), SETTLE_MS), event, properties: merged });
};

// Hand the waiting events to the analytics script before the page goes away.
// Whether that script still uploads them from a closing page is up to it.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => analytics.flush());
}

export const analytics = {
  /** Sends the events that still wait for their control to settle. */
  flush() {
    for (const key of Array.from(pending.keys())) {
      send(key);
    }
  },

  track(event: string, properties?: Record<string, unknown>) {
    window.BaharAnalytics?.track(event, properties);
  },

  trackButtonClick(buttonName: string, location?: string, properties?: Record<string, unknown>) {
    window.BaharAnalytics?.trackButtonClick(buttonName, location, properties);
  },

  trackError(errorType: string, errorMessage: string, location?: string) {
    window.BaharAnalytics?.trackError(errorType, errorMessage, location);
  },

  // App-specific events
  filesUploaded(count: number, totalSizeMB: number) {
    this.track('Files Uploaded', { stem_count: count, total_size_mb: totalSizeMB });
  },

  demoPlayed() {
    this.track('Demo Played');
  },

  playbackStarted(stemCount: number) {
    this.track('Playback Started', { stem_count: stemCount });
  },

  playbackPaused(currentTime: number, duration: number) {
    this.track('Playback Paused', { current_time: currentTime, duration, progress_percent: duration > 0 ? Math.round((currentTime / duration) * 100) : 0 });
  },

  stemMuted(stemName: string, muted: boolean) {
    this.track('Stem Muted', { stem_name: stemName, muted });
  },

  stemSoloed(stemName: string, soloed: boolean) {
    this.track('Stem Soloed', { stem_name: stemName, soloed });
  },

  stemVolumeChanged(stemId: string, stemName: string, volume: number) {
    // Keyed by id: two stems can have the same name
    trackSettled(`stem-volume:${stemId}`, 'Stem Volume Changed', { stem_name: stemName, volume });
  },

  masterVolumeChanged(volume: number) {
    trackSettled('master-volume', 'Master Volume Changed', { volume });
  },

  seeked(fromTime: number, toTime: number, duration: number) {
    trackSettled('seek', 'Seeked', { from_time: fromTime, to_time: toTime, duration }, ['from_time']);
  },

  backToUpload(playDuration: number) {
    this.flush();
    this.track('Back to Upload', { play_duration_seconds: playDuration });
  },
};

