import type { Order } from '../store/cart';

/** Ссылка из QR чека гостя для официанта: /waiter-order?t=<стол>&n=<номер>&d=<время мс>&i=<id>x<кол-во>,... */
export interface OrderLink {
  table: number | null;
  number: string;
  time: number;
  items: { id: string; qty: number }[];
}

export function buildOrderLink(order: Order, table: number | null): string {
  const params = new URLSearchParams();
  if (table) params.set('t', String(table));
  params.set('n', order.id);
  params.set('d', String(new Date(order.createdAt).getTime()));
  params.set('i', order.lines.map((l) => `${l.id}x${l.qty}`).join(','));
  return `${window.location.origin}/waiter-order?${params.toString()}`;
}

export function parseOrderLink(search: string): OrderLink | null {
  const params = new URLSearchParams(search);
  const raw = params.get('i');
  if (!raw) return null;
  const items = raw
    .split(',')
    .map((part) => {
      const at = part.lastIndexOf('x');
      return { id: part.slice(0, at), qty: Number(part.slice(at + 1)) };
    })
    .filter((item) => item.id && Number.isInteger(item.qty) && item.qty > 0 && item.qty <= 99);
  if (items.length === 0) return null;
  const table = Number(params.get('t'));
  return {
    table: Number.isInteger(table) && table > 0 ? table : null,
    number: params.get('n') ?? '',
    time: Number(params.get('d')) || 0,
    items,
  };
}

/** Ключ заказа для сервера: «номер|время». Без номера заказа ключ не отправляется. */
export const orderSourceRef = (link: OrderLink): string | undefined => (link.number ? `${link.number}|${link.time}` : undefined);
