import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SharedMixtapePage } from './SharedMixtapePage';
import { SHARE_ID, expectNoAxeViolations, fakeServices, renderRoute } from '../test/render';
import { makeMixtape } from '../test/fixtures';
import { toShared, type SharedMixtape } from '../lib/share';
import { LocalStorageMixtapeRepository } from '../lib/storage';

const HASH = 'a'.repeat(64);

function renderShared(shared: SharedMixtape = toShared(makeMixtape()), services = fakeServices()) {
  vi.mocked(services.shares.get).mockResolvedValue(shared);
  return renderRoute(<SharedMixtapePage />, { path: '/s/:id', route: `/s/${SHARE_ID}`, services });
}

describe('SharedMixtapePage', () => {
  it('shows a read-only mixtape', async () => {
    const { container, services } = renderShared();
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(await screen.findByRole('heading', { level: 1, name: 'For the long drive' })).toBeInTheDocument();
    expect(services.shares.get).toHaveBeenCalledWith(SHARE_ID);
    expect(screen.getByText('From Alex, for Sam')).toBeInTheDocument();
    expect(screen.getByText('Songs from that summer.')).toBeInTheDocument();
    expect(screen.getByText('You sang this every morning.')).toBeInTheDocument();
    expect(screen.getByText('No note for this one. Just listen.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in Spotify' })).toHaveAttribute('href', 'https://open.spotify.com/playlist/p1');
    expect(screen.getByRole('button', { name: 'Play Highway Postcards' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit this mixtape' })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('plays the mixtape in the page', async () => {
    const { container, services } = renderShared();
    const playAll = await screen.findByRole('button', { name: 'Play mixtape' });
    expect(services.loadPlayer).not.toHaveBeenCalled();
    await userEvent.click(playAll);
    expect(await screen.findByRole('button', { name: 'Pause Dancing in the Kitchen' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Player' })).toHaveTextContent('1 of 2: Dancing in the Kitchen');
    await expectNoAxeViolations(container);
  });

  it('has nothing to play when there are no songs', async () => {
    renderShared(toShared(makeMixtape({ tracks: [] })));
    await screen.findByRole('heading', { level: 1, name: 'For the long drive' });
    expect(screen.queryByRole('button', { name: 'Play mixtape' })).not.toBeInTheDocument();
  });

  it('plays voice memos', async () => {
    const { container } = renderShared(toShared(makeMixtape(), new Map([['t2', HASH]])));
    const player = await screen.findByLabelText('Voice memo for Highway Postcards');
    expect(player).toHaveAttribute('src', `/api/shares/${SHARE_ID}/memos/${HASH}`);
    expect(screen.queryByText('No note for this one. Just listen.')).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it.each([
    [{ recipient: '' }, 'From Alex'],
    [{ sender: '' }, 'For Sam'],
  ])('adapts the byline to %o', async (overrides, byline) => {
    renderShared(toShared(makeMixtape(overrides)));
    expect(await screen.findByText(byline)).toBeInTheDocument();
  });

  it('omits empty optional parts', async () => {
    const playlist = { id: 'p', name: 'p', spotifyUrl: 'https://open.spotify.com/playlist/p', imageUrl: 'https://img' };
    renderShared(toShared(makeMixtape({ sender: '', recipient: '', description: '', title: '', playlist })));
    expect(await screen.findByRole('heading', { level: 1, name: 'Untitled mixtape' })).toBeInTheDocument();
    expect(screen.queryByText(/^From|^For /)).not.toBeInTheDocument();
  });

  it('shows each copy of a repeated song with its own note', async () => {
    const [first] = makeMixtape().tracks;
    const { container } = renderShared(
      toShared(makeMixtape({ tracks: [first!, first!], notes: { t1: { text: 'opener' }, 't1-2': { text: 'reprise' } } })),
    );
    expect(await screen.findByRole('listitem', { name: /Track 1/ })).toHaveTextContent('opener');
    expect(screen.getByRole('listitem', { name: /Track 2/ })).toHaveTextContent('reprise');
    await expectNoAxeViolations(container);
  });

  it('links the owner to their mixtape', async () => {
    const repository = new LocalStorageMixtapeRepository();
    await repository.save(makeMixtape({ share: { id: SHARE_ID, stale: false } }));
    renderShared(toShared(makeMixtape()), fakeServices({ repository }));
    expect(await screen.findByRole('link', { name: 'Edit this mixtape' })).toHaveAttribute('href', '/mixtapes/m1');
  });

  it('explains a link that leads nowhere', async () => {
    const services = fakeServices();
    vi.mocked(services.shares.get).mockResolvedValue(undefined);
    renderRoute(<SharedMixtapePage />, { path: '/s/:id', route: `/s/${SHARE_ID}`, services });
    expect(await screen.findByRole('alert')).toHaveTextContent('it may no longer be shared');
  });

  it('can try again after a failed load', async () => {
    const services = fakeServices();
    vi.mocked(services.shares.get).mockRejectedValueOnce(new Error('offline'));
    renderRoute(<SharedMixtapePage />, { path: '/s/:id', route: `/s/${SHARE_ID}`, services });
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't load this mixtape.");
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'For the long drive' })).toBeInTheDocument();
  });
});
