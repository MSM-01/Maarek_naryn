import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import ProductDetails from '../components/ProductDetails';
import CartBar from '../components/CartBar';
import Logo from '../components/Logo';
import { HomeHero, ViewSwitcher } from '../components/HomeHero';
import type { Category, Product } from '../data/menu';
import { useI18n } from '../i18n/useI18n';
import { useMenuStore } from '../store/menu';
import { RESTAURANT } from '../restaurant';

/** Блюд на одной странице книжки. */
const PER_PAGE = 5;

type Page = { kind: 'cover' } | { kind: 'dishes'; category: Category; items: Product[]; part: number; parts: number };

/** «/book»: меню-книжка — обложка и страницы с перелистыванием (кнопки, свайп, стрелки клавиатуры). */
export default function BookPage() {
  const { t, tr, lang } = useI18n();
  const categories = useMenuStore((s) => s.categories);
  const products = useMenuStore((s) => s.products);
  const refreshMenu = useMenuStore((s) => s.refresh);
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [selected, setSelected] = useState<Product | null>(null);
  const touch = useRef<number | null>(null);

  useEffect(() => {
    void refreshMenu();
  }, [refreshMenu]);

  const pages = useMemo<Page[]>(() => {
    const result: Page[] = [{ kind: 'cover' }];
    for (const category of categories) {
      const all = products.filter((p) => p.category === category.id);
      const parts = Math.ceil(all.length / PER_PAGE);
      for (let part = 0; part < parts; part += 1) {
        result.push({ kind: 'dishes', category, items: all.slice(part * PER_PAGE, (part + 1) * PER_PAGE), part: part + 1, parts });
      }
    }
    return result;
  }, [categories, products]);

  const last = pages.length - 1;
  const go = useCallback(
    (to: number) => {
      const next = Math.min(last, Math.max(0, to));
      setIndex((current) => {
        if (next !== current) setDir(next > current ? 1 : -1);
        return next;
      });
    },
    [last],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (selected) return;
      if (e.key === 'ArrowRight') go(index + 1);
      if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, index, selected]);

  const page = pages[Math.min(index, last)];
  const title = (c: Category) => (lang === 'ky' || lang === 'ru' ? c.name.ky || c.name.ru : tr(c.name));

  return (
    <div className="px-4 pb-24 pt-4 sm:px-5">
      <HomeHero />
      <div className="mt-3">
        <ViewSwitcher />
      </div>

      <div
        className="mx-auto mt-5 max-w-2xl [perspective:1400px]"
        onTouchStart={(e) => {
          touch.current = e.touches[0].clientX;
        }}
        onTouchEnd={(e) => {
          if (touch.current == null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 60) go(index + (dx < 0 ? 1 : -1));
        }}
      >
        <div
          key={index}
          className={`book-page min-h-[28rem] rounded-3xl border-[1.5px] border-copper bg-surface p-4 shadow-xl sm:p-6 ${dir === 1 ? 'book-flip-next' : 'book-flip-prev'}`}
        >
          {page.kind === 'cover' ? (
            <div className="flex min-h-[26rem] flex-col items-center justify-center gap-4 text-center">
              <Logo height={96} />
              <h1 className="font-display text-3xl font-bold uppercase tracking-[0.18em] text-brand dark:text-ink">
                {lang === 'en' || lang === 'zh' ? 'Maarek' : RESTAURANT.name}
              </h1>
              <div className="ornament w-full max-w-xs" aria-hidden />
              <p className="font-display text-lg font-semibold uppercase tracking-widest text-copper">{t('book.cover')}</p>
              <ol className="mt-1 grid w-full max-w-sm grid-cols-1 gap-1 text-left text-sm">
                {pages.map((p, i) =>
                  p.kind === 'dishes' && p.part === 1 ? (
                    <li key={p.category.id}>
                      <button type="button" onClick={() => go(i)} className="flex w-full items-baseline gap-2 rounded-lg px-2 py-1 font-bold hover:bg-bg">
                        <span className="truncate">{title(p.category)}</span>
                        <span className="flex-1 border-b border-dotted border-copper/60" />
                        <span className="tabular-nums text-mute">{i}</span>
                      </button>
                    </li>
                  ) : null,
                )}
              </ol>
              <button type="button" onClick={() => go(1)} className="btn-primary mt-2">
                {t('book.open')}
                <ChevronRight size={20} />
              </button>
            </div>
          ) : (
            <>
              <h2 className="section-title mb-4 flex-col !gap-0 font-display">
                <span className="text-xl font-semibold uppercase tracking-wide text-brand dark:text-ink">{title(page.category)}</span>
                {(lang === 'ky' || lang === 'ru') && <span className="text-base font-medium uppercase tracking-wide text-copper">{page.category.name.ru}</span>}
              </h2>
              <div className="space-y-3">
                {page.items.map((p) => (
                  <ProductCard key={p.id} product={p} onOpen={setSelected} layout="list" />
                ))}
              </div>
            </>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <button type="button" onClick={() => go(index - 1)} disabled={index === 0} className="btn-secondary !min-h-11 !px-4 text-sm disabled:opacity-40">
            <ChevronLeft size={18} />
            {t('book.prev')}
          </button>
          <p className="text-center text-sm font-semibold text-mute">{t('book.pageOf', { n: index + 1, total: pages.length })}</p>
          <button type="button" onClick={() => go(index + 1)} disabled={index === last} className="btn-primary !min-h-11 !px-4 text-sm disabled:opacity-40">
            {t('book.next')}
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {selected && <ProductDetails key={selected.id} product={selected} onClose={() => setSelected(null)} />}
      <CartBar />
    </div>
  );
}
