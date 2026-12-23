// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getStore, type Store } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';
import { ShareClient, ShareError } from '../src/lib/shareClient';
import { sha256Hex, toShared } from '../src/lib/share';
import { makeMixtape } from '../src/test/fixtures';
import { MAX_MEMO_BYTES, MAX_MIXTAPE_BYTES, handleShares, type Deps } from './shares';
import { getSpotifyUserId } from './spotify';

const ORIGIN = 'https://mixtape.example';
const memo = (text: string) => `data:audio/webm;codecs=opus;base64,${btoa(text)}`;
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

let directory: string;
let server: BlobsServer;
let store: Store;
let deps: Deps;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'mixtape-shares-'));
  server = new BlobsServer({ directory, token: 'test' });
  const { port } = await server.start();
  store = getStore({ name: 'shares', siteID: 'site', token: 'test', edgeURL: `http://localhost:${port}`, uncachedEdgeURL: `http://localhost:${port}`, consistency: 'strong' });
  deps = { store, getUserId: async (token) => (token.startsWith('user-') ? token : undefined) };
});

afterAll(async () => {
  await server.stop();
  await rm(directory, { recursive: true, force: true });
});

const api = (path: string, init: RequestInit = {}, user?: string) =>
  handleShares(
    new Request(`${ORIGIN}/api/shares${path}`, { ...init, headers: { ...init.headers, ...(user ? { Authorization: `Bearer ${user}` } : {}) } }),
    deps,
  );

/** The app's real client, talking to the real handler. */
const clientFor = (user?: string) => new ShareClient(async () => user, (url, init) => handleShares(new Request(`${ORIGIN}${url}`, init), deps));

const alex = clientFor('user-alex');
const friend = clientFor();
const status = (code: number) => expect.objectContaining({ status: code }) as ShareError;
const memoKeys = async (id: string) => (await store.list({ prefix: `${id}/memos/` })).blobs.map((b) => b.key);

