import 'dotenv/config';
import { CATEGORIES, PRODUCTS } from '../../../src/data/menu.js';
import { prisma } from '../db.js';
import { resetDemoData } from '../demo.js';

// Полный сброс демо: данные как после первого запуска, меню — как в src/data/menu.ts.
try {
  await resetDemoData();
  const categoryIds = new Map<string, string>();
  for (const [index, category] of CATEGORIES.entries()) {
    const data = {
      nameRu: category.name.ru,
      nameKy: category.name.ky,
      nameEn: category.name.en,
      nameZh: category.name.zh,
      imageUrl: category.image || null,
      sortOrder: index,
      active: true,
    };
    const saved = await prisma.category.upsert({ where: { externalId: category.id }, create: { externalId: category.id, ...data }, update: data });
    categoryIds.set(category.id, saved.id);
  }
  for (const [index, product] of PRODUCTS.entries()) {
    const categoryId = categoryIds.get(product.category);
    if (!categoryId) throw new Error(`Unknown category "${product.category}" for product "${product.id}".`);
    const variants = product.variants?.length
      ? product.variants.map((v) => ({ id: v.id, nameRu: v.name.ru, nameKy: v.name.ky, nameEn: v.name.en, nameZh: v.name.zh, priceKgs: v.price }))
      : undefined;
    const data = {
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
      active: true,
      available: true,
      variants,
    };
    await prisma.product.upsert({ where: { externalId: product.id }, create: { externalId: product.id, ...data }, update: data });
  }
  console.log(`Демо сброшено: ${CATEGORIES.length} разделов, ${PRODUCTS.length} блюд.`);
} catch (error) {
  console.error('Не удалось сбросить демо.', error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
