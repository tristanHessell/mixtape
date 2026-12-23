import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HomePage } from './HomePage';
import { expectNoAxeViolations, fakeServices, renderRoute } from '../test/render';
import { makeMixtape } from '../test/fixtures';
import { LocalStorageMixtapeRepository } from '../lib/storage';

describe('HomePage', () => {
  it('asks to connect Spotify when signed out', async () => {
    const services = fakeServices();
    vi.mocked(services.auth.isLoggedIn).mockReturnValue(false);
    const { container } = renderRoute(<HomePage />, { services });

    await userEvent.click(screen.getByRole('button', { name: 'Connect Spotify' }));
    expect(services.redirect).toHaveBeenCalledWith('https://accounts.spotify.com/authorize?x=1');
    expect(await screen.findByText("You haven't made any mixtapes yet.")).toBeInTheDocument();
    expect(document.title).toBe('My mixtapes · Mixtape');
    await expectNoAxeViolations(container);
  });

  it('explains when Spotify is not configured', () => {
    const services = fakeServices();
    vi.mocked(services.auth.isLoggedIn).mockReturnValue(false);
    Object.defineProperty(services.auth, 'isConfigured', { value: false });
    renderRoute(<HomePage />, { services });
    expect(screen.getByText(/isn't set up/)).toBeInTheDocument();
  });

  it('lists saved mixtapes and lets you disconnect', async () => {
    const repository = new LocalStorageMixtapeRepository();
    await repository.save(makeMixtape());
    await repository.save(makeMixtape({ id: 'm2', title: '', recipient: '', playlist: { id: 'p', name: 'p', spotifyUrl: 'u', imageUrl: 'https://img' } }));
    const services = fakeServices({ repository });
    const { container } = renderRoute(<HomePage />, { services });

    expect(await screen.findByRole('link', { name: 'For the long drive' })).toHaveAttribute('href', '/mixtapes/m1');
    expect(screen.getByRole('link', { name: 'Untitled mixtape' })).toBeInTheDocument();
    expect(screen.getByText('For Sam')).toBeInTheDocument();
    expect(screen.getAllByText('2 tracks')).toHaveLength(2);
    await expectNoAxeViolations(container);

    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Spotify' }));
    expect(services.auth.logout).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Connect Spotify' })).toBeInTheDocument();
  });
});
