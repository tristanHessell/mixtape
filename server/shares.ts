import type { Store } from '@netlify/blobs';
import { MEMO_HASH, SHARE_ID, parseShared, sha256Hex, type SharedMixtape } from '../src/lib/share';

/**
 * The API behind share links.
 *
 *   POST   /api/shares                  reserve an id
 *   GET    /api/shares/:id              what friends see
 *   PUT    /api/shares/:id              publish or update
 *   DELETE /api/shares/:id              stop sharing
 *   GET    /api/shares/:id/memos/:hash  play a voice memo
 *   PUT    /api/shares/:id/memos/:hash  upload a voice memo
 *
 * Anyone with the id can read. Writing needs a Spotify access token, and only
 * the Spotify user who made a share can change it. Memos are uploaded before
 * the mixtape that uses them, so friends never see a half-finished update.
 */

export interface Deps {
  store: Store;
  /** The Spotify user id for an access token, or undefined if it isn't valid. */
  getUserId: (accessToken: string) => Promise<string | undefined>;
}

interface ShareRecord {
  ownerId: string;
  /** Null until it's first published. */
  mixtape: SharedMixtape | null;
}

export const MAX_MIXTAPE_BYTES = 2 * 1024 * 1024;
/** Netlify functions take about 4.5 MB of binary per request. */
export const MAX_MEMO_BYTES = 4 * 1024 * 1024;
export const MAX_MEMOS = 100;

const ROUTE = /^\/api\/shares(?:\/([^/]+)(?:\/memos\/([^/]+))?)?\/?$/;
const AUDIO_TYPE = /^audio\/[\w.+-]+(?:;\s*codecs="?[\w.+, -]+"?)?$/;
const ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

const HEADERS = { 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' };

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: object,
  ) {
    super(`HTTP ${status}`);
  }
}

const fail = (status: number, error: string, extra: object = {}) => new HttpError(status, { error, ...extra });

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { ...HEADERS, 'Cache-Control': 'no-store' } });
}

function newId(): string {
  let id = '';
  while (id.length < 16) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      // Skip bytes that would make some characters likelier than others.
      if (byte < 256 - (256 % ID_ALPHABET.length) && id.length < 16) id += ID_ALPHABET[byte % ID_ALPHABET.length];
    }
  }
  return id;
}

const recordKey = (id: string) => `${id}/mixtape`;
const memoPrefix = (id: string) => `${id}/memos/`;

async function readBody(request: Request, limit: number): Promise<ArrayBuffer> {
  if (Number(request.headers.get('content-length') ?? 0) > limit) throw fail(413, 'too_large');
  const body = await request.arrayBuffer();
  if (body.byteLength > limit) throw fail(413, 'too_large');
  return body;
}

export async function handleShares(request: Request, deps: Deps): Promise<Response> {
  try {
    return await route(request, deps);
  } catch (error) {
    if (error instanceof HttpError) return json(error.body, error.status);
    console.error(error);
    return json({ error: 'server_error' }, 500);
  }
}

async function route(request: Request, { store, getUserId }: Deps): Promise<Response> {
  const match = ROUTE.exec(new URL(request.url).pathname);
  if (!match) throw fail(404, 'not_found');
  const [, id, hash] = match;
  if ((id && !SHARE_ID.test(id)) || (hash && !MEMO_HASH.test(hash))) throw fail(404, 'not_found');
  const { method } = request;

  async function requireUser(): Promise<string> {
    const token = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
    if (!token) throw fail(401, 'sign_in');
    let userId: string | undefined;
    try {
      userId = await getUserId(token);
    } catch {
      throw fail(503, 'spotify_unavailable');
    }
    if (!userId) throw fail(401, 'sign_in');
    return userId;
  }

  async function requireOwned(shareId: string): Promise<ShareRecord> {
    const userId = await requireUser();
    const record = (await store.get(recordKey(shareId), { type: 'json' })) as ShareRecord | null;
    if (!record) throw fail(404, 'not_found');
    if (record.ownerId !== userId) throw fail(403, 'not_owner');
    return record;
  }

  if (!id) {
    if (method !== 'POST') throw fail(405, 'method_not_allowed');
    const record: ShareRecord = { ownerId: await requireUser(), mixtape: null };
    const created = newId();
    await store.setJSON(recordKey(created), record);
    return json({ id: created }, 201);
  }

  if (hash) {
    if (method === 'GET') return readMemo(store, memoPrefix(id) + hash, request.headers.get('range'));
    if (method !== 'PUT') throw fail(405, 'method_not_allowed');
    await requireOwned(id);
    const type = request.headers.get('content-type') ?? '';
    if (!AUDIO_TYPE.test(type)) throw fail(415, 'not_audio');
    const body = await readBody(request, MAX_MEMO_BYTES);
    if ((await sha256Hex(body)) !== hash) throw fail(400, 'hash_mismatch');
    const { blobs } = await store.list({ prefix: memoPrefix(id) });
    if (blobs.length >= MAX_MEMOS * 2) throw fail(409, 'too_many_memos');
    await store.set(memoPrefix(id) + hash, body, { metadata: { type } });
    return json({ ok: true });
  }

  switch (method) {
    case 'GET': {
      const record = (await store.get(recordKey(id), { type: 'json' })) as ShareRecord | null;
      if (!record?.mixtape) throw fail(404, 'not_found');
      return json(record.mixtape);
    }
    case 'PUT': {
      const { ownerId } = await requireOwned(id);
      const mixtape = parseBody(await readBody(request, MAX_MIXTAPE_BYTES));
      if (!mixtape) throw fail(400, 'invalid_mixtape');
      const used = new Set(mixtape.tracks.flatMap((t) => t.voiceMemo ?? []));
      if (used.size > MAX_MEMOS) throw fail(400, 'too_many_memos');
      const found = await Promise.all([...used].map((h) => store.getMetadata(memoPrefix(id) + h)));
      const missing = [...used].filter((_, index) => !found[index]);
      if (missing.length > 0) throw fail(409, 'missing_memos', { missing });
      await store.setJSON(recordKey(id), { ownerId, mixtape } satisfies ShareRecord);
      const { blobs } = await store.list({ prefix: memoPrefix(id) });
      const unused = blobs.filter(({ key }) => !used.has(key.slice(memoPrefix(id).length)));
      await Promise.all(unused.map(({ key }) => store.delete(key)));
      return json({ ok: true });
    }
    case 'DELETE': {
      await requireOwned(id);
      const { blobs } = await store.list({ prefix: memoPrefix(id) });
      await Promise.all(blobs.map(({ key }) => store.delete(key)));
      // Last, so a failure above leaves a share its owner can still remove.
      await store.delete(recordKey(id));
      return json({ ok: true });
    }
    default:
      throw fail(405, 'method_not_allowed');
  }
}

function parseBody(body: ArrayBuffer): SharedMixtape | undefined {
  try {
    return parseShared(JSON.parse(new TextDecoder().decode(body)));
  } catch {
    return undefined;
  }
}

/** Safari only plays audio from servers that answer range requests. */
async function readMemo(store: Store, key: string, range: string | null): Promise<Response> {
  const memo = await store.getWithMetadata(key, { type: 'arrayBuffer' });
  if (!memo) throw fail(404, 'not_found');
  const size = memo.data.byteLength;
  const headers: Record<string, string> = {
    ...HEADERS,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600',
    'Content-Type': String(memo.metadata.type),
  };
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? [];
  if (!first && !last) return new Response(memo.data, { headers });
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } });
  return new Response(memo.data.slice(start, end + 1), {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}` },
  });
}
