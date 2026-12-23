import type { Page } from '@playwright/test';
import { savedMixtape } from './spotify';

export const SHARE_ID = 'abcdefgh12345678';

export interface FakeServer {
  mixtapes: Map<string, unknown>;
  memos: Map<string, { type: string; body: Buffer }>;
}

export const sharedMixtape = {
  title: savedMixtape.title,
  description: savedMixtape.description,
  recipient: savedMixtape.recipient,
  sender: savedMixtape.sender,
  playlist: savedMixtape.playlist,
  tracks: savedMixtape.tracks.map((t) => ({
    ...t,
    note: (savedMixtape.notes as Record<string, { text: string }>)[t.id]?.text ?? '',
  })),
};

export function fakeServer(): FakeServer {
  return { mixtapes: new Map(), memos: new Map() };
}

/** Stands in for the share API. `server/shares.test.ts` covers the real one. */
export async function mockShares(page: Page, server: FakeServer) {
  await page.route('**/api/shares**', async (route) => {
    const request = route.request();
    const method = request.method();
    const [, , , id, , hash] = new URL(request.url()).pathname.split('/');
    if (method !== 'GET' && request.headers()['authorization'] !== 'Bearer e2e-access') {
      return route.fulfill({ status: 401, json: { error: 'sign_in' } });
    }
    if (!id) return route.fulfill({ status: 201, json: { id: SHARE_ID } });
    if (hash) {
      if (method === 'PUT') {
        server.memos.set(hash, { type: request.headers()['content-type']!, body: request.postDataBuffer()! });
        return route.fulfill({ json: { ok: true } });
      }
      const memo = server.memos.get(hash);
      return memo ? route.fulfill({ contentType: memo.type, body: memo.body }) : route.fulfill({ status: 404, json: {} });
    }
    if (method === 'DELETE') {
      server.mixtapes.delete(id);
      return route.fulfill({ json: { ok: true } });
    }
    if (method === 'PUT') {
      const mixtape = request.postDataJSON() as { tracks: Array<{ voiceMemo?: string }> };
      const missing = mixtape.tracks.flatMap((t) => (t.voiceMemo && !server.memos.has(t.voiceMemo) ? [t.voiceMemo] : []));
      if (missing.length > 0) return route.fulfill({ status: 409, json: { error: 'missing_memos', missing } });
      server.mixtapes.set(id, mixtape);
      return route.fulfill({ json: { ok: true } });
    }
    const mixtape = server.mixtapes.get(id);
    return mixtape ? route.fulfill({ json: mixtape }) : route.fulfill({ status: 404, json: { error: 'not_found' } });
  });
}
