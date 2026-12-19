import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, LogOut, Pencil, Trash2, Utensils, X } from 'lucide-react';
import StaffOrderScreen, { type StaffOrder } from '../components/StaffOrderScreen';
import StaffStock from '../components/StaffStock';
import { apiRequest } from '../lib/api';
import { tableLabel, tableSeats, setTableInfo } from '../lib/bookingRules';
import { useMenuStore } from '../store/menu';

type Status = 'FREE' | 'PREPARING' | 'BUSY' | 'RESERVED';
interface HallTable {
  number: number;
  status: Status;
  name: string;
  seatsMin: number | null;
  seatsMax: number | null;
}

const STATUS_LABEL: Record<Status, string> = { FREE: 'Свободен', PREPARING: 'Готовится', BUSY: 'Занят', RESERVED: 'Забронирован' };
const STATUS_STYLE: Record<Status, string> = {
  FREE: 'border-green-600/50 bg-green-500/15 text-green-800 dark:text-green-300',
  PREPARING: 'border-amber-500/60 bg-amber-400/20 text-amber-800 dark:text-amber-300',
  BUSY: 'border-red-600/60 bg-red-500/15 text-red-800 dark:text-red-300',
  RESERVED: 'border-sky-500/60 bg-sky-400/20 text-sky-800 dark:text-sky-300',
};
const ORDER_LABEL = { CREATED: 'Принят', COMPLETED: 'Выдан', CANCELLED: 'Отменён' } as const;
const fmt = (n: number) => n.toLocaleString('ru-RU');
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });

