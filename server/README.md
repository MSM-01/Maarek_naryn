# Kundja Hogo API

Node.js + Express + Prisma + PostgreSQL.

Follow the setup steps in [`../README.md`](../README.md) to create the database, apply migrations, seed the initial menu and create an administrator.

The public menu is served at `GET /api/menu`. Admin login uses a rate-limited endpoint and an HttpOnly, SameSite cookie; catalog write endpoints require an active session. Use HTTPS in production.

The GoPay and Paloma365 adapters intentionally fail closed until their official API contracts and credentials are provided. Do not mark orders paid from frontend redirects. Do not send orders to Paloma365 before server-side payment verification.

## Что добавлено в последнем обновлении

- Миграция `20261217120000_variants_appearance_activity` (запуск: `npm run db:migrate` или `npx prisma migrate deploy`): размеры блюд (`Product.variants`), зона стола, язык брони, таблицы `Setting` (внешний вид, настройки отчётов) и `ActivityLog` (журнал действий).
- `DEMO_MODE=true` — в админке (вкладка «Меню») появляется кнопка «Сбросить демо-меню»; полный сброс вместе с текстами меню: `npm run demo:reset`.
- Новые маршруты: `GET /api/appearance`, `PUT|DELETE /api/admin/appearance`, `/api/admin/reports/*`, `/api/admin/activity`, `/api/admin/orders`, `POST /api/admin/reservations`, `GET /api/admin/reservations/summary`, `POST /api/admin/tables`, `POST /api/admin/waiters/:id/impersonate`, `POST /api/admin/demo-reset`.
