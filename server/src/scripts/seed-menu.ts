import 'dotenv/config';
import { CATEGORIES, PRODUCTS } from '../../../src/data/menu.js';
import { prisma } from '../db.js';

try {
  // 25 столов зала (идемпотентно: существующие не трогаем).
  for (let number = 1; number <= 25; number += 1) {
    await prisma.diningTable.upsert({ where: { number }, create: { number }, update: {} });
  }

  const categoryIds = new Map<string, string>();
  for (const [index, category] of CATEGORIES.entries()) {
    const saved = await prisma.category.upsert({
      where: { externalId: category.id },
      create: {
        externalId: category.id,
        nameRu: category.name.ru,
        nameKy: category.name.ky,
        nameEn: category.name.en,
        nameZh: category.name.zh,
        imageUrl: category.image || null,
        sortOrder: index,
      },
      update: {},
    });
    categoryIds.set(category.id, saved.id);
  }

  for (const [index, product] of PRODUCTS.entries()) {
    const categoryId = categoryIds.get(product.category);
    if (!categoryId) throw new Error(`Unknown category "${product.category}" for product "${product.id}".`);
    await prisma.product.upsert({
      where: { externalId: product.id },
      create: {
        externalId: product.id,
        categoryId,
        nameRu: product.name.ru,
        nameKy: product.name.ky,
        nameEn: product.name.en,
        nameZh: product.name.zh,
        descriptionRu: product.description.ru,
        descriptionKy: product.description.ky,
        descriptionEn: product.description.en,
        descriptionZh: product.description.zh,
        priceKgs: product.price,
        imageUrl: product.image,
        vegetarian: product.vegetarian ?? false,
        spicy: product.spicy ?? false,
        popular: product.popular ?? false,
        sortOrder: index,
      },
      update: {},
    });

  }

  // `npm run db:prune` — удалить из базы блюда и категории, которых нет в src/data/menu.ts
  // (например, остатки прежнего меню). Добавленные вручную в админке (dish-…, category-…) не трогаются.
  if (process.argv.includes('--prune')) {
    const keepProducts = PRODUCTS.map((product) => product.id);
    const keepCategories = CATEGORIES.map((category) => category.id);
    const removedProducts = await prisma.product.deleteMany({
      where: {
        NOT: [{ externalId: { in: keepProducts } }, { externalId: { startsWith: 'dish-' } }],
      },
    });
    const removedCategories = await prisma.category.deleteMany({
      where: {
        products: { none: {} },
        NOT: [{ externalId: { in: keepCategories } }, { externalId: { startsWith: 'category-' } }],
      },
    });
    console.log(`Удалено старых блюд: ${removedProducts.count}, категорий: ${removedCategories.count}.`);
  }

  console.log(`В каталоге ${CATEGORIES.length} категорий и ${PRODUCTS.length} блюд.`);
} catch (error) {
  console.error('Не удалось загрузить начальное меню в базу данных.', error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
