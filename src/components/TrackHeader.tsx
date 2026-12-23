import { useTranslation } from 'react-i18next';
import type { Track } from '../lib/types';
import { formatDuration, formatList } from '../lib/format';

/** Cover art, title, artists and a Spotify link for one track. */
export function TrackHeader({ track, position, headingId }: { track: Track; position: number; headingId: string }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="track-header">
      <span className="track-position" aria-hidden="true">
        {String(position).padStart(2, '0')}
      </span>
      {track.imageUrl ? (
        <img className="cover" src={track.imageUrl} alt="" width={56} height={56} loading="lazy" />
      ) : (
        <span className="cover cover-placeholder" aria-hidden="true" />
      )}
      <div className="track-meta">
        <h3 id={headingId} className="track-title">
          <span className="visually-hidden">{t('track.position', { position })}: </span>
          {track.name}
        </h3>
        <p className="track-artists">
          {t('track.by', { artists: formatList(track.artists, i18n.language) })}
          <span aria-hidden="true"> · </span>
          <span>{formatDuration(track.durationMs, i18n.language)}</span>
        </p>
      </div>
      <a className="button button-ghost spotify-link" href={track.spotifyUrl} target="_blank" rel="noreferrer">
        <span aria-hidden="true">▶</span>
        <span className="visually-hidden">{t('spotify.listenTo', { name: track.name })}</span>
      </a>
    </div>
  );
}
