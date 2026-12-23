import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useServices } from '../lib/services';
import type { Mixtape, PlaylistSummary } from '../lib/types';
import { createId } from '../lib/id';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { ConnectSpotify } from './ConnectSpotify';

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; playlists: PlaylistSummary[] }
  | { kind: 'creating' };

export function NewMixtapePage() {
  const { t } = useTranslation();
  const { auth, spotify, repository } = useServices();
  const navigate = useNavigate();
  const loggedIn = auth.isLoggedIn();
  const [state, setState] = useState<State>({ kind: 'loading' });
  useDocumentTitle(t('new.title'));

  const load = useCallback(() => {
    spotify.getMyPlaylists().then(
      (playlists) => setState({ kind: 'ready', playlists }),
      () => setState({ kind: 'error' }),
    );
  }, [spotify]);

  useEffect(() => {
    if (loggedIn) load();
  }, [loggedIn, load]);

  async function choose(playlist: PlaylistSummary) {
    setState({ kind: 'creating' });
    try {
      const tracks = await spotify.getPlaylistTracks(playlist.id);
      const now = new Date().toISOString();
      const mixtape: Mixtape = {
        id: createId(),
        title: playlist.name,
        description: '',
        recipient: '',
        sender: '',
        playlist: {
          id: playlist.id,
          name: playlist.name,
          spotifyUrl: playlist.spotifyUrl,
          ...(playlist.imageUrl ? { imageUrl: playlist.imageUrl } : {}),
        },
        tracks,
        notes: {},
        createdAt: now,
        updatedAt: now,
      };
      await repository.save(mixtape);
      navigate(`/mixtapes/${mixtape.id}`);
    } catch {
      setState({ kind: 'error' });
    }
  }

  return (
    <div className="page">
      <h1>{t('new.title')}</h1>
      <p className="lead">{t('new.intro')}</p>
      {!loggedIn ? (
        <section className="card">
          <p>{t('home.connectPrompt')}</p>
          <ConnectSpotify />
        </section>
      ) : state.kind === 'loading' ? (
        <p role="status">{t('app.loading')}</p>
      ) : state.kind === 'creating' ? (
        <p role="status">{t('new.creating')}</p>
      ) : state.kind === 'error' ? (
        <div role="alert" className="notice">
          <p>{t('new.loadError')}</p>
          <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setState({ kind: 'loading' });
                load();
              }}
            >
            {t('new.retry')}
          </button>
        </div>
      ) : state.playlists.length === 0 ? (
        <p className="empty">{t('new.empty')}</p>
      ) : (
        <ul className="playlist-list">
          {state.playlists.map((p) => (
            <li key={p.id}>
              <button type="button" className="playlist-option" onClick={() => void choose(p)}>
                {p.imageUrl ? (
                  <img src={p.imageUrl} alt="" className="cover" width={56} height={56} />
                ) : (
                  <span className="cover cover-placeholder" aria-hidden="true" />
                )}
                <span className="playlist-option-text">
                  <span className="playlist-name">
                    <span className="visually-hidden">{`${t('new.use')} `}</span>
                    {p.name}
                  </span>
                  <span className="visually-hidden">, </span>
                  <span className="hint">{t('home.trackCount', { count: p.trackCount })}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
