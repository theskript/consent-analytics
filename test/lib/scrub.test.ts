import { expect, it } from 'vitest';
import { scrubEvent } from '../../src/lib/scrub';

function record(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

it('every default key is removed', () => {
  const keys = ['email', 'phone', 'name', 'firstname', 'lastname', 'address', 'ip', 'ssn', 'password', 'token'];
  const event: Record<string, unknown> = { event: 'x', keep: 'yes' };
  for (const key of keys) event[key] = 'value';
  expect(scrubEvent(event)).toEqual({ event: 'x', keep: 'yes' });
});

it('key matching ignores case and separators', () => {
  const event = { Email: 'a', 'E-Mail': 'b', First_Name: 'c', LASTNAME: 'd', IP: 'e', ok: 1 };
  expect(scrubEvent(event)).toEqual({ ok: 1 });
});

it('dropKeys adds to the default list', () => {
  const event = { loyaltyId: 1, cardnumber: 2, email: 'e', ok: 3 };
  expect(scrubEvent(event, { dropKeys: ['loyaltyId', 'Card_Number'] })).toEqual({ ok: 3 });
});

it('keys are removed in nested objects, and a __proto__ key is dropped', () => {
  const event = { a: { email: 'x', b: { phone: 'y', c: 1 } }, ok: true };
  expect(scrubEvent(event)).toEqual({ a: { b: { c: 1 } }, ok: true });

  const hostile: unknown = JSON.parse('{"__proto__":{"polluted":true},"ok":1}');
  const result = record(scrubEvent(hostile));
  expect(result.ok).toBe(1);
  expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  expect(result.polluted).toBeUndefined();
  expect(Object.hasOwn(result, '__proto__')).toBe(false);
});

it('arrays are scrubbed element by element', () => {
  const event = { items: [{ email: 'a', sku: 's1' }, 'plain', ['x', { token: 't', n: 2 }], null, 3] };
  expect(scrubEvent(event)).toEqual({ items: [{ sku: 's1' }, 'plain', ['x', { n: 2 }], null, 3] });
});

it('objects deeper than five levels are replaced, not passed on unscrubbed', () => {
  const event = { l1: { l2: { l3: { l4: { l5: { email: 'e', l6: { secret: 's' } } } } } } };
  expect(scrubEvent(event)).toEqual({ l1: { l2: { l3: { l4: { l5: { l6: '[too deep]' } } } } } });
});

it('cycles are replaced, and a shared reference that is not a cycle is kept', () => {
  const root: Record<string, unknown> = { name: 'n', label: 'root' };
  root.self = root;
  root.child = { parent: root };
  expect(scrubEvent(root)).toEqual({ label: 'root', self: '[circular]', child: { parent: '[circular]' } });

  const list: unknown[] = [1];
  list.push(list);
  expect(scrubEvent({ list })).toEqual({ list: [1, '[circular]'] });

  const shared = { sku: 's' };
  expect(scrubEvent({ x: shared, y: shared })).toEqual({ x: { sku: 's' }, y: { sku: 's' } });
});

it('the input is never mutated and the result is a new object', () => {
  const input = {
    email: 'a@b.co',
    nested: { phone: '555-123-4567', list: [{ token: 't' }] },
    url: 'https://x.test/?a=1'
  };
  const before = structuredClone(input);
  const output = record(scrubEvent(input));
  expect(input).toEqual(before);
  expect(output).not.toBe(input);
  expect(output.nested).not.toBe(input.nested);
  expect(record(output.nested).list).not.toBe(input.nested.list);
});

it('query parameters are removed from a url except the allow-list', () => {
  const page =
    'https://bakery.example.test/menu?session=abc&utm_source=news&email=a%40b.co&utm_medium=mail&utm_campaign=spring&x=1';
  expect(scrubEvent({ page })).toEqual({
    page: 'https://bakery.example.test/menu?utm_source=news&utm_medium=mail&utm_campaign=spring'
  });
  expect(scrubEvent({ page: 'https://bakery.example.test/menu?session=abc' })).toEqual({
    page: 'https://bakery.example.test/menu'
  });
  expect(scrubEvent({ page: 'https://bakery.example.test/menu' })).toEqual({
    page: 'https://bakery.example.test/menu'
  });
});

it('fragments are removed, relative urls are found by key name, allowParams replaces the list', () => {
  expect(scrubEvent({ href: '/order?token=abc&utm_source=n#step-2' })).toEqual({ href: '/order?utm_source=n' });
  expect(scrubEvent({ note: 'is it fresh? yes' })).toEqual({ note: 'is it fresh? yes' });
  expect(scrubEvent({ page: 'https://x.test/?ref=home&utm_source=n' }, { allowParams: ['ref'] })).toEqual({
    page: 'https://x.test/?ref=home'
  });
});

it('email-like text inside strings is replaced', () => {
  const msg = 'Write to baker@example.test or jo.smith+bread@mail.example.co.uk today';
  expect(scrubEvent({ msg })).toEqual({ msg: 'Write to [removed] or [removed] today' });
});

it('phone-like text inside strings is replaced', () => {
  const msg = 'Call 555-123-4567 or +44 20 7946 0958 or (555) 123-4567 today';
  expect(scrubEvent({ msg })).toEqual({ msg: 'Call [removed] or [removed] or [removed] today' });
});

it('short numbers and dates are not treated as phone numbers', () => {
  const msg = 'Order 12345 on 2026-12-14 for 3 loaves at 4.50';
  expect(scrubEvent({ msg })).toEqual({ msg });
});

it('redactPatterns add to the built-in patterns, with or without the g flag', () => {
  const result = scrubEvent({ msg: 'Code LOAF-1234 and LOAF-5678' }, { redactPatterns: [/LOAF-\d{4}/] });
  expect(result).toEqual({ msg: 'Code [removed] and [removed]' });
});

it('strings are capped at 200 characters after redaction', () => {
  const result = record(scrubEvent({ s: 'a'.repeat(200), t: 'b'.repeat(201), u: 'c'.repeat(500) }));
  expect(result.s).toHaveLength(200);
  expect(result.t).toHaveLength(200);
  expect(result.u).toHaveLength(200);

  const edge = record(scrubEvent({ msg: `${'x'.repeat(190)} me@example.test` }));
  expect(edge.msg).toBe(`${'x'.repeat(190)} [removed]`);
});

it('null, numbers, booleans and dates pass through', () => {
  expect(scrubEvent(null)).toBeNull();
  expect(scrubEvent(42)).toBe(42);
  expect(scrubEvent(true)).toBe(true);
  expect(scrubEvent({ a: null, b: 0, c: false, d: -1.5 })).toEqual({ a: null, b: 0, c: false, d: -1.5 });
  expect(scrubEvent({ when: new Date(Date.UTC(2026, 0, 2)) })).toEqual({ when: '2026-01-02T00:00:00.000Z' });
});
