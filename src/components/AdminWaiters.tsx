import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface Waiter {
  id: string;
  username: string;
  displayName: string;
  active: boolean;
}

const blank = { displayName: '', username: '', password: '', active: true };

/** Вкладка «Официанты»: создать, изменить, отключить и удалить аккаунт. */
export default function AdminWaiters() {
  const [waiters, setWaiters] = useState<Waiter[]>([]);
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setWaiters((await apiRequest<{ waiters: Waiter[] }>('/admin/waiters')).waiters);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить официантов.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
            <div className="flex gap-2">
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
  );
}
