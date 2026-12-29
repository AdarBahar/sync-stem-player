import { useEffect, useRef } from 'react';
import { isAudioFile } from '../lib/audioFiles';

/**
 * Lets a page of the same origin show the player in an iframe and load stems into it.
 * The page opens `index.html?embed`. Without `?embed` the player ignores all messages.
 *
 * Player to page:
 *   { type: 'stem-player:ready' }                    the player can take a load message
 *   { type: 'stem-player:loaded', id, count }        `count` files were decoded
 *   { type: 'stem-player:error', id, message }       the load message was refused
 *   { type: 'stem-player:state', playing }           playback started or stopped
 *   { type: 'stem-player:size', height }             the height of the content in pixels
 * Page to player:
 *   { type: 'stem-player:load', id, stems: [{ instrument, file }] }
 *   { type: 'stem-player:pause' }
 *
 * The iframe can have the sandbox "allow-scripts" without "allow-same-origin". The player
 * then has an opaque origin, but location.origin is still the origin of its URL.
 */

export const INSTRUMENTS = ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'];
const MAX_STEMS = 8;
const MAX_TOTAL_BYTES = 1024 ** 3;

export interface EmbedStem {
  instrument: string;
  file: File;
}

interface EmbedHostOptions {
  enabled: boolean;
  isPlaying: boolean;
  /** Replaces the stems. Returns the number of files that were decoded. */
  onLoad: (stems: EmbedStem[]) => Promise<number>;
  onPause: () => void;
}

export const isEmbedded = () =>
  window.parent !== window && new URLSearchParams(window.location.search).has('embed');

const post = (message: Record<string, unknown>) =>
  window.parent.postMessage(message, window.location.origin);

const ignoreDrop = (event: Event) => event.preventDefault();

/** Returns the reason to refuse the stems, or null. */
const findProblem = (stems: unknown): string | null => {
  if (!Array.isArray(stems) || stems.length === 0 || stems.length > MAX_STEMS) {
    return `Send 1 to ${MAX_STEMS} stems.`;
  }
  let total = 0;
  for (const stem of stems) {
    if (!INSTRUMENTS.includes(stem?.instrument)) return 'A stem has an unknown instrument.';
    if (!(stem.file instanceof File) || !isAudioFile(stem.file)) return 'A stem is not an audio file.';
    total += stem.file.size;
  }
  return total > MAX_TOTAL_BYTES ? 'The stems are too large.' : null;
};

const useEmbedHost = ({ enabled, isPlaying, onLoad, onPause }: EmbedHostOptions) => {
  // The listener is attached one time, so it reads the current handlers from here
  const handlers = useRef({ onLoad, onPause });
  handlers.current = { onLoad, onPause };
  const loading = useRef(false);
  const lastId = useRef<unknown>(undefined);

  useEffect(() => {
    if (!enabled) return;

    const load = async (id: unknown, stems: unknown) => {
      // StrictMode sends "ready" two times, so the page can answer two times
      if (id === lastId.current) return;
      const problem = loading.current ? 'The player is loading other stems.' : findProblem(stems);
      if (problem) {
        post({ type: 'stem-player:error', id, message: problem });
        return;
      }
      lastId.current = id;
      loading.current = true;
      try {
        const count = await handlers.current.onLoad(stems as EmbedStem[]);
        post({ type: 'stem-player:loaded', id, count });
      } finally {
        loading.current = false;
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== window.location.origin) return;
      if (event.data?.type === 'stem-player:load') void load(event.data.id, event.data.stems);
      if (event.data?.type === 'stem-player:pause') handlers.current.onPause();
    };

    window.addEventListener('message', handleMessage);
    // There is no upload page here, and the browser would open a dropped file
    window.addEventListener('dragover', ignoreDrop);
    window.addEventListener('drop', ignoreDrop);
    const observer = new ResizeObserver(() =>
      post({ type: 'stem-player:size', height: document.getElementById('root')?.offsetHeight ?? 0 })
    );
    const root = document.getElementById('root');
    if (root) observer.observe(root);
    post({ type: 'stem-player:ready' });

    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('dragover', ignoreDrop);
      window.removeEventListener('drop', ignoreDrop);
      observer.disconnect();
    };
  }, [enabled]);

  useEffect(() => {
    if (enabled) post({ type: 'stem-player:state', playing: isPlaying });
  }, [enabled, isPlaying]);
};

export default useEmbedHost;
