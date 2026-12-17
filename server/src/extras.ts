import type { Express, RequestHandler } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from './db.js';
import { logActivity } from './activity.js';
import { isDemoMode, resetDemoData } from './demo.js';
import { RESTAURANT_SERVER } from './restaurant.js';

/**
 * Внешний вид сайта, отчёты, журнал действий, заказы для администратора, демо-режим.
 * Подключается одной строкой: registerExtraRoutes(app, requireAdmin).
 */

const MS_DAY = 24 * 60 * 60_000;
const BISHKEK_OFFSET_MS = 6 * 60 * 60_000;

/* ───────── Внешний вид ───────── */

export const THEME_IDS = [
  'light', 'dark', 'bright', 'strict', 'sea', 'forest', 'soft', 'coffee', 'neon',
  'hotpot', 'sushi', 'kazan', 'chaikhana', 'pizza', 'burger', 'grill', 'matcha',
] as const;
export const FONT_IDS = ['manrope', 'inter', 'montserrat', 'nunito', 'comfortaa', 'playfair', 'lora', 'roboto-slab', 'unbounded'] as const;
export const CARD_STYLES = ['list', 'grid', 'large', 'compact', 'nophoto'] as const;
export const HOME_VIEWS = ['cards', 'book', 'list'] as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const appearanceSchema = z.object({
  theme: z.enum(THEME_IDS).default('light'),
  primary: hex.nullable().default(null),
  accent: hex.nullable().default(null),
  font: z.enum(FONT_IDS).default('manrope'),
  cardStyle: z.enum(CARD_STYLES).default('grid'),
  homeView: z.enum(HOME_VIEWS).default('list'),
  logoUrl: z.string().trim().max(1000).default(''),
  coverUrl: z.string().trim().max(1000).default(''),
});
export type Appearance = z.infer<typeof appearanceSchema>;
const DEFAULT_APPEARANCE: Appearance = appearanceSchema.parse({});

async function readSetting<T>(key: string): Promise<T | null> {
  const row = await prisma.setting.findUnique({ where: { key } });
  return (row?.value as T | undefined) ?? null;
}
const writeSetting = (key: string, value: Prisma.InputJsonValue) =>
  prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });

/* ───────── Отчёты ───────── */

const reportConfigSchema = z.object({
  /** Номер WhatsApp, куда отправлять дневной отчёт (цифры, с кодом страны). */
  phone: z.string().trim().max(30).regex(/^[0-9+()\-\s]*$/).default(''),
});

function dayRange(dateStr: string): { from: Date; to: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const startUtc = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(startUtc)) return null;
  const from = new Date(startUtc - BISHKEK_OFFSET_MS);
  return { from, to: new Date(from.getTime() + MS_DAY) };
}
const todayBishkek = () => new Date(Date.now() + BISHKEK_OFFSET_MS).toISOString().slice(0, 10);
const fmt = (n: number) => n.toLocaleString('ru-RU');

