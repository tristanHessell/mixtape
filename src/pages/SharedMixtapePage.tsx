import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { SharedMixtape } from '../lib/share';
import { useServices } from '../lib/services';
import { trackKeys } from '../lib/trackKeys';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { TrackHeader } from '../components/TrackHeader';

/** The read-only view friends see. */
export function SharedMixtapePage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const { repository, shares } = useServices();
  const [shared, setShared] = useState<SharedMixtape | 'loading' | 'missing' | 'error'>('loading');
  const [ownId, setOwnId] = useState<string | undefined>();
  const loaded = typeof shared === 'object';
  useDocumentTitle(loaded ? shared.title || t('home.untitled') : t('shared.title'));

  const load = useCallback(() => {
    shares.get(id).then(
      (found) => setShared(found ?? 'missing'),
      () => setShared('error'),
    );
  }, [id, shares]);

  useEffect(load, [load]);
  useEffect(() => {
    void repository.list().then((mine) => setOwnId(mine.find((m) => m.share?.id === id)?.id));
  }, [id, repository]);

  if (!loaded) {
    return (
      <div className="page">
        <h1>{t('shared.title')}</h1>
        {shared === 'loading' && <p role="status">{t('app.loading')}</p>}
        {shared === 'missing' && <p role="alert">{t('shared.invalid')}</p>}
        {shared === 'error' && (
          <div role="alert" className="notice">
            <p>{t('shared.loadError')}</p>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setShared('loading');
                load();
              }}
            >
              {t('shared.retry')}
            </button>
          </div>
        )}
      </div>
    );
  }

  const keys = trackKeys(shared.tracks);
  const byline =
    shared.sender && shared.recipient
      ? t('shared.fromTo', { sender: shared.sender, recipient: shared.recipient })
      : shared.sender
        ? t('shared.from', { sender: shared.sender })
        : shared.recipient
          ? t('shared.to', { recipient: shared.recipient })
          : '';

  return (
    <article className="page shared" aria-labelledby="shared-title">
      <p className="hint">{t('shared.readOnly')}</p>
      <header className="shared-hero">
        {shared.playlist.imageUrl ? (
          <img src={shared.playlist.imageUrl} alt="" className="mixtape-cover" width={160} height={160} />
        ) : (
          <span className="mixtape-cover cover-placeholder" aria-hidden="true" />
        )}
        <div>
          <h1 id="shared-title">{shared.title || t('home.untitled')}</h1>
          {byline && <p className="byline">{byline}</p>}
          <div className="toolbar">
            <a className="button button-spotify" href={shared.playlist.spotifyUrl} target="_blank" rel="noreferrer">
              {t('spotify.listen')}
            </a>
            {ownId && (
              <Link className="button button-secondary" to={`/mixtapes/${ownId}`}>
                {t('shared.editYours')}
              </Link>
            )}
          </div>
        </div>
      </header>
      {shared.description && <p className="liner-notes">{shared.description}</p>}
      <h2 className="visually-hidden">{t('edit.tracks')}</h2>
      <ol className="track-list">
        {shared.tracks.map((track, index) => (
          <li key={keys[index]} className="track" aria-labelledby={`track-${keys[index]}`}>
            <TrackHeader track={track} position={index + 1} headingId={`track-${keys[index]}`} />
            {track.note ? (
              <blockquote className="note">{track.note}</blockquote>
            ) : (
              !track.voiceMemo && <p className="hint">{t('shared.noNote')}</p>
            )}
            {track.voiceMemo && (
              // A personal memo has no caption file.
              // eslint-disable-next-line jsx-a11y/media-has-caption
              <audio
                controls
                preload="none"
                src={shares.memoUrl(id, track.voiceMemo)}
                aria-label={t('voice.memoFor', { name: track.name })}
              />
            )}
          </li>
        ))}
      </ol>
    </article>
  );
}
