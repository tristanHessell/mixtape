import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useServices } from '../lib/services';
import type { Mixtape } from '../lib/types';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { ConnectSpotify } from './ConnectSpotify';

export function HomePage() {
  const { t } = useTranslation();
  const { repository, auth } = useServices();
  const [mixtapes, setMixtapes] = useState<Mixtape[] | undefined>();
  const [loggedIn, setLoggedIn] = useState(() => auth.isLoggedIn());
  useDocumentTitle(t('home.title'));

  useEffect(() => {
    void repository.list().then(setMixtapes);
  }, [repository]);

  return (
    <div className="page">
      <h1>{t('home.title')}</h1>
      <p className="lead">{t('home.intro')}</p>

      {loggedIn ? (
        <div className="toolbar">
          <Link className="button" to="/new">
            {t('home.create')}
          </Link>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => {
              auth.logout();
              setLoggedIn(false);
            }}
          >
            {t('spotify.disconnect')}
          </button>
        </div>
      ) : (
        <section className="card" aria-labelledby="connect-heading">
          <h2 id="connect-heading">{t('home.connectPrompt')}</h2>
          <ConnectSpotify />
        </section>
      )}

      {mixtapes === undefined ? (
        <p role="status">{t('app.loading')}</p>
      ) : mixtapes.length === 0 ? (
        <p className="empty">{t('home.empty')}</p>
      ) : (
        <ul className="mixtape-grid" aria-label={t('home.title')}>
          {mixtapes.map((m) => (
            <li key={m.id} className="mixtape-card">
              {m.playlist.imageUrl ? (
                <img src={m.playlist.imageUrl} alt="" className="mixtape-cover" width={160} height={160} />
              ) : (
                <span className="mixtape-cover cover-placeholder" aria-hidden="true" />
              )}
              <h2 className="mixtape-card-title">
                <Link to={`/mixtapes/${m.id}`}>{m.title || t('home.untitled')}</Link>
              </h2>
              {m.recipient && <p>{t('home.forRecipient', { name: m.recipient })}</p>}
              <p className="hint">{t('home.trackCount', { count: m.tracks.length })}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
