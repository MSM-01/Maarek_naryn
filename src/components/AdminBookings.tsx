import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, DoorOpen, Flag, ImagePlus, LogOut, MessageCircle, Pencil, Phone, Plus, RotateCcw, Trash2, UserX, Users, X } from 'lucide-react';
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
  status: Status;
  lang: Lang;
  durationMin?: number;
}

interface ShiftData {
  shift: { id: string; startedAt: string; visits: number };
  tables: Record<string, { count: number; visits: { label: string; start: string; end: string | null }[] }>;
  history: { id: string; startedAt: string; endedAt: string; summary: { visits: number; tablesUsed: number; orders: number; revenue: number } | null }[];
}

type Status = 'NEW' | 'CONFIRMED' | 'ARRIVED' | 'CANCELLED' | 'NO_SHOW' | 'LEFT';
type Lang = 'ru' | 'ky' | 'en' | 'zh';

/** Эти статусы освобождают стол. */
const FREEING: Status[] = ['CANCELLED', 'NO_SHOW', 'LEFT'];
/** Бронь держит стол 1,5 часа: на это время другую бронь на стол принять нельзя. */
const HOLD_MIN = 90;

interface HallTable {
  number: number;
  active: boolean;
  status: string;
  name: string;
  seatsMin: number | null;
  seatsMax: number | null;
  image: string;
}

const HALL_LABEL = { FREE: 'Свободен', PREPARING: 'Готовится', BUSY: 'Занят', RESERVED: 'Забронирован' } as const;
type HallStatus = keyof typeof HALL_LABEL;
const HALL_STYLE = {
  FREE: 'border-green-600/50 bg-green-500/15 text-green-800',
  PREPARING: 'border-amber-500/60 bg-amber-400/20 text-amber-800',
  BUSY: 'border-red-600/60 bg-red-500/15 text-red-800',
  RESERVED: 'border-sky-500/60 bg-sky-400/20 text-sky-800',
} as const;

const STATUS: Record<Status, string> = {
  NEW: 'Новая',
  CONFIRMED: 'Подтверждена',
  ARRIVED: 'Гости пришли',
  CANCELLED: 'Отменена',
  NO_SHOW: 'Не пришли',
  LEFT: 'Гости ушли',
};
const STATUS_STYLE: Record<Status, string> = {
  NEW: 'bg-amber-500/15 text-amber-700',
  CONFIRMED: 'bg-green-500/15 text-green-700',
  ARRIVED: 'bg-sky-500/15 text-sky-700',
  CANCELLED: 'bg-line text-mute',
  NO_SHOW: 'bg-red-500/15 text-red-700',
  LEFT: 'bg-line text-mute',
};

/** Номер гостя для wa.me: только цифры, для кыргызских номеров добавляем код 996. */
function whatsappDigits(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.startsWith('996')) return d;
  if (d.length === 10 && d.startsWith('0')) return `996${d.slice(1)}`;
  if (d.length === 9) return `996${d}`;
  return d;
}

