import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, ImagePlus, MessageCircle, Pencil, Phone, Trash2, X } from 'lucide-react';
import { RESTAURANT } from '../restaurant';
import { apiRequest, uploadBinary } from '../lib/api';
import { compressImage } from '../lib/image';

interface Reservation {
  id: string;
  name: string;
  phone: string;
  guests: number;
  comment: string;
  start: string;
  tables: number[];
  preorder?: { name: string; qty: number; price: number }[];
  status: 'NEW' | 'CONFIRMED' | 'CANCELLED';
}

interface HallTable {
  number: number;
  active: boolean;
  status: string;
  name: string;
  seatsMin: number | null;
  seatsMax: number | null;
  image: string;
}

const HALL_LABEL = { FREE: 'Свободен', PREPARING: 'Готовится', BUSY: 'Занят' } as const;
const HALL_STYLE = {
  FREE: 'border-green-600/50 bg-green-500/15 text-green-800',
  PREPARING: 'border-amber-500/60 bg-amber-400/20 text-amber-800',
  BUSY: 'border-red-600/60 bg-red-500/15 text-red-800',
} as const;

const STATUS = { NEW: 'Новая', CONFIRMED: 'Подтверждена', CANCELLED: 'Отменена' } as const;
const STATUS_STYLE = {
  NEW: 'bg-amber-500/15 text-amber-700',
  CONFIRMED: 'bg-green-500/15 text-green-700',
  CANCELLED: 'bg-line text-mute',
} as const;

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });

/** Номер гостя для wa.me: только цифры, для кыргызских номеров добавляем код 996. */
function whatsappDigits(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.startsWith('996')) return d;
  if (d.length === 10 && d.startsWith('0')) return `996${d.slice(1)}`;
  if (d.length === 9) return `996${d}`;
  return d;
}

function confirmationText(r: { name: string; start: string; guests: number; tables: number[]; preorder?: { name: string; qty: number; price: number }[] }): string {
  const when = new Date(r.start).toLocaleString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });
  return [
    `Здравствуйте, ${r.name}!`,
    `Ваша бронь в ресторане «${RESTAURANT.name}» подтверждена.`,
    `Когда: ${when}`,
    `Гостей: ${r.guests}`,
    r.tables.length ? `Столы: ${r.tables.join(', ')}` : '',
    r.preorder?.length ? `Предзаказ: ${r.preorder.map((i) => `${i.name} × ${i.qty}`).join(', ')} (${r.preorder.reduce((s, i) => s + i.qty * i.price, 0)} с)` : '',
    `Адрес: ${RESTAURANT.address.ru}`,
    `Телефон: ${RESTAURANT.phone}`,
    'Ждём вас!',
  ]
    .filter(Boolean)
    .join('\n');
}

const whatsappLink = (r: Reservation) => `https://wa.me/${whatsappDigits(r.phone)}?text=${encodeURIComponent(confirmationText(r))}`;

