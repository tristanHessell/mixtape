import { SCOPES, SpotifyAuth, SpotifyAuthError, TOKEN_URL, codeChallenge, defaultAuthConfig, randomString } from './auth';

const config = { clientId: 'client-123', redirectUri: 'http://localhost/callback' };

function tokenResponse(body: object, ok = true) {
  return { ok, status: ok ? 200 : 400, json: async () => body } as Response;
}

function makeAuth(fetchFn = vi.fn(), now = () => 1_000_000) {
  return { auth: new SpotifyAuth(config, fetchFn, localStorage, sessionStorage, now), fetchFn };
}

async function loginUrlState(auth: SpotifyAuth) {
  const url = new URL(await auth.beginLogin());
  return url.searchParams.get('state')!;
}

describe('PKCE helpers', () => {
  it('makes random strings from the allowed alphabet', () => {
    const s = randomString(64);
    expect(s).toHaveLength(64);
    expect(s).toMatch(/^[A-Za-z0-9\-._~]+$/);
  });

  it('computes the RFC 7636 S256 challenge', async () => {
    // Test vector from RFC 7636 appendix B.
    expect(await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });

  it('reads the client id from the environment', () => {
    expect(defaultAuthConfig().redirectUri).toBe(`${window.location.origin}/callback`);
    expect(typeof defaultAuthConfig().clientId).toBe('string');
  });
});

describe('SpotifyAuth', () => {
  it('reports whether a client id is configured', () => {
    expect(makeAuth().auth.isConfigured).toBe(true);
    expect(new SpotifyAuth({ ...config, clientId: '' }).isConfigured).toBe(false);
  });

  it('builds the authorize URL', async () => {
    const { auth } = makeAuth();
    const url = new URL(await auth.beginLogin());
    expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(url.searchParams.get('client_id')).toBe('client-123');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toContain('playlist-read-private');
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri);
  });

  it('exchanges the code for a token and stores it', async () => {
    const fetchFn = vi.fn(async () => tokenResponse({ access_token: 'AT', refresh_token: 'RT', expires_in: 3600 }));
    const { auth } = makeAuth(fetchFn);
    const state = await loginUrlState(auth);
    const token = await auth.completeLogin(`?code=abc&state=${state}`);

    expect(token).toEqual({ accessToken: 'AT', refreshToken: 'RT', expiresAt: 1_000_000 + 3_600_000 });
    expect(auth.isLoggedIn()).toBe(true);
    expect(await auth.getAccessToken()).toBe('AT');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(TOKEN_URL);
    const body = init.body as URLSearchParams;
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code_verifier')).toHaveLength(64);
  });

  it('knows whether full songs were allowed, and remembers after a refresh', async () => {
    const answer = { access_token: 'AT', refresh_token: 'RT', expires_in: 0 };
    const fetchFn = vi.fn(async () => tokenResponse(answer));
    const { auth } = makeAuth(fetchFn);
    expect(auth.canStream()).toBe(false);
    await auth.completeLogin(`?code=abc&state=${await loginUrlState(auth)}`);
    expect(auth.canStream()).toBe(false);
    fetchFn.mockResolvedValueOnce(tokenResponse({ ...answer, scope: SCOPES.join(' ') }));
    await auth.completeLogin(`?code=abc&state=${await loginUrlState(auth)}`);
    expect(auth.canStream()).toBe(true);
    await auth.getAccessToken();
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(auth.canStream()).toBe(true);
  });

  it('remembers the page to return to, once', async () => {
    const { auth } = makeAuth();
    await auth.beginLogin('/s/abc');
    expect(auth.takeReturnPath()).toBe('/s/abc');
    expect(auth.takeReturnPath()).toBeUndefined();
    await auth.beginLogin('/s/abc');
    await auth.beginLogin();
    expect(auth.takeReturnPath()).toBeUndefined();
  });

  it('rejects an error, a missing code, and a state mismatch', async () => {
    const { auth } = makeAuth();
    await expect(auth.completeLogin('?error=access_denied')).rejects.toThrow('access_denied');
    await expect(auth.completeLogin('?code=abc&state=x')).rejects.toThrow('missing_code');
    await loginUrlState(auth);
    await expect(auth.completeLogin('?code=abc&state=wrong')).rejects.toBeInstanceOf(SpotifyAuthError);
  });

  it('rejects when the token request fails', async () => {
    const { auth } = makeAuth(vi.fn(async () => tokenResponse({}, false)));
    const state = await loginUrlState(auth);
    await expect(auth.completeLogin(`?code=abc&state=${state}`)).rejects.toThrow('token_request_failed');
  });

  it('refreshes an expiring token and keeps the old refresh token', async () => {
    let now = 0;
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse({ access_token: 'AT1', refresh_token: 'RT', expires_in: 3600 }))
      .mockResolvedValueOnce(tokenResponse({ access_token: 'AT2', expires_in: 3600 }));
    const { auth } = makeAuth(fetchFn, () => now);
    const state = await loginUrlState(auth);
    await auth.completeLogin(`?code=abc&state=${state}`);

    now = 3_600_000; // expired
    expect(await auth.getAccessToken()).toBe('AT2');
    const body = (fetchFn.mock.calls[1]![1] as RequestInit).body as URLSearchParams;
    expect(body.get('grant_type')).toBe('refresh_token');
    expect(body.get('refresh_token')).toBe('RT');
    expect(JSON.parse(localStorage.getItem('mixtape:spotify:token')!).refreshToken).toBe('RT');
  });

  it('logs out when an expired token cannot be refreshed', async () => {
    const { auth } = makeAuth(vi.fn(async () => tokenResponse({}, false)), () => 10_000_000);
    localStorage.setItem('mixtape:spotify:token', JSON.stringify({ accessToken: 'x', refreshToken: 'r', expiresAt: 0 }));
    expect(await auth.getAccessToken()).toBeUndefined();
    expect(auth.isLoggedIn()).toBe(false);

    localStorage.setItem('mixtape:spotify:token', JSON.stringify({ accessToken: 'x', expiresAt: 0 }));
    expect(await auth.getAccessToken()).toBeUndefined();
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('shares one refresh between callers that arrive together', async () => {
    const fetchFn = vi.fn(async () => tokenResponse({ access_token: 'NEW', refresh_token: 'R2', expires_in: 3600 }));
    const { auth } = makeAuth(fetchFn);
    localStorage.setItem('mixtape:spotify:token', JSON.stringify({ accessToken: 'x', refreshToken: 'r', expiresAt: 0 }));
    expect(await Promise.all([auth.getAccessToken(), auth.getAccessToken()])).toEqual(['NEW', 'NEW']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('stays signed in when a refresh fails for a temporary reason, and can try again', async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce({ ok: false, status: 503 } as Response)
      .mockResolvedValueOnce(tokenResponse({ access_token: 'NEW', expires_in: 3600 }));
    const { auth } = makeAuth(fetchFn);
    localStorage.setItem('mixtape:spotify:token', JSON.stringify({ accessToken: 'x', refreshToken: 'r', expiresAt: 0 }));
    await expect(auth.getAccessToken()).rejects.toThrow('offline');
    await expect(auth.getAccessToken()).rejects.toThrow('token_request_failed');
    expect(auth.isLoggedIn()).toBe(true);
    expect(await auth.getAccessToken()).toBe('NEW');
  });

  it('treats missing or corrupt tokens as signed out', async () => {
    const { auth } = makeAuth();
    expect(await auth.getAccessToken()).toBeUndefined();
    localStorage.setItem('mixtape:spotify:token', '{bad');
    expect(auth.isLoggedIn()).toBe(false);
    localStorage.setItem('mixtape:spotify:token', '{"foo":1}');
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('logs out', () => {
    localStorage.setItem('mixtape:spotify:token', JSON.stringify({ accessToken: 'x', expiresAt: 9e15 }));
    const { auth } = makeAuth();
    auth.logout();
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('uses window storage and fetch by default', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(tokenResponse({ access_token: 'A', expires_in: 1 }));
    const auth = new SpotifyAuth(config);
    const state = await loginUrlState(auth);
    await auth.completeLogin(`?code=c&state=${state}`);
    expect(spy).toHaveBeenCalled();
  });
});
