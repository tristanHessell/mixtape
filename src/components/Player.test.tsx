import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Player, usePlayback } from './Player';
import { fakeEmbed } from '../test/embed';
import { tracks as fixtures } from '../test/fixtures';
import { expectNoAxeViolations, fakeServices, renderRoute } from '../test/render';
import type { EmbedApi } from '../lib/spotify/embed';
import type { Track } from '../lib/types';

const [one, two] = fixtures as [Track, Track];
const uri = (t: Track) => `spotify:track:${t.id}`;

function Page({ tracks }: { tracks: Track[] }) {
  const state = usePlayback();
  const { index, playing } = state.playback;
  return (
    <>
      <button onClick={state.playAll}>All</button>
      {tracks.map((_, i) => (
        <button key={i} onClick={() => state.toggle(i)}>{`Song ${i + 1}${index === i && playing ? ' playing' : ''}`}</button>
      ))}
      <Player tracks={tracks} state={state} />
    </>
  );
}

function setup(tracks: Track[] = [one, two], embed = fakeEmbed(), loadPlayer = vi.fn(async () => embed.api)) {
  return { ...renderRoute(<Page tracks={tracks} />, { services: fakeServices({ loadPlayer }) }), embed, loadPlayer };
}

const song = (name: string) => screen.findByRole('button', { name });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('Player', () => {
  it('loads Spotify only when asked, then plays, pauses and resumes', async () => {
    const { container, embed, loadPlayer } = setup();
    expect(loadPlayer).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Player' })).not.toBeInTheDocument();

    await press('Song 1');
    expect(await song('Song 1 playing')).toBeInTheDocument();
    expect(screen.getByText('1 of 2: Dancing in the Kitchen')).toBeInTheDocument();
    expect(screen.getByTitle('Spotify player')).toBeInTheDocument();
    expect(screen.getByText(/Log in to Spotify in this browser/)).toBeInTheDocument();
    await expectNoAxeViolations(container);

    await press('Song 1 playing');
    await press('Song 1');
    expect(await song('Song 1 playing')).toBeInTheDocument();
    expect(embed.loaded).toEqual([uri(one)]);
  });

  it('moves on when a song finishes, once, even if the next is the same song', async () => {
    const { embed } = setup([one, one, two]);
    await press('Song 1');
    await song('Song 1 playing');
    act(() => {
      embed.finish();
      embed.finish(); // Spotify reports the end twice
    });
    expect(await song('Song 2 playing')).toBeInTheDocument();
    expect(embed.loaded).toEqual([uri(one), uri(one)]);
  });

  it('stops after the last song, and can play it again', async () => {
    const { embed } = setup();
    await press('Song 2');
    await song('Song 2 playing');
    act(() => embed.finish());
    expect(await song('Song 2')).toBeInTheDocument();
    expect(embed.loaded).toEqual([uri(two)]);
    await press('Song 2');
    expect(embed.controller.togglePlay).toHaveBeenCalled();
  });

  it('steps back and forward, and closes', async () => {
    const { embed } = setup();
    await press('Song 1');
    await song('Song 1 playing');
    expect(screen.getByRole('button', { name: 'Previous song' })).toBeDisabled();
    await press('Next song');
    expect(await song('Song 2 playing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next song' })).toBeDisabled();
    await press('Previous song');
    expect(await song('Song 1 playing')).toBeInTheDocument();
    await press('Close player');
    expect(embed.controller.destroy).toHaveBeenCalled();
    expect(document.querySelector('iframe')).toBeNull();
    expect(await song('Song 1')).toBeInTheDocument();
  });

  it('play all starts at the beginning, or resumes the first song', async () => {
    const { embed } = setup();
    await press('Song 2');
    await song('Song 2 playing');
    await press('All');
    await song('Song 1 playing');
    await press('All');
    expect(embed.controller.togglePlay).not.toHaveBeenCalled();
    await press('Song 1 playing');
    await press('All');
    expect(await song('Song 1 playing')).toBeInTheDocument();
  });

  it('plays the latest choice if it changes while loading', async () => {
    const embed = fakeEmbed();
    let finishLoading!: (api: EmbedApi) => void;
    setup([one, two], embed, vi.fn(() => new Promise<EmbedApi>((resolve) => (finishLoading = resolve))));
    await press('Song 1');
    await press('Song 2');
    await act(async () => finishLoading(embed.api));
    expect(await song('Song 2 playing')).toBeInTheDocument();
    expect(embed.loaded.at(-1)).toBe(uri(two));
  });

  it('ignores a player that arrives after closing', async () => {
    const embed = fakeEmbed();
    let finishLoading!: (api: EmbedApi) => void;
    setup([one], embed, vi.fn(() => new Promise<EmbedApi>((resolve) => (finishLoading = resolve))));
    await press('Song 1');
    await press('Close player');
    await act(async () => finishLoading(embed.api));
    expect(embed.api.createController).not.toHaveBeenCalled();
  });

  it('links to Spotify when the player cannot load, and can try again', async () => {
    const embed = fakeEmbed();
    const { container } = setup([one], embed, vi.fn(async () => embed.api).mockRejectedValueOnce(new Error('blocked')));
    await press('Song 1');
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load the Spotify player here.");
    expect(screen.getByRole('link', { name: 'Listen to Dancing in the Kitchen on Spotify' })).toHaveAttribute('href', one.spotifyUrl);
    await expectNoAxeViolations(container);
    await press('Close player');
    await press('Song 1');
    expect(await song('Song 1 playing')).toBeInTheDocument();
  });

  describe('with time passing', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('says what to do when the browser blocks the song from starting', async () => {
      const embed = fakeEmbed({ autoplay: false });
      setup([one], embed);
      fireEvent.click(screen.getByRole('button', { name: 'Song 1' }));
      await act(() => vi.advanceTimersByTimeAsync(0)); // the player loads
      await act(() => vi.advanceTimersByTimeAsync(4_100));
      expect(screen.getByText(/Press play in the Spotify player/)).toBeInTheDocument();
      act(() => embed.send({ isPaused: false, position: 10 }));
      expect(screen.queryByText(/Press play in the Spotify player/)).not.toBeInTheDocument();
    });

    it('gives up if Spotify never answers', async () => {
      setup([one], fakeEmbed(), vi.fn(() => new Promise<EmbedApi>(() => {})));
      fireEvent.click(screen.getByRole('button', { name: 'Song 1' }));
      await act(() => vi.advanceTimersByTimeAsync(15_100));
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
  });
});
