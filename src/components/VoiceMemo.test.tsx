import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VoiceMemo } from './VoiceMemo';

class FakeRecorder {
  static last: FakeRecorder;
  mimeType = 'audio/webm';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    FakeRecorder.last = this;
  }
  start() {}
  stop() {
    this.ondataavailable?.({ data: new Blob(['abc'], { type: 'audio/webm' }) });
    this.ondataavailable?.({ data: new Blob([]) });
    this.onstop?.();
  }
}

const stopTrack = vi.fn();

function installMedia(getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] }))) {
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  return getUserMedia;
}

afterEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
});

describe('VoiceMemo', () => {
  it('records a memo and returns it as a data URL', async () => {
    installMedia();
    const onChange = vi.fn();
    render(<VoiceMemo trackName="Song" value={undefined} onChange={onChange} />);

    await userEvent.click(screen.getByRole('button', { name: 'Record a voice memo for Song' }));
    expect(screen.getByRole('status')).toHaveTextContent('Recording…');

    await userEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.stringMatching(/^data:audio\/webm;base64,/)));
    expect(stopTrack).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Record a voice memo for Song' })).toBeInTheDocument();
  });

  it('falls back to audio/webm when the recorder reports no type', async () => {
    installMedia();
    const onChange = vi.fn();
    render(<VoiceMemo trackName="Song" value={undefined} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /Record/ }));
    FakeRecorder.last.mimeType = '';
    await act(async () => FakeRecorder.last.stop());
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.stringMatching(/^data:audio\/webm/)));
  });

  it('says when the microphone is blocked', async () => {
    installMedia(vi.fn().mockRejectedValue(new Error('denied')));
    render(<VoiceMemo trackName="Song" value={undefined} onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /Record/ }));
    expect(screen.getByRole('status')).toHaveTextContent('Microphone access was blocked.');
  });

  it('says when recording is not supported', () => {
    render(<VoiceMemo trackName="Song" value={undefined} onChange={vi.fn()} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent("Voice memos aren't supported");
  });

  it('stops recording when unmounted', async () => {
    installMedia();
    const onChange = vi.fn();
    const { unmount } = render(<VoiceMemo trackName="Song" value={undefined} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: /Record/ }));
    const stop = vi.spyOn(FakeRecorder.last, 'stop');
    unmount();
    expect(stop).toHaveBeenCalled();
  });

  it('plays and removes an existing memo', async () => {
    const onChange = vi.fn();
    render(<VoiceMemo trackName="Song" value="data:audio/webm;base64,AA" onChange={onChange} />);
    expect(screen.getByLabelText('Voice memo for Song')).toHaveAttribute('src', 'data:audio/webm;base64,AA');
    await userEvent.click(screen.getByRole('button', { name: 'Remove voice memo for Song' }));
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});
