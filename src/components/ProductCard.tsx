import { Plus } from 'lucide-react';
import ProductImage from './ProductImage';
import DishBadges from './DishBadges';
import QtyStepper from './QtyStepper';
import { useCart } from '../store/cart';
import { useToast } from '../store/toast';
import { useI18n } from '../i18n/useI18n';
import type { Product } from '../data/menu';

interface Props {
  product: Product;
  onOpen: (product: Product) => void;
}

/** Карточка блюда в сетке: фото сверху, кнопка «+» на фото, под ним название и цена. */
export default function ProductCard({ product, onOpen }: Props) {
  const { t, tr, money } = useI18n();
  const sizes = product.sizes;
  // У блюда с размерами количество считаем по всем размерам, а добавляем через окно выбора размера.
  const qty = useCart((s) => (sizes ? sizes.reduce((sum, size) => sum + (s.lines[size.id] ?? 0), 0) : (s.lines[product.id] ?? 0)));
  const add = useCart((s) => s.add);
  const setQty = useCart((s) => s.setQty);
  const showToast = useToast((s) => s.show);
  const name = tr(product.name);

  const handleAdd = () => {
    if (sizes) {
      onOpen(product);
      return;
    }
    if (product.available === false) {
      showToast(t('product.unavailableToast'), 'warning');
      return;
    }
    add(product.id, 1);
    showToast(t('product.added', { name }));
  };

  const control =
    product.available === false && !sizes?.some((size) => size.available !== false) ? (
      <button type="button" onClick={handleAdd} className="rounded-full bg-ink/85 px-3 py-2 text-xs font-extrabold text-bg shadow-lg">
        {t('product.unavailable')}
      </button>
    ) : qty === 0 || sizes ? (
      <button
        type="button"
        onClick={handleAdd}
        aria-label={`${t('product.add')}: ${name}`}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-neutral-900 shadow-lg transition active:scale-90"
      >
        {sizes && qty > 0 ? <span className="text-sm font-extrabold tabular-nums">{qty}</span> : <Plus size={24} strokeWidth={2} />}
      </button>
    ) : (
      <QtyStepper size="sm" value={qty} onChange={(v) => setQty(product.id, v)} />
    );

  return (
    <article className="group min-w-0">
      <div className="relative aspect-square w-full">
        <button
          type="button"
          onClick={() => onOpen(product)}
          aria-label={`${t('product.details')}: ${name}`}
          className="block h-full w-full overflow-hidden rounded-3xl border-[1.5px] border-copper/60 bg-surface"
        >
          <ProductImage src={product.image} alt={name} className="h-full w-full transition-transform duration-500 group-hover:scale-105" />
        </button>
        <div className="absolute left-2.5 top-2.5">
          <DishBadges vegetarian={product.vegetarian} spicy={product.spicy} popular={product.popular} />
        </div>
        <div className="absolute bottom-2.5 right-2.5">{control}</div>
      </div>
      <button type="button" onClick={() => onOpen(product)} className="mt-2.5 block w-full text-left">
        <h3 className="line-clamp-2 text-[16px] font-extrabold leading-snug text-ink">{name}</h3>
        <p className="mt-0.5 text-[15px] font-extrabold tabular-nums text-copper-dark dark:text-copper">{sizes && sizes.length > 1 ? t('product.from', { sum: money(sizes[0].price) }) : money(product.price)}</p>
      </button>
    </article>
  );
}
