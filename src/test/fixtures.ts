import type { Mixtape, PlaylistSummary, Track } from '../lib/types';

export const tracks: Track[] = [
  {
    id: 't1',
    name: 'Dancing in the Kitchen',
    artists: ['The Lamplighters'],
    album: 'Late Nights',
    durationMs: 187_000,
    spotifyUrl: 'https://open.spotify.com/track/t1',
    imageUrl: 'https://i.scdn.co/image/t1',
  },
  {
    id: 't2',
    name: 'Highway Postcards',
    artists: ['Juniper', 'Rowan Vale'],
    album: 'Mile Markers',
    durationMs: 242_500,
    spotifyUrl: 'https://open.spotify.com/track/t2',
  },
];

export const playlists: PlaylistSummary[] = [
  { id: 'p1', name: 'Road trip 2019', trackCount: 2, spotifyUrl: 'https://open.spotify.com/playlist/p1' },
  {
    id: 'p2',
    name: 'Rainy Sundays',
    trackCount: 14,
    spotifyUrl: 'https://open.spotify.com/playlist/p2',
    imageUrl: 'https://i.scdn.co/image/p2',
  },
];

export function makeMixtape(overrides: Partial<Mixtape> = {}): Mixtape {
  return {
    id: 'm1',
    title: 'For the long drive',
    description: 'Songs from that summer.',
    recipient: 'Sam',
    sender: 'Alex',
    playlist: { id: 'p1', name: 'Road trip 2019', spotifyUrl: 'https://open.spotify.com/playlist/p1' },
    tracks,
    notes: { t1: { text: 'You sang this every morning.' } },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}
