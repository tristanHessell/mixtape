import type { EmbedApi, EmbedController, PlaybackUpdate } from '../lib/spotify/embed';

const DURATION = 29_713;

/** Behaves like Spotify's player did when tested for real in December 2026. */
export function fakeEmbed({ autoplay = true, full = false } = {}) {
  let uri = '';
  let paused = true;
  let element: HTMLElement | undefined;
  const ready: Array<() => void> = [];
  const failed: Array<() => void> = [];
  const update: Array<(event: { data: PlaybackUpdate }) => void> = [];
  const send = (data: Partial<PlaybackUpdate> = {}) =>
    update.forEach((f) =>
      f({ data: { playingURI: uri, isPaused: paused, isBuffering: false, duration: DURATION, position: 0, ...data } }),
    );
  const loaded: string[] = [];
  const load = (next: string) => {
    uri = next;
    paused = true;
    loaded.push(next);
    // It says it's ready again after every song it loads.
    queueMicrotask(() => ready.forEach((f) => f()));
  };
  const controller = {
    loadUri: vi.fn(load),
    play: vi.fn(() => {
      // Each song starts with a placeholder that claims to be playing.
      send({ playingURI: '', isPaused: false, isBuffering: true, duration: 0 });
      paused = !autoplay;
      send();
    }),
    togglePlay: vi.fn(() => {
      paused = !paused;
      send({ position: 1500 });
    }),
    destroy: vi.fn(() => element?.remove()),
    addListener: (event: string, handler: never) => (event === 'ready' ? ready : event === 'failed' ? failed : update).push(handler),
  } as unknown as EmbedController;
  const api: EmbedApi = {
    full,
    createController: vi.fn((slot, options, callback) => {
      if (full) slot.remove();
      else {
        element = document.createElement('iframe');
        slot.replaceWith(element);
      }
      callback(controller);
      load(options.uri);
    }),
  };
  return {
    api,
    controller,
    /** The full-song player gives up. */
    fail: () => failed.forEach((f) => f()),
    /** Every URI loaded so far. */
    loaded,
    send,
    /** A finished song sits at its full length and isn't marked as paused. */
    finish: () => send({ isPaused: false, position: DURATION }),
  };
}
