import { useMemo, useState } from 'react';
import { ArrowLeft, Minus, Plus, Save, Search, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { tableLabel } from '../lib/bookingRules';
import { useMenuStore } from '../store/menu';
import { splitCartKey } from '../store/cart';
import type { Product } from '../data/menu';

export interface StaffOrder {
  id: string;
  ref: string | null;
  number: string;
  table: number | null;
  comment: string;
  total: number;
  status: 'CREATED' | 'COMPLETED' | 'CANCELLED';
  createdAt: string;
  waiter: string;
  items: { id: string; productKey: string; name: string; qty: number; price: number; sum: number; served: boolean }[];
}

interface Props {
  table: number;
  tables: number[];
  editing?: StaffOrder | null;
  onBack: () => void;
  onSaved: (message: string) => void;
}

const fmt = (n: number) => n.toLocaleString('ru-RU');

/** Полноэкранный приём заказа или правка принятого заказа. Цены на сервере берутся из базы. */
export default function StaffOrderScreen({ table: initialTable, tables, editing, onBack, onSaved }: Props) {
  const categories = useMenuStore((s) => s.categories);
  const products = useMenuStore((s) => s.products);
  const [table, setTable] = useState(initialTable);
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries((editing?.items ?? []).map((item) => [item.productKey, item.qty])),
  );
  const [comment, setComment] = useState(editing?.comment ?? '');
  const [active, setActive] = useState(categories[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const byKey = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const visibleCategories = categories.filter((c) => products.some((p) => p.category === c.id));
  const current = visibleCategories.find((c) => c.id === active) ?? visibleCategories[0];

  const q = query.trim().toLowerCase();
  const shown = q
    ? products.filter((p) => [p.name.ru, p.name.ky, p.name.en, p.name.zh].some((s) => (s ?? '').toLowerCase().includes(q)))
    : products.filter((p) => p.category === current?.id);

  /** Позиция заказа: блюдо и (если есть) выбранный размер. Ключ — «id» или «id~размер». */
  const resolve = (key: string) => {
    const { id, variantId } = splitCartKey(key);
    const product = byKey.get(id);
    const variant = variantId ? product?.variants?.find((v) => v.id === variantId) : undefined;
    return {
      product,
      price: variant ? variant.price : product?.price ?? 0,
      label: product ? `${product.name.ru}${variant ? ` (${variant.name.ru})` : ''}` : key,
    };
  };

  // Сколько порций блюда уже стоит в редактируемом заказе: они уже вычтены из остатка и доступны этому заказу.
  const ownQty = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of editing?.items ?? []) {
      const id = splitCartKey(item.productKey).id;
      map.set(id, (map.get(id) ?? 0) + item.qty);
    }
    return map;
  }, [editing]);

  const lines = Object.entries(qty)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, n, ...resolve(id) }));
  const count = lines.reduce((sum, l) => sum + l.n, 0);
  const total = lines.reduce((sum, l) => sum + l.n * l.price, 0);

  const change = (id: string, delta: number) =>
    setQty((cur) => {
      const next = Math.max(0, Math.min(99, (cur[id] ?? 0) + delta));
      const copy = { ...cur };
      if (next === 0) delete copy[id];
      else copy[id] = next;
      return copy;
    });

  const save = async () => {
    if (count === 0) return setError('Добавьте хотя бы одно блюдо.');
    setSaving(true);
    setError('');
    try {
      const order = await apiRequest<StaffOrder>('/waiter/orders', {
        method: 'POST',
        body: JSON.stringify({
          tableNumber: table,
          comment,
          ...(editing ? { orderId: editing.id } : {}),
          items: lines.map((l) => ({ productId: l.id, quantity: l.n })),
        }),
      });
      onSaved(`Заказ ${order.number} ${editing ? 'изменён.' : 'сохранён, стол отмечен как занятый.'}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить заказ.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-bg">
      <header className="flex items-center gap-3 border-b border-copper/40 px-3 py-3">
        <button type="button" onClick={onBack} className="icon-btn" aria-label="Назад">
          <ArrowLeft size={22} />
        </button>
        <h1 className="min-w-0 flex-1 truncate font-display text-lg font-bold">
          {editing ? 'Изменить заказ' : 'Заказ'} · {tableLabel(table)}
        </h1>
        {editing && (
          <select
            aria-label="Стол"
            value={table}
            onChange={(e) => setTable(Number(e.target.value))}
            className="h-10 rounded-xl border border-copper/50 bg-surface px-2 text-sm font-bold"
          >
            {tables.map((n) => (
              <option key={n} value={n}>
                {tableLabel(n)}
              </option>
            ))}
          </select>
        )}
      </header>

      <div className="flex-1 overflow-y-auto">
        {lines.length > 0 && (
          <section className="sticky top-0 z-20 border-b border-copper/40 bg-surface/95 px-4 py-3 backdrop-blur">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-brand dark:text-ink">В заказе · {count}</h2>
            <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
              {lines.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-semibold">{l.label}</span>
                  <Stepper value={l.n} onMinus={() => change(l.id, -1)} onPlus={() => change(l.id, 1)} small />
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="px-4 pt-3">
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
        </div>

        {!q && (
          <div className="no-scrollbar sticky top-0 z-10 mt-3 flex gap-2 overflow-x-auto border-b border-copper/30 bg-bg/95 px-4 py-2 backdrop-blur" role="tablist">
            {visibleCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={current?.id === c.id}
                onClick={() => setActive(c.id)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-bold ${current?.id === c.id ? 'border-brand bg-brand text-white' : 'border-copper/50 bg-surface text-mute'}`}
              >
                {c.name.ru}
              </button>
            ))}
          </div>
        )}

        <ul className="space-y-2 px-4 py-3">
          {shown.length === 0 && <li className="py-6 text-center text-mute">Ничего не найдено.</li>}
          {shown.map((p) => (
            <DishRows key={p.id} product={p} qty={qty} change={change} own={ownQty.get(p.id) ?? 0} />
          ))}
        </ul>
      </div>

      <footer className="border-t border-copper/40 bg-surface px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={500}
          placeholder="Комментарий к заказу"
          className="h-11 w-full rounded-xl border border-copper/50 bg-bg px-3 outline-none focus:border-brand"
        />
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-brand">
            {error}
          </p>
        )}
        <div className="mt-3 flex items-center gap-3">
          <p className="min-w-0 flex-1 text-sm">
            <span className="text-mute">Блюд: {count}</span>
            <span className="block text-lg font-extrabold">{fmt(total)} с</span>
          </p>
          <button type="button" onClick={() => void save()} disabled={saving || count === 0} className="btn-primary !min-h-12 !px-5">
            <Save size={18} />
            {editing ? 'Сохранить изменения' : 'Сохранить заказ'}
          </button>
        </div>
      </footer>
    </div>
  );
}

