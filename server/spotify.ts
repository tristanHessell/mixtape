import { fetchWithRetry } from '../src/lib/http';
import { API_BASE } from '../src/lib/spotify/api';

/** Asks Spotify whose token this is. Undefined if Spotify rejects it. */
export async function getSpotifyUserId(accessToken: string, fetchFn: typeof fetch = fetch): Promise<string | undefined> {
  const response = await fetchWithRetry(fetchFn, `${API_BASE}/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (response.status === 401 || response.status === 403) return undefined;
  if (!response.ok) throw new Error(`Spotify answered ${response.status}`);
  return ((await response.json()) as { id: string }).id;
}
