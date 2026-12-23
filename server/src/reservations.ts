import type { Express, Request, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from './db.js';
import { BOOKING } from './restaurant.js';
import { logActivity } from './activity.js';
import { noteTableStatus } from './shifts.js';
import { priceLine, splitKey } from './variants.js';
import { notifyNewReservation } from './push.js';

/**
 * Столы зала (название, вместимость) и брони столов.
 * Подключается одной строкой: registerReservationRoutes(app, requireAdmin).
 */

const MS_MIN = 60_000;
/** Статусы брони. Стол освобождается при отмене, неявке и когда гости ушли. */
const RESERVATION_STATUSES = ['NEW', 'CONFIRMED', 'ARRIVED', 'CANCELLED', 'NO_SHOW', 'LEFT'] as const;
const FREEING_STATUSES = ['CANCELLED', 'NO_SHOW', 'LEFT'];
/** Сколько активных (новых и подтверждённых) броней может быть у одного телефона. */
const MAX_ACTIVE_PER_PHONE = 3;
const phoneDigits = (phone: string) => phone.replace(/\D/g, '');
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
    where: { status: { notIn: FREEING_STATUSES }, startsAt: { gte: from, lt: end }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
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
  lang: z.enum(['ru', 'ky', 'en', 'zh']).optional().default('ru'),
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
    zone: z.enum(['hall', 'booth']).optional(),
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
          tables.map((t) => [t.number, { name: t.name ?? '', seatsMin: t.seatsMin, seatsMax: t.seatsMax, image: t.imageUrl ?? '', zone: t.zone }]),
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
          zone: t.zone,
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
          ...(parsed.data.zone === undefined ? {} : { zone: parsed.data.zone }),
        },
      });
      if (result.count === 0) return res.status(404).json({ error: 'Стол не найден.' });
      res.json({ ok: true });
    } catch (error) {
      console.error('admin.tables.update', error);
      res.status(500).json({ error: 'Не удалось сохранить стол.' });
    }
  });

  // Добавить стол: номер — следующий за последним (или указанный).
  app.post('/api/admin/tables', requireAdmin, async (req, res) => {
    const parsed = z.object({ number: z.number().int().min(1).max(999).optional(), zone: z.enum(['hall', 'booth']).optional() }).safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Некорректный номер стола.' });
    try {
      const last = await prisma.diningTable.findFirst({ orderBy: { number: 'desc' }, select: { number: true } });
      const number = parsed.data.number ?? (last?.number ?? 0) + 1;
      if (await prisma.diningTable.findUnique({ where: { number } })) return res.status(409).json({ error: `Стол ${number} уже есть.` });
      await prisma.diningTable.create({ data: { number, zone: parsed.data.zone ?? 'hall' } });
      void logActivity('Администратор', 'table.created', `Добавлен стол ${number}`, number);
      res.status(201).json({ number });
    } catch (error) {
      console.error('admin.tables.create', error);
      res.status(500).json({ error: 'Не удалось добавить стол.' });
    }
  });

  // Удалить стол. Если по нему уже есть заказы, стол только отключается (история заказов сохраняется).
  app.delete('/api/admin/tables/:number', requireAdmin, async (req, res) => {
    const number = Number(param(req, 'number'));
    if (!Number.isInteger(number)) return res.status(400).json({ error: 'Некорректный номер стола.' });
    try {
      const table = await prisma.diningTable.findUnique({ where: { number } });
      if (!table) return res.status(404).json({ error: 'Стол не найден.' });
      const upcoming = await prisma.reservation.findMany({
        where: { status: { in: ['NEW', 'CONFIRMED', 'ARRIVED'] }, startsAt: { gte: new Date(Date.now() - 3 * 60 * MS_MIN) }, tableNumbers: { has: number } },
        select: { name: true },
      });
      if (upcoming.length > 0) {
        return res.status(409).json({ error: `За столом ${number} есть брони (${upcoming.map((r) => r.name).join(', ')}). Сначала отмените их или смените стол.` });
      }
      const hasOrders = (await prisma.order.count({ where: { tableId: table.id } })) > 0;
      if (hasOrders) {
        await prisma.diningTable.update({ where: { number }, data: { active: false } });
      } else {
        await prisma.diningTable.delete({ where: { number } });
      }
      void logActivity('Администратор', 'table.deleted', hasOrders ? `Стол ${number} отключён` : `Стол ${number} удалён`, number);
      res.json({ ok: true, disabled: hasOrders });
    } catch (error) {
      console.error('admin.tables.delete', error);
      res.status(500).json({ error: 'Не удалось удалить стол.' });
    }
  });

  // Администратор сам отмечает состояние стола: свободен / готовится / занят.
  app.patch('/api/admin/tables/:number/status', requireAdmin, async (req, res) => {
    const number = Number(param(req, 'number'));
    const parsed = z.object({ status: z.enum(['FREE', 'PREPARING', 'BUSY', 'RESERVED']) }).safeParse(req.body);
    if (!Number.isInteger(number) || !parsed.success) return res.status(400).json({ error: 'Некорректное состояние стола.' });
    try {
      const result = await prisma.diningTable.updateMany({ where: { number }, data: { hallStatus: parsed.data.status } });
      if (result.count === 0) return res.status(404).json({ error: 'Стол не найден.' });
      void noteTableStatus(number, parsed.data.status);
      void logActivity('Администратор', 'table.status', `Стол ${number}: ${{ FREE: 'свободен', PREPARING: 'готовится', BUSY: 'занят', RESERVED: 'забронирован' }[parsed.data.status]}`, number);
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
    limit: 12,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Слишком много заявок. Попробуйте позже или позвоните нам.' },
  });

  app.post('/api/reservations', bookingLimiter, async (req, res) => {
    const parsed = reservationBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Проверьте имя, телефон и число гостей.' });
    const { name, phone, guests, comment, tables, items, lang } = parsed.data;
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

      // Защита от дублей и спама: не больше 3 активных броней с одного телефона, одинаковая заявка — один раз.
      const digits = phoneDigits(phone);
      const mine = (
        await prisma.reservation.findMany({
          where: { status: { in: ['NEW', 'CONFIRMED'] }, startsAt: { gte: new Date(now - 3 * 60 * MS_MIN) } },
          select: { phone: true, startsAt: true },
        })
      ).filter((r) => phoneDigits(r.phone) === digits);
      if (mine.some((r) => r.startsAt.getTime() === start.getTime())) {
        return res.status(409).json({ error: 'Бронь на это время с вашим номером уже есть.' });
      }
      if (mine.length >= MAX_ACTIVE_PER_PHONE) {
        return res.status(429).json({ error: 'С одного номера можно держать не больше 3 броней. Позвоните нам, если нужно больше.' });
      }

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
        const keys = [...new Set([...wanted.keys()].map((key) => splitKey(key).productKey))];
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
        if (unavailable) return res.status(409).json({ error: `Блюда «${unavailable.nameRu}» сейчас нет в наличии.` });
        // Предзаказ остаток не списывает (блюдо готовят позже), но больше, чем осталось, заказать нельзя.
        const perProduct = new Map<string, number>();
        for (const [key, qty] of wanted) {
          const p = byKey.get(splitKey(key).productKey)!;
          perProduct.set(p.id, (perProduct.get(p.id) ?? 0) + qty);
        }
        for (const [pid, qty] of perProduct) {
          const p = products.find((x) => x.id === pid)!;
          if (p.stock != null && qty > p.stock) return res.status(409).json({ error: `Блюда «${p.nameRu}» осталось только ${p.stock}.` });
        }
        for (const [key, qty] of wanted) {
          const { productKey, variantId } = splitKey(key);
          const p = byKey.get(productKey)!;
          const priced = priceLine(p, variantId);
          if (!priced) return res.status(409).json({ error: `Для блюда «${p.nameRu}» выберите размер. Обновите страницу.` });
          preorder.push({ id: (p.externalId ?? p.id) + (priced.variantKey ? `~${priced.variantKey}` : ''), name: priced.nameRu, qty, price: priced.price });
        }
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
          lang,
          ...(preorder.length > 0 ? { preorder } : {}),
        },
      });
      res.status(201).json({ id: reservation.id, status: reservation.status });
      // Пуш на телефоны вошедших администраторов. Гость ответ уже получил, рассылка его не задерживает.
      void notifyNewReservation(reservation);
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
          lang: r.lang,
          createdAt: r.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      console.error('admin.reservations.list', error);
      res.status(500).json({ error: 'Не удалось загрузить брони.' });
    }
  });

  // Сводка для полосы «ближайшие 14 дней» и счётчика новых заявок.
  app.get('/api/admin/reservations/summary', requireAdmin, async (_req, res) => {
    try {
      const localNow = Date.now() + BISHKEK_OFFSET_MS;
      const startOfToday = new Date(localNow - (localNow % (24 * 60 * MS_MIN)) - BISHKEK_OFFSET_MS);
      const until = new Date(startOfToday.getTime() + 14 * 24 * 60 * MS_MIN);
      const [upcoming, newCount] = await Promise.all([
        prisma.reservation.findMany({
          where: { startsAt: { gte: startOfToday, lt: until }, status: { notIn: FREEING_STATUSES } },
          select: { startsAt: true, status: true },
        }),
        prisma.reservation.count({ where: { status: 'NEW', startsAt: { gte: startOfToday } } }),
      ]);
      const days: Record<string, { total: number; new: number }> = {};
      for (const r of upcoming) {
        const key = new Date(r.startsAt.getTime() + BISHKEK_OFFSET_MS).toISOString().slice(0, 10);
        days[key] ??= { total: 0, new: 0 };
        days[key].total += 1;
        if (r.status === 'NEW') days[key].new += 1;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ newCount, days });
    } catch (error) {
      console.error('admin.reservations.summary', error);
      res.status(500).json({ error: 'Не удалось загрузить сводку.' });
    }
  });

  const adminReservationBody = z.object({
    name: z.string().trim().min(1).max(80),
    phone: z.string().trim().min(5).max(30).regex(/^[0-9+()\-\s]+$/),
    guests: z.number().int().min(1).max(60),
    comment: z.string().trim().max(500).optional().default(''),
    lang: z.enum(['ru', 'ky', 'en', 'zh']).optional().default('ru'),
    start: z.string().datetime({ offset: true }),
    tables: z.array(z.number().int().positive()).max(30).optional().default([]),
    status: z.enum(RESERVATION_STATUSES).optional(),
  });

  // Администратор добавляет бронь вручную (звонок, визит): ограничения времени не применяются, бронь сразу подтверждена.
  app.post('/api/admin/reservations', requireAdmin, async (req, res) => {
    const parsed = adminReservationBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Проверьте имя, телефон, время и число гостей.' });
    const { name, phone, guests, comment, tables, lang } = parsed.data;
    const start = new Date(parsed.data.start);
    try {
      const existing = await prisma.diningTable.findMany({ where: { active: true }, select: { number: true } });
      const valid = new Set(existing.map((t) => t.number));
      const chosen = [...new Set(tables)].sort((a, b) => a - b);
      if (chosen.some((n) => !valid.has(n))) return res.status(400).json({ error: 'Такого стола нет.' });
      const busy = new Set(await busyTables(start, BOOKING.durationMin));
      if (chosen.some((n) => busy.has(n))) return res.status(409).json({ error: 'Один из столов уже занят на это время.' });
      const reservation = await prisma.reservation.create({
        data: { name, phone, guests, comment, startsAt: start, durationMin: BOOKING.durationMin, tableNumbers: chosen, lang, status: parsed.data.status ?? 'CONFIRMED' },
      });
      void logActivity('Администратор', 'reservation.created', `Бронь для ${name}, ${guests} гост.`, chosen[0] ?? null);
      res.status(201).json({ id: reservation.id });
    } catch (error) {
      console.error('admin.reservations.create', error);
      res.status(500).json({ error: 'Не удалось добавить бронь.' });
    }
  });

  const STATUS_RU: Record<string, string> = {
    NEW: 'новая',
    CONFIRMED: 'подтверждена',
    ARRIVED: 'гости пришли',
    CANCELLED: 'отменена',
    NO_SHOW: 'не пришли',
    LEFT: 'гости ушли',
  };

  app.patch('/api/admin/reservations/:id', requireAdmin, async (req, res) => {
    const parsed = z
      .object({
        status: z.enum(RESERVATION_STATUSES).optional(),
        tables: z.array(z.number().int().positive()).max(30).optional(),
        name: z.string().trim().min(1).max(80).optional(),
        phone: z.string().trim().min(5).max(30).regex(/^[0-9+()\-\s]+$/).optional(),
        guests: z.number().int().min(1).max(60).optional(),
        comment: z.string().trim().max(500).optional(),
        lang: z.enum(['ru', 'ky', 'en', 'zh']).optional(),
        start: z.string().datetime({ offset: true }).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Некорректные данные брони.' });
    try {
      const id = param(req, 'id');
      const current = await prisma.reservation.findUnique({ where: { id } });
      if (!current) return res.status(404).json({ error: 'Бронь не найдена.' });
      const startsAt = parsed.data.start ? new Date(parsed.data.start) : current.startsAt;
      const nextTables = parsed.data.tables ? [...new Set(parsed.data.tables)].sort((a, b) => a - b) : current.tableNumbers;
      const nextStatus = parsed.data.status ?? current.status;
      if ((parsed.data.tables || parsed.data.start) && !FREEING_STATUSES.includes(nextStatus)) {
        const busy = new Set(await busyTables(startsAt, current.durationMin, id));
        if (nextTables.some((n) => busy.has(n))) {
          return res.status(409).json({ error: 'Один из столов уже занят другой бронью на это время.' });
        }
      }
      // Вернуть бронь в работу можно, только если её столы никто не занял.
      if (parsed.data.status && FREEING_STATUSES.includes(current.status) && !FREEING_STATUSES.includes(nextStatus)) {
        const busy = new Set(await busyTables(startsAt, current.durationMin, id));
        if (nextTables.some((n) => busy.has(n))) {
          return res.status(409).json({ error: 'Столы этой брони уже заняты. Выберите другие столы.' });
        }
      }
      await prisma.reservation.update({
        where: { id },
        data: {
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...(parsed.data.tables ? { tableNumbers: nextTables } : {}),
          ...(parsed.data.name ? { name: parsed.data.name } : {}),
          ...(parsed.data.phone ? { phone: parsed.data.phone } : {}),
          ...(parsed.data.guests ? { guests: parsed.data.guests } : {}),
          ...(parsed.data.comment !== undefined ? { comment: parsed.data.comment } : {}),
          ...(parsed.data.lang ? { lang: parsed.data.lang } : {}),
          ...(parsed.data.start ? { startsAt } : {}),
        },
      });
      if (parsed.data.status && parsed.data.status !== current.status) {
        void logActivity('Администратор', 'reservation.status', `Бронь ${current.name}: ${STATUS_RU[parsed.data.status]}`, current.tableNumbers[0] ?? null);
      }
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
