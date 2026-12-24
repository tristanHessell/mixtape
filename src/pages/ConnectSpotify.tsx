import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useServices } from '../lib/services';

interface Props {
  label?: string;
  /** The page to come back to. Without it, signing in leads to the playlist picker. */
  returnTo?: string;
}

export function ConnectSpotify({ label, returnTo }: Props) {
  const { t } = useTranslation();
  const { auth, redirect } = useServices();
  const [busy, setBusy] = useState(false);

  if (!auth.isConfigured) return <p className="notice">{t('spotify.notConfigured')}</p>;

  return (
    <button
      type="button"
      className="button button-spotify"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        redirect(await auth.beginLogin(returnTo));
      }}
    >
      {busy ? t('spotify.connecting') : (label ?? t('spotify.connect'))}
    </button>
  );
}
