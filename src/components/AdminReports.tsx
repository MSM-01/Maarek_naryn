import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, RefreshCw, Save } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface DailyReport {
  date: string;
  orders: number;
  cancelled: number;
  revenue: number;
  average: number;
  reservations: number;
  noShow: number;
  waiters: { name: string; orders: number; total: number }[];
  topDishes: { name: string; qty: number; total: number }[];
  text: string;
}

interface OrderRow {
  id: string;
  number: string;
  table: number | null;
  waiter: string;
  status: 'CREATED' | 'COMPLETED' | 'CANCELLED';
  total: number;
  comment: string;
  createdAt: string;
  items: { name: string; qty: number; price: number; served: boolean }[];
}

interface ActivityItem {
  id: string;
  at: string;
  actor: string;
  message: string;
  table: number | null;
}

const fmt = (n: number) => n.toLocaleString('ru-RU');
const time = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });
const todayBishkek = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
const ORDER_STATUS = { CREATED: 'В работе', COMPLETED: 'Выдан', CANCELLED: 'Отменён' } as const;

/** Вкладка «Отчёты»: дневной отчёт (просмотр и отправка), журнал активности, заказы за день. */
export default function AdminReports() {
  const [date, setDate] = useState(todayBishkek());
  const [report, setReport] = useState<DailyReport | null>(null);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [r, o, a] = await Promise.all([
        apiRequest<DailyReport>(`/admin/reports/daily?date=${date}`),
        apiRequest<{ orders: OrderRow[] }>(`/admin/orders?date=${date}`),
        apiRequest<{ items: ActivityItem[] }>('/admin/activity?limit=100'),
      ]);
      setReport(r);
      setOrders(o.orders);
      setActivity(a.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить отчёт.');
    }
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    apiRequest<{ phone: string }>('/admin/reports/config')
      .then((c) => setPhone(c.phone))
      .catch(() => undefined);
  }, []);

  const savePhone = async () => {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/admin/reports/config', { method: 'PUT', body: JSON.stringify({ phone }) });
      setNotice('Номер для отчётов сохранён.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить номер.');
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    setError('');
    setNotice('');
    // Окно открываем сразу по нажатию, иначе браузер его заблокирует.
    const win = window.open('', '_blank');
    try {
      const result = await apiRequest<{ url: string }>('/admin/reports/daily/send', { method: 'POST', body: JSON.stringify({ date }) });
      if (win) win.location.href = result.url;
      else window.location.href = result.url;
      setNotice('Отчёт открыт в WhatsApp — нажмите «Отправить» там.');
    } catch (e) {
      win?.close();
      setError(e instanceof Error ? e.message : 'Не удалось подготовить отчёт.');
    }
  };

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 font-semibold text-brand">{error}</p>}
      {notice && <p role="status" className="rounded-2xl bg-green-500/10 px-4 py-3 font-semibold text-green-700">{notice}</p>}

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-xl">Дневной отчёт</h2>
          <div className="flex flex-wrap items-end gap-2">
            <label className="admin-label !gap-1 text-xs">
              Дата
              <input type="date" value={date} max={todayBishkek()} onChange={(e) => e.target.value && setDate(e.target.value)} className="admin-input !min-h-11" />
            </label>
            <button type="button" onClick={() => void load()} className="btn-secondary !min-h-11 !px-3" aria-label="Обновить">
              <RefreshCw size={17} />
            </button>
          </div>
        </div>

        {report && (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Заказов" value={String(report.orders)} />
              <Stat label="Выручка" value={`${fmt(report.revenue)} с`} />
              <Stat label="Средний чек" value={`${fmt(report.average)} с`} />
              <Stat label="Броней" value={`${report.reservations}${report.noShow ? ` (не пришли: ${report.noShow})` : ''}`} />
            </dl>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-mute">Официанты</h3>
                {report.waiters.length === 0 ? (
                  <p className="text-sm text-mute">Заказов нет.</p>
                ) : (
                  <ul className="divide-y divide-line text-sm">
                    {report.waiters.map((w) => (
                      <li key={w.name} className="flex justify-between gap-3 py-1.5">
                        <span className="font-semibold">{w.name}</span>
                        <span className="tabular-nums">{w.orders} зак. · {fmt(w.total)} с</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="mb-2 text-sm font-extrabold uppercase tracking-wide text-mute">Популярные блюда</h3>
                {report.topDishes.length === 0 ? (
                  <p className="text-sm text-mute">Данных нет.</p>
                ) : (
                  <ol className="divide-y divide-line text-sm">
                    {report.topDishes.map((d) => (
                      <li key={d.name} className="flex justify-between gap-3 py-1.5">
                        <span className="min-w-0 truncate font-semibold">{d.name}</span>
                        <span className="shrink-0 tabular-nums">{d.qty} шт.</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          </>
        )}

        <div className="mt-5 flex flex-wrap items-end gap-2 border-t border-line pt-4">
          <label className="admin-label !gap-1 text-xs">
            WhatsApp для отчётов
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+996 ..." inputMode="tel" className="admin-input !min-h-11 w-56" />
          </label>
          <button type="button" disabled={busy} onClick={() => void savePhone()} className="btn-secondary !min-h-11 text-sm">
            <Save size={17} />
            Сохранить номер
          </button>
          <button type="button" onClick={() => void send()} className="btn-primary !min-h-11 text-sm">
            <MessageCircle size={17} />
            Отправить отчёт
          </button>
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="font-display text-xl">Заказы за день · {orders.length}</h2>
        {orders.length === 0 ? (
          <p className="mt-3 text-sm text-mute">В этот день заказов нет.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {orders.map((o) => (
              <li key={o.id} className={`rounded-2xl border border-line bg-bg p-3 ${o.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">
                    {time(o.createdAt)} · {o.number}
                    {o.table ? ` · стол ${o.table}` : ''}
                  </p>
                  <p className="text-sm">
                    <span className="font-semibold text-mute">{o.waiter || '—'}</span> · <span className="font-bold">{ORDER_STATUS[o.status]}</span> ·{' '}
                    <span className="font-extrabold tabular-nums">{fmt(o.total)} с</span>
                  </p>
                </div>
                <p className="mt-1 text-sm text-mute">{o.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</p>
                {o.comment && <p className="mt-1 text-sm">«{o.comment}»</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="font-display text-xl">Журнал активности</h2>
        {activity.length === 0 ? (
          <p className="mt-3 text-sm text-mute">Записей пока нет.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line text-sm">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-3 py-2">
                <span className="w-32 shrink-0 tabular-nums text-mute">
                  {new Date(a.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' })}
                </span>
                <span className="w-28 shrink-0 font-bold">{a.actor}</span>
                <span className="min-w-0 flex-1">{a.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-bg p-3">
      <dt className="text-xs font-bold uppercase tracking-wide text-mute">{label}</dt>
      <dd className="mt-1 text-lg font-extrabold tabular-nums">{value}</dd>
    </div>
  );
}
