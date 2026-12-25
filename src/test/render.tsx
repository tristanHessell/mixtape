import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import axe from 'axe-core';
import type { ReactElement } from 'react';
import { ServicesProvider, type Services } from '../lib/services';
import { LocalStorageMixtapeRepository } from '../lib/storage';
import type { ShareClient } from '../lib/shareClient';
import { toShared } from '../lib/share';
import type { SpotifyAuth } from '../lib/spotify/auth';
import type { SpotifyClient } from '../lib/spotify/api';
import { fakeEmbed } from './embed';
import { makeMixtape, playlists, tracks } from './fixtures';

export const SHARE_ID = 'abcdefgh12345678';

export function fakeServices(overrides: Partial<Services> = {}) {
  const auth = {
    isConfigured: true,
    isLoggedIn: vi.fn(() => true),
    canStream: vi.fn(() => false),
    takeReturnPath: vi.fn(() => undefined),
    logout: vi.fn(),
    beginLogin: vi.fn(async () => 'https://accounts.spotify.com/authorize?x=1'),
    completeLogin: vi.fn(async () => ({ accessToken: 'a', expiresAt: 0 })),
    getAccessToken: vi.fn(async () => 'token'),
  } as unknown as SpotifyAuth;
  const spotify = {
    getMyPlaylists: vi.fn(async () => ({ playlists, followedCount: 0 })),
    getPlaylistTracks: vi.fn(async () => tracks),
    getPlaylist: vi.fn(async () => playlists[0]),
  } as unknown as SpotifyClient;
  const shares = {
    get: vi.fn(async () => toShared(makeMixtape())),
    publish: vi.fn(async () => SHARE_ID),
    remove: vi.fn(async () => {}),
    memoUrl: (id: string, hash: string) => `/api/shares/${id}/memos/${hash}`,
  } as unknown as ShareClient;
  return {
    repository: new LocalStorageMixtapeRepository(),
    auth,
    spotify,
    shares,
    loadPlayer: vi.fn(async () => fakeEmbed().api),
    redirect: vi.fn(),
    ...overrides,
  } satisfies Services;
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search + location.hash}</div>;
}

export function renderRoute(
  ui: ReactElement,
  { path = '/', route = '/', services = fakeServices() }: { path?: string; route?: string; services?: Services } = {},
) {
  const result = render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path={path} element={ui} />
          <Route path="*" element={null} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </ServicesProvider>,
  );
  return { ...result, services };
}

/** Fails with a readable list if axe finds WCAG A/AA violations. */
export async function expectNoAxeViolations(container: Element) {
  const results = await axe.run(container, {
    iframes: false, // jsdom doesn't run them; Playwright checks those pages
    runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'],
    rules: { region: { enabled: false }, 'color-contrast': { enabled: false } }, // checked in Playwright
  });
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}
