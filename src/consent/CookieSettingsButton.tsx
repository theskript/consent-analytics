import { useConsent } from './useConsent';

export const COOKIE_SETTINGS_ID = 'cookie-settings';

export function CookieSettingsButton() {
  const { state, openBanner } = useConsent();
  return (
    <button
      type="button"
      id={COOKIE_SETTINGS_ID}
      className="link-btn"
      onClick={openBanner}
      disabled={state.reason === 'gpc'}
    >
      Cookie settings
    </button>
  );
}
