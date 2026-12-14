import type { ConsentStore } from './consent';

export type TrackResult = 'queued' | 'sent' | 'dropped' | 'failed';

export interface TrackedEvent {
  event: string;
  props: Record<string, unknown>;
}

export interface TrackerStats {
  sent: number;
  dropped: number;
  queued: number;
  failed: number;
}

export interface TrackerOptions<T = TrackedEvent> {
  consent: Pick<ConsentStore, 'get' | 'subscribe'>;
  send: (event: T) => void | PromiseLike<unknown>;
  scrub: (event: TrackedEvent) => T;
  maxQueue?: number;
}

export interface Tracker {
  track(name: string, props?: Record<string, unknown>): TrackResult;
  stats(): TrackerStats;
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

export function createTracker<T = TrackedEvent>(options: TrackerOptions<T>): Tracker {
  const given: Partial<TrackerOptions<T>> = options ?? {};
  const { maxQueue = 50 } = given;
  if (!given.consent || typeof given.consent.get !== 'function' || typeof given.consent.subscribe !== 'function') {
    throw new TypeError('consent store with get() and subscribe() is required');
  }
  if (typeof given.send !== 'function') throw new TypeError('send is required');
  if (typeof given.scrub !== 'function') {
    throw new TypeError('scrub is required, events are never sent unscrubbed');
  }
  const consent = given.consent;
  const send = given.send;
  const scrub = given.scrub;

  let queue: TrackedEvent[] = [];
  let sent = 0;
  let dropped = 0;
  let failed = 0;

  function deliver(event: TrackedEvent): 'sent' | 'failed' {
    let clean: T;
    try {
      clean = scrub(event);
    } catch {
      failed += 1;
      return 'failed';
    }
    try {
      const result: unknown = send(clean);
      sent += 1;
      if (isThenable(result)) {
        result.then(undefined, () => {
          sent -= 1;
          failed += 1;
        });
      }
      return 'sent';
    } catch {
      failed += 1;
      return 'failed';
    }
  }

  consent.subscribe(() => {
    const state = consent.get();
    if (!state.decided) return;
    const pending = queue;
    queue = [];
    if (!state.analytics) {
      dropped += pending.length;
      return;
    }
    for (const event of pending) deliver(event);
  });

  return {
    track(name, props) {
      const event: TrackedEvent = { event: String(name), props: props ?? {} };
      const state = consent.get();
      if (!state.decided) {
        queue.push(event);
        while (queue.length > maxQueue) {
          queue.shift();
          dropped += 1;
        }
        return 'queued';
      }
      if (!state.analytics) {
        dropped += 1;
        return 'dropped';
      }
      return deliver(event);
    },
    stats() {
      return { sent, dropped, queued: queue.length, failed };
    }
  };
}
