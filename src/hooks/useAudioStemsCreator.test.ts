import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useAudioStemsCreator from './useAudioStemsCreator';
import { createAudioFile } from '../test/setup';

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
    it.each([
      ['song-bass.mp3', 'bass'],
      ['song-drums.mp3', 'drums'],
      ['song-vocals.mp3', 'vocals'],
      ['song-piano.mp3', 'piano'],
      ['song-guitar.mp3', 'guitar'],
      ['song-synth.mp3', 'other'],
    ])('should detect the instrument of %s', async (fileName, instrument) => {
      const { result } = renderHook(() => useAudioStemsCreator());

      await act(async () => {
        await result.current.createStemsFromFiles([createAudioFile(fileName, 180)]);
      });

      expect(result.current.stems).toHaveLength(1);
      expect(result.current.stems[0].instrument).toBe(instrument);
      expect(result.current.duration).toBe(180);
      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('loading files', () => {
    it('should name the files that fail and keep the others in order', async () => {
      const onError = vi.fn();
      const onSuccess = vi.fn();
      const { result } = renderHook(() => useAudioStemsCreator({ onError, onSuccess }));

      await act(async () => {
        await result.current.createStemsFromFiles([
          createAudioFile('song-bass.mp3', 100),
          new File(['not audio'], 'broken.mp3', { type: 'audio/mpeg' }),
          createAudioFile('song-drums.mp3', 120),
        ]);
      });

      expect(result.current.stems.map(stem => stem.instrument)).toEqual(['bass', 'drums']);
      expect(result.current.duration).toBe(120);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith('Failed to load: broken.mp3');
      expect(onSuccess).toHaveBeenCalledWith('Loaded 2 stems successfully');
    });

    it('should return no stems when every file fails', async () => {
      const onError = vi.fn();
      const { result } = renderHook(() => useAudioStemsCreator({ onError }));

      let stems: unknown[] = [];
      await act(async () => {
        stems = await result.current.createStemsFromFiles([
          new File(['not audio'], 'broken.mp3', { type: 'audio/mpeg' }),
        ]);
      });

      expect(stems).toEqual([]);
      expect(result.current.stems).toEqual([]);
      expect(onError).toHaveBeenCalledWith('Failed to load: broken.mp3');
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
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const body = String(input).includes('bass') ? 'not audio' : 'duration:100';
        return new Response(body, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
      });

      const { result } = renderHook(() => useAudioStemsCreator({ onError, onSuccess }));

      await act(async () => {
        await result.current.createDemoStems();
      });

      expect(result.current.stems).toHaveLength(3);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith('Failed to load: Led Zeppelin - Ramble On - bass.mp3');
      expect(onSuccess).toHaveBeenCalledWith('Loaded demo: 3 stems');

      fetchMock.mockRestore();
    });
  });

  describe('solo and mute state', () => {
    const loadTwoStems = async () => {
      const hook = renderHook(() => useAudioStemsCreator());

      await act(async () => {
        await hook.result.current.createStemsFromFiles([
          createAudioFile('song-bass.mp3', 100),
          createAudioFile('song-drums.mp3', 100),
        ]);
      });

      return hook;
    };

    it('should keep the order of the files', async () => {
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
      await act(async () => {
        await result.current.createStemsFromFiles([createAudioFile('song-bass.mp3', 100)]);
      });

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
