/**
 * Spotify's embedded player, which works for anyone: listeners logged in to
 * Spotify in this browser hear full songs, and everyone else hears a preview.
 * https://developer.spotify.com/documentation/embeds/references/iframe-api
 */
export const EMBED_SCRIPT = 'https://open.spotify.com/embed/iframe-api/v1';

export interface PlaybackUpdate {
  playingURI?: string;
  isPaused: boolean;
  isBuffering: boolean;
  /** Milliseconds. */
  duration: number;
  /** Milliseconds. */
  position: number;
}

export interface EmbedController {
  loadUri(uri: string): void;
  play(): void;
  togglePlay(): void;
  destroy(): void;
  addListener(event: 'ready', handler: () => void): void;
  addListener(event: 'playback_update', handler: (event: { data: PlaybackUpdate }) => void): void;
  /** Only from the full-song player: it can't be used, so switch to the embedded one. */
  addListener(event: 'failed', handler: () => void): void;
}

export interface EmbedApi {
  /** Plays full songs, but has no controls of its own. */
  full?: boolean;
  /** Replaces `element` with the player's iframe. */
  createController(
    element: HTMLElement,
    options: { uri: string; width: string | number; height: string | number },
    callback: (controller: EmbedController) => void,
  ): void;
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: EmbedApi) => void;
  }
}

let loading: Promise<EmbedApi> | undefined;

/** Loads Spotify's script the first time it's needed. A failed load can be tried again. */
export function loadEmbedApi(): Promise<EmbedApi> {
  loading ??= new Promise<EmbedApi>((resolve, reject) => {
    window.onSpotifyIframeApiReady = resolve;
    const script = document.createElement('script');
    script.src = EMBED_SCRIPT;
    script.async = true;
    script.onerror = () => {
      script.remove();
      loading = undefined;
      reject(new Error("Couldn't load the Spotify player"));
    };
    document.head.append(script);
  });
  return loading;
}
