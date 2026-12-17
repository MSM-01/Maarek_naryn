import { prisma } from './db.js';

/** Запись в журнал действий. Ошибка записи никогда не ломает основное действие. */
export async function logActivity(actor: string, kind: string, message: string, tableNumber?: number | null): Promise<void> {
  try {
    await prisma.activityLog.create({ data: { actor, kind, message: message.slice(0, 300), tableNumber: tableNumber ?? null } });
    // Журнал хранится 60 дней.
    if (Math.random() < 0.02) {
      await prisma.activityLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 60 * 24 * 60 * 60_000) } } });
    }
  } catch (error) {
    console.error('activity.log', error);
  }
}
