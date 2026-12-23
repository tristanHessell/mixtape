import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockSpotify, playlistsResponse, seedMixtape, shareHash, signIn } from './fixtures/spotify';

async function expectAccessible(page: import('@playwright/test').Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

test.beforeEach(async ({ page }) => {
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
    await dialog.getByRole('button', { name: 'Copy link' }).click();
    await expect(dialog.getByText('Link copied')).toBeVisible();
    const shareUrl = await dialog.getByLabel('Share link').inputValue();

    // A friend opening the link sees it read-only.
    const friend = await context.browser()!.newContext();
    const friendPage = await friend.newPage();
    await mockSpotify(friendPage);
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
    await seedMixtape(page);
    await page.goto('/mixtapes/mix-1');
    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('share-dialog.png', { mask: [page.getByLabel('Share link')] });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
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
    await page.goto(`/shared#${shareHash()}`);
    await expect(page.getByRole('heading', { level: 1, name: 'For the long drive' })).toBeVisible();
    await expect(page.getByText('wooden spoon')).toBeVisible();
    await expectAccessible(page);
    await expect(page).toHaveScreenshot('shared-mixtape.png', { fullPage: true });
  });

  test('broken link', async ({ page }) => {
    await page.goto('/shared#nope');
    await expect(page.getByRole('alert')).toContainText('broken or incomplete');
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
