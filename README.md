# consent-analytics

A consent-aware analytics demonstration built with React and TypeScript. Events are held back until the visitor has chosen, dropped if the visitor refuses, and stripped of personal data before they leave. The consent logic is a small dependency-free TypeScript library in `src/lib/`; the rest is a React page, with unit, component, end-to-end and accessibility tests around it.

This is a demonstration. Every name, page and example value is invented (a made-up bakery site), and nothing here was taken from a real project. The page makes no network request: events that are allowed out are written to a log on the page, so the behaviour can be seen.

## The problem

Analytics code usually starts sending the moment the page loads, and the consent banner is wired on afterwards. The usual faults are the same: events fired before the visitor has answered, events kept and sent later without being cleaned, a refusal that only hides the banner, and a stored choice that never expires or outlives a change to the policy text.

## The rules

| Situation | What happens |
| --- | --- |
| No choice yet | `track()` holds the event in a queue (50 by default). Nothing is sent. |
| Visitor accepts analytics | Held events are scrubbed, then sent in order, once. Later events are scrubbed, then sent. |
| Visitor rejects | Held events are discarded without being sent. Later events are dropped and counted. |
| Global Privacy Control is on | Analytics and marketing are denied and the reason is `gpc`. A later choice does not change that. |
| Do Not Track is on | Analytics and marketing are denied by default and the reason is `dnt`. An explicit choice can turn analytics on; marketing stays denied. |
| The policy version changes | The old choice is ignored and the visitor is asked again. |
| The record is `maxAgeDays` old (365 by default) | It expires at exactly that age and the visitor is asked again. |
| Storage cannot be read or written, or holds unreadable data | Treated as no consent. |
| `withdraw()` | The stored record is removed. Events are held again until a new choice is made. |
| Any event, any path | Personal data is removed before `send` is called. A failing scrub means the event is not sent. |

What `scrubEvent` removes:

- Keys named `email`, `phone`, `name`, `firstname`, `lastname`, `address`, `ip`, `ssn`, `password` or `token`, at any depth up to 5 levels. Matching ignores case and separators, so `First_Name` and `E-Mail` match. Objects deeper than 5 levels are replaced with `[too deep]` rather than passed on unchecked.
- Email-like and phone-like text inside strings, replaced with `[removed]`. A phone-like run is 9 or more digits with optional spaces, dashes, dots and brackets, so dates and short numbers are left alone.
- Query parameters and the fragment of any URL-valued field, except `utm_source`, `utm_medium` and `utm_campaign`. A field counts as a URL when it starts with `http://` or `https://`, or when its key contains `url`, `href`, `link`, `referrer` or `referer` and the value has a `?` or `#`.
- Strings longer than 200 characters are cut to 200, after the replacements above.
- Cycles are replaced with `[circular]`. The input object is never changed.

## The page

The invented bakery page has a menu of three items with `Add to order` buttons, a newsletter field, a footer with `Cookie settings`, an `Event log` panel and a `Tracker stats` line (sent, dropped, queued, failed). Loading the page records a `page_view` event, so there is something in the queue before the visitor has done anything.

The banner:

- It is a `role="dialog"` with an accessible name and description. It is not modal: nothing is inert and focus is not trapped.
- Focus moves to the banner when it appears. When it closes, focus returns to the element that had it, or to the `Cookie settings` button if nothing did.
- `Accept analytics` and `Reject all` have the same size and style. There are no checkboxes, so nothing is pre-ticked.
- `Escape` hides the banner for this view and records nothing. The visitor stays undecided, events stay queued, and the banner comes back through `Cookie settings` or on the next visit.
- When Global Privacy Control or Do Not Track already decided, the banner does not open by itself. Under Global Privacy Control the `Cookie settings` button is disabled, because no button in the banner could change the outcome; the status line on the page says why.
- The focus ring is a 3 px outline, and the colours were chosen for a contrast ratio of at least 4.5:1.

