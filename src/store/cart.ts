import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useMemo } from 'react';
import type { L10n, Product, ProductVariant } from '../data/menu';
import { useMenuStore } from './menu';
import { RESTAURANT } from '../restaurant';

export const MAX_QTY = 99;
const HISTORY_LIMIT = 30;

/** «В зале» (чек официанту / WhatsApp), «Доставка» (адрес, точка на карте). */
export type OrderMode = 'hall' | 'delivery';

export interface OrderLine {
  /** Ключ позиции: id блюда или «id~размер». Он же попадает в QR-ссылку для официанта. */
  id: string;
  qty: number;
  /** Цена за единицу. */
  price: number;
  name?: L10n;
}

export interface Order {
  id: string;
  createdAt: string;
  lines: OrderLine[];
  total: number;
  mode?: OrderMode;
  address?: string;
  phone?: string;
  comment?: string;
  lat?: number | null;
  lng?: number | null;
}

export interface DeliveryInfo {
  address: string;
  phone: string;
  lat: number | null;
  lng: number | null;
}

interface CartState {
  /** ключ позиции («id» или «id~размер») -> количество */
  lines: Record<string, number>;
  order: Order | null;
  /** Сохранённые заказы (память телефона), новые первыми. */
  history: Order[];
  mode: OrderMode;
  delivery: DeliveryInfo;
  comment: string;
  add: (key: string, qty?: number) => void;
  setQty: (key: string, qty: number) => void;
  remove: (key: string) => void;
  clear: () => void;
  setMode: (mode: OrderMode) => void;
  setDelivery: (patch: Partial<DeliveryInfo>) => void;
  setComment: (comment: string) => void;
  createOrder: () => Order | null;
  clearOrder: () => void;
  removeFromHistory: (id: string) => void;
  clearHistory: () => void;
  /** Положить позиции сохранённого заказа обратно в корзину. */
  repeatOrder: (id: string) => boolean;
}

export interface CartItemData {
  /** Ключ позиции в корзине. */
  key: string;
  product: Product;
  variant?: ProductVariant;
  qty: number;
  /** Цена за единицу (с учётом размера). */
  price: number;
  sum: number;
}

export interface CartSummary {
  items: CartItemData[];
  count: number;
  total: number;
}

/** Сколько порций блюда (всех размеров) лежит в корзине. */
export function cartCountFor(lines: Record<string, number>, productId: string): number {
  let sum = 0;
  for (const [key, qty] of Object.entries(lines)) if (splitCartKey(key).id === productId) sum += qty;
  return sum;
}

/** Сколько ещё порций этой позиции можно положить: остаток блюда общий на все его размеры. */
function roomFor(lines: Record<string, number>, key: string): number {
  const { id } = splitCartKey(key);
  const product = useMenuStore.getState().products.find((p) => p.id === id);
  if (product?.stock == null) return MAX_QTY;
  const others = cartCountFor(lines, id) - (lines[key] ?? 0);
  return Math.max(0, Math.min(MAX_QTY, product.stock - others));
}

export const cartKey = (productId: string, variantId?: string | null) => (variantId ? `${productId}~${variantId}` : productId);

export function splitCartKey(key: string): { id: string; variantId: string | null } {
  const at = key.indexOf('~');
  return at < 0 ? { id: key, variantId: null } : { id: key.slice(0, at), variantId: key.slice(at + 1) || null };
}

/** Название позиции с размером на всех языках: «Лагман (0,5 порции)». */
export function lineName(product: Product, variant?: ProductVariant): L10n {
  if (!variant) return product.name;
  const join = (lang: keyof L10n) => `${product.name[lang]} (${variant.name[lang] || variant.name.ru})`;
  return { ru: join('ru'), ky: join('ky'), en: join('en'), zh: join('zh') };
}

export function summarize(lines: Record<string, number>): CartSummary {
  const items: CartItemData[] = [];
  const products = useMenuStore.getState().products;
  for (const [key, qty] of Object.entries(lines)) {
    const { id, variantId } = splitCartKey(key);
    const product = products.find((item) => item.id === id);
    if (!product || product.available === false || qty <= 0) continue;
    const variant = variantId ? product.variants?.find((v) => v.id === variantId) : undefined;
    // Размер удалён из меню или у блюда его не было — позицию не показываем.
    if (variantId && !variant) continue;
    // У блюда появились размеры, а в корзине осталась позиция без размера — тоже скрываем.
    if (!variantId && product.variants && product.variants.length > 0) continue;
    const price = variant ? variant.price : product.price;
    items.push({ key, product, variant, qty, price, sum: price * qty });
  }
  return {
    items,
    count: items.reduce((n, i) => n + i.qty, 0),
    total: items.reduce((n, i) => n + i.sum, 0),
  };
}

