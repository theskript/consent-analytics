import { useEffect, useRef } from 'react';
import { COOKIE_SETTINGS_ID } from './CookieSettingsButton';
import { useConsent } from './useConsent';

interface DialogProps {
  onAccept: () => void;
  onReject: () => void;
  onHide: () => void;
}

function BannerDialog({ onAccept, onReject, onHide }: DialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = document.activeElement;
    const previous = active instanceof HTMLElement ? active : null;
    dialogRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      // Escape only hides the banner for this view; a choice needs one of the two buttons
      if (event.key === 'Escape') onHide();
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const target =
        previous && previous !== document.body && previous.isConnected
          ? previous
          : document.getElementById(COOKIE_SETTINGS_ID);
      target?.focus();
    };
  }, [onHide]);

  return (
    <aside aria-label="Privacy notice">
      <div
        ref={dialogRef}
        role="dialog"
        aria-labelledby="consent-title"
        aria-describedby="consent-text"
        tabIndex={-1}
        className="consent-banner"
      >
        <div className="consent-inner">
          <div className="consent-copy">
            <h2 id="consent-title">Analytics on this page</h2>
            <p id="consent-text">
              We would like to count visits and clicks to see which loaves are popular. Nothing is recorded until
              you choose, and personal details are removed before anything is sent.
            </p>
            <p className="hint">Press Escape to hide this notice without choosing.</p>
          </div>
          <div className="actions">
            <button type="button" className="btn" onClick={onAccept}>
              Accept analytics
            </button>
            <button type="button" className="btn" onClick={onReject}>
              Reject all
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function ConsentBanner() {
  const { bannerOpen, accept, reject, closeBanner } = useConsent();
  if (!bannerOpen) return null;
  return <BannerDialog onAccept={accept} onReject={reject} onHide={closeBanner} />;
}
