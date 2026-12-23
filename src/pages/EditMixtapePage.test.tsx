import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditMixtapePage } from './EditMixtapePage';
import { expectNoAxeViolations, fakeServices, renderRoute } from '../test/render';
import { makeMixtape } from '../test/fixtures';
import { LocalStorageMixtapeRepository, StorageQuotaError } from '../lib/storage';

async function setup(mixtape = makeMixtape()) {
  const repository = new LocalStorageMixtapeRepository();
  await repository.save(mixtape);
  const services = fakeServices({ repository });
  const view = renderRoute(<EditMixtapePage />, { path: '/mixtapes/:id', route: `/mixtapes/${mixtape.id}`, services });
  await screen.findByRole('heading', { level: 1, name: mixtape.title || 'Untitled mixtape' });
  return { ...view, repository };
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
    expect(document.title).toBe('For the long drive · Mixtape');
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

  it('shows an alert when storage is full', async () => {
    const { repository } = await setup();
    vi.spyOn(repository, 'save').mockRejectedValue(new StorageQuotaError());
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'x' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('storage is full');
  });

  it('opens the share dialog and copies the link', async () => {
    await setup(makeMixtape({ notes: { t1: { text: 'a', voiceMemo: 'data:audio/webm;base64,AA' } } }));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    const dialog = screen.getByRole('dialog', { name: 'Share this mixtape' });
    const link = within(dialog).getByLabelText('Share link');
    expect((link as HTMLInputElement).value).toMatch(/\/shared#.+/);
    expect(within(dialog).getByText("1 voice memo isn't included in the link yet.")).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Preview as a friend' })).toHaveAttribute('href', (link as HTMLInputElement).value);
    fireEvent.focus(link);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith((link as HTMLInputElement).value);
    expect(within(dialog).getByText('Link copied')).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('tells you when copying fails', async () => {
    await setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error()) }, configurable: true });
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(screen.getByText(/Couldn't copy/)).toBeInTheDocument();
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

  it('removes a voice memo', async () => {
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