function nextOrderId(): string {
  const now = new Date();
  const day = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate(),
  ).padStart(2, '0')}`;
  let n = 1;
  try {
    const raw = localStorage.getItem('qrmenu-order-seq');
    if (raw) {
      const saved = JSON.parse(raw) as { day: string; n: number };
      if (saved.day === day) n = saved.n + 1;
    }
    localStorage.setItem('qrmenu-order-seq', JSON.stringify({ day, n }));
  } catch {
    n = Math.floor(Math.random() * 900) + 100;
  }
  return `${RESTAURANT.orderPrefix}-${day}-${String(n).padStart(3, '0')}`;
}

const EMPTY_DELIVERY: DeliveryInfo = { address: '', phone: '', lat: null, lng: null };

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      lines: {},
      order: null,
      history: [],
      mode: 'hall',
      delivery: EMPTY_DELIVERY,
      comment: '',

      add: (key, qty = 1) =>
        set((s) => {
          const next = Math.min(roomFor(s.lines, key), (s.lines[key] ?? 0) + qty);
          return next <= 0 ? s : { lines: { ...s.lines, [key]: next } };
        }),

      setQty: (key, qty) =>
        set((s) => {
          const next = { ...s.lines };
          if (qty <= 0) delete next[key];
          else {
            const room = roomFor(s.lines, key);
            if (room <= 0) delete next[key];
            else next[key] = Math.min(room, qty);
          }
          return { lines: next };
        }),

      remove: (key) =>
        set((s) => {
          const next = { ...s.lines };
          delete next[key];
          return { lines: next };
        }),

      clear: () => set({ lines: {} }),

      setMode: (mode) => set({ mode }),
      setDelivery: (patch) => set((s) => ({ delivery: { ...s.delivery, ...patch } })),
      setComment: (comment) => set({ comment: comment.slice(0, 500) }),

      createOrder: () => {
        const state = get();
        const summary = summarize(state.lines);
        if (summary.items.length === 0) return null;
        const details = {
          mode: state.mode,
          comment: state.comment.trim() || undefined,
          ...(state.mode === 'delivery'
            ? {
                address: state.delivery.address.trim() || undefined,
                phone: state.delivery.phone.trim() || undefined,
                lat: state.delivery.lat,
                lng: state.delivery.lng,
              }
            : {}),
        };
        const existing = state.order;
        // Если корзина не менялась с момента последнего чека — оставляем тот же номер.
        const same =
          !!existing &&
          existing.lines.length === summary.items.length &&
          existing.lines.every((l) => state.lines[l.id] === l.qty) &&
          existing.total === summary.total;
        const order: Order = {
          id: same ? existing.id : nextOrderId(),
          createdAt: same ? existing.createdAt : new Date().toISOString(),
          lines: summary.items.map((i) => ({
            id: i.key,
            qty: i.qty,
            price: i.price,
            name: lineName(i.product, i.variant),
          })),
          total: summary.total,
          ...details,
        };
        set((s) => ({
          order,
          history: [order, ...s.history.filter((h) => h.id !== order.id)].slice(0, HISTORY_LIMIT),
        }));
        return order;
      },

      clearOrder: () => set({ order: null }),
      removeFromHistory: (id) => set((s) => ({ history: s.history.filter((h) => h.id !== id) })),
      clearHistory: () => set({ history: [] }),

      repeatOrder: (id) => {
        const found = get().history.find((h) => h.id === id);
        if (!found) return false;
        const lines: Record<string, number> = {};
        for (const line of found.lines) lines[line.id] = Math.min(MAX_QTY, line.qty);
        set({ lines, order: null, mode: found.mode ?? 'hall', comment: found.comment ?? '' });
        return true;
      },
    }),
    {
      name: 'qrmenu-cart',
      version: 3,
      migrate: (persisted) => {
        // Режима «С собой» больше нет: старые заказы считаем заказами в зале.
        const state = persisted as CartState;
        if ((state.mode as string) === 'takeaway') state.mode = 'hall';
        state.history = (state.history ?? []).map((o) => ((o.mode as string) === 'takeaway' ? { ...o, mode: 'hall' } : o));
        return state;
      },
      partialize: (s) => ({
        lines: s.lines,
        order: s.order,
        history: s.history,
        mode: s.mode,
        delivery: s.delivery,
        comment: s.comment,
      }),
    },
  ),
);

export function useCartSummary(): CartSummary {
  const lines = useCart((s) => s.lines);
  const products = useMenuStore((s) => s.products);
  return useMemo(() => summarize(lines), [lines, products]);
}
