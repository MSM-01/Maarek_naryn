# Шаблон QR-меню для ресторана

Шаблон электронного меню, которое гость открывает по QR-коду.

- **Языки:** русский, кыргызский, английский (переключатель RU / KY / EN). Валюта — сом.
- **Меню:** категории, поиск, карточка блюда и **значки**: 🔥 хит, 🌶 острое, 🌿 веган / вегетарианское.
- **Заказ:** корзина → сообщение в WhatsApp ресторана (на русском, с комментарием) или чек
  «показать официанту» с крупным шрифтом и печатью. Онлайн-оплаты нет.
- **Админка `/admin`:** блюда, категории, цены, значки, фото (загрузка с телефона), «временно нет»,
  скрыть/показать. **Автоперевод:** админ пишет по-русски — кыргызский и английский заполняются через Gemini.
  Если Gemini недоступен, блюдо всё равно сохраняется (нужно только английское название).
- **Оформление:** нейтральное — белый фон, один фирменный цвет. Светлая / тёмная тема.

Стек: React + Vite + Tailwind + Zustand (сайт, хостинг Vercel) и Node.js + Express + Prisma + PostgreSQL
(API и админка, хостинг Render).

## Новый ресторан — что поменять

Что нужно получить от ресторана — в [NEW_RESTAURANT.md](NEW_RESTAURANT.md).

| Что | Где |
|---|---|
| Название, буква номера заказа, «О нас», WhatsApp, телефон, Instagram, 2ГИС, адрес, часы | `src/restaurant.ts` |
| Меню: категории, блюда, цены, значки, фото | `src/data/menu.ts` |
| Фото блюд | `public/menu/` (имя файла → `img('имя')` в меню) |
| Логотип и иконка вкладки | `public/logo.jpg`, `public/logo-full.jpg`, `public/favicon.png` |
| Фирменный цвет | `tailwind.config.js` → «ЦВЕТ РЕСТОРАНА» (`brand`), `theme-color` в `index.html` и `src/store/settings.ts` |
| Название и кухня для автоперевода | `server/src/restaurant.ts` |
| Адрес API для сайта | `vercel.json` → `REPLACE-WITH-YOUR-API-HOST` |

Если у блюда нет фото — заглушка: `ph('soup')`, `ph('meat')`, `ph('salad')`, `ph('noodles')`, `ph('rice')`,
`ph('fish')`, `ph('seafood')`, `ph('dough')`, `ph('drink')`, `ph('lemonade')`, `ph('tea')`, `ph('dish')`.
Блюда, добавленные в админке без фото, показываются с заглушкой-тарелкой.

### Формат блюда в `src/data/menu.ts`

```ts
// Простое блюдо
dish('salad-fresh', 'salads', L('Свежий салат', 'Жаңы салат', 'Fresh salad'),
  L('Огурцы, помидоры.', 'Бадыраң, помидор.', 'Cucumbers and tomatoes.'), 260, img('salad-fresh')),

// Со значками: popular — 🔥 хит, spicy — 🌶 острое, vegetarian — 🌿 веган
dish('lagman', 'main', L('Лагман', 'Лагман', 'Lagman'), L('…', '…', '…'), 450, img('lagman'),
  { popular: true, spicy: true }),
```

Если у блюда несколько размеров (0,5 / 1 порция, малый / большой казан) — это отдельные блюда:
«Лагман» и «Лагман 0,7 порции». Значки потом можно менять в админке.

## Запуск локально

```bash
npm install
npm run dev                      # сайт: http://localhost:5173 (без API покажет меню из menu.ts)

cd server
npm install
cp .env.example .env             # DATABASE_URL, ADMIN_USERNAME, ADMIN_PASSWORD, GEMINI_API_KEY
docker compose up -d postgres    # или свой PostgreSQL
npx prisma migrate deploy
npm run db:seed                  # загрузить меню из src/data/menu.ts
npm run admin:create             # создать администратора
npm run dev                      # API: http://localhost:4000 (сайт обращается к нему через /api)
```

Или всё вместе из корня: `npm run dev:all` (после настройки базы).

## Публикация

1. **GitHub:** новый пустой репозиторий для ресторана, залить туда этот код.
2. **Render (API):** Web Service из папки `server`, Build: `npm install && npm run build && npx prisma migrate deploy`,
   Start: `npm start`. PostgreSQL на Render. Переменные: `DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`
   (не короче 12 символов), `FRONTEND_ORIGIN` (адрес сайта на Vercel), `NODE_ENV=production`, `GEMINI_API_KEY`.
   Затем в Shell: `npm run db:seed` и `npm run admin:create`.
3. **Vercel (сайт):** в `vercel.json` вписать адрес API с Render, подключить репозиторий.
4. **QR-код** ведёт на адрес сайта.

### Автоперевод

Ключ Gemini бесплатный: [aistudio.google.com/apikey](https://aistudio.google.com/apikey) → переменная
`GEMINI_API_KEY` на Render. Модели по умолчанию: `gemini-3.8-flash`, при недоступности — `gemini-3.5-flash-lite`,
`gemini-3.6-flash` (своя — `GEMINI_MODEL`). Без ключа переводы вводятся в админке вручную.

### Прокси

API работает за Vercel и балансировщиком Render, поэтому стоит `trust proxy = 2` (переменная `TRUST_PROXY`).
Если лимит входа в админку срабатывает сразу для всех, проверьте это число.

## Структура

```
src/
  restaurant.ts   настройки ресторана (название, контакты, «О нас»)
  data/menu.ts    стартовое меню
  components/     шапка, карточка блюда, значки, корзина, переключатели языка и темы…
  pages/          меню, корзина, чек, админка
  i18n/           переводы интерфейса (ru / ky / en)
  lib/whatsapp.ts текст заказа для WhatsApp
server/
  src/restaurant.ts            название и кухня для автоперевода
  src/integrations/translate.ts автоперевод через Gemini
  prisma/                       схема базы и миграции
```
