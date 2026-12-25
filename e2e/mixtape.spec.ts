import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { SHARE_ID, fakeServer, mockShares, sharedMixtape, type FakeServer } from './fixtures/shares';
import { mockSpotify, playlistsResponse, savedMixtape, seedMixtape, signIn } from './fixtures/spotify';

async function expectAccessible(page: import('@playwright/test').Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

let server: FakeServer;

test.beforeEach(async ({ page }) => {
  server = fakeServer();
  await mockShares(page, server);
  await mockSpotify(page);
});

test.describe('signed out', () => {
  test('home page invites you to connect Spotify', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'My mixtapes' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect Spotify' })).toBeVisible();
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('home-signed-out.png', { fullPage: true });
  });

  test('connect sends you to Spotify with PKCE', async ({ page }) => {
    await page.route('https://accounts.spotify.com/authorize*', (route) => route.fulfill({ body: 'spotify consent' }));
    await page.goto('/');
    await page.getByRole('button', { name: 'Connect Spotify' }).click();
    await page.waitForURL(/accounts\.spotify\.com\/authorize/);
    const url = new URL(page.url());
    expect(url.searchParams.get('client_id')).toBe('e2e-test-client-id');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toMatch(/\/callback$/);
  });

  test('callback exchanges the code and shows your playlists', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      sessionStorage.setItem('mixtape:spotify:verifier', 'v'.repeat(64));
      sessionStorage.setItem('mixtape:spotify:state', 'st');
    });
    await page.goto('/callback?code=abc&state=st');
    await expect(page).toHaveURL(/\/new$/);
    await expect(page.getByRole('button', { name: /Road trip 2019/ })).toBeVisible();
  });
});

