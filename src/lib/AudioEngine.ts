/**
 * Audio Engine for Synchronized Stem Playback
 * TypeScript version adapted from the original JavaScript implementation
 */

export interface StemData {
  id: string;
  name: string;
  file: File;
  audio: HTMLAudioElement;
  loaded: boolean;
  duration: number;
  error?: string;
  muted: boolean;
  volume: number;
  solo: boolean;
}

export interface AudioEngineCallbacks {
  onTimeUpdate?: (currentTime: number) => void;
  onPlayStateChange?: (isPlaying: boolean) => void;
  onError?: (error: Error) => void;
  onLoadProgress?: (progress: number) => void;
}

const toError = (reason: unknown): Error =>
  reason instanceof Error ? reason : new Error(String(reason));

export class AudioEngine {
  private audioContext: AudioContext | null = null;
  private audioContextPromise: Promise<void> | null = null;
  private stems = new Map<string, StemData>();
  private isPlaying = false;
  private currentTime = 0;
  private duration = 0;
  private masterVolume = 0.8;
  private soloedStem: string | null = null;
  private syncThreshold = 0.1; // seconds
  private updateInterval: ReturnType<typeof setInterval> | null = null;
  private callbacks: AudioEngineCallbacks = {};
  // Changes on each play() and pause(), so a play() that is still starting can tell that it was replaced
  private playRequest = 0;

  constructor(callbacks: AudioEngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.audioContextPromise = this.initializeAudioContext();
  }

