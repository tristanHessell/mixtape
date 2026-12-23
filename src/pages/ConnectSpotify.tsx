import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useServices } from '../lib/services';

export function ConnectSpotify() {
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
        redirect(await auth.beginLogin());
      }}
    >
      {busy ? t('spotify.connecting') : t('spotify.connect')}
    </button>
  );
}
