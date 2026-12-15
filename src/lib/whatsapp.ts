import { INFO } from '../data/info';
import type { Order } from '../store/cart';

const fmt = (n: number) => n.toLocaleString('ru-RU');

export const whatsappNumber = (): string => INFO.whatsapp.replace(/\D/g, '');

/**
 * Текст заказа для WhatsApp. Всегда на русском — на нём работает персонал,
 * независимо от языка, выбранного гостем в интерфейсе.
 */
export function buildWhatsAppMessage(order: Order, comment = ''): string {
  const lines = order.lines.map((line, index) => {
    const name = line.name?.ru ?? line.id;
    return `${index + 1}. ${name}\n    ${line.qty} × ${fmt(line.price)} = ${fmt(line.price * line.qty)} сом`;
  });
  const text = comment.trim();
  return [
    `Заказ ${INFO.name}`,
    `Номер: ${order.id}`,
    '',
    ...lines,
    '',
    `Итого: ${fmt(order.total)} сом`,
    ...(text ? ['', `Комментарий: ${text}`] : []),
  ].join('\n');
}

export function whatsappUrl(order: Order, comment = ''): string {
  return `https://wa.me/${whatsappNumber()}?text=${encodeURIComponent(buildWhatsAppMessage(order, comment))}`;
}
