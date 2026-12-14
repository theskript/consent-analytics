import { createConsentStore, type ConsentSignals, type ConsentStorage, type ConsentStore } from '../lib/consent';

export const POLICY_VERSION = '2026-12-demo';

interface PrivacyNavigator {
  readonly globalPrivacyControl?: boolean;
  readonly doNotTrack?: string | null;
}

export function readSignals(nav: unknown): ConsentSignals {
  if (typeof nav !== 'object' || nav === null) return {};
  const { globalPrivacyControl, doNotTrack } = nav as PrivacyNavigator;
  return {
    globalPrivacyControl: globalPrivacyControl === true,
    doNotTrack: doNotTrack === '1' || doNotTrack === 'yes'
  };
}

const browserStorage: ConsentStorage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key)
};

export function createBrowserConsentStore(): ConsentStore {
  return createConsentStore({
    storage: browserStorage,
    now: () => Date.now(),
    policyVersion: POLICY_VERSION,
    signals: readSignals(typeof navigator === 'undefined' ? undefined : navigator)
  });
}
