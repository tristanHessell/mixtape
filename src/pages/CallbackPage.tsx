import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useServices } from '../lib/services';

export function CallbackPage() {
  const { t } = useTranslation();
  const { auth } = useServices();
  const location = useLocation();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const [returnTo, setReturnTo] = useState<string | undefined>();
  const started = useRef(false);

  useEffect(() => {
    // The code is single-use; guard against StrictMode's double effect.
    if (started.current) return;
    started.current = true;
    const path = auth.takeReturnPath();
    auth.completeLogin(location.search).then(
      () => navigate(path ?? '/new', { replace: true }),
      () => {
        setReturnTo(path);
        setFailed(true);
      },
    );
  }, [auth, location.search, navigate]);

  return (
    <div className="page">
      <h1>{t('spotify.connect')}</h1>
      {failed ? (
        <div role="alert">
          <p>{t('spotify.error')}</p>
          <Link to={returnTo ?? '/'}>{t(returnTo ? 'spotify.goBack' : 'notFound.back')}</Link>
        </div>
      ) : (
        <p role="status">{t('spotify.connecting')}</p>
      )}
    </div>
  );
}