The newsletter field exists to show the scrubber at work: the address is passed to `track()` as an `email` property and never reaches the log.

## Decisions and their costs

- **Global Privacy Control wins, for analytics and marketing, even over an explicit choice.** A visitor whose browser says "do not sell or share" has already answered; asking again and letting a banner click reverse it would treat the signal as a default. The cost: someone who sends the signal by accident (a privacy extension left on) cannot opt in to analytics without turning the signal off. Do Not Track is weaker and its explicit override applies to analytics only; marketing stays denied under both signals.
- **Events are queued before a decision and scrubbed at flush time, not when queued.** Holding events means a visitor who accepts a few seconds in does not lose the first page view. Scrubbing at flush time means the rules in force when the data leaves are the ones that apply. The cost: until the visitor decides, raw event objects, including personal data, sit in page memory (not in storage, and never sent), and a reload before choosing loses them.
- **The queue is capped and drops the oldest.** The cap (50 by default) bounds memory for a visitor who never answers. The cost: a long session before a choice loses its earliest events, and dropped events are counted together with refused ones in `dropped`.
- **A storage failure means no consent.** If the choice cannot be read, the visitor is treated as undecided; if it cannot be written, the choice is not remembered and events stay held. If removal fails during `withdraw()`, a refusal record is written instead. The cost: in a browser that blocks storage, the visitor is asked every visit and analytics never turns on.
- **Under Global Privacy Control events are dropped, not queued.** The answer is known, so there is nothing to wait for.
- **Escape hides the banner and records nothing.** Treating Escape as a refusal would store a choice the visitor did not make. The cost: a visitor who dismisses the banner stays undecided and is asked again on the next visit.
- **The library has no access to the page.** Storage, the clock and the privacy signals are passed in, and a test fails if the library source mentions `document.`, `window.`, `localStorage`, `fetch(`, `XMLHttpRequest` or `navigator.sendBeacon`. The cost: the React layer has to do the wiring (`src/consent/browserStore.ts`), and that wiring is covered by the component and end-to-end tests, not the unit tests.
- **The store hands React a stable snapshot.** `store.get()` returns a new object on every call, which `useSyncExternalStore` would treat as a change on every render; the provider keeps the previous object while the fields are equal. The cost: a small comparison function that must be kept in step with the state type.
- **Phone-like text needs 9 digits.** This avoids redacting dates and order numbers. The cost: a short local number such as `555-1234` is not caught; add a pattern through `redactPatterns` if that matters.
- **A rejected scrub or send never reaches the page.** Errors are counted in `failed`, not thrown, so analytics cannot break the site.

## The library

```ts
import { createConsentStore } from './src/lib/consent';
import { scrubEvent } from './src/lib/scrub';
import { createTracker } from './src/lib/tracker';

const consent = createConsentStore({
  storage: window.localStorage,        // any { getItem, setItem, removeItem }
  now: () => Date.now(),               // the only source of time
  policyVersion: '2026-12-demo',       // change it when the policy text changes
  maxAgeDays: 365,                     // optional
  signals: { globalPrivacyControl: false, doNotTrack: false }
});

const tracker = createTracker({
  consent,
  scrub: (event) => scrubEvent(event, { dropKeys: ['loyaltyId'] }),
  send: (event) => myTransport(event), // you supply this; the library never sends by itself
  maxQueue: 50                         // optional
});

tracker.track('add_to_order', { item: 'Sourdough loaf' }); // 'queued' | 'sent' | 'dropped' | 'failed'
```

- `consent.get()` returns `{ necessary: true, analytics, marketing, decided, reason, recordedAt, policyVersion }`. `reason` is `none`, `user`, `gpc` or `dnt`.
- `consent.accept(categories)` takes `['analytics', 'marketing']` or `{ analytics: true, marketing: false }`; only a literal `true` or a listed name counts. `rejectAll()`, `withdraw()`, `needsPrompt()` and `subscribe(listener)` complete the store; `subscribe` returns a function that removes the listener, and a listener that throws does not affect the others.
- `tracker.stats()` returns `{ sent, dropped, queued, failed }`.
- The event passed to `scrub` and `send` has the shape `{ event, props }`. The key is `event`, not `name`, because `name` is on the default removal list.
- `scrubEvent(event, { dropKeys, redactPatterns, allowParams })`: `dropKeys` and `redactPatterns` (regular expressions) add to the defaults; `allowParams` replaces the default list of URL parameters to keep.

