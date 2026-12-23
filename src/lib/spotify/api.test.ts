import { SpotifyApiError, SpotifyClient, toPlaylistSummary, toTrack } from './api';

function json(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

const apiTrack = (id: string | null, extra: object = {}) => ({
  id,
  name: `Song ${id}`,
  duration_ms: 1000,
  artists: [{ name: 'A' }, { name: 'B' }],
  album: { name: 'Album', images: [{ url: 'https://img/1' }] },
  external_urls: { spotify: `https://open.spotify.com/track/${id}` },
  ...extra,
});

describe('mapping', () => {
  it('maps playlists, with either tracks or items totals', () => {
    expect(
      toPlaylistSummary({ id: 'p', name: 'P', images: null, external_urls: { spotify: 'u' }, tracks: { total: 3 } }),
    ).toEqual({ id: 'p', name: 'P', trackCount: 3, spotifyUrl: 'u' });
    expect(
      toPlaylistSummary({ id: 'p', name: 'P', images: [{ url: 'i' }], external_urls: { spotify: 'u' }, items: { total: 2 } }),
    ).toMatchObject({ trackCount: 2, imageUrl: 'i' });
    expect(toPlaylistSummary({ id: 'p', name: 'P', external_urls: { spotify: 'u' } }).trackCount).toBe(0);
  });

  it('maps tracks and skips local files and episodes', () => {
    expect(toTrack(apiTrack('1'))).toEqual({
      id: '1',
      name: 'Song 1',
      artists: ['A', 'B'],
      album: 'Album',
      durationMs: 1000,
      spotifyUrl: 'https://open.spotify.com/track/1',
      imageUrl: 'https://img/1',
    });
    expect(toTrack(apiTrack(null))).toBeUndefined();
    expect(toTrack(apiTrack('e', { type: 'episode' }))).toBeUndefined();
    expect(toTrack(apiTrack('2', { album: { name: 'X' } }))?.imageUrl).toBeUndefined();
  });
});

describe('SpotifyClient', () => {
  it('pages through my playlists with the bearer token', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(
        json({
          items: [{ id: 'a', name: 'A', external_urls: { spotify: 'u' }, tracks: { total: 1 } }, null],
          next: 'https://api.spotify.com/v1/me/playlists?offset=50',
        }),
      )
      .mockResolvedValueOnce(json({ items: [{ id: 'b', name: 'B', external_urls: { spotify: 'u' } }], next: null }));
    const client = new SpotifyClient(async () => 'TOKEN', fetchFn);

    const playlists = await client.getMyPlaylists();
    expect(playlists.map((p) => p.id)).toEqual(['a', 'b']);
    expect(fetchFn.mock.calls[0]![0]).toBe('https://api.spotify.com/v1/me/playlists?limit=50');
    expect(fetchFn.mock.calls[0]![1]).toEqual({ headers: { Authorization: 'Bearer TOKEN' } });
    expect(fetchFn.mock.calls[1]![0]).toBe('https://api.spotify.com/v1/me/playlists?offset=50');
  });

  it('gets playlist tracks from either track or item fields', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      json({ items: [{ track: apiTrack('1') }, { item: apiTrack('2') }, { track: null }, { track: apiTrack(null) }], next: null }),
    );
    const client = new SpotifyClient(async () => 'T', fetchFn);
    expect((await client.getPlaylistTracks('p/1')).map((t) => t.id)).toEqual(['1', '2']);
    expect(fetchFn.mock.calls[0]![0]).toBe('https://api.spotify.com/v1/playlists/p%2F1/tracks?limit=100');
  });

  it('gets one playlist', async () => {
    const client = new SpotifyClient(async () => 'T', vi.fn().mockResolvedValue(json({ id: 'x', name: 'X', external_urls: { spotify: 'u' } })));
    expect((await client.getPlaylist('x')).name).toBe('X');
  });

  it('throws on HTTP errors and when signed out', async () => {
    await expect(new SpotifyClient(async () => 'T', vi.fn().mockResolvedValue(json({}, 500))).getMyPlaylists()).rejects.toEqual(
      new SpotifyApiError(500),
    );
    await expect(new SpotifyClient(async () => undefined, vi.fn()).getMyPlaylists()).rejects.toMatchObject({ status: 401 });
  });

  it('uses global fetch by default', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json({ items: [], next: null }));
    await new SpotifyClient(async () => 'T').getMyPlaylists();
    expect(spy).toHaveBeenCalled();
  });
});
