import { useTranslation } from 'react-i18next';
import { useVoiceRecorder } from '../lib/useVoiceRecorder';

interface Props {
  trackName: string;
  value: string | undefined;
  onChange: (dataUrl: string | undefined) => void;
}

export function VoiceMemo({ trackName, value, onChange }: Props) {
  const { t } = useTranslation();
  const { status, start, stop } = useVoiceRecorder(onChange);

  return (
    <div className="voice-memo">
      {value && (
        <div className="voice-memo-player">
          {/* A personal memo has no caption file; the written note beside it is the text alternative. */}
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <audio controls src={value} aria-label={t('voice.memoFor', { name: trackName })} />
          <button
            type="button"
            className="button button-ghost"
            aria-label={t('voice.remove', { name: trackName })}
            onClick={() => onChange(undefined)}
          >
            {t('voice.removeShort')}
          </button>
        </div>
      )}
      {status === 'recording' ? (
        <button type="button" className="button button-danger" onClick={stop}>
          <span className="rec-dot" aria-hidden="true" /> {t('voice.stop')}
        </button>
      ) : (
        status !== 'unsupported' && (
          <button
            type="button"
            className="button button-secondary"
            aria-label={t('voice.record', { name: trackName })}
            onClick={() => void start()}
          >
            <span className="mic-dot" aria-hidden="true" />
            {t('voice.recordShort')}
          </button>
        )
      )}
      <p className="hint" role="status">
        {status === 'recording' && t('voice.recording')}
        {status === 'unsupported' && t('voice.unsupported')}
        {status === 'denied' && t('voice.denied')}
      </p>
    </div>
  );
}
