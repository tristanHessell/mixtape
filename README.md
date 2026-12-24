# Mixtape

Remember burning a friend a CD? Mixtape brings that back. Pick one of your Spotify playlists, then say why each song made the cut in a written note. Add liner notes for the whole thing, then send a link. You can edit your mixtapes; the friends you send them to can only read and listen.

## Features

- **Spotify sign-in** with the Authorization Code + PKCE flow. No client secret, so it runs entirely in the browser.
- **Mixtapes from playlists**: a title, who it's for, who it's from, and liner notes.
- **Per-track notes**: a written "why this song".
- **Voice memos** (hidden for now): recorded in the browser and included in share links. Set `VITE_VOICE_MEMOS=true` and rebuild to turn them on. While they're off, memos already recorded stay in the browser and aren't shared.
- **Songs play in the page.** The player loads only when someone presses play.
  - Listeners who sign in through Mixtape with Spotify Premium hear full songs, using Spotify's [Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk). While your Spotify app is limited to an allow-list, they must be on it.
  - Everyone else gets [Spotify's embedded player](https://developer.spotify.com/documentation/embeds): full songs if they're logged in to Spotify in the same browser, clips of about 30 seconds if not. It also takes over if the SDK can't be used.
- **Read-only sharing**: a short link that opens a friend's view, with your notes but no editing controls.
- **Accessible**: semantic landmarks, a skip link, labelled controls, focus moved to the heading on navigation, visible focus, 44px targets, reduced-motion support, and axe checks in both unit and end-to-end tests.
- **Ready to translate**: every string is in [`src/i18n/locales/en.json`](src/i18n/locales/en.json) (i18next), and dates, durations and lists go through `Intl`.

## How it stores things

- **Your mixtapes** are saved in your browser's `localStorage` through the `MixtapeRepository` interface ([`src/lib/storage.ts`](src/lib/storage.ts)). That's limited to about 5 MB, voice memos included. The app shows an error if it fills up.
- **Shared copies** are saved online only when you choose **Create link**. The link is short (`/s/<id>`) and includes voice memos if they're turned on. It stays the same when you update the shared copy, and stops working when you stop sharing or delete the mixtape.

### The share API

A Netlify Function ([`netlify/functions/shares.ts`](netlify/functions/shares.ts)) stores shared copies in [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/). The logic is in [`server/shares.ts`](server/shares.ts).

- Anyone with the link can read it. Ids are random and pages are marked `noindex`, but there's no password.
- Publishing, updating and removing need a Spotify access token. The server asks Spotify whose it is, stores that user id with the share, and lets only that user change it. The token isn't stored.
- Voice memos can be up to 4 MB each, and requests are rate limited.

## Getting started

```bash
npm install
cp .env.example .env.local   # then set VITE_SPOTIFY_CLIENT_ID
npm run dev                  # http://127.0.0.1:5173
```

The dev server also runs the share API, with its own local storage in `.netlify/`, so links made locally only work locally.

To set up Spotify, create an app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard). Add `http://127.0.0.1:5173/callback` and `https://<your-site>.netlify.app/callback` as redirect URIs. Apps in development mode only work for users you add to the allow-list, and that includes friends who sign in to hear full songs. If the dashboard asks which APIs you'll use, choose the Web API and the Web Playback SDK. Anyone who connected Spotify before full songs were added needs to sign in again to allow them.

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

[`netlify.toml`](netlify.toml) sets up the build (`npm run build` → `dist`), a single-page-app fallback, and security headers. In Netlify, connect the repo and set the environment variable `VITE_SPOTIFY_CLIENT_ID`. The share API and its storage need no extra setup.

## Project layout

```
src/
  components/   Layout, TrackHeader, Player, VoiceMemo, ShareDialog
  pages/        Home, Callback, NewMixtape, EditMixtape, SharedMixtape, NotFound
  lib/          types, storage, share client, Spotify auth + API client, hooks
  i18n/         i18next setup and locale files
  test/         test setup, fixtures, render helpers
server/         share API logic and tests
netlify/        the Netlify Function that serves it
e2e/            Playwright specs, Spotify mocks, screenshot baselines
```

## Contributing

Commits and PR titles must follow [Conventional Commits](https://www.conventionalcommits.org/). A commit-msg hook and CI check this. `main` is protected, merges are squash-only, and the PR title becomes the commit message.
