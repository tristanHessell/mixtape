import type { EmbedApi, EmbedController, PlaybackUpdate } from './embed';

/**
 * Spotify's Web Playback SDK, which plays full songs to signed-in Premium
 * listeners. It has no interface of its own and can't start a given song by
 * itself (that takes a Web API call), so it's wrapped here to behave like the
 * embedded player.
 * https://developer.spotify.com/documentation/web-playback-sdk
 */
export const SDK_SCRIPT = 'https://sdk.scdn.co/spotify-player.js';

const CONNECT_MS = 10_000;
const RETRY_MS = 1_000;
const AUTOPLAY_CHECK_MS = 300;

interface SdkTrack {
  uri: string;
  id: string | null;
}

export interface SdkState {
  paused: boolean;
  loading?: boolean;
  /** Milliseconds. */
  position: number;
  /** Milliseconds. */
  duration: number;
  track_window: { current_track: SdkTrack | null; previous_tracks: SdkTrack[] };
}

export interface SdkPlayer {
  connect(): Promise<boolean>;
  disconnect(): void;
  pause(): Promise<void>;
  togglePlay(): Promise<void>;
  /** Lets sound start later on browsers that need a press first. Call it while handling one. */
  activateElement(): Promise<void>;
  addListener(event: 'ready', handler: (device: { device_id: string }) => void): void;
  addListener(event: 'player_state_changed', handler: (state: SdkState | null) => void): void;
  addListener(
    event: 'initialization_error' | 'authentication_error' | 'account_error' | 'playback_error',
    handler: () => void,
  ): void;
}

export interface SpotifySdk {
  Player: new (options: { name: string; volume: number; getOAuthToken: (use: (token: string) => void) => void }) => SdkPlayer;
}

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: SpotifySdk;
  }
}

let loading: Promise<SpotifySdk> | undefined;

/** Loads Spotify's script the first time it's needed. A failed load can be tried again. */
export function loadWebPlaybackSdk(): Promise<SpotifySdk> {
  loading ??= new Promise<SpotifySdk>((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve(window.Spotify!);
    const script = document.createElement('script');
    script.src = SDK_SCRIPT;
    script.async = true;
    script.onerror = () => {
      script.remove();
      loading = undefined;
      reject(new Error("Couldn't load Spotify's Web Playback SDK"));
    };
    document.head.append(script);
  });
  return loading;
}

interface Deps {
  getToken: () => Promise<string | undefined>;
  /** Starts a song on one of the listener's devices. */
  startSong: (deviceId: string, uri: string) => Promise<void>;
}

export function webPlaybackApi(sdk: SpotifySdk, deps: Deps): EmbedApi {
  return {
    full: true,
    createController(slot, options, callback) {
      slot.remove();
      callback(new WebPlaybackController(sdk, deps, options.uri));
    },
  };
}

type Handler = (event?: { data: PlaybackUpdate }) => void;

class WebPlaybackController implements EmbedController {
  private readonly player: SdkPlayer;
  private readonly handlers: Record<string, Handler[]> = {};
  private readonly connectTimer: ReturnType<typeof setTimeout>;
  private deviceId: string | undefined;
  private closed = false;
  /** Goes up with each song asked for, so late answers about earlier ones can be ignored. */
  private request = 0;
  /** play() is called more than once per song, but must only start it once. */
  private asked = false;
  /** What Spotify is really playing for this request. It can be another release of the same song. */
  private actualUri: string | undefined;
  private lastUri: string | undefined;
  private started = false;
  private finished = false;

