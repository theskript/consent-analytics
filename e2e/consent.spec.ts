import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const banner = (page: Page) => page.getByRole('dialog', { name: 'Analytics on this page' });
const entries = (page: Page) => page.getByTestId('log-entry');
const stats = (page: Page) => page.getByTestId('stats');
const addToOrder = (page: Page, item: string) => page.getByRole('button', { name: `Add to order: ${item}` });

test('first visit: the banner shows, nothing is logged, and clicks are held', async ({ page }) => {
  await page.goto('/');
  await expect(banner(page)).toBeVisible();
  await expect(entries(page)).toHaveCount(0);
  await expect(stats(page)).toContainText('queued 1');

  await addToOrder(page, 'Sourdough loaf').click();
  await expect(entries(page)).toHaveCount(0);
  await expect(stats(page)).toContainText('queued 2');
});

test('Accept: queued events are logged first, then new ones, and the email never appears', async ({ page }) => {
  await page.goto('/');
  await addToOrder(page, 'Sourdough loaf').click();
  await page.getByRole('button', { name: 'Accept analytics' }).click();

  await expect(banner(page)).toHaveCount(0);
  await expect(entries(page)).toHaveText([/"event":"page_view"/, /"event":"add_to_order".*Sourdough loaf/]);

  await addToOrder(page, 'Caraway rye').click();
  await page.getByLabel('Email address').fill('visitor@example.test');
  await page.getByRole('button', { name: 'Join the newsletter' }).click();

  await expect(entries(page)).toHaveText([
    /"event":"page_view"/,
    /"event":"add_to_order".*Sourdough loaf/,
    /"event":"add_to_order".*Caraway rye/,
    /"event":"newsletter_signup"/
  ]);
  const log = page.getByRole('log', { name: 'Event log' });
  await expect(log).not.toContainText('visitor@example.test');
  await expect(log).not.toContainText('example.test');
});

test('Reject: nothing is logged, however many events follow', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Reject all' }).click();
  await addToOrder(page, 'Sourdough loaf').click();
  await addToOrder(page, 'Cardamom bun').click();

  await expect(banner(page)).toHaveCount(0);
  await expect(entries(page)).toHaveCount(0);
  await expect(stats(page)).toContainText('sent 0, dropped 3, queued 0');
});

test('a reload keeps the choice and does not ask again', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Accept analytics' }).click();
  await expect(entries(page)).toHaveCount(1);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  await expect(entries(page)).toHaveCount(1);
  await addToOrder(page, 'Sourdough loaf').click();
  await expect(entries(page)).toHaveCount(2);
});

test('Global Privacy Control: no banner and nothing is logged', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true, configurable: true });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);

  await addToOrder(page, 'Sourdough loaf').click();
  await expect(entries(page)).toHaveCount(0);
  await expect(stats(page)).toContainText('sent 0, dropped 2, queued 0');
});

test('keyboard: Tab reaches Accept analytics and Enter accepts', async ({ page }) => {
  await page.goto('/');
  await expect(banner(page)).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Accept analytics' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cookie settings' })).toBeFocused();
  await expect(entries(page)).toHaveCount(1);
});

test('axe finds no violations with the banner open or closed', async ({ page }) => {
  await page.goto('/');
  await expect(banner(page)).toBeVisible();
  const open = await new AxeBuilder({ page }).analyze();
  expect(open.violations).toEqual([]);

  await page.getByRole('button', { name: 'Reject all' }).click();
  await expect(banner(page)).toHaveCount(0);
  const closed = await new AxeBuilder({ page }).analyze();
  expect(closed.violations).toEqual([]);
});

test('no request leaves the app origin through a full accept, reject and reload run', async ({ page, baseURL, requestLog }) => {
  await page.goto('/');
  await addToOrder(page, 'Sourdough loaf').click();
  await page.getByRole('button', { name: 'Accept analytics' }).click();
  await addToOrder(page, 'Caraway rye').click();
  await page.getByRole('button', { name: 'Cookie settings' }).click();
  await page.getByRole('button', { name: 'Reject all' }).click();
  await page.reload();
  await addToOrder(page, 'Cardamom bun').click();

  expect(requestLog.length).toBeGreaterThan(0);
  const own = new URL(baseURL ?? '').origin;
  expect(requestLog.filter((url) => new URL(url).origin !== own)).toEqual([]);
});
