import type { LogEntry } from '../analytics/analyticsStore';
import type { TrackerStats } from '../lib/tracker';

interface EventLogProps {
  entries: readonly LogEntry[];
  stats: TrackerStats;
}

export function EventLog({ entries, stats }: EventLogProps) {
  return (
    <section aria-labelledby="log-title">
      <h2 id="log-title">Event log</h2>
      <p data-testid="stats">
        Tracker stats: sent {stats.sent}, dropped {stats.dropped}, queued {stats.queued}, failed {stats.failed}
      </p>
      <div role="log" aria-live="polite" aria-labelledby="log-title" tabIndex={0} className="log">
        {entries.map((entry) => (
          <div key={entry.id} className="log-entry" data-testid="log-entry">
            <code>{entry.text}</code>
          </div>
        ))}
      </div>
      {entries.length === 0 && <p className="hint">Nothing has left the page yet.</p>}
    </section>
  );
}
