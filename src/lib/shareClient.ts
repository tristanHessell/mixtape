import { fetchWithRetry } from './http';
import { parseShared, sha256Hex, toShared, type SharedMixtape } from './share';
import type { Mixtape } from './types';

export class ShareError extends Error {
  constructor(readonly status: number) {
    super(`Share request failed (${status})`);
    this.name = 'ShareError';
  }
}

function decodeDataUrl(dataUrl: string): { type: string; bytes: ArrayBuffer } {
  const split = dataUrl.indexOf(';base64,');
  const binary = atob(dataUrl.slice(split + ';base64,'.length));
  return { type: dataUrl.slice('data:'.length, split), bytes: Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer };
}

/** Publishes mixtapes to, and reads them from, the server in `server/shares.ts`. */
export class ShareClient {
  constructor(
    private readonly getToken: () => Promise<string | undefined>,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
    private readonly options = { voiceMemos: true },
  ) {}

  /** Undefined if nothing is shared under this id. */
  async get(id: string): Promise<SharedMixtape | undefined> {
    const response = await fetchWithRetry(this.fetchFn, `/api/shares/${encodeURIComponent(id)}`);
    if (response.status === 404) return undefined;
    if (!response.ok) throw new ShareError(response.status);
    return parseShared(await response.json());
  }

  memoUrl(id: string, hash: string): string {
    return `/api/shares/${id}/memos/${hash}`;
  }

  /** Creates the share, or updates it if there is one, and returns its id. */
  async publish(mixtape: Mixtape): Promise<string> {
    const memos = new Map<string, { type: string; bytes: ArrayBuffer }>();
    const hashes = new Map<string, string>();
    for (const [key, note] of Object.entries(mixtape.notes)) {
      if (!note.voiceMemo || !this.options.voiceMemos) continue;
      const memo = decodeDataUrl(note.voiceMemo);
      const hash = await sha256Hex(memo.bytes);
      memos.set(hash, memo);
      hashes.set(key, hash);
    }
    const body = JSON.stringify(toShared(mixtape, hashes));

    if (mixtape.share) {
      try {
        await this.put(mixtape.share.id, body, memos);
        return mixtape.share.id;
      } catch (error) {
        // Removed from the server some other way, so share it afresh.
        if (!(error instanceof ShareError && error.status === 404)) throw error;
      }
    }
    const created = await this.send('POST', '/api/shares');
    if (!created.ok) throw new ShareError(created.status);
    const { id } = (await created.json()) as { id: string };
    try {
      await this.put(id, body, memos);
    } catch (error) {
      await this.remove(id).catch(() => {}); // Nobody has the link yet, so tidy up.
      throw error;
    }
    return id;
  }

  async remove(id: string): Promise<void> {
    const response = await this.send('DELETE', `/api/shares/${id}`);
    if (!response.ok && response.status !== 404) throw new ShareError(response.status);
  }

  private async put(id: string, body: string, memos: Map<string, { type: string; bytes: ArrayBuffer }>): Promise<void> {
    const putMixtape = () => this.send('PUT', `/api/shares/${id}`, body, 'application/json');
    let response = await putMixtape();
    if (response.status === 409) {
      const { missing } = (await response.json()) as { missing: string[] };
      for (const hash of missing) {
        const memo = memos.get(hash)!;
        const upload = await this.send('PUT', this.memoUrl(id, hash), memo.bytes, memo.type);
        if (!upload.ok) throw new ShareError(upload.status);
      }
      response = await putMixtape();
    }
    if (!response.ok) throw new ShareError(response.status);
  }

  private async send(method: string, url: string, body?: BodyInit, type?: string): Promise<Response> {
    const token = await this.getToken();
    if (!token) throw new ShareError(401);
    const headers = { Authorization: `Bearer ${token}`, ...(type ? { 'Content-Type': type } : {}) };
    return this.fetchFn(url, { method, headers, ...(body === undefined ? {} : { body }) });
  }
}
