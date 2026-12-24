import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditMixtapePage } from './EditMixtapePage';
import { SHARE_ID, expectNoAxeViolations, fakeServices, renderRoute } from '../test/render';
import { makeMixtape } from '../test/fixtures';
import { LocalStorageMixtapeRepository, StorageQuotaError } from '../lib/storage';

async function setup(mixtape = makeMixtape()) {
  const repository = new LocalStorageMixtapeRepository();
  await repository.save(mixtape);
  const services = fakeServices({ repository });
  const view = renderRoute(<EditMixtapePage />, { path: '/mixtapes/:id', route: `/mixtapes/${mixtape.id}`, services });
  await screen.findByRole('heading', { level: 1, name: mixtape.title || 'Untitled mixtape' });
  return { ...view, repository, services };
}

describe('EditMixtapePage', () => {
  it('renders the mixtape and is accessible', async () => {
    const { container } = await setup();
    expect(screen.getByLabelText('Title')).toHaveValue('For the long drive');
    expect(screen.getByLabelText('For')).toHaveValue('Sam');
    expect(screen.getByLabelText('From')).toHaveValue('Alex');
    expect(screen.getByLabelText('Liner notes')).toHaveValue('Songs from that summer.');
    expect(screen.getByLabelText('Why Dancing in the Kitchen?')).toHaveValue('You sang this every morning.');
    expect(screen.getByLabelText('Why Highway Postcards?')).toHaveValue('');
    expect(screen.getByText(/by Juniper and Rowan Vale/)).toBeInTheDocument();
    expect(screen.getByText('4:03')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('For the long drive · Mixtape'));
    await expectNoAxeViolations(container);
  });

  it('saves edits to details and notes', async () => {
    const { repository } = await setup();
    const title = screen.getByLabelText('Title');
    await userEvent.clear(title);
    await userEvent.type(title, 'Summer');
    await userEvent.type(screen.getByLabelText('For'), '!');
    await userEvent.type(screen.getByLabelText('From'), '!');
    await userEvent.type(screen.getByLabelText('Liner notes'), ' x');
    await userEvent.type(screen.getByLabelText('Why Highway Postcards?'), 'That drive.');

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Summer');
    expect(await screen.findByText('All changes saved')).toBeInTheDocument();
    const saved = await repository.get('m1');
    expect(saved).toMatchObject({ title: 'Summer', recipient: 'Sam!', sender: 'Alex!', description: 'Songs from that summer. x' });
    expect(saved?.notes.t2).toEqual({ text: 'That drive.' });
  });

  it('keeps separate notes for a song that appears twice', async () => {
    const [first, second] = makeMixtape().tracks;
    const { container, repository } = await setup(makeMixtape({ tracks: [first!, second!, first!] }));
    const [opener, reprise] = screen.getAllByLabelText('Why Dancing in the Kitchen?');
    expect(opener).toHaveValue('You sang this every morning.');
    expect(reprise).toHaveValue('');
    await userEvent.type(reprise!, 'Once more.');
    expect(opener).toHaveValue('You sang this every morning.');
    expect((await repository.get('m1'))?.notes).toEqual({
      t1: { text: 'You sang this every morning.' },
      't1-2': { text: 'Once more.' },
    });
    await expectNoAxeViolations(container);
  });

  it('plays a song while you write about it', async () => {
    await setup();
    await userEvent.click(screen.getByRole('button', { name: 'Play Highway Postcards' }));
    expect(await screen.findByRole('button', { name: 'Pause Highway Postcards' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Why Highway Postcards?'), 'Yes');
    expect(screen.getByRole('button', { name: 'Pause Highway Postcards' })).toBeInTheDocument();
  });

  it('shows an alert when storage is full', async () => {
    const { repository } = await setup();
    vi.spyOn(repository, 'save').mockRejectedValue(new StorageQuotaError());
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'x' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('storage is full');
  });

  it('marks the shared copy as out of date after an edit', async () => {
    const { repository } = await setup(makeMixtape({ share: { id: SHARE_ID, stale: false } }));
    await userEvent.type(screen.getByLabelText('For'), '!');
    expect((await repository.get('m1'))?.share).toEqual({ id: SHARE_ID, stale: true });
  });

  it('remembers a new link, and forgets it when sharing stops', async () => {
    const { repository } = await setup();
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create link' }));
    expect(await screen.findByLabelText('Share link')).toHaveValue(`${window.location.origin}/s/${SHARE_ID}`);
    expect((await repository.get('m1'))?.share).toEqual({ id: SHARE_ID, stale: false });

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Stop sharing' }));
    expect(await screen.findByRole('button', { name: 'Create link' })).toBeInTheDocument();
    expect(await repository.get('m1')).not.toHaveProperty('share');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('removes the shared copy when deleting, and keeps everything if that fails', async () => {
    const { repository, services } = await setup(makeMixtape({ share: { id: SHARE_ID, stale: false } }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(services.shares.remove).mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Delete mixtape' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Its shared link will stop working.'));
    expect(await screen.findByRole('alert')).toHaveTextContent('nothing was deleted');
    expect(await repository.get('m1')).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Delete mixtape' }));
    expect(await screen.findByText('/')).toBeInTheDocument();
    expect(services.shares.remove).toHaveBeenLastCalledWith(SHARE_ID);
    expect(await repository.get('m1')).toBeUndefined();
  });

  it('deletes after confirmation', async () => {
    const { repository } = await setup(makeMixtape({ title: '' }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    await userEvent.click(screen.getByRole('button', { name: 'Delete mixtape' }));
    expect(confirm).toHaveBeenCalledWith('Delete "Untitled mixtape"? This can\'t be undone.');
    expect(await repository.get('m1')).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Delete mixtape' }));
    expect(await screen.findByText('/')).toBeInTheDocument();
    expect(await repository.get('m1')).toBeUndefined();
  });

  it('hides voice memos unless they are turned on, and keeps existing ones', async () => {
    const voiceMemo = 'data:audio/webm;base64,AA';
    const { repository } = await setup(makeMixtape({ notes: { t1: { text: 'a', voiceMemo } } }));
    expect(screen.queryByLabelText(/voice memo/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/voice memo/i)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Why Dancing in the Kitchen?'), 'b');
    expect((await repository.get('m1'))?.notes.t1).toEqual({ text: 'ab', voiceMemo });
  });

  it('removes a voice memo', async () => {
    vi.stubEnv('VITE_VOICE_MEMOS', 'true');
    const { repository } = await setup(makeMixtape({ notes: { t1: { text: 'a', voiceMemo: 'data:audio/webm;base64,AA' } } }));
    expect(screen.getByLabelText('Voice memo for Dancing in the Kitchen')).toBeInTheDocument();
    await act(() => userEvent.click(screen.getByRole('button', { name: 'Remove voice memo for Dancing in the Kitchen' })));
    expect(screen.queryByLabelText('Voice memo for Dancing in the Kitchen')).not.toBeInTheDocument();
    expect((await repository.get('m1'))?.notes.t1).toEqual({ text: 'a' });
  });

  it('says when the mixtape does not exist', async () => {
    renderRoute(<EditMixtapePage />, { path: '/mixtapes/:id', route: '/mixtapes/missing' });
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't find that mixtape");
  });

  it('handles a route without an id', async () => {
    renderRoute(<EditMixtapePage />, { path: '/', route: '/' });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
