import { memo, useCallback, useSyncExternalStore } from 'react';
import { analytics } from '../lib/analytics';

interface SeekBarProps {
  duration: number;
  getCurrentTime: () => number;
  subscribeToTime: (listener: () => void) => () => void;
  onSeek: (time: number) => void;
}

const formatTime = (time: number) => {
  const minutes = Math.floor(time / 60);
  const seconds = Math.floor(time % 60);
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
};

// The only component that renders on each playback time tick
const SeekBar = memo(({ duration, getCurrentTime, subscribeToTime, onSeek }: SeekBarProps) => {
  const currentTime = useSyncExternalStore(subscribeToTime, getCurrentTime);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = (parseFloat(e.target.value) / 100) * duration;
    analytics.seeked(getCurrentTime(), newTime, duration);
    onSeek(newTime);
  }, [duration, getCurrentTime, onSeek]);

  return (
    <div className="mb-4">
      <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
        <span className="font-mono">{formatTime(currentTime)}</span>
        <span className="font-mono">{formatTime(duration)}</span>
      </div>
      <div className="relative">
        <input
          type="range"
          min="0"
          max="100"
          step="0.1"
          value={duration ? (currentTime / duration) * 100 : 0}
          onChange={handleChange}
          aria-label="Playback position"
          aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
          className="w-full h-2 bg-slate-700 rounded-full appearance-none cursor-pointer progress-slider"
        />
      </div>
    </div>
  );
});

SeekBar.displayName = 'SeekBar';

export default SeekBar;
