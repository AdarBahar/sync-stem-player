import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '../test/test-utils';
import FileUpload from './FileUpload';

describe('FileUpload', () => {
  it('should render the title', () => {
    render(
      <FileUpload onFilesSelected={vi.fn()} onPlayDemo={vi.fn()} />
    );

    expect(screen.getByText('Synchronized Stem Player')).toBeInTheDocument();
  });

  it('should render the demo button', () => {
    render(
      <FileUpload onFilesSelected={vi.fn()} onPlayDemo={vi.fn()} />
    );

    expect(screen.getByText('Try Demo Track')).toBeInTheDocument();
  });

  it('should call onPlayDemo when demo button is clicked', () => {
    const onPlayDemo = vi.fn();
    render(
      <FileUpload onFilesSelected={vi.fn()} onPlayDemo={onPlayDemo} />
    );

    fireEvent.click(screen.getByText('Try Demo Track'));
    expect(onPlayDemo).toHaveBeenCalled();
  });

  it('should render supported formats', () => {
    render(
      <FileUpload onFilesSelected={vi.fn()} onPlayDemo={vi.fn()} />
    );

    expect(screen.getByText('MP3')).toBeInTheDocument();
    expect(screen.getByText('WAV')).toBeInTheDocument();
    expect(screen.getByText('FLAC')).toBeInTheDocument();
  });

  it('should render upload button', () => {
    render(
      <FileUpload onFilesSelected={vi.fn()} onPlayDemo={vi.fn()} />
    );

    expect(screen.getByText('Select Audio Files')).toBeInTheDocument();
  });

  it('should render drag and drop zone', () => {
    render(
      <FileUpload onFilesSelected={vi.fn()} onPlayDemo={vi.fn()} />
    );

    expect(screen.getByText('Drop your stem files here')).toBeInTheDocument();
  });

  it('should handle file selection via input', () => {
    const onFilesSelected = vi.fn();
    render(
      <FileUpload onFilesSelected={onFilesSelected} onPlayDemo={vi.fn()} />
    );

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(input.accept).toBe('audio/*');
    expect(input.multiple).toBe(true);
  });

  it('should render feature cards', () => {
    render(
      <FileUpload onFilesSelected={vi.fn()} onPlayDemo={vi.fn()} />
    );

    expect(screen.getByText('Professional Controls')).toBeInTheDocument();
    expect(screen.getByText('Synchronized Playback')).toBeInTheDocument();
    expect(screen.getByText('Smart Detection')).toBeInTheDocument();
  });

  describe('dropped files', () => {
    const dropFiles = (files: File[]) => {
      const zone = screen.getByText('Drop your stem files here').closest('[class*="border-dashed"]')!;
      fireEvent.drop(zone, { dataTransfer: { files } });
    };

    it('should accept an audio file that has no MIME type', () => {
      const onFilesSelected = vi.fn();
      render(<FileUpload onFilesSelected={onFilesSelected} onPlayDemo={vi.fn()} />);
      const flac = new File(['x'], 'song-bass.flac', { type: '' });

      dropFiles([flac, new File(['x'], 'notes.txt', { type: 'text/plain' })]);

      expect(onFilesSelected).toHaveBeenCalledWith([flac]);
    });

    it('should report a drop that has no audio file', () => {
      const onFilesSelected = vi.fn();
      const onFilesRejected = vi.fn();
      render(
        <FileUpload onFilesSelected={onFilesSelected} onPlayDemo={vi.fn()} onFilesRejected={onFilesRejected} />
      );

      dropFiles([new File(['x'], 'cover.png', { type: 'image/png' })]);

      expect(onFilesSelected).not.toHaveBeenCalled();
      expect(onFilesRejected).toHaveBeenCalledTimes(1);
    });
  });
});
