import type { Express, RequestHandler } from 'express';
import { prisma } from './db.js';
import { logActivity } from './activity.js';

/**
 * Смены и посадки по столам: «стол 1.1, 1.2, 1.3» — первая, вторая, третья посадка за столом 1 в этой смене.
 * Кнопка «Смена окончена» в админке закрывает смену, освобождает столы и обнуляет счётчики.
 */

/** Текущая открытая смена (создаётся сама, если её нет). */
export async function currentShift() {
  const open = await prisma.shift.findFirst({ where: { endedAt: null }, orderBy: { startedAt: 'desc' } });
  return open ?? prisma.shift.create({ data: {} });
}

/**
 * Вызывать после любого изменения состояния стола. «Занят» открывает посадку, любое другое состояние закрывает её.
 * Повторный вызов с тем же состоянием ничего не меняет. Ошибки не мешают основному действию.
 */
export async function noteTableStatus(tableNumber: number | null | undefined, status: string): Promise<void> {
  if (!tableNumber) return;
  try {
    const shift = await currentShift();
    const open = await prisma.tableVisit.findFirst({ where: { shiftId: shift.id, tableNumber, endedAt: null }, orderBy: { startedAt: 'desc' } });
    if (status === 'BUSY') {
      if (open) return;
      const seq = (await prisma.tableVisit.count({ where: { shiftId: shift.id, tableNumber } })) + 1;
      await prisma.tableVisit.create({ data: { shiftId: shift.id, tableNumber, seq } });
    } else if (open) {
      await prisma.tableVisit.update({ where: { id: open.id }, data: { endedAt: new Date() } });
    }
  } catch (error) {
    console.error('shifts.note', error);
  }
}

export function registerShiftRoutes(app: Express, requireAdmin: RequestHandler): void {
  app.get('/api/admin/shift', requireAdmin, async (_req, res) => {
    try {
      const shift = await currentShift();
      const [visits, history] = await Promise.all([
        prisma.tableVisit.findMany({ where: { shiftId: shift.id }, orderBy: [{ tableNumber: 'asc' }, { seq: 'asc' }] }),
        prisma.shift.findMany({ where: { endedAt: { not: null } }, orderBy: { endedAt: 'desc' }, take: 10 }),
      ]);
      const tables: Record<number, { count: number; visits: { label: string; start: string; end: string | null }[] }> = {};
      for (const v of visits) {
        tables[v.tableNumber] ??= { count: 0, visits: [] };
        tables[v.tableNumber].count += 1;
        tables[v.tableNumber].visits.push({ label: `${v.tableNumber}.${v.seq}`, start: v.startedAt.toISOString(), end: v.endedAt?.toISOString() ?? null });
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        shift: { id: shift.id, startedAt: shift.startedAt.toISOString(), visits: visits.length },
        tables,
        history: history.map((s) => ({ id: s.id, startedAt: s.startedAt.toISOString(), endedAt: s.endedAt!.toISOString(), summary: s.summary })),
      });
    } catch (error) {
      console.error('admin.shift', error);
      res.status(500).json({ error: 'Не удалось загрузить смену.' });
    }
  });

  app.post('/api/admin/shift/end', requireAdmin, async (_req, res) => {
    try {
      const shift = await currentShift();
      const now = new Date();
      const [visits, orders] = await Promise.all([
        prisma.tableVisit.findMany({ where: { shiftId: shift.id } }),
        prisma.order.findMany({ where: { createdAt: { gte: shift.startedAt, lte: now } }, select: { totalKgs: true, orderStatus: true } }),
      ]);
      const done = orders.filter((o) => o.orderStatus !== 'CANCELLED');
      const perTable: Record<string, number> = {};
      for (const v of visits) perTable[v.tableNumber] = (perTable[v.tableNumber] ?? 0) + 1;
      const summary = {
        visits: visits.length,
        tablesUsed: Object.keys(perTable).length,
        perTable,
        orders: done.length,
        revenue: done.reduce((s, o) => s + o.totalKgs, 0),
      };
      await prisma.$transaction([
        prisma.tableVisit.updateMany({ where: { shiftId: shift.id, endedAt: null }, data: { endedAt: now } }),
        prisma.shift.update({ where: { id: shift.id }, data: { endedAt: now, summary } }),
        prisma.diningTable.updateMany({ data: { hallStatus: 'FREE' } }),
        prisma.shift.create({ data: { startedAt: now } }),
      ]);
      void logActivity('Администратор', 'shift.end', `Смена окончена: посадок ${summary.visits}, заказов ${summary.orders}, выручка ${summary.revenue} сом`);
      res.json({ ok: true, summary });
    } catch (error) {
      console.error('admin.shift.end', error);
      res.status(500).json({ error: 'Не удалось закончить смену.' });
    }
  });
}
