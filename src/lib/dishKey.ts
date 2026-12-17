import type { L10n, Product, ProductVariant } from '../data/menu';
import { lineName, splitCartKey } from '../store/cart';

export interface ResolvedDish {
  product?: Product;
  variant?: ProductVariant;
  /** Цена за единицу с учётом размера. */
  price: number;
  name: L10n;
}

/** Расшифровывает ключ позиции «блюдо» / «блюдо~размер» по текущему меню. */
export function resolveDish(products: Product[], key: string): ResolvedDish {
  const { id, variantId } = splitCartKey(key);
  const product = products.find((p) => p.id === id);
  if (!product) return { price: 0, name: { ru: key, ky: key, en: key, zh: key } };
  const variant = variantId ? product.variants?.find((v) => v.id === variantId) : undefined;
  return { product, variant, price: variant ? variant.price : product.price, name: lineName(product, variant) };
}
