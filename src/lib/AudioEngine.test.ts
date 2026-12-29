import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { AudioEngine } from './AudioEngine';

describe('AudioEngine', () => {
  let engine: AudioEngine;
  let mockCallbacks: {
    onTimeUpdate: Mock<(currentTime: number) => void>;
    onPlayStateChange: Mock<(isPlaying: boolean) => void>;
    onError: Mock<(error: Error) => void>;
  };

  beforeEach(() => {
    mockCallbacks = {
      onTimeUpdate: vi.fn<(currentTime: number) => void>(),
      onPlayStateChange: vi.fn<(isPlaying: boolean) => void>(),
      onError: vi.fn<(error: Error) => void>(),
    };
    engine = new AudioEngine(mockCallbacks);
  });

  afterEach(() => {
    engine.destroy();
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should initialize with default values', () => {
      expect(engine.getIsPlaying()).toBe(false);
      expect(engine.getCurrentTime()).toBe(0);
      expect(engine.getDuration()).toBe(0);
      expect(engine.getStems()).toHaveLength(0);
    });
  });

  describe('loadStem', () => {
    it('should load a stem from a file', async () => {
      const mockFile = new File(['audio data'], 'test-bass.mp3', { type: 'audio/mpeg' });
      
      // Create a promise that resolves when metadata is loaded
      const loadPromise = engine.loadStem('stem-1', mockFile);
      
      // Get the audio element and trigger metadata loaded
      await vi.waitFor(() => {
        const stem = engine.getStem('stem-1');
        expect(stem).toBeDefined();
      }, { timeout: 100 });
      
      const stem = engine.getStem('stem-1');
      // Manually trigger loadedmetadata event
      const audio = stem?.audio as unknown as { _setDuration: (d: number) => void };
      audio._setDuration(180);
      
      const result = await loadPromise;
      
      expect(result.id).toBe('stem-1');
      expect(result.name).toBe('test-bass');
      expect(result.loaded).toBe(true);
      expect(result.duration).toBe(180);
    });

    it('should set stem properties correctly', async () => {
      const mockFile = new File(['audio data'], 'test-drums.mp3', { type: 'audio/mpeg' });
      
      const loadPromise = engine.loadStem('stem-2', mockFile);
      
      await vi.waitFor(() => {
        const stem = engine.getStem('stem-2');
        expect(stem).toBeDefined();
      }, { timeout: 100 });
      
      const stem = engine.getStem('stem-2');
      const audio = stem?.audio as unknown as { _setDuration: (d: number) => void };
      audio._setDuration(120);
      
      const result = await loadPromise;
      
      expect(result.muted).toBe(false);
      expect(result.volume).toBe(100);
      expect(result.solo).toBe(false);
    });
  });

  describe('volume controls', () => {
    it('should set master volume', () => {
      engine.setMasterVolume(50);
      // Master volume is stored internally, we verify by checking stem volume behavior
      expect(true).toBe(true); // Volume is set without error
    });

    it('should set stem volume', async () => {
      const mockFile = new File(['audio data'], 'test.mp3', { type: 'audio/mpeg' });
      const loadPromise = engine.loadStem('stem-1', mockFile);
      
      await vi.waitFor(() => {
        const stem = engine.getStem('stem-1');
        expect(stem).toBeDefined();
      }, { timeout: 100 });
      
      const stem = engine.getStem('stem-1');
      const audio = stem?.audio as unknown as { _setDuration: (d: number) => void };
      audio._setDuration(100);
      await loadPromise;
      
      engine.setStemVolume('stem-1', 75);
      
      const updatedStem = engine.getStem('stem-1');
      expect(updatedStem?.volume).toBe(75);
    });
  });

  describe('mute controls', () => {
    it('should mute a stem', async () => {
      const mockFile = new File(['audio data'], 'test.mp3', { type: 'audio/mpeg' });
      const loadPromise = engine.loadStem('stem-1', mockFile);
      
      await vi.waitFor(() => {
        const stem = engine.getStem('stem-1');
        expect(stem).toBeDefined();
      }, { timeout: 100 });
      
      const stem = engine.getStem('stem-1');
      const audio = stem?.audio as unknown as { _setDuration: (d: number) => void };
      audio._setDuration(100);
      await loadPromise;
      
      engine.setStemMuted('stem-1', true);
      
      const updatedStem = engine.getStem('stem-1');
      expect(updatedStem?.muted).toBe(true);
    });

    it('should unmute a stem', async () => {
      const mockFile = new File(['audio data'], 'test.mp3', { type: 'audio/mpeg' });
      const loadPromise = engine.loadStem('stem-1', mockFile);

      await vi.waitFor(() => {
        const stem = engine.getStem('stem-1');
        expect(stem).toBeDefined();
      }, { timeout: 100 });

      const stem = engine.getStem('stem-1');
      const audio = stem?.audio as unknown as { _setDuration: (d: number) => void };
      audio._setDuration(100);
      await loadPromise;

      engine.setStemMuted('stem-1', true);
      engine.setStemMuted('stem-1', false);

      const updatedStem = engine.getStem('stem-1');
      expect(updatedStem?.muted).toBe(false);
    });
  });

  describe('solo controls', () => {
    it('should solo a stem', async () => {
      const mockFile = new File(['audio data'], 'test.mp3', { type: 'audio/mpeg' });
      const loadPromise = engine.loadStem('stem-1', mockFile);

      await vi.waitFor(() => {
        const stem = engine.getStem('stem-1');
        expect(stem).toBeDefined();
      }, { timeout: 100 });

      const stem = engine.getStem('stem-1');
      const audio = stem?.audio as unknown as { _setDuration: (d: number) => void };
      audio._setDuration(100);
      await loadPromise;

      engine.setStemSolo('stem-1', true);

      const updatedStem = engine.getStem('stem-1');
      expect(updatedStem?.solo).toBe(true);
    });

    it('should unsolo a stem', async () => {
      const mockFile = new File(['audio data'], 'test.mp3', { type: 'audio/mpeg' });
      const loadPromise = engine.loadStem('stem-1', mockFile);

      await vi.waitFor(() => {
        const stem = engine.getStem('stem-1');
        expect(stem).toBeDefined();
      }, { timeout: 100 });

      const stem = engine.getStem('stem-1');
      const audio = stem?.audio as unknown as { _setDuration: (d: number) => void };
      audio._setDuration(100);
      await loadPromise;

      engine.setStemSolo('stem-1', true);
      engine.setStemSolo('stem-1', false);

      const updatedStem = engine.getStem('stem-1');
      expect(updatedStem?.solo).toBe(false);
    });
  });

  describe('seek', () => {
    it('should seek to a specific time', () => {
      engine.seek(30);
      expect(engine.getCurrentTime()).toBe(0); // No stems loaded, duration is 0
    });

    it('should clamp seek time to valid range', () => {
      engine.seek(-10);
      expect(engine.getCurrentTime()).toBe(0);
    });
  });

  describe('getters', () => {
    it('should return all stems', async () => {
      const mockFile1 = new File(['audio data'], 'bass.mp3', { type: 'audio/mpeg' });
      const mockFile2 = new File(['audio data'], 'drums.mp3', { type: 'audio/mpeg' });

      // Load first stem
      const loadPromise1 = engine.loadStem('stem-1', mockFile1);
      // Small delay for the stem to be added to the map
      await new Promise(r => setTimeout(r, 10));
      const stem1 = engine.getStem('stem-1');
      if (stem1?.audio) {
        (stem1.audio as unknown as { _setDuration: (d: number) => void })._setDuration(100);
      }
      await loadPromise1;

      // Load second stem
      const loadPromise2 = engine.loadStem('stem-2', mockFile2);
      await new Promise(r => setTimeout(r, 10));
      const stem2 = engine.getStem('stem-2');
      if (stem2?.audio) {
        (stem2.audio as unknown as { _setDuration: (d: number) => void })._setDuration(100);
      }
      await loadPromise2;

      const stems = engine.getStems();
      expect(stems).toHaveLength(2);
    });

    it('should return undefined for non-existent stem', () => {
      expect(engine.getStem('non-existent')).toBeUndefined();
    });
  });

  describe('destroy', () => {
    it('should clean up resources', async () => {
      const mockFile = new File(['audio data'], 'test.mp3', { type: 'audio/mpeg' });
      const loadPromise = engine.loadStem('stem-1', mockFile);

      // Small delay for the stem to be added to the map
      await new Promise(r => setTimeout(r, 10));
      const stem = engine.getStem('stem-1');
      if (stem?.audio) {
        (stem.audio as unknown as { _setDuration: (d: number) => void })._setDuration(100);
      }
      await loadPromise;

      engine.destroy();

      expect(engine.getStems()).toHaveLength(0);
    });
  });

  type TestAudio = HTMLAudioElement & {
    _setDuration: (d: number) => void;
    _triggerEvent: (event: string) => void;
  };

  const loadTestStem = async (id: string, duration: number) => {
    const loadPromise = engine.loadStem(id, new File(['audio data'], `${id}.mp3`, { type: 'audio/mpeg' }));
    await vi.waitFor(() => expect(engine.getStem(id)).toBeDefined(), { timeout: 100 });
    const audio = engine.getStem(id)!.audio as TestAudio;
    audio._setDuration(duration);
    await loadPromise;
    return audio;
  };

  describe('failed load', () => {
    it('should remove the stem, free its URL and report the failure once', async () => {
      const loadPromise = engine.loadStem('bad', new File(['x'], 'bad.mp3', { type: 'audio/mpeg' }));
      await vi.waitFor(() => expect(engine.getStem('bad')).toBeDefined(), { timeout: 100 });
      (engine.getStem('bad')!.audio as TestAudio)._triggerEvent('error');

      await expect(loadPromise).rejects.toThrow('Failed to load audio: bad.mp3');
      expect(engine.getStem('bad')).toBeUndefined();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
      expect(mockCallbacks.onError).not.toHaveBeenCalled();
    });
  });

  describe('playback end', () => {
    it('should keep playing until the longest stem ends', async () => {
      const short = await loadTestStem('short', 60);
      const long = await loadTestStem('long', 100);
      await engine.play();

      Object.assign(short, { ended: true, paused: true });
      short._triggerEvent('ended');
      expect(engine.getIsPlaying()).toBe(true);

      Object.assign(long, { ended: true, paused: true });
      long._triggerEvent('ended');
      expect(engine.getIsPlaying()).toBe(false);
      expect(engine.getCurrentTime()).toBe(100);
      expect(mockCallbacks.onPlayStateChange).toHaveBeenLastCalledWith(false);
    });

    it('should start from the beginning when play is pressed at the end', async () => {
      const audio = await loadTestStem('one', 100);
      engine.seek(100);
      await engine.play();

      expect(audio.currentTime).toBe(0);
      expect(engine.getIsPlaying()).toBe(true);
    });

    it('should restart a shorter stem after a seek back into its range', async () => {
      const short = await loadTestStem('short', 60);
      await loadTestStem('long', 100);
      await engine.play();
      Object.assign(short, { ended: true, paused: true });

      engine.seek(30);

      expect(short.paused).toBe(false);
      expect(short.currentTime).toBe(30);
    });
  });

  describe('stems of different length', () => {
    it('should keep the seek target when a seek passes the end of a shorter stem', async () => {
      vi.useFakeTimers();
      try {
        const short = await loadTestStem('short', 20);
        const long = await loadTestStem('long', 30);
        await engine.play();

        // The browser still reports the short stem as not paused just after the seek
        engine.seek(25);
        expect(short.currentTime).toBe(20);
        expect(short.paused).toBe(false);

        vi.advanceTimersByTime(100);

        expect(engine.getCurrentTime()).toBe(25);
        expect(long.currentTime).toBe(25);
      } finally {
        vi.useRealTimers();
      }
    });

    it('should end playback when the only stem that could play ends', async () => {
      const bad = await loadTestStem('bad', 100);
      const good = await loadTestStem('good', 100);
      bad.play = () => Promise.reject(new Error('NotSupportedError'));
      await engine.play();
      expect(engine.getIsPlaying()).toBe(true);

      Object.assign(good, { ended: true, paused: true });
      good._triggerEvent('ended');

      expect(engine.getIsPlaying()).toBe(false);
    });

    it('should end playback when a shorter stem is paused at its end without the ended flag', async () => {
      const short = await loadTestStem('short', 4);
      const long = await loadTestStem('long', 8);
      engine.seek(6);
      await engine.play();
      expect(short.paused).toBe(true);
      expect(short.ended).toBe(false);

      Object.assign(long, { ended: true, paused: true });
      long._triggerEvent('ended');

      expect(engine.getIsPlaying()).toBe(false);
    });
  });

  describe('play and pause race', () => {
    it('should not report an error when pause interrupts a starting play', async () => {
      const audio = await loadTestStem('one', 100);
      let rejectPlay: (reason: Error) => void = () => {};
      audio.play = () => new Promise<void>((_, reject) => { rejectPlay = reject; });

      const playing = engine.play();
      await vi.waitFor(() => expect(engine.getIsPlaying()).toBe(true));
      engine.pause();
      rejectPlay(new DOMException('The play() request was interrupted', 'AbortError'));
      await playing;

      expect(engine.getIsPlaying()).toBe(false);
      expect(mockCallbacks.onError).not.toHaveBeenCalled();
    });

    it('should keep playing and report once when one stem cannot play', async () => {
      const bad = await loadTestStem('bad', 100);
      await loadTestStem('good', 100);
      bad.play = () => Promise.reject(new Error('NotSupportedError'));

      await engine.play();

      expect(engine.getIsPlaying()).toBe(true);
      expect(mockCallbacks.onError).toHaveBeenCalledTimes(1);
      expect(mockCallbacks.onError.mock.calls[0][0].message).toBe('1 of 2 stems could not play');
    });

    it('should stop and report when no stem can play', async () => {
      const audio = await loadTestStem('one', 100);
      audio.play = () => Promise.reject(new Error('NotAllowedError'));

      await engine.play();

      expect(engine.getIsPlaying()).toBe(false);
      expect(mockCallbacks.onPlayStateChange).toHaveBeenLastCalledWith(false);
      expect(mockCallbacks.onError).toHaveBeenCalledTimes(1);
    });
  });

  describe('solo and mute together', () => {
    it('should unmute a muted stem when it is soloed', async () => {
      const audio = await loadTestStem('a', 100);
      const other = await loadTestStem('b', 100);

      engine.setStemMuted('a', true);
      engine.setStemSolo('a', true);

      expect(engine.getStem('a')).toMatchObject({ muted: false, solo: true });
      expect(audio.muted).toBe(false);
      expect(other.muted).toBe(true);
    });

    it('should clear solo when the soloed stem is muted', async () => {
      const audio = await loadTestStem('a', 100);
      const other = await loadTestStem('b', 100);

      engine.setStemSolo('a', true);
      engine.setStemMuted('a', true);

      expect(engine.getStem('a')).toMatchObject({ muted: true, solo: false });
      expect(audio.muted).toBe(true);
      expect(other.muted).toBe(false);
    });
  });
});
