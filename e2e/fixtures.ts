import { expect, test as base } from '@playwright/test';

export const test = base.extend<{ requestLog: string[] }>({
  requestLog: [
    async ({ page, baseURL }, use) => {
      if (!baseURL) throw new Error('baseURL is required');
      const own = new URL(baseURL).origin;
      const urls: string[] = [];
      page.on('request', (request) => {
        const url = request.url();
        if (/^https?:/.test(url)) urls.push(url);
      });
      await use(urls);
      expect(urls.filter((url) => new URL(url).origin !== own)).toEqual([]);
    },
    { auto: true }
  ]
});

export { expect };