function Stepper({ value, onMinus, onPlus, disabled, small }: { value: number; onMinus: () => void; onPlus: () => void; disabled?: boolean; small?: boolean }) {
  const size = small ? 'h-8 w-8' : 'h-10 w-10';
  return (
    <div className="flex shrink-0 items-center gap-2">
      {value > 0 && (
        <>
          <button type="button" aria-label="Минус" onClick={onMinus} className={`${size} flex items-center justify-center rounded-full border border-copper/50 bg-bg`}>
            <Minus size={16} />
          </button>
          <span className="w-6 text-center font-extrabold tabular-nums">{value}</span>
        </>
      )}
      <button
        type="button"
        aria-label="Плюс"
        disabled={disabled || value >= 99}
        onClick={onPlus}
        className={`${size} flex items-center justify-center rounded-full bg-brand text-white disabled:opacity-40`}
      >
        <Plus size={16} />
      </button>
    </div>
  );
}

/** Блюдо в списке выбора: одна строка, а у блюда с размерами — по строке на каждый размер. */
function DishRows({ product: p, qty, change, own }: { product: Product; qty: Record<string, number>; change: (key: string, delta: number) => void; own: number }) {
  const off = p.available === false && p.stock == null;
  // Остаток общий на все размеры блюда: больше, чем осталось (с учётом уже принятого в этом заказе), добавить нельзя.
  const limit = p.stock != null ? p.stock + own : null;
  const used = Object.entries(qty).reduce((sum, [k, n]) => (splitCartKey(k).id === p.id ? sum + n : sum), 0);
  const full = limit != null && used >= limit;
  const rows = p.variants?.length
    ? p.variants.map((v) => ({ key: `${p.id}~${v.id}`, title: `${p.name.ru} · ${v.name.ru}`, price: v.price }))
    : [{ key: p.id, title: p.name.ru, price: p.price }];
  return (
    <>
      {rows.map((row) => (
        <li key={row.key} className="menu-card flex items-center gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-snug">{row.title}</p>
            <p className="text-sm font-extrabold text-copper-dark dark:text-copper">
              {fmt(row.price)} с{off && <span className="ml-2 text-xs font-bold text-brand">нет в наличии</span>}
              {!off && limit != null && <span className="ml-2 text-xs font-bold text-amber-700 dark:text-amber-300">осталось {Math.max(0, limit - used)}</span>}
            </p>
          </div>
          <Stepper value={qty[row.key] ?? 0} disabled={off || full} onMinus={() => change(row.key, -1)} onPlus={() => change(row.key, 1)} />
        </li>
      ))}
    </>
  );
}
