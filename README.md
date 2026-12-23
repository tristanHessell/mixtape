# Mixtape

Remember burning a friend a CD? Mixtape brings that back. Pick one of your Spotify playlists, then say why each song made the cut, as a written note, a voice memo, or both. Add liner notes for the whole thing, then send a link. You can edit your mixtapes; the friends you send them to can only read and listen.

## Features

- **Spotify sign-in** with the Authorization Code + PKCE flow. No client secret, so it runs entirely in the browser.
- **Mixtapes from playlists**: a title, who it's for, who it's from, and liner notes.
- **Per-track notes**: a written "why this song" and an optional voice memo recorded in the browser.
- **Read-only sharing**: a link that opens a friend's view with no editing controls.
- **Accessible**: semantic landmarks, a skip link, labelled controls, focus moved to the heading on navigation, visible focus, 44px targets, reduced-motion support, and axe checks in both unit and end-to-end tests.
- **Ready to translate**: every string is in [`src/i18n/locales/en.json`](src/i18n/locales/en.json) (i18next), and dates, durations and lists go through `Intl`.

## How it stores things (for now)

There's no backend yet:

- Mixtapes are saved in `localStorage` through the `MixtapeRepository` interface ([`src/lib/storage.ts`](src/lib/storage.ts)). A server-backed repository can replace `LocalStorageMixtapeRepository` without UI changes.
- A share link carries the mixtape itself, compressed into the URL fragment (`/shared#…`), which browsers never send to a server. **Voice memos are left out of share links** because they're too big for a URL. The share dialog says how many were left out. This is the first thing a backend should fix.
- Voice memos are stored as data URLs in `localStorage`, which is limited to about 5 MB. The app shows an error if storage fills up.

## Getting started

```bash
npm install
cp .env.example .env.local   # then set VITE_SPOTIFY_CLIENT_ID
npm run dev                  # http://127.0.0.1:5173
```

To set up Spotify, create an app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard). Add `http://127.0.0.1:5173/callback` and `https://<your-site>.netlify.app/callback` as redirect URIs. Apps in development mode only work for users you add to the allow-list.

Spotify only gives out the songs of playlists you own or collaborate on, so playlists you just follow aren't offered. To use one, copy its songs into a playlist of your own.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type check and production build into `dist/` |
| `npm run lint` | ESLint, including `jsx-a11y` strict rules |
| `npm test` | Vitest unit and component tests |
| `npm run test:coverage` | Unit tests with coverage. Fails below 95% statements/functions/lines or 90% branches |
| `npm run test:e2e` | Playwright on desktop (1280×800) and mobile (Pixel 7), with screenshot and axe checks |
| `npm run test:e2e:update` | Regenerate screenshot baselines |

### Screenshot tests

Baselines live in `e2e/__screenshots__/{desktop,mobile}/`. Spotify is mocked with `page.route`, and the app bundles the Inter font, so the screenshots don't change from run to run. CI runs Playwright in the official `mcr.microsoft.com/playwright` container. If your local rendering differs from CI, or a UI change is intended, run the **Update screenshots** workflow on your branch from the Actions tab. It regenerates the baselines in that container and commits them.

## Deploying to Netlify

[`netlify.toml`](netlify.toml) sets up the build (`npm run build` → `dist`), a single-page-app fallback, and security headers. In Netlify, connect the repo and set the environment variable `VITE_SPOTIFY_CLIENT_ID`.

## Project layout

```
src/
  components/   Layout, TrackHeader, VoiceMemo, ShareDialog
  pages/        Home, Callback, NewMixtape, EditMixtape, SharedMixtape, NotFound
  lib/          types, storage, share links, Spotify auth + API client, hooks
  i18n/         i18next setup and locale files
  test/         test setup, fixtures, render helpers
e2e/            Playwright specs, Spotify mocks, screenshot baselines
```

## Contributing

Commits and PR titles must follow [Conventional Commits](https://www.conventionalcommits.org/). A commit-msg hook and CI check this. `main` is protected, merges are squash-only, and the PR title becomes the commit message.
