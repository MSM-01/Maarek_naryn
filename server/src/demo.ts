import { prisma } from './db.js';
import { VAPID_SETTING_KEY } from './push.js';

export const isDemoMode = () => process.env.DEMO_MODE === 'true';

/**
 * Сброс демо-данных: заказы, брони, журнал, внешний вид; столы свободны; блюда снова видны и в наличии;
 * блюда и разделы, добавленные в админке, удаляются. Тексты и цены меню возвращает `npm run demo:reset`.
 */
export async function resetDemoData(): Promise<void> {
  await prisma.$transaction([
    prisma.order.deleteMany({}),
    prisma.reservation.deleteMany({}),
    prisma.activityLog.deleteMany({}),
    prisma.review.deleteMany({}),
    prisma.shift.deleteMany({}),
    // Ключи пуш-уведомлений не трогаем: иначе подписки на телефонах перестанут работать.
    prisma.setting.deleteMany({ where: { key: { not: VAPID_SETTING_KEY } } }),
    prisma.diningTable.updateMany({ data: { hallStatus: 'FREE' } }),
    prisma.product.deleteMany({ where: { externalId: { startsWith: 'dish-' } } }),
    prisma.product.updateMany({ data: { active: true, available: true, stock: null } }),
    prisma.category.deleteMany({ where: { externalId: { startsWith: 'category-' }, products: { none: {} } } }),
    prisma.category.updateMany({ data: { active: true } }),
  ]);
}
