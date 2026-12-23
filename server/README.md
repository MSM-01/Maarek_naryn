# Kundja Hogo API

Node.js + Express + Prisma + PostgreSQL.

Follow the setup steps in [`../README.md`](../README.md) to create the database, apply migrations, seed the initial menu and create an administrator.

The public menu is served at `GET /api/menu`. Admin login uses a rate-limited endpoint and an HttpOnly, SameSite cookie; catalog write endpoints require an active session. Use HTTPS in production.

The GoPay and Paloma365 adapters intentionally fail closed until their official API contracts and credentials are provided. Do not mark orders paid from frontend redirects. Do not send orders to Paloma365 before server-side payment verification.

## Что добавлено в последнем обновлении

- Миграция `20261217120000_variants_appearance_activity` (запуск: `npm run db:migrate` или `npx prisma migrate deploy`): размеры блюд (`Product.variants`), зона стола, язык брони, таблицы `Setting` (внешний вид, настройки отчётов) и `ActivityLog` (журнал действий).
- `DEMO_MODE=true` — в админке (вкладка «Меню») появляется кнопка «Сбросить демо-меню»; полный сброс вместе с текстами меню: `npm run demo:reset`.
- Новые маршруты: `GET /api/appearance`, `PUT|DELETE /api/admin/appearance`, `/api/admin/reports/*`, `/api/admin/activity`, `/api/admin/orders`, `POST /api/admin/reservations`, `GET /api/admin/reservations/summary`, `POST /api/admin/tables`, `POST /api/admin/waiters/:id/impersonate`, `POST /api/admin/demo-reset`.

## Пуш о новых бронях

- Миграция `20261223120000_push_subscriptions` (применяется сама при сборке на Render): таблица `PushSubscription`, привязанная к сессии администратора. Выход из админки или истёкшая сессия удаляют подписку.
- Ключи VAPID: если нет переменных `VAPID_PUBLIC_KEY` и `VAPID_PRIVATE_KEY`, сервер сам создаёт пару при первом включении и хранит её в `Setting` под ключом `webpush.vapid`. `VAPID_SUBJECT` (необязательно) — контакт для серверов рассылки, `https://…` или `mailto:…`.
- Маршруты (только для вошедшего администратора): `GET /api/admin/push/key`, `POST /api/admin/push/subscribe`, `POST /api/admin/push/unsubscribe`, `POST /api/admin/push/test`.
- Уведомление уходит после каждой брони гостя с сайта (`POST /api/reservations`). Брони, которые администратор вносит сам, пуш не вызывают.
- iPhone: пуш работает только в приложении, добавленном на экран Домой (iOS 16.4 и новее).
