import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogIn, Pencil, Plus, RefreshCw, Save, Star, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface Waiter {
  id: string;
  username: string;
  displayName: string;
  active: boolean;
}

interface ReviewsData {
  summary: { waiterId: string; name: string; average: number; count: number }[];
  reviews: { id: string; waiter: string; rating: number; comment: string; createdAt: string }[];
}

function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex" aria-label={`${value} из 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={14} className={n <= value ? 'fill-amber-400 text-amber-400' : 'text-line'} />
      ))}
    </span>
  );
}

const blank = { displayName: '', username: '', password: '', active: true };

/** Вкладка «Официанты»: создать, изменить, отключить и удалить аккаунт. */
export default function AdminWaiters() {
  const navigate = useNavigate();
  const [waiters, setWaiters] = useState<Waiter[]>([]);
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reviews, setReviews] = useState<ReviewsData | null>(null);

  const load = useCallback(async () => {
    try {
      setWaiters((await apiRequest<{ waiters: Waiter[] }>('/admin/waiters')).waiters);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить официантов.');
    }
  }, []);

  const loadReviews = useCallback(async () => {
    try {
      setReviews(await apiRequest<ReviewsData>('/admin/reviews'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить отзывы.');
    }
  }, []);

  const removeReview = async (id: string) => {
    if (!window.confirm('Удалить этот отзыв?')) return;
    try {
      await apiRequest<void>(`/admin/reviews/${id}`, { method: 'DELETE' });
      await loadReviews();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось удалить отзыв.');
    }
  };

  useEffect(() => {
    void load();
    void loadReviews();
  }, [load, loadReviews]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/admin/waiters${editingId ? `/${editingId}` : ''}`, {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      setNotice(editingId ? 'Аккаунт обновлён.' : 'Аккаунт создан.');
      setForm(blank);
      setEditingId(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить.');
    } finally {
      setBusy(false);
    }
  };

  // Вход под официантом: администратор видит страницу так, как её видит официант.
  const impersonate = async (waiter: Waiter) => {
    setError('');
    try {
      await apiRequest(`/admin/waiters/${waiter.id}/impersonate`, { method: 'POST' });
      navigate('/staff');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось войти под официантом.');
    }
  };

  const remove = async (waiter: Waiter) => {
    if (!window.confirm(`Удалить аккаунт «${waiter.displayName}»? Его заказы останутся.`)) return;
    setError('');
    try {
      await apiRequest<void>(`/admin/waiters/${waiter.id}`, { method: 'DELETE' });
      if (editingId === waiter.id) {
        setEditingId(null);
        setForm(blank);
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось удалить.');
    }
  };

  return (
    <div className="space-y-6">
    <section className="space-y-5 rounded-3xl border border-line bg-surface p-4 sm:p-6">
      <div>
        <h2 className="font-display text-xl">Официанты</h2>
        <p className="mt-1 text-sm text-mute">
          Официанты входят на странице <Link to="/login" className="font-bold text-brand underline">/login</Link> и работают в разделе{' '}
          <Link to="/staff" className="font-bold text-brand underline">/staff</Link>: столы, приём заказов.
        </p>
      </div>

      {error && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 font-semibold text-brand">{error}</p>}
      {notice && <p role="status" className="rounded-2xl bg-green-500/10 px-4 py-3 font-semibold text-green-700">{notice}</p>}

      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="admin-label">
          Имя
          <input required maxLength={80} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className="admin-input" />
        </label>
        <label className="admin-label">
          Логин
          <input
            required
            minLength={3}
            maxLength={40}
            autoCapitalize="none"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') })}
            className="admin-input"
          />
        </label>
        <label className="admin-label">
          {editingId ? 'Новый пароль (пусто — не менять)' : 'Пароль'}
          <input
            required={!editingId}
            type="password"
            minLength={editingId ? undefined : 6}
            autoComplete="new-password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            className="admin-input"
          />
        </label>
        <label className="flex min-h-12 items-center gap-2 self-end text-sm font-semibold">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          Аккаунт работает
        </label>
        <div className="flex gap-2 sm:col-span-2">
          <button type="submit" disabled={busy} className="btn-primary flex-1">
            {editingId ? <Save size={18} /> : <Plus size={18} />}
            {editingId ? 'Сохранить' : 'Создать аккаунт'}
          </button>
          {editingId && (
            <button type="button" className="btn-secondary" aria-label="Отменить" onClick={() => { setEditingId(null); setForm(blank); }}>
              <X size={18} />
            </button>
          )}
        </div>
      </form>

      <ul className="space-y-2">
        {waiters.length === 0 && <li className="text-sm text-mute">Аккаунтов пока нет.</li>}
        {waiters.map((w) => (
          <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-bg px-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-bold">{w.displayName}</p>
              <p className="text-sm text-mute">
                {w.username} · {w.active ? 'работает' : 'отключён'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!w.active} className="btn-secondary !min-h-10 !px-3 disabled:opacity-40" onClick={() => void impersonate(w)}>
                <LogIn size={16} /> Войти как
              </button>
              <button type="button" className="btn-secondary !min-h-10 !px-3" onClick={() => { setEditingId(w.id); setForm({ displayName: w.displayName, username: w.username, password: '', active: w.active }); }}>
                <Pencil size={16} /> Изменить
              </button>
              <button type="button" className="btn-secondary !min-h-10 !px-3" aria-label={`Удалить ${w.displayName}`} onClick={() => void remove(w)}>
                <Trash2 size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>

    <section className="space-y-4 rounded-3xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl"><Star size={20} className="text-brand" /> Отзывы гостей</h2>
          <p className="mt-1 text-sm text-mute">
            Гости оценивают официантов на странице <Link to="/review" className="font-bold text-brand underline">/review</Link> (пункт «Оценить официанта» в меню сайта).
            Личная ссылка для бейджа: <code>/review?waiter=…</code>
          </p>
        </div>
        <button type="button" className="icon-btn" aria-label="Обновить" onClick={() => void loadReviews()}>
          <RefreshCw size={18} />
        </button>
      </div>
      {reviews && reviews.reviews.length === 0 && <p className="text-sm text-mute">Отзывов пока нет.</p>}
      {reviews && reviews.summary.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {reviews.summary.map((w) => (
            <li key={w.waiterId} className="flex items-center justify-between gap-3 rounded-2xl bg-bg px-4 py-3">
              <span className="truncate font-bold">{w.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 font-extrabold tabular-nums">
                <Star size={16} className="fill-amber-400 text-amber-400" /> {w.average.toFixed(1)} <span className="font-medium text-mute">({w.count})</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {reviews && reviews.reviews.length > 0 && (
        <ul className="space-y-2">
          {reviews.reviews.map((r) => (
            <li key={r.id} className="rounded-2xl border border-line bg-bg px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{r.waiter}</p>
                <div className="flex items-center gap-2">
                  <Stars value={r.rating} />
                  <button type="button" className="icon-btn !h-9 !w-9 text-brand" aria-label="Удалить отзыв" onClick={() => void removeReview(r.id)}>
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              {r.comment && <p className="mt-1 text-sm">«{r.comment}»</p>}
              <p className="mt-1 text-xs text-mute">{new Date(r.createdAt).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' })}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
    </div>
  );
}
