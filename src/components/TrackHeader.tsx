import { useTranslation } from 'react-i18next';
import type { Track } from '../lib/types';
import { formatDuration, formatList } from '../lib/format';

interface Props {
  track: Track;
  position: number;
  headingId: string;
  playing: boolean;
  onToggle: () => void;
}

/** Cover art, title, artists and a play button for one track. */
export function TrackHeader({ track, position, headingId, playing, onToggle }: Props) {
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
      <button
        type="button"
        className="button button-ghost play-button"
        aria-label={t(playing ? 'player.pause' : 'player.play', { name: track.name })}
        onClick={onToggle}
      >
        <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span>
      </button>
    </div>
  );
}
