import { expect, it } from 'vitest';
import { createConsentStore, type ConsentSignals } from '../../src/lib/consent';
import { scrubEvent } from '../../src/lib/scrub';
import { createTracker, type TrackedEvent, type Tracker } from '../../src/lib/tracker';
import { clock, DAY, memoryStorage } from '../helpers';

type Sent = TrackedEvent & { mode?: string };

interface SetupOptions {
  maxQueue?: number;
  signals?: ConsentSignals;
  scrub?: (event: TrackedEvent) => Sent;
  sendImpl?: (event: Sent) => void | PromiseLike<unknown>;
}

function setup({ maxQueue, signals, scrub, sendImpl }: SetupOptions = {}) {
  const storage = memoryStorage();
  const now = clock();
  const consent = createConsentStore({ storage, now, policyVersion: 'v1', signals });
  const calls: { event: Sent; analyticsAtCall: boolean }[] = [];
  const send = (event: Sent) => {
    calls.push({ event, analyticsAtCall: consent.get().analytics });
    return sendImpl ? sendImpl(event) : undefined;
  };
  const tracker = createTracker<Sent>({
    consent,
    send,
    scrub: scrub ?? ((event) => scrubEvent(event) as Sent),
    maxQueue
  });
  return {
    consent,
    tracker,
    calls,
    now,
    names: () => calls.map((call) => call.event.event),
    assertConsented: () => expect(calls.every((call) => call.analyticsAtCall)).toBe(true)
  };
}

const unchecked = createTracker as unknown as (options?: unknown) => Tracker;

it('the tracker requires a consent store, send and scrub', () => {
  const { consent } = setup();
  const send = () => {};
  const scrub = (event: TrackedEvent) => event;
  expect(() => unchecked({ send, scrub })).toThrow(TypeError);
  expect(() => unchecked({ consent, scrub })).toThrow(TypeError);
  expect(() => unchecked({ consent, send })).toThrow(TypeError);
  expect(() => unchecked({ consent: { get() {} }, send, scrub })).toThrow(TypeError);
  expect(() => unchecked()).toThrow(TypeError);
});

it('events are queued before a decision and nothing is sent', () => {
  const ctx = setup();
  expect(ctx.tracker.track('page_view', { page: '/' })).toBe('queued');
  expect(ctx.calls).toHaveLength(0);
  expect(ctx.tracker.stats()).toEqual({ sent: 0, dropped: 0, queued: 1, failed: 0 });
});

it('accepting flushes the queue in order and exactly once', () => {
  const ctx = setup();
  ctx.tracker.track('a', { n: 1 });
  ctx.tracker.track('b');
  ctx.tracker.track('c');
  ctx.consent.accept(['analytics']);
  expect(ctx.names()).toEqual(['a', 'b', 'c']);
  expect(ctx.calls[0]?.event).toEqual({ event: 'a', props: { n: 1 } });
  expect(ctx.calls[1]?.event).toEqual({ event: 'b', props: {} });
  ctx.consent.accept(['analytics']);
  ctx.consent.accept(['analytics', 'marketing']);
  expect(ctx.names()).toEqual(['a', 'b', 'c']);
  expect(ctx.tracker.track('d')).toBe('sent');
  expect(ctx.names()).toEqual(['a', 'b', 'c', 'd']);
  expect(ctx.tracker.stats()).toEqual({ sent: 4, dropped: 0, queued: 0, failed: 0 });
  ctx.assertConsented();
});

it('rejecting empties the queue without sending', () => {
  const ctx = setup();
  ctx.tracker.track('a');
  ctx.tracker.track('b');
  ctx.consent.rejectAll();
  expect(ctx.calls).toHaveLength(0);
  expect(ctx.tracker.stats()).toEqual({ sent: 0, dropped: 2, queued: 0, failed: 0 });
  ctx.consent.accept(['analytics']);
  expect(ctx.calls).toHaveLength(0);
});

it('events are dropped and counted when analytics is refused', () => {
  const ctx = setup();
  ctx.consent.rejectAll();
  expect(ctx.tracker.track('a')).toBe('dropped');
  ctx.consent.accept(['marketing']);
  expect(ctx.tracker.track('b')).toBe('dropped');
  expect(ctx.calls).toHaveLength(0);
  expect(ctx.tracker.stats()).toEqual({ sent: 0, dropped: 2, queued: 0, failed: 0 });
});

it('after consent an event is scrubbed and sent straight away', () => {
  const ctx = setup();
  ctx.consent.accept(['analytics']);
  expect(ctx.tracker.track('buy', { email: 'a@b.co', item: 'rye' })).toBe('sent');
  expect(ctx.calls[0]?.event).toEqual({ event: 'buy', props: { item: 'rye' } });
  ctx.assertConsented();
});

