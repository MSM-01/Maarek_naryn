import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useI18n } from '../i18n/useI18n';

/** Общий вход: сначала пробуем администратора, при 401 — официанта. */
export default function LoginPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Уже вошедшего сразу отправляем в нужный раздел.
  useEffect(() => {
    let cancelled = false;
    apiRequest('/admin/session')
      .then(() => !cancelled && navigate('/admin', { replace: true }))
      .catch(() =>
        apiRequest('/waiter/session')
          .then(() => !cancelled && navigate('/staff', { replace: true }))
          .catch(() => undefined),
      );
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body = JSON.stringify({ username: username.trim(), password });
    try {
      try {
        await apiRequest('/admin/login', { method: 'POST', body });
        navigate('/admin', { replace: true });
        return;
      } catch (adminError) {
        if (!(adminError instanceof Error) || adminError.message !== 'Неверный логин или пароль.') throw adminError;
      }
      await apiRequest('/waiter/login', { method: 'POST', body });
      navigate('/staff', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить вход.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="px-4 py-10 sm:px-5">
      <form onSubmit={submit} className="menu-card mx-auto max-w-md p-6">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-white">
          <LockKeyhole size={24} />
        </span>
        <h1 className="mt-4 font-display text-2xl font-bold">{t('login.title')}</h1>
        <p className="mt-1 text-sm text-mute">{t('login.hint')}</p>
        <label className="admin-label mt-5">
          {t('login.username')}
          <input required autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} className="admin-input" />
        </label>
        <label className="admin-label mt-4">
          {t('login.password')}
          <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="admin-input" />
        </label>
        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-brand/10 px-3 py-2 text-sm font-semibold text-brand dark:text-ink">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn-primary mt-5 w-full">
          {busy ? t('login.busy') : t('login.submit')}
        </button>
        <Link to="/" className="mt-4 block text-center font-bold text-brand underline dark:text-ink">
          {t('login.toMenu')}
        </Link>
      </form>
    </section>
  );
}
