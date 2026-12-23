import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { App } from './App';
import { ServicesProvider, useServices } from './lib/services';
import { expectNoAxeViolations, fakeServices } from './test/render';

function renderApp(route: string) {
  return render(
    <ServicesProvider services={fakeServices()}>
      <MemoryRouter initialEntries={[route]}>
        <App />
      </MemoryRouter>
    </ServicesProvider>,
  );
}

describe('App', () => {
  it('has a skip link, landmarks and moves focus to the heading on navigation', async () => {
    const { container } = renderApp('/');
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    await screen.findByText("You haven't made any mixtapes yet.");
    await expectNoAxeViolations(container);

    await userEvent.click(screen.getByRole('link', { name: 'New mixtape' }));
    const heading = await screen.findByRole('heading', { level: 1, name: 'Choose a playlist' });
    expect(heading).toHaveFocus();
  });

  it('shows not found for unknown routes', () => {
    renderApp('/nope');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(document.title).toBe('Page not found · Mixtape');
  });

  it('useServices throws outside its provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    function Probe() {
      useServices();
      return null;
    }
    expect(() => render(<Probe />)).toThrow('useServices must be used inside ServicesProvider');
  });
});

describe('focus management', () => {
  it('waits for a heading that renders after loading', async () => {
    const { ServicesProvider: Provider } = await import('./lib/services');
    const { LocalStorageMixtapeRepository } = await import('./lib/storage');
    const { makeMixtape } = await import('./test/fixtures');
    const repository = new LocalStorageMixtapeRepository();
    await repository.save(makeMixtape());
    render(
      <Provider services={fakeServices({ repository })}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </Provider>,
    );
    await userEvent.click(await screen.findByRole('link', { name: 'For the long drive' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'For the long drive' })).toHaveFocus();
  });
});
