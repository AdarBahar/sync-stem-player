import { useState, useCallback, useRef, useEffect } from 'react';
import { AudioEngine, StemData } from '../lib/AudioEngine';

export interface Stem {
  id: string;
  name: string;
  instrument: string;
  file: File | string;
  volume: number;
  muted: boolean;
  solo: boolean;
  color: string;
  icon: string;
}

interface UseAudioStemsCreatorOptions {
  onError?: (message: string) => void;
  onSuccess?: (message: string) => void;
}

const DEMO_FILE_PATHS = [
  'examples/demo-stems/Led Zeppelin - Ramble On - bass.mp3',
  'examples/demo-stems/Led Zeppelin - Ramble On - drums.mp3',
  'examples/demo-stems/Led Zeppelin - Ramble On - other.mp3',
  'examples/demo-stems/Led Zeppelin - Ramble On - vocals.mp3'
];

const demoFileName = (path: string, index: number) =>
  path.split('/').pop() || `demo-${index}.mp3`;

const useAudioStemsCreator = (options: UseAudioStemsCreatorOptions = {}) => {
  const { onError, onSuccess } = options;
  const [stems, setStems] = useState<Stem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  // The playback time changes ten times a second. It is kept outside React state, so only
  // the components that subscribe to it (the seek bar) render on each tick.
  const currentTimeRef = useRef(0);
  const timeListenersRef = useRef(new Set<() => void>());

  const setCurrentTime = useCallback((time: number) => {
    if (currentTimeRef.current === time) return;
    currentTimeRef.current = time;
    timeListenersRef.current.forEach(listener => listener());
  }, []);

  const getCurrentTime = useCallback(() => currentTimeRef.current, []);

  const subscribeToTime = useCallback((listener: () => void) => {
    timeListenersRef.current.add(listener);
    return () => {
      timeListenersRef.current.delete(listener);
    };
  }, []);
  const [duration, setDuration] = useState(0);
  const audioEngineRef = useRef<AudioEngine | null>(null);
  const onErrorRef = useRef(onError);

  // Keep refs updated
  onErrorRef.current = onError;

  // Cleanup on unmount only - don't create engine on mount
  useEffect(() => {
    return () => {
      audioEngineRef.current?.destroy();
    };
  }, []);

  // Lazy initialization of audio engine (called on user gesture)
  const getOrCreateAudioEngine = useCallback(() => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new AudioEngine({
        onTimeUpdate: (time) => setCurrentTime(time),
        onPlayStateChange: (playing) => setIsPlaying(playing),
        onError: (error) => {
          onErrorRef.current?.(error.message || 'Audio engine error');
        }
      });
    }
    return audioEngineRef.current;
  }, [setCurrentTime]);

  const getInstrumentFromFileName = (fileName: string): { instrument: string; color: string; icon: string } => {
    const name = fileName.toLowerCase();

    if (name.includes('bass')) {
      return { instrument: 'bass', color: 'green', icon: 'bass' };
    } else if (name.includes('drum')) {
      return { instrument: 'drums', color: 'blue', icon: 'drums' };
    } else if (name.includes('vocal') || name.includes('voice')) {
      return { instrument: 'vocals', color: 'purple', icon: 'vocals' };
    } else if (name.includes('piano') || name.includes('keys') || name.includes('keyboard')) {
      return { instrument: 'piano', color: 'pink', icon: 'piano' };
    } else if (name.includes('guitar') || name.includes('gtr')) {
      return { instrument: 'guitar', color: 'amber', icon: 'other' };
    } else {
      return { instrument: 'other', color: 'orange', icon: 'other' };
    }
  };

  const convertStemDataToStem = useCallback((stemData: StemData, knownInstrument?: string): Stem => {
    // A song title such as "All About That Bass" misleads the guess from the file name
    const { instrument, color, icon } = getInstrumentFromFileName(knownInstrument ?? stemData.name);
    return {
      id: stemData.id,
      name: stemData.name,
      instrument,
      file: stemData.file,
      volume: stemData.volume,
      muted: stemData.muted,
      solo: stemData.solo,
      color,
      icon
    };
  }, []);

  /** `instruments` has the instrument of each file. Without it, the file name decides. */
  const createStemsFromFiles = useCallback(async (files: File[], instruments: string[] = []) => {
    const engine = getOrCreateAudioEngine();
    setIsLoading(true);

    try {
      // Load all files at the same time; the results keep the order of the files
      const results = await Promise.allSettled(
        files.map(file => engine.loadStem(`${Date.now()}-${Math.random()}`, file))
      );

      const newStems: Stem[] = [];
      const failedFiles: string[] = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          newStems.push(convertStemDataToStem(result.value, instruments[index]));
        } else {
          failedFiles.push(files[index].name);
        }
      });

      if (failedFiles.length > 0) {
        onError?.(`Failed to load: ${failedFiles.join(', ')}`);
      }

      if (newStems.length > 0) {
        setStems(newStems);
        setDuration(engine.getDuration());
        onSuccess?.(`Loaded ${newStems.length} stem${newStems.length > 1 ? 's' : ''} successfully`);
      }

      setIsLoading(false);
      return newStems;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load audio files';
      onError?.(message);
      setIsLoading(false);
      return [];
    }
  }, [convertStemDataToStem, getOrCreateAudioEngine, onError, onSuccess]);

  const createDemoStems = useCallback(async () => {
    const engine = getOrCreateAudioEngine();
    setIsLoading(true);

    try {
      // Request and load all demo files at the same time.
      // 'missing' is an absent optional file; a rejected promise is a file that failed to load.
      const results = await Promise.allSettled(
        DEMO_FILE_PATHS.map(async (path, i) => {
          const response = await fetch(path);
          const contentType = response.headers.get('content-type') ?? '';
          // A server with an SPA fallback answers 200 with index.html for a missing file
          if (!response.ok || contentType.includes('text/html')) return 'missing' as const;

          const blob = await response.blob();
          const file = new File([blob], demoFileName(path, i), { type: 'audio/mpeg' });
          return engine.loadStem(`demo-${i}`, file);
        })
      );

      const newStems: Stem[] = [];
      const failedFiles: string[] = [];
      results.forEach((result, i) => {
        if (result.status === 'rejected') {
          failedFiles.push(demoFileName(DEMO_FILE_PATHS[i], i));
        } else if (result.value !== 'missing') {
          newStems.push(convertStemDataToStem(result.value));
        }
      });

      if (newStems.length > 0) {
        if (failedFiles.length > 0) {
          onError?.(`Failed to load: ${failedFiles.join(', ')}`);
        }
        setStems(newStems);
        setDuration(engine.getDuration());
        onSuccess?.(`Loaded demo: ${newStems.length} stems`);
      } else {
        onError?.('The demo tracks are not available on this server. Upload your own stems instead.');
      }

      setIsLoading(false);
      return newStems;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load demo stems';
      onError?.(message);
      setIsLoading(false);
      return [];
    }
  }, [convertStemDataToStem, getOrCreateAudioEngine, onError, onSuccess]);

  const clearStems = useCallback(() => {
    audioEngineRef.current?.destroy();
    audioEngineRef.current = null; // Reset so next user action creates a fresh engine

    setStems([]);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
  }, [setCurrentTime]);

  // Audio control methods
  const play = useCallback(() => {
    audioEngineRef.current?.play();
  }, []);

  const pause = useCallback(() => {
    audioEngineRef.current?.pause();
  }, []);

  const stop = useCallback(() => {
    audioEngineRef.current?.stop();
  }, []);

  const seek = useCallback((time: number) => {
    audioEngineRef.current?.seek(time);
  }, []);

  const setMasterVolume = useCallback((volume: number) => {
    audioEngineRef.current?.setMasterVolume(volume);
  }, []);

  // The engine owns volume, mute and solo: muting a soloed stem clears its solo, and
  // soloing a muted stem unmutes it. Copy the result back, so the screen cannot differ.
  const syncStemsFromEngine = useCallback(() => {
    const engine = audioEngineRef.current;
    if (!engine) return;

    setStems(prev => prev.map(stem => {
      const data = engine.getStem(stem.id);
      if (!data) return stem;
      if (data.volume === stem.volume && data.muted === stem.muted && data.solo === stem.solo) {
        return stem;
      }
      return { ...stem, volume: data.volume, muted: data.muted, solo: data.solo };
    }));
  }, []);

  const setStemVolume = useCallback((stemId: string, volume: number) => {
    audioEngineRef.current?.setStemVolume(stemId, volume);
    syncStemsFromEngine();
  }, [syncStemsFromEngine]);

  const setStemMuted = useCallback((stemId: string, muted: boolean) => {
    audioEngineRef.current?.setStemMuted(stemId, muted);
    syncStemsFromEngine();
  }, [syncStemsFromEngine]);

  const setStemSolo = useCallback((stemId: string, solo: boolean) => {
    audioEngineRef.current?.setStemSolo(stemId, solo);
    syncStemsFromEngine();
  }, [syncStemsFromEngine]);

  return {
    stems,
    isLoading,
    isPlaying,
    getCurrentTime,
    subscribeToTime,
    duration,
    createStemsFromFiles,
    createDemoStems,
    clearStems,
    play,
    pause,
    stop,
    seek,
    setMasterVolume,
    setStemVolume,
    setStemMuted,
    setStemSolo
  };
};

export default useAudioStemsCreator;