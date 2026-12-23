import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShareDialog } from './ShareDialog';
import { ShareError } from '../lib/shareClient';
import type { Mixtape } from '../lib/types';
import { makeMixtape } from '../test/fixtures';
import { SHARE_ID, expectNoAxeViolations, fakeServices, renderRoute } from '../test/render';

const link = `${window.location.origin}/s/${SHARE_ID}`;

function setup(share?: Mixtape['share'], services = fakeServices()) {
  const onShareChange = vi.fn();
  const mixtape = makeMixtape(share ? { share } : {});
  const view = renderRoute(<ShareDialog mixtape={mixtape} open onClose={vi.fn()} onShareChange={onShareChange} />, { services });
  return { ...view, services, mixtape, onShareChange };
}

function mockClipboard(writeText: () => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('ShareDialog', () => {
  it('saves nothing online until you create a link', async () => {
    const { container, services, mixtape, onShareChange } = setup();
    expect(screen.getByText('Creating a link saves a copy of this mixtape online.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy link' })).not.toBeInTheDocument();
    expect(services.shares.publish).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);

    await userEvent.click(screen.getByRole('button', { name: 'Create link' }));
    expect(services.shares.publish).toHaveBeenCalledWith(mixtape);
    await waitFor(() => expect(onShareChange).toHaveBeenCalledWith({ id: SHARE_ID, stale: false }));
  });

  it('mentions voice memos only when they are turned on', () => {
    const first = setup();
    expect(screen.queryByText(/voice memos/)).not.toBeInTheDocument();
    first.unmount();
    vi.stubEnv('VITE_VOICE_MEMOS', 'true');
    setup();
    expect(screen.getByText(/play your voice memos/)).toBeInTheDocument();
  });

  it('copies and previews an existing link', async () => {
    const writeText = vi.fn(async () => {});
    mockClipboard(writeText);
    const { container } = setup({ id: SHARE_ID, stale: false });
    expect(screen.getByLabelText('Share link')).toHaveValue(link);
    expect(screen.getByRole('link', { name: 'Preview as a friend' })).toHaveAttribute('href', link);
    expect(screen.queryByRole('button', { name: 'Update shared copy' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Share link'));
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith(link);
    expect(await screen.findByText('Link copied')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('tells you when copying fails', async () => {
    mockClipboard(() => Promise.reject(new Error()));
    setup({ id: SHARE_ID, stale: false });
    await userEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByText(/Couldn't copy/)).toBeInTheDocument();
  });

  it('offers to update a copy that is out of date, and focuses the link after', async () => {
    const { onShareChange } = setup({ id: SHARE_ID, stale: true });
    expect(screen.getByText(/Friends won't see them/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Update shared copy' }));
    expect(await screen.findByText('Shared copy is up to date.')).toBeInTheDocument();
    expect(onShareChange).toHaveBeenCalledWith({ id: SHARE_ID, stale: false });
    await waitFor(() => expect(screen.getByLabelText('Share link')).toHaveFocus());
  });

  it.each([
    [new Error('offline'), "We couldn't save the shared copy. Please try again."],
    [new ShareError(403), 'This was shared from a different Spotify account. Connect that account to change it.'],
  ])('explains a failed save: %s', async (error, message) => {
    const { services, onShareChange } = setup({ id: SHARE_ID, stale: true });
    vi.mocked(services.shares.publish).mockRejectedValue(error);
    await userEvent.click(screen.getByRole('button', { name: 'Update shared copy' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onShareChange).not.toHaveBeenCalled();
  });

  it('stops sharing after confirmation', async () => {
    const { services, onShareChange } = setup({ id: SHARE_ID, stale: false });
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Stop sharing' }));
    expect(services.shares.remove).not.toHaveBeenCalled();

    vi.mocked(services.shares.remove).mockRejectedValueOnce(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Stop sharing' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't stop sharing.");
    expect(onShareChange).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Stop sharing' }));
    await waitFor(() => expect(onShareChange).toHaveBeenCalledWith(undefined));
  });

  it('asks you to connect Spotify when signed out', () => {
    const services = fakeServices();
    vi.mocked(services.auth.isLoggedIn).mockReturnValue(false);
    setup({ id: SHARE_ID, stale: true }, services);
    expect(screen.getByRole('button', { name: 'Connect Spotify' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update shared copy' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
  });
});
