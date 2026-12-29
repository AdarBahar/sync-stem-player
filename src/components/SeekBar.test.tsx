import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import SeekBar from './SeekBar';

const createTimeStore = (initial: number) => {
  let time = initial;
  const listeners = new Set<() => void>();
  return {
    getCurrentTime: () => time,
    subscribeToTime: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (next: number) => {
      time = next;
      listeners.forEach(listener => listener());
    },
  };
};

describe('SeekBar', () => {
  it('should show the time and follow the time store', () => {
    const store = createTimeStore(65);
    render(
      <SeekBar duration={200} getCurrentTime={store.getCurrentTime} subscribeToTime={store.subscribeToTime} onSeek={vi.fn()} />
    );

    expect(screen.getByText('1:05')).toBeInTheDocument();
    expect(screen.getByText('3:20')).toBeInTheDocument();
    expect(screen.getByRole('slider')).toHaveValue('32.5');

    act(() => store.set(100));

    expect(screen.getByText('1:40')).toBeInTheDocument();
    expect(screen.getByRole('slider')).toHaveValue('50');
  });

  it('should seek to the chosen position', () => {
    const store = createTimeStore(0);
    const onSeek = vi.fn();
    render(
      <SeekBar duration={200} getCurrentTime={store.getCurrentTime} subscribeToTime={store.subscribeToTime} onSeek={onSeek} />
    );

    fireEvent.change(screen.getByRole('slider'), { target: { value: '25' } });

    expect(onSeek).toHaveBeenCalledWith(50);
  });

  it('should show zero when no duration is known', () => {
    const store = createTimeStore(0);
    render(
      <SeekBar duration={0} getCurrentTime={store.getCurrentTime} subscribeToTime={store.subscribeToTime} onSeek={vi.fn()} />
    );

    expect(screen.getByRole('slider')).toHaveValue('0');
  });
});
