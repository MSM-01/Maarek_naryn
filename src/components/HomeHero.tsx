import { Link, useLocation } from 'react-router-dom';
import { BookOpen, CalendarCheck, LayoutGrid, List } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { useAppearance } from '../store/appearance';
import { RESTAURANT } from '../restaurant';

/** Приветствие с кнопкой брони; фон — обложка из «Вид» (если загружена). */
export function HomeHero() {
  const { t, lang } = useI18n();
  const cover = useAppearance((s) => s.appearance.coverUrl);
  return (
    <div
      className="hero-banner relative flex items-center justify-between gap-3 overflow-hidden px-5 py-4"
      style={cover ? { backgroundImage: `linear-gradient(rgb(var(--bg) / 0.72), rgb(var(--bg) / 0.72)), url(${cover})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
    >
      <div className="min-w-0">
        <p className="font-display text-xs font-semibold uppercase tracking-wide text-brand dark:text-ink">{t('hero.welcome')}</p>
        <p className="font-display text-xl font-bold uppercase tracking-[0.12em] text-copper">{lang === 'en' || lang === 'zh' ? 'Maarek' : RESTAURANT.name}</p>
      </div>
      <Link to="/booking" className="btn-primary !min-h-11 shrink-0 !rounded-xl !px-3.5 !text-sm">
        <CalendarCheck size={18} />
        {t('hero.book')}
      </Link>
    </div>
  );
}

const VIEWS = [
  { to: '/cards', key: 'view.cards', icon: LayoutGrid },
  { to: '/book', key: 'view.book', icon: BookOpen },
  { to: '/classic', key: 'view.list', icon: List },
] as const;

/** Переключатель вида меню: карточки / книжка / список. */
export function ViewSwitcher() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const homeView = useAppearance((s) => s.appearance.homeView);
  const homePath = homeView === 'cards' ? '/cards' : homeView === 'book' ? '/book' : '/classic';
  const current = pathname === '/' ? homePath : pathname;
  return (
    <nav aria-label={t('view.label')} className="flex gap-1.5 rounded-2xl border border-line bg-surface p-1">
      {VIEWS.map(({ to, key, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          aria-current={current === to ? 'page' : undefined}
          className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-bold transition ${
            current === to ? 'bg-brand text-white shadow' : 'text-mute hover:text-ink'
          }`}
        >
          <Icon size={16} />
          {t(key)}
        </Link>
      ))}
    </nav>
  );
}
