import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { AudioEngine } from './AudioEngine';
import { MockAudioContext, createAudioFile } from '../test/setup';

describe('AudioEngine', () => {
  let engine: AudioEngine;
  let context: MockAudioContext;
  let mockCallbacks: {
    onTimeUpdate: Mock<(currentTime: number) => void>;
    onPlayStateChange: Mock<(isPlaying: boolean) => void>;
    onError: Mock<(error: Error) => void>;
  };

  // Gain node 0 is the master gain; stem gains follow in load order
  const masterGain = () => context.gains[0].gain;
  const stemGain = (index: number) => context.gains[index + 1].gain;
  // The sources that the last start created, one per stem that still has audio to play
  const lastSources = (count: number) => context.sources.slice(-count);

  const load = (id: string, duration: number) =>
    engine.loadStem(id, createAudioFile(`${id}.mp3`, duration));

  beforeEach(() => {
    mockCallbacks = {
      onTimeUpdate: vi.fn<(currentTime: number) => void>(),
      onPlayStateChange: vi.fn<(isPlaying: boolean) => void>(),
      onError: vi.fn<(error: Error) => void>(),
    };
    engine = new AudioEngine(mockCallbacks);
    context = MockAudioContext.instances[MockAudioContext.instances.length - 1];
  });

  afterEach(() => {
    engine.destroy();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should initialize with default values', () => {
      expect(engine.getIsPlaying()).toBe(false);
      expect(engine.getCurrentTime()).toBe(0);
      expect(engine.getDuration()).toBe(0);
      expect(engine.getStems()).toHaveLength(0);
    });

    it('should connect the master gain at the default volume', () => {
      expect(masterGain().value).toBe(0.8);
      expect(context.gains[0].connect).toHaveBeenCalledWith(context.destination);
    });

    it('should ask for the playback audio session before the context exists', () => {
      const before = MockAudioContext.instances.length;
      let type = 'auto';
      let contextsWhenSet = -1;
      const audioSession = {
        get type() {
          return type;
        },
        set type(value: string) {
          type = value;
          contextsWhenSet = MockAudioContext.instances.length;
        },
      };
      Object.defineProperty(navigator, 'audioSession', { value: audioSession, configurable: true });
      try {
        const withSession = new AudioEngine();

        expect(audioSession.type).toBe('playback');
        // No new context existed yet when the type was set
        expect(contextsWhenSet).toBe(before);
        expect(MockAudioContext.instances).toHaveLength(before + 1);
        withSession.destroy();
      } finally {
        delete (navigator as { audioSession?: unknown }).audioSession;
      }
    });

    it('should report an error when the browser has no Web Audio API', async () => {
      vi.stubGlobal('AudioContext', undefined);
      vi.stubGlobal('webkitAudioContext', undefined);
      try {
        const onError = vi.fn();
        const bare = new AudioEngine({ onError });

        expect(onError).toHaveBeenCalledTimes(1);
        await expect(bare.loadStem('a', createAudioFile('a.mp3', 10))).rejects.toThrow('Failed to load audio: a.mp3');
        await bare.play();
        expect(bare.getIsPlaying()).toBe(false);
      } finally {
        vi.stubGlobal('AudioContext', MockAudioContext);
        vi.stubGlobal('webkitAudioContext', MockAudioContext);
      }
    });
  });

  describe('loadStem', () => {
    it('should decode a file to a stem', async () => {
      const stem = await engine.loadStem('stem-1', createAudioFile('test-bass.mp3', 180));

      expect(stem).toMatchObject({
        id: 'stem-1',
        name: 'test-bass',
        loaded: true,
        duration: 180,
        muted: false,
        volume: 100,
        solo: false,
      });
      expect(engine.getStem('stem-1')).toBe(stem);
    });

    it('should use the longest stem as the duration', async () => {
      await load('short', 60);
      await load('long', 100);

      expect(engine.getDuration()).toBe(100);
      expect(engine.getStems()).toHaveLength(2);
    });

    it('should reject a file that cannot be decoded and keep no stem for it', async () => {
      const bad = new File(['not audio'], 'bad.mp3', { type: 'audio/mpeg' });

      await expect(engine.loadStem('bad', bad)).rejects.toThrow('Failed to load audio: bad.mp3');

      expect(engine.getStem('bad')).toBeUndefined();
      expect(engine.getDuration()).toBe(0);
      // The rejected promise is the one report of the failure
      expect(mockCallbacks.onError).not.toHaveBeenCalled();
    });

    it('should decode with a context that has only the callback form', async () => {
      const decode = vi.spyOn(context, 'decodeAudioData').mockImplementation(
        ((_data: ArrayBuffer, onSuccess?: (buffer: { duration: number }) => void) => {
          onSuccess?.({ duration: 42 });
          return undefined;
        }) as unknown as typeof context.decodeAudioData
      );

      const stem = await load('old-safari', 10);

      expect(stem.duration).toBe(42);
      decode.mockRestore();
    });

    it('should reject a load that finishes after destroy', async () => {
      const loading = load('late', 10);
      engine.destroy();

      await expect(loading).rejects.toThrow('Failed to load audio: late.mp3');
      expect(engine.getStems()).toHaveLength(0);
    });
  });

  describe('play', () => {
    it('should start all stems at the same context time', async () => {
      await load('a', 100);
      await load('b', 100);
      context.currentTime = 2;

      await engine.play();

      const [first, second] = lastSources(2);
      expect(first.start).toHaveBeenCalledWith(2.05, 0);
      expect(second.start).toHaveBeenCalledWith(2.05, 0);
      expect(engine.getIsPlaying()).toBe(true);
      expect(mockCallbacks.onPlayStateChange).toHaveBeenLastCalledWith(true);
    });

    it('should resume a suspended context first', async () => {
      await load('a', 100);
      context.state = 'suspended';

      await engine.play();

      expect(context.resume).toHaveBeenCalledTimes(1);
      expect(engine.getIsPlaying()).toBe(true);
    });

    it('should do nothing without stems or when already playing', async () => {
      await engine.play();
      expect(engine.getIsPlaying()).toBe(false);

      await load('a', 100);
      await engine.play();
      await engine.play();
      expect(context.sources).toHaveLength(1);
    });

    it('should follow the context clock and report the time on each tick', async () => {
      await load('a', 100);
      vi.useFakeTimers();
      await engine.play();

      context.currentTime = 10.05;
      expect(engine.getCurrentTime()).toBeCloseTo(10);

      vi.advanceTimersByTime(100);
      expect(mockCallbacks.onTimeUpdate.mock.lastCall?.[0]).toBeCloseTo(10);
    });

    it('should hold the start position until the scheduled start time', async () => {
      await load('a', 100);
      engine.seek(30);
      await engine.play();

      // The sources start 50 ms after play(); the clock has not reached that yet
      context.currentTime = 0.02;
      expect(engine.getCurrentTime()).toBe(30);
    });
  });

  describe('pause', () => {
    it('should stop the sources and keep the position', async () => {
      await load('a', 100);
      await engine.play();
      const [source] = lastSources(1);
      context.currentTime = 12.05;

      engine.pause();

      expect(source.stop).toHaveBeenCalledTimes(1);
      expect(source.disconnect).toHaveBeenCalledTimes(1);
      expect(engine.getIsPlaying()).toBe(false);
      expect(engine.getCurrentTime()).toBeCloseTo(12);
      expect(mockCallbacks.onPlayStateChange).toHaveBeenLastCalledWith(false);

      // Later clock time does not move a paused position
      context.currentTime = 50;
      expect(engine.getCurrentTime()).toBeCloseTo(12);
    });

    it('should continue from the paused position on the next play', async () => {
      await load('a', 100);
      await engine.play();
      context.currentTime = 12.05;
      engine.pause();
      context.currentTime = 20;

      await engine.play();

      const [source] = lastSources(1);
      expect(source.start.mock.lastCall?.[0]).toBeCloseTo(20.05);
      expect(source.start.mock.lastCall?.[1]).toBeCloseTo(12);
    });

    it('should not report a state change when nothing was playing', () => {
      engine.pause();
      expect(mockCallbacks.onPlayStateChange).not.toHaveBeenCalled();
    });
  });

  describe('seek', () => {
    it('should clamp the position to the song', async () => {
      await load('a', 100);

      engine.seek(-10);
      expect(engine.getCurrentTime()).toBe(0);

      engine.seek(500);
      expect(engine.getCurrentTime()).toBe(100);
    });

    it('should report the new time while paused, without starting audio', async () => {
      await load('a', 100);

      engine.seek(42);

      expect(mockCallbacks.onTimeUpdate).toHaveBeenLastCalledWith(42);
      expect(context.sources).toHaveLength(0);
    });

    it('should replace the running sources at the new position', async () => {
      await load('a', 100);
      await load('b', 100);
      await engine.play();
      const old = lastSources(2);
      context.currentTime = 5;

      engine.seek(40);

      for (const source of old) {
        expect(source.stop).toHaveBeenCalledTimes(1);
      }
      const [first, second] = lastSources(2);
      expect(first.start).toHaveBeenCalledWith(5.05, 40);
      expect(second.start).toHaveBeenCalledWith(5.05, 40);
      expect(engine.getIsPlaying()).toBe(true);
      expect(engine.getCurrentTime()).toBe(40);
    });

    it('should return to the start on stop', async () => {
      await load('a', 100);
      await engine.play();
      context.currentTime = 30;

      engine.stop();

      expect(engine.getIsPlaying()).toBe(false);
      expect(engine.getCurrentTime()).toBe(0);
    });
  });

  describe('stems of different length', () => {
    it('should keep playing after the shorter stem ends, until the longest ends', async () => {
      await load('short', 20);
      await load('long', 30);
      vi.useFakeTimers();
      await engine.play();

      context.currentTime = 25.05;
      vi.advanceTimersByTime(100);
      expect(engine.getIsPlaying()).toBe(true);
      expect(engine.getCurrentTime()).toBeCloseTo(25);

      context.currentTime = 31;
      vi.advanceTimersByTime(100);
      expect(engine.getIsPlaying()).toBe(false);
      expect(engine.getCurrentTime()).toBe(30);
      expect(mockCallbacks.onTimeUpdate).toHaveBeenLastCalledWith(30);
      expect(mockCallbacks.onPlayStateChange).toHaveBeenLastCalledWith(false);
    });

    it('should start only the stems that still have audio after a seek past a shorter stem', async () => {
      await load('short', 20);
      await load('long', 30);
      await engine.play();
      const before = context.sources.length;

      engine.seek(25);

      expect(context.sources.length - before).toBe(1);
      expect(lastSources(1)[0].start).toHaveBeenCalledWith(0.05, 25);
      expect(engine.getCurrentTime()).toBe(25);
    });

    it('should start the shorter stem again after a seek back into its range', async () => {
      await load('short', 20);
      await load('long', 30);
      await engine.play();
      engine.seek(25);
      const before = context.sources.length;

      engine.seek(10);

      expect(context.sources.length - before).toBe(2);
    });

    it('should start from the beginning when play is pressed at the end', async () => {
      await load('a', 100);
      engine.seek(100);

      await engine.play();

      expect(lastSources(1)[0].start).toHaveBeenCalledWith(0.05, 0);
      expect(engine.getCurrentTime()).toBe(0);
    });
  });

  describe('play and pause race', () => {
    it('should not start when pause runs while the context resumes', async () => {
      await load('a', 100);
      context.state = 'suspended';
      let finishResume: () => void = () => {};
      context.resume.mockImplementation(() => new Promise<void>(resolve => { finishResume = resolve; }));

      const playing = engine.play();
      engine.pause();
      finishResume();
      await playing;

      expect(engine.getIsPlaying()).toBe(false);
      expect(context.sources).toHaveLength(0);
      expect(mockCallbacks.onError).not.toHaveBeenCalled();
    });

    it('should report an error and stay paused when the context cannot resume', async () => {
      await load('a', 100);
      context.state = 'suspended';
      context.resume.mockRejectedValue(new Error('NotAllowedError'));

      await engine.play();

      expect(engine.getIsPlaying()).toBe(false);
      expect(mockCallbacks.onError).toHaveBeenCalledTimes(1);
      expect(mockCallbacks.onError.mock.calls[0][0].message).toBe('NotAllowedError');
    });
  });

  describe('context stopped by the system', () => {
    it('should pause at the current position when the context stops running', async () => {
      await load('a', 100);
      await engine.play();
      context.currentTime = 8.05;

      context.state = 'interrupted';
      context.onstatechange?.();

      expect(engine.getIsPlaying()).toBe(false);
      expect(engine.getCurrentTime()).toBeCloseTo(8);
      expect(mockCallbacks.onPlayStateChange).toHaveBeenLastCalledWith(false);
    });

    it('should resume the context and continue on the next play', async () => {
      await load('a', 100);
      await engine.play();
      context.currentTime = 8.05;
      context.state = 'interrupted';
      context.onstatechange?.();

      await engine.play();

      expect(context.resume).toHaveBeenCalledTimes(1);
      expect(engine.getIsPlaying()).toBe(true);
      expect(lastSources(1)[0].start.mock.lastCall?.[1]).toBeCloseTo(8);
    });
  });

  describe('volume', () => {
    it('should set a stem gain from its volume', async () => {
      await load('a', 100);

      engine.setStemVolume('a', 75);

      expect(engine.getStem('a')?.volume).toBe(75);
      expect(stemGain(0).value).toBe(0.75);
    });

    it('should clamp a stem volume to 0..100', async () => {
      await load('a', 100);

      engine.setStemVolume('a', 150);
      expect(engine.getStem('a')?.volume).toBe(100);

      engine.setStemVolume('a', -5);
      expect(engine.getStem('a')?.volume).toBe(0);
    });

    it('should set the master gain without changing the stem gains', async () => {
      await load('a', 100);

      engine.setMasterVolume(50);

      expect(masterGain().value).toBe(0.5);
      expect(stemGain(0).value).toBe(1);
    });
  });

  describe('mute and solo', () => {
    it('should silence a muted stem and restore its volume on unmute', async () => {
      await load('a', 100);
      engine.setStemVolume('a', 60);

      engine.setStemMuted('a', true);
      expect(engine.getStem('a')?.muted).toBe(true);
      expect(stemGain(0).value).toBe(0);

      // A volume change on a muted stem stays silent
      engine.setStemVolume('a', 40);
      expect(stemGain(0).value).toBe(0);

      engine.setStemMuted('a', false);
      expect(stemGain(0).value).toBe(0.4);
    });

    it('should silence all other stems while one is soloed', async () => {
      await load('a', 100);
      await load('b', 100);

      engine.setStemSolo('a', true);
      expect(engine.getStem('a')?.solo).toBe(true);
      expect(stemGain(0).value).toBe(1);
      expect(stemGain(1).value).toBe(0);

      engine.setStemSolo('a', false);
      expect(engine.getStem('a')?.solo).toBe(false);
      expect(stemGain(1).value).toBe(1);
    });

    it('should move the solo when another stem is soloed', async () => {
      await load('a', 100);
      await load('b', 100);

      engine.setStemSolo('a', true);
      engine.setStemSolo('b', true);

      expect(engine.getStem('a')?.solo).toBe(false);
      expect(engine.getStem('b')?.solo).toBe(true);
      expect(stemGain(0).value).toBe(0);
      expect(stemGain(1).value).toBe(1);
    });

    it('should unmute a muted stem when it is soloed', async () => {
      await load('a', 100);
      await load('b', 100);

      engine.setStemMuted('a', true);
      engine.setStemSolo('a', true);

      expect(engine.getStem('a')).toMatchObject({ muted: false, solo: true });
      expect(stemGain(0).value).toBe(1);
      expect(stemGain(1).value).toBe(0);
    });

    it('should clear solo when the soloed stem is muted', async () => {
      await load('a', 100);
      await load('b', 100);

      engine.setStemSolo('a', true);
      engine.setStemMuted('a', true);

      expect(engine.getStem('a')).toMatchObject({ muted: true, solo: false });
      expect(stemGain(0).value).toBe(0);
      expect(stemGain(1).value).toBe(1);
    });

    it('should keep the own mute of another stem after the solo ends', async () => {
      await load('a', 100);
      await load('b', 100);

      engine.setStemMuted('b', true);
      engine.setStemSolo('a', true);
      engine.setStemSolo('a', false);

      expect(engine.getStem('b')?.muted).toBe(true);
      expect(stemGain(1).value).toBe(0);
    });
  });

  describe('destroy', () => {
    it('should stop playback, drop the stems and close the context', async () => {
      await load('a', 100);
      await engine.play();
      const [source] = lastSources(1);

      engine.destroy();

      expect(source.stop).toHaveBeenCalledTimes(1);
      expect(engine.getStems()).toHaveLength(0);
      expect(engine.getIsPlaying()).toBe(false);
      expect(context.close).toHaveBeenCalledTimes(1);
    });
  });
});