describe('sharing a mixtape', () => {
  it('lets a friend read what was published, including voice memos', async () => {
    const id = await alex.publish(makeMixtape({ notes: { t1: { text: 'hi', voiceMemo: memo('hello') } } }));
    expect(id).toMatch(/^[A-Za-z0-9]{16}$/);
    const shared = await friend.get(id);
    const hash = await sha256Hex(bytes('hello'));
    expect(shared).toEqual(toShared(makeMixtape({ notes: { t1: { text: 'hi' } } }), new Map([['t1', hash]])));
    expect(JSON.stringify(shared)).not.toContain('user-alex');

    const audio = await api(`/${id}/memos/${hash}`);
    expect(audio.headers.get('content-type')).toBe('audio/webm;codecs=opus');
    expect(audio.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await audio.text()).toBe('hello');
  });

  it('leaves voice memos out when they are turned off', async () => {
    const quiet = new ShareClient(
      async () => 'user-alex',
      (url, init) => handleShares(new Request(`${ORIGIN}${url}`, init), deps),
      { voiceMemos: false },
    );
    const id = await quiet.publish(makeMixtape({ notes: { t1: { text: 'hi', voiceMemo: memo('private') } } }));
    expect((await friend.get(id))?.tracks[0]).toMatchObject({ note: 'hi' });
    expect((await friend.get(id))?.tracks[0]).not.toHaveProperty('voiceMemo');
    expect(await memoKeys(id)).toEqual([]);
  });

  it('keeps the link when updating, and removes replaced memos', async () => {
    const id = await alex.publish(makeMixtape({ notes: { t1: { text: '', voiceMemo: memo('one') }, t2: { text: '', voiceMemo: memo('two') } } }));
    const update = makeMixtape({ title: 'New', notes: { t1: { text: '', voiceMemo: memo('three') }, t2: { text: '', voiceMemo: memo('two') } }, share: { id, stale: true } });
    expect(await alex.publish(update)).toBe(id);
    expect((await friend.get(id))?.title).toBe('New');
    const expected = await Promise.all(['two', 'three'].map(async (t) => `${id}/memos/${await sha256Hex(bytes(t))}`));
    expect((await memoKeys(id)).sort()).toEqual(expected.sort());
  });

  it('removes everything when sharing stops, and shares afresh after that', async () => {
    const mixtape = makeMixtape({ notes: { t1: { text: '', voiceMemo: memo('bye') } } });
    const id = await alex.publish(mixtape);
    await alex.remove(id);
    expect(await friend.get(id)).toBeUndefined();
    expect(await memoKeys(id)).toEqual([]);
    await alex.remove(id); // already gone is fine

    const next = await alex.publish({ ...mixtape, share: { id, stale: true } });
    expect(next).not.toBe(id);
    expect(await friend.get(next)).toBeDefined();
  });

  it('only lets the owner change it', async () => {
    const id = await alex.publish(makeMixtape());
    const sam = clientFor('user-sam');
    await expect(sam.publish(makeMixtape({ title: 'Mine now', share: { id, stale: true } }))).rejects.toEqual(status(403));
    await expect(sam.remove(id)).rejects.toEqual(status(403));
    await expect(friend.remove(id)).rejects.toEqual(status(401));
    const hash = await sha256Hex(bytes('x'));
    const upload = await api(`/${id}/memos/${hash}`, { method: 'PUT', body: 'x', headers: { 'Content-Type': 'audio/webm' } }, 'user-sam');
    expect(upload.status).toBe(403);
    expect((await friend.get(id))?.title).toBe('For the long drive');
  });

  it('needs a valid Spotify sign-in to publish', async () => {
    await expect(friend.publish(makeMixtape())).rejects.toEqual(status(401));
    await expect(clientFor('forged').publish(makeMixtape())).rejects.toEqual(status(401));
    expect((await api('', { method: 'POST' })).status).toBe(401);
  });

  it('says so when Spotify cannot be reached', async () => {
    const response = await handleShares(new Request(`${ORIGIN}/api/shares`, { method: 'POST', headers: { Authorization: 'Bearer t' } }), {
      store,
      getUserId: () => Promise.reject(new Error('down')),
    });
    expect(response.status).toBe(503);
  });

  it('leaves nothing behind when a first publish fails', async () => {
    const before = (await store.list()).blobs.length;
    const bad = makeMixtape({ notes: { t1: { text: '', voiceMemo: `data:text/html;base64,${btoa('<script>')}` } } });
    await expect(alex.publish(bad)).rejects.toEqual(status(415));
    expect((await store.list()).blobs).toHaveLength(before);
  });
});

