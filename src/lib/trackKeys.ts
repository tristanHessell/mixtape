import type { Track } from './types';

/**
 * A key for each entry in a track list, in order. A playlist can hold the same
 * song more than once, and each copy needs its own note. The first copy keeps
 * the plain track id, so notes saved before copies were told apart still match.
 */
export function trackKeys(tracks: ReadonlyArray<Pick<Track, 'id'>>): string[] {
  const seen = new Map<string, number>();
  return tracks.map(({ id }) => {
    const copy = (seen.get(id) ?? 0) + 1;
    seen.set(id, copy);
    return copy === 1 ? id : `${id}-${copy}`;
  });
}
