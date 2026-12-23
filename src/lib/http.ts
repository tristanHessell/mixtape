const TEMPORARY = new Set([502, 503, 504]);

/**
 * Fetches something safe to repeat, trying once more after a dropped
 * connection or a temporary server error.
 */
export async function fetchWithRetry(fetchFn: typeof fetch, url: string, init: RequestInit = {}, delayMs = 500): Promise<Response> {
  try {
    const response = await fetchFn(url, init);
    if (!TEMPORARY.has(response.status)) return response;
  } catch {
    // Fall through to the second try, which reports its own error.
  }
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return fetchFn(url, init);
}