All types are exported from the module that defines them (`ConsentStore`, `ConsentState`, `ConsentOptions`, `ConsentSignals`, `Tracker`, `TrackerOptions`, `TrackedEvent`, `TrackerStats`, `TrackResult`, `ScrubOptions`). The code is strict TypeScript with no `any`.

The stored record sits under one key and holds `analytics`, `marketing`, `recordedAt` and `policyVersion`. Nothing else is stored.

## Run it

Requires Node.js 22 or later.

```sh
npm ci
npm run dev          # the page, with hot reload
npm run typecheck    # tsc, no emit
npm test             # unit and component tests (Vitest)
npm run build        # type check, then a production build in dist/
npm run e2e          # end-to-end and accessibility tests (Playwright)
```

`npm run e2e` builds the app and serves it on `http://127.0.0.1:4173`. Locally it drives the Chrome installed on the machine; when the `CI` environment variable is set it uses Playwright's bundled Chromium, which `npx playwright install chromium` fetches.

## What is tested, and where

Test counts: see the test output.

| Level | Where | What it covers |
| --- | --- | --- |
| Unit | `test/lib/consent.test.ts` | Defaults, accept and reject, persistence and reload, corrupted data, storage that throws on read, write and removal, policy version changes, expiry at exactly `maxAgeDays` and one millisecond before, withdrawal, Global Privacy Control and Do Not Track, subscribe and unsubscribe, required options. |
| Unit | `test/lib/scrub.test.ts` | Each default key, nested values, arrays, cycles, depth, no change to the input, URL query and fragment removal with the allow-list, email and phone substitution, the 200 character cap, values that pass through. |
| Unit | `test/lib/tracker.test.ts` | Queueing before a decision, one ordered flush on accept, emptying on reject, dropping, queue overflow, errors from `send` and `scrub`, scrubbing at flush time, and a spy on `send` in every path to show it is never called without consent. |
| Unit | `test/lib/source.test.ts` | The library files contain no browser globals, no storage access and no network calls. |
| Component | `test/app/app.test.tsx` | The real provider, banner and page under jsdom: banner shown with no stored choice, nothing logged before a choice, Accept flushes once and in order, Reject clears the queue, the choice persists across a remount, Escape hides without recording, focus moves to the banner and returns, Global Privacy Control means no banner and dropped events, the email value never reaches the log. |
| End to end | `e2e/consent.spec.ts` | The same behaviour in a real browser against the production build, plus a reload, the keyboard path (Tab to `Accept analytics`, Enter), and a check that no request leaves the app's own origin. |
| Accessibility | `e2e/consent.spec.ts` | An axe scan of the page with the banner open and again after it is closed; any violation, at any impact level, fails the test. |

## What this does not show

- It is not legal advice, and it makes no claim of compliance with any specific law or regulation.
- There is no consent-record server and no audit log. The choice lives only in the visitor's own browser storage.
- There is no tag manager or vendor SDK integration; `send` is a function you write, and here it appends to an on-page log.
- There is no cross-domain or server-side consent. A choice made on one site or subdomain is not shared.
- axe finds only part of the accessibility problems that exist. The banner was not tested with a screen reader or other assistive technology, and nothing was checked against a full WCAG audit.
- Only Chrome is tested.
- There is no cookie scanning. Nothing checks what else the page sets or loads.
- There is no geo targeting; the same rules apply to every visitor.
- The scrubber is pattern-based. It will miss personal data that does not look like an email or a phone number and is not under a listed key.

## Licence

MIT, see `LICENSE`.
