import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from './test/test-utils';
import App from './App';
import { analytics } from './lib/analytics';
import { MockAudioContext, createAudioFile } from './test/setup';

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should stay on the upload page when the demo files are missing', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response('', { status: 404 }));
    const demoPlayed = vi.spyOn(analytics, 'demoPlayed');

    render(<App />);
    fireEvent.click(screen.getByText('Try Demo Track'));

    // The loading screen replaces the page while the demo files are requested
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(4);
      expect(screen.getByText('Try Demo Track')).toBeInTheDocument();
    });

    expect(screen.queryByText('Back to Upload')).not.toBeInTheDocument();
    expect(demoPlayed).not.toHaveBeenCalled();
  });

  it('should load uploaded files, open the player and control playback', async () => {
    const { container } = render(<App />);
    const input = container.querySelector('input[type="file"]')!;

    fireEvent.change(input, {
      target: { files: [createAudioFile('song-bass.mp3', 100), createAudioFile('song-drums.mp3', 100)] },
    });

    await waitFor(() => {
      expect(screen.getByText('Back to Upload')).toBeInTheDocument();
    });
    expect(screen.getByText('2 tracks loaded')).toBeInTheDocument();
    expect(screen.getByText('1:40')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Play (Space)'));
    await waitFor(() => {
      expect(screen.getByTitle('Pause (Space)')).toBeInTheDocument();
    });
    const context = MockAudioContext.instances[MockAudioContext.instances.length - 1];
    expect(context.sources).toHaveLength(2);

    // Solo the bass: the drums gain goes to zero and the drums show as muted
    fireEvent.click(screen.getAllByText('Solo')[0]);
    expect(context.gains[2].gain.value).toBe(0);
    expect(screen.getAllByText('Muted')).toHaveLength(1);

    fireEvent.click(screen.getByTitle('Pause (Space)'));
    await waitFor(() => {
      expect(screen.getByTitle('Play (Space)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Back to Upload'));
    expect(screen.getByText('Try Demo Track')).toBeInTheDocument();
    expect(context.close).toHaveBeenCalledTimes(1);
  });
});
