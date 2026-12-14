import { useState, useSyncExternalStore } from 'react';
import { useConsent } from '../consent/useConsent';
import { createAnalyticsStore, type AnalyticsSnapshot, type AnalyticsStore } from './analyticsStore';

export interface UseTracker extends AnalyticsSnapshot {
  track: AnalyticsStore['track'];
}

export function useTracker(): UseTracker {
  const { store } = useConsent();
  const [analytics] = useState(() => createAnalyticsStore(store));
  const snapshot = useSyncExternalStore(analytics.subscribe, analytics.getSnapshot);
  return { track: analytics.track, entries: snapshot.entries, stats: snapshot.stats };
}
