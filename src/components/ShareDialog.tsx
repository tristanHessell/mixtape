import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Mixtape } from '../lib/types';
import { buildShareUrl, toShared } from '../lib/share';

interface Props {
  mixtape: Mixtape;
  open: boolean;
  onClose: () => void;
}

export function ShareDialog({ mixtape, open, onClose }: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const url = buildShareUrl(mixtape);
  const omitted = toShared(mixtape).omittedVoiceMemos;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setCopyState('idle');
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="share-title" onClose={onClose}>
      <h2 id="share-title">{t('edit.shareTitle')}</h2>
      <p>{t('edit.shareIntro')}</p>
      <label htmlFor="share-url">{t('edit.shareLink')}</label>
      <input id="share-url" className="input" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
      {omitted > 0 && <p className="hint">{t('edit.voiceOmitted', { count: omitted })}</p>}
      <p role="status" className="hint">
        {copyState === 'copied' && t('edit.copied')}
        {copyState === 'failed' && t('edit.copyFailed')}
      </p>
      <div className="dialog-actions">
        <a className="button button-ghost" href={url} target="_blank" rel="noreferrer">
          {t('edit.preview')}
        </a>
        <button type="button" className="button button-secondary" onClick={onClose}>
          {t('edit.close')}
        </button>
        <button type="button" className="button" onClick={() => void copy()}>
          {t('edit.copy')}
        </button>
      </div>
    </dialog>
  );
}
