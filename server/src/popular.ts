import type { Express, RequestHandler } from 'express';
import { z } from 'zod';
import { prisma } from './db.js';
import { logActivity } from './activity.js';

/**
 * Раздел «Популярное» (топ-5). Режим «auto» — пять самых заказываемых блюд за 30 дней
 * (если заказов мало, добираются блюда со значком «Хит»); режим «manual» — пять блюд, выбранных администратором.
 */

const LIMIT = 5;
const PopularConfig = z.object({ mode: z.enum(['auto', 'manual']).default('auto'), ids: z.array(z.string().min(1).max(100)).max(LIMIT).default([]) });
type Config = z.infer<typeof PopularConfig>;

async function readConfig(): Promise<Config> {
  const row = await prisma.setting.findUnique({ where: { key: 'popular' } });
  const parsed = PopularConfig.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : { mode: 'auto', ids: [] };
}

/** Идентификатор блюда, как в /api/menu. */
const menuId = (p: { id: string; externalId: string | null }) => p.externalId ?? p.id;

async function autoTop(): Promise<string[]> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60_000);
  const grouped = await prisma.orderItem.groupBy({
    by: ['productId'],
    where: { order: { createdAt: { gte: since }, orderStatus: { not: 'CANCELLED' } } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: LIMIT * 3,
  });
  const products = await prisma.product.findMany({
    where: { active: true, category: { active: true }, id: { in: grouped.map((g) => g.productId) } },
    select: { id: true, externalId: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  const ids: string[] = [];
  for (const g of grouped) {
    const p = byId.get(g.productId);
    if (p && ids.length < LIMIT) ids.push(menuId(p));
  }
  if (ids.length < LIMIT) {
    const hits = await prisma.product.findMany({
      where: { active: true, popular: true, category: { active: true } },
      orderBy: [{ sortOrder: 'asc' }],
      select: { id: true, externalId: true },
      take: LIMIT * 2,
    });
    for (const p of hits) {
      if (ids.length < LIMIT && !ids.includes(menuId(p))) ids.push(menuId(p));
    }
  }
  return ids;
}

/** Только существующие и видимые блюда, в заданном порядке. */
async function onlyVisible(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const products = await prisma.product.findMany({
    where: { active: true, category: { active: true }, OR: [{ id: { in: ids } }, { externalId: { in: ids } }] },
    select: { id: true, externalId: true },
  });
  const visible = new Set(products.map(menuId));
  return ids.filter((id) => visible.has(id));
}

export function registerPopularRoutes(app: Express, requireAdmin: RequestHandler): void {
  app.get('/api/popular', async (_req, res) => {
    try {
      const config = await readConfig();
      const ids = config.mode === 'manual' ? await onlyVisible(config.ids) : await autoTop();
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json({ ids });
    } catch (error) {
      console.error('popular.get', error);
      res.status(503).json({ error: 'Не удалось загрузить популярное.' });
    }
  });

  app.get('/api/admin/popular', requireAdmin, async (_req, res) => {
    try {
      const config = await readConfig();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ mode: config.mode, ids: await onlyVisible(config.ids), auto: await autoTop() });
    } catch (error) {
      console.error('admin.popular.get', error);
      res.status(500).json({ error: 'Не удалось загрузить настройки.' });
    }
  });

  app.put('/api/admin/popular', requireAdmin, async (req, res) => {
    const parsed = PopularConfig.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Выберите не больше 5 блюд.' });
    try {
      const ids = [...new Set(parsed.data.ids)];
      const value = { mode: parsed.data.mode, ids: await onlyVisible(ids) };
      await prisma.setting.upsert({ where: { key: 'popular' }, create: { key: 'popular', value }, update: { value } });
      void logActivity('Администратор', 'popular.save', value.mode === 'manual' ? 'Популярное: выбор вручную' : 'Популярное: автоматически по заказам');
      res.json({ mode: value.mode, ids: value.ids, auto: await autoTop() });
    } catch (error) {
      console.error('admin.popular.put', error);
      res.status(500).json({ error: 'Не удалось сохранить.' });
    }
  });
}
