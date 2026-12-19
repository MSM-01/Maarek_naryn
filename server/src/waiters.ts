import { createHash, randomBytes } from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from './db.js';
import { logActivity } from './activity.js';
import { noteTableStatus } from './shifts.js';
import { priceLine, splitKey } from './variants.js';
import { StockError, applyStockDeltas, stockBodySchema, stockData } from './stock.js';

/**
 * Аккаунты официантов, зал (столы), заказы официанта.
 * Подключается одной строкой: registerWaiterRoutes(app, requireAdmin).
 */

const waiterCookie = 'qrmenu_waiter';
const WAITER_SESSION_MS = 14 * 60 * 60 * 1000;
const TABLE_STATUSES = ['FREE', 'PREPARING', 'BUSY', 'RESERVED'] as const;

export const TABLE_STATUS_RU = { FREE: 'свободен', PREPARING: 'готовится', BUSY: 'занят', RESERVED: 'забронирован' } as const;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function readWaiterToken(req: Request): string | undefined {
  const entry = (req.headers.cookie?.split(';') ?? [])
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${waiterCookie}=`));
  return entry?.slice(waiterCookie.length + 1);
}

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/api/waiter',
});

interface WaiterInfo {
  id: string;
  displayName: string;
}

const requireWaiter: RequestHandler = async (req, res, next) => {
  const token = readWaiterToken(req);
  if (!token) return res.status(401).json({ error: 'Требуется вход официанта.' });
  try {
    const session = await prisma.waiterSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { waiter: { select: { id: true, displayName: true, active: true } } },
    });
    if (!session || session.expiresAt <= new Date() || !session.waiter.active) {
      return res.status(401).json({ error: 'Сессия истекла. Войдите снова.' });
    }
    res.locals.waiter = { id: session.waiter.id, displayName: session.waiter.displayName } satisfies WaiterInfo;
    next();
  } catch (error) {
    console.error('waiter.session.lookup', error);
    res.status(500).json({ error: 'Не удалось проверить сессию.' });
  }
};

const waiterOf = (res: Response) => res.locals.waiter as WaiterInfo;

function routeParam(req: Request, name: string): string {
  const value = req.params[name];
  return typeof value === 'string' ? value : '';
}

const orderInclude = {
  items: { orderBy: { id: 'asc' as const } },
  waiter: { select: { displayName: true } },
};

type OrderWithRelations = Awaited<ReturnType<typeof loadOrder>>;
async function loadOrder(id: string) {
  return prisma.order.findUnique({ where: { id }, include: orderInclude });
}

function serializeOrder(order: NonNullable<OrderWithRelations>) {
  return {
    id: order.id,
    ref: order.sourceRef,
    number: order.publicNumber,
    table: order.tableNumber,
    comment: order.customerComment,
    total: order.totalKgs,
    status: order.orderStatus,
    createdAt: order.createdAt,
    waiter: order.waiter?.displayName ?? '',
    items: order.items.map((item) => ({
      id: item.id,
      productKey: (item.externalProductId ?? item.productId) + (item.variantKey ? `~${item.variantKey}` : ''),
      name: item.nameRu,
      qty: item.quantity,
      price: item.unitPriceKgs,
      sum: item.lineTotalKgs,
      served: item.served,
    })),
  };
}

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9._-]+$/);

const createWaiterSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  username: usernameSchema,
  password: z.string().min(6).max(100),
  active: z.boolean().optional().default(true),
});

const updateWaiterSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  username: usernameSchema,
  password: z.string().max(100).optional().default(''),
  active: z.boolean(),
});

const orderBodySchema = z.object({
  tableNumber: z.number().int().positive(),
  comment: z.string().max(500).optional().default(''),
  sourceRef: z.string().min(1).max(200).optional(),
  orderId: z.string().min(1).max(100).optional(),
  items: z
    .array(z.object({ productId: z.string().min(1).max(100), quantity: z.number().int().min(1).max(99) }))
    .min(1)
    .max(50),
});

export function registerWaiterRoutes(app: Express, requireAdmin: RequestHandler): void {
  /* ───────── Администратор: аккаунты официантов ───────── */

  const waiterSelect = { id: true, username: true, displayName: true, active: true, createdAt: true };

  app.get('/api/admin/waiters', requireAdmin, async (_req, res) => {
    try {
      const waiters = await prisma.waiter.findMany({ select: waiterSelect, orderBy: { displayName: 'asc' } });
      res.json({ waiters });
    } catch (error) {
      console.error('admin.waiters.list', error);
      res.status(500).json({ error: 'Не удалось загрузить официантов.' });
    }
  });

  app.post('/api/admin/waiters', requireAdmin, async (req, res) => {
    const parsed = createWaiterSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Проверьте поля: имя, логин (a-z, 0-9, . _ -, от 3 символов) и пароль (от 6 символов).' });
    }
    try {
      if (await prisma.waiter.findUnique({ where: { username: parsed.data.username } })) {
        return res.status(409).json({ error: 'Такой логин уже занят.' });
      }
      const passwordHash = await bcrypt.hash(parsed.data.password, 10);
      const waiter = await prisma.waiter.create({
        data: {
          displayName: parsed.data.displayName,
          username: parsed.data.username,
          active: parsed.data.active,
          passwordHash,
        },
        select: waiterSelect,
      });
      res.status(201).json(waiter);
    } catch (error) {
      console.error('admin.waiters.create', error);
      res.status(500).json({ error: 'Не удалось создать аккаунт.' });
    }
  });

  app.put('/api/admin/waiters/:id', requireAdmin, async (req, res) => {
    const id = routeParam(req, 'id');
    const parsed = updateWaiterSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Проверьте имя, логин и пароль (не короче 6 символов).' });
    if (parsed.data.password && parsed.data.password.length < 6) {
      return res.status(400).json({ error: 'Пароль не короче 6 символов.' });
    }
    try {
      const current = await prisma.waiter.findUnique({ where: { id } });
      if (!current) return res.status(404).json({ error: 'Аккаунт не найден.' });
      const taken = await prisma.waiter.findFirst({ where: { username: parsed.data.username, NOT: { id } } });
      if (taken) return res.status(409).json({ error: 'Такой логин уже занят.' });
      const newPassword = parsed.data.password.trim() ? parsed.data.password : '';
      const waiter = await prisma.waiter.update({
        where: { id },
        data: {
          displayName: parsed.data.displayName,
          username: parsed.data.username,
          active: parsed.data.active,
          ...(newPassword ? { passwordHash: await bcrypt.hash(newPassword, 10) } : {}),
        },
        select: waiterSelect,
      });
      if (newPassword || !parsed.data.active) await prisma.waiterSession.deleteMany({ where: { waiterId: id } });
      res.json(waiter);
    } catch (error) {
      console.error('admin.waiters.update', error);
      res.status(500).json({ error: 'Не удалось сохранить аккаунт.' });
    }
  });

  // Вход администратора под официантом (для проверки его вида). Сессия обычная, 14 часов.
  app.post('/api/admin/waiters/:id/impersonate', requireAdmin, async (req, res) => {
    try {
      const waiter = await prisma.waiter.findUnique({ where: { id: routeParam(req, 'id') } });
      if (!waiter) return res.status(404).json({ error: 'Официант не найден.' });
      if (!waiter.active) return res.status(409).json({ error: 'Аккаунт отключён. Сначала включите его.' });
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + WAITER_SESSION_MS);
      await prisma.waiterSession.create({ data: { waiterId: waiter.id, tokenHash: hashToken(token), expiresAt } });
      res.cookie(waiterCookie, token, { ...cookieOptions(), expires: expiresAt });
      void logActivity('Администратор', 'waiter.impersonate', `Вход под официантом ${waiter.displayName}`);
      res.json({ displayName: waiter.displayName });
    } catch (error) {
      console.error('admin.waiters.impersonate', error);
      res.status(500).json({ error: 'Не удалось войти под официантом.' });
    }
  });

  app.delete('/api/admin/waiters/:id', requireAdmin, async (req, res) => {
    try {
      await prisma.waiter.delete({ where: { id: routeParam(req, 'id') } });
      res.status(204).end();
    } catch {
      res.status(404).json({ error: 'Аккаунт не найден.' });
    }
  });

  /* ───────── Официант: вход ───────── */

  const waiterLoginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Слишком много попыток входа. Попробуйте позже.' },
  });

  app.post('/api/waiter/login', waiterLoginLimiter, async (req, res) => {
    const parsed = z
      .object({ username: z.string().trim().toLowerCase().min(1).max(80), password: z.string().min(1).max(200) })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Укажите логин и пароль.' });
    try {
      const waiter = await prisma.waiter.findUnique({ where: { username: parsed.data.username } });
      const valid = waiter ? await bcrypt.compare(parsed.data.password, waiter.passwordHash) : false;
      if (!waiter || !valid) return res.status(401).json({ error: 'Неверный логин или пароль.' });
      if (!waiter.active) return res.status(403).json({ error: 'Аккаунт отключён. Обратитесь к администратору.' });
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + WAITER_SESSION_MS);
      await prisma.waiterSession.create({ data: { waiterId: waiter.id, tokenHash: hashToken(token), expiresAt } });
      await prisma.waiterSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      res.cookie(waiterCookie, token, { ...cookieOptions(), expires: expiresAt });
      res.json({ displayName: waiter.displayName });
    } catch (error) {
      console.error('waiter.login', error);
      res.status(500).json({ error: 'Не удалось выполнить вход.' });
    }
  });

  app.get('/api/waiter/session', requireWaiter, (_req, res) => {
    res.json({ displayName: waiterOf(res).displayName });
  });

  app.post('/api/waiter/logout', requireWaiter, async (req, res) => {
    const token = readWaiterToken(req);
    try {
      if (token) await prisma.waiterSession.deleteMany({ where: { tokenHash: hashToken(token) } });
      res.clearCookie(waiterCookie, cookieOptions());
      res.status(204).end();
    } catch (error) {
      console.error('waiter.logout', error);
      res.status(500).json({ error: 'Не удалось завершить сессию.' });
    }
  });

  /* ───────── Официант: столы ───────── */

  app.get('/api/waiter/tables', requireWaiter, async (_req, res) => {
    try {
      const tables = await prisma.diningTable.findMany({ where: { active: true }, orderBy: { number: 'asc' } });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        tables: tables.map((t) => ({
          number: t.number,
          status: t.hallStatus,
          name: t.name ?? '',
          seatsMin: t.seatsMin,
          seatsMax: t.seatsMax,
        })),
      });
    } catch (error) {
      console.error('waiter.tables', error);
      res.status(500).json({ error: 'Не удалось загрузить столы.' });
    }
  });

  app.patch('/api/waiter/tables/:number', requireWaiter, async (req, res) => {
    const number = Number(routeParam(req, 'number'));
    const parsed = z.object({ status: z.enum(TABLE_STATUSES) }).safeParse(req.body);
    if (!Number.isInteger(number) || !parsed.success) return res.status(400).json({ error: 'Некорректное состояние стола.' });
    try {
      const result = await prisma.diningTable.updateMany({ where: { number, active: true }, data: { hallStatus: parsed.data.status } });
      if (result.count === 0) return res.status(404).json({ error: 'Стол не найден.' });
      void noteTableStatus(number, parsed.data.status);
      void logActivity(waiterOf(res).displayName, 'table.status', `Стол ${number}: ${TABLE_STATUS_RU[parsed.data.status]}`, number);
      res.json({ number, status: parsed.data.status });
    } catch (error) {
      console.error('waiter.tables.patch', error);
      res.status(500).json({ error: 'Не удалось изменить стол.' });
    }
  });

  /* ───────── Официант: наличие блюд ───────── */

  app.patch('/api/waiter/products/:id/stock', requireWaiter, async (req, res) => {
    const id = routeParam(req, 'id');
    const parsed = stockBodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Укажите «есть», «нет» или остаток числом.' });
    try {
      // В меню у блюда id — внешний (externalId), поэтому ищем и по нему.
      const found = await prisma.product.findFirst({ where: { OR: [{ id }, { externalId: id }] }, select: { id: true } });
      if (!found) return res.status(404).json({ error: 'Блюдо не найдено.' });
      const product = await prisma.product.update({ where: { id: found.id }, data: stockData(parsed.data), select: { nameRu: true, available: true, stock: true } });
      const label = parsed.data.mode === 'count' ? `осталось ${parsed.data.count}` : parsed.data.mode === 'in' ? 'есть в наличии' : 'нет в наличии';
      void logActivity(waiterOf(res).displayName, 'product.stock', `Блюдо «${product.nameRu}»: ${label}`, null);
      res.json({ id, available: product.available, stock: product.stock });
    } catch (error) {
      console.error('waiter.product.stock', error);
      res.status(404).json({ error: 'Блюдо не найдено.' });
    }
  });

  /* ───────── Официант: заказы ───────── */

  app.get('/api/waiter/orders', requireWaiter, async (req, res) => {
    try {
      const all = req.query.all === '1';
      const orders = await prisma.order.findMany({
        where: {
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          ...(all ? { waiterId: { not: null } } : { waiterId: waiterOf(res).id }),
        },
        include: orderInclude,
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ orders: orders.map(serializeOrder) });
    } catch (error) {
      console.error('waiter.orders.list', error);
      res.status(500).json({ error: 'Не удалось загрузить заказы.' });
    }
  });

  app.post('/api/waiter/orders', requireWaiter, async (req, res) => {
    const parsed = orderBodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Проверьте стол и блюда заказа.' });
    const waiter = waiterOf(res);
    const { tableNumber, comment, sourceRef, orderId } = parsed.data;

    try {
      // Одно блюдо (в одном размере) несколько раз — одна строка (не больше 99).
      const quantities = new Map<string, number>();
      for (const item of parsed.data.items) {
        quantities.set(item.productId, Math.min(99, (quantities.get(item.productId) ?? 0) + item.quantity));
      }
      const keys = [...new Set([...quantities.keys()].map((key) => splitKey(key).productKey))];
      const products = await prisma.product.findMany({
        where: { active: true, OR: [{ id: { in: keys } }, { externalId: { in: keys } }] },
      });
      const byKey = new Map<string, (typeof products)[number]>();
      for (const product of products) {
        byKey.set(product.id, product);
        if (product.externalId) byKey.set(product.externalId, product);
      }
      if (keys.some((key) => !byKey.has(key))) {
        return res.status(409).json({ error: 'Некоторых блюд из заказа нет в меню. Обновите страницу и попробуйте снова.' });
      }

      const table = await prisma.diningTable.findFirst({ where: { number: tableNumber, active: true } });
      if (!table) return res.status(400).json({ error: 'Такого стола нет.' });

      // Находим заказ для обновления: по orderId (своя правка) или по sourceRef (повторное сканирование QR).
      let existing = null as Awaited<ReturnType<typeof prisma.order.findUnique>>;
      if (orderId) {
        existing = await prisma.order.findFirst({ where: { id: orderId, waiterId: waiter.id } });
        if (!existing) return res.status(404).json({ error: 'Заказ не найден.' });
        if (existing.orderStatus !== 'CREATED') {
          return res.status(409).json({ error: 'Изменить можно только принятый заказ (не выданный и не отменённый).' });
        }
      } else if (sourceRef) {
        const byRef = await prisma.order.findUnique({ where: { sourceRef }, include: { waiter: { select: { displayName: true } } } });
        if (byRef) {
          if (byRef.waiterId !== waiter.id) {
            return res.status(409).json({ error: `Этот заказ уже принял ${byRef.waiter?.displayName ?? 'другой официант'}.` });
          }
          existing = byRef;
        }
      }

      // Заказ, набранный официантом вручную, — только доступные блюда.
      if (!existing && !sourceRef) {
        const unavailable = products.find((product) => !product.available);
        if (unavailable) return res.status(409).json({ error: `Блюда «${unavailable.nameRu}» сейчас нет в наличии.` });
      }

      const unique = new Map<string, { productId: string; externalProductId: string | null; nameRu: string; nameEn: string; price: number; variantKey: string | null; qty: number }>();
      for (const [key, qty] of quantities) {
        const { productKey, variantId } = splitKey(key);
        const product = byKey.get(productKey)!;
        const priced = priceLine(product, variantId);
        if (!priced) return res.status(409).json({ error: `Для блюда «${product.nameRu}» выберите размер. Обновите страницу и попробуйте снова.` });
        const uniqueKey = `${product.id}~${priced.variantKey ?? ''}`;
        const prev = unique.get(uniqueKey);
        unique.set(uniqueKey, {
          productId: product.id,
          externalProductId: product.externalId,
          nameRu: priced.nameRu,
          nameEn: priced.nameEn,
          price: priced.price,
          variantKey: priced.variantKey,
          qty: Math.min(99, (prev?.qty ?? 0) + qty),
        });
      }
      const lines = [...unique.values()].map((line) => ({
        productId: line.productId,
        externalProductId: line.externalProductId,
        nameRu: line.nameRu,
        nameEn: line.nameEn,
        variantKey: line.variantKey,
        quantity: line.qty,
        unitPriceKgs: line.price,
        lineTotalKgs: line.price * line.qty,
      }));
      const total = lines.reduce((sum, line) => sum + line.lineTotalKgs, 0);

      // Сколько порций каждого блюда в заказе (все размеры вместе) — для учёта остатков.
      const newQty = new Map<string, number>();
      for (const line of lines) newQty.set(line.productId, (newQty.get(line.productId) ?? 0) + line.quantity);
      const names = new Map(products.map((p) => [p.id, p.nameRu]));

      const saved = await prisma.$transaction(async (tx) => {
        // Остаток меняется на разницу: новый заказ списывает всё, правка — только добавленное (убранное возвращается).
        const deltas = new Map<string, number>();
        for (const [id, qty] of newQty) deltas.set(id, -qty);
        if (existing) {
          for (const item of await tx.orderItem.findMany({ where: { orderId: existing.id }, select: { productId: true, quantity: true } })) {
            deltas.set(item.productId, (deltas.get(item.productId) ?? 0) + item.quantity);
          }
        }
        await applyStockDeltas(tx, deltas, names);
        if (existing) {
          const served = new Set(
            (await tx.orderItem.findMany({ where: { orderId: existing.id, served: true }, select: { productId: true, variantKey: true } })).map(
              (i) => `${i.productId}~${i.variantKey ?? ''}`,
            ),
          );
          await tx.orderItem.deleteMany({ where: { orderId: existing.id } });
          await tx.order.update({
            where: { id: existing.id },
            data: {
              tableId: table.id,
              tableNumber: table.number,
              customerComment: comment,
              subtotalKgs: total,
              totalKgs: total,
              items: { create: lines.map((line) => ({ ...line, served: served.has(`${line.productId}~${line.variantKey ?? ''}`) })) },
            },
          });
          if (existing.tableNumber && existing.tableNumber !== table.number) {
            const stillBusy = await tx.order.count({
              where: { tableNumber: existing.tableNumber, orderStatus: 'CREATED', NOT: { id: existing.id } },
            });
            if (stillBusy === 0) await tx.diningTable.updateMany({ where: { number: existing.tableNumber }, data: { hallStatus: 'FREE' } });
          }
          await tx.diningTable.update({ where: { id: table.id }, data: { hallStatus: 'BUSY' } });
          return { id: existing.id, created: false };
        }
        const order = await tx.order.create({
          data: {
            publicNumber: `W-${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString('hex').toUpperCase()}`,
            tableId: table.id,
            tableNumber: table.number,
            customerComment: comment,
            subtotalKgs: total,
            totalKgs: total,
            orderStatus: 'CREATED',
            waiterId: waiter.id,
            sourceRef: sourceRef ?? null,
            items: { create: lines },
          },
        });
        await tx.diningTable.update({ where: { id: table.id }, data: { hallStatus: 'BUSY' } });
        return { id: order.id, created: true };
      });

      const order = await loadOrder(saved.id);
      void noteTableStatus(table.number, 'BUSY');
      if (existing?.tableNumber && existing.tableNumber !== table.number) {
        const stillBusy = await prisma.order.count({ where: { tableNumber: existing.tableNumber, orderStatus: 'CREATED' } });
        if (stillBusy === 0) void noteTableStatus(existing.tableNumber, 'FREE');
      }
      void logActivity(
        waiter.displayName,
        saved.created ? 'order.created' : 'order.updated',
        `${saved.created ? 'Принят заказ' : 'Изменён заказ'} ${order!.publicNumber} на ${order!.totalKgs} сом`,
        table.number,
      );
      res.status(saved.created ? 201 : 200).json(serializeOrder(order!));
    } catch (error) {
      if (error instanceof StockError) return res.status(409).json({ error: error.message });
      console.error('waiter.orders.save', error);
      res.status(500).json({ error: 'Не удалось сохранить заказ.' });
    }
  });

  app.patch('/api/waiter/orders/:id', requireWaiter, async (req, res) => {
    const id = routeParam(req, 'id');
    const parsed = z.object({ status: z.enum(['CREATED', 'COMPLETED', 'CANCELLED']) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Некорректный статус заказа.' });
    try {
      const order = await prisma.order.findFirst({ where: { id, waiterId: waiterOf(res).id } });
      if (!order) return res.status(404).json({ error: 'Заказ не найден.' });
      await prisma.$transaction(async (tx) => {
        // Отмена принятого заказа возвращает порции в остаток; возврат отменённого в работу — снова списывает.
        const cancelling = order.orderStatus === 'CREATED' && parsed.data.status === 'CANCELLED';
        const reopening = order.orderStatus === 'CANCELLED' && parsed.data.status === 'CREATED';
        if (cancelling || reopening) {
          const items = await tx.orderItem.findMany({ where: { orderId: id }, select: { productId: true, quantity: true, nameRu: true } });
          const deltas = new Map<string, number>();
          const names = new Map<string, string>();
          for (const item of items) {
            deltas.set(item.productId, (deltas.get(item.productId) ?? 0) + (cancelling ? item.quantity : -item.quantity));
            names.set(item.productId, item.nameRu);
          }
          await applyStockDeltas(tx, deltas, names);
        }
        await tx.order.update({ where: { id }, data: { orderStatus: parsed.data.status } });
        if (parsed.data.status === 'COMPLETED') await tx.orderItem.updateMany({ where: { orderId: id }, data: { served: true } });
      });
      const updated = (await loadOrder(id))!;
      const label = { CREATED: 'возвращён в работу', COMPLETED: 'выдан', CANCELLED: 'отменён' }[parsed.data.status];
      void logActivity(waiterOf(res).displayName, `order.${parsed.data.status.toLowerCase()}`, `Заказ ${updated.publicNumber} ${label}`, updated.tableNumber);
      res.json(serializeOrder(updated));
    } catch (error) {
      if (error instanceof StockError) return res.status(409).json({ error: error.message });
      console.error('waiter.orders.status', error);
      res.status(500).json({ error: 'Не удалось изменить заказ.' });
    }
  });

  app.delete('/api/waiter/orders/:id', requireWaiter, async (req, res) => {
    const id = routeParam(req, 'id');
    try {
      const order = await prisma.order.findFirst({ where: { id, waiterId: waiterOf(res).id } });
      if (!order) return res.status(404).json({ error: 'Заказ не найден.' });
      if (order.orderStatus === 'CREATED') {
        return res.status(409).json({ error: 'Сначала отметьте заказ «Выдан» или отмените его.' });
      }
      await prisma.order.delete({ where: { id } });
      res.status(204).end();
    } catch (error) {
      console.error('waiter.orders.delete', error);
      res.status(500).json({ error: 'Не удалось удалить заказ.' });
    }
  });

  app.patch('/api/waiter/orders/:id/items/:itemId', requireWaiter, async (req, res) => {
    const id = routeParam(req, 'id');
    const itemId = routeParam(req, 'itemId');
    const parsed = z.object({ served: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Некорректная отметка.' });
    try {
      const order = await prisma.order.findFirst({ where: { id, waiterId: waiterOf(res).id } });
      if (!order) return res.status(404).json({ error: 'Заказ не найден.' });
      if (order.orderStatus !== 'CREATED') return res.status(409).json({ error: 'Отмечать блюда можно только в принятом заказе.' });
      const result = await prisma.orderItem.updateMany({ where: { id: itemId, orderId: id }, data: { served: parsed.data.served } });
      if (result.count === 0) return res.status(404).json({ error: 'Блюдо не найдено.' });
      res.json({ id: itemId, served: parsed.data.served });
    } catch (error) {
      console.error('waiter.orders.item', error);
      res.status(500).json({ error: 'Не удалось сохранить отметку.' });
    }
  });
}
