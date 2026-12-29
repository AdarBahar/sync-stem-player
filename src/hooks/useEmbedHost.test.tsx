import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '../test/test-utils';
import App from '../App';
import { MockAudioContext, createAudioFile } from '../test/setup';

const parent = { postMessage: vi.fn() };
const sent = (type: string) =>
  parent.postMessage.mock.calls.map(([message]) => message).filter(message => message.type === type);
const lastState = () => sent('stem-player:state').slice(-1)[0];
const receive = (data: unknown, origin = window.location.origin, source: unknown = parent) =>
  act(async () => {
    const event = new MessageEvent('message', { data, origin });
    Object.defineProperty(event, 'source', { value: source });
    window.dispatchEvent(event);
  });
const stem = (instrument: string, name = `All About That Bass - ${instrument}.mp3`) =>
  ({ instrument, file: createAudioFile(name, 100) });
const load = (id: unknown, stems: unknown) => ({ type: 'stem-player:load', id, stems });

describe('useEmbedHost', () => {
  beforeEach(() => {
    parent.postMessage.mockClear();
    vi.spyOn(window, 'parent', 'get').mockReturnValue(parent as unknown as Window);
    window.history.replaceState(null, '', '/?embed');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('loads the stems of the page with the given instruments', async () => {
    render(<App />);
    expect(parent.postMessage).toHaveBeenCalledWith({ type: 'stem-player:ready' }, window.location.origin);
    expect(screen.queryByText('Try Demo Track')).not.toBeInTheDocument();

    await receive(load(1, [stem('vocals'), stem('drums')]));
    await waitFor(() => expect(sent('stem-player:loaded')).toEqual([{ type: 'stem-player:loaded', id: 1, count: 2 }]));

    expect(screen.getByText('vocals')).toBeInTheDocument();
    expect(screen.getByText('drums')).toBeInTheDocument();
    expect(screen.queryByText('Back to Upload')).not.toBeInTheDocument();
  });

  it('replaces the stems on a second load', async () => {
    render(<App />);
    await receive(load(1, [stem('vocals'), stem('drums')]));
    await waitFor(() => expect(sent('stem-player:loaded')).toHaveLength(1));
    const first = MockAudioContext.instances[0];
    await receive(load(2, [stem('bass')]));
    await waitFor(() => expect(sent('stem-player:loaded')).toHaveLength(2));

    expect(first.close).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('vocals')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Play (Space)'));
    await waitFor(() => expect(MockAudioContext.instances[1].sources).toHaveLength(1));
  });

  it('reports the playback state and pauses on request', async () => {
    render(<App />);
    await receive(load(1, [stem('vocals')]));
    fireEvent.click(await screen.findByTitle('Play (Space)'));
    await waitFor(() => expect(lastState()).toMatchObject({ playing: true }));
    await receive({ type: 'stem-player:pause' });
    expect(lastState()).toMatchObject({ playing: false });
  });

  it('ignores a repeated id and refuses a load while one runs', async () => {
    render(<App />);
    await act(async () => {
      for (const id of [1, 1, 2]) {
        const event = new MessageEvent('message', { data: load(id, [stem('vocals')]), origin: window.location.origin });
        Object.defineProperty(event, 'source', { value: parent });
        window.dispatchEvent(event);
      }
    });
    await waitFor(() => expect(sent('stem-player:loaded')).toHaveLength(1));
    expect(sent('stem-player:error')).toEqual([expect.objectContaining({ id: 2 })]);
  });

  it.each([
    ['no list', undefined],
    ['an empty list', []],
    ['too many stems', Array.from({ length: 9 }, () => stem('vocals'))],
    ['an unknown instrument', [stem('kazoo')]],
    ['a file that is not audio', [{ instrument: 'bass', file: new File(['x'], 'x.html', { type: 'text/html' }) }]],
    ['no file', [{ instrument: 'bass', file: 'https://example.com/a.mp3' }]],
    ['an empty entry', [null]],
  ])('refuses %s', async (_, stems) => {
    render(<App />);
    await receive(load(1, stems));
    expect(sent('stem-player:error')).toHaveLength(1);
    expect(MockAudioContext.instances).toHaveLength(0);
  });

  it('reports zero stems when no file can be decoded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<App />);
    await receive(load(1, [{ instrument: 'bass', file: new File(['x'], 'x.mp3', { type: 'audio/mpeg' }) }]));
    await waitFor(() => expect(sent('stem-player:loaded')).toEqual([expect.objectContaining({ count: 0 })]));
  });

  it('ignores messages from another origin or another window', async () => {
    render(<App />);
    await receive(load(1, [stem('vocals')]), 'https://evil.example');
    await receive(load(2, [stem('vocals')]), window.location.origin, { postMessage: vi.fn() });
    expect(MockAudioContext.instances).toHaveLength(0);
    expect(sent('stem-player:error')).toHaveLength(0);
  });

  it('does not let the browser open a dropped file', () => {
    render(<App />);
    for (const type of ['dragover', 'drop']) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  it('is off without ?embed', async () => {
    window.history.replaceState(null, '', '/');
    render(<App />);
    await receive(load(1, [stem('vocals')]));
    expect(parent.postMessage).not.toHaveBeenCalled();
    expect(MockAudioContext.instances).toHaveLength(0);
    expect(screen.getByText('Try Demo Track')).toBeInTheDocument();
  });
});
