import { Plus } from 'lucide-react';
import ProductImage from './ProductImage';
import DishBadges from './DishBadges';
import QtyStepper from './QtyStepper';
import { useCart, cartCountFor } from '../store/cart';
import { useToast } from '../store/toast';
import { useAppearance } from '../store/appearance';
import { useI18n } from '../i18n/useI18n';
import type { Product } from '../data/menu';
import type { CardStyle } from '../lib/themes';

interface Props {
  product: Product;
  onOpen: (product: Product) => void;
  /** Вид карточки; по умолчанию — тот, что выбран администратором. */
  layout?: CardStyle;
}

/** Сколько порций блюда (всех размеров) лежит в корзине. */
function useInCart(product: Product): number {
  return useCart((s) => cartCountFor(s.lines, product.id));
}

/** «Осталось: N» — показываем, когда администратор ведёт учёт порций этого блюда. */
function StockNote({ product, className = '' }: { product: Product; className?: string }) {
  const { t } = useI18n();
  if (product.stock == null || product.stock <= 0 || product.available === false) return null;
  return <p className={`text-xs font-extrabold text-amber-700 dark:text-amber-300 ${className}`}>{t('product.left', { n: product.stock })}</p>;
}

/** Цена: у блюда с размерами — «от …». */
function usePriceLabel(product: Product): string {
  const { t, money } = useI18n();
  return product.variants && product.variants.length > 0 ? t('variant.from', { price: money(product.price) }) : money(product.price);
}

function AddControl({ product, onOpen, size }: { product: Product; onOpen: (p: Product) => void; size: 'lg' | 'sm' }) {
  const { t, tr } = useI18n();
  const qty = useInCart(product);
  const add = useCart((s) => s.add);
  const setQty = useCart((s) => s.setQty);
  const showToast = useToast((s) => s.show);
  const name = tr(product.name);
  const hasVariants = !!product.variants?.length;

  const handleAdd = () => {
    if (product.available === false) {
      showToast(t('product.unavailableToast'), 'warning');
      return;
    }
    // У блюда с размерами сначала выбираем размер.
    if (hasVariants) {
      onOpen(product);
      return;
    }
    if (product.stock != null && qty >= product.stock) {
      showToast(t('product.onlyLeft', { n: product.stock }), 'warning');
      return;
    }
    add(product.id, 1);
    showToast(t('product.added', { name }));
  };

  if (product.available === false) {
    return (
      <button type="button" onClick={handleAdd} className="rounded-full bg-ink/85 px-3 py-2 text-xs font-extrabold text-bg shadow-lg">
        {t('product.unavailable')}
      </button>
    );
  }
  if (qty === 0 || hasVariants) {
    const dim = size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
    return (
      <button
        type="button"
        onClick={handleAdd}
        aria-label={`${t('product.add')}: ${name}`}
        className={`relative flex ${dim} items-center justify-center rounded-full bg-white/95 text-neutral-900 shadow-lg ring-1 ring-black/10 transition active:scale-90`}
      >
        <Plus size={size === 'lg' ? 24 : 20} strokeWidth={2} />
        {hasVariants && qty > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-extrabold text-white">
            {qty}
          </span>
        )}
      </button>
    );
  }
  return <QtyStepper size="sm" value={qty} max={product.stock ?? undefined} onChange={(v) => setQty(product.id, v)} />;
}

