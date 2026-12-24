import type { EmbedApi } from './embed';

export type LoadPlayer = (options?: { clipsOnly?: boolean }) => Promise<EmbedApi>;

interface Options {
  canStream: () => boolean;
  loadFull: () => Promise<EmbedApi>;
  loadEmbed: () => Promise<EmbedApi>;
}

/**
 * Picks full songs for listeners signed in to Mixtape, and Spotify's embedded
 * player for everyone else. After full songs fail once (no Premium, say), it
 * stays with the embedded player until the page is reloaded.
 */
export function createPlayerLoader({ canStream, loadFull, loadEmbed }: Options): LoadPlayer {
  let fullFailed = false;
  return async ({ clipsOnly = false } = {}) => {
    if (clipsOnly) fullFailed = true;
    if (fullFailed || !canStream()) return loadEmbed();
    try {
      return await loadFull();
    } catch {
      return loadEmbed();
    }
  };
}
