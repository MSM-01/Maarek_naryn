import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Star, User } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useI18n } from '../i18n/useI18n';

interface PublicWaiter {
  id: string;
  name: string;
}

/** «/review»: гость выбирает официанта, ставит от 1 до 5 звёзд и пишет комментарий. Личная ссылка: /review?waiter=ID. */
export default function ReviewPage() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [waiters, setWaiters] = useState<PublicWaiter[] | null>(null);
  const [waiterId, setWaiterId] = useState(params.get('waiter') ?? '');
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    apiRequest<{ waiters: PublicWaiter[] }>('/waiters')
      .then((r) => setWaiters(r.waiters))
      .catch((e) => {
        setWaiters([]);
        setError(e instanceof Error ? e.message : '');
      });
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!waiterId) return setError(t('review.needWaiter'));
    if (rating < 1) return setError(t('review.needRating'));
    setBusy(true);
    try {
      await apiRequest('/reviews', { method: 'POST', body: JSON.stringify({ waiterId, rating, comment }) });
      setDone(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setError(e instanceof Error ? e.message : '');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <section className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-20 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand text-white">
          <Check size={32} />
        </span>
        <h1 className="font-display text-2xl font-bold">{t('review.thanks')}</h1>
        <p className="text-mute">{t('review.thanksText')}</p>
        <Link to="/" className="btn-primary mt-2">
          {t('cart.toMenu')}
        </Link>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setDone(false);
            setRating(0);
            setComment('');
          }}
        >
          {t('review.another')}
        </button>
      </section>
    );
  }

  const shown = hover || rating;

  return (
    <form onSubmit={submit} className="mx-auto max-w-lg space-y-4 px-4 py-6">
      <header className="flex items-start gap-3">
        <span className="mt-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-white">
          <Star size={26} />
        </span>
        <div>
          <h1 className="font-display text-2xl font-bold">{t('review.title')}</h1>
          <p className="text-sm text-mute">{t('review.subtitle')}</p>
        </div>
      </header>

      <section className="menu-card p-4">
        <h2 className="font-display text-lg font-bold">{t('review.who')}</h2>
        {waiters === null ? (
          <p className="mt-3 text-mute">{t('loading')}</p>
        ) : waiters.length === 0 ? (
          <p className="mt-3 text-mute">{t('review.noWaiters')}</p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('review.who')}>
            {waiters.map((w) => (
              <button
                key={w.id}
                type="button"
                role="radio"
                aria-checked={waiterId === w.id}
                onClick={() => setWaiterId(w.id)}
                className={`flex min-h-12 items-center gap-2 rounded-2xl border-[1.5px] px-3 text-left font-bold transition ${
                  waiterId === w.id ? 'border-brand bg-brand text-white' : 'border-copper/40 bg-bg hover:border-brand'
                }`}
              >
                <User size={17} className="shrink-0" />
                <span className="truncate">{w.name}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="menu-card p-4">
        <h2 className="font-display text-lg font-bold">{t('review.rating')}</h2>
        <div className="mt-3 flex justify-between gap-1 px-2" role="radiogroup" aria-label={t('review.rating')} onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={t('review.star', { n })}
              onClick={() => setRating(n)}
              onMouseEnter={() => setHover(n)}
              className="flex h-14 w-14 items-center justify-center transition active:scale-90"
            >
              <Star size={38} strokeWidth={1.6} className={n <= shown ? 'fill-amber-400 text-amber-400' : 'text-copper/40'} />
            </button>
          ))}
        </div>
        <label className="mt-4 block text-sm font-bold">
          {t('review.comment')}
          <textarea
            rows={4}
            maxLength={500}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t('review.commentPh')}
            className="admin-input mt-2 resize-y"
          />
        </label>
      </section>

      {error && (
        <p role="alert" className="rounded-xl bg-brand/10 px-3 py-2 text-sm font-semibold text-brand dark:text-ink">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn-primary w-full">
        {busy ? t('review.sending') : t('review.submit')}
      </button>
    </form>
  );
}
