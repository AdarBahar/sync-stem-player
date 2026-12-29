import '@testing-library/jest-dom';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

// Cleanup after each test case
afterEach(() => {
  cleanup();
});

// jsdom does not implement media playback; the player has a background <video>
// Plain assignments, not spies: vi.restoreAllMocks() in a test must not undo them
HTMLMediaElement.prototype.play = () => Promise.resolve();
HTMLMediaElement.prototype.pause = () => {};

// jsdom's Blob has no arrayBuffer(); read it with FileReader
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
}

// Mock URL.createObjectURL and revokeObjectURL
const originalURL = globalThis.URL;
vi.stubGlobal('URL', class extends originalURL {
  static createObjectURL = vi.fn(() => 'blob:mock-url');
  static revokeObjectURL = vi.fn();
});

// jsdom has no ResizeObserver
vi.stubGlobal('ResizeObserver', class {
  observe() {}
  disconnect() {}
});

// Mock Web Audio API
class MockAudioParam {
  value = 1;
  setTargetAtTime = vi.fn((value: number) => {
    this.value = value;
  });
}

class MockGainNode {
  gain = new MockAudioParam();
  connect = vi.fn();
  disconnect = vi.fn();
}

class MockBufferSource {
  buffer: unknown = null;
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

/**
 * Decodes test files by their text: 'duration:<seconds>' gives a buffer of that length,
 * anything else fails like an undecodable file.
 */
class MockAudioContext {
  static instances: MockAudioContext[] = [];

  state = 'running';
  currentTime = 0;
  destination = {};
  onstatechange: (() => void) | null = null;
  gains: MockGainNode[] = [];
  sources: MockBufferSource[] = [];

  constructor() {
    MockAudioContext.instances.push(this);
  }

  resume = vi.fn(async () => {
    this.state = 'running';
  });

  close = vi.fn(async () => {
    this.state = 'closed';
  });

  createGain() {
    const gain = new MockGainNode();
    this.gains.push(gain);
    return gain;
  }

  createBufferSource() {
    const source = new MockBufferSource();
    this.sources.push(source);
    return source;
  }

  // Supports the promise form and the callback form, like a real context
  async decodeAudioData(
    data: ArrayBuffer,
    onSuccess?: (buffer: { duration: number }) => void,
    onError?: (error: Error) => void
  ) {
    const match = /^duration:(\d+(?:\.\d+)?)$/.exec(new TextDecoder().decode(data));
    if (!match) {
      const error = new Error('Unable to decode audio data');
      onError?.(error);
      throw error;
    }
    const buffer = { duration: Number(match[1]) };
    onSuccess?.(buffer);
    return buffer;
  }
}

// Stub with the class itself: an arrow function mock cannot be called with `new`
vi.stubGlobal('AudioContext', MockAudioContext);
vi.stubGlobal('webkitAudioContext', MockAudioContext);

afterEach(() => {
  MockAudioContext.instances.length = 0;
});

/** A file that the mock context decodes to a buffer of the given length. */
const createAudioFile = (name: string, duration: number, type = 'audio/mpeg') =>
  new File([`duration:${duration}`], name, { type });

// Export for use in tests
export { MockAudioContext, MockBufferSource, MockGainNode, createAudioFile };