async function buildDailyReport(dateStr: string) {
  const range = dayRange(dateStr);
  if (!range) return null;
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: range.from, lt: range.to } },
    include: { items: true, waiter: { select: { displayName: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const [reservations, activity] = await Promise.all([
    prisma.reservation.findMany({ where: { startsAt: { gte: range.from, lt: range.to } } }),
    prisma.activityLog.count({ where: { createdAt: { gte: range.from, lt: range.to } } }),
  ]);
  const active = orders.filter((o) => o.orderStatus !== 'CANCELLED');
  const revenue = active.reduce((sum, o) => sum + o.totalKgs, 0);
  const byWaiter = new Map<string, { orders: number; total: number }>();
  const byDish = new Map<string, { qty: number; total: number }>();
  for (const order of active) {
    const name = order.waiter?.displayName ?? 'Без официанта';
    const w = byWaiter.get(name) ?? { orders: 0, total: 0 };
    w.orders += 1;
    w.total += order.totalKgs;
    byWaiter.set(name, w);
    for (const item of order.items) {
      const d = byDish.get(item.nameRu) ?? { qty: 0, total: 0 };
      d.qty += item.quantity;
      d.total += item.lineTotalKgs;
      byDish.set(item.nameRu, d);
    }
  }
  const topDishes = [...byDish.entries()].sort((a, b) => b[1].qty - a[1].qty).slice(0, 10).map(([name, v]) => ({ name, ...v }));
  const waiters = [...byWaiter.entries()].sort((a, b) => b[1].total - a[1].total).map(([name, v]) => ({ name, ...v }));
  const summary = {
    date: dateStr,
    orders: active.length,
    cancelled: orders.length - active.length,
    revenue,
    average: active.length ? Math.round(revenue / active.length) : 0,
    reservations: reservations.filter((r) => !['CANCELLED', 'NO_SHOW'].includes(r.status)).length,
    noShow: reservations.filter((r) => r.status === 'NO_SHOW').length,
    waiters,
    topDishes,
    activity,
  };
  const text = [
    `Отчёт за ${dateStr} — ${RESTAURANT_SERVER.name}`,
    '',
    `Заказов: ${summary.orders} (отменено: ${summary.cancelled})`,
    `Выручка: ${fmt(revenue)} сом`,
    `Средний чек: ${fmt(summary.average)} сом`,
    `Броней: ${summary.reservations}, не пришли: ${summary.noShow}`,
    ...(waiters.length ? ['', 'Официанты:', ...waiters.map((w) => `• ${w.name}: ${w.orders} зак., ${fmt(w.total)} сом`)] : []),
    ...(topDishes.length ? ['', 'Популярное:', ...topDishes.slice(0, 5).map((d) => `• ${d.name} — ${d.qty} шт.`)] : []),
  ].join('\n');
  return { ...summary, text };
}

export function registerExtraRoutes(app: Express, requireAdmin: RequestHandler): void {
  /* ───────── Внешний вид ───────── */

  app.get('/api/appearance', async (_req, res) => {
    try {
      const saved = await readSetting<unknown>('appearance');
      const parsed = appearanceSchema.safeParse(saved ?? {});
      res.setHeader('Cache-Control', 'no-cache');
      res.json(parsed.success ? parsed.data : DEFAULT_APPEARANCE);
    } catch (error) {
      console.error('appearance.get', error);
      res.json(DEFAULT_APPEARANCE);
    }
  });

  app.put('/api/admin/appearance', requireAdmin, async (req, res) => {
    const parsed = appearanceSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Проверьте тему, цвета, шрифт и картинки.' });
    try {
      await writeSetting('appearance', parsed.data);
      void logActivity('Администратор', 'appearance.save', 'Изменён внешний вид сайта');
      res.json(parsed.data);
    } catch (error) {
      console.error('appearance.put', error);
      res.status(500).json({ error: 'Не удалось сохранить внешний вид.' });
    }
  });

  app.delete('/api/admin/appearance', requireAdmin, async (_req, res) => {
    try {
      await prisma.setting.deleteMany({ where: { key: 'appearance' } });
      void logActivity('Администратор', 'appearance.reset', 'Внешний вид сброшен на стандартный');
      res.json(DEFAULT_APPEARANCE);
    } catch (error) {
      console.error('appearance.reset', error);
      res.status(500).json({ error: 'Не удалось сбросить внешний вид.' });
    }
  });

  /* ───────── Отчёты ───────── */

  app.get('/api/admin/reports/config', requireAdmin, async (_req, res) => {
    const saved = await readSetting<unknown>('report').catch(() => null);
    const parsed = reportConfigSchema.safeParse(saved ?? {});
    res.json(parsed.success ? parsed.data : { phone: '' });
  });

  app.put('/api/admin/reports/config', requireAdmin, async (req, res) => {
    const parsed = reportConfigSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Проверьте номер телефона.' });
    try {
      await writeSetting('report', parsed.data);
      res.json(parsed.data);
    } catch (error) {
      console.error('reports.config', error);
      res.status(500).json({ error: 'Не удалось сохранить настройки отчёта.' });
    }
  });

  app.get('/api/admin/reports/daily', requireAdmin, async (req, res) => {
    try {
      const report = await buildDailyReport(typeof req.query.date === 'string' ? req.query.date : todayBishkek());
      if (!report) return res.status(400).json({ error: 'Укажите дату в формате ГГГГ-ММ-ДД.' });
      res.setHeader('Cache-Control', 'no-store');
      res.json(report);
    } catch (error) {
      console.error('reports.daily', error);
      res.status(500).json({ error: 'Не удалось собрать отчёт.' });
    }
  });

  // «Отправка» отчёта: сервер готовит текст и ссылку WhatsApp на номер из настроек, администратор нажимает «Отправить».
  app.post('/api/admin/reports/daily/send', requireAdmin, async (req, res) => {
    try {
      const date = typeof req.body?.date === 'string' ? req.body.date : todayBishkek();
      const report = await buildDailyReport(date);
      if (!report) return res.status(400).json({ error: 'Укажите дату в формате ГГГГ-ММ-ДД.' });
      const config = reportConfigSchema.safeParse(await readSetting<unknown>('report').catch(() => null));
      const phone = (config.success ? config.data.phone : '').replace(/\D/g, '');
      if (!phone) return res.status(409).json({ error: 'Сначала укажите номер WhatsApp для отчётов.' });
      void logActivity('Администратор', 'report.send', `Отчёт за ${date} подготовлен к отправке`);
      res.json({ url: `https://wa.me/${phone}?text=${encodeURIComponent(report.text)}`, text: report.text });
    } catch (error) {
      console.error('reports.send', error);
      res.status(500).json({ error: 'Не удалось подготовить отчёт.' });
    }
  });

  /* ───────── Журнал и заказы ───────── */

  app.get('/api/admin/activity', requireAdmin, async (req, res) => {
    try {
      const limit = Math.min(300, Math.max(1, Number(req.query.limit) || 100));
      const rows = await prisma.activityLog.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        items: rows.map((r) => ({ id: r.id, at: r.createdAt.toISOString(), actor: r.actor, kind: r.kind, message: r.message, table: r.tableNumber })),
      });
    } catch (error) {
      console.error('admin.activity', error);
      res.status(500).json({ error: 'Не удалось загрузить журнал.' });
    }
  });

  app.get('/api/admin/orders', requireAdmin, async (req, res) => {
    try {
      const range = dayRange(typeof req.query.date === 'string' ? req.query.date : todayBishkek());
      if (!range) return res.status(400).json({ error: 'Укажите дату в формате ГГГГ-ММ-ДД.' });
      const orders = await prisma.order.findMany({
        where: { createdAt: { gte: range.from, lt: range.to } },
        include: { items: { orderBy: { id: 'asc' } }, waiter: { select: { displayName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 500,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        orders: orders.map((o) => ({
          id: o.id,
          number: o.publicNumber,
          table: o.tableNumber,
          waiter: o.waiter?.displayName ?? '',
          status: o.orderStatus,
          total: o.totalKgs,
          comment: o.customerComment,
          createdAt: o.createdAt.toISOString(),
          items: o.items.map((i) => ({ name: i.nameRu, qty: i.quantity, price: i.unitPriceKgs, served: i.served })),
        })),
      });
    } catch (error) {
      console.error('admin.orders', error);
      res.status(500).json({ error: 'Не удалось загрузить заказы.' });
    }
  });

  /* ───────── Демо-режим ───────── */

  app.get('/api/admin/demo', requireAdmin, (_req, res) => res.json({ demo: isDemoMode() }));

  app.post('/api/admin/demo-reset', requireAdmin, async (_req, res) => {
    if (!isDemoMode()) return res.status(403).json({ error: 'Демо-режим выключен (DEMO_MODE=true на сервере).' });
    try {
      await resetDemoData();
      res.json({ ok: true });
    } catch (error) {
      console.error('admin.demo.reset', error);
      res.status(500).json({ error: 'Не удалось сбросить демо.' });
    }
  });
}
