import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Check, List } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { orderSourceRef, parseOrderLink } from '../lib/orderLink';
import { useMenuStore } from '../store/menu';
import { useHall } from '../store/hall';
import { splitCartKey } from '../store/cart';

const SAVED_KEY = 'qrmenu-waiter-saved';
const fmt = (n: number) => n.toLocaleString('ru-RU');

interface SavedOrder {
  ref: string;
  table: number;
}

const readSaved = (): SavedOrder[] => {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as SavedOrder[];
  } catch {
    return [];
  }
};

/** Страница для официанта по QR из чека гостя: показывает заказ и сохраняет его в аккаунте официанта. */
export default function WaiterOrderPage() {
  const { search } = useLocation();
  const link = useMemo(() => parseOrderLink(search), [search]);
  const products = useMenuStore((s) => s.products);
  const refreshMenu = useMenuStore((s) => s.refresh);
  const tables = useHall((s) => s.tables);
  const loadHall = useHall((s) => s.load);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [table, setTable] = useState(link?.table ? String(link.table) : '');
  const [savedTable, setSavedTable] = useState<number | null>(null);
  const [tableError, setTableError] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const ref = link ? orderSourceRef(link) : undefined;

  useEffect(() => {
    void refreshMenu();
    void loadHall();
  }, [refreshMenu, loadHall]);

  // Официант вошёл и заказ с таким ключом уже сохранён — отмечаем его.
  useEffect(() => {
    apiRequest('/waiter/session')
      .then(async () => {
        setLoggedIn(true);
        if (!ref) return;
        const data = await apiRequest<{ orders: { ref: string | null; table: number | null }[] }>('/waiter/orders?all=1');
        const found = data.orders.find((o) => o.ref === ref);
        if (found?.table) {
          setSavedTable(found.table);
          setTable(String(found.table));
        }
      })
      .catch(() => {
        setLoggedIn(false);
        const local = readSaved().find((s) => s.ref === ref);
        if (local) {
          setSavedTable(local.table);
          setTable(String(local.table));
        }
      });
  }, [ref]);

  if (!link) {
    return (
      <section className="px-4 py-16 text-center">
        <p className="text-lg font-bold">Ссылка заказа не распознана.</p>
        <Link to="/" className="btn-primary mt-6">
          В меню
        </Link>
      </section>
    );
  }

  const lines = link.items.map((item) => {
    const { id, variantId } = splitCartKey(item.id);
    const product = products.find((p) => p.id === id);
    const variant = variantId ? product?.variants?.find((v) => v.id === variantId) : undefined;
    // Размер из QR больше не существует (или блюду нужен размер) — позиция считается отсутствующей.
    const valid = !!product && (variantId ? !!variant : !product.variants?.length);
    return {
      ...item,
      product: valid ? product : undefined,
      price: variant ? variant.price : product?.price ?? 0,
      label: product ? `${product.name.ru}${variant ? ` (${variant.name.ru})` : ''}` : item.id,
    };
  });
  const found = lines.filter((l) => l.product);
  const total = found.reduce((sum, l) => sum + l.price * l.qty, 0);
  const missing = lines.length - found.length;
  const tableNumber = Number(table);
  const changed = savedTable !== null && savedTable !== tableNumber;

  const save = async () => {
    setError('');
    if (!Number.isInteger(tableNumber) || tableNumber <= 0) {
      setTableError(true);
      return;
    }
    setTableError(false);
    if (!loggedIn) {
      const rest = readSaved().filter((s) => s.ref !== ref);
      try {
        localStorage.setItem(SAVED_KEY, JSON.stringify([...rest, { ref, table: tableNumber }]));
      } catch {
        /* ignore */
      }
      setSavedTable(tableNumber);
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/waiter/orders', {
        method: 'POST',
        body: JSON.stringify({
          tableNumber,
          comment: '',
          ...(ref ? { sourceRef: ref } : {}),
          items: found.map((l) => ({ productId: l.id, quantity: l.qty })),
        }),
      });
      setSavedTable(tableNumber);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить заказ.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mx-auto max-w-lg space-y-4 px-4 py-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-copper-dark dark:text-copper">Заказ гостя</p>
          <h1 className="font-display text-2xl font-bold">{link.number || 'Без номера'}</h1>
        </div>
        {loggedIn && (
          <Link to="/staff" aria-label="Мои заказы" className="icon-btn border border-copper/40">
            <List size={20} />
          </Link>
        )}
      </div>

      <ul className="menu-card divide-y divide-copper/20">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center gap-3 px-4 py-3">
            <span className="w-9 text-lg font-extrabold tabular-nums">{l.qty}×</span>
            <span className="min-w-0 flex-1 font-bold">{l.product ? l.label : `${l.label} (нет в меню)`}</span>
            <span className="font-extrabold tabular-nums">{l.product ? `${fmt(l.price * l.qty)} с` : '—'}</span>
          </li>
        ))}
      </ul>
      {missing > 0 && <p className="rounded-xl bg-brand/10 px-3 py-2 text-sm font-semibold text-brand dark:text-ink">Блюд, которых нет в меню: {missing}. Они не будут сохранены.</p>}
      <p className="text-right text-xl font-extrabold">Итого {fmt(total)} с</p>

      <label className="admin-label">
        Стол
        <select
          value={table}
          onChange={(e) => {
            setTable(e.target.value);
            setTableError(false);
          }}
          aria-invalid={tableError}
          className={`admin-input ${tableError ? '!border-brand ring-2 ring-brand/40' : ''}`}
        >
          <option value="">Выберите стол</option>
          {tables.map((n) => (
            <option key={n} value={n}>
              Стол {n}
            </option>
          ))}
        </select>
      </label>
      {tableError && <p role="alert" className="text-sm font-semibold text-brand dark:text-ink">Укажите стол.</p>}
      {error && <p role="alert" className="rounded-xl bg-brand/10 px-3 py-2 text-sm font-semibold text-brand dark:text-ink">{error}</p>}

      <button type="button" onClick={() => void save()} disabled={busy || found.length === 0 || (savedTable !== null && !changed)} className="btn-primary w-full">
        {savedTable !== null && !changed ? (
          <>
            <Check size={18} /> Сохранено
          </>
        ) : savedTable !== null ? (
          'Обновить'
        ) : busy ? (
          'Сохраняем…'
        ) : (
          'Сохранить'
        )}
      </button>

      {loggedIn && savedTable !== null && <p className="text-center text-sm text-mute">Заказ сохранён в вашем аккаунте — он есть на странице «Заказы».</p>}
      {loggedIn === false && (
        <Link to="/login" className="menu-card block p-4 text-sm font-semibold">
          Войдите в аккаунт официанта — тогда заказ сохранится у вас на сервере, а не только в этом телефоне.
        </Link>
      )}
    </section>
  );
}
