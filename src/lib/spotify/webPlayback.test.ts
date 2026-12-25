import type { EmbedController, PlaybackUpdate } from './embed';
import { SDK_SCRIPT, loadWebPlaybackSdk, webPlaybackApi, type SdkState, type SpotifySdk } from './webPlayback';

const A = 'spotify:track:a';
const B = 'spotify:track:b';

const state = (uri: string, over: Partial<SdkState> = {}, previous: string[] = []): SdkState => ({
  paused: false,
  position: 0,
  duration: 200_000,
  track_window: { current_track: { uri, id: uri }, previous_tracks: previous.map((p) => ({ uri: p, id: p })) },
  ...over,
});

function setup({ connected = true, getToken = vi.fn(async (): Promise<string | undefined> => 'token') } = {}) {
  const listeners: Record<string, (payload?: unknown) => void> = {};
  const player = {
    connect: vi.fn(async () => connected),
    disconnect: vi.fn(),
    pause: vi.fn(async () => {}),
    togglePlay: vi.fn(async () => {}),
    activateElement: vi.fn(async () => {}),
    addListener: (event: string, handler: (payload?: unknown) => void) => (listeners[event] = handler),
  };
  let askForToken!: (use: (token: string) => void) => void;
  const sdk = {
    Player: vi.fn(function (options: { getOAuthToken: typeof askForToken }) {
      askForToken = options.getOAuthToken;
      return player;
    }),
  } as unknown as SpotifySdk;
  const startSong = vi.fn<(deviceId: string, uri: string) => Promise<void>>(async () => {});
  const slot = document.createElement('div');
  document.body.append(slot);
  let controller!: EmbedController;
  webPlaybackApi(sdk, { getToken, startSong }).createController(slot, { uri: A, width: 1, height: 1 }, (c) => (controller = c));
  const updates: PlaybackUpdate[] = [];
  const failed = vi.fn();
  // As the page does: each time it's ready, play.
  const ready = vi.fn(() => controller.play());
  controller.addListener('ready', ready);
  controller.addListener('playback_update', (e) => updates.push(e.data));
  controller.addListener('failed', failed);
  return {
    player, startSong, slot, controller, updates, failed, ready,
    askForToken: (use: (token: string) => void) => askForToken(use),
    send: (event: string, payload?: unknown) => listeners[event]!(payload),
    change: (s: SdkState | null) => listeners.player_state_changed!(s),
  };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const ended = (u: PlaybackUpdate | undefined) => !!u && u.duration > 0 && u.position >= u.duration;

describe('webPlaybackApi', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('starts the song on its own device, once', async () => {
    const s = setup();
    expect(s.slot.isConnected).toBe(false);
    s.send('ready', { device_id: 'd1' });
    s.controller.play();
    expect(s.startSong.mock.calls).toEqual([['d1', A]]);
    s.change(state(A, { position: 5 }));
    expect(s.updates.at(-1)).toMatchObject({ playingURI: A, isPaused: false, position: 5, duration: 200_000 });
    s.send('ready', { device_id: 'd2' }); // back after losing the connection
    expect(s.ready).toHaveBeenCalledTimes(1);
  });

  it('gives Spotify a token, and fails without one', async () => {
    const getToken = vi.fn(async (): Promise<string | undefined> => 'token');
    const s = setup({ getToken });
    const use = vi.fn();
    s.askForToken(use);
    await settle();
    expect(use).toHaveBeenCalledWith('token');
    getToken.mockResolvedValueOnce(undefined);
    s.askForToken(use);
    await settle();
    getToken.mockRejectedValueOnce(new Error('offline'));
    s.askForToken(use);
    await settle();
    expect(s.failed).toHaveBeenCalledTimes(2);
  });

  it('reports the end once, and plays the song again from the start', async () => {
    const s = setup();
    s.send('ready', { device_id: 'd1' });
    s.change(state(A, { paused: true }, [A])); // not started yet, so not the end
    expect(ended(s.updates.at(-1))).toBe(false);
    s.change(state(A));
    s.change(state(A, { paused: true }, [A]));
    s.change(state(A, { paused: true }, [A]));
    expect(s.updates.filter(ended)).toHaveLength(1);
    s.controller.togglePlay();
    await settle();
    expect(s.startSong).toHaveBeenCalledTimes(2);
    s.change(state(A));
    expect(s.updates.at(-1)).toMatchObject({ isPaused: false, position: 0 });
  });

  it('does not take a pause for the end', () => {
    const s = setup();
    s.send('ready', { device_id: 'd1' });
    s.change(state(A));
    s.change(state(A, { paused: true, position: 900 }, [A]));
    expect(s.updates.at(-1)).toMatchObject({ isPaused: true, position: 900 });
  });

  it("stops Spotify's Autoplay after the last song, but not a song of ours", async () => {
    const s = setup();
    s.send('ready', { device_id: 'd1' });
    s.change(state(A));
    s.change(state('spotify:track:other'));
    expect(ended(s.updates.at(-1))).toBe(true);
    s.controller.loadUri(B);
    await vi.advanceTimersByTimeAsync(400);
    expect(s.player.pause).not.toHaveBeenCalled();

    s.change(state(B));
    s.change(state('spotify:track:other'));
    await vi.advanceTimersByTimeAsync(400);
    expect(s.player.pause).toHaveBeenCalledTimes(1);
  });

  it('skips leftovers from the song before, and accepts another release', async () => {
    const s = setup();
    s.send('ready', { device_id: 'd1' });
    s.change(state(A));
    s.controller.loadUri(B);
    await settle();
    const before = s.updates.length;
    s.change(state(A, { position: 50 }));
    expect(s.updates).toHaveLength(before);
    s.change(state('spotify:track:b-other-release'));
    expect(s.updates.at(-1)).toMatchObject({ playingURI: B, isPaused: false });
  });

  it('shows as paused when playback moves to another device', () => {
    const s = setup();
    s.change(null);
    expect(s.updates).toHaveLength(0);
    s.send('ready', { device_id: 'd1' });
    s.change(state(A));
    s.change(null);
    expect(s.updates.at(-1)?.isPaused).toBe(true);
  });

  it('pauses and resumes, unlocking sound first', async () => {
    const s = setup();
    s.controller.togglePlay();
    expect(s.player.activateElement).toHaveBeenCalled();
    expect(s.player.togglePlay).toHaveBeenCalled();
    s.player.togglePlay.mockRejectedValueOnce(new Error('no'));
    s.controller.togglePlay();
    await settle();
    expect(s.failed).toHaveBeenCalled();
  });

  it('tries a song twice before giving up', async () => {
    const s = setup();
    s.startSong.mockRejectedValueOnce(new Error('404'));
    s.send('ready', { device_id: 'd1' });
    await vi.advanceTimersByTimeAsync(1_100);
    expect(s.startSong).toHaveBeenCalledTimes(2);
    expect(s.failed).not.toHaveBeenCalled();

    s.startSong.mockRejectedValue(new Error('403'));
    s.controller.loadUri(B);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(s.failed).toHaveBeenCalledTimes(1);
  });

  it('does not retry a song that has been skipped', async () => {
    const s = setup();
    s.startSong.mockRejectedValueOnce(new Error('404'));
    s.send('ready', { device_id: 'd1' });
    s.controller.loadUri(B);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(s.startSong.mock.calls.map(([, uri]) => uri)).toEqual([A, B]);
  });

  it.each(['initialization_error', 'authentication_error', 'account_error', 'playback_error'])('fails on %s', (event) => {
    const s = setup();
    s.send(event);
    expect(s.failed).toHaveBeenCalled();
  });

  it('fails if it cannot connect, or never answers', async () => {
    const refused = setup({ connected: false });
    await settle();
    expect(refused.failed).toHaveBeenCalled();
    const silent = setup();
    await vi.advanceTimersByTimeAsync(10_100);
    expect(silent.failed).toHaveBeenCalled();
  });

  it('goes quiet once destroyed', async () => {
    const s = setup();
    s.controller.destroy();
    expect(s.player.disconnect).toHaveBeenCalled();
    s.change(state(A));
    await vi.advanceTimersByTimeAsync(10_100);
    expect(s.updates).toHaveLength(0);
    expect(s.failed).not.toHaveBeenCalled();
  });
});

describe('loadWebPlaybackSdk', () => {
  const scripts = () => document.querySelectorAll<HTMLScriptElement>(`script[src="${SDK_SCRIPT}"]`);

  it('can be tried again after failing, then loads the script once', async () => {
    const failed = loadWebPlaybackSdk();
    scripts()[0]!.dispatchEvent(new Event('error'));
    await expect(failed).rejects.toThrow("Couldn't load");
    expect(scripts()).toHaveLength(0);

    const [first, second] = [loadWebPlaybackSdk(), loadWebPlaybackSdk()];
    expect(scripts()).toHaveLength(1);
    window.Spotify = {} as SpotifySdk;
    window.onSpotifyWebPlaybackSDKReady!();
    expect(await first).toBe(window.Spotify);
    expect(await second).toBe(window.Spotify);
  });
});
