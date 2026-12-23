import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Mixtape } from '../lib/types';
import { buildShareUrl } from '../lib/share';
import { voiceMemosEnabled } from '../lib/features';
import { ShareError } from '../lib/shareClient';
import { useServices } from '../lib/services';
import { ConnectSpotify } from '../pages/ConnectSpotify';

interface Props {
  mixtape: Mixtape;
  open: boolean;
  onClose: () => void;
  onShareChange: (share: Mixtape['share']) => void;
}

type Status = 'idle' | 'working' | 'updated' | 'copied' | 'copyFailed';
type ErrorKey = 'edit.shareError' | 'edit.shareStopError' | 'edit.shareNotOwner';

export function ShareDialog({ mixtape, open, onClose, onShareChange }: Props) {
  const { t } = useTranslation();
  const { auth, shares } = useServices();
  const ref = useRef<HTMLDialogElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<ErrorKey | undefined>();
  const { share } = mixtape;
  const url = share ? buildShareUrl(share.id) : '';
  const signedIn = auth.isLoggedIn();
  const working = status === 'working';

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setStatus('idle');
      setError(undefined);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // The button that was pressed goes away, so move focus to the link.
  useEffect(() => {
    if (status === 'updated') linkRef.current?.focus();
  }, [status]);

  async function run(action: () => Promise<void>, done: Status, failure: ErrorKey) {
    setStatus('working');
    setError(undefined);
    try {
      await action();
      setStatus(done);
    } catch (e) {
      setStatus('idle');
      setError(e instanceof ShareError && e.status === 403 ? 'edit.shareNotOwner' : failure);
    }
  }

  const publish = () =>
    run(
      async () => onShareChange({ id: await shares.publish(mixtape), stale: false }),
      'updated',
      'edit.shareError',
    );

  const stop = (id: string) => {
    if (!window.confirm(t('edit.shareStopConfirm'))) return;
    void run(
      async () => {
        await shares.remove(id);
        onShareChange(undefined);
        ref.current?.focus();
      },
      'idle',
      'edit.shareStopError',
    );
  };

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('copied');
    } catch {
      setStatus('copyFailed');
    }
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="share-title" tabIndex={-1} onClose={onClose}>
      <h2 id="share-title">{t('edit.shareTitle')}</h2>
      <p>{t(voiceMemosEnabled() ? 'edit.shareIntroVoice' : 'edit.shareIntro')}</p>
      {share ? (
        <>
          <label htmlFor="share-url">{t('edit.shareLink')}</label>
          <input
            ref={linkRef}
            id="share-url"
            className="input"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
          />
          {share.stale && <p className="notice">{t('edit.shareStale')}</p>}
        </>
      ) : (
        <p className="hint">{t('edit.shareCreateHint')}</p>
      )}
      <p role="status" className="hint">
        {working && t('edit.shareWorking')}
        {status === 'updated' && t('edit.shareUpdated')}
        {status === 'copied' && t('edit.copied')}
        {status === 'copyFailed' && t('edit.copyFailed')}
      </p>
      {error && (
        <p role="alert" className="notice notice-error">
          {t(error)}
        </p>
      )}
      {!signedIn && (
        <div>
          <p>{t('edit.shareConnect')}</p>
          <ConnectSpotify />
        </div>
      )}
      <div className="dialog-actions">
        {share && signedIn && (
          <button type="button" className="button button-danger" disabled={working} onClick={() => stop(share.id)}>
            {t('edit.shareStop')}
          </button>
        )}
        {share && (
          <a className="button button-ghost" href={url} target="_blank" rel="noreferrer">
            {t('edit.preview')}
          </a>
        )}
        <button type="button" className="button button-secondary" onClick={onClose}>
          {t('edit.close')}
        </button>
        {signedIn && (!share || share.stale) && (
          <button type="button" className="button" disabled={working} onClick={() => void publish()}>
            {t(share ? 'edit.shareUpdate' : 'edit.shareCreate')}
          </button>
        )}
        {share && (
          <button
            type="button"
            className={share.stale ? 'button button-secondary' : 'button'}
            onClick={() => void copy()}
          >
            {t('edit.copy')}
          </button>
        )}
      </div>
    </dialog>
  );
}
