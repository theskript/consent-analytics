import { createContext } from 'react';
import type { ConsentState, ConsentStore } from '../lib/consent';

export interface ConsentContextValue {
  store: ConsentStore;
  state: ConsentState;
  bannerOpen: boolean;
  openBanner: () => void;
  closeBanner: () => void;
}

export const ConsentContext = createContext<ConsentContextValue | null>(null);