it('past maxQueue the oldest events are dropped and counted', () => {
  const ctx = setup({ maxQueue: 3 });
  for (const name of ['e1', 'e2', 'e3', 'e4', 'e5']) ctx.tracker.track(name);
  expect(ctx.tracker.stats()).toEqual({ sent: 0, dropped: 2, queued: 3, failed: 0 });
  ctx.consent.accept(['analytics']);
  expect(ctx.names()).toEqual(['e3', 'e4', 'e5']);
  expect(ctx.tracker.stats()).toEqual({ sent: 3, dropped: 2, queued: 0, failed: 0 });
});

it('a send that throws is counted and never thrown, and a failing scrub sends nothing', () => {
  const failingSend = () => {
    throw new Error('network down');
  };
  const ctx = setup({ sendImpl: failingSend });
  ctx.consent.accept(['analytics']);
  expect(() => ctx.tracker.track('a')).not.toThrow();
  expect(ctx.tracker.track('b')).toBe('failed');
  expect(ctx.tracker.stats()).toEqual({ sent: 0, dropped: 0, queued: 0, failed: 2 });

  const queued = setup({ sendImpl: failingSend });
  queued.tracker.track('a');
  queued.tracker.track('b');
  expect(() => queued.consent.accept(['analytics'])).not.toThrow();
  expect(queued.tracker.stats().failed).toBe(2);

  const broken = setup({
    scrub: () => {
      throw new Error('scrub failed');
    }
  });
  broken.consent.accept(['analytics']);
  expect(broken.tracker.track('a')).toBe('failed');
  expect(broken.calls).toHaveLength(0);
  expect(broken.tracker.stats().failed).toBe(1);
});

it('a send that returns a rejected promise is counted as failed', async () => {
  const ctx = setup({ sendImpl: () => Promise.reject(new Error('rejected')) });
  ctx.consent.accept(['analytics']);
  ctx.tracker.track('a');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(ctx.tracker.stats()).toEqual({ sent: 0, dropped: 0, queued: 0, failed: 1 });
});

it('queued events are scrubbed at flush time, not at queue time', () => {
  let mode = 'queued';
  const seenModes: string[] = [];
  const ctx = setup({
    scrub: (event) => {
      seenModes.push(mode);
      return { ...event, mode };
    }
  });
  ctx.tracker.track('a');
  ctx.tracker.track('b');
  expect(seenModes).toEqual([]);
  mode = 'flushed';
  ctx.consent.accept(['analytics']);
  expect(seenModes).toEqual(['flushed', 'flushed']);
  expect(ctx.calls.map((call) => call.event.mode)).toEqual(['flushed', 'flushed']);
});

it('send is never called before consent in any path', () => {
  type Context = ReturnType<typeof setup>;
  const scenarios: Record<string, (ctx: Context) => void> = {
    undecided: (ctx) => {
      ctx.tracker.track('a');
    },
    rejected: (ctx) => {
      ctx.consent.rejectAll();
      ctx.tracker.track('a');
    },
    queuedThenRejected: (ctx) => {
      ctx.tracker.track('a');
      ctx.consent.rejectAll();
    },
    marketingOnly: (ctx) => {
      ctx.tracker.track('a');
      ctx.consent.accept(['marketing']);
      ctx.tracker.track('b');
    },
    withdrawn: (ctx) => {
      ctx.tracker.track('a');
      ctx.consent.withdraw();
      ctx.tracker.track('b');
    },
    overflow: (ctx) => {
      for (const name of ['a', 'b', 'c']) ctx.tracker.track(name);
    }
  };
  for (const [name, run] of Object.entries(scenarios)) {
    const ctx = setup({ maxQueue: name === 'overflow' ? 1 : 50 });
    run(ctx);
    expect(ctx.calls, name).toHaveLength(0);
  }
});

it('with Global Privacy Control events are dropped, not queued, even after an accept', () => {
  const ctx = setup({ signals: { globalPrivacyControl: true } });
  expect(ctx.tracker.track('a')).toBe('dropped');
  ctx.consent.accept(['analytics']);
  expect(ctx.tracker.track('b')).toBe('dropped');
  expect(ctx.calls).toHaveLength(0);
  expect(ctx.tracker.stats()).toEqual({ sent: 0, dropped: 2, queued: 0, failed: 0 });
});

it('after withdrawal events are held again until the visitor decides', () => {
  const ctx = setup();
  ctx.consent.accept(['analytics']);
  expect(ctx.tracker.track('a')).toBe('sent');
  ctx.consent.withdraw();
  expect(ctx.tracker.track('b')).toBe('queued');
  expect(ctx.names()).toEqual(['a']);
  ctx.consent.accept(['analytics']);
  expect(ctx.names()).toEqual(['a', 'b']);
  ctx.assertConsented();
});

it('an expired record holds events again instead of sending them', () => {
  const ctx = setup();
  ctx.consent.accept(['analytics']);
  ctx.now.advance(365 * DAY);
  expect(ctx.tracker.track('a')).toBe('queued');
  expect(ctx.calls).toHaveLength(0);
  ctx.consent.accept(['analytics']);
  expect(ctx.names()).toEqual(['a']);
});
