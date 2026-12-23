import type { Page } from '@playwright/test';
import LZString from 'lz-string';

const { compressToEncodedURIComponent } = LZString;

const cover = (color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="${color}"/><circle cx="150" cy="150" r="60" fill="#fff" opacity=".6"/></svg>`;

const COVERS: Record<string, string> = { a: '#c2410c', b: '#2457d6', c: '#14833b', d: '#7c3aed' };

const img = (key: string) => [{ url: `https://i.scdn.co/image/${key}` }];

const track = (id: string, name: string, artists: string[], ms: number, coverKey: string) => ({
  item: {
    id,
    name,
    type: 'track',
    duration_ms: ms,
    artists: artists.map((n) => ({ name: n })),
    album: { name: 'Album', images: img(coverKey) },
    external_urls: { spotify: `https://open.spotify.com/track/${id}` },
  },
});

export const playlistsResponse = {
  items: [
    { id: 'p1', name: 'Road trip 2019', images: img('a'), external_urls: { spotify: 'https://open.spotify.com/playlist/p1' }, owner: { id: 'me' }, collaborative: false, items: { total: 4 } },
    { id: 'p2', name: 'Rainy Sundays', images: img('b'), external_urls: { spotify: 'https://open.spotify.com/playlist/p2' }, owner: { id: 'me' }, collaborative: false, items: { total: 12 } },
    { id: 'p3', name: 'Songs for Sam', images: null, external_urls: { spotify: 'https://open.spotify.com/playlist/p3' }, owner: { id: 'me' }, collaborative: false, items: { total: 7 } },
  ],
  next: null,
};

export const tracksResponse = {
  items: [
    track('t1', 'Dancing in the Kitchen', ['The Lamplighters'], 187_000, 'a'),
    track('t2', 'Highway Postcards', ['Juniper', 'Rowan Vale'], 242_500, 'b'),
    track('t3', 'Petrol Station Sunrise', ['Mona Fields'], 201_000, 'c'),
    track('t4', 'Last Exit Before the Coast', ['Hollow Pines'], 315_000, 'd'),
  ],
  next: null,
};

/** Fake every Spotify host the app talks to, so tests are offline and stable. */
export async function mockSpotify(page: Page) {
  await page.route('https://i.scdn.co/image/*', (route) => {
    const key = route.request().url().split('/').pop() ?? 'a';
    return route.fulfill({ contentType: 'image/svg+xml', body: cover(COVERS[key] ?? '#999') });
  });
  await page.route('https://api.spotify.com/v1/me', (route) => route.fulfill({ json: { id: 'me' } }));
  await page.route('https://api.spotify.com/v1/me/playlists*', (route) => route.fulfill({ json: playlistsResponse }));
  await page.route('https://api.spotify.com/v1/playlists/*/items*', (route) => route.fulfill({ json: tracksResponse }));
  await page.route('https://accounts.spotify.com/api/token', (route) =>
    route.fulfill({ json: { access_token: 'e2e-access', refresh_token: 'e2e-refresh', expires_in: 3600 } }),
  );
}

export async function signIn(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'mixtape:spotify:token',
      JSON.stringify({ accessToken: 'e2e-access', refreshToken: 'e2e-refresh', expiresAt: Date.now() + 3_600_000 }),
    );
  });
}

export const savedMixtape = {
  id: 'mix-1',
  title: 'For the long drive',
  description: 'Every song from the summer we drove the coast road with the windows down.',
  recipient: 'Sam',
  sender: 'Alex',
  playlist: { id: 'p1', name: 'Road trip 2019', spotifyUrl: 'https://open.spotify.com/playlist/p1', imageUrl: 'https://i.scdn.co/image/a' },
  tracks: tracksResponse.items.map(({ item: t }) => ({
    id: t.id,
    name: t.name,
    artists: t.artists.map((a) => a.name),
    album: t.album.name,
    durationMs: t.duration_ms,
    spotifyUrl: t.external_urls.spotify,
    imageUrl: t.album.images[0]!.url,
  })),
  notes: {
    t1: { text: 'You sang this into a wooden spoon every single morning.' },
    t3: { text: 'The 5am stop where we watched the sun come up over the pumps.' },
  },
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

export async function seedMixtape(page: Page, mixtape = savedMixtape) {
  await page.addInitScript((m) => {
    localStorage.setItem('mixtape:mixtapes:v1', JSON.stringify({ [m.id]: m }));
  }, mixtape);
}

export function shareHash(mixtape = savedMixtape) {
  return compressToEncodedURIComponent(
    JSON.stringify({
      v: 1,
      id: mixtape.id,
      title: mixtape.title,
      description: mixtape.description,
      recipient: mixtape.recipient,
      sender: mixtape.sender,
      playlist: mixtape.playlist,
      tracks: mixtape.tracks.map((t) => ({ ...t, note: (mixtape.notes as Record<string, { text: string }>)[t.id]?.text ?? '' })),
      omittedVoiceMemos: 0,
    }),
  );
}
