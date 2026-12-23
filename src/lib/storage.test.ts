import { LocalStorageMixtapeRepository, StorageQuotaError } from './storage';
import { makeMixtape } from '../test/fixtures';

describe('LocalStorageMixtapeRepository', () => {
  it('saves, gets, lists newest first and removes', async () => {
    const repo = new LocalStorageMixtapeRepository();
    vi.spyOn(Date.prototype, 'toISOString').mockReturnValueOnce('2026-01-01T00:00:00.000Z');
    await repo.save(makeMixtape({ id: 'a' }));
    vi.spyOn(Date.prototype, 'toISOString').mockReturnValueOnce('2026-02-01T00:00:00.000Z');
    await repo.save(makeMixtape({ id: 'b' }));

    expect((await repo.get('a'))?.id).toBe('a');
    expect((await repo.list()).map((m) => m.id)).toEqual(['b', 'a']);

    await repo.remove('a');
    expect(await repo.get('a')).toBeUndefined();
  });

  it('stamps updatedAt on save', async () => {
    const repo = new LocalStorageMixtapeRepository();
    const saved = await repo.save(makeMixtape({ updatedAt: 'old' }));
    expect(saved.updatedAt).not.toBe('old');
  });

  it.each(['not json', 'null', '42'])('treats corrupt data (%s) as empty', async (raw) => {
    localStorage.setItem('mixtape:mixtapes:v1', raw);
    expect(await new LocalStorageMixtapeRepository().list()).toEqual([]);
  });

  it('throws StorageQuotaError when storage is full', async () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    } as unknown as Storage;
    await expect(new LocalStorageMixtapeRepository(storage).save(makeMixtape())).rejects.toBeInstanceOf(
      StorageQuotaError,
    );
  });
});