/** Вкладка «Брони»: заявки гостей и блок «Зал» (названия и вместимость столов). */
export default function AdminBookings() {
  const [items, setItems] = useState<Reservation[]>([]);
  const [hall, setHall] = useState<HallTable[]>([]);
  const [showPast, setShowPast] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [form, setForm] = useState({ name: '', seatsMin: '', seatsMax: '', image: '' });
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const [r, h] = await Promise.all([
        apiRequest<{ reservations: Reservation[] }>(`/admin/reservations${showPast ? '?past=1' : ''}`),
        apiRequest<{ tables: HallTable[] }>('/admin/tables'),
      ]);
      setItems(r.reservations);
      setHall(h.tables);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить брони.');
    }
  }, [showPast]);

  useEffect(() => {
    void load();
    // Состояние столов и брони обновляются раз в 15 секунд, пока вкладка открыта.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && editing === null) void load();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [load, editing]);

  const act = async (action: () => Promise<unknown>) => {
    setError('');
    try {
      await action();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить действие.');
    }
  };

  const setStatus = (r: Reservation, status: Reservation['status']) =>
    act(async () => {
      // Вкладку WhatsApp открываем сразу по нажатию (иначе её блокирует браузер), затем подставляем сообщение.
      const win = status === 'CONFIRMED' ? window.open('', '_blank') : null;
      try {
        await apiRequest(`/admin/reservations/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      } catch (e) {
        win?.close();
        throw e;
      }
      if (win) win.location.href = whatsappLink(r);
    });

  const assign = (r: Reservation) => {
    const value = window.prompt('Номера столов через запятую (пусто — без стола):', r.tables.join(', '));
    if (value === null) return;
    const tables = value.split(/[,\s]+/).filter(Boolean).map(Number);
    if (tables.some((n) => !Number.isInteger(n) || n <= 0)) return setError('Введите номера столов цифрами.');
    void act(() => apiRequest(`/admin/reservations/${r.id}`, { method: 'PATCH', body: JSON.stringify({ tables }) }));
  };

  const remove = (r: Reservation) => {
    if (!window.confirm(`Удалить бронь «${r.name}»?`)) return;
    void act(() => apiRequest<void>(`/admin/reservations/${r.id}`, { method: 'DELETE' }));
  };

  const saveTable = (event: FormEvent) => {
    event.preventDefault();
    if (editing === null) return;
    const min = form.seatsMin ? Number(form.seatsMin) : null;
    const max = form.seatsMax ? Number(form.seatsMax) : null;
    if (min && max && min > max) return setError('«Мест от» не может быть больше «до».');
    void act(async () => {
      await apiRequest(`/admin/tables/${editing}`, { method: 'PUT', body: JSON.stringify({ name: form.name, seatsMin: min, seatsMax: max, imageUrl: form.image || null }) });
      setEditing(null);
    });
  };

  const setHallStatus = (number: number, status: 'FREE' | 'PREPARING' | 'BUSY') => {
    setHall((cur) => cur.map((t) => (t.number === number ? { ...t, status } : t)));
    void act(() => apiRequest(`/admin/tables/${number}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }));
  };

  const pickPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    setError('');
    try {
      const compressed = await compressImage(file);
      const result = await uploadBinary<{ url: string }>('/admin/images', compressed);
      setForm((cur) => ({ ...cur, image: result.url }));
    } catch {
      setError('Не удалось загрузить фото. Выберите JPEG, PNG или WebP.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const nowMs = Date.now();
  const reservedNow = new Set(
    items
      .filter((r) => r.status !== 'CANCELLED' && new Date(r.start).getTime() <= nowMs && nowMs < new Date(r.start).getTime() + 60 * 60_000)
      .flatMap((r) => r.tables),
  );
  const counts = { FREE: 0, PREPARING: 0, BUSY: 0 };
  for (const t of hall) if (t.active) counts[(t.status as keyof typeof counts) in counts ? (t.status as keyof typeof counts) : 'FREE'] += 1;
  const editingTable = hall.find((t) => t.number === editing);

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 font-semibold text-brand">{error}</p>}

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl">Брони</h2>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} />
            Показать прошедшие (30 дней)
          </label>
        </div>
        {items.length === 0 && <p className="text-sm text-mute">Заявок на бронь пока нет.</p>}
        <ul className="space-y-3">
          {items.map((r) => (
            <li key={r.id} className={`rounded-2xl border border-line bg-bg p-4 ${r.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{fmt(r.start)} · {r.guests} гост.</p>
                  <p className="text-sm">{r.name} · <a className="font-semibold text-brand underline" href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}>{r.phone}</a></p>
                  <p className="text-sm text-mute">Столы: {r.tables.length ? r.tables.join(', ') : 'не выбраны'}</p>
                  {r.comment && <p className="mt-1 text-sm">«{r.comment}»</p>}
                  {r.preorder && r.preorder.length > 0 && (
                    <div className="mt-2 rounded-xl bg-surface px-3 py-2 text-sm">
                      <p className="font-bold">Предзаказ</p>
                      <ul>
                        {r.preorder.map((i) => (
                          <li key={i.name}>
                            {i.name} × {i.qty} — {(i.qty * i.price).toLocaleString('ru-RU')} с
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1 font-extrabold">Итого {r.preorder.reduce((s, i) => s + i.qty * i.price, 0).toLocaleString('ru-RU')} с</p>
                    </div>
                  )}
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${STATUS_STYLE[r.status]}`}>{STATUS[r.status]}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status !== 'CONFIRMED' && (
                  <button type="button" className="btn-primary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void setStatus(r, 'CONFIRMED')}>
                    <Check size={16} /> Подтвердить и написать
                  </button>
                )}
                {r.status !== 'CANCELLED' && (
                  <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void setStatus(r, 'CANCELLED')}>
                    <X size={16} /> Отменить
                  </button>
                )}
                <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => assign(r)}>
                  <Pencil size={16} /> Столы
                </button>
                {r.status === 'CONFIRMED' && (
                  <a className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" href={whatsappLink(r)} target="_blank" rel="noopener noreferrer">
                    <MessageCircle size={16} /> WhatsApp
                  </a>
                )}
                <a className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}>
                  <Phone size={16} /> Позвонить
                </a>
                <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" aria-label="Удалить бронь" onClick={() => remove(r)}>
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="font-display text-xl">Зал · {hall.filter((t) => t.active).length} столов</h2>
        <p className="mt-2 text-sm font-bold">
          <span className="text-green-700">Свободно: {counts.FREE}</span> / <span className="text-amber-700">Готовится: {counts.PREPARING}</span> /{' '}
          <span className="text-red-700">Занято: {counts.BUSY}</span>
        </p>
        <p className="mt-1 text-sm text-mute">Нажмите на стол: отметьте состояние, добавьте фото, название и число мест. Данные обновляются сами.</p>
        <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
          {hall.map((t) => {
            const st = (t.status in HALL_LABEL ? t.status : 'FREE') as keyof typeof HALL_LABEL;
            return (
              <li key={t.number}>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(t.number);
                    setForm({ name: t.name, seatsMin: t.seatsMin?.toString() ?? '', seatsMax: t.seatsMax?.toString() ?? '', image: t.image });
                  }}
                  className={`relative flex min-h-[92px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border-2 px-1 py-2 text-center transition active:scale-95 ${HALL_STYLE[st]} ${editing === t.number ? 'ring-2 ring-ink/50' : ''}`}
                >
                  {t.image && <img src={t.image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
                  <span className="relative text-xl font-extrabold leading-none">{t.name || t.number}</span>
                  <span className="relative mt-1 text-xs font-bold">{HALL_LABEL[st]}</span>
                  {reservedNow.has(t.number) && <span className="relative mt-0.5 rounded-full bg-ink/80 px-2 text-[10px] font-bold text-bg">бронь сейчас</span>}
                  {(t.seatsMin || t.seatsMax) && (
                    <span className="relative text-[10px] font-semibold opacity-70">
                      {t.seatsMin ?? t.seatsMax}
                      {t.seatsMax && t.seatsMax !== t.seatsMin ? `–${t.seatsMax}` : ''} мест
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {editingTable && (
          <form onSubmit={saveTable} className="mt-4 space-y-4 rounded-2xl border border-line bg-bg p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-lg font-extrabold">Стол {editingTable.number}</p>
              <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => setEditing(null)}>
                <X size={18} />
              </button>
            </div>
            <div>
              <p className="mb-2 text-sm font-bold">Состояние</p>
              <div className="grid grid-cols-3 gap-2">
                {(['FREE', 'PREPARING', 'BUSY'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setHallStatus(editingTable.number, st)}
                    className={`flex min-h-12 items-center justify-center gap-1 rounded-xl border-2 text-sm font-extrabold ${HALL_STYLE[st]} ${editingTable.status === st ? 'ring-2 ring-ink/50' : 'opacity-70'}`}
                  >
                    {editingTable.status === st && <Check size={16} />}
                    {HALL_LABEL[st]}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="admin-label sm:col-span-2">
                Название
                <input value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} className="admin-input" />
              </label>
              <label className="admin-label">
                Мест от
                <input type="number" min="1" value={form.seatsMin} onChange={(e) => setForm({ ...form, seatsMin: e.target.value })} className="admin-input" />
              </label>
              <label className="admin-label">
                Мест до
                <input type="number" min="1" value={form.seatsMax} onChange={(e) => setForm({ ...form, seatsMax: e.target.value })} className="admin-input" />
              </label>
            </div>
            <div>
              <p className="mb-2 text-sm font-bold">Фото стола</p>
              <div className="flex flex-wrap items-center gap-3">
                {form.image && <img src={form.image} alt="Фото стола" className="h-32 max-w-full rounded-2xl border border-line object-cover" />}
                <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void pickPhoto(e)} />
                <button type="button" disabled={photoBusy} className="btn-secondary min-h-12" onClick={() => photoInput.current?.click()}>
                  <ImagePlus size={18} /> {photoBusy ? 'Загрузка…' : form.image ? 'Заменить фото' : 'Добавить фото'}
                </button>
                {form.image && (
                  <button type="button" className="btn-secondary min-h-12" onClick={() => setForm({ ...form, image: '' })}>
                    <X size={18} /> Убрать фото
                  </button>
                )}
              </div>
              <p className="mt-2 text-xs text-mute">Не забудьте нажать «Сохранить».</p>
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={photoBusy} className="btn-primary flex-1">
                Сохранить
              </button>
              <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
                Закрыть
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
