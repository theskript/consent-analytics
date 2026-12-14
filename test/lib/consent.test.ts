import { expect, it } from 'vitest';
import {
  createConsentStore,
  STORAGE_KEY,
  type ConsentSignals,
  type ConsentState,
  type ConsentStore
} from '../../src/lib/consent';
import { clock, DAY, memoryStorage, throwingStorage, type Clock, type MemoryStorage } from '../helpers';

interface MakeOptions {
  storage?: MemoryStorage;
  now?: Clock;
  maxAgeDays?: number;
  signals?: ConsentSignals;
}

function make({ storage = memoryStorage(), now = clock(), ...rest }: MakeOptions = {}) {
  const store = createConsentStore({ storage, now, policyVersion: 'v1', ...rest });
  return { store, storage, now };
}

const unchecked = createConsentStore as unknown as (options?: unknown) => ConsentStore;

it('a new store has nothing granted and asks for a decision', () => {
  const { store } = make();
  expect(store.get()).toEqual({
    necessary: true,
    analytics: false,
    marketing: false,
    decided: false,
    reason: 'none',
    recordedAt: null,
    policyVersion: 'v1'
  });
  expect(store.needsPrompt()).toBe(true);
  const quiet = make({ signals: { globalPrivacyControl: false, doNotTrack: false } });
  expect(quiet.store.get().reason).toBe('none');
  expect(quiet.store.get().decided).toBe(false);
});

it('accepting analytics records the choice with the injected clock', () => {
  const { store, now } = make();
  now.advance(5000);
  const state = store.accept(['analytics']);
  expect(state).toEqual({
    necessary: true,
    analytics: true,
    marketing: false,
    decided: true,
    reason: 'user',
    recordedAt: now(),
    policyVersion: 'v1'
  });
  expect(store.get()).toEqual(state);
  expect(store.needsPrompt()).toBe(false);
});

it('accept takes a list of names or an object and only honours true', () => {
  const a = make();
  a.store.accept({ analytics: true, marketing: true });
  expect(a.store.get().analytics).toBe(true);
  expect(a.store.get().marketing).toBe(true);

  const b = make();
  b.store.accept(['marketing']);
  expect(b.store.get().analytics).toBe(false);
  expect(b.store.get().marketing).toBe(true);

  const c = make();
  c.store.accept({ analytics: 'yes', marketing: 1 });
  expect(c.store.get().analytics).toBe(false);
  expect(c.store.get().marketing).toBe(false);
  expect(c.store.get().decided).toBe(true);

  const d = make();
  d.store.accept();
  expect(d.store.get().analytics).toBe(false);
  expect(d.store.get().decided).toBe(true);
});

it('rejectAll records a refusal and replaces an earlier acceptance', () => {
  const { store } = make();
  store.accept(['analytics', 'marketing']);
  store.rejectAll();
  const state = store.get();
  expect(state.analytics).toBe(false);
  expect(state.marketing).toBe(false);
  expect(state.decided).toBe(true);
  expect(state.reason).toBe('user');
  expect(store.needsPrompt()).toBe(false);
});

it('the choice persists under one key and survives a reload', () => {
  const { store, storage, now } = make();
  store.accept(['analytics', 'marketing']);
  expect([...storage.data.keys()]).toEqual([STORAGE_KEY]);
  expect(JSON.parse(storage.data.get(STORAGE_KEY) ?? '')).toEqual({
    analytics: true,
    marketing: true,
    recordedAt: now(),
    policyVersion: 'v1'
  });
  const reloaded = createConsentStore({ storage, now, policyVersion: 'v1' });
  expect(reloaded.get().analytics).toBe(true);
  expect(reloaded.get().marketing).toBe(true);
  expect(reloaded.get().decided).toBe(true);
  expect(reloaded.needsPrompt()).toBe(false);
});

it('corrupted or malformed stored data counts as no record and can be replaced', () => {
  const bad = [
    '{not json',
    '',
    'null',
    '42',
    '"text"',
    '{"analytics":true}',
    '{"analytics":"yes","marketing":false,"recordedAt":1,"policyVersion":"v1"}'
  ];
  for (const raw of bad) {
    const { store } = make({ storage: memoryStorage({ [STORAGE_KEY]: raw }) });
    expect(store.get().decided, raw).toBe(false);
    expect(store.get().analytics, raw).toBe(false);
    expect(store.needsPrompt(), raw).toBe(true);
  }
  const { store } = make({ storage: memoryStorage({ [STORAGE_KEY]: '{not json' }) });
  store.accept(['analytics']);
  expect(store.get().analytics).toBe(true);
});

it('a storage that throws on getItem means no consent and never throws', () => {
  const { store } = make({ storage: throwingStorage({ get: true }) });
  expect(() => store.get()).not.toThrow();
  expect(store.get().decided).toBe(false);
  expect(store.get().analytics).toBe(false);
  expect(store.needsPrompt()).toBe(true);
});

it('a storage that throws on setItem means no consent and never throws', () => {
  const { store } = make({ storage: throwingStorage({ set: true }) });
  const attempt = () => store.accept(['analytics', 'marketing']);
  expect(attempt).not.toThrow();
  const state: ConsentState = attempt();
  expect(state.analytics).toBe(false);
  expect(state.decided).toBe(false);
  expect(store.get().analytics).toBe(false);
  expect(store.needsPrompt()).toBe(true);
  expect(() => store.rejectAll()).not.toThrow();
});

