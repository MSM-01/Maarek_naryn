import { groupProducts } from '../lib/groupProducts';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Search, SearchX, X } from 'lucide-react';
import CategoryTabs from '../components/CategoryTabs';
import ProductCard from '../components/ProductCard';
import ProductDetails from '../components/ProductDetails';
import CartBar from '../components/CartBar';
import type { Product } from '../data/menu';
import { useI18n } from '../i18n/useI18n';
import { scrollToId } from '../lib/scroll';
import { useMenuStore } from '../store/menu';
import { RESTAURANT } from '../restaurant';

/** Высота липких шапки (64px) и ленты категорий (~62px). */
const STICKY_OFFSET = 132;

const GRID = 'grid grid-cols-2 gap-x-3.5 gap-y-6 pt-1 md:grid-cols-3';

export default function MenuPage() {
  const { t, tr, lang } = useI18n();
  const categories = useMenuStore((s) => s.categories);
  const products = useMenuStore((s) => s.products);
  const menuError = useMenuStore((s) => s.error);
  const refreshMenu = useMenuStore((s) => s.refresh);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);

  const searching = query.trim().length > 0;

  useEffect(() => {
    void refreshMenu();
  }, [refreshMenu]);

  useEffect(() => {
    if (categories.length && !categories.some((category) => category.id === active)) {
      setActive(categories[0].id);
    }
  }, [active, categories]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return groupProducts(products).filter((p) =>
      [
        p.name.ru,
        p.name.ky,
        p.name.en,
        p.name.zh,
        p.baseName?.ru,
        p.description.ru,
        p.description.ky,
        p.description.en,
        p.description.zh,
      ].some((s) => (s ?? '').toLowerCase().includes(q)),
    );
  }, [products, query]);

  // Подсветка категории при прокрутке страницы.
  useEffect(() => {
    if (searching) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = categories[0]?.id ?? '';
      for (const c of categories) {
        const el = document.getElementById(`cat-${c.id}`);
        if (el && el.getBoundingClientRect().top <= STICKY_OFFSET + 8) current = c.id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [categories, searching]);

  const selectCategory = (id: string) => {
    setActive(id);
    scrollToId(`cat-${id}`, STICKY_OFFSET);
  };

  const closeDetails = () => setSelected(null);

  return (
    <div>
      {menuError && (
        <div role="status" className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand/30 bg-brand/5 px-4 py-3 text-sm text-ink sm:mx-5">
          <span>
            {t('menu.connectionWarning')} {menuError}
          </span>
          <button type="button" onClick={() => void refreshMenu()} className="font-bold text-brand">
            {t('menu.retry')}
          </button>
        </div>
      )}
      <div className="px-4 pt-4 sm:px-5">
        <div className="hero-banner flex items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0">
            <p className="font-display text-xs font-semibold uppercase tracking-wide text-brand dark:text-ink">{t('hero.welcome')}</p>
            <p className="font-display text-xl font-bold uppercase tracking-[0.12em] text-copper">{lang === 'en' || lang === 'zh' ? 'Maarek' : RESTAURANT.name}</p>
          </div>
          <Link to="/booking" className="btn-primary !min-h-11 shrink-0 !rounded-xl !px-3.5 !text-sm">
            <CalendarCheck size={18} />
            {t('hero.book')}
          </Link>
        </div>
      </div>
      <div className="px-4 pb-1 pt-4 sm:px-5">
        <label className="relative block">
          <span className="sr-only">{t('search.placeholder')}</span>
          <Search size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search.placeholder')}
            className="h-12 w-full rounded-2xl border-[1.5px] border-copper/60 bg-surface pl-12 pr-12 text-base font-medium text-ink outline-none ring-brand/40 transition placeholder:text-mute focus:ring-2 [&::-webkit-search-cancel-button]:hidden"
          />
          {searching && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('search.clear')}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-mute hover:bg-line"
            >
              <X size={18} />
            </button>
          )}
        </label>
      </div>

      {!searching && <CategoryTabs categories={categories.filter((c) => products.some((p) => p.category === c.id))} active={active} onSelect={selectCategory} />}

      <div className="px-4 pb-4 sm:px-5">
        {searching ? (
          results.length > 0 ? (
            <div className={`${GRID} pt-5`}>
              {results.map((p) => (
                <ProductCard key={p.id} product={p} onOpen={setSelected} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 py-20 text-center">
              <SearchX size={44} className="text-mute" />
              <p className="text-lg font-bold">{t('search.empty')}</p>
              <p className="text-mute">{t('search.emptyHint')}</p>
            </div>
          )
        ) : (
          categories.map((c) => {
            const items = groupProducts(products.filter((p) => p.category === c.id));
            if (items.length === 0) return null;
            return (
              <section key={c.id} id={`cat-${c.id}`} className="pt-7">
                <h2 className="section-title mb-4 flex-col !gap-0 font-display">
                  <span className="flex w-full items-center justify-center gap-3">
                    <span className="h-2.5 w-2.5 shrink-0 rotate-45 bg-copper" />
                    <span className="text-xl font-semibold uppercase leading-tight tracking-wide text-brand dark:text-ink sm:text-2xl">
                      {lang === 'ky' || lang === 'ru' ? c.name.ky : tr(c.name)}
                    </span>
                    <span className="h-2.5 w-2.5 shrink-0 rotate-45 bg-copper" />
                  </span>
                  {(lang === 'ky' || lang === 'ru') && (
                    <span className="text-xl font-medium uppercase tracking-wide text-copper sm:text-2xl">
                      {c.name.ru}
                    </span>
                  )}
                </h2>
                <div className={GRID}>
                  {items.map((p) => (
                    <ProductCard key={p.id} product={p} onOpen={setSelected} />
                  ))}
                </div>
              </section>
            );
          })
        )}
      </div>

      {selected && <ProductDetails key={selected.id} product={selected} onClose={closeDetails} />}
      <CartBar />
    </div>
  );
}
