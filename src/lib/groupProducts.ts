import type { Product } from '../data/menu';

/**
 * Склеивает размеры одного блюда в одну карточку для меню.
 * Карточка — это самый дешёвый доступный размер с полем `sizes` (все размеры по возрастанию цены).
 * Блюда без размеров возвращаются как есть. Порядок блюд сохраняется.
 */
export function groupProducts(products: Product[]): Product[] {
  const groups = new Map<string, Product[]>();
  const result: (Product | string)[] = [];
  for (const product of products) {
    if (!product.groupId) {
      result.push(product);
      continue;
    }
    const key = `${product.category}:${product.groupId}`;
    const list = groups.get(key);
    if (list) list.push(product);
    else {
      groups.set(key, [product]);
      result.push(key);
    }
  }
  return result.map((entry) => {
    if (typeof entry !== 'string') return entry;
    const sizes = [...groups.get(entry)!].sort((a, b) => a.price - b.price);
    const lead = sizes.find((size) => size.available !== false) ?? sizes[0];
    return { ...lead, name: lead.baseName ?? lead.name, sizes };
  });
}
