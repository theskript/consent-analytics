import type { ConsentStore } from '../lib/consent';
import { scrubEvent } from '../lib/scrub';
import { createTracker, type TrackResult, type TrackerStats } from '../lib/tracker';

export interface LogEntry {
  id: number;
  text: string;
}

export interface AnalyticsSnapshot {
  entries: readonly LogEntry[];
  stats: TrackerStats;
}

export interface AnalyticsStore {
  track: (name: string, props?: Record<string, unknown>) => TrackResult;
  getSnapshot: () => AnalyticsSnapshot;
  subscribe: (listener: () => void) => () => void;
}

const MAX_ENTRIES = 100;

export function createAnalyticsStore(consent: ConsentStore): AnalyticsStore {
  let entries: readonly LogEntry[] = [];
  let nextId = 1;
  const listeners = new Set<() => void>();

  const tracker = createTracker<unknown>({
    consent,
    scrub: (event) => scrubEvent(event),
    send: (event) => {
      entries = [...entries, { id: nextId, text: JSON.stringify(event) }].slice(-MAX_ENTRIES);
      nextId += 1;
    }
  });

  let snapshot: AnalyticsSnapshot = { entries, stats: tracker.stats() };

  function refresh(): void {
    snapshot = { entries, stats: tracker.stats() };
    for (const listener of [...listeners]) listener();
  }

  // registered after the tracker's own subscription, so a flush is counted before this runs
  consent.subscribe(refresh);

  return {
    track(name, props) {
      const result = tracker.track(name, props);
      refresh();
      return result;
    },
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}
