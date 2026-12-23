import { fetchWithRetry } from './http';

const reply = (status: number) => ({ status }) as Response;

describe('fetchWithRetry', () => {
  it.each([
    ['a temporary error', () => Promise.resolve(reply(503))],
    ['a dropped connection', () => Promise.reject(new TypeError('offline'))],
  ])('tries once more after %s', async (_name, first) => {
    const fetchFn = vi.fn().mockImplementationOnce(first).mockResolvedValueOnce(reply(200));
    expect((await fetchWithRetry(fetchFn, '/x', { method: 'GET' }, 1)).status).toBe(200);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('gives up after the second try', async () => {
    const fetchFn = vi.fn().mockResolvedValue(reply(503));
    expect((await fetchWithRetry(fetchFn, '/x', {}, 1)).status).toBe(503);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it.each([200, 401, 404, 500])('does not repeat a %i', async (status) => {
    const fetchFn = vi.fn().mockResolvedValue(reply(status));
    expect((await fetchWithRetry(fetchFn, '/x')).status).toBe(status);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
