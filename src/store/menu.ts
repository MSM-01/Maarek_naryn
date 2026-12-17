import { create } from 'zustand';
import { CATEGORIES, PRODUCTS, type Category, type Product } from '../data/menu';
import { apiRequest } from '../lib/api';
import { useMemo } from 'react';

interface MenuState {
  categories: Category[];
  products: Product[];
  /** Блюда раздела «Популярное» (топ-5) в нужном порядке. */
  popularIds: string[] | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
}

export const useMenuStore = create<MenuState>((set) => ({
  categories: CATEGORIES,
  products: PRODUCTS,
  popularIds: null,
  loading: true,
  error: '',
  refresh: async () => {
    set({ loading: true, error: '' });
    try {
      const menu = await apiRequest<{ categories: Category[]; products: Product[] }>('/menu');
      set({ categories: menu.categories, products: menu.products, loading: false });
      apiRequest<{ ids: string[] }>('/popular')
        .then((r) => set({ popularIds: r.ids }))
        .catch(() => undefined);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось загрузить меню.';
      set({ loading: false, error: message });
    }
  },
}));

export const POPULAR_ID = '__popular';

const POPULAR_CATEGORY: Category = {
  id: POPULAR_ID,
  name: { ru: 'Популярное', ky: 'Популярдуу', en: 'Popular', zh: '热门' },
};

export interface MenuSection {
  category: Category;
  items: Product[];
}

/** Разделы меню: сначала «Популярное» (топ-5), затем обычные категории с блюдами. */
export function useSections(): MenuSection[] {
  const categories = useMenuStore((s) => s.categories);
  const products = useMenuStore((s) => s.products);
  const popularIds = useMenuStore((s) => s.popularIds);
  return useMemo(() => {
    const regular = categories
      .map((category) => ({ category, items: products.filter((p) => p.category === category.id) }))
      .filter((section) => section.items.length > 0);
    // Нет данных с сервера — берём блюда со значком «Хит».
    const ids = popularIds ?? products.filter((p) => p.popular).map((p) => p.id);
    const top = ids.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => !!p).slice(0, 5);
    return top.length > 0 ? [{ category: POPULAR_CATEGORY, items: top }, ...regular] : regular;
  }, [categories, products, popularIds]);
}