/** Рабочее место официанта: вход, столы, заказы, приём заказа. Без шапки и подвала сайта. */
export default function StaffPage() {
  const navigate = useNavigate();
  const refreshMenu = useMenuStore((s) => s.refresh);
  const [phase, setPhase] = useState<'loading' | 'login' | 'work'>('loading');
  const [name, setName] = useState('');
  const [tab, setTab] = useState<'tables' | 'orders' | 'stock'>('tables');
  const [tables, setTables] = useState<HallTable[]>([]);
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [intake, setIntake] = useState<{ table: number; editing: StaffOrder | null } | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingTables = useRef(0);

  const toLogin = useCallback(() => setPhase('login'), []);

  const loadTables = useCallback(async () => {
    if (pendingTables.current > 0) return;
    try {
      const data = await apiRequest<{ tables: HallTable[] }>('/waiter/tables');
      setTables(data.tables);
      setTableInfo(Object.fromEntries(data.tables.map((t) => [t.number, { name: t.name, seatsMin: t.seatsMin, seatsMax: t.seatsMax }])));
    } catch (e) {
      if (e instanceof Error && /вход|Сессия/.test(e.message)) toLogin();
    }
  }, [toLogin]);

  const loadOrders = useCallback(async () => {
    try {
      setOrders((await apiRequest<{ orders: StaffOrder[] }>('/waiter/orders')).orders);
    } catch (e) {
      if (e instanceof Error && /вход|Сессия/.test(e.message)) toLogin();
    }
  }, [toLogin]);

  useEffect(() => {
    apiRequest<{ displayName: string }>('/waiter/session')
      .then((s) => {
        setName(s.displayName);
        setPhase('work');
      })
      .catch(() => setPhase('login'));
    void refreshMenu();
  }, [refreshMenu]);

  // Данные обновляются раз в 15 секунд, пока вкладка видна.
  useEffect(() => {
    if (phase !== 'work') return;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      void loadTables();
      void loadOrders();
    };
    refresh();
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [phase, loadTables, loadOrders]);

  const login = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body = JSON.stringify({ username: username.trim(), password });
    try {
      try {
        const res = await apiRequest<{ displayName: string }>('/waiter/login', { method: 'POST', body });
        setName(res.displayName);
        setPhase('work');
        return;
      } catch (waiterError) {
        if (!(waiterError instanceof Error) || waiterError.message !== 'Неверный логин или пароль.') throw waiterError;
      }
      await apiRequest('/admin/login', { method: 'POST', body });
      navigate('/admin', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить вход.');
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    try {
      await apiRequest('/waiter/logout', { method: 'POST' });
    } catch {
      /* всё равно выходим */
    }
    setPhase('login');
    setPassword('');
  };

  const setStatus = async (number: number, status: Status) => {
    const previous = tables;
    setTables((cur) => cur.map((t) => (t.number === number ? { ...t, status } : t)));
    pendingTables.current += 1;
    try {
      await apiRequest(`/waiter/tables/${number}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    } catch (e) {
      setTables(previous);
      setError(e instanceof Error ? e.message : 'Не удалось изменить стол.');
    } finally {
      pendingTables.current -= 1;
    }
  };

  const changeOrder = async (order: StaffOrder, status: 'COMPLETED' | 'CANCELLED') => {
    if (status === 'CANCELLED' && !window.confirm('Отменить этот заказ?')) return;
    try {
      await apiRequest(`/waiter/orders/${order.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await loadOrders();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось изменить заказ.');
    }
  };

  const removeOrder = async (order: StaffOrder) => {
    if (!window.confirm(`Удалить заказ ${order.number}?`)) return;
    try {
      await apiRequest<void>(`/waiter/orders/${order.id}`, { method: 'DELETE' });
      await loadOrders();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось удалить заказ.');
    }
  };

  const toggleServed = async (order: StaffOrder, itemId: string, served: boolean) => {
    if (order.status !== 'CREATED') return;
    const patch = (value: boolean) =>
      setOrders((cur) => cur.map((o) => (o.id === order.id ? { ...o, items: o.items.map((i) => (i.id === itemId ? { ...i, served: value } : i)) } : o)));
    patch(served);
    try {
      await apiRequest(`/waiter/orders/${order.id}/items/${itemId}`, { method: 'PATCH', body: JSON.stringify({ served }) });
    } catch (e) {
      patch(!served);
      setError(e instanceof Error ? e.message : 'Не удалось сохранить отметку.');
    }
  };

  if (phase === 'loading') return <p className="px-5 py-16 text-center text-mute">Загрузка…</p>;

  if (phase === 'login') {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
        <form onSubmit={login} className="menu-card p-6">
          <h1 className="font-display text-2xl font-bold">Официант</h1>
          <p className="mt-1 text-sm text-mute">Войдите, чтобы принимать заказы.</p>
          <label className="admin-label mt-5">
            Логин
            <input required autoCapitalize="none" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className="admin-input" />
          </label>
          <label className="admin-label mt-4">
            Пароль
            <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="admin-input" />
          </label>
          {error && <p role="alert" className="mt-4 rounded-xl bg-brand/10 px-3 py-2 text-sm font-semibold text-brand dark:text-ink">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary mt-5 w-full">
            {busy ? 'Входим…' : 'Войти'}
          </button>
          <Link to="/" className="mt-4 block text-center font-bold text-brand underline dark:text-ink">
            В меню
          </Link>
        </form>
      </main>
    );
  }

  if (intake) {
    return (
      <StaffOrderScreen
        table={intake.table}
        tables={tables.map((t) => t.number)}
        editing={intake.editing}
        onBack={() => setIntake(null)}
        onSaved={(text) => {
          setIntake(null);
          setPicked(null);
          setTab('orders');
          setMessage(text);
          void loadOrders();
          void loadTables();
        }}
      />
    );
  }

  const counts = { FREE: 0, PREPARING: 0, BUSY: 0, RESERVED: 0 } satisfies Record<Status, number>;
  for (const t of tables) counts[t.status] += 1;
  const pickedTable = tables.find((t) => t.number === picked);

  return (
    <main className="mx-auto min-h-screen max-w-3xl pb-10">
      <header className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-copper-dark dark:text-copper">Официант</p>
          <h1 className="truncate font-display text-xl font-bold">{name}</h1>
        </div>
        <div className="flex gap-2">
          <Link to="/" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm">
            В меню
          </Link>
          <button type="button" onClick={() => void logout()} className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm">
            <LogOut size={16} /> Выйти
          </button>
        </div>
      </header>

      <div role="tablist" className="sticky top-0 z-30 mt-3 flex border-b border-copper/40 bg-bg/95 backdrop-blur">
        {(['tables', 'orders', 'stock'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex-1 border-b-[3px] py-3 text-base font-extrabold transition ${tab === id ? 'border-brand text-brand dark:text-ink' : 'border-transparent text-mute'}`}
          >
            {id === 'tables' ? 'Столы' : id === 'orders' ? 'Заказы' : 'Наличие'}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl bg-brand/10 px-3 py-2 text-sm font-semibold text-brand dark:text-ink">
          {error}
          <button type="button" aria-label="Закрыть" onClick={() => setError('')}>
            <X size={16} />
          </button>
        </p>
      )}
      {message && (
        <p role="status" className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl bg-green-500/15 px-3 py-2 text-sm font-semibold text-green-800 dark:text-green-300">
          {message}
          <button type="button" aria-label="Закрыть" onClick={() => setMessage('')}>
            <X size={16} />
          </button>
        </p>
      )}

      {tab === 'tables' ? (
        <section className="px-4 pt-4">
          <p className="mb-3 text-sm font-bold">
            <span className="text-green-700 dark:text-green-400">Свободен: {counts.FREE}</span>
            {' / '}
            <span className="text-amber-700 dark:text-amber-400">Готовится: {counts.PREPARING}</span>
            {' / '}
            <span className="text-red-700 dark:text-red-400">Занят: {counts.BUSY}</span>
            {' / '}
            <span className="text-sky-700 dark:text-sky-400">Забронирован: {counts.RESERVED}</span>
          </p>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
            {tables.map((t) => (
              <button
                key={t.number}
                type="button"
                onClick={() => setPicked(t.number)}
                className={`flex min-h-[84px] flex-col items-center justify-center rounded-2xl border-2 px-1 py-2 text-center transition active:scale-95 ${STATUS_STYLE[t.status]}`}
              >
                <span className="text-2xl font-extrabold leading-none">{t.name || t.number}</span>
                <span className="mt-1 text-xs font-bold">{STATUS_LABEL[t.status]}</span>
                {tableSeats(t.number) && <span className="text-[10px] font-semibold opacity-70">{tableSeats(t.number)}</span>}
              </button>
            ))}
          </div>
        </section>
      ) : tab === 'stock' ? (
        <StaffStock onError={setError} />
      ) : (
        <section className="space-y-3 px-4 pt-4">
          {orders.length === 0 && <p className="py-10 text-center text-mute">За последние сутки заказов нет.</p>}
          {orders.map((o) => {
            const served = o.items.filter((i) => i.served).length;
            return (
              <article key={o.id} className={`menu-card p-4 ${o.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-extrabold">{o.table ? tableLabel(o.table) : 'Без стола'}</p>
                    <p className="text-xs text-mute">
                      {timeOf(o.createdAt)} · {o.waiter} · {o.number}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                      o.status === 'CREATED' ? 'bg-amber-400/25 text-amber-800 dark:text-amber-300' : o.status === 'COMPLETED' ? 'bg-green-500/20 text-green-800 dark:text-green-300' : 'bg-line text-mute'
                    }`}
                  >
                    {ORDER_LABEL[o.status]}
                  </span>
                </div>
                {o.status === 'CREATED' && (
                  <p className="mt-2 text-xs font-semibold text-mute">
                    Отдано {served} из {o.items.length} · нажмите на блюдо, чтобы отметить
                  </p>
                )}
                <ul className="mt-2 space-y-1">
                  {o.items.map((i) => (
                    <li key={i.id}>
                      <button
                        type="button"
                        disabled={o.status !== 'CREATED'}
                        onClick={() => void toggleServed(o, i.id, !i.served)}
                        className="flex w-full items-center gap-2 py-1 text-left text-sm disabled:cursor-default"
                      >
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${i.served ? 'border-green-600 bg-green-600 text-white' : 'border-copper/60'}`}>
                          {i.served && <Check size={13} strokeWidth={3} />}
                        </span>
                        <span className={`min-w-0 flex-1 ${i.served ? 'line-through opacity-60' : ''}`}>
                          {i.name} × {i.qty}
                        </span>
                        <span className="font-bold tabular-nums">{fmt(i.sum)} с</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {o.comment && <p className="mt-2 rounded-lg bg-bg px-2 py-1 text-sm">«{o.comment}»</p>}
                <p className="mt-3 text-right text-lg font-extrabold">Итого {fmt(o.total)} с</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {o.status === 'CREATED' ? (
                    <>
                      <button type="button" className="btn-primary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void changeOrder(o, 'COMPLETED')}>
                        <Check size={16} /> Выдан
                      </button>
                      <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => setIntake({ table: o.table ?? tables[0]?.number ?? 1, editing: o })}>
                        <Pencil size={16} /> Изменить
                      </button>
                      <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void changeOrder(o, 'CANCELLED')}>
                        <X size={16} /> Отменить
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void removeOrder(o)}>
                      <Trash2 size={16} /> Удалить
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {pickedTable && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true">
          <div className="fade-in absolute inset-0 bg-black/50" onClick={() => setPicked(null)} />
          <div className="absolute inset-x-0 top-0 mx-auto max-w-md rounded-b-3xl border-b-2 border-copper bg-bg p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">{tableLabel(pickedTable.number)}</h2>
              <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => setPicked(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {(['FREE', 'PREPARING', 'BUSY', 'RESERVED'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void setStatus(pickedTable.number, s)}
                  className={`flex min-h-14 flex-col items-center justify-center rounded-2xl border-2 text-sm font-extrabold ${STATUS_STYLE[s]} ${pickedTable.status === s ? 'ring-2 ring-ink/40' : 'opacity-70'}`}
                >
                  {pickedTable.status === s && <Check size={16} />}
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            <button type="button" className="btn-primary mt-4 w-full" onClick={() => setIntake({ table: pickedTable.number, editing: null })}>
              <Utensils size={18} /> Принять заказ
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
