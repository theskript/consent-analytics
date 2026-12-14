import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ConsentState, ConsentStore } from '../lib/consent';
import { createBrowserConsentStore } from './browserStore';
import { ConsentContext, type ConsentContextValue } from './context';

type Visibility = 'auto' | 'open' | 'hidden';

function sameState(a: ConsentState, b: ConsentState): boolean {
  return (
    a.analytics === b.analytics &&
    a.marketing === b.marketing &&
    a.decided === b.decided &&
    a.reason === b.reason &&
    a.recordedAt === b.recordedAt &&
    a.policyVersion === b.policyVersion
  );
}

// store.get() returns a new object each call, so hand React the previous one while nothing changed
function createSnapshotReader(store: ConsentStore): () => ConsentState {
  let cached = store.get();
  return () => {
    const next = store.get();
    if (!sameState(cached, next)) cached = next;
    return cached;
  };
}

export interface ConsentProviderProps {
  children: ReactNode;
  store?: ConsentStore;
}

export function ConsentProvider({ children, store: provided }: ConsentProviderProps) {
  const [source] = useState(() => {
    const store = provided ?? createBrowserConsentStore();
    return { store, read: createSnapshotReader(store) };
  });
  const state = useSyncExternalStore(source.store.subscribe, source.read);
  const [visibility, setVisibility] = useState<Visibility>('auto');
  const openBanner = useCallback(() => setVisibility('open'), []);
  const closeBanner = useCallback(() => setVisibility('hidden'), []);
  const bannerOpen = visibility === 'open' || (visibility === 'auto' && !state.decided);

  const value = useMemo<ConsentContextValue>(
    () => ({ store: source.store, state, bannerOpen, openBanner, closeBanner }),
    [source.store, state, bannerOpen, openBanner, closeBanner]
  );

  return <ConsentContext value={value}>{children}</ConsentContext>;
}
