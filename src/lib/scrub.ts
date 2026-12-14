export interface ScrubOptions {
  dropKeys?: readonly string[];
  redactPatterns?: readonly RegExp[];
  allowParams?: readonly string[];
}

interface Context {
  dropKeys: ReadonlySet<string>;
  allowedParams: ReadonlySet<string>;
  patterns: readonly RegExp[];
}

const DEFAULT_DROP_KEYS = [
  'email',
  'phone',
  'name',
  'firstname',
  'lastname',
  'address',
  'ip',
  'ssn',
  'password',
  'token'
];
const DEFAULT_ALLOWED_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign'];
const MAX_DEPTH = 5;
const MAX_STRING = 200;
const REMOVED = '[removed]';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /\+?\(?\d[\d\s().-]{7,}\d/g;
const URL_KEY = /url|href|link|referrer|referer/i;
const MIN_PHONE_DIGITS = 9;

function normaliseKey(key: string): string {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function globalPattern(pattern: RegExp): RegExp {
  return pattern.global ? pattern : new RegExp(pattern.source, `${pattern.flags}g`);
}

function stripQuery(value: string, allowedParams: ReadonlySet<string>): string {
  const hash = value.indexOf('#');
  const withoutHash = hash === -1 ? value : value.slice(0, hash);
  const query = withoutHash.indexOf('?');
  if (query === -1) return withoutHash;
  const base = withoutHash.slice(0, query);
  const kept = withoutHash
    .slice(query + 1)
    .split('&')
    .filter((pair) => allowedParams.has((pair.split('=')[0] ?? '').toLowerCase()));
  return kept.length > 0 ? `${base}?${kept.join('&')}` : base;
}

function cleanString(value: string, key: string, context: Context): string {
  let text = value;
  const isUrl = /^https?:\/\//i.test(text) || (URL_KEY.test(key) && /[?#]/.test(text));
  if (isUrl) text = stripQuery(text, context.allowedParams);
  text = text.replace(EMAIL, REMOVED);
  text = text.replace(PHONE, (match) =>
    match.replace(/\D/g, '').length >= MIN_PHONE_DIGITS ? REMOVED : match
  );
  for (const pattern of context.patterns) text = text.replace(pattern, REMOVED);
  return text.length > MAX_STRING ? text.slice(0, MAX_STRING) : text;
}

function scrubValue(
  value: unknown,
  key: string,
  depth: number,
  context: Context,
  ancestors: Set<object>
): unknown {
  if (typeof value === 'string') return cleanString(value, key, context);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (ancestors.has(value)) return '[circular]';
  if (depth > MAX_DEPTH) return '[too deep]';
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const list: readonly unknown[] = value;
      return list.map((item) => scrubValue(item, key, depth + 1, context, ancestors));
    }
    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const name of Object.keys(source)) {
      if (name === '__proto__' || context.dropKeys.has(normaliseKey(name))) continue;
      result[name] = scrubValue(source[name], name, depth + 1, context, ancestors);
    }
    return result;
  } finally {
    ancestors.delete(value);
  }
}

export function scrubEvent(event: unknown, options: ScrubOptions = {}): unknown {
  const { dropKeys = [], redactPatterns = [], allowParams } = options;
  const context: Context = {
    dropKeys: new Set([...DEFAULT_DROP_KEYS, ...dropKeys].map(normaliseKey)),
    allowedParams: new Set((allowParams ?? DEFAULT_ALLOWED_PARAMS).map((p) => String(p).toLowerCase())),
    patterns: redactPatterns.map(globalPattern)
  };
  return scrubValue(event, '', 0, context, new Set());
}
