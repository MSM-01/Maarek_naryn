// Общие правила каталога: размеры блюд и названия позиций.
// Блюдо с размерами хранится как несколько строк Product с одним groupId (у каждой своя цена и id),
// поэтому корзина, заказы и предзаказы работают с ними как с обычными блюдами.

export interface SizeLabel {
  ru: string;
  ky: string;
  en: string;
  zh: string;
}

export function parseSize(value: unknown): SizeLabel | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.ru !== 'string' || !v.ru.trim()) return null;
  const text = (x: unknown, fallback: string) => (typeof x === 'string' && x.trim() ? x : fallback);
  return { ru: v.ru, ky: text(v.ky, v.ru), en: text(v.en, v.ru), zh: text(v.zh, text(v.en, v.ru)) };
}

/** Название для чека, заказа и брони: «Лагман, 0,5 порции». У блюда без размера — просто название. */
export function withSize(name: string, size: string | undefined): string {
  return size ? `${name}, ${size}` : name;
}

export function fullNameRu(product: { nameRu: string; size: unknown }): string {
  return withSize(product.nameRu, parseSize(product.size)?.ru);
}

export function fullNameEn(product: { nameEn: string; size: unknown }): string {
  return withSize(product.nameEn, parseSize(product.size)?.en);
}