it('a new policy version asks again and ignores the old choice', () => {
  const storage = memoryStorage();
  const now = clock();
  const v1 = createConsentStore({ storage, now, policyVersion: 'v1' });
  v1.accept(['analytics']);
  const v2 = createConsentStore({ storage, now, policyVersion: 'v2' });
  expect(v1.needsPrompt()).toBe(false);
  expect(v2.needsPrompt()).toBe(true);
  expect(v2.get().decided).toBe(false);
  expect(v2.get().analytics).toBe(false);
  expect(v2.get().policyVersion).toBe('v2');
  v2.accept(['analytics']);
  expect(v2.needsPrompt()).toBe(false);
  expect(v1.needsPrompt()).toBe(true);
});

it('a record expires at exactly maxAgeDays', () => {
  const { store, now } = make({ maxAgeDays: 30 });
  store.accept(['analytics']);
  now.advance(30 * DAY);
  expect(store.needsPrompt()).toBe(true);
  expect(store.get().decided).toBe(false);
  expect(store.get().analytics).toBe(false);
});

it('a record is still valid one millisecond before maxAgeDays', () => {
  const { store, now } = make({ maxAgeDays: 30 });
  store.accept(['analytics']);
  now.advance(30 * DAY - 1);
  expect(store.needsPrompt()).toBe(false);
  expect(store.get().analytics).toBe(true);
  now.advance(1);
  expect(store.needsPrompt()).toBe(true);
});

it('maxAgeDays defaults to 365', () => {
  const { store, now } = make();
  store.accept(['analytics']);
  now.advance(365 * DAY - 1);
  expect(store.needsPrompt()).toBe(false);
  now.advance(1);
  expect(store.needsPrompt()).toBe(true);
});

it('withdraw clears optional consent, notifies, and holds when removal fails', () => {
  const { store, storage } = make();
  const seen: boolean[] = [];
  store.subscribe((state) => seen.push(state.decided));
  store.accept(['analytics', 'marketing']);
  store.withdraw();
  expect(store.get().decided).toBe(false);
  expect(store.get().analytics).toBe(false);
  expect(store.get().marketing).toBe(false);
  expect(store.needsPrompt()).toBe(true);
  expect(storage.data.size).toBe(0);
  expect(seen).toEqual([true, false]);

  const broken = make({ storage: throwingStorage({ remove: true }) });
  broken.store.accept(['analytics']);
  expect(() => broken.store.withdraw()).not.toThrow();
  expect(broken.store.get().analytics).toBe(false);
});

it('Global Privacy Control with no record denies everything and reports gpc', () => {
  const { store } = make({ signals: { globalPrivacyControl: true } });
  expect(store.get()).toEqual({
    necessary: true,
    analytics: false,
    marketing: false,
    decided: true,
    reason: 'gpc',
    recordedAt: null,
    policyVersion: 'v1'
  });
  expect(store.needsPrompt()).toBe(true);
});

it('Do Not Track with no record denies by default and reports dnt', () => {
  const { store } = make({ signals: { doNotTrack: true } });
  expect(store.get().analytics).toBe(false);
  expect(store.get().marketing).toBe(false);
  expect(store.get().decided).toBe(true);
  expect(store.get().reason).toBe('dnt');
  expect(store.get().recordedAt).toBeNull();
});

it('Global Privacy Control wins over an explicit choice, and over Do Not Track', () => {
  const { store } = make({ signals: { globalPrivacyControl: true } });
  const state = store.accept(['analytics', 'marketing']);
  expect(state.analytics).toBe(false);
  expect(state.marketing).toBe(false);
  expect(state.reason).toBe('gpc');
  expect(state.decided).toBe(true);
  expect(typeof state.recordedAt).toBe('number');
  expect(store.needsPrompt()).toBe(false);

  const both = make({ signals: { globalPrivacyControl: true, doNotTrack: true } });
  expect(both.store.get().reason).toBe('gpc');
});

it('with Do Not Track an explicit choice overrides analytics only, never marketing', () => {
  const { store } = make({ signals: { doNotTrack: true } });
  const state = store.accept(['analytics', 'marketing']);
  expect(state.analytics).toBe(true);
  expect(state.marketing).toBe(false);
  expect(state.reason).toBe('user');
  store.rejectAll();
  expect(store.get().analytics).toBe(false);
});

it('subscribers hear every change, can unsubscribe, and a faulty one does not block others', () => {
  const { store } = make();
  const calls: boolean[] = [];
  const off = store.subscribe((state) => calls.push(state.analytics));
  store.accept(['analytics']);
  store.rejectAll();
  expect(calls).toEqual([true, false]);
  off();
  off();
  store.accept(['analytics']);
  expect(calls).toEqual([true, false]);

  const other = make();
  const seen: boolean[] = [];
  other.store.subscribe(() => {
    throw new Error('faulty listener');
  });
  other.store.subscribe((state) => seen.push(state.analytics));
  expect(() => other.store.accept(['analytics'])).not.toThrow();
  expect(seen).toEqual([true]);
});

it('the store refuses to start without storage, a clock or a policy version', () => {
  const storage = memoryStorage();
  const now = clock();
  expect(() => unchecked({ now, policyVersion: 'v1' })).toThrow(TypeError);
  expect(() => unchecked({ storage, policyVersion: 'v1' })).toThrow(TypeError);
  expect(() => unchecked({ storage, now })).toThrow(TypeError);
  expect(() => unchecked({ storage: { getItem() {}, setItem() {} }, now, policyVersion: 'v1' })).toThrow(
    TypeError
  );
  expect(() => unchecked()).toThrow(TypeError);
});
