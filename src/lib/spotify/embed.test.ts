import { EMBED_SCRIPT, loadEmbedApi, type EmbedApi } from './embed';

const scripts = () => document.querySelectorAll<HTMLScriptElement>(`script[src="${EMBED_SCRIPT}"]`);

describe('loadEmbedApi', () => {
  it('can be tried again after failing, then loads the script once', async () => {
    const failed = loadEmbedApi();
    scripts()[0]!.dispatchEvent(new Event('error'));
    await expect(failed).rejects.toThrow("Couldn't load the Spotify player");
    expect(scripts()).toHaveLength(0);

    const api = {} as EmbedApi;
    const [first, second] = [loadEmbedApi(), loadEmbedApi()];
    expect(scripts()).toHaveLength(1);
    window.onSpotifyIframeApiReady!(api);
    expect(await first).toBe(api);
    expect(await second).toBe(api);
  });
});
