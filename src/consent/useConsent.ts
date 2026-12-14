import { useContext } from 'react';
import type { ConsentState, ConsentStore } from '../lib/consent';
import { ConsentContext } from './context';

export interface UseConsent {
  store: ConsentStore;
  state: ConsentState;
  bannerOpen: boolean;
  accept: () => void;
  reject: () => void;
  openBanner: () => void;
  closeBanner: () => void;
}

export function useConsent(): UseConsent {
  const context = useContext(ConsentContext);
  if (!context) throw new Error('useConsent must be used inside ConsentProvider');
  const { store, state, bannerOpen, openBanner, closeBanner } = context;
  return {
    store,
    state,
    bannerOpen,
    openBanner,
    closeBanner,
    accept: () => {
      store.accept(['analytics']);
      closeBanner();
    },
    reject: () => {
      store.rejectAll();
      closeBanner();
    }
  };
}
