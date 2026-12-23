import { trackKeys } from './trackKeys';
import type { Mixtape, Track } from './types';

/** The copy of a mixtape that friends see. The app and the server both use this shape. */
export interface SharedMixtape {
  title: string;
  description: string;
  recipient: string;
  sender: string;
  playlist: Mixtape['playlist'];
  tracks: SharedTrack[];
}

export interface SharedTrack extends Track {
  note: string;
  /** SHA-256 of the recording, which is also its name on the server. */
  voiceMemo?: string;
}

export const SHARE_ID = /^[A-Za-z0-9]{16}$/;
export const MEMO_HASH = /^[0-9a-f]{64}$/;

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** `memoHashes` maps a track key to the hash of its voice memo. */
export function toShared(mixtape: Mixtape, memoHashes: ReadonlyMap<string, string> = new Map()): SharedMixtape {
  const keys = trackKeys(mixtape.tracks);
  return {
    title: mixtape.title,
    description: mixtape.description,
    recipient: mixtape.recipient,
    sender: mixtape.sender,
    playlist: mixtape.playlist,
    tracks: mixtape.tracks.map((track, index) => {
      const key = keys[index]!;
      const voiceMemo = memoHashes.get(key);
      return { ...track, note: mixtape.notes[key]?.text ?? '', ...(voiceMemo ? { voiceMemo } : {}) };
    }),
  };
}

export function buildShareUrl(id: string, origin: string = window.location.origin): string {
  return `${origin}/s/${id}`;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

/** Links and images end up in a friend's browser, so only let safe addresses through. */
function isSpotifyUrl(value: unknown): value is string {
  return isString(value) && value.startsWith('https://open.spotify.com/');
}

function image(value: unknown): { imageUrl?: string } {
  return isString(value) && value.startsWith('https://') ? { imageUrl: value } : {};
}

function parseTrack(value: unknown): SharedTrack | undefined {
  if (!isRecord(value)) return undefined;
  const { id, name, artists, album, durationMs, spotifyUrl, imageUrl, note, voiceMemo } = value;
  if (!isString(id) || !isString(name) || !isString(album) || !isString(note)) return undefined;
  if (!Array.isArray(artists) || !artists.every(isString)) return undefined;
  if (typeof durationMs !== 'number' || !isSpotifyUrl(spotifyUrl)) return undefined;
  if (voiceMemo !== undefined && !(isString(voiceMemo) && MEMO_HASH.test(voiceMemo))) return undefined;
  return { id, name, artists, album, durationMs, spotifyUrl, note, ...image(imageUrl), ...(voiceMemo ? { voiceMemo } : {}) };
}

/** Checks untrusted data and keeps only known fields. Undefined if it isn't a shared mixtape. */
export function parseShared(value: unknown): SharedMixtape | undefined {
  if (!isRecord(value) || !isRecord(value.playlist) || !Array.isArray(value.tracks)) return undefined;
  const { title, description, recipient, sender, playlist } = value;
  if (!isString(title) || !isString(description) || !isString(recipient) || !isString(sender)) return undefined;
  if (!isString(playlist.id) || !isString(playlist.name) || !isSpotifyUrl(playlist.spotifyUrl)) return undefined;
  const tracks = value.tracks.map(parseTrack);
  if (!tracks.every((t) => t !== undefined)) return undefined;
  return {
    title,
    description,
    recipient,
    sender,
    playlist: { id: playlist.id, name: playlist.name, spotifyUrl: playlist.spotifyUrl, ...image(playlist.imageUrl) },
    tracks,
  };
}
