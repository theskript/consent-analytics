import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('the source files stay injectable: no browser globals, storage or network calls', () => {
  const dir = join(process.cwd(), 'src', 'lib');
  const files = readdirSync(dir).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'));
  expect([...files].sort()).toEqual(['consent.ts', 'scrub.ts', 'tracker.ts']);
  const forbidden = ['document.', 'window.', 'localStorage', 'fetch(', 'XMLHttpRequest', 'navigator.sendBeacon'];
  for (const file of files) {
    const text = readFileSync(join(dir, file), 'utf8');
    for (const term of forbidden) {
      expect(text.includes(term), `${file} contains ${term}`).toBe(false);
    }
  }
});