describe('request checks', () => {
  let id: string;
  beforeAll(async () => {
    id = await alex.publish(makeMixtape());
  });
  const put = (path: string, body: BodyInit, type: string) => api(path, { method: 'PUT', body, headers: { 'Content-Type': type } }, 'user-alex');

  it('does not show a share before it is published', async () => {
    const { id: empty } = (await (await api('', { method: 'POST' }, 'user-alex')).json()) as { id: string };
    expect(await friend.get(empty)).toBeUndefined();
  });

  it.each(['/short', '/abcdefgh12345678/memos/nope', '/a/b/c', `/abcdefgh12345678/memos/${'0'.repeat(64)}`])('404s for %s', async (path) => {
    expect((await api(path)).status).toBe(404);
  });

  it('rejects methods it does not support', async () => {
    expect((await api('')).status).toBe(405);
    expect((await api(`/${id}`, { method: 'PATCH' })).status).toBe(405);
    expect((await api(`/${id}/memos/${'0'.repeat(64)}`, { method: 'DELETE' })).status).toBe(405);
  });

  it('rejects bad or oversized mixtapes', async () => {
    expect((await put(`/${id}`, 'not json', 'application/json')).status).toBe(400);
    expect((await put(`/${id}`, '{"title":1}', 'application/json')).status).toBe(400);
    expect((await put(`/${id}`, 'x'.repeat(MAX_MIXTAPE_BYTES + 1), 'application/json')).status).toBe(413);
    const [track] = toShared(makeMixtape()).tracks;
    const tracks = Array.from({ length: 101 }, (_, i) => ({ ...track, voiceMemo: String(i).padStart(64, '0') }));
    const many = await put(`/${id}`, JSON.stringify({ ...toShared(makeMixtape()), tracks }), 'application/json');
    expect(await many.json()).toEqual({ error: 'too_many_memos' });
  });

  it('rejects memos that are not audio, are too big, or do not match their hash', async () => {
    const path = `/${id}/memos/${'0'.repeat(64)}`;
    expect((await put(path, 'x', 'text/html')).status).toBe(415);
    expect((await put(path, 'x', 'audio/webm')).status).toBe(400);
    expect((await put(path, new Uint8Array(MAX_MEMO_BYTES + 1), 'audio/webm')).status).toBe(413);
    const declared = await api(path, { method: 'PUT', body: 'x', headers: { 'Content-Type': 'audio/webm', 'Content-Length': '99999999' } }, 'user-alex');
    expect(declared.status).toBe(413);
  });

  it('answers range requests, which Safari needs to play audio', async () => {
    const hash = await sha256Hex(bytes('0123456789'));
    await put(`/${id}/memos/${hash}`, '0123456789', 'audio/mp4');
    const range = async (value: string) => {
      const r = await api(`/${id}/memos/${hash}`, { headers: { Range: value } });
      return [r.status, r.headers.get('content-range'), await r.text()];
    };
    expect(await range('bytes=0-1')).toEqual([206, 'bytes 0-1/10', '01']);
    expect(await range('bytes=7-')).toEqual([206, 'bytes 7-9/10', '789']);
    expect(await range('bytes=-3')).toEqual([206, 'bytes 7-9/10', '789']);
    expect(await range('bytes=5-99')).toEqual([206, 'bytes 5-9/10', '56789']);
    expect(await range('bytes=50-')).toEqual([416, 'bytes */10', '']);
    expect(await range('nonsense')).toEqual([200, null, '0123456789']);
  });

  it('hides the details of unexpected errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { get: () => Promise.reject(new Error('secret')) } as unknown as Store;
    const response = await handleShares(new Request(`${ORIGIN}/api/shares/${id}`), { ...deps, store: broken });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('secret');
  });
});

describe('ShareClient', () => {
  const replying = (code: number) => new ShareClient(async () => 't', vi.fn(async () => Response.json({}, { status: code })));

  it('reports server errors', async () => {
    await expect(replying(500).get('x')).rejects.toEqual(status(500));
    await expect(replying(500).publish(makeMixtape())).rejects.toEqual(status(500));
    await expect(replying(500).publish(makeMixtape({ share: { id: 'x', stale: true } }))).rejects.toEqual(status(500));
  });

  it('uses global fetch by default', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}, { status: 404 }));
    expect(await new ShareClient(async () => 't').get('x')).toBeUndefined();
    expect(spy).toHaveBeenCalled();
  });
});

describe('getSpotifyUserId', () => {
  it('asks Spotify who the token belongs to', async () => {
    const fetchFn = vi.fn(async () => Response.json({ id: 'alex' }));
    expect(await getSpotifyUserId('T', fetchFn)).toBe('alex');
    expect(fetchFn).toHaveBeenCalledWith('https://api.spotify.com/v1/me', { headers: { Authorization: 'Bearer T' } });
  });

  it('tells a rejected token from a Spotify problem', async () => {
    expect(await getSpotifyUserId('T', async () => new Response(null, { status: 401 }))).toBeUndefined();
    await expect(getSpotifyUserId('T', async () => new Response(null, { status: 500 }))).rejects.toThrow('500');
  });
});
