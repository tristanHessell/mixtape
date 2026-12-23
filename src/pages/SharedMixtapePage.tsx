import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { decodeShare } from '../lib/share';
import { useServices } from '../lib/services';
import { trackKeys } from '../lib/trackKeys';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { TrackHeader } from '../components/TrackHeader';

/** The read-only view friends see. */
export function SharedMixtapePage() {
  const { t } = useTranslation();
  const { hash } = useLocation();
  const { repository } = useServices();
  const shared = useMemo(() => decodeShare(hash.replace(/^#/, '')), [hash]);
  const [isOwner, setIsOwner] = useState(false);
  useDocumentTitle(shared?.title ?? t('shared.title'));

  useEffect(() => {
    if (shared) void repository.get(shared.id).then((m) => setIsOwner(!!m));
  }, [shared, repository]);

  if (!shared) {
    return (
      <div className="page">
        <h1>{t('shared.title')}</h1>
        <p role="alert">{t('shared.invalid')}</p>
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
            {isOwner && (
              <Link className="button button-secondary" to={`/mixtapes/${shared.id}`}>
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
              <p className="hint">{t('shared.noNote')}</p>
            )}
          </li>
        ))}
      </ol>
    </article>
  );
}
