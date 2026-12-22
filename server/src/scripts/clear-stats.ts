import 'dotenv/config';
import { prisma } from '../db.js';

// Чистит только статистику: заказы (отчёты, «заказы за день», топ популярных блюд), журнал активности, смены и посадки.
// Меню, столы, официанты, брони, отзывы и настройки не затрагиваются.
try {
  await prisma.$transaction([
    prisma.integrationEvent.deleteMany({}),
    prisma.order.deleteMany({}),
    prisma.activityLog.deleteMany({}),
    prisma.shift.deleteMany({}),
  ]);
  console.log('Готово: заказы, журнал активности и смены очищены.');
} catch (error) {
  console.error('Не удалось очистить.', error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
