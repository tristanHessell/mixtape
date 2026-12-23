import { screen } from '@testing-library/react';
import { CallbackPage } from './CallbackPage';
import { fakeServices, renderRoute } from '../test/render';

describe('CallbackPage', () => {
  it('completes login and goes to the playlist picker', async () => {
    const services = fakeServices();
    renderRoute(<CallbackPage />, { path: '/callback', route: '/callback?code=abc&state=s', services });
    expect(screen.getByRole('status')).toHaveTextContent('Connecting to Spotify…');
    expect(await screen.findByText('/new')).toBeInTheDocument();
    expect(services.auth.completeLogin).toHaveBeenCalledWith('?code=abc&state=s');
  });

  it('shows an error when login fails', async () => {
    const services = fakeServices();
    vi.mocked(services.auth.completeLogin).mockRejectedValue(new Error('nope'));
    renderRoute(<CallbackPage />, { path: '/callback', route: '/callback?error=access_denied', services });
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't connect to Spotify");
  });
});
