import type { Prisma } from '@prisma/client';
import { z } from 'zod';

/**
 * Остатки блюд. Три состояния:
 *  • «есть»   — stock = null, available = true (порции не считаем);
 *  • «осталось N» — stock = N, available = N > 0 (при заказе N уменьшается, на нуле блюдо «закончилось»);
 *  • «нет»    — stock = null, available = false.
 * Остаток считается по блюду целиком: порция любого размера — одна единица.
 */

export const stockBodySchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('in') }),
  z.object({ mode: z.literal('out') }),
  z.object({ mode: z.literal('count'), count: z.number().int().min(0).max(9999) }),
]);

export type StockBody = z.infer<typeof stockBodySchema>;

export function stockData(body: StockBody): { available: boolean; stock: number | null } {
  if (body.mode === 'in') return { available: true, stock: null };
  if (body.mode === 'out') return { available: false, stock: null };
  return { available: body.count > 0, stock: body.count };
}

export class StockError extends Error {}

/**
 * Меняет остатки по блюдам: отрицательное число — списание, положительное — возврат.
 * Блюда без учёта остатка (stock = null) не трогаем. Списание атомарно: если порций не хватает,
 * бросаем StockError, и вся транзакция заказа откатывается.
 */
export async function applyStockDeltas(
  tx: Prisma.TransactionClient,
  deltas: Map<string, number>,
  names: Map<string, string>,
): Promise<void> {
  for (const [productId, delta] of deltas) {
    if (delta === 0) continue;
    if (delta < 0) {
      const need = -delta;
      const done = await tx.product.updateMany({
        where: { id: productId, stock: { gte: need } },
        data: { stock: { decrement: need } },
      });
      if (done.count === 0) {
        const p = await tx.product.findUnique({ where: { id: productId }, select: { stock: true } });
        if (p?.stock == null) continue; // учёта нет — списывать нечего
        const name = names.get(productId) ?? 'Блюдо';
        throw new StockError(p.stock > 0 ? `«${name}»: осталось только ${p.stock}.` : `«${name}» закончилось.`);
      }
      await tx.product.updateMany({ where: { id: productId, stock: 0 }, data: { available: false } });
    } else {
      await tx.product.updateMany({ where: { id: productId, stock: { not: null } }, data: { stock: { increment: delta }, available: true } });
    }
  }
}
