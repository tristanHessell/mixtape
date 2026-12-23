import type { Mixtape } from './types';

/**
 * Where mixtapes live. Today it's the browser; a backend implementation
 * can replace this without touching the UI.
 */
export interface MixtapeRepository {
  list(): Promise<Mixtape[]>;
  get(id: string): Promise<Mixtape | undefined>;
  save(mixtape: Mixtape): Promise<Mixtape>;
  remove(id: string): Promise<void>;
}

export class StorageQuotaError extends Error {
  constructor(cause?: unknown) {
    super('Browser storage is full', { cause });
    this.name = 'StorageQuotaError';
  }
}

const KEY = 'mixtape:mixtapes:v1';

export class LocalStorageMixtapeRepository implements MixtapeRepository {
  constructor(private readonly storage: Storage = window.localStorage) {}

  private readAll(): Record<string, Mixtape> {
    const raw = this.storage.getItem(KEY);
    if (!raw) return {};
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, Mixtape>) : {};
    } catch {
      return {};
    }
  }

  private writeAll(all: Record<string, Mixtape>): void {
    try {
      this.storage.setItem(KEY, JSON.stringify(all));
    } catch (error) {
      throw new StorageQuotaError(error);
    }
  }

  async list(): Promise<Mixtape[]> {
    return Object.values(this.readAll()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Mixtape | undefined> {
    return this.readAll()[id];
  }

  async save(mixtape: Mixtape): Promise<Mixtape> {
    const all = this.readAll();
    const saved = { ...mixtape, updatedAt: new Date().toISOString() };
    all[mixtape.id] = saved;
    this.writeAll(all);
    return saved;
  }

  async remove(id: string): Promise<void> {
    const all = this.readAll();
    delete all[id];
    this.writeAll(all);
  }
}
