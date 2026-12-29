import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from './test/test-utils';
import App from './App';
import { analytics } from './lib/analytics';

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
});
