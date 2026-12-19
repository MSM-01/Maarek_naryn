import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import StockControl, { stockLabel } from './StockControl';
import { useMenuStore } from '../store/menu';

/** Вкладка «Наличие» у официанта: быстро поставить «есть», «осталось N» или «нет» по любому блюду. */
export default function StaffStock({ onError }: { onError: (message: string) => void }) {
  const categories = useMenuStore((s) => s.categories);
  const products = useMenuStore((s) => s.products);
  const refresh = useMenuStore((s) => s.refresh);
  const [query, setQuery] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);

  // Остатки меняют и другие официанты — при открытии вкладки берём свежие данные.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const q = query.trim().toLowerCase();
  const groups = useMemo(
    () =>
      categories
        .map((c) => ({
          category: c,
          items: products.filter(
            (p) =>
              p.category === c.id &&
              (!q || [p.name.ru, p.name.en, p.name.ky].some((n) => (n ?? '').toLowerCase().includes(q))) &&
              (!onlyLow || p.available === false || p.stock != null),
          ),
        }))
        .filter((g) => g.items.length > 0),
    [categories, products, q, onlyLow],
  );

  const apply = (id: string, next: { available: boolean; stock: number | null }) =>
    useMenuStore.setState((s) => ({ products: s.products.map((p) => (p.id === id ? { ...p, ...next } : p)) }));

  return (
    <section className="px-4 pt-4">
      <label className="relative block">
        <span className="sr-only">Найти блюдо по названию</span>
        <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Найти блюдо по названию"
          className="h-11 w-full rounded-xl border border-copper/50 bg-surface pl-10 pr-10 outline-none focus:border-brand [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button type="button" aria-label="Очистить" onClick={() => setQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-mute">
            <X size={16} />
          </button>
        )}
      </label>
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
        Только с остатком или которых нет
      </label>
      {groups.length === 0 && <p className="py-10 text-center text-mute">Ничего не найдено.</p>}
      {groups.map((g) => (
        <div key={g.category.id} className="mt-5">
          <h2 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-brand dark:text-ink">{g.category.name.ru}</h2>
          <ul className="space-y-2">
            {g.items.map((p) => {
              const state = { available: p.available !== false, stock: p.stock ?? null };
              return (
                <li key={p.id} className="menu-card p-3">
                  <p className="font-bold leading-snug">{p.name.ru}</p>
                  <p className={`mb-2 text-xs font-extrabold ${!state.available ? 'text-brand' : state.stock != null ? 'text-amber-700 dark:text-amber-300' : 'text-green-700 dark:text-green-400'}`}>
                    {stockLabel(state)}
                  </p>
                  <StockControl productId={p.id} scope="waiter" {...state} onChange={(next) => apply(p.id, next)} onError={onError} />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
