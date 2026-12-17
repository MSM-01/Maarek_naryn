import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Check, Minus, Phone, Plus } from 'lucide-react';
import PreorderPicker from '../components/PreorderPicker';
import { useMenuStore } from '../store/menu';
import { apiRequest } from '../lib/api';
import { bishkekDay, bookingSlots, bookingStartIso, tableImage, tableLabel, tableSeats } from '../lib/bookingRules';
import { useHall } from '../store/hall';
import { useI18n } from '../i18n/useI18n';
import { resolveDish } from '../lib/dishKey';
import { RESTAURANT } from '../restaurant';

const LOCALES = { ru: 'ru-RU', ky: 'ky-KG', en: 'en-GB', zh: 'zh-CN' } as const;

/** Бронь стола: дата, время, гости, столы, контакты. Занятые столы берутся с сервера. */
export default function BookingPage() {
  const { t, tr, lang, money } = useI18n();
  const products = useMenuStore((s) => s.products);
  const refreshMenu = useMenuStore((s) => s.refresh);
  const [preorder, setPreorder] = useState<Record<string, number>>({});
  const [picking, setPicking] = useState(false);
  const locale = LOCALES[lang];
  const tables = useHall((s) => s.tables);
  const loadHall = useHall((s) => s.load);

  const days = useMemo(() => Array.from({ length: RESTAURANT.booking.daysAhead }, (_, i) => bishkekDay(i)), []);
  const [day, setDay] = useState(days[0]);
  const [time, setTime] = useState('');
  const [guests, setGuests] = useState(2);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState<number[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    void loadHall();
    void refreshMenu();
  }, [loadHall, refreshMenu]);

  const preorderLines = Object.entries(preorder)
    .map(([id, n]) => ({ id, n, ...resolveDish(products, id) }))
    .filter((l) => l.product && l.n > 0);
  const preorderSum = preorderLines.reduce((sum, l) => sum + l.n * l.price, 0);

  const slots = useMemo(() => bookingSlots(day), [day]);

  // Если выбранного времени нет в списке (сменили день) — сбрасываем.
  useEffect(() => {
    if (time && !slots.includes(time)) setTime('');
  }, [slots, time]);

  // Занятые столы на выбранные дату и время.
  useEffect(() => {
    if (!time) {
      setBusy([]);
      return;
    }
    let cancelled = false;
    apiRequest<{ busy: number[] }>(`/reservations/busy?start=${encodeURIComponent(bookingStartIso(day, time))}`)
      .then((data) => {
        if (cancelled) return;
        setBusy(data.busy);
        setSelected((current) => current.filter((n) => !data.busy.includes(n)));
      })
      .catch(() => {
        if (!cancelled) setBusy([]);
      });
    return () => {
      cancelled = true;
    };
  }, [day, time]);

  const dateParts = (iso: string) => {
    const d = new Date(`${iso}T12:00:00+06:00`);
    return {
      weekday: d.toLocaleDateString(locale, { weekday: 'short', timeZone: 'Asia/Bishkek' }),
      day: d.toLocaleDateString(locale, { day: 'numeric', timeZone: 'Asia/Bishkek' }),
      month: d.toLocaleDateString(locale, { month: 'short', timeZone: 'Asia/Bishkek' }),
      full: d.toLocaleDateString(locale, { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'Asia/Bishkek' }),
    };
  };

  const toggleTable = (n: number) => {
    if (busy.includes(n)) return;
    setSelected((current) => (current.includes(n) ? current.filter((x) => x !== n) : [...current, n].sort((a, b) => a - b)));
  };

  const dayLabel = (iso: string, index: number) =>
    index === 0 ? t('booking.today') : index === 1 ? t('booking.tomorrow') : dateParts(iso).weekday;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!time) return setError(t('booking.needTime'));
    if (!name.trim() || phone.replace(/\D/g, '').length < 5) return setError(t('booking.needContacts'));
    setSending(true);
    try {
      await apiRequest('/reservations', {
        method: 'POST',
        body: JSON.stringify({
          name,
          phone,
          guests,
          comment,
          start: bookingStartIso(day, time),
          tables: selected,
          lang,
          items: preorderLines.map((l) => ({ productId: l.id, quantity: l.n })),
        }),
      });
      setDone(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setError(e instanceof Error ? e.message : '');
    } finally {
      setSending(false);
    }
  };

  const phoneDigits = RESTAURANT.phone.replace(/\s/g, '');
  const summaryTables = selected.length ? selected.map((n) => String(n)).join(', ') : '—';
  const whatsappText = [
    `Бронь стола — ${RESTAURANT.name}`,
    `Дата: ${dateParts(day).full}, ${time}`,
    `Гостей: ${guests}`,
    selected.length ? `Столы: ${selected.join(', ')}` : '',
    `Имя: ${name}`,
    `Телефон: ${phone}`,
    comment ? `Пожелания: ${comment}` : '',
    preorderLines.length ? `Предзаказ:\n${preorderLines.map((l) => `• ${l.name.ru} × ${l.n}`).join('\n')}\nСумма: ${preorderSum} с` : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (done) {
    return (
      <section className="px-4 py-10 sm:px-5">
        <div className="menu-card mx-auto max-w-lg p-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand text-white">
            <Check size={30} />
          </span>
          <h1 className="mt-4 font-display text-2xl font-bold">{t('booking.doneTitle')}</h1>
          <p className="mt-2 text-mute">{t('booking.doneText')}</p>
          <p className="mt-4 font-bold text-copper-dark dark:text-copper">
            {dateParts(day).full}, {time} · {guests} · {summaryTables}
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <a
              href={`https://wa.me/${RESTAURANT.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(whatsappText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary"
            >
              {t('booking.whatsapp')}
            </a>
            <a href={`tel:${phoneDigits}`} className="btn-secondary">
              <Phone size={18} /> {t('booking.call')} · {RESTAURANT.phone}
            </a>
            <Link to="/" className="btn-secondary">
              {t('booking.toMenu')}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 px-4 pb-10 pt-5 sm:px-5">
      <header className="flex items-start gap-3">
        <span className="mt-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-white">
          <CalendarCheck size={26} />
        </span>
        <div>
          <h1 className="font-display text-2xl font-bold">{t('booking.title')}</h1>
          <p className="mt-1 text-sm leading-relaxed text-mute">{t('booking.subtitle')}</p>
        </div>
      </header>

      <section className="menu-card p-4">
        <h2 className="font-display text-lg font-bold">{t('booking.date')}</h2>
        <div className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
          {days.map((iso, i) => {
            const p = dateParts(iso);
            const active = iso === day;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setDay(iso)}
                aria-pressed={active}
                className={`flex min-w-[68px] shrink-0 flex-col items-center rounded-2xl border px-2 py-2 transition ${
                  active ? 'border-brand bg-brand text-white shadow-md' : 'border-copper/40 bg-bg/60 text-ink'
                }`}
              >
                <span className="text-[11px] font-bold uppercase">{dayLabel(iso, i)}</span>
                <span className="text-2xl font-extrabold leading-tight">{p.day}</span>
                <span className="text-[11px]">{p.month}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="menu-card p-4">
        <h2 className="font-display text-lg font-bold">{t('booking.time')}</h2>
        {slots.length === 0 ? (
          <p className="mt-3 text-sm text-mute">{t('booking.noSlots')}</p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {slots.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setTime(s)}
                aria-pressed={time === s}
                className={`rounded-xl border px-3.5 py-2 text-sm font-bold tabular-nums transition ${
                  time === s ? 'border-brand bg-brand text-white shadow' : 'border-copper/40 bg-bg/60'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-mute">{t('booking.hold', { h: RESTAURANT.booking.durationMin / 60 })}</p>
      </section>

      <section className="menu-card flex items-center justify-between gap-3 p-4">
        <h2 className="font-display text-lg font-bold">{t('booking.guests')}</h2>
        <div className="flex items-center gap-3">
          <button type="button" aria-label="−" onClick={() => setGuests((g) => Math.max(1, g - 1))} className="icon-btn border border-copper/40">
            <Minus size={18} />
          </button>
          <span className="w-8 text-center text-xl font-extrabold tabular-nums">{guests}</span>
          <button type="button" aria-label="+" onClick={() => setGuests((g) => Math.min(60, g + 1))} className="icon-btn bg-brand text-white hover:bg-brand-dark">
            <Plus size={18} />
          </button>
        </div>
      </section>

      <section className="menu-card p-4">
        <h2 className="font-display text-lg font-bold">{t('booking.tables')}</h2>
        <p className="mt-1 text-sm text-mute">{t('booking.tablesHint')}</p>
        <div className="mt-3 grid grid-cols-5 gap-2">
          {tables.map((n) => {
            const isBusy = busy.includes(n);
            const isOn = selected.includes(n);
            const seats = tableSeats(n);
            return (
              <button
                key={n}
                type="button"
                disabled={isBusy}
                aria-pressed={isOn}
                aria-label={`${tableLabel(n)}${isBusy ? ` — ${t('booking.tableBusy')}` : ''}`}
                onClick={() => toggleTable(n)}
                className={`flex h-14 flex-col items-center justify-center rounded-xl border text-lg font-extrabold transition ${
                  isBusy
                    ? 'cursor-not-allowed border-line bg-line/40 text-mute line-through'
                    : isOn
                      ? 'border-brand bg-brand text-white shadow'
                      : 'border-copper/40 bg-bg/60 hover:border-brand'
                }`}
              >
                {n}
                {seats && !isBusy && <span className="-mt-0.5 text-[9px] font-semibold opacity-70">{seats}</span>}
              </button>
            );
          })}
        </div>
        {selected.some((n) => tableImage(n)) && (
          <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto">
            {selected
              .filter((n) => tableImage(n))
              .map((n) => (
                <figure key={n} className="w-40 shrink-0">
                  <img src={tableImage(n)} alt={tableLabel(n)} loading="lazy" className="h-28 w-40 rounded-2xl border border-line object-cover" />
                  <figcaption className="mt-1 text-xs font-bold">{tableLabel(n)}</figcaption>
                </figure>
              ))}
          </div>
        )}
        <p className="mt-3 text-sm font-semibold text-copper-dark dark:text-copper">
          {!time ? t('booking.tablePickTime') : selected.length === 0 ? t('booking.tableAny') : selected.map(tableLabel).join(', ')}
        </p>
      </section>

      <section className="menu-card p-4">
        <h2 className="font-display text-lg font-bold">{t('booking.preorder')}</h2>
        <p className="mt-1 text-sm text-mute">{t('booking.preorderHint')}</p>
        {preorderLines.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {preorderLines.map((l) => (
              <li key={l.id} className="flex justify-between gap-3">
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {tr(l.name)} × {l.n}
                </span>
                <span className="font-bold tabular-nums">{money(l.price * l.n)}</span>
              </li>
            ))}
            <li className="flex justify-between border-t border-copper/30 pt-2 font-extrabold">
              <span>{t('booking.preorderTotal')}</span>
              <span>{money(preorderSum)}</span>
            </li>
          </ul>
        )}
        <button type="button" onClick={() => setPicking(true)} className="btn-secondary mt-3 w-full">
          {preorderLines.length ? t('booking.editDishes') : t('booking.addDishes')}
        </button>
      </section>

      <section className="menu-card space-y-3 p-4">
        <h2 className="font-display text-lg font-bold">{t('booking.contacts')}</h2>
        <label className="admin-label">
          {t('booking.name')}
          <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="admin-input" />
        </label>
        <label className="admin-label">
          {t('booking.phone')}
          <input required type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} placeholder="+996 ___ ___ ___" className="admin-input" />
        </label>
        <label className="admin-label">
          {t('booking.comment')}
          <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} className="admin-input" />
        </label>
      </section>

      <section className="menu-card p-4">
        <h2 className="font-display text-lg font-bold">{t('booking.summary')}</h2>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-mute">{t('booking.date')}</dt>
          <dd className="font-bold">{dateParts(day).full}</dd>
          <dt className="text-mute">{t('booking.time')}</dt>
          <dd className="font-bold">{time || '—'}</dd>
          <dt className="text-mute">{t('booking.guests')}</dt>
          <dd className="font-bold">{guests}</dd>
          <dt className="text-mute">{t('booking.tables')}</dt>
          <dd className="font-bold">{summaryTables}</dd>
          {preorderLines.length > 0 && (
            <>
              <dt className="text-mute">{t('booking.preorder')}</dt>
              <dd className="font-bold">{money(preorderSum)}</dd>
            </>
          )}
        </dl>
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-brand/10 px-3 py-2 text-sm font-semibold text-brand dark:text-ink">
            {error}
          </p>
        )}
        <button type="submit" disabled={sending} className="btn-primary mt-4 w-full">
          {sending ? t('booking.sending') : t('booking.submit')}
        </button>
        <a href={`tel:${phoneDigits}`} className="btn-secondary mt-3 w-full">
          <Phone size={18} /> {t('booking.call')} · {RESTAURANT.phone}
        </a>
        <p className="mt-3 text-center text-xs text-mute">{t('booking.note')}</p>
      </section>

      <Link to="/" className="block text-center font-bold text-brand underline dark:text-ink">
        {t('booking.toMenu')}
      </Link>
      {picking && <PreorderPicker qty={preorder} onChange={setPreorder} onClose={() => setPicking(false)} />}
    </form>
  );
}
