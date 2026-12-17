import { z } from 'zod';

/** Размер блюда: 1 / 0,5 порции, малый / большой казан. У каждого размера своя цена. */
export const variantSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9-]{1,24}$/),
  nameRu: z.string().trim().min(1).max(60),
  nameKy: z.string().trim().max(60).default(''),
  nameEn: z.string().trim().max(60).default(''),
  nameZh: z.string().trim().max(60).default(''),
  priceKgs: z.number().int().min(1).max(10_000_000),
});

export type Variant = z.infer<typeof variantSchema>;

export function parseVariants(json: unknown): Variant[] {
  if (!Array.isArray(json)) return [];
  const result: Variant[] = [];
  for (const item of json) {
    const parsed = variantSchema.safeParse(item);
    if (parsed.success) result.push(parsed.data);
  }
  return result;
}

/** Ключ позиции заказа: «блюдо» или «блюдо~размер». */
export function splitKey(key: string): { productKey: string; variantId: string | null } {
  const at = key.indexOf('~');
  return at < 0 ? { productKey: key, variantId: null } : { productKey: key.slice(0, at), variantId: key.slice(at + 1) || null };
}

/** Цена и подпись позиции: у блюда с размерами размер обязателен. null — размер не найден. */
export function priceLine(
  product: { nameRu: string; nameEn: string; priceKgs: number; variants: unknown },
  variantId: string | null,
): { price: number; nameRu: string; nameEn: string; variantKey: string | null } | null {
  const variants = parseVariants(product.variants);
  if (variants.length === 0) {
    return variantId ? null : { price: product.priceKgs, nameRu: product.nameRu, nameEn: product.nameEn, variantKey: null };
  }
  const variant = variants.find((v) => v.id === variantId);
  if (!variant) return null;
  return {
    price: variant.priceKgs,
    nameRu: `${product.nameRu} (${variant.nameRu})`,
    nameEn: `${product.nameEn} (${variant.nameEn || variant.nameRu})`,
    variantKey: variant.id,
  };
}
