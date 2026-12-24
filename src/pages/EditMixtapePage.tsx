import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useServices } from '../lib/services';
import type { Mixtape, TrackNote } from '../lib/types';
import { voiceMemosEnabled } from '../lib/features';
import { trackKeys } from '../lib/trackKeys';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { Player, usePlayback } from '../components/Player';
import { TrackHeader } from '../components/TrackHeader';
import { VoiceMemo } from '../components/VoiceMemo';
import { ShareDialog } from '../components/ShareDialog';

type SaveState = 'saved' | 'saving' | 'error';

export function EditMixtapePage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { repository, shares } = useServices();
  const navigate = useNavigate();
  const [mixtape, setMixtape] = useState<Mixtape | null | undefined>();
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const player = usePlayback();
  const { playback } = player;
  const [sharing, setSharing] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  useDocumentTitle(mixtape ? mixtape.title || t('home.untitled') : t('edit.title'));

  useEffect(() => {
    void repository.get(id).then((m) => setMixtape(m ?? null));
  }, [id, repository]);

  const update = useCallback(
    (next: Mixtape) => {
      setMixtape(next);
      setSaveState('saving');
      repository.save(next).then(
        () => setSaveState('saved'),
        () => setSaveState('error'),
      );
    },
    [repository],
  );

  if (mixtape === undefined) return <p role="status">{t('app.loading')}</p>;
  if (mixtape === null) {
    return (
      <div className="page">
        <h1>{t('edit.title')}</h1>
        <p role="alert">{t('edit.notFound')}</p>
        <Link to="/">{t('notFound.back')}</Link>
      </div>
    );
  }

  const keys = trackKeys(mixtape.tracks);

  /** A change friends can't see until the shared copy is updated. */
  const edit = (next: Mixtape) => update(next.share ? { ...next, share: { ...next.share, stale: true } } : next);

  const setField = (field: 'title' | 'description' | 'recipient' | 'sender', value: string) =>
    edit({ ...mixtape, [field]: value });

  const setNote = (key: string, patch: Partial<TrackNote>) => {
    const current: TrackNote = mixtape.notes[key] ?? { text: '' };
    const merged: TrackNote = { ...current, ...patch };
    if (!merged.voiceMemo) delete merged.voiceMemo;
    edit({ ...mixtape, notes: { ...mixtape.notes, [key]: merged } });
  };

  async function remove() {
    if (!mixtape) return;
    const title = mixtape.title || t('home.untitled');
    if (!window.confirm(t(mixtape.share ? 'edit.deleteSharedConfirm' : 'edit.deleteConfirm', { title }))) return;
    setDeleteFailed(false);
    try {
      if (mixtape.share) await shares.remove(mixtape.share.id);
    } catch {
      setDeleteFailed(true);
      return;
    }
    await repository.remove(mixtape.id);
    navigate('/');
  }

  return (
    <div className="page">
      <div className="page-heading">
        <h1>{mixtape.title || t('home.untitled')}</h1>
        <div className="toolbar">
          <span className="save-state hint" role="status">
            {saveState === 'saving' && t('edit.saving')}
            {saveState === 'saved' && t('edit.saved')}
          </span>
          <button type="button" className="button" onClick={() => setSharing(true)}>
            {t('edit.share')}
          </button>
        </div>
      </div>
      {saveState === 'error' && (
        <p role="alert" className="notice notice-error">
          {t('edit.saveError')}
        </p>
      )}

      <section className="card" aria-labelledby="details-heading">
        <h2 id="details-heading">{t('edit.details')}</h2>
        <div className="field">
          <label htmlFor="mixtape-title">{t('edit.fieldTitle')}</label>
          <input
            id="mixtape-title"
            className="input"
            value={mixtape.title}
            onChange={(e) => setField('title', e.target.value)}
          />
        </div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="mixtape-recipient">{t('edit.fieldRecipient')}</label>
            <input
              id="mixtape-recipient"
              className="input"
              value={mixtape.recipient}
              onChange={(e) => setField('recipient', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="mixtape-sender">{t('edit.fieldSender')}</label>
            <input
              id="mixtape-sender"
              className="input"
              value={mixtape.sender}
              onChange={(e) => setField('sender', e.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="mixtape-description">{t('edit.fieldDescription')}</label>
          <textarea
            id="mixtape-description"
            className="input"
            rows={4}
            aria-describedby="mixtape-description-hint"
            value={mixtape.description}
            onChange={(e) => setField('description', e.target.value)}
          />
          <p id="mixtape-description-hint" className="hint">
            {t('edit.fieldDescriptionHint')}
          </p>
        </div>
      </section>

      <section aria-labelledby="tracks-heading">
        <h2 id="tracks-heading">{t('edit.tracks')}</h2>
        <ol className="track-list">
          {mixtape.tracks.map((track, index) => {
            const key = keys[index]!;
            const note = mixtape.notes[key];
            const noteId = `note-${key}`;
            return (
              <li key={key} className="track" aria-labelledby={`track-${key}`}>
                <TrackHeader
                  track={track}
                  position={index + 1}
                  headingId={`track-${key}`}
                  playing={playback.index === index && playback.playing}
                  onToggle={() => player.toggle(index)}
                />
                <div className="field">
                  <label htmlFor={noteId}>{t('edit.whyLabel', { name: track.name })}</label>
                  <textarea
                    id={noteId}
                    className="input"
                    rows={2}
                    aria-describedby={`${noteId}-hint`}
                    value={note?.text ?? ''}
                    onChange={(e) => setNote(key, { text: e.target.value })}
                  />
                  <p id={`${noteId}-hint`} className="hint">
                    {t('edit.whyHint')}
                  </p>
                </div>
                {voiceMemosEnabled() && (
                  <VoiceMemo
                    trackName={track.name}
                    value={note?.voiceMemo}
                    onChange={(voiceMemo) => setNote(key, voiceMemo ? { voiceMemo } : { voiceMemo: '' })}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <div className="danger-zone">
        {deleteFailed && (
          <p role="alert" className="notice notice-error">
            {t('edit.deleteError')}
          </p>
        )}
        <button type="button" className="button button-danger" onClick={() => void remove()}>
          {t('edit.delete')}
        </button>
      </div>

      <Player tracks={mixtape.tracks} state={player} />

      <ShareDialog
        mixtape={mixtape}
        open={sharing}
        onClose={() => setSharing(false)}
        onShareChange={(share) => {
          const next = { ...mixtape };
          delete next.share;
          update(share ? { ...next, share } : next);
        }}
      />
    </div>
  );
}
