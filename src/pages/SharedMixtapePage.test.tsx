import { screen } from '@testing-library/react';
import { SharedMixtapePage } from './SharedMixtapePage';
import { expectNoAxeViolations, fakeServices, renderRoute } from '../test/render';
import { makeMixtape } from '../test/fixtures';
import { encodeShare } from '../lib/share';
import { LocalStorageMixtapeRepository } from '../lib/storage';

function renderShared(hash: string, services = fakeServices()) {
  return renderRoute(<SharedMixtapePage />, { path: '/shared', route: `/shared#${hash}`, services });
}

describe('SharedMixtapePage', () => {
  it('shows a read-only mixtape', async () => {
    const { container } = renderShared(encodeShare(makeMixtape()));
    expect(screen.getByRole('heading', { level: 1, name: 'For the long drive' })).toBeInTheDocument();
    expect(screen.getByText('From Alex, for Sam')).toBeInTheDocument();
    expect(screen.getByText('Songs from that summer.')).toBeInTheDocument();
    expect(screen.getByText('You sang this every morning.')).toBeInTheDocument();
    expect(screen.getByText('No note for this one. Just listen.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Listen on Spotify' })).toHaveAttribute('href', 'https://open.spotify.com/playlist/p1');
    expect(screen.getByRole('link', { name: 'Listen to Highway Postcards on Spotify' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit this mixtape' })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it.each([
    [{ recipient: '' }, 'From Alex'],
    [{ sender: '' }, 'For Sam'],
  ])('adapts the byline to %o', (overrides, byline) => {
    renderShared(encodeShare(makeMixtape(overrides)));
    expect(screen.getByText(byline)).toBeInTheDocument();
  });

  it('omits empty optional parts', () => {
    renderShared(encodeShare(makeMixtape({ sender: '', recipient: '', description: '', title: '', playlist: { id: 'p', name: 'p', spotifyUrl: 'u', imageUrl: 'https://img' } })));
    expect(screen.getByRole('heading', { level: 1, name: 'Untitled mixtape' })).toBeInTheDocument();
    expect(screen.queryByText(/^From|^For /)).not.toBeInTheDocument();
  });

  it('offers the owner a way back to editing', async () => {
    const repository = new LocalStorageMixtapeRepository();
    await repository.save(makeMixtape());
    renderShared(encodeShare(makeMixtape()), fakeServices({ repository }));
    expect(await screen.findByRole('link', { name: 'Edit this mixtape' })).toHaveAttribute('href', '/mixtapes/m1');
  });

  it('shows each copy of a repeated song with its own note', async () => {
    const [first] = makeMixtape().tracks;
    const { container } = renderShared(
      encodeShare(makeMixtape({ tracks: [first!, first!], notes: { t1: { text: 'opener' }, 't1-2': { text: 'reprise' } } })),
    );
    expect(screen.getByRole('listitem', { name: /Track 1/ })).toHaveTextContent('opener');
    expect(screen.getByRole('listitem', { name: /Track 2/ })).toHaveTextContent('reprise');
    await expectNoAxeViolations(container);
  });

  it('explains a broken link', () => {
    renderShared('garbage');
    expect(screen.getByRole('alert')).toHaveTextContent('broken or incomplete');
  });
});
