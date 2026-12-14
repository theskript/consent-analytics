import { useEffect, useRef } from 'react';
import { EventLog } from './components/EventLog';
import { Menu } from './components/Menu';
import { Newsletter } from './components/Newsletter';
import { useTracker } from './analytics/useTracker';
import { ConsentBanner } from './consent/ConsentBanner';
import { CookieSettingsButton } from './consent/CookieSettingsButton';
import { useConsent } from './consent/useConsent';
import type { ConsentReason } from './lib/consent';

const REASONS: Record<ConsentReason, string> = {
  none: 'No choice has been made yet.',
  user: 'Your choice is stored in this browser.',
  gpc: 'Your browser sends Global Privacy Control, so analytics stay off.',
  dnt: 'Your browser sends Do Not Track, so analytics stay off unless you accept them.'
};

export function App() {
  const { state, bannerOpen } = useConsent();
  const { track, entries, stats } = useTracker();
  const viewed = useRef(false);

  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    track('page_view', { page: window.location.href });
  }, [track]);

  return (
    <div className={bannerOpen ? 'page page--banner' : 'page'}>
      <header className="site-header">
        <h1>Corner Crust Bakery</h1>
        <p>
          Sourdough, rye and seasonal buns. This is an invented shop that demonstrates analytics which wait for
          your answer.
        </p>
      </header>

      <main>
        <Menu track={track} />
        <Newsletter track={track} />
        <section aria-labelledby="status-title">
          <h2 id="status-title">What the page is doing</h2>
          <p data-testid="consent-status">
            Analytics: {state.analytics ? 'on' : 'off'}. {REASONS[state.reason]}
          </p>
          <p className="hint">
            No request is made by this page. Every event that is allowed out is written to the log below instead.
          </p>
        </section>
        <EventLog entries={entries} stats={stats} />
      </main>

      <footer className="site-footer">
        <p>
          Corner Crust Bakery, an invented business. <CookieSettingsButton />
        </p>
      </footer>

      <ConsentBanner />
    </div>
  );
}
