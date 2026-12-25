/**
 * Spotify sign-in with the Authorization Code + PKCE flow, which needs no
 * client secret and so works from a front-end-only app.
 * https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow
 */

export const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
export const TOKEN_URL = 'https://accounts.spotify.com/api/token';
/** What the Web Playback SDK needs, plus permission to start a song on it. */
const STREAMING_SCOPES = ['streaming', 'user-read-email', 'user-read-private', 'user-modify-playback-state'];
export const SCOPES = ['playlist-read-private', 'playlist-read-collaborative', ...STREAMING_SCOPES];

const TOKEN_KEY = 'mixtape:spotify:token';
const VERIFIER_KEY = 'mixtape:spotify:verifier';
const STATE_KEY = 'mixtape:spotify:state';
const RETURN_KEY = 'mixtape:spotify:return';

export interface SpotifyToken {
  accessToken: string;
  refreshToken?: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** What the listener agreed to, separated by spaces. Missing on sign-ins from before full songs. */
  scope?: string;
}

export interface AuthConfig {
  clientId: string;
  redirectUri: string;
}

export class SpotifyAuthError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'SpotifyAuthError';
  }
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';

export function randomString(length: number): string {
  const values = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(values, (v) => ALPHABET[v % ALPHABET.length]).join('');
}

function base64Url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(digest);
}

export function defaultAuthConfig(): AuthConfig {
  return {
    clientId: import.meta.env.VITE_SPOTIFY_CLIENT_ID ?? '',
    redirectUri: `${window.location.origin}/callback`,
  };
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
}

export class SpotifyAuth {
  private refreshing: Promise<string | undefined> | undefined;

  constructor(
    private readonly config: AuthConfig,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
    private readonly local: Storage = window.localStorage,
    private readonly session: Storage = window.sessionStorage,
    private readonly now: () => number = Date.now,
  ) {}

  get isConfigured(): boolean {
    return this.config.clientId.length > 0;
  }

  /** Builds the Spotify consent URL and remembers the PKCE verifier, and the page to come back to. */
  async beginLogin(returnTo?: string): Promise<string> {
    const verifier = randomString(64);
    const state = randomString(16);
    this.session.setItem(VERIFIER_KEY, verifier);
    this.session.setItem(STATE_KEY, state);
    if (returnTo) this.session.setItem(RETURN_KEY, returnTo);
    else this.session.removeItem(RETURN_KEY);
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      response_type: 'code',
      redirect_uri: this.config.redirectUri,
      code_challenge_method: 'S256',
      code_challenge: await codeChallenge(verifier),
      scope: SCOPES.join(' '),
      state,
    });
    return `${AUTHORIZE_URL}?${params.toString()}`;
  }

  /** The page sign-in started from, if it asked to come back. Forgets it. */
  takeReturnPath(): string | undefined {
    const path = this.session.getItem(RETURN_KEY) ?? undefined;
    this.session.removeItem(RETURN_KEY);
    return path;
  }

  /** Handles the redirect back from Spotify. */
  async completeLogin(search: string): Promise<SpotifyToken> {
    const params = new URLSearchParams(search);
    const error = params.get('error');
    if (error) throw new SpotifyAuthError(error);
    const code = params.get('code');
    const verifier = this.session.getItem(VERIFIER_KEY);
    const expectedState = this.session.getItem(STATE_KEY);
    this.session.removeItem(VERIFIER_KEY);
    this.session.removeItem(STATE_KEY);
    if (!code || !verifier) throw new SpotifyAuthError('missing_code');
    if (!expectedState || params.get('state') !== expectedState) throw new SpotifyAuthError('state_mismatch');
    return this.requestToken({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.redirectUri,
      code_verifier: verifier,
    });
  }

  /**
   * A valid access token, refreshed if needed; undefined when signed out.
   * Throws if Spotify can't be reached to refresh it, which doesn't sign you out.
   */
  async getAccessToken(): Promise<string | undefined> {
    const token = this.readToken();
    if (!token) return undefined;
    if (token.expiresAt - 60_000 > this.now()) return token.accessToken;
    if (!token.refreshToken) {
      this.logout();
      return undefined;
    }
    // Callers that arrive together share one refresh.
    this.refreshing ??= this.refresh(token.refreshToken).finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  private async refresh(refreshToken: string): Promise<string | undefined> {
    try {
      const refreshed = await this.requestToken({ grant_type: 'refresh_token', refresh_token: refreshToken });
      return refreshed.accessToken;
    } catch (error) {
      const rejected = error instanceof SpotifyAuthError && (error.status === 400 || error.status === 401);
      if (!rejected) throw error;
      this.logout();
      return undefined;
    }
  }

  isLoggedIn(): boolean {
    return this.readToken() !== undefined;
  }

  /** Whether this sign-in allows full songs. Spotify also needs the listener to have Premium. */
  canStream(): boolean {
    const granted = this.readToken()?.scope?.split(' ') ?? [];
    return STREAMING_SCOPES.every((scope) => granted.includes(scope));
  }

  logout(): void {
    this.local.removeItem(TOKEN_KEY);
  }

  private readToken(): SpotifyToken | undefined {
    const raw = this.local.getItem(TOKEN_KEY);
    if (!raw) return undefined;
    try {
      const token = JSON.parse(raw) as SpotifyToken;
      return typeof token.accessToken === 'string' ? token : undefined;
    } catch {
      return undefined;
    }
  }

  private async requestToken(body: Record<string, string>): Promise<SpotifyToken> {
    const response = await this.fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.config.clientId, ...body }),
    });
    if (!response.ok) throw new SpotifyAuthError('token_request_failed', response.status);
    const data = (await response.json()) as TokenResponse;
    const previous = this.readToken();
    const refreshToken = data.refresh_token ?? previous?.refreshToken;
    const scope = data.scope ?? (body.grant_type === 'refresh_token' ? previous?.scope : undefined);
    const token: SpotifyToken = {
      accessToken: data.access_token,
      expiresAt: this.now() + data.expires_in * 1000,
      ...(refreshToken ? { refreshToken } : {}),
      ...(scope ? { scope } : {}),
    };
    this.local.setItem(TOKEN_KEY, JSON.stringify(token));
    return token;
  }
}
