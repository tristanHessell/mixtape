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
  tracks?: { total: number };
  items?: { total: number };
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
  track?: ApiTrack | null;
  item?: ApiTrack | null;
}

function pickImage(images: Image[] | null | undefined): { imageUrl?: string } {
  const url = images?.[0]?.url;
  return url ? { imageUrl: url } : {};
}

export function toPlaylistSummary(p: ApiPlaylist): PlaylistSummary {
  return {
    id: p.id,
    name: p.name,
    trackCount: p.tracks?.total ?? p.items?.total ?? 0,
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
    const response = await this.fetchFn(url.startsWith('http') ? url : `${API_BASE}${url}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new SpotifyApiError(response.status);
    return (await response.json()) as T;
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

  async getMyPlaylists(): Promise<PlaylistSummary[]> {
    const playlists = await this.getAll<ApiPlaylist | null>('/me/playlists?limit=50');
    return playlists.filter((p): p is ApiPlaylist => p !== null).map(toPlaylistSummary);
  }

  async getPlaylist(id: string): Promise<PlaylistSummary> {
    return toPlaylistSummary(await this.get<ApiPlaylist>(`/playlists/${encodeURIComponent(id)}`));
  }

  async getPlaylistTracks(id: string): Promise<Track[]> {
    const items = await this.getAll<ApiPlaylistItem>(`/playlists/${encodeURIComponent(id)}/tracks?limit=100`);
    return items
      .map((item) => item.track ?? item.item)
      .filter((t): t is ApiTrack => !!t)
      .map(toTrack)
      .filter((t): t is Track => t !== undefined);
  }
}
