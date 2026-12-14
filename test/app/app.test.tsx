import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { App } from '../../src/App';
import { ConsentProvider } from '../../src/consent/ConsentProvider';
import { STORAGE_KEY } from '../../src/lib/consent';

interface LoggedEvent {
  event: string;
  props: Record<string, unknown>;
}

function renderApp() {
  return render(
    <ConsentProvider>
      <App />
    </ConsentProvider>
  );
}

const queryDialog = () => screen.queryByRole('dialog', { name: 'Analytics on this page' });
const entries = () => screen.queryAllByTestId('log-entry');
const logged = () => entries().map((entry) => JSON.parse(entry.textContent ?? 'null') as LoggedEvent);
const addToOrder = (item: string) => screen.getByRole('button', { name: `Add to order: ${item}` });
const accept = () => screen.getByRole('button', { name: 'Accept analytics' });
const reject = () => screen.getByRole('button', { name: 'Reject all' });
const cookieSettings = () => screen.getByRole('button', { name: 'Cookie settings' });
const stats = () => screen.getByTestId('stats');

afterEach(() => {
  Reflect.deleteProperty(window.navigator, 'globalPrivacyControl');
});

it('shows the banner when no choice is stored, with two buttons of the same style', () => {
  renderApp();
  expect(queryDialog()).toBeInTheDocument();
  expect(accept().className).toBe(reject().className);
  expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
});

it('sends nothing before a choice and counts held events', async () => {
  const user = userEvent.setup();
  renderApp();
  expect(entries()).toHaveLength(0);
  await user.click(addToOrder('Sourdough loaf'));
  expect(entries()).toHaveLength(0);
  expect(stats()).toHaveTextContent('sent 0, dropped 0, queued 2, failed 0');
});

it('Accept flushes the queued events once and in order', async () => {
  const user = userEvent.setup();
  renderApp();
  await user.click(addToOrder('Sourdough loaf'));
  await user.click(addToOrder('Caraway rye'));
  await user.click(accept());
  expect(queryDialog()).not.toBeInTheDocument();
  expect(logged().map((entry) => entry.event)).toEqual(['page_view', 'add_to_order', 'add_to_order']);
  expect(logged().map((entry) => entry.props.item)).toEqual([undefined, 'Sourdough loaf', 'Caraway rye']);
  expect(stats()).toHaveTextContent('sent 3, dropped 0, queued 0, failed 0');

  await user.click(cookieSettings());
  await user.click(accept());
  expect(entries()).toHaveLength(3);
});

it('Reject sends nothing and clears the queue', async () => {
  const user = userEvent.setup();
  renderApp();
  await user.click(addToOrder('Sourdough loaf'));
  await user.click(reject());
  expect(entries()).toHaveLength(0);
  expect(stats()).toHaveTextContent('sent 0, dropped 2, queued 0, failed 0');
  await user.click(addToOrder('Cardamom bun'));
  expect(entries()).toHaveLength(0);
  expect(stats()).toHaveTextContent('sent 0, dropped 3, queued 0, failed 0');
});

it('the choice persists across a remount', async () => {
  const user = userEvent.setup();
  const first = renderApp();
  await user.click(accept());
  first.unmount();

  renderApp();
  expect(queryDialog()).not.toBeInTheDocument();
  expect(logged().map((entry) => entry.event)).toEqual(['page_view']);
  await user.click(addToOrder('Sourdough loaf'));
  expect(logged().map((entry) => entry.event)).toEqual(['page_view', 'add_to_order']);
});

it('Escape hides the banner without recording a choice', async () => {
  const user = userEvent.setup();
  renderApp();
  await user.keyboard('{Escape}');
  expect(queryDialog()).not.toBeInTheDocument();
  expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  expect(entries()).toHaveLength(0);
  expect(stats()).toHaveTextContent('queued 1');

  await user.click(cookieSettings());
  expect(queryDialog()).toBeInTheDocument();
});

it('focus moves to the banner when it opens and returns to Cookie settings when it closes', async () => {
  const user = userEvent.setup();
  renderApp();
  expect(queryDialog()).toHaveFocus();

  await user.click(reject());
  expect(cookieSettings()).toHaveFocus();

  await user.keyboard('{Enter}');
  expect(queryDialog()).toHaveFocus();

  await user.keyboard('{Escape}');
  expect(queryDialog()).not.toBeInTheDocument();
  expect(cookieSettings()).toHaveFocus();
});

it('Global Privacy Control means no banner and events are dropped', async () => {
  Object.defineProperty(window.navigator, 'globalPrivacyControl', { value: true, configurable: true });
  const user = userEvent.setup();
  renderApp();
  expect(queryDialog()).not.toBeInTheDocument();
  await user.click(addToOrder('Sourdough loaf'));
  expect(entries()).toHaveLength(0);
  expect(stats()).toHaveTextContent('sent 0, dropped 2, queued 0, failed 0');
  expect(screen.getByTestId('consent-status')).toHaveTextContent('Global Privacy Control');
  expect(cookieSettings()).toBeDisabled();
});

it('the email field value never appears in the log', async () => {
  const user = userEvent.setup();
  renderApp();
  const address = 'visitor@example.test';

  await user.type(screen.getByLabelText('Email address'), address);
  await user.click(screen.getByRole('button', { name: 'Join the newsletter' }));
  await user.click(accept());

  await user.type(screen.getByLabelText('Email address'), address);
  await user.click(screen.getByRole('button', { name: 'Join the newsletter' }));

  expect(logged().map((entry) => entry.event)).toEqual(['page_view', 'newsletter_signup', 'newsletter_signup']);
  const log = screen.getByRole('log', { name: 'Event log' });
  expect(log).not.toHaveTextContent(address);
  expect(log).not.toHaveTextContent('example.test');
  expect(logged().every((entry) => !('email' in entry.props))).toBe(true);
});
