import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NewMixtapePage } from './NewMixtapePage';
import { expectNoAxeViolations, fakeServices, renderRoute } from '../test/render';
import { SpotifyApiError } from '../lib/spotify/api';
import { playlists } from '../test/fixtures';

describe('NewMixtapePage', () => {
  it('creates a mixtape from the chosen playlist', async () => {
    const services = fakeServices();
    const { container } = renderRoute(<NewMixtapePage />, { path: '/new', route: '/new', services });

    const option = await screen.findByRole('button', { name: /Use playlist.*Road trip 2019/ });
    await expectNoAxeViolations(container);
    await userEvent.click(option);

    expect(await screen.findByText(/^\/mixtapes\/.+/)).toBeInTheDocument();
    const [saved] = await services.repository.list();
    expect(saved).toMatchObject({ title: 'Road trip 2019', playlist: { id: 'p1' }, notes: {} });
    expect(saved?.tracks).toHaveLength(2);
    expect(services.spotify.getPlaylistTracks).toHaveBeenCalledWith('p1');
  });

  it('keeps the playlist image', async () => {
    const services = fakeServices();
    renderRoute(<NewMixtapePage />, { services });
    await userEvent.click(await screen.findByRole('button', { name: /Rainy Sundays/ }));
    await screen.findByText(/^\/mixtapes\//);
    expect((await services.repository.list())[0]?.playlist.imageUrl).toBe(playlists[1]?.imageUrl);
  });

  it('asks to connect when signed out', () => {
    const services = fakeServices();
    vi.mocked(services.auth.isLoggedIn).mockReturnValue(false);
    renderRoute(<NewMixtapePage />, { services });
    expect(screen.getByRole('button', { name: 'Connect Spotify' })).toBeInTheDocument();
    expect(services.spotify.getMyPlaylists).not.toHaveBeenCalled();
  });

  it('shows an empty state', async () => {
    const services = fakeServices();
    vi.mocked(services.spotify.getMyPlaylists).mockResolvedValue({ playlists: [], followedCount: 0 });
    renderRoute(<NewMixtapePage />, { services });
    expect(await screen.findByText("You don't have any playlists of your own on Spotify yet.")).toBeInTheDocument();
  });

  it('recovers from a failed load with retry', async () => {
    const services = fakeServices();
    vi.mocked(services.spotify.getMyPlaylists).mockRejectedValueOnce(new Error('500'));
    renderRoute(<NewMixtapePage />, { services });
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load your playlists.");
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /Road trip 2019/ })).toBeInTheDocument();
  });

  it('shows an error if loading tracks fails', async () => {
    const services = fakeServices();
    vi.mocked(services.spotify.getPlaylistTracks).mockRejectedValue(new Error('500'));
    renderRoute(<NewMixtapePage />, { services });
    await userEvent.click(await screen.findByRole('button', { name: /Road trip 2019/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't make a mixtape from that playlist.");
  });

  it("explains when Spotify won't share a playlist, and goes back to the list", async () => {
    const services = fakeServices();
    vi.mocked(services.spotify.getPlaylistTracks).mockRejectedValue(new SpotifyApiError(403));
    renderRoute(<NewMixtapePage />, { services });
    await userEvent.click(await screen.findByRole('button', { name: /Road trip 2019/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose one you own or collaborate on.');
    await userEvent.click(screen.getByRole('button', { name: 'Back to playlists' }));
    expect(await screen.findByRole('button', { name: /Road trip 2019/ })).toBeInTheDocument();
  });

  it('says how many followed playlists are hidden', async () => {
    const services = fakeServices();
    vi.mocked(services.spotify.getMyPlaylists).mockResolvedValue({ playlists, followedCount: 2 });
    const { container } = renderRoute(<NewMixtapePage />, { services });
    expect(await screen.findByText(/^2 playlists you follow are hidden/)).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
