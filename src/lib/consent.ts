export const STORAGE_KEY = 'consent-analytics:record';

const DAY_MS = 24 * 60 * 60 * 1000;

export type ConsentReason = 'none' | 'user' | 'gpc' | 'dnt';
export type ConsentCategory = 'analytics' | 'marketing';

export interface ConsentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ConsentSignals {
  globalPrivacyControl?: boolean;
  doNotTrack?: boolean;
}

export interface ConsentOptions {
  storage: ConsentStorage;
  now: () => number;
  policyVersion: string;
  maxAgeDays?: number;
  signals?: ConsentSignals;
}

export interface ConsentState {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  decided: boolean;
  reason: ConsentReason;
  recordedAt: number | null;
  policyVersion: string;
}

export type ConsentChoice = readonly ConsentCategory[] | Partial<Record<ConsentCategory, unknown>>;

export type ConsentListener = (state: ConsentState) => void;

export interface ConsentStore {
  get(): ConsentState;
  accept(categories?: ConsentChoice): ConsentState;
  rejectAll(): ConsentState;
  withdraw(): ConsentState;
  needsPrompt(): boolean;
  subscribe(listener: ConsentListener): () => void;
}

interface Choice {
  analytics: boolean;
  marketing: boolean;
}

interface StoredRecord extends Choice {
  recordedAt: number;
  policyVersion: string;
}

type StateBase = Pick<ConsentState, 'necessary' | 'decided' | 'recordedAt' | 'policyVersion'>;

function toChoice(categories: unknown): Choice {
  if (Array.isArray(categories)) {
    const list: readonly unknown[] = categories;
    return { analytics: list.includes('analytics'), marketing: list.includes('marketing') };
  }
  const given =
    categories !== null && typeof categories === 'object' ? (categories as Record<string, unknown>) : {};
  return { analytics: given.analytics === true, marketing: given.marketing === true };
}

export function createConsentStore(options: ConsentOptions): ConsentStore {
  const given: Partial<ConsentOptions> = options ?? {};
  const { maxAgeDays = 365, signals } = given;
  if (
    !given.storage ||
    typeof given.storage.getItem !== 'function' ||
    typeof given.storage.setItem !== 'function' ||
    typeof given.storage.removeItem !== 'function'
  ) {
    throw new TypeError('storage with getItem, setItem and removeItem is required');
  }
  if (typeof given.now !== 'function') throw new TypeError('now() is required');
  if (typeof given.policyVersion !== 'string' || given.policyVersion === '') {
    throw new TypeError('policyVersion must be a non-empty string');
  }
  const storage: ConsentStorage = given.storage;
  const now: () => number = given.now;
  const policyVersion: string = given.policyVersion;

  const maxAgeMs = maxAgeDays * DAY_MS;
  const flags: ConsentSignals = signals ?? {};
  const signal: 'gpc' | 'dnt' | null =
    flags.globalPrivacyControl === true ? 'gpc' : flags.doNotTrack === true ? 'dnt' : null;
  const listeners = new Set<ConsentListener>();

  function readRecord(): StoredRecord | null {
    let raw: string | null;
    try {
      raw = storage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
    if (typeof raw !== 'string') return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    if (parsed === null || typeof parsed !== 'object') return null;
    const { analytics, marketing, recordedAt, policyVersion: version } = parsed as Record<string, unknown>;
    if (
      typeof analytics !== 'boolean' ||
      typeof marketing !== 'boolean' ||
      typeof recordedAt !== 'number' ||
      !Number.isFinite(recordedAt) ||
      typeof version !== 'string'
    ) {
      return null;
    }
    return { analytics, marketing, recordedAt, policyVersion: version };
  }

  function validRecord(): StoredRecord | null {
    const record = readRecord();
    if (!record) return null;
    if (record.policyVersion !== policyVersion) return null;
    if (now() - record.recordedAt >= maxAgeMs) return null;
    return record;
  }

  function save(choice: Choice): void {
    const record: StoredRecord = {
      analytics: choice.analytics,
      marketing: choice.marketing,
      recordedAt: now(),
      policyVersion
    };
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
      // a failed write leaves no record, so consent stays off
    }
  }

  function get(): ConsentState {
    const record = validRecord();
    if (!record) {
      return {
        necessary: true,
        analytics: false,
        marketing: false,
        decided: signal !== null,
        reason: signal === null ? 'none' : signal,
        recordedAt: null,
        policyVersion
      };
    }
    const base: StateBase = {
      necessary: true,
      decided: true,
      recordedAt: record.recordedAt,
      policyVersion: record.policyVersion
    };
    if (signal === 'gpc') return { ...base, analytics: false, marketing: false, reason: 'gpc' };
    if (signal === 'dnt') return { ...base, analytics: record.analytics, marketing: false, reason: 'user' };
    return { ...base, analytics: record.analytics, marketing: record.marketing, reason: 'user' };
  }

  function notify(): void {
    const state = get();
    for (const listener of [...listeners]) {
      try {
        listener(state);
      } catch {
        // one faulty listener must not stop the others
      }
    }
  }

  return {
    get,
    accept(categories) {
      save(toChoice(categories));
      notify();
      return get();
    },
    rejectAll() {
      save({ analytics: false, marketing: false });
      notify();
      return get();
    },
    withdraw() {
      try {
        storage.removeItem(STORAGE_KEY);
      } catch {
        save({ analytics: false, marketing: false });
      }
      notify();
      return get();
    },
    needsPrompt() {
      return validRecord() === null;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}
