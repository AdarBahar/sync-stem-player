import { useState, useCallback, useRef, useEffect } from 'react';
import { AudioEngine, StemData } from '../lib/AudioEngine';

export interface Stem {
  id: string;
  name: string;
  instrument: string;
  file: File | string;
  audio: HTMLAudioElement;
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

const useAudioStemsCreator = (options: UseAudioStemsCreatorOptions = {}) => {
  const { onError, onSuccess } = options;
  const [stems, setStems] = useState<Stem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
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
  }, []);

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

  const convertStemDataToStem = useCallback((stemData: StemData): Stem => {
    const { instrument, color, icon } = getInstrumentFromFileName(stemData.name);
    return {
      id: stemData.id,
      name: stemData.name,
      instrument,
      file: stemData.file,
      audio: stemData.audio,
      volume: stemData.volume,
      muted: stemData.muted,
      solo: stemData.solo,
      color,
      icon
    };
  }, []);

  const createStemsFromFiles = useCallback(async (files: File[]) => {
    const engine = getOrCreateAudioEngine();
    setIsLoading(true);

    try {
      const newStems: Stem[] = [];
      const failedFiles: string[] = [];

      for (const file of files) {
        try {
          const stemId = `${Date.now()}-${Math.random()}`;
          const stemData = await engine.loadStem(stemId, file);
          const stem = convertStemDataToStem(stemData);
          newStems.push(stem);
        } catch {
          failedFiles.push(file.name);
        }
      }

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
      const newStems: Stem[] = [];

      for (let i = 0; i < DEMO_FILE_PATHS.length; i++) {
        try {
          const response = await fetch(DEMO_FILE_PATHS[i]);
          const contentType = response.headers.get('content-type') ?? '';
          // A server with an SPA fallback answers 200 with index.html for a missing file
          if (!response.ok || contentType.includes('text/html')) continue;

          const blob = await response.blob();
          const file = new File([blob], DEMO_FILE_PATHS[i].split('/').pop() || `demo-${i}.mp3`, { type: 'audio/mpeg' });
          const stemData = await engine.loadStem(`demo-${i}`, file);
          newStems.push(convertStemDataToStem(stemData));
        } catch {
          // Demo file missing or unreadable; reported below if none load
        }
      }

      if (newStems.length > 0) {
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
  }, []);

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

  // A) User changes a stem's volume slider
  const setStemVolume = useCallback((stemId: string, volume: number) => {
    // Update audio engine
    audioEngineRef.current?.setStemVolume(stemId, volume);
    // Update state
    setStems(prev => prev.map(stem =>
      stem.id === stemId ? { ...stem, volume } : stem
    ));
  }, []);

  // B) Toggle mute on stem
  const setStemMuted = useCallback((stemId: string, muted: boolean) => {
    // Update audio engine (it handles audio.muted internally)
    audioEngineRef.current?.setStemMuted(stemId, muted);
    // Update state
    setStems(prev => prev.map(stem =>
      stem.id === stemId ? { ...stem, muted } : stem
    ));
  }, []);

  // C) Toggle solo on stem
  const setStemSolo = useCallback((stemId: string, solo: boolean) => {
    // Update audio engine (it handles muting other stems internally)
    audioEngineRef.current?.setStemSolo(stemId, solo);
    // Update state - only one stem can be soloed at a time
    setStems(prev => prev.map(stem => {
      if (stem.id === stemId) {
        return { ...stem, solo };
      } else {
        // Turn off solo for all other stems
        return { ...stem, solo: false };
      }
    }));
  }, []);

  return {
    stems,
    isLoading,
    isPlaying,
    currentTime,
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