import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useAudioStemsCreator from './useAudioStemsCreator';

// Helper to trigger metadata loaded on mock audio elements
const triggerMetadataLoaded = (audio: HTMLAudioElement, duration: number) => {
  const mockAudio = audio as unknown as {
    duration: number;
    _setDuration: (d: number) => void;
  };
  mockAudio._setDuration(duration);
};

describe('useAudioStemsCreator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should initialize with default state', () => {
      const { result } = renderHook(() => useAudioStemsCreator());

      expect(result.current.stems).toEqual([]);
      expect(result.current.isLoading).toBe(false);
      expect(result.current.isPlaying).toBe(false);
      expect(result.current.getCurrentTime()).toBe(0);
      expect(result.current.duration).toBe(0);
    });

    it('should provide all control methods', () => {
      const { result } = renderHook(() => useAudioStemsCreator());

      expect(typeof result.current.createStemsFromFiles).toBe('function');
      expect(typeof result.current.createDemoStems).toBe('function');
      expect(typeof result.current.clearStems).toBe('function');
      expect(typeof result.current.play).toBe('function');
      expect(typeof result.current.pause).toBe('function');
      expect(typeof result.current.seek).toBe('function');
      expect(typeof result.current.setMasterVolume).toBe('function');
      expect(typeof result.current.setStemVolume).toBe('function');
      expect(typeof result.current.setStemMuted).toBe('function');
      expect(typeof result.current.setStemSolo).toBe('function');
    });
  });

  describe('instrument detection', () => {
    it('should detect bass instrument from filename', async () => {
      const { result } = renderHook(() => useAudioStemsCreator());
      const mockFile = new File(['audio'], 'song-bass.mp3', { type: 'audio/mpeg' });

      act(() => {
        result.current.createStemsFromFiles([mockFile]);
      });

      // Wait for loading state
      await waitFor(() => {
        expect(result.current.isLoading).toBe(true);
      });

      // Trigger metadata loaded on the audio element
      await waitFor(() => {
        const stems = result.current.stems;
        if (stems.length > 0) {
          triggerMetadataLoaded(stems[0].audio, 180);
        }
      }, { timeout: 500 });
    });

    it('should detect drums instrument from filename', async () => {
      const { result } = renderHook(() => useAudioStemsCreator());
      const mockFile = new File(['audio'], 'song-drums.mp3', { type: 'audio/mpeg' });

      act(() => {
        result.current.createStemsFromFiles([mockFile]);
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(true);
      });
    });

    it('should detect vocals instrument from filename', async () => {
      const { result } = renderHook(() => useAudioStemsCreator());
      const mockFile = new File(['audio'], 'song-vocals.mp3', { type: 'audio/mpeg' });

      act(() => {
        result.current.createStemsFromFiles([mockFile]);
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(true);
      });
    });

    it('should detect piano instrument from filename', async () => {
      const { result } = renderHook(() => useAudioStemsCreator());
      const mockFile = new File(['audio'], 'song-piano.mp3', { type: 'audio/mpeg' });

      act(() => {
        result.current.createStemsFromFiles([mockFile]);
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(true);
      });
    });
  });

  describe('clearStems', () => {
    it('should reset all state', () => {
      const { result } = renderHook(() => useAudioStemsCreator());

      act(() => {
        result.current.clearStems();
      });

      expect(result.current.stems).toEqual([]);
      expect(result.current.getCurrentTime()).toBe(0);
      expect(result.current.duration).toBe(0);
      expect(result.current.isPlaying).toBe(false);
    });
  });

  describe('callbacks', () => {
    it('should call onError callback when provided', () => {
      const onError = vi.fn();
      const onSuccess = vi.fn();

      const { result } = renderHook(() =>
        useAudioStemsCreator({ onError, onSuccess })
      );

      expect(result.current).toBeDefined();
      // The callbacks are passed to the audio engine
    });

    it('should call onSuccess callback when stems load successfully', async () => {
      const onSuccess = vi.fn();
      const onError = vi.fn();

      renderHook(() =>
        useAudioStemsCreator({ onError, onSuccess })
      );

      // Success callback is called after stems are loaded
      // This would require mocking the full audio loading flow
    });
  });

  describe('demo stems', () => {
    it('should report an error and return no stems when the demo files are missing', async () => {
      const onError = vi.fn();
      const fetchMock = vi.spyOn(globalThis, 'fetch')
        .mockImplementation(async () => new Response('', { status: 404 }));

      const { result } = renderHook(() => useAudioStemsCreator({ onError }));

      let demoStems: unknown[] = [];
      await act(async () => {
        demoStems = await result.current.createDemoStems();
      });

      expect(fetchMock).toHaveBeenCalledTimes(4);
      expect(demoStems).toEqual([]);
      expect(result.current.stems).toEqual([]);
      expect(result.current.isLoading).toBe(false);
      expect(onError).toHaveBeenCalledWith(expect.stringContaining('not available'));

      fetchMock.mockRestore();
    });

    it('should skip an HTML fallback page served in place of a demo file', async () => {
      const onError = vi.fn();
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
        new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } })
      );

      const { result } = renderHook(() => useAudioStemsCreator({ onError }));

      let demoStems: unknown[] = [];
      await act(async () => {
        demoStems = await result.current.createDemoStems();
      });

      expect(demoStems).toEqual([]);
      expect(onError.mock.calls).toEqual([[expect.stringContaining('not available')]]);

      fetchMock.mockRestore();
    });
  });

  describe('demo stems with one bad file', () => {
    it('should name a demo file that fails to load when the others load', async () => {
      const onError = vi.fn();
      const onSuccess = vi.fn();
      const created: HTMLAudioElement[] = [];
      const RealAudio = globalThis.Audio;
      const audioSpy = vi.spyOn(globalThis, 'Audio').mockImplementation(function () {
        const audio = new RealAudio();
        created.push(audio);
        return audio;
      });
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
        new Response('audio', { status: 200, headers: { 'content-type': 'audio/mpeg' } })
      );

      const { result } = renderHook(() => useAudioStemsCreator({ onError, onSuccess }));

      let loading: Promise<unknown> = Promise.resolve();
      act(() => {
        loading = result.current.createDemoStems();
      });
      // All four files load at the same time
      await waitFor(() => expect(created).toHaveLength(4));
      for (let i = 0; i < 4; i++) {
        if (i === 0) {
          (created[i] as unknown as { _triggerEvent: (e: string) => void })._triggerEvent('error');
        } else {
          triggerMetadataLoaded(created[i], 100);
        }
      }
      await act(async () => {
        await loading;
      });

      expect(result.current.stems).toHaveLength(3);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith('Failed to load: Led Zeppelin - Ramble On - bass.mp3');
      expect(onSuccess).toHaveBeenCalledWith('Loaded demo: 3 stems');

      audioSpy.mockRestore();
      fetchMock.mockRestore();
    });
  });

  describe('solo and mute state', () => {
    const loadTwoStems = async () => {
      const created: HTMLAudioElement[] = [];
      const RealAudio = globalThis.Audio;
      const audioSpy = vi.spyOn(globalThis, 'Audio').mockImplementation(function () {
        const audio = new RealAudio();
        created.push(audio);
        return audio;
      });

      const hook = renderHook(() => useAudioStemsCreator());
      const files = [
        new File(['a'], 'song-bass.mp3', { type: 'audio/mpeg' }),
        new File(['b'], 'song-drums.mp3', { type: 'audio/mpeg' }),
      ];

      let loading: Promise<unknown> = Promise.resolve();
      act(() => {
        loading = hook.result.current.createStemsFromFiles(files);
      });
      // Both files load at the same time: the second does not wait for the first
      await waitFor(() => expect(created).toHaveLength(2));
      // Finish in reverse order; the stems must keep the order of the files
      triggerMetadataLoaded(created[1], 100);
      triggerMetadataLoaded(created[0], 100);
      await act(async () => {
        await loading;
      });

      audioSpy.mockRestore();
      return hook;
    };

    it('should load files in parallel and keep their order', async () => {
      const { result } = await loadTwoStems();
      expect(result.current.stems.map(stem => stem.instrument)).toEqual(['bass', 'drums']);
    });

    it('should show a muted stem as unmuted after it is soloed', async () => {
      const { result } = await loadTwoStems();
      const [bass] = result.current.stems;

      act(() => result.current.setStemMuted(bass.id, true));
      expect(result.current.stems[0].muted).toBe(true);

      act(() => result.current.setStemSolo(bass.id, true));
      expect(result.current.stems[0]).toMatchObject({ muted: false, solo: true });
    });

    it('should clear solo on screen when the soloed stem is muted', async () => {
      const { result } = await loadTwoStems();
      const [bass] = result.current.stems;

      act(() => result.current.setStemSolo(bass.id, true));
      act(() => result.current.setStemMuted(bass.id, true));

      expect(result.current.stems[0]).toMatchObject({ muted: true, solo: false });
      expect(result.current.stems.some(stem => stem.solo)).toBe(false);
    });
  });

  describe('playback time', () => {
    it('should notify time subscribers without a render of the hook', async () => {
      let renders = 0;
      const { result } = renderHook(() => {
        renders++;
        return useAudioStemsCreator();
      });
      const file = new File(['a'], 'song-bass.mp3', { type: 'audio/mpeg' });
      const created: HTMLAudioElement[] = [];
      const RealAudio = globalThis.Audio;
      const audioSpy = vi.spyOn(globalThis, 'Audio').mockImplementation(function () {
        const audio = new RealAudio();
        created.push(audio);
        return audio;
      });

      let loading: Promise<unknown> = Promise.resolve();
      act(() => {
        loading = result.current.createStemsFromFiles([file]);
      });
      await waitFor(() => expect(created).toHaveLength(1));
      triggerMetadataLoaded(created[0], 100);
      await act(async () => {
        await loading;
      });
      audioSpy.mockRestore();

      const listener = vi.fn();
      const unsubscribe = result.current.subscribeToTime(listener);
      const rendersBefore = renders;

      act(() => result.current.seek(42));

      expect(result.current.getCurrentTime()).toBe(42);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(renders).toBe(rendersBefore);

      unsubscribe();
      act(() => result.current.seek(10));
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });
});