  private async initializeAudioContext(): Promise<void> {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();

      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }
    } catch (error) {
      this.callbacks.onError?.(error as Error);
    }
  }

  /**
   * Ensures AudioContext is initialized before performing audio operations
   */
  private async ensureAudioContext(): Promise<void> {
    if (this.audioContextPromise) {
      await this.audioContextPromise;
    }
  }

  async loadStem(id: string, file: File): Promise<StemData> {
    // Ensure AudioContext is ready before loading
    await this.ensureAudioContext();

    try {
      const audio = new Audio();
      const url = URL.createObjectURL(file);
      audio.src = url;
      audio.preload = 'metadata';
      
      const stem: StemData = {
        id,
        name: file.name.replace(/\.[^/.]+$/, ''),
        file,
        audio,
        loaded: false,
        duration: 0,
        muted: false,
        volume: 100,
        solo: false
      };

      this.stems.set(id, stem);

      // Wait for metadata to load
      await new Promise<void>((resolve, reject) => {
        const onLoadedMetadata = () => {
          stem.loaded = true;
          stem.duration = audio.duration;
          this.duration = Math.max(this.duration, audio.duration);
          audio.removeEventListener('loadedmetadata', onLoadedMetadata);
          audio.removeEventListener('error', onError);
          resolve();
        };

        const onError = () => {
          const error = new Error(`Failed to load audio: ${file.name}`);
          stem.error = error.message;
          audio.removeEventListener('loadedmetadata', onLoadedMetadata);
          audio.removeEventListener('error', onError);
          reject(error);
        };

        audio.addEventListener('loadedmetadata', onLoadedMetadata);
        audio.addEventListener('error', onError);
      });

      // Attached after the load, so a load failure is reported once, by the rejected promise
      this.setupAudioEventListeners(stem);

      return stem;
    } catch (error) {
      console.error(`Failed to load stem ${id}:`, error);
      const failed = this.stems.get(id);
      if (failed) {
        URL.revokeObjectURL(failed.audio.src);
        this.stems.delete(id);
      }
      throw error;
    }
  }

  private setupAudioEventListeners(stem: StemData) {
    const { audio } = stem;
    
    audio.addEventListener('timeupdate', () => {
      if (this.isPlaying && !stem.muted && !this.soloedStem) {
        this.currentTime = audio.currentTime;
      }
    });
    
    audio.addEventListener('ended', () => {
      // Stems can differ in length: playback ends when the last one ends
      if (this.isPlaying && this.allStemsEnded()) {
        this.handlePlaybackEnd();
      }
    });
    
    audio.addEventListener('error', (event) => {
      console.error(`Audio error for stem ${stem.id}:`, event);
      stem.error = 'Audio playback error';
      this.callbacks.onError?.(new Error(stem.error));
    });
  }

  async play() {
    const request = ++this.playRequest;

    try {
      await this.resumeAudioContext();
      // pause() or a newer play() ran while the context resumed
      if (request !== this.playRequest) return;

      const playable = this.getLoadedStems();
      if (playable.length === 0) return;

      if (this.currentTime >= this.duration) {
        this.seek(0);
      }
      this.synchronizeStems();

      this.isPlaying = true;
      this.startTimeUpdates();
      this.callbacks.onPlayStateChange?.(true);

      const results = await Promise.allSettled(
        playable
          .filter(stem => this.currentTime < stem.duration)
          .map(stem => stem.audio.play())
      );
      // A pause() during the start rejects these promises; that is not an error
      if (request !== this.playRequest) return;

      const failures = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected'
      );
      if (failures.length === 0) return;

      console.error('Failed to play audio:', failures.map(failure => failure.reason));
      if (failures.length === results.length) {
        this.pause();
        this.callbacks.onError?.(toError(failures[0].reason));
      } else {
        this.callbacks.onError?.(
          new Error(`${failures.length} of ${results.length} stems could not play`)
        );
      }
    } catch (error) {
      console.error('Failed to play audio:', error);
      if (request === this.playRequest) {
        this.pause();
        this.callbacks.onError?.(toError(error));
      }
    }
  }

  pause() {
    this.playRequest++;

    for (const stem of this.getLoadedStems()) {
      stem.audio.pause();
    }

    const wasPlaying = this.isPlaying;
    this.isPlaying = false;
    this.stopTimeUpdates();

    if (wasPlaying) {
      this.callbacks.onPlayStateChange?.(false);
    }
  }

  stop() {
    this.pause();
    this.seek(0);
  }

  seek(time: number) {
    this.currentTime = Math.max(0, Math.min(time, this.duration));
    
    for (const stem of this.getLoadedStems()) {
      stem.audio.currentTime = Math.min(this.currentTime, stem.duration);

      // A shorter stem that ended stays paused; start it again after a seek back into its range
      if (this.isPlaying && stem.audio.paused && this.currentTime < stem.duration) {
        stem.audio.play().catch(() => {
          // Reported by the next play() if it persists
        });
      }
    }

    this.callbacks.onTimeUpdate?.(this.currentTime);
  }

  setMasterVolume(volume: number) {
    this.masterVolume = Math.max(0, Math.min(1, volume / 100));
    this.updateAllVolumes();
  }

  setStemVolume(stemId: string, volume: number) {
    const stem = this.stems.get(stemId);
    if (stem) {
      stem.volume = Math.max(0, Math.min(100, volume));
      this.updateStemVolume(stem);
    }
  }

  setStemMuted(stemId: string, muted: boolean) {
    const stem = this.stems.get(stemId);
    if (stem) {
      stem.muted = muted;
      // If muting this track, turn off solo
      if (muted && stem.solo) {
        stem.solo = false;
        // If this was the soloed stem, clear the solo state
        if (this.soloedStem === stemId) {
          this.soloedStem = null;
          // Restore original mute states for all stems
          for (const otherStem of this.stems.values()) {
            otherStem.audio.muted = otherStem.muted;
          }
        }
      }
      this.updateStemVolume(stem);
    }
  }

  setStemSolo(stemId: string, solo: boolean) {
    const stem = this.stems.get(stemId);
    if (!stem) return;

    if (solo) {
      // If soloing this track, turn off mute
      stem.muted = false;

      this.soloedStem = stemId;
      // Mute all other stems and turn off their solo state
      for (const [id, otherStem] of this.stems) {
        if (id !== stemId) {
          otherStem.audio.muted = true;
          otherStem.solo = false; // Turn off solo for other stems
        }
      }
      stem.audio.muted = false;
      stem.solo = true;
    } else {
      this.soloedStem = null;
      // Restore original mute states
      for (const otherStem of this.stems.values()) {
        otherStem.audio.muted = otherStem.muted;
      }
      stem.solo = false;
    }
  }

  private updateStemVolume(stem: StemData) {
    if (stem.audio) {
      stem.audio.volume = (stem.volume / 100) * this.masterVolume;
      // Respect solo state: if a stem is soloed, mute all others regardless of their muted state
      if (this.soloedStem !== null) {
        stem.audio.muted = stem.id !== this.soloedStem;
      } else {
        stem.audio.muted = stem.muted;
      }
    }
  }

  private updateAllVolumes() {
    for (const stem of this.stems.values()) {
      this.updateStemVolume(stem);
    }
  }

  private async resumeAudioContext() {
    if (this.audioContext && this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }
  }

  private synchronizeStems() {
    for (const stem of this.stems.values()) {
      if (stem.loaded && stem.audio) {
        const target = Math.min(this.currentTime, stem.duration);
        const timeDiff = Math.abs(stem.audio.currentTime - target);
        if (timeDiff > this.syncThreshold) {
          stem.audio.currentTime = target;
        }
      }
    }
  }

  private startTimeUpdates() {
    this.stopTimeUpdates();
    this.updateInterval = setInterval(() => {
      if (this.isPlaying) {
        const playingStem = this.getFirstPlayingStem();
        if (playingStem?.audio) {
          this.currentTime = playingStem.audio.currentTime;
          this.callbacks.onTimeUpdate?.(this.currentTime);
          this.checkSynchronization();
        }
      }
    }, 100);
  }

  private stopTimeUpdates() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
  }

  private checkSynchronization() {
    const playingStems = this.getPlayingStems();
    if (playingStems.length > 1) {
      const referenceStem = playingStems[0];
      const referenceTime = referenceStem.audio.currentTime;
      
      for (let i = 1; i < playingStems.length; i++) {
        const stem = playingStems[i];
        const timeDiff = Math.abs(stem.audio.currentTime - referenceTime);
        
        if (timeDiff > this.syncThreshold) {
          console.warn(`Stem ${stem.id} out of sync by ${timeDiff}s`);
          stem.audio.currentTime = referenceTime;
        }
      }
    }
  }

  // A stem at its own end is not a time reference. After a seek to its end the browser
  // reports it as not paused for a moment, so `paused` alone is not enough.
  private isRunning(stem: StemData): boolean {
    const { audio } = stem;
    return stem.loaded && !audio.paused && !audio.ended && audio.currentTime < stem.duration;
  }

  private getFirstPlayingStem(): StemData | null {
    for (const stem of this.stems.values()) {
      if (this.isRunning(stem)) {
        return stem;
      }
    }
    return null;
  }

  private getPlayingStems(): StemData[] {
    return Array.from(this.stems.values()).filter(stem => this.isRunning(stem));
  }

  private getLoadedStems(): StemData[] {
    return Array.from(this.stems.values()).filter(stem => stem.loaded && stem.audio);
  }

  // A stem counts as finished when it no longer runs: it ended, it never started, or it
  // failed. `ended` alone can stay false for a stem that was set to its end while paused.
  private allStemsEnded(): boolean {
    return this.getLoadedStems().every(
      ({ audio }) => audio.ended || audio.paused || Boolean(audio.error)
    );
  }

  private handlePlaybackEnd() {
    this.playRequest++;
    this.isPlaying = false;
    this.stopTimeUpdates();
    this.currentTime = this.duration;
    this.callbacks.onTimeUpdate?.(this.currentTime);
    this.callbacks.onPlayStateChange?.(false);
  }

  // Getters
  getCurrentTime(): number {
    return this.currentTime;
  }

  getDuration(): number {
    return this.duration;
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  getStems(): StemData[] {
    return Array.from(this.stems.values());
  }

  getStem(id: string): StemData | undefined {
    return this.stems.get(id);
  }

  // Cleanup
  destroy() {
    this.pause();
    this.stopTimeUpdates();
    
    for (const stem of this.stems.values()) {
      if (stem.audio.src.startsWith('blob:')) {
        URL.revokeObjectURL(stem.audio.src);
      }
    }
    
    this.stems.clear();
    
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
  }
}
