import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { trackKeys } from './trackKeys';
import type { Mixtape, Track } from './types';

/**
 * Without a backend, a shared mixtape travels inside the link itself (in the
 * URL fragment, so it is never sent to a server). Voice memos are too large
 * for a URL and are left out; the link says how many were dropped.
 */
export interface SharedMixtape {
  v: 1;
  id: string;
  title: string;
  description: string;
  recipient: string;
  sender: string;
  playlist: Mixtape['playlist'];
  tracks: Array<Track & { note: string }>;
  omittedVoiceMemos: number;
}

export function toShared(mixtape: Mixtape): SharedMixtape {
  const keys = trackKeys(mixtape.tracks);
  return {
    v: 1,
    id: mixtape.id,
    title: mixtape.title,
    description: mixtape.description,
    recipient: mixtape.recipient,
    sender: mixtape.sender,
    playlist: mixtape.playlist,
    tracks: mixtape.tracks.map((track, index) => ({ ...track, note: mixtape.notes[keys[index]!]?.text ?? '' })),
    omittedVoiceMemos: Object.values(mixtape.notes).filter((note) => note.voiceMemo).length,
  };
}

export function encodeShare(mixtape: Mixtape): string {
  return compressToEncodedURIComponent(JSON.stringify(toShared(mixtape)));
}

export function buildShareUrl(mixtape: Mixtape, origin: string = window.location.origin): string {
  return `${origin}/shared#${encodeShare(mixtape)}`;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isSharedTrack(value: unknown): value is SharedMixtape['tracks'][number] {
  if (!value || typeof value !== 'object') return false;
  const t = value as Record<string, unknown>;
  return (
    isString(t.id) &&
    isString(t.name) &&
    Array.isArray(t.artists) &&
    t.artists.every(isString) &&
    isString(t.album) &&
    typeof t.durationMs === 'number' &&
    isString(t.spotifyUrl) &&
    isString(t.note)
  );
}

/** Returns undefined for anything that isn't a valid shared mixtape. */
export function decodeShare(encoded: string): SharedMixtape | undefined {
  if (!encoded) return undefined;
  let data: unknown;
  try {
    const json = decompressFromEncodedURIComponent(encoded);
    if (!json) return undefined;
    data = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!data || typeof data !== 'object') return undefined;
  const d = data as Record<string, unknown>;
  const playlist = d.playlist as Record<string, unknown> | undefined;
  const valid =
    d.v === 1 &&
    isString(d.id) &&
    isString(d.title) &&
    isString(d.description) &&
    isString(d.recipient) &&
    isString(d.sender) &&
    typeof d.omittedVoiceMemos === 'number' &&
    !!playlist &&
    isString(playlist.id) &&
    isString(playlist.name) &&
    isString(playlist.spotifyUrl) &&
    Array.isArray(d.tracks) &&
    d.tracks.every(isSharedTrack);
  return valid ? (data as SharedMixtape) : undefined;
}
