import { fullNameRu } from './catalog.js';
import type { Express, Request, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from './db.js';
import { BOOKING } from './restaurant.js';

/**
 * Столы зала (название, вместимость) и брони столов.
 * Подключается одной строкой: registerReservationRoutes(app, requireAdmin).
 */

const MS_MIN = 60_000;
const BISHKEK_OFFSET_MS = 6 * 60 * MS_MIN; // Asia/Bishkek: UTC+6, без перехода на летнее время.

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Минуты от полуночи и день недели (0 = воскресенье) по времени Бишкека. */
function bishkekParts(date: Date) {
  const local = new Date(date.getTime() + BISHKEK_OFFSET_MS);
  return { minutes: local.getUTCHours() * 60 + local.getUTCMinutes(), weekday: local.getUTCDay() };
}

function slotAllowed(start: Date): boolean {
  const { minutes, weekday } = bishkekParts(start);
  const rule = weekday === 0 || weekday === 6 ? BOOKING.weekend : BOOKING.weekday;
  return minutes >= toMinutes(rule.first) && minutes <= toMinutes(rule.last) && minutes % BOOKING.slotStepMin === 0;
}

/** Номера столов, занятых в окне [start, start + длительность). Отменённые брони не считаются. */
async function busyTables(start: Date, durationMin: number, exceptId?: string): Promise<number[]> {
  const from = new Date(start.getTime() - 24 * 60 * MS_MIN);
  const end = new Date(start.getTime() + durationMin * MS_MIN);
  const reservations = await prisma.reservation.findMany({
    where: { status: { not: 'CANCELLED' }, startsAt: { gte: from, lt: end }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { startsAt: true, durationMin: true, tableNumbers: true },
  });
  const busy = new Set<number>();
  for (const r of reservations) {
    const rEnd = r.startsAt.getTime() + r.durationMin * MS_MIN;
    if (r.startsAt.getTime() < end.getTime() && rEnd > start.getTime()) r.tableNumbers.forEach((n) => busy.add(n));
  }
  return [...busy].sort((a, b) => a - b);
}

const reservationBody = z.object({
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(5).max(30).regex(/^[0-9+()\-\s]+$/),
  guests: z.number().int().min(1).max(60),
  comment: z.string().trim().max(500).optional().default(''),
  start: z.string().datetime({ offset: true }),
  tables: z.array(z.number().int().positive()).max(30).optional().default([]),
  items: z
    .array(z.object({ productId: z.string().min(1).max(100), quantity: z.number().int().min(1).max(99) }))
    .max(50)
    .optional()
    .default([]),
});

const tableInfoBody = z
  .object({
    name: z.string().trim().max(60).optional().default(''),
    seatsMin: z.number().int().min(1).max(200).nullable().optional(),
    seatsMax: z.number().int().min(1).max(200).nullable().optional(),
    active: z.boolean().optional(),
    imageUrl: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((v) => v.seatsMin == null || v.seatsMax == null || v.seatsMin <= v.seatsMax, { message: 'seats' });

const param = (req: Request, name: string) => (typeof req.params[name] === 'string' ? (req.params[name] as string) : '');

export function registerReservationRoutes(app: Express, requireAdmin: RequestHandler): void {
  /* ───────── Столы ───────── */

  app.get('/api/tables', async (_req, res) => {
    try {
      const tables = await prisma.diningTable.findMany({ where: { active: true }, orderBy: { number: 'asc' } });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        tables: tables.map((t) => t.number),
        info: Object.fromEntries(
          tables.map((t) => [t.number, { name: t.name ?? '', seatsMin: t.seatsMin, seatsMax: t.seatsMax, image: t.imageUrl ?? '' }]),
        ),
      });
    } catch (error) {
      console.error('tables.list', error);
      res.status(503).json({ error: 'Не удалось загрузить столы.' });
    }
  });

  app.get('/api/admin/tables', requireAdmin, async (_req, res) => {
    try {
      const tables = await prisma.diningTable.findMany({ orderBy: { number: 'asc' } });
      res.json({
        tables: tables.map((t) => ({
          number: t.number,
          active: t.active,
          status: t.hallStatus,
          name: t.name ?? '',
          seatsMin: t.seatsMin,
          seatsMax: t.seatsMax,
          image: t.imageUrl ?? '',
        })),
      });
    } catch (error) {
      console.error('admin.tables.list', error);
      res.status(500).json({ error: 'Не удалось загрузить столы.' });
    }
  });

  app.put('/api/admin/tables/:number', requireAdmin, async (req, res) => {
    const number = Number(param(req, 'number'));
    const parsed = tableInfoBody.safeParse(req.body);
    if (!Number.isInteger(number) || !parsed.success) {
      return res.status(400).json({ error: 'Проверьте название и вместимость: «от» не больше «до».' });
    }
    try {
      const result = await prisma.diningTable.updateMany({
        where: { number },
        data: {
          name: parsed.data.name || null,
          seatsMin: parsed.data.seatsMin ?? null,
          seatsMax: parsed.data.seatsMax ?? null,
          ...(parsed.data.active === undefined ? {} : { active: parsed.data.active }),
          ...(parsed.data.imageUrl === undefined ? {} : { imageUrl: parsed.data.imageUrl || null }),
        },
      });
      if (result.count === 0) return res.status(404).json({ error: 'Стол не найден.' });
      res.json({ ok: true });
    } catch (error) {
      console.error('admin.tables.update', error);
      res.status(500).json({ error: 'Не удалось сохранить стол.' });
    }
  });

  // Администратор сам отмечает состояние стола: свободен / готовится / занят.
  app.patch('/api/admin/tables/:number/status', requireAdmin, async (req, res) => {
    const number = Number(param(req, 'number'));
    const parsed = z.object({ status: z.enum(['FREE', 'PREPARING', 'BUSY']) }).safeParse(req.body);
    if (!Number.isInteger(number) || !parsed.success) return res.status(400).json({ error: 'Некорректное состояние стола.' });
    try {
      const result = await prisma.diningTable.updateMany({ where: { number }, data: { hallStatus: parsed.data.status } });
      if (result.count === 0) return res.status(404).json({ error: 'Стол не найден.' });
      res.json({ number, status: parsed.data.status });
    } catch (error) {
      console.error('admin.tables.status', error);
      res.status(500).json({ error: 'Не удалось изменить стол.' });
    }
  });

  /* ───────── Брони (гость) ───────── */

  app.get('/api/reservations/busy', async (req, res) => {
    const start = new Date(String(req.query.start ?? ''));
    if (Number.isNaN(start.getTime())) return res.status(400).json({ error: 'Укажите время брони.' });
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ busy: await busyTables(start, BOOKING.durationMin) });
    } catch (error) {
      console.error('reservations.busy', error);
      res.status(503).json({ error: 'Не удалось проверить занятость столов.' });
    }
  });

  const bookingLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 8,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Слишком много заявок. Попробуйте позже или позвоните нам.' },
  });

  app.post('/api/reservations', bookingLimiter, async (req, res) => {
    const parsed = reservationBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Проверьте имя, телефон и число гостей.' });
    const { name, phone, guests, comment, tables, items } = parsed.data;
    const start = new Date(parsed.data.start);
    const now = Date.now();
    if ((BOOKING.restrictTime && start.getTime() < now - 10 * MS_MIN) || start.getTime() > now + 60 * 24 * 60 * MS_MIN) {
      return res.status(400).json({ error: 'Выберите время в ближайшие 60 дней.' });
    }
    if (!slotAllowed(start)) return res.status(400).json({ error: 'В это время мы не принимаем брони. Выберите другое время.' });

    try {
      const existingTables = await prisma.diningTable.findMany({ where: { active: true }, select: { number: true } });
      const valid = new Set(existingTables.map((t) => t.number));
      const chosen = [...new Set(tables)].sort((a, b) => a - b);
      if (chosen.some((n) => !valid.has(n))) return res.status(400).json({ error: 'Такого стола нет.' });

      const busy = new Set(await busyTables(start, BOOKING.durationMin));
      if (chosen.some((n) => busy.has(n))) {
        return res.status(409).json({ error: 'Выбранный стол уже занят на это время. Выберите другой стол или время.' });
      }
      if (chosen.length === 0 && valid.size > 0 && [...valid].every((n) => busy.has(n))) {
        return res.status(409).json({ error: 'На это время свободных столов нет. Выберите другое время.' });
      }

      // Предзаказ: цены и названия берём из меню, а не из запроса.
      let preorder: { id: string; name: string; qty: number; price: number }[] = [];
      if (items.length > 0) {
        const wanted = new Map<string, number>();
        for (const item of items) wanted.set(item.productId, Math.min(99, (wanted.get(item.productId) ?? 0) + item.quantity));
        const keys = [...wanted.keys()];
        const products = await prisma.product.findMany({
          where: { active: true, OR: [{ id: { in: keys } }, { externalId: { in: keys } }] },
        });
        const byKey = new Map<string, (typeof products)[number]>();
        for (const p of products) {
          byKey.set(p.id, p);
          if (p.externalId) byKey.set(p.externalId, p);
        }
        if (keys.some((key) => !byKey.has(key))) {
          return res.status(409).json({ error: 'Некоторых блюд из предзаказа нет в меню. Обновите страницу и попробуйте снова.' });
        }
        const unavailable = keys.map((key) => byKey.get(key)!).find((p) => !p.available);
        if (unavailable) return res.status(409).json({ error: `Блюда «${fullNameRu(unavailable)}» сейчас нет в наличии.` });
        preorder = keys.map((key) => {
          const p = byKey.get(key)!;
          return { id: p.externalId ?? p.id, name: fullNameRu(p), qty: wanted.get(key)!, price: p.priceKgs };
        });
      }

      const reservation = await prisma.reservation.create({
        data: {
          name,
          phone,
          guests,
          comment,
          startsAt: start,
          durationMin: BOOKING.durationMin,
          tableNumbers: chosen,
          ...(preorder.length > 0 ? { preorder } : {}),
        },
      });
      res.status(201).json({ id: reservation.id, status: reservation.status });
    } catch (error) {
      console.error('reservations.create', error);
      res.status(500).json({ error: 'Не удалось отправить бронь. Позвоните нам.' });
    }
  });

  /* ───────── Брони (администратор) ───────── */

  app.get('/api/admin/reservations', requireAdmin, async (req, res) => {
    try {
      const showPast = req.query.past === '1';
      // По умолчанию — брони с начала сегодняшнего дня (по Бишкеку), чтобы сегодняшние не пропадали из списка.
      const localNow = Date.now() + BISHKEK_OFFSET_MS;
      const startOfToday = new Date(localNow - (localNow % (24 * 60 * MS_MIN)) - BISHKEK_OFFSET_MS);
      const since = showPast ? new Date(Date.now() - 30 * 24 * 60 * MS_MIN) : startOfToday;
      const reservations = await prisma.reservation.findMany({
        where: { startsAt: { gte: since } },
        orderBy: { startsAt: 'asc' },
        take: 500,
      });
      res.json({
        reservations: reservations.map((r) => ({
          id: r.id,
          name: r.name,
          phone: r.phone,
          guests: r.guests,
          comment: r.comment,
          start: r.startsAt.toISOString(),
          durationMin: r.durationMin,
          tables: r.tableNumbers,
          preorder: (r.preorder as { name: string; qty: number; price: number }[] | null) ?? [],
          status: r.status,
          createdAt: r.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      console.error('admin.reservations.list', error);
      res.status(500).json({ error: 'Не удалось загрузить брони.' });
    }
  });

  app.patch('/api/admin/reservations/:id', requireAdmin, async (req, res) => {
    const parsed = z
      .object({
        status: z.enum(['NEW', 'CONFIRMED', 'CANCELLED']).optional(),
        tables: z.array(z.number().int().positive()).max(30).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Некорректные данные брони.' });
    try {
      const id = param(req, 'id');
      const current = await prisma.reservation.findUnique({ where: { id } });
      if (!current) return res.status(404).json({ error: 'Бронь не найдена.' });
      if (parsed.data.tables) {
        const busy = new Set(await busyTables(current.startsAt, current.durationMin, id));
        if (parsed.data.tables.some((n) => busy.has(n))) {
          return res.status(409).json({ error: 'Один из столов уже занят другой бронью на это время.' });
        }
      }
      await prisma.reservation.update({
        where: { id },
        data: {
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...(parsed.data.tables ? { tableNumbers: [...new Set(parsed.data.tables)].sort((a, b) => a - b) } : {}),
        },
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('admin.reservations.update', error);
      res.status(500).json({ error: 'Не удалось изменить бронь.' });
    }
  });

  app.delete('/api/admin/reservations/:id', requireAdmin, async (req, res) => {
    try {
      await prisma.reservation.delete({ where: { id: param(req, 'id') } });
      res.status(204).end();
    } catch {
      res.status(404).json({ error: 'Бронь не найдена.' });
    }
  });
}
