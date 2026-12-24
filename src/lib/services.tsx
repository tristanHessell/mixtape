import { createContext, useContext, type ReactNode } from 'react';
import type { MixtapeRepository } from './storage';
import type { EmbedApi } from './spotify/embed';
import type { ShareClient } from './shareClient';
import type { SpotifyAuth } from './spotify/auth';
import type { SpotifyClient } from './spotify/api';

export interface Services {
  repository: MixtapeRepository;
  auth: SpotifyAuth;
  spotify: SpotifyClient;
  shares: ShareClient;
  /** Loads Spotify's player, on first use. */
  loadPlayer: () => Promise<EmbedApi>;
  /** Indirection so tests don't navigate away. */
  redirect: (url: string) => void;
}

const ServicesContext = createContext<Services | undefined>(undefined);

export function ServicesProvider({ services, children }: { services: Services; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices must be used inside ServicesProvider');
  return services;
}
