import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from './db.js';

type Tx = Prisma.TransactionClient;

const sizeLabelSchema = z.object({
  ru: z.string().trim().min(1).max(60),
  ky: z.string().trim().max(60).default(''),
  en: z.string().trim().max(60).default(''),
  zh: z.string().trim().max(60).default(''),
});

export const productSchema = z
  .object({
    categoryId: z.string().min(1),
    nameRu: z.string().trim().min(1).max(160),
    nameKy: z.string().trim().max(160).default(''),
    nameEn: z.string().trim().min(1).max(160),
    nameZh: z.string().trim().max(160).default(''),
    descriptionRu: z.string().max(2000),
    descriptionKy: z.string().max(2000).default(''),
    descriptionEn: z.string().max(2000),
    descriptionZh: z.string().max(2000).default(''),
    /** Цена блюда без размеров. Если размеры заданы — не нужна. */
    priceKgs: z.number().int().min(1).max(10_000_000).optional(),
    /** Размеры и цены. Пусто — обычное блюдо. id — строка размера, которую правим (у нового размера id нет). */
    sizes: z
      .array(z.object({ id: z.string().min(1).optional(), label: sizeLabelSchema, priceKgs: z.number().int().min(1).max(10_000_000) }))
      .max(12)
      .default([]),
    imageUrl: z.string().trim().max(1000).nullable(),
    available: z.boolean(),
    active: z.boolean(),
    vegetarian: z.boolean().default(false),
    spicy: z.boolean().default(false),
    popular: z.boolean().default(false),
    /** Номер блюда в категории (1 — первое). null — в конец. Не передан — остаётся как есть. */
    position: z.number().int().min(1).max(10_000).nullable().optional(),
  })
  .refine((value) => value.sizes.length > 0 || value.priceKgs !== undefined, { message: 'Нужна цена или размеры.' });

export type ProductInput = z.infer<typeof productSchema>;

export class DishNotFoundError extends Error {}

const dishKey = (row: { id: string; groupId: string | null }) => row.groupId ?? row.id;

/** Блюда категории (группы размеров считаются одним блюдом) в порядке меню. */
async function categoryDishes(tx: Tx, categoryId: string) {
  const rows = await tx.product.findMany({
    where: { categoryId },
    orderBy: [{ sortOrder: 'asc' }, { nameRu: 'asc' }, { id: 'asc' }],
    select: { id: true, groupId: true, sortOrder: true },
  });
  const dishes = new Map<string, { key: string; ids: string[]; orders: number[] }>();
  for (const row of rows) {
    const key = dishKey(row);
    const dish = dishes.get(key);
    if (dish) {
      dish.ids.push(row.id);
      dish.orders.push(row.sortOrder);
    } else dishes.set(key, { key, ids: [row.id], orders: [row.sortOrder] });
  }
  return [...dishes.values()];
}

/** Расставляет блюда категории по номерам 1…n; блюдо `placeKey` встаёт на номер `index` (с нуля). */
async function renumber(tx: Tx, categoryId: string, place?: { key: string; index: number }) {
  const dishes = await categoryDishes(tx, categoryId);
  if (place) {
    const moving = dishes.find((dish) => dish.key === place.key);
    if (moving) {
      dishes.splice(dishes.indexOf(moving), 1);
      dishes.splice(Math.min(Math.max(place.index, 0), dishes.length), 0, moving);
    }
  }
  for (const [i, dish] of dishes.entries()) {
    if (dish.orders.some((order) => order !== i + 1)) await tx.product.updateMany({ where: { id: { in: dish.ids } }, data: { sortOrder: i + 1 } });
  }
}

/** Создаёт или обновляет блюдо вместе со всеми его размерами. Возвращает id строки блюда (любой из размеров). */
export function saveDish(existingId: string | null, input: ProductInput): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const { sizes, position, priceKgs, ...shared } = input;
    const existing = existingId ? await tx.product.findUnique({ where: { id: existingId } }) : null;
    if (existingId && !existing) throw new DishNotFoundError();
    if (!(await tx.category.findUnique({ where: { id: shared.categoryId }, select: { id: true } }))) {
      throw new Error('Категория не найдена.');
    }
    const oldRows = existing ? (existing.groupId ? await tx.product.findMany({ where: { groupId: existing.groupId } }) : [existing]) : [];
    const sized = sizes.length > 0;
    const groupId = sized ? (existing?.groupId ?? randomBytes(8).toString('hex')) : null;

    // Что должно остаться: одна строка на размер (или одна строка у блюда без размеров).
    const entries = sized
      ? sizes.map((size) => ({ id: size.id, size: size.label, price: size.priceKgs }))
      : [{ id: existing?.id, size: null, price: priceKgs! }];
    // Обычное блюдо, которому добавили размеры, продолжает жить в первом размере (id и ссылки не меняются).
    if (sized && existing && !existing.groupId && !entries.some((entry) => entry.id === existing.id)) {
      const free = entries.find((entry) => !entry.id);
      if (free) free.id = existing.id;
    }

    const oldIds = new Set(oldRows.map((row) => row.id));
    const keptIds = new Set<string>();
    for (const entry of entries) {
      if (entry.id && oldIds.has(entry.id) && !keptIds.has(entry.id)) keptIds.add(entry.id);
      else entry.id = undefined;
    }
    const removeIds = oldRows.filter((row) => !keptIds.has(row.id)).map((row) => row.id);
    if (removeIds.length > 0) await tx.product.deleteMany({ where: { id: { in: removeIds } } });

    const ids: string[] = [];
    for (const entry of entries) {
      const data = { ...shared, priceKgs: entry.price, groupId, size: entry.size ?? Prisma.DbNull };
      if (entry.id) {
        await tx.product.update({ where: { id: entry.id }, data });
        ids.push(entry.id);
      } else {
        const row = await tx.product.create({
          data: { ...data, externalId: `dish-${randomBytes(8).toString('hex')}`, sortOrder: 1_000_000 },
        });
        ids.push(row.id);
      }
    }

    const key = groupId ?? ids[0];
    const moved = existing && existing.categoryId !== shared.categoryId;
    const dishes = await categoryDishes(tx, shared.categoryId);
    const currentIndex = dishes.findIndex((dish) => dish.key === key);
    let index: number;
    if (typeof position === 'number') index = position - 1;
    else if (position === undefined && existing && !moved && currentIndex >= 0) index = currentIndex;
    else index = Number.MAX_SAFE_INTEGER;
    await renumber(tx, shared.categoryId, { key, index });
    if (moved) await renumber(tx, existing.categoryId);
    return ids[0];
  });
}

/** Удаляет блюдо со всеми его размерами. */
export function deleteDish(id: string): Promise<void> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.product.findUnique({ where: { id } });
    if (!row) throw new DishNotFoundError();
    await tx.product.deleteMany({ where: row.groupId ? { groupId: row.groupId } : { id } });
    await renumber(tx, row.categoryId);
  });
}
