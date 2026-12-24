import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/800.css';
import './styles.css';
import './i18n';
import { App } from './App';
import { ServicesProvider, type Services } from './lib/services';
import { LocalStorageMixtapeRepository } from './lib/storage';
import { voiceMemosEnabled } from './lib/features';
import { ShareClient } from './lib/shareClient';
import { SpotifyAuth, defaultAuthConfig } from './lib/spotify/auth';
import { loadEmbedApi } from './lib/spotify/embed';
import { SpotifyClient } from './lib/spotify/api';

const auth = new SpotifyAuth(defaultAuthConfig());
const services: Services = {
  repository: new LocalStorageMixtapeRepository(),
  auth,
  spotify: new SpotifyClient(() => auth.getAccessToken()),
  shares: new ShareClient(() => auth.getAccessToken(), undefined, { voiceMemos: voiceMemosEnabled() }),
  loadPlayer: loadEmbedApi,
  redirect: (url) => window.location.assign(url),
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ServicesProvider services={services}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ServicesProvider>
  </StrictMode>,
);
