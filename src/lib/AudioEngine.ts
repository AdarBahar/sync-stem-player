/**
 * Audio engine for synchronized stem playback.
 *
 * Each stem is decoded to an AudioBuffer. On play, one AudioBufferSourceNode per stem is
 * scheduled to start at the same time on the AudioContext clock, so the stems stay
 * sample-accurate with no drift correction. Volume, mute and solo are GainNodes, which
 * also work on iOS, where HTMLAudioElement.volume is read-only.
 *
 * Signal path: source -> stem gain -> master gain -> destination
 */

export interface StemData {
  id: string;
  name: string;
  file: File;
  buffer: AudioBuffer;
  loaded: boolean;
  duration: number;
  muted: boolean;
  volume: number;
  solo: boolean;
}

export interface AudioEngineCallbacks {
  onTimeUpdate?: (currentTime: number) => void;
  onPlayStateChange?: (isPlaying: boolean) => void;
  onError?: (error: Error) => void;
}

interface EngineStem extends StemData {
  gain: GainNode;
  source: AudioBufferSourceNode | null;
}

// Sources are scheduled this far ahead, so all of them are queued before the first one starts
const START_LEAD_SECONDS = 0.05;
// Gain changes ramp over about this time constant, which avoids clicks
const GAIN_RAMP_SECONDS = 0.015;
const TIME_UPDATE_MS = 100;

const toError = (reason: unknown): Error =>
  reason instanceof Error ? reason : new Error(String(reason));

