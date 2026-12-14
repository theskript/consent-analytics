import type { AnalyticsStore } from '../analytics/analyticsStore';

interface MenuItem {
  id: string;
  name: string;
  note: string;
  price: number;
}

const ITEMS: readonly MenuItem[] = [
  { id: 'sourdough', name: 'Sourdough loaf', note: 'Slow-risen, with a thick dark crust.', price: 4.5 },
  { id: 'rye', name: 'Caraway rye', note: 'Dense and sour, good with cheese.', price: 5.2 },
  { id: 'bun', name: 'Cardamom bun', note: 'Sweet, sticky and baked each morning.', price: 2.8 }
];

export function Menu({ track }: { track: AnalyticsStore['track'] }) {
  return (
    <section aria-labelledby="menu-title">
      <h2 id="menu-title">Today&apos;s bake</h2>
      <ul className="menu">
        {ITEMS.map((item) => (
          <li key={item.id} className="menu-item">
            <h3>{item.name}</h3>
            <p>{item.note}</p>
            <p className="price">${item.price.toFixed(2)}</p>
            <button
              type="button"
              className="btn"
              aria-label={`Add to order: ${item.name}`}
              onClick={() => track('add_to_order', { item: item.name, price: item.price })}
            >
              Add to order
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