/** Карточка блюда: сетка, список, крупные фото, компактный вид или меню без фото. */
export default function ProductCard({ product, onOpen, layout }: Props) {
  const { t, tr } = useI18n();
  const styleFromAdmin = useAppearance((s) => s.appearance.cardStyle);
  const style = layout ?? styleFromAdmin;
  const name = tr(product.name);
  const price = usePriceLabel(product);
  const description = tr(product.description);
  const open = () => onOpen(product);
  const priceClass = 'font-extrabold tabular-nums text-copper-dark dark:text-copper';

  if (style === 'nophoto') {
    return (
      <article className="flex items-start gap-3 border-b border-dashed border-copper/50 py-3">
        <button type="button" onClick={open} aria-label={`${t('product.details')}: ${name}`} className="min-w-0 flex-1 text-left">
          <h3 className="flex flex-wrap items-center gap-2 text-[16px] font-extrabold leading-snug text-ink">
            {name}
            <DishBadges vegetarian={product.vegetarian} spicy={product.spicy} popular={product.popular} />
          </h3>
          {description && <p className="mt-0.5 line-clamp-2 text-sm text-mute">{description}</p>}
          <StockNote product={product} className="mt-0.5" />
        </button>
        <p className={`shrink-0 pt-0.5 text-[15px] ${priceClass}`}>{price}</p>
        <div className="shrink-0">
          <AddControl product={product} onOpen={onOpen} size="sm" />
        </div>
      </article>
    );
  }

  if (style === 'list' || style === 'compact') {
    const photo = style === 'list' ? 'h-28 w-28 sm:h-32 sm:w-32' : 'h-16 w-16';
    return (
      <article className="flex items-center gap-3 rounded-2xl border-[1.5px] border-copper/40 bg-surface/70 p-2.5">
        <button
          type="button"
          onClick={open}
          aria-label={`${t('product.details')}: ${name}`}
          className={`${photo} shrink-0 overflow-hidden rounded-xl border border-copper/50`}
        >
          <ProductImage src={product.image} alt={name} className="h-full w-full" />
        </button>
        <button type="button" onClick={open} className="min-w-0 flex-1 text-left">
          <h3 className={`line-clamp-2 font-extrabold leading-snug text-ink ${style === 'list' ? 'text-[16px]' : 'text-[15px]'}`}>{name}</h3>
          {style === 'list' && description && <p className="mt-0.5 line-clamp-2 text-sm text-mute">{description}</p>}
          <p className={`mt-0.5 text-[15px] ${priceClass}`}>{price}</p>
          <StockNote product={product} />
        </button>
        <div className="shrink-0">
          <AddControl product={product} onOpen={onOpen} size="sm" />
        </div>
      </article>
    );
  }

  // grid и large — карточка с большим фото
  return (
    <article className="group min-w-0">
      <div className={`relative w-full ${style === 'large' ? 'aspect-[4/3]' : 'aspect-square'}`}>
        <button
          type="button"
          onClick={open}
          aria-label={`${t('product.details')}: ${name}`}
          className="block h-full w-full overflow-hidden rounded-3xl border-[1.5px] border-copper/60 bg-surface"
        >
          <ProductImage src={product.image} alt={name} className="h-full w-full transition-transform duration-500 group-hover:scale-105" />
        </button>
        <div className="absolute left-2.5 top-2.5">
          <DishBadges vegetarian={product.vegetarian} spicy={product.spicy} popular={product.popular} />
        </div>
        <div className="absolute bottom-2.5 right-2.5">
          <AddControl product={product} onOpen={onOpen} size="lg" />
        </div>
      </div>
      <button type="button" onClick={open} className="mt-2.5 block w-full text-left">
        <h3 className="line-clamp-2 text-[16px] font-extrabold leading-snug text-ink">{name}</h3>
        <p className={`mt-0.5 text-[15px] ${priceClass}`}>{price}</p>
        <StockNote product={product} />
      </button>
    </article>
  );
}

/** Сетка для карточек выбранного вида. */
export function gridClass(style: CardStyle): string {
  if (style === 'large') return 'grid grid-cols-1 gap-x-3.5 gap-y-6 pt-1 sm:grid-cols-2';
  if (style === 'list' || style === 'compact') return 'grid grid-cols-1 gap-3 pt-1 md:grid-cols-2';
  if (style === 'nophoto') return 'grid grid-cols-1 pt-1 md:grid-cols-2 md:gap-x-8';
  return 'grid grid-cols-2 gap-x-3.5 gap-y-6 pt-1 md:grid-cols-3';
}