const MSG = {
  ru: {
    locale: 'ru-RU',
    hello: (n: string) => `Здравствуйте, ${n}!`,
    confirmed: (r: string) => `Ваша бронь в ресторане «${r}» подтверждена.`,
    cancelled: (r: string) => `К сожалению, мы вынуждены отменить вашу бронь в ресторане «${r}». Позвоните нам, подберём другое время.`,
    noShow: (r: string) => `Мы ждали вас в ресторане «${r}», но вы не пришли. Будем рады видеть вас в другой раз.`,
    when: 'Когда', guests: 'Гостей', tables: 'Столы', preorder: 'Предзаказ', address: 'Адрес', phone: 'Телефон', bye: 'Ждём вас!',
  },
  ky: {
    locale: 'ru-RU',
    hello: (n: string) => `Саламатсызбы, ${n}!`,
    confirmed: (r: string) => `«${r}» ресторанындагы броньңуз ырасталды.`,
    cancelled: (r: string) => `Кечиресиз, «${r}» ресторанындагы броньңузду жокко чыгарууга аргасызбыз. Бизге чалыңыз, башка убакыт тандайбыз.`,
    noShow: (r: string) => `Биз сизди «${r}» ресторанында күттүк, бирок келген жоксуз. Башка жолу күтөбүз.`,
    when: 'Качан', guests: 'Коноктор', tables: 'Столдор', preorder: 'Алдын ала заказ', address: 'Дарек', phone: 'Телефон', bye: 'Күтөбүз!',
  },
  en: {
    locale: 'en-GB',
    hello: (n: string) => `Hello, ${n}!`,
    confirmed: (r: string) => `Your reservation at ${r} is confirmed.`,
    cancelled: (r: string) => `Unfortunately we have to cancel your reservation at ${r}. Please call us and we will find another time.`,
    noShow: (r: string) => `We were expecting you at ${r}, but you did not arrive. We hope to see you another time.`,
    when: 'When', guests: 'Guests', tables: 'Tables', preorder: 'Pre-order', address: 'Address', phone: 'Phone', bye: 'See you soon!',
  },
  zh: {
    locale: 'zh-CN',
    hello: (n: string) => `${n}，您好！`,
    confirmed: (r: string) => `您在 ${r} 的预订已确认。`,
    cancelled: (r: string) => `很抱歉，我们需要取消您在 ${r} 的预订。请致电我们，我们会为您安排其他时间。`,
    noShow: (r: string) => `我们在 ${r} 等候您，但您没有到场。期待下次光临。`,
    when: '时间', guests: '人数', tables: '餐桌', preorder: '预点菜品', address: '地址', phone: '电话', bye: '期待您的光临！',
  },
} as const;

/** Сообщение гостю в WhatsApp на языке гостя (язык берётся из брони). */
function messageText(r: Reservation): string {
  const m = MSG[r.lang] ?? MSG.ru;
  const head = m.hello(r.name);
  if (r.status === 'CANCELLED') return [head, m.cancelled(RESTAURANT.name)].join('\n');
  if (r.status === 'NO_SHOW') return [head, m.noShow(RESTAURANT.name)].join('\n');
  const when = new Date(r.start).toLocaleString(m.locale, { day: 'numeric', month: 'long', weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });
  return [
    head,
    m.confirmed(RESTAURANT.name),
    `${m.when}: ${when}`,
    `${m.guests}: ${r.guests}`,
    r.tables.length ? `${m.tables}: ${r.tables.join(', ')}` : '',
    r.preorder?.length ? `${m.preorder}: ${r.preorder.map((i) => `${i.name} × ${i.qty}`).join(', ')} (${r.preorder.reduce((s, i) => s + i.qty * i.price, 0)} с)` : '',
    `${m.address}: ${RESTAURANT.address[r.lang] || RESTAURANT.address.ru}`,
    `${m.phone}: ${RESTAURANT.phone}`,
    m.bye,
  ]
    .filter(Boolean)
    .join('\n');
}

const whatsappLink = (r: Reservation) => `https://wa.me/${whatsappDigits(r.phone)}?text=${encodeURIComponent(messageText(r))}`;

/** Дата «ГГГГ-ММ-ДД» по времени Бишкека. */
const dayKey = (iso: string | number) => new Date(new Date(iso).getTime() + 6 * 3600_000).toISOString().slice(0, 10);
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });
const dayLabel = (key: string) =>
  new Date(`${key}T12:00:00Z`).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

interface BookingForm {
  id: string | null;
  name: string;
  phone: string;
  guests: string;
  day: string;
  time: string;
  tables: number[];
  comment: string;
  lang: Lang;
}