  constructor(
    sdk: SpotifySdk,
    private readonly deps: Deps,
    private uri: string,
  ) {
    this.player = new sdk.Player({
      name: 'Mixtape',
      volume: 0.8,
      getOAuthToken: (use) => {
        deps.getToken().then(
          (token) => (token ? use(token) : this.fail()),
          () => this.fail(),
        );
      },
    });
    this.connectTimer = setTimeout(() => this.fail(), CONNECT_MS);
    this.player.addListener('ready', ({ device_id }) => {
      clearTimeout(this.connectTimer);
      const reconnected = this.deviceId !== undefined;
      this.deviceId = device_id;
      if (!reconnected) this.emit('ready');
    });
    this.player.addListener('player_state_changed', (state) => this.onState(state));
    for (const event of ['initialization_error', 'authentication_error', 'account_error', 'playback_error'] as const) {
      this.player.addListener(event, () => this.fail());
    }
    this.player.connect().then(
      (connected) => !connected && this.fail(),
      () => this.fail(),
    );
  }

  addListener(event: string, handler: (event: never) => void): void {
    (this.handlers[event] ??= []).push(handler as Handler);
  }

  loadUri(uri: string): void {
    this.uri = uri;
    this.request++;
    this.asked = false;
    this.actualUri = undefined;
    this.started = false;
    this.finished = false;
    queueMicrotask(() => this.emit('ready'));
  }

  play(): void {
    if (this.asked) return;
    this.asked = true;
    void this.start(this.request);
  }

  togglePlay(): void {
    void this.player.activateElement();
    if (this.finished) {
      this.loadUri(this.uri);
      return;
    }
    this.player.togglePlay().catch(() => this.fail());
  }

  destroy(): void {
    this.closed = true;
    clearTimeout(this.connectTimer);
    this.player.disconnect();
  }

  private async start(request: number): Promise<void> {
    const current = () => !this.closed && request === this.request;
    try {
      await this.deps.startSong(this.deviceId!, this.uri);
    } catch {
      // Spotify can take a moment to recognise a new device.
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      if (!current()) return;
      try {
        await this.deps.startSong(this.deviceId!, this.uri);
      } catch {
        if (current()) this.fail();
      }
    }
  }

  private onState(state: SdkState | null): void {
    if (this.closed || this.finished) return;
    const track = state?.track_window.current_track;
    if (!state || !track) {
      // The listener moved playback to another device.
      if (this.started) this.update({ isPaused: true });
      return;
    }
    const previousUri = this.lastUri;
    this.lastUri = track.uri;
    if (this.actualUri === undefined) {
      // Skip leftovers from the song before.
      if (track.uri !== this.uri && track.uri === previousUri) return;
      this.actualUri = track.uri;
    }
    if (this.started) {
      // There's no "ended" event. A finished song goes back to the start and joins the previous tracks...
      const rewound =
        state.paused && state.position === 0 && state.track_window.previous_tracks.some((p) => p.uri === track.uri);
      // ...or Spotify's Autoplay setting carries on with a song of its own choosing.
      const movedOn = track.uri !== this.actualUri;
      if (rewound || movedOn) return this.finish(movedOn);
    }
    if (!state.paused) this.started = true;
    this.update({
      isPaused: state.paused,
      isBuffering: state.loading ?? false,
      duration: state.duration,
      position: state.position,
    });
  }

  private finish(movedOn: boolean): void {
    this.finished = true;
    // As the embedded player does it: at its full length, and not paused.
    this.update({ isPaused: false, duration: 1, position: 1 });
    if (!movedOn) return;
    const request = this.request;
    setTimeout(() => {
      // Nothing came next, so stop Spotify's own choice.
      if (!this.closed && request === this.request) this.player.pause().catch(() => {});
    }, AUTOPLAY_CHECK_MS);
  }

  private update(data: Partial<PlaybackUpdate>): void {
    this.emit('playback_update', {
      data: { playingURI: this.uri, isPaused: true, isBuffering: false, duration: 0, position: 0, ...data },
    });
  }

  private fail(): void {
    this.emit('failed');
  }

  private emit(event: string, payload?: { data: PlaybackUpdate }): void {
    if (!this.closed) this.handlers[event]?.forEach((handler) => handler(payload));
  }
}
