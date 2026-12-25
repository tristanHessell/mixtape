import { fetchWithRetry } from '../http';
import type { PlaylistSummary, Track } from '../types';

export const API_BASE = 'https://api.spotify.com/v1';

export class SpotifyApiError extends Error {
  constructor(
    readonly status: number,
    message = `Spotify request failed (${status})`,
  ) {
    super(message);
    this.name = 'SpotifyApiError';
  }
}

interface Image {
  url: string;
}
interface Paged<T> {
  items: T[];
  next: string | null;
}
interface ApiPlaylist {
  id: string;
  name: string;
  images?: Image[] | null;
  external_urls: { spotify: string };
  owner?: { id: string };
  collaborative?: boolean;
  items?: { total: number };
  /** The name for `items` before Spotify's February 2026 API changes. */
  tracks?: { total: number };
}
interface ApiTrack {
  id: string | null;
  name: string;
  duration_ms: number;
  artists: Array<{ name: string }>;
  album: { name: string; images?: Image[] };
  external_urls: { spotify: string };
  type?: string;
}
interface ApiPlaylistItem {
  item?: ApiTrack | null;
  /** The name for `item` before Spotify's February 2026 API changes. */
  track?: ApiTrack | null;
}

export interface MyPlaylists {
  /** Playlists the user owns or collaborates on. */
  playlists: PlaylistSummary[];
  /** How many were left out because the user only follows them. */
  followedCount: number;
}

function pickImage(images: Image[] | null | undefined): { imageUrl?: string } {
  const url = images?.[0]?.url;
  return url ? { imageUrl: url } : {};
}

export function toPlaylistSummary(p: ApiPlaylist): PlaylistSummary {
  return {
    id: p.id,
    name: p.name,
    trackCount: p.items?.total ?? p.tracks?.total ?? 0,
    spotifyUrl: p.external_urls.spotify,
    ...pickImage(p.images),
  };
}

export function toTrack(t: ApiTrack): Track | undefined {
  // Local files and removed tracks have no id; episodes aren't songs.
  if (!t.id || (t.type && t.type !== 'track')) return undefined;
  return {
    id: t.id,
    name: t.name,
    artists: t.artists.map((a) => a.name),
    album: t.album.name,
    durationMs: t.duration_ms,
    spotifyUrl: t.external_urls.spotify,
    ...pickImage(t.album.images),
  };
}

export class SpotifyClient {
  constructor(
    private readonly getToken: () => Promise<string | undefined>,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  private async get<T>(url: string): Promise<T> {
    const token = await this.getToken();
    if (!token) throw new SpotifyApiError(401, 'Not signed in to Spotify');
    const response = await fetchWithRetry(this.fetchFn, url.startsWith('http') ? url : `${API_BASE}${url}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new SpotifyApiError(response.status);
    return (await response.json()) as T;
  }

  /** Plays a song on one of the listener's devices. Needs Premium. */
  async startSong(deviceId: string, uri: string): Promise<void> {
    const token = await this.getToken();
    if (!token) throw new SpotifyApiError(401, 'Not signed in to Spotify');
    const response = await this.fetchFn(`${API_BASE}/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ uris: [uri] }),
    });
    if (!response.ok) throw new SpotifyApiError(response.status);
  }

  private async getAll<T>(firstUrl: string): Promise<T[]> {
    const items: T[] = [];
    let url: string | null = firstUrl;
    while (url) {
      const page: Paged<T> = await this.get<Paged<T>>(url);
      items.push(...page.items);
      url = page.next;
    }
    return items;
  }

  /** Spotify only gives out the songs of playlists you own or collaborate on, so followed ones are left out. */
  async getMyPlaylists(): Promise<MyPlaylists> {
    const [me, entries] = await Promise.all([
      this.get<{ id: string }>('/me'),
      this.getAll<ApiPlaylist | null>('/me/playlists?limit=50'),
    ]);
    const all = entries.filter((p): p is ApiPlaylist => p !== null);
    const usable = all.filter((p) => p.owner?.id === me.id || p.collaborative);
    return { playlists: usable.map(toPlaylistSummary), followedCount: all.length - usable.length };
  }

  async getPlaylist(id: string): Promise<PlaylistSummary> {
    return toPlaylistSummary(await this.get<ApiPlaylist>(`/playlists/${encodeURIComponent(id)}`));
  }

  async getPlaylistTracks(id: string): Promise<Track[]> {
    const items = await this.getAll<ApiPlaylistItem>(`/playlists/${encodeURIComponent(id)}/items?limit=50`);
    return items
      .map((item) => item.item ?? item.track)
      .filter((t): t is ApiTrack => !!t)
      .map(toTrack)
      .filter((t): t is Track => t !== undefined);
  }
}