// Old Safari (webkitAudioContext) has only the callback form of decodeAudioData
const decodeAudio = (context: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> =>
  new Promise((resolve, reject) => {
    const result = context.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
    // A modern context also returns a promise; the first settlement wins
    result?.then(resolve, reject);
  });

export class AudioEngine {
  private audioContext: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stems = new Map<string, EngineStem>();
  private isPlaying = false;
  // Position in the song. While playing it is derived from the context clock; see getPosition()
  private currentTime = 0;
  private duration = 0;
  private masterVolume = 0.8;
  private soloedStem: string | null = null;
  // Context time and song position at which the running sources started
  private startContextTime = 0;
  private startOffset = 0;
  private updateInterval: ReturnType<typeof setInterval> | null = null;
  private callbacks: AudioEngineCallbacks = {};
  // Changes on each play() and pause(), so a play() that is still starting can tell that it was replaced
  private playRequest = 0;

  constructor(callbacks: AudioEngineCallbacks = {}) {
    this.callbacks = callbacks;

    try {
      const ContextClass: typeof AudioContext | undefined =
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        window.AudioContext || (window as any).webkitAudioContext;
      if (!ContextClass) {
        throw new Error('This browser does not support the Web Audio API');
      }

      // iOS plays Web Audio in the "ambient" session, which the silent switch mutes.
      // The "playback" session behaves like a media element. Available from iOS 17.
      const audioSession = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (audioSession) {
        audioSession.type = 'playback';
      }

      this.audioContext = new ContextClass();
      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.audioContext.destination);

      // The system can stop the context, for example for a phone call on iOS. The context
      // clock stops with it, so pause: the position is kept and Play resumes from it.
      const context = this.audioContext;
      context.onstatechange = () => {
        if (this.audioContext === context && this.isPlaying && context.state !== 'running') {
          this.pause();
        }
      };
    } catch (error) {
      this.audioContext = null;
      this.masterGain = null;
      this.callbacks.onError?.(toError(error));
    }
  }

  async loadStem(id: string, file: File): Promise<StemData> {
    const context = this.audioContext;
    const masterGain = this.masterGain;
    if (!context || !masterGain) {
      throw new Error(`Failed to load audio: ${file.name}`);
    }

    let buffer: AudioBuffer;
    try {
      // Decoding works while the context is suspended, so no user gesture is needed here
      buffer = await decodeAudio(context, await file.arrayBuffer());
    } catch (error) {
      console.error(`Failed to load stem ${id}:`, error);
      throw new Error(`Failed to load audio: ${file.name}`);
    }

    // destroy() ran while the file was decoding
    if (this.audioContext !== context) {
      throw new Error(`Failed to load audio: ${file.name}`);
    }

    const gain = context.createGain();
    gain.connect(masterGain);

    const stem: EngineStem = {
      id,
      name: file.name.replace(/\.[^/.]+$/, ''),
      file,
      buffer,
      loaded: true,
      duration: buffer.duration,
      muted: false,
      volume: 100,
      solo: false,
      gain,
      source: null
    };

    this.stems.set(id, stem);
    this.duration = Math.max(this.duration, stem.duration);
    this.applyStemGain(stem, false);

    return stem;
  }

  async play() {
    const context = this.audioContext;
    if (!context) return;

    const request = ++this.playRequest;

    try {
      if (context.state !== 'running') {
        await context.resume();
      }
      // pause(), destroy() or a newer play() ran while the context resumed
      if (request !== this.playRequest || this.audioContext !== context) return;
      if (this.isPlaying || this.stems.size === 0) return;

      if (this.currentTime >= this.duration) {
        this.currentTime = 0;
      }

      this.startSources(this.currentTime);
      this.isPlaying = true;
      this.startTimeUpdates();

      this.callbacks.onTimeUpdate?.(this.currentTime);
      this.callbacks.onPlayStateChange?.(true);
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

    const wasPlaying = this.isPlaying;
    if (wasPlaying) {
      this.currentTime = this.getPosition();
    }

    this.stopSources();
    this.isPlaying = false;
    this.stopTimeUpdates();

    if (wasPlaying) {
      this.callbacks.onTimeUpdate?.(this.currentTime);
      this.callbacks.onPlayStateChange?.(false);
    }
  }

  stop() {
    this.pause();
    this.seek(0);
  }

  seek(time: number) {
    this.currentTime = Math.max(0, Math.min(time, this.duration));

    if (this.isPlaying) {
      // A running source cannot move: replace all sources at the new position
      this.stopSources();
      this.startSources(this.currentTime);
    }

    this.callbacks.onTimeUpdate?.(this.currentTime);
  }

  setMasterVolume(volume: number) {
    this.masterVolume = Math.max(0, Math.min(1, volume / 100));
    if (this.audioContext && this.masterGain) {
      this.setGain(this.masterGain, this.masterVolume, true);
    }
  }

  setStemVolume(stemId: string, volume: number) {
    const stem = this.stems.get(stemId);
    if (stem) {
      stem.volume = Math.max(0, Math.min(100, volume));
      this.applyStemGain(stem);
    }
  }

  setStemMuted(stemId: string, muted: boolean) {
    const stem = this.stems.get(stemId);
    if (!stem) return;

    stem.muted = muted;
    // Muting the soloed stem ends the solo
    if (muted && stem.solo) {
      stem.solo = false;
      if (this.soloedStem === stemId) {
        this.soloedStem = null;
      }
    }
    this.applyAllStemGains();
  }

  setStemSolo(stemId: string, solo: boolean) {
    const stem = this.stems.get(stemId);
    if (!stem) return;

    if (solo) {
      // Soloing a muted stem unmutes it; only one stem is soloed at a time
      stem.muted = false;
      for (const other of this.stems.values()) {
        other.solo = other.id === stemId;
      }
      this.soloedStem = stemId;
    } else {
      stem.solo = false;
      if (this.soloedStem === stemId) {
        this.soloedStem = null;
      }
    }
    this.applyAllStemGains();
  }

  private isAudible(stem: EngineStem): boolean {
    return this.soloedStem !== null ? stem.id === this.soloedStem : !stem.muted;
  }

  private applyStemGain(stem: EngineStem, ramp = true) {
    this.setGain(stem.gain, this.isAudible(stem) ? stem.volume / 100 : 0, ramp);
  }

  private applyAllStemGains() {
    for (const stem of this.stems.values()) {
      this.applyStemGain(stem);
    }
  }

  private setGain(node: GainNode, value: number, ramp: boolean) {
    const context = this.audioContext;
    if (!context) return;

    if (ramp) {
      node.gain.setTargetAtTime(value, context.currentTime, GAIN_RAMP_SECONDS);
    } else {
      node.gain.value = value;
    }
  }

  /** Starts one source per stem at the same context time, from the given song position. */
  private startSources(offset: number) {
    const context = this.audioContext;
    if (!context) return;

    const startAt = context.currentTime + START_LEAD_SECONDS;

    for (const stem of this.stems.values()) {
      // A shorter stem has nothing left to play at this position
      if (offset >= stem.duration) continue;

      const source = context.createBufferSource();
      source.buffer = stem.buffer;
      source.connect(stem.gain);
      source.start(startAt, offset);
      stem.source = source;
    }

    this.startContextTime = startAt;
    this.startOffset = offset;
  }

  private stopSources() {
    for (const stem of this.stems.values()) {
      const { source } = stem;
      if (!source) continue;

      stem.source = null;
      try {
        source.stop();
      } catch {
        // Defensive: stop() throws only for a source that was never started
      }
      source.disconnect();
    }
  }

  /** Song position, from the context clock while playing. */
  private getPosition(): number {
    if (!this.isPlaying || !this.audioContext) {
      return this.currentTime;
    }

    // Before the scheduled start the elapsed time is negative
    const elapsed = Math.max(0, this.audioContext.currentTime - this.startContextTime);
    return Math.min(this.startOffset + elapsed, this.duration);
  }

  private startTimeUpdates() {
    this.stopTimeUpdates();
    this.updateInterval = setInterval(() => {
      if (!this.isPlaying) return;

      this.currentTime = this.getPosition();
      if (this.currentTime >= this.duration) {
        this.handlePlaybackEnd();
      } else {
        this.callbacks.onTimeUpdate?.(this.currentTime);
      }
    }, TIME_UPDATE_MS);
  }

  private stopTimeUpdates() {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
  }

  private handlePlaybackEnd() {
    this.playRequest++;
    this.stopSources();
    this.isPlaying = false;
    this.stopTimeUpdates();
    this.currentTime = this.duration;
    this.callbacks.onTimeUpdate?.(this.currentTime);
    this.callbacks.onPlayStateChange?.(false);
  }

  // Getters
  getCurrentTime(): number {
    return this.getPosition();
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

    for (const stem of this.stems.values()) {
      stem.gain.disconnect();
    }
    this.stems.clear();
    this.duration = 0;
    this.currentTime = 0;
    this.soloedStem = null;

    this.masterGain?.disconnect();
    this.masterGain = null;

    if (this.audioContext) {
      this.audioContext.onstatechange = null;
      this.audioContext.close().catch(() => {
        // The context was already closed
      });
      this.audioContext = null;
    }
  }
}
