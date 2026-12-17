import type { Express, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from './db.js';
import { logActivity } from './activity.js';

/** Отзывы гостей об официантах. Подключается: registerReviewRoutes(app, requireAdmin). */
export function registerReviewRoutes(app: Express, requireAdmin: RequestHandler): void {
  // Список официантов для выбора на странице оценки: только имена, без логинов.
  app.get('/api/waiters', async (_req, res) => {
    try {
      const waiters = await prisma.waiter.findMany({ where: { active: true }, orderBy: { displayName: 'asc' }, select: { id: true, displayName: true } });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ waiters: waiters.map((w) => ({ id: w.id, name: w.displayName })) });
    } catch (error) {
      console.error('waiters.public', error);
      res.status(503).json({ error: 'Не удалось загрузить официантов.' });
    }
  });

  const reviewLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 6,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Слишком много отзывов. Попробуйте позже.' },
  });

  app.post('/api/reviews', reviewLimiter, async (req, res) => {
    const parsed = z
      .object({ waiterId: z.string().min(1).max(100), rating: z.number().int().min(1).max(5), comment: z.string().trim().max(500).optional().default('') })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Выберите официанта и поставьте оценку от 1 до 5.' });
    try {
      const waiter = await prisma.waiter.findFirst({ where: { id: parsed.data.waiterId, active: true } });
      if (!waiter) return res.status(404).json({ error: 'Официант не найден.' });
      await prisma.review.create({ data: parsed.data });
      void logActivity('Гость', 'review.created', `Отзыв об официанте ${waiter.displayName}: ${parsed.data.rating} из 5`);
      res.status(201).json({ ok: true });
    } catch (error) {
      console.error('reviews.create', error);
      res.status(500).json({ error: 'Не удалось отправить отзыв.' });
    }
  });

  app.get('/api/admin/reviews', requireAdmin, async (_req, res) => {
    try {
      const [reviews, waiters] = await Promise.all([
        prisma.review.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { waiter: { select: { displayName: true } } } }),
        prisma.review.groupBy({ by: ['waiterId'], _avg: { rating: true }, _count: { _all: true } }),
      ]);
      const names = new Map((await prisma.waiter.findMany({ select: { id: true, displayName: true } })).map((w) => [w.id, w.displayName]));
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        summary: waiters
          .map((w) => ({ waiterId: w.waiterId, name: names.get(w.waiterId) ?? '—', average: Math.round((w._avg.rating ?? 0) * 10) / 10, count: w._count._all }))
          .sort((a, b) => b.average - a.average),
        reviews: reviews.map((r) => ({ id: r.id, waiter: r.waiter.displayName, rating: r.rating, comment: r.comment, createdAt: r.createdAt.toISOString() })),
      });
    } catch (error) {
      console.error('admin.reviews', error);
      res.status(500).json({ error: 'Не удалось загрузить отзывы.' });
    }
  });

  app.delete('/api/admin/reviews/:id', requireAdmin, async (req, res) => {
    try {
      await prisma.review.delete({ where: { id: String(req.params.id) } });
      res.status(204).end();
    } catch {
      res.status(404).json({ error: 'Отзыв не найден.' });
    }
  });
}
