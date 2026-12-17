import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ProductCard, { gridClass } from '../components/ProductCard';
import ProductDetails from '../components/ProductDetails';
import CartBar from '../components/CartBar';
import ProductImage from '../components/ProductImage';
import { HomeHero, ViewSwitcher } from '../components/HomeHero';
import type { Product } from '../data/menu';
import { useI18n } from '../i18n/useI18n';
import { useMenuStore } from '../store/menu';
import { useAppearance } from '../store/appearance';

/** «/cards»: карточки разделов; нажали на раздел — видны его блюда. */
export default function CardsPage() {
  const { t, tr, lang } = useI18n();
  const categories = useMenuStore((s) => s.categories);
  const products = useMenuStore((s) => s.products);
  const refreshMenu = useMenuStore((s) => s.refresh);
  const cardStyle = useAppearance((s) => s.appearance.cardStyle);
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Product | null>(null);
  const openId = params.get('c') ?? '';

  useEffect(() => {
    void refreshMenu();
  }, [refreshMenu]);

  const open = categories.find((c) => c.id === openId);
  const items = open ? products.filter((p) => p.category === open.id) : [];
  const visible = categories.filter((c) => products.some((p) => p.category === c.id));

  return (
    <div className="px-4 pb-6 pt-4 sm:px-5">
      <HomeHero />
      <div className="mt-3">
        <ViewSwitcher />
      </div>

      {open ? (
        <section className="mt-5">
          <button
            type="button"
            onClick={() => setParams({}, { replace: false })}
            className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold text-brand hover:bg-surface"
          >
            <ArrowLeft size={18} />
            {t('cats.back')}
          </button>
          <h1 className="section-title mb-4 mt-2 font-display text-2xl font-semibold uppercase tracking-wide text-brand dark:text-ink">
            {lang === 'ky' || lang === 'ru' ? open.name.ky || open.name.ru : tr(open.name)}
          </h1>
          <div className={gridClass(cardStyle)}>
            {items.map((p) => (
              <ProductCard key={p.id} product={p} onOpen={setSelected} />
            ))}
          </div>
        </section>
      ) : (
        <section className="mt-5">
          <h1 className="section-title mb-4 font-display text-2xl font-semibold uppercase tracking-wide text-brand dark:text-ink">{t('cards.title')}</h1>
          <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3">
            {visible.map((c) => {
              const count = products.filter((p) => p.category === c.id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setParams({ c: c.id })}
                  aria-label={`${t('cats.open')}: ${tr(c.name)}`}
                  className="group relative aspect-[4/3] overflow-hidden rounded-3xl border-[1.5px] border-copper/60 bg-surface text-left"
                >
                  <ProductImage src={c.image ?? ''} alt={tr(c.name)} className="h-full w-full transition-transform duration-500 group-hover:scale-105" />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent p-3 pt-10">
                    <span className="block font-display text-base font-bold leading-tight text-white">{tr(c.name)}</span>
                    <span className="text-xs font-semibold text-white/80">{t('cats.dishes', { n: count })}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {selected && <ProductDetails key={selected.id} product={selected} onClose={() => setSelected(null)} />}
      <CartBar />
    </div>
  );
}
