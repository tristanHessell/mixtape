import type { EmbedApi } from './embed';
import { createPlayerLoader } from './player';

const full = { full: true } as EmbedApi;
const embed = {} as EmbedApi;

function setup({ canStream = true, loadFull = vi.fn(async () => full) } = {}) {
  return { load: createPlayerLoader({ canStream: () => canStream, loadFull, loadEmbed: async () => embed }), loadFull };
}

describe('createPlayerLoader', () => {
  it('plays full songs only for listeners who allowed it', async () => {
    expect(await setup().load()).toBe(full);
    const { load, loadFull } = setup({ canStream: false });
    expect(await load()).toBe(embed);
    expect(loadFull).not.toHaveBeenCalled();
  });

  it('uses the embedded player if the SDK cannot load', async () => {
    expect(await setup({ loadFull: vi.fn().mockRejectedValue(new Error('blocked')) }).load()).toBe(embed);
  });

  it('stays with the embedded player once full songs have failed', async () => {
    const { load } = setup();
    expect(await load({ clipsOnly: true })).toBe(embed);
    expect(await load()).toBe(embed);
  });
});
