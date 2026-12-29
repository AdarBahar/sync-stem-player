import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import useKeyboardShortcuts from './useKeyboardShortcuts';

const setup = (isPlaying = false) => {
  const handlers = { onPlay: vi.fn(), onPause: vi.fn(), onSeek: vi.fn() };

  const Harness = () => {
    useKeyboardShortcuts({ isPlaying, getCurrentTime: () => 50, duration: 100, ...handlers });
    return (
      <div>
        <input type="range" data-testid="slider" />
        <input type="text" data-testid="text" />
        <button data-testid="button">Mute</button>
        <a href="https://example.com" data-testid="link">Link</a>
      </div>
    );
  };

  const utils = render(<Harness />);
  return { ...handlers, ...utils };
};

describe('useKeyboardShortcuts', () => {
  it('should toggle playback with Space while a slider has focus', () => {
    const { onPlay, getByTestId } = setup();
    fireEvent.keyDown(getByTestId('slider'), { code: 'Space' });
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('should leave arrow, Home and End keys to a focused slider', () => {
    const { onSeek, getByTestId } = setup();
    for (const code of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      fireEvent.keyDown(getByTestId('slider'), { code });
    }
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('should seek with the arrow keys when no control has focus', () => {
    const { onSeek } = setup();
    fireEvent.keyDown(document.body, { code: 'ArrowRight' });
    fireEvent.keyDown(document.body, { code: 'ArrowLeft' });
    expect(onSeek.mock.calls).toEqual([[55], [45]]);
  });

  it('should ignore keys typed in a text field', () => {
    const { onPlay, onSeek, getByTestId } = setup();
    fireEvent.keyDown(getByTestId('text'), { code: 'Space' });
    fireEvent.keyDown(getByTestId('text'), { code: 'ArrowLeft' });
    expect(onPlay).not.toHaveBeenCalled();
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('should leave Space to a focused button', () => {
    const { onPlay, getByTestId } = setup();
    fireEvent.keyDown(getByTestId('button'), { code: 'Space' });
    expect(onPlay).not.toHaveBeenCalled();
  });

  it('should toggle playback with Space while a link has focus', () => {
    const { onPlay, getByTestId } = setup();
    fireEvent.keyDown(getByTestId('link'), { code: 'Space' });
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('should ignore a held Space key and keys with a modifier', () => {
    const { onPause, onSeek } = setup(true);
    fireEvent.keyDown(document.body, { code: 'Space', repeat: true });
    fireEvent.keyDown(document.body, { code: 'ArrowLeft', metaKey: true });
    expect(onPause).not.toHaveBeenCalled();
    expect(onSeek).not.toHaveBeenCalled();
  });
});
