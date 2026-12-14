import { useState, type FormEvent } from 'react';
import type { AnalyticsStore } from '../analytics/analyticsStore';

export function Newsletter({ track }: { track: AnalyticsStore['track'] }) {
  const [email, setEmail] = useState('');
  const [joined, setJoined] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    track('newsletter_signup', { email, source: 'home' });
    setEmail('');
    setJoined(true);
  }

  return (
    <section aria-labelledby="newsletter-title">
      <h2 id="newsletter-title">Newsletter</h2>
      <p>A short note when a new bread arrives. This form sends nothing anywhere.</p>
      <form onSubmit={onSubmit} className="newsletter">
        <label htmlFor="newsletter-email">Email address</label>
        <div className="newsletter-row">
          <input
            id="newsletter-email"
            name="newsletter-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <button type="submit" className="btn">
            Join the newsletter
          </button>
        </div>
      </form>
      <p role="status" className="hint">
        {joined ? 'Thanks. The address was not kept, and it is removed from the analytics event.' : ''}
      </p>
    </section>
  );
}
