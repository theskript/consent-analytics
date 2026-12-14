import type { ConsentStorage } from '../src/lib/consent';

export const DAY = 24 * 60 * 60 * 1000;

export interface MemoryStorage extends ConsentStorage {
  data: Map<string, string>;
}

export function memoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, String(value));
    },
    removeItem: (key) => {
      data.delete(key);
    }
  };
}

export interface ThrowingFlags {
  get?: boolean;
  set?: boolean;
  remove?: boolean;
}

export function throwingStorage({ get = false, set = false, remove = false }: ThrowingFlags = {}): MemoryStorage {
  const inner = memoryStorage();
  return {
    data: inner.data,
    getItem(key) {
      if (get) throw new Error('storage blocked');
      return inner.getItem(key);
    },
    setItem(key, value) {
      if (set) throw new Error('storage full');
      inner.setItem(key, value);
    },
    removeItem(key) {
      if (remove) throw new Error('storage blocked');
      inner.removeItem(key);
    }
  };
}

export function clock(start: number = Date.UTC(2026, 0, 1)) {
  let time = start;
  return Object.assign(() => time, {
    advance: (ms: number) => {
      time += ms;
    }
  });
}

export type Clock = ReturnType<typeof clock>;
