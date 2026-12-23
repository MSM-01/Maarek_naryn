import type { Express, RequestHandler } from 'express';
import { z } from 'zod';
import { prisma } from './db.js';
import { generateVapidKeys, sendPush, type VapidKeys } from './webpush.js';

/**
 * Пуш на телефон о новых бронях — только для вошедших в админку.
 * Подписка хранится вместе с сессией администратора: выход или истёкшая сессия удаляют её
 * (каскадом в базе), а рассылка идёт только по подпискам с живой сессией.
 * Подключается одной строкой: registerPushRoutes(app, requireAdmin).
 */

/** Ключ в таблице Setting, где лежат автоматически созданные ключи VAPID (если их нет в переменных окружения). */
export const VAPID_SETTING_KEY = 'webpush.vapid';

let cachedKeys: VapidKeys | null = null;

async function vapidKeys(): Promise<VapidKeys> {
  if (cachedKeys) return cachedKeys;
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPublic && envPrivate) return (cachedKeys = { publicKey: envPublic, privateKey: envPrivate });

  const parse = (value: unknown): VapidKeys | null => {
    const v = value as Partial<VapidKeys> | null;
    return v && typeof v.publicKey === 'string' && typeof v.privateKey === 'string' ? { publicKey: v.publicKey, privateKey: v.privateKey } : null;
  };
  const saved = parse((await prisma.setting.findUnique({ where: { key: VAPID_SETTING_KEY } }))?.value);
  if (saved) return (cachedKeys = saved);
  const fresh = generateVapidKeys();
  try {
    await prisma.setting.create({ data: { key: VAPID_SETTING_KEY, value: fresh } });
    return (cachedKeys = fresh);
  } catch {
    // Ключи одновременно создал другой запрос — берём сохранённые.
    const again = parse((await prisma.setting.findUnique({ where: { key: VAPID_SETTING_KEY } }))?.value);
    if (!again) throw new Error('Не удалось сохранить ключи уведомлений.');
    return (cachedKeys = again);
  }
}

/** Контакт для серверов рассылки (Apple требует https: или mailto:). */
function vapidSubject(): string {
  const env = process.env.VAPID_SUBJECT?.trim();
  if (env) return env;
  const site = process.env.FRONTEND_ORIGIN?.split(',').map((o) => o.trim()).find((o) => o.startsWith('https://'));
  return site ?? 'https://maarek.onrender.com';
}

const subscribeBody = z.object({
  endpoint: z.string().url().max(2000).refine((u) => u.startsWith('https://'), 'https'),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{16,40}$/),
  }),
});
const endpointBody = z.object({ endpoint: z.string().max(2000) });

type Message = { title: string; body: string; url: string; tag: string };

/** Рассылает уведомление на все телефоны, где администратор сейчас вошёл. Ошибки только пишутся в лог. */
async function broadcast(message: Message, where: { sessionId?: string } = {}): Promise<{ sent: number; failed: number }> {
  const now = new Date();
  // Подписки истёкших сессий больше не нужны.
  await prisma.pushSubscription.deleteMany({ where: { session: { expiresAt: { lte: now } } } }).catch(() => undefined);
  const targets = await prisma.pushSubscription.findMany({
    where: { ...where, session: { expiresAt: { gt: now } } },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  if (targets.length === 0) return { sent: 0, failed: 0 };
  const keys = await vapidKeys();
  const subject = vapidSubject();
  let sent = 0;
  let failed = 0;
  await Promise.all(
    targets.map(async (target) => {
      try {
        const status = await sendPush(target, message, keys, subject, { topic: message.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) });
        if (status >= 200 && status < 300) sent += 1;
        else {
          failed += 1;
          // 404/410 — телефон отписался или подписка устарела; 403 — подписка сделана с другими ключами.
          if (status === 404 || status === 410 || status === 403) await prisma.pushSubscription.delete({ where: { id: target.id } }).catch(() => undefined);
          else console.error('push.send', status, new URL(target.endpoint).host);
        }
      } catch (error) {
        failed += 1;
        console.error('push.send', error instanceof Error ? error.message : error);
      }
    }),
  );
  return { sent, failed };
}

const dateFmt = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Bishkek', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Пуш о новой брони с сайта. Вызывается без await: бронь гостя никогда не ждёт рассылку. */
export async function notifyNewReservation(r: {
  id: string;
  name: string;
  guests: number;
  startsAt: Date;
  tableNumbers: number[];
  preorder?: unknown;
}): Promise<void> {
  try {
    const parts = [`${r.name}, ${r.guests} гост.`, dateFmt.format(r.startsAt)];
    if (r.tableNumbers.length > 0) parts.push(`${r.tableNumbers.length > 1 ? 'столы' : 'стол'} ${r.tableNumbers.join(', ')}`);
    if (Array.isArray(r.preorder) && r.preorder.length > 0) parts.push('с предзаказом');
    await broadcast({ title: 'Новая бронь', body: parts.join(' · '), url: '/admin?tab=bookings', tag: `booking-${r.id}` });
  } catch (error) {
    console.error('push.reservation', error);
  }
}

export function registerPushRoutes(app: Express, requireAdmin: RequestHandler): void {
  /** Публичный ключ VAPID: нужен браузеру, чтобы подписаться. */
  app.get('/api/admin/push/key', requireAdmin, async (_req, res) => {
    try {
      res.json({ publicKey: (await vapidKeys()).publicKey });
    } catch (error) {
      console.error('push.key', error);
      res.status(500).json({ error: 'Уведомления пока недоступны.' });
    }
  });

  /** Сохранить подписку этого телефона и привязать её к текущей сессии администратора. */
  app.post('/api/admin/push/subscribe', requireAdmin, async (req, res) => {
    const parsed = subscribeBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Браузер прислал некорректную подписку.' });
    const { endpoint, keys } = parsed.data;
    const data = {
      p256dh: keys.p256dh,
      auth: keys.auth,
      adminId: res.locals.adminId as string,
      sessionId: res.locals.sessionId as string,
      userAgent: (req.get('user-agent') ?? '').slice(0, 300),
    };
    try {
      await prisma.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
      res.status(204).end();
    } catch (error) {
      console.error('push.subscribe', error);
      res.status(500).json({ error: 'Не удалось включить уведомления.' });
    }
  });

  /** Удалить подписку этого телефона (кнопка «Выключить» и выход из админки). */
  app.post('/api/admin/push/unsubscribe', requireAdmin, async (req, res) => {
    const parsed = endpointBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Не указана подписка.' });
    try {
      await prisma.pushSubscription.deleteMany({ where: { endpoint: parsed.data.endpoint, adminId: res.locals.adminId as string } });
      res.status(204).end();
    } catch (error) {
      console.error('push.unsubscribe', error);
      res.status(500).json({ error: 'Не удалось выключить уведомления.' });
    }
  });

  /** Пробное уведомление — только на телефоны текущей сессии. */
  app.post('/api/admin/push/test', requireAdmin, async (_req, res) => {
    try {
      const result = await broadcast(
        { title: 'Уведомления включены', body: 'Так будет выглядеть сообщение о новой брони.', url: '/admin?tab=bookings', tag: 'push-test' },
        { sessionId: res.locals.sessionId as string },
      );
      if (result.sent === 0) return res.status(409).json({ error: 'Не удалось доставить уведомление. Выключите и включите уведомления снова.' });
      res.json(result);
    } catch (error) {
      console.error('push.test', error);
      res.status(500).json({ error: 'Не удалось отправить пробное уведомление.' });
    }
  });
}