test.describe('making a mixtape', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('pick a playlist, write notes, and share', async ({ page, context, browserName }) => {
    await page.goto('/new');
    await expect(page.getByRole('button', { name: /Rainy Sundays/ })).toBeVisible();
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('choose-playlist.png', { fullPage: true });

    await page.getByRole('button', { name: /Road trip 2019/ }).click();
    await expect(page).toHaveURL(/\/mixtapes\/.+/);
    await expect(page.getByRole('heading', { level: 1, name: 'Road trip 2019' })).toBeFocused();

    await page.getByLabel('Title').fill('For the long drive');
    await page.getByLabel('For', { exact: true }).fill('Sam');
    await page.getByLabel('From', { exact: true }).fill('Alex');
    await page.getByLabel('Liner notes').fill('That summer on the coast road.');
    await page.getByLabel('Why Highway Postcards?').fill('Our song for every toll booth.');
    await expect(page.getByText('All changes saved')).toBeVisible();

    // Survives a reload: it's saved in this browser.
    await page.reload();
    await expect(page.getByLabel('Why Highway Postcards?')).toHaveValue('Our song for every toll booth.');

    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByRole('button', { name: 'Share' }).click();
    const dialog = page.getByRole('dialog', { name: 'Share this mixtape' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Create link' }).click();
    await expect(dialog.getByLabel('Share link')).toBeFocused();
    await dialog.getByRole('button', { name: 'Copy link' }).click();
    await expect(dialog.getByText('Link copied')).toBeVisible();
    const shareUrl = await dialog.getByLabel('Share link').inputValue();
    expect(new URL(shareUrl).pathname).toBe(`/s/${SHARE_ID}`);

    // A friend opening the link sees it read-only.
    const friend = await context.browser()!.newContext();
    const friendPage = await friend.newPage();
    await mockSpotify(friendPage);
    await mockShares(friendPage, server);
    await friendPage.goto(shareUrl);
    await expect(friendPage.getByRole('heading', { level: 1, name: 'For the long drive' })).toBeVisible();
    await expect(friendPage.getByText('From Alex, for Sam')).toBeVisible();
    await expect(friendPage.getByText('Our song for every toll booth.')).toBeVisible();
    await expect(friendPage.getByRole('textbox')).toHaveCount(0);
    await expect(friendPage.getByRole('link', { name: 'Edit this mixtape' })).toHaveCount(0);
    await friend.close();
  });

  test('hides playlists you only follow', async ({ page }) => {
    const followed = { ...playlistsResponse.items[0], id: 'p9', name: 'Global Top 50', owner: { id: 'spotify' } };
    await page.route('https://api.spotify.com/v1/me/playlists*', (route) =>
      route.fulfill({ json: { ...playlistsResponse, items: [...playlistsResponse.items, followed] } }),
    );
    await page.goto('/new');
    await expect(page.getByRole('button', { name: /Road trip 2019/ })).toBeVisible();
    await expect(page.getByText(/^1 playlist you follow is hidden/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Global Top 50/ })).toHaveCount(0);
    await expectAccessible(page);
  });

  test('edit page', async ({ page }) => {
    await seedMixtape(page);
    await page.goto('/mixtapes/mix-1');
    await expect(page.getByLabel('Why Dancing in the Kitchen?')).toHaveValue(/wooden spoon/);
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('edit-mixtape.png', { fullPage: true });
  });

  test('share dialog', async ({ page }) => {
    await seedMixtape(page, { ...savedMixtape, share: { id: SHARE_ID, stale: true } });
    await page.goto('/mixtapes/mix-1');
    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('share-dialog.png');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('a friend gets updates, but not hidden voice memos, until you stop sharing', async ({ page, context }) => {
    const voiceMemo = `data:audio/webm;codecs=opus;base64,${Buffer.from('memo').toString('base64')}`;
    await seedMixtape(page, { ...savedMixtape, notes: { ...savedMixtape.notes, t2: { text: '', voiceMemo } } });
    await page.goto('/mixtapes/mix-1');
    await expect(page.getByLabel('Why Highway Postcards?')).toBeVisible();
    await expect(page.getByText(/voice memo/i)).toHaveCount(0);
    await page.getByRole('button', { name: 'Share' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Create link' }).click();
    const shareUrl = await dialog.getByLabel('Share link').inputValue();

    const friend = await context.browser()!.newContext();
    const friendPage = await friend.newPage();
    await mockSpotify(friendPage);
    await mockShares(friendPage, server);
    await friendPage.goto(shareUrl);
    await expect(friendPage.getByRole('heading', { level: 1, name: 'For the long drive' })).toBeVisible();
    await expect(friendPage.locator('audio')).toHaveCount(0);
    expect(server.memos.size).toBe(0);
    await expectAccessible(friendPage);

    await dialog.getByRole('button', { name: 'Close' }).click();
    await page.getByLabel('Title').fill('Changed');
    await page.getByRole('button', { name: 'Share' }).click();
    await dialog.getByRole('button', { name: 'Update shared copy' }).click();
    await expect(dialog.getByText('Shared copy is up to date.')).toBeVisible();
    await friendPage.reload();
    await expect(friendPage.getByRole('heading', { level: 1, name: 'Changed' })).toBeVisible();

    page.once('dialog', (d) => void d.accept());
    await dialog.getByRole('button', { name: 'Stop sharing' }).click();
    await expect(dialog.getByRole('button', { name: 'Create link' })).toBeVisible();
    await friendPage.reload();
    await expect(friendPage.getByRole('alert')).toContainText('no longer be shared');
    await friend.close();
  });

  test('home lists your mixtapes', async ({ page }) => {
    await seedMixtape(page);
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'For the long drive' })).toBeVisible();
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('home-with-mixtapes.png', { fullPage: true });
  });

  test('delete a mixtape', async ({ page }) => {
    await seedMixtape(page);
    await page.goto('/mixtapes/mix-1');
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Delete mixtape' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("You haven't made any mixtapes yet.")).toBeVisible();
  });
});

test.describe('shared view', () => {
  test('friend view', async ({ page }) => {
    server.mixtapes.set(SHARE_ID, sharedMixtape);
    await page.goto(`/s/${SHARE_ID}`);
    await expect(page.getByRole('heading', { level: 1, name: 'For the long drive' })).toBeVisible();
    await expect(page.getByText('wooden spoon')).toBeVisible();
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('shared-mixtape.png', { fullPage: true });
  });

  test('songs play in the page, one after another', async ({ page }) => {
    server.mixtapes.set(SHARE_ID, sharedMixtape);
    await page.goto(`/s/${SHARE_ID}`);
    await page.getByRole('button', { name: 'Play mixtape' }).click();
    const player = page.getByRole('region', { name: 'Player' });
    await expect(player).toContainText('1 of 4: Dancing in the Kitchen');
    await expect(page.getByRole('button', { name: 'Pause Dancing in the Kitchen' })).toBeVisible();
    await expect(player).toBeInViewport({ ratio: 0.99 }); // allow for part-pixel rounding
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('player.png');

    await page.evaluate(() => (window as unknown as { finishSong: () => void }).finishSong());
    await expect(page.getByRole('button', { name: 'Pause Highway Postcards' })).toBeVisible();
    await page.getByRole('button', { name: 'Pause Highway Postcards' }).click();
    await expect(page.getByRole('button', { name: 'Play Highway Postcards' })).toBeVisible();

    await player.getByRole('button', { name: 'Close player' }).click();
    await expect(player).toBeHidden();
  });

  test('a friend signs in for full songs, and falls back to clips without Premium', async ({ page }) => {
    type WithSdk = { sdk: { finish: () => void; on: { account_error: () => void } } };
    server.mixtapes.set(SHARE_ID, sharedMixtape);
    // Approve straight away, as Spotify would after the listener agrees.
    await page.route('https://accounts.spotify.com/authorize?*', (route) => {
      const asked = new URL(route.request().url()).searchParams;
      return route.fulfill({
        status: 302,
        headers: { location: `${asked.get('redirect_uri')}?code=abc&state=${asked.get('state')}` },
      });
    });
    await page.goto(`/s/${SHARE_ID}`);
    await page.getByRole('button', { name: 'Play mixtape' }).click();
    const player = page.getByRole('region', { name: 'Player' });
    await player.getByRole('button', { name: 'Sign in for full songs' }).click();
    await expect(page).toHaveURL(new RegExp(`/s/${SHARE_ID}$`));

    await page.getByRole('button', { name: 'Play mixtape' }).click();
    await expect(player.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect(player.locator('iframe')).toHaveCount(0);
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('player-full-songs.png');

    await page.evaluate(() => (window as unknown as WithSdk).sdk.finish());
    await expect(page.getByRole('button', { name: 'Pause Highway Postcards' })).toBeVisible();

    await page.evaluate(() => (window as unknown as WithSdk).sdk.on.account_error());
    await expect(player).toContainText("couldn't play full songs");
    await expect(player.locator('iframe')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause Highway Postcards' })).toBeVisible();
  });

  test('broken link', async ({ page }) => {
    await page.goto('/s/nope');
    await expect(page.getByRole('alert')).toContainText('may be incomplete');
  });

  test('unknown page', async ({ page }) => {
    await page.goto('/does-not-exist');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });
});

test.describe('keyboard', () => {
  test('skip link jumps to main content', async ({ page, isMobile }) => {
    test.skip(isMobile, 'No keyboard on the mobile profile');
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
  });
});