/** Вкладка «Брони»: журнал по дням, ближайшие 14 дней, схема столов, добавление и правка броней, управление столами. */
export default function AdminBookings() {
  const [items, setItems] = useState<Reservation[]>([]);
  const [hall, setHall] = useState<HallTable[]>([]);
  const [showPast, setShowPast] = useState(false);
  const [onlyNew, setOnlyNew] = useState(false);
  const [error, setError] = useState('');
  const [day, setDay] = useState(dayKey(Date.now()));
  const [form, setForm] = useState<BookingForm | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [menuTable, setMenuTable] = useState<number | null>(null);
  const [shift, setShift] = useState<ShiftData | null>(null);
  const [tableForm, setTableForm] = useState({ name: '', seatsMin: '', seatsMax: '', image: '' });
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      apiRequest<ShiftData>('/admin/shift').then(setShift).catch(() => undefined);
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
    // Брони и состояние столов обновляются сами раз в 30 секунд, пока вкладка открыта.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && editing === null && form === null) void load();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [load, editing, form]);

  const act = async (action: () => Promise<unknown>) => {
    setError('');
    try {
      await action();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить действие.');
    }
  };

  const setStatus = (r: Reservation, status: Status, writeGuest = false) =>
    act(async () => {
      // Вкладку WhatsApp открываем сразу по нажатию (иначе её блокирует браузер), затем подставляем сообщение.
      const win = writeGuest ? window.open('', '_blank') : null;
      try {
        await apiRequest(`/admin/reservations/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      } catch (e) {
        win?.close();
        throw e;
      }
      if (win) win.location.href = whatsappLink({ ...r, status });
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

  /* ───────── Форма «Добавить / Изменить бронь» ───────── */

  const openForm = (r?: Reservation) =>
    setForm(
      r
        ? { id: r.id, name: r.name, phone: r.phone, guests: String(r.guests), day: dayKey(r.start), time: timeOf(r.start), tables: r.tables, comment: r.comment, lang: r.lang ?? 'ru' }
        : { id: null, name: '', phone: '', guests: '2', day, time: '19:00', tables: [], comment: '', lang: 'ru' },
    );

  const submitForm = async (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    setFormBusy(true);
    setError('');
    try {
      const body = {
        name: form.name,
        phone: form.phone,
        guests: Number(form.guests),
        comment: form.comment,
        lang: form.lang,
        start: `${form.day}T${form.time}:00+06:00`,
        tables: form.tables,
      };
      await apiRequest(form.id ? `/admin/reservations/${form.id}` : '/admin/reservations', { method: form.id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      setDay(form.day);
      setForm(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить бронь.');
    } finally {
      setFormBusy(false);
    }
  };

  /* ───────── Столы ───────── */

  const saveTable = (event: FormEvent) => {
    event.preventDefault();
    if (editing === null) return;
    const min = tableForm.seatsMin ? Number(tableForm.seatsMin) : null;
    const max = tableForm.seatsMax ? Number(tableForm.seatsMax) : null;
    if (min && max && min > max) return setError('«Мест от» не может быть больше «до».');
    void act(async () => {
      await apiRequest(`/admin/tables/${editing}`, {
        method: 'PUT',
        body: JSON.stringify({ name: tableForm.name, seatsMin: min, seatsMax: max, imageUrl: tableForm.image || null }),
      });
      setEditing(null);
    });
  };

  const removeTable = (number: number) => {
    if (!window.confirm(`Удалить стол ${number}? Если по нему уже были заказы, он будет только отключён.`)) return;
    void act(async () => {
      const r = await apiRequest<{ disabled: boolean }>(`/admin/tables/${number}`, { method: 'DELETE' });
      setEditing(null);
      if (r.disabled) setError(`Стол ${number} отключён (по нему есть история заказов) — гости и официанты его больше не видят.`);
    });
  };

  const toggleTable = (t: HallTable) =>
    act(async () => {
      await apiRequest(`/admin/tables/${t.number}`, {
        method: 'PUT',
        body: JSON.stringify({ name: t.name, seatsMin: t.seatsMin, seatsMax: t.seatsMax, imageUrl: t.image || null, active: !t.active }),
      });
    });

  const openSettings = (t: HallTable) => {
    setMenuTable(null);
    setEditing(t.number);
    setTableForm({ name: t.name, seatsMin: t.seatsMin?.toString() ?? '', seatsMax: t.seatsMax?.toString() ?? '', image: t.image});
    window.setTimeout(() => document.getElementById('table-editor')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  const endShift = () => {
    if (!window.confirm('Закончить смену? Все столы станут свободными, счётчики посадок (1.1, 1.2…) обнулятся. Итоги смены сохранятся в истории.')) return;
    void act(async () => {
      const r = await apiRequest<{ summary: { visits: number; orders: number; revenue: number } }>('/admin/shift/end', { method: 'POST' });
      setMenuTable(null);
      setError(`Смена окончена: посадок ${r.summary.visits}, заказов ${r.summary.orders}, выручка ${r.summary.revenue.toLocaleString('ru-RU')} с.`);
    });
  };

  const addTable = () => void act(() => apiRequest('/admin/tables', { method: 'POST', body: JSON.stringify({}) }));

  const setHallStatus = (number: number, status: HallStatus) => {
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
      setTableForm((cur) => ({ ...cur, image: result.url }));
    } catch {
      setError('Не удалось загрузить фото. Выберите JPEG, PNG или WebP.');
    } finally {
      setPhotoBusy(false);
    }
  };

  /* ───────── Расчёты для экрана ───────── */

  const activeTables = hall.filter((t) => t.active);
  const newCount = items.filter((r) => r.status === 'NEW').length;
  const today = dayKey(Date.now());

  // Ближайшие 14 дней: сколько броней в каждый день (без отменённых).
  const strip = useMemo(() => {
    const days: { key: string; total: number; fresh: number }[] = [];
    for (let i = 0; i < 14; i += 1) {
      const key = dayKey(Date.now() + i * 24 * 3600_000);
      const list = items.filter((r) => dayKey(r.start) === key && !FREEING.includes(r.status));
      days.push({ key, total: list.length, fresh: list.filter((r) => r.status === 'NEW').length });
    }
    return days;
  }, [items]);

  const dayItems = items
    .filter((r) => dayKey(r.start) === day && (!onlyNew || r.status === 'NEW'))
    .sort((a, b) => a.start.localeCompare(b.start));
  const newList = items.filter((r) => r.status === 'NEW').sort((a, b) => a.start.localeCompare(b.start));

  const counts = { FREE: 0, PREPARING: 0, BUSY: 0, RESERVED: 0 };
  for (const t of activeTables) counts[(t.status in counts ? t.status : 'FREE') as keyof typeof counts] += 1;
  const editingTable = hall.find((t) => t.number === editing);
  const nowMs = Date.now();
  const reservedNow = new Set(
    items
      .filter((r) => !FREEING.includes(r.status) && new Date(r.start).getTime() <= nowMs && nowMs < new Date(r.start).getTime() + (r.durationMin ?? HOLD_MIN) * 60_000)
      .flatMap((r) => r.tables),
  );

  // Столы, занятые другими бронями на выбранные в форме дату и время (учитывается 1,5 часа удержания с обеих сторон).
  const formBusy_ = new Map<number, Reservation>();
  if (form) {
    const start = new Date(`${form.day}T${form.time}:00+06:00`).getTime();
    if (!Number.isNaN(start)) {
      for (const r of items) {
        if (r.id === form.id || FREEING.includes(r.status)) continue;
        const rs = new Date(r.start).getTime();
        if (rs < start + HOLD_MIN * 60_000 && rs + (r.durationMin ?? HOLD_MIN) * 60_000 > start) for (const n of r.tables) formBusy_.set(n, r);
      }
    }
  }

  const card = (r: Reservation) => (
    <li key={r.id} className={`rounded-2xl border bg-bg p-4 ${r.status === 'NEW' ? 'border-amber-500/60' : 'border-line'} ${FREEING.includes(r.status) ? 'opacity-70' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-bold">
            {timeOf(r.start)} · {dayLabel(dayKey(r.start))} · {r.guests} гост.
          </p>
          <p className="text-sm">
            {r.name} · <a className="font-semibold text-brand underline" href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}>{r.phone}</a>
            <span className="ml-2 rounded bg-line px-1.5 text-[11px] font-bold uppercase text-mute">{r.lang}</span>
          </p>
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
        {r.status === 'NEW' && (
          <button type="button" className="btn-primary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void setStatus(r, 'CONFIRMED', true)}>
            <Check size={16} /> Подтвердить и написать
          </button>
        )}
        {(r.status === 'NEW' || r.status === 'CONFIRMED') && (
          <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void setStatus(r, 'ARRIVED')}>
            <DoorOpen size={16} /> Гости пришли
          </button>
        )}
        {r.status === 'ARRIVED' && (
          <button type="button" className="btn-primary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void setStatus(r, 'LEFT')}>
            <LogOut size={16} /> Гости ушли
          </button>
        )}
        {(r.status === 'NEW' || r.status === 'CONFIRMED') && (
          <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void setStatus(r, 'NO_SHOW')}>
            <UserX size={16} /> Не пришли
          </button>
        )}
        {(r.status === 'NEW' || r.status === 'CONFIRMED') && (
          <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => void setStatus(r, 'CANCELLED')}>
            <X size={16} /> Отменить
          </button>
        )}
        {(FREEING.includes(r.status) || r.status === 'ARRIVED') && (
          <button
            type="button"
            className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm"
            onClick={() => void setStatus(r, r.status === 'LEFT' ? 'ARRIVED' : r.status === 'ARRIVED' ? 'CONFIRMED' : 'NEW')}
          >
            <RotateCcw size={16} /> Вернуть
          </button>
        )}
        <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => openForm(r)}>
          <Pencil size={16} /> Изменить
        </button>
        <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" onClick={() => assign(r)}>
          <Users size={16} /> Столы
        </button>
        <a className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" href={whatsappLink(r)} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={16} /> Написать
        </a>
        <a className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" href={`tel:${r.phone.replace(/[^\d+]/g, '')}`}>
          <Phone size={16} /> Позвонить
        </a>
        <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 !text-sm" aria-label="Удалить бронь" onClick={() => remove(r)}>
          <Trash2 size={16} />
        </button>
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 font-semibold text-brand">{error}</p>}

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl">Брони</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyNew((v) => !v)}
              aria-pressed={onlyNew}
              className={`min-h-10 rounded-xl border-2 px-3 text-sm font-bold ${onlyNew ? 'border-amber-500 bg-amber-500/20' : 'border-line bg-bg'}`}
            >
              Новые заявки{newCount > 0 && <span className="ml-1.5 rounded-full bg-amber-500 px-2 py-0.5 text-xs text-white">{newCount}</span>}
            </button>
            <button type="button" className="btn-primary !min-h-10 !rounded-xl !px-3 text-sm" onClick={() => openForm()}>
              <Plus size={16} /> Добавить бронь
            </button>
          </div>
        </div>

        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="tablist" aria-label="Ближайшие 14 дней">
          {strip.map((d) => (
            <button
              key={d.key}
              type="button"
              role="tab"
              aria-selected={day === d.key}
              onClick={() => setDay(d.key)}
              className={`relative flex min-w-[64px] shrink-0 flex-col items-center rounded-2xl border px-2 py-2 text-center ${day === d.key ? 'border-brand bg-brand text-white' : 'border-line bg-bg'}`}
            >
              <span className="text-[11px] font-bold uppercase opacity-80">{d.key === today ? 'Сегодня' : dayLabel(d.key).split(',')[0]}</span>
              <span className="text-lg font-extrabold leading-tight">{Number(d.key.slice(8))}</span>
              <span className="text-[11px] font-semibold">{d.total ? `${d.total} бр.` : '—'}</span>
              {d.fresh > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[11px] font-extrabold text-white">{d.fresh}</span>}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">{day === today ? 'Сегодня' : dayLabel(day)} · {dayItems.length}</h3>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} />
            Показать прошедшие (30 дней)
          </label>
        </div>
        {dayItems.length === 0 && <p className="mt-3 text-sm text-mute">{onlyNew ? 'Новых заявок на этот день нет.' : 'На этот день броней нет.'}</p>}
        <ul className="mt-3 space-y-3">{dayItems.map(card)}</ul>

        {newList.length > 0 && !onlyNew && (
          <div className="mt-5 border-t border-line pt-4">
            <h3 className="mb-2 font-bold">Новые заявки · {newList.length}</h3>
            <ul className="space-y-1.5 text-sm">
              {newList.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setDay(dayKey(r.start))} className="w-full rounded-xl bg-bg px-3 py-2 text-left hover:bg-line">
                    <span className="font-bold">{dayLabel(dayKey(r.start))}, {timeOf(r.start)}</span> · {r.name} · {r.guests} гост.
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {form && (
        <section className="rounded-3xl border-2 border-brand bg-surface p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-xl">{form.id ? 'Изменить бронь' : 'Добавить бронь'}</h2>
            <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => setForm(null)}>
              <X size={18} />
            </button>
          </div>
          <form onSubmit={submitForm} className="grid gap-3 sm:grid-cols-2">
            <label className="admin-label">
              Имя гостя
              <input required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="admin-input" />
            </label>
            <label className="admin-label">
              Телефон
              <input required inputMode="tel" maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[^0-9+()\-\s]/g, '') })} className="admin-input" />
            </label>
            <label className="admin-label">
              Дата
              <input required type="date" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} className="admin-input" />
            </label>
            <label className="admin-label">
              Время
              <input required type="time" step={1800} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className="admin-input" />
            </label>
            <label className="admin-label">
              Гостей
              <input required type="number" min="1" max="60" value={form.guests} onChange={(e) => setForm({ ...form, guests: e.target.value })} className="admin-input" />
            </label>
            <label className="admin-label">
              Язык гостя (для WhatsApp)
              <select value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value as Lang })} className="admin-input">
                <option value="ru">Русский</option>
                <option value="ky">Кыргызча</option>
                <option value="en">English</option>
                <option value="zh">中文</option>
              </select>
            </label>
            <div className="sm:col-span-2">
              <p className="mb-1 text-sm font-bold">Столы {form.tables.length > 0 && `· выбрано: ${form.tables.join(', ')}`}</p>
              <p className="mb-2 text-xs text-mute">
                Бронь держит стол {HOLD_MIN / 60} ч: если стол забронирован с 15:00, то с 13:30 до 16:30 другую бронь на него поставить нельзя. Красные столы заняты на выбранное время.
              </p>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-8 md:grid-cols-10">
                {activeTables.map((t) => {
                  const on = form.tables.includes(t.number);
                  const other = formBusy_.get(t.number);
                  return (
                    <button
                      key={t.number}
                      type="button"
                      disabled={!!other && !on}
                      aria-pressed={on}
                      title={other ? `Занят: ${other.name}, ${timeOf(other.start)}` : 'Свободен'}
                      onClick={() => setForm({ ...form, tables: on ? form.tables.filter((n) => n !== t.number) : [...form.tables, t.number].sort((a, b) => a - b) })}
                      className={`flex min-h-12 flex-col items-center justify-center rounded-xl border-2 px-0.5 text-sm font-extrabold ${
                        on ? 'border-brand bg-brand text-white' : other ? 'border-red-600/50 bg-red-500/15 text-red-800 opacity-80' : 'border-green-600/50 bg-green-500/10 text-green-800'
                      }`}
                    >
                      {t.number}
                      <span className="max-w-full truncate text-[9px] font-bold leading-none">{other ? other.name : 'свободен'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="admin-label sm:col-span-2">
              Комментарий
              <input maxLength={500} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} className="admin-input" />
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <button type="submit" disabled={formBusy} className="btn-primary flex-1">
                {formBusy ? 'Сохраняем…' : 'Сохранить бронь'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setForm(null)}>
                Отмена
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl">Смена</h2>
            {shift && (
              <p className="mt-1 text-sm text-mute">
                Началась {new Date(shift.shift.startedAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' })} · посадок: <b>{shift.shift.visits}</b>
              </p>
            )}
          </div>
          <button type="button" className="btn-primary !min-h-11 !rounded-xl !px-4 text-sm" onClick={endShift}>
            <Flag size={17} /> Смена окончена
          </button>
        </div>
        <p className="mt-2 text-xs text-mute">
          Каждый раз, когда стол становится «Занят», засчитывается посадка: стол 1.1, 1.2, 1.3 — первая, вторая и третья за смену. Нажмите на стол в «Зале», чтобы увидеть время посадок.
        </p>
        {shift && shift.history.length > 0 && (
          <div className="mt-4 border-t border-line pt-3">
            <p className="mb-2 text-sm font-bold">Прошлые смены</p>
            <ul className="space-y-1.5 text-sm">
              {shift.history.map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-bg px-3 py-2">
                  <span className="font-semibold">
                    {new Date(h.startedAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' })} – {timeOf(h.endedAt)}
                  </span>
                  <span className="tabular-nums text-mute">
                    посадок {h.summary?.visits ?? 0} · заказов {h.summary?.orders ?? 0} · {(h.summary?.revenue ?? 0).toLocaleString('ru-RU')} с
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl">Зал · {activeTables.length} столов</h2>
          <button type="button" className="btn-secondary !min-h-10 !rounded-xl !px-3 text-sm" onClick={addTable}>
            <Plus size={16} /> Добавить стол
          </button>
        </div>
        <p className="mt-2 text-sm font-bold">
          <span className="text-green-700">Свободно: {counts.FREE}</span> / <span className="text-amber-700">Готовится: {counts.PREPARING}</span> /{' '}
          <span className="text-red-700">Занято: {counts.BUSY}</span> / <span className="text-sky-700">Забронировано: {counts.RESERVED}</span>
        </p>
        <p className="mt-1 text-sm text-mute">Нажмите на стол — появится меню: сразу выберите состояние (свободен, готовится, занят, забронирован) или откройте настройки стола.</p>
        <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
          {hall.map((t) => {
            const st = (t.status in HALL_LABEL ? t.status : 'FREE') as keyof typeof HALL_LABEL;
            return (
              <li key={t.number}>
                <button
                  type="button"
                  onClick={() => setMenuTable(t.number)}
                  className={`relative flex min-h-[92px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border-2 px-1 py-2 text-center transition active:scale-95 ${HALL_STYLE[st]} ${editing === t.number ? 'ring-2 ring-ink/50' : ''} ${t.active ? '' : 'opacity-40'}`}
                >
                  {t.image && <img src={t.image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
                  <span className="relative text-xl font-extrabold leading-none">{t.name || t.number}</span>
                  <span className="relative mt-1 text-xs font-bold">{t.active ? HALL_LABEL[st] : 'Выключен'}</span>
                  {reservedNow.has(t.number) && <span className="relative mt-0.5 rounded-full bg-ink/80 px-2 text-[10px] font-bold text-bg">бронь сейчас</span>}
                  {(shift?.tables[t.number]?.count ?? 0) > 0 && (
                    <span className="relative mt-0.5 rounded-full bg-bg/80 px-2 text-[10px] font-bold text-ink">сидели: {shift?.tables[t.number]?.count}</span>
                  )}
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
          <form id="table-editor" onSubmit={saveTable} className="mt-4 space-y-4 rounded-2xl border border-line bg-bg p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-lg font-extrabold">Стол {editingTable.number}</p>
              <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => setEditing(null)}>
                <X size={18} />
              </button>
            </div>
            <div>
              <p className="mb-2 text-sm font-bold">Состояние</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(['FREE', 'PREPARING', 'BUSY', 'RESERVED'] as const).map((st) => (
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
                <input value={tableForm.name} maxLength={60} onChange={(e) => setTableForm({ ...tableForm, name: e.target.value })} className="admin-input" />
              </label>
              <label className="admin-label">
                Мест от
                <input type="number" min="1" value={tableForm.seatsMin} onChange={(e) => setTableForm({ ...tableForm, seatsMin: e.target.value })} className="admin-input" />
              </label>
              <label className="admin-label">
                Мест до
                <input type="number" min="1" value={tableForm.seatsMax} onChange={(e) => setTableForm({ ...tableForm, seatsMax: e.target.value })} className="admin-input" />
              </label>
            </div>
            <div>
              <p className="mb-2 text-sm font-bold">Фото стола</p>
              <div className="flex flex-wrap items-center gap-3">
                {tableForm.image && <img src={tableForm.image} alt="Фото стола" className="h-32 max-w-full rounded-2xl border border-line object-cover" />}
                <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => void pickPhoto(e)} />
                <button type="button" disabled={photoBusy} className="btn-secondary min-h-12" onClick={() => photoInput.current?.click()}>
                  <ImagePlus size={18} /> {photoBusy ? 'Загрузка…' : tableForm.image ? 'Заменить фото' : 'Добавить фото'}
                </button>
                {tableForm.image && (
                  <button type="button" className="btn-secondary min-h-12" onClick={() => setTableForm({ ...tableForm, image: '' })}>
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
              <button type="button" className="btn-secondary" onClick={() => void toggleTable(editingTable)}>
                {editingTable.active ? 'Отключить' : 'Включить'}
              </button>
              <button type="button" className="btn-secondary text-brand" onClick={() => removeTable(editingTable.number)}>
                <Trash2 size={17} /> Удалить стол
              </button>
              <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
                Закрыть
              </button>
            </div>
          </form>
        )}
      </section>

      {menuTable !== null && (() => {
        const t = hall.find((x) => x.number === menuTable);
        if (!t) return null;
        const st = (t.status in HALL_LABEL ? t.status : 'FREE') as HallStatus;
        const booked = items.filter((r) => !FREEING.includes(r.status) && r.tables.includes(t.number) && new Date(r.start).getTime() + (r.durationMin ?? HOLD_MIN) * 60_000 > nowMs).sort((a, b) => a.start.localeCompare(b.start));
        return (
          <div className="fixed inset-0 z-[1100] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Стол ${t.number}`}>
            <div className="fade-in absolute inset-0 bg-black/50" onClick={() => setMenuTable(null)} />
            <div className="sheet-up relative w-full max-w-sm rounded-t-3xl bg-bg p-5 shadow-2xl sm:rounded-3xl">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xl font-extrabold">Стол {t.name || t.number}</p>
                  <p className="text-sm text-mute">Сейчас: {t.active ? HALL_LABEL[st] : 'выключен'}</p>
                </div>
                <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => setMenuTable(null)}>
                  <X size={18} />
                </button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {(['FREE', 'PREPARING', 'BUSY', 'RESERVED'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setHallStatus(t.number, s);
                      setMenuTable(null);
                    }}
                    className={`flex min-h-14 items-center justify-center gap-1 rounded-2xl border-2 text-sm font-extrabold ${HALL_STYLE[s]} ${st === s ? 'ring-2 ring-ink/50' : 'opacity-80'}`}
                  >
                    {st === s && <Check size={16} />}
                    {HALL_LABEL[s]}
                  </button>
                ))}
              </div>
              {(shift?.tables[t.number]?.visits.length ?? 0) > 0 && (
                <div className="mt-4 rounded-2xl bg-surface p-3 text-sm">
                  <p className="font-bold">Посадки за смену: {shift?.tables[t.number]?.count}</p>
                  <ul className="mt-1 space-y-0.5">
                    {shift?.tables[t.number]?.visits.map((v) => (
                      <li key={v.label}>
                        <span className="font-extrabold tabular-nums">{v.label}</span> · {timeOf(v.start)}–{v.end ? timeOf(v.end) : 'сейчас'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {booked.length > 0 && (
                <div className="mt-4 rounded-2xl bg-surface p-3 text-sm">
                  <p className="font-bold">Брони этого стола</p>
                  <ul className="mt-1 space-y-0.5">
                    {booked.slice(0, 4).map((r) => (
                      <li key={r.id}>
                        {dayLabel(dayKey(r.start))}, {timeOf(r.start)} · {r.name}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <button type="button" className="btn-secondary mt-4 w-full" onClick={() => openSettings(t)}>
                <Pencil size={17} /> Настройки стола
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
