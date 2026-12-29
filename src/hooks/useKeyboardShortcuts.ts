import { useEffect, useCallback } from 'react';

interface KeyboardShortcutsProps {
  isPlaying: boolean;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (time: number) => void;
  currentTime: number;
  duration: number;
}

const SEEK_AMOUNT = 5;

const useKeyboardShortcuts = ({
  isPlaying,
  onPlay,
  onPause,
  onSeek,
  currentTime,
  duration,
}: KeyboardShortcutsProps) => {
  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement;
      const isSlider = target instanceof HTMLInputElement && target.type === 'range';

      // Ignore if user is typing in an input field
      if (
        (target.tagName === 'INPUT' && !isSlider) ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      ) {
        return;
      }

      if (event.code === 'Space') {
        // A focused button or link handles Space itself
        if (target.tagName === 'BUTTON' || target.tagName === 'A') return;
      } else if (isSlider) {
        // A focused slider keeps its own arrow, Home and End keys
        return;
      }

      switch (event.code) {
        case 'Space':
          event.preventDefault();
          // Holding the key must not toggle again and again
          if (event.repeat) return;
          if (isPlaying) {
            onPause();
          } else {
            onPlay();
          }
          break;

        case 'ArrowLeft':
          event.preventDefault();
          onSeek(Math.max(0, currentTime - SEEK_AMOUNT));
          break;

        case 'ArrowRight':
          event.preventDefault();
          onSeek(Math.min(duration, currentTime + SEEK_AMOUNT));
          break;

        case 'Home':
          event.preventDefault();
          onSeek(0);
          break;

        case 'End':
          event.preventDefault();
          onSeek(duration);
          break;

        default:
          break;
      }
    },
    [isPlaying, onPlay, onPause, onSeek, currentTime, duration]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);
};

export default useKeyboardShortcuts;

