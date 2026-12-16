import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, LogOut, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import AdminBookings from '../components/AdminBookings';
import AdminWaiters from '../components/AdminWaiters';
import ProductImage from '../components/ProductImage';
import DishBadges from '../components/DishBadges';
import { apiRequest, uploadBinary } from '../lib/api';
import { compressImage } from '../lib/image';
import { useI18n } from '../i18n/useI18n';
import { useMenuStore } from '../store/menu';
import { RESTAURANT } from '../restaurant';

interface AdminCategory {
  id: string;
  imageUrl?: string | null;
  nameRu: string;
  nameKy: string;
  nameEn: string;
  nameZh?: string;
  active: boolean;
  sortOrder: number;
}

interface SizeL10n {
  ru: string;
  ky: string;
  en: string;
  zh: string;
}

interface AdminProduct {
  groupId?: string | null;
  size?: SizeL10n | null;
  id: string;
  categoryId: string;
  category: { nameRu: string };
  nameRu: string;
  nameKy: string;
  nameEn: string;
  nameZh?: string;
  descriptionRu: string;
  descriptionKy: string;
  descriptionEn: string;
  descriptionZh?: string;
  priceKgs: number;
  imageUrl: string | null;
  available: boolean;
  active: boolean;
  vegetarian: boolean;
  spicy: boolean;
  popular: boolean;
  sortOrder: number;
}

interface Catalog {
  categories: AdminCategory[];
  products: AdminProduct[];
}

interface CategoryForm {
  imageUrl?: string;
  nameRu: string;
  nameKy: string;
  nameEn: string;
  nameZh?: string;
  active: boolean;
  sortOrder: number;
}

/** Размер блюда в форме. id есть у уже сохранённого размера, translated — его прежние переводы. */
interface SizeForm {
  id?: string;
  label: string;
  price: string;
  translated?: SizeL10n | null;
}

/** Блюдо в списке: одна запись на блюдо, даже если у него несколько размеров. */
interface Dish extends AdminProduct {
  rows: AdminProduct[];
  /** Номер блюда в своей категории (с 1). */
  position: number;
}

interface ProductForm {
  /** Размеры и цены. Пусто — обычное блюдо с одной ценой. */
  sizes: SizeForm[];
  /** Номер в категории: пусто — в конец. */
  position: string;
  categoryId: string;
  nameRu: string;
  nameKy: string;
  nameEn: string;
  nameZh?: string;
  descriptionRu: string;
  descriptionKy: string;
  descriptionEn: string;
  descriptionZh?: string;
  priceKgs: number;
  imageUrl: string;
  available: boolean;
  active: boolean;
  vegetarian: boolean;
  spicy: boolean;
  popular: boolean;
  sortOrder: number;
}

interface Translation {
  nameEn: string;
  nameZh: string;
  nameKy: string;
  descriptionEn: string;
  descriptionZh?: string;
  descriptionKy: string;
}

/** Переводит русский текст на кыргызский и английский через API сервера (Gemini). */
function requestTranslation(nameRu: string, descriptionRu = ''): Promise<Translation> {
  return apiRequest<Translation>('/admin/translate', {
    method: 'POST',
    body: JSON.stringify({ nameRu, descriptionRu }),
  });
}

interface TextFields {
  nameRu: string;
  nameEn: string;
  nameZh?: string;
  nameKy: string;
  descriptionRu?: string;
  descriptionEn?: string;
  descriptionZh?: string;
  descriptionKy?: string;
}

const same = (a?: string, b?: string) => (a ?? '').trim() === (b ?? '').trim();

/**
 * Какие переводы нужно заполнить при сохранении:
 * - пустые поля (новое блюдо или перевод ещё не делали);
 * - поля, у которых изменился русский текст, если админ не поправил перевод вручную в этой же правке.
 * Перевод, который админ изменил в форме сам, не перезаписывается.
 */
function needsUpdate(value: string | undefined, ruChanged: boolean, untouched: boolean, hasSource = true) {
  if (!hasSource) return ruChanged && untouched;
  return !(value ?? '').trim() || (ruChanged && untouched);
}

/** Дополняет форму автопереводом для нужных полей. Возвращает ту же форму, если переводить нечего. */
async function withTranslations<T extends TextFields>(form: T, original?: TextFields | null): Promise<T> {
  const nameChanged = original ? !same(form.nameRu, original.nameRu) : false;
  const descriptionChanged = original ? !same(form.descriptionRu, original.descriptionRu) : false;
  const hasDescription = Boolean(form.descriptionRu?.trim());

  const name = (['nameEn', 'nameKy', 'nameZh'] as const).filter((field) =>
    needsUpdate(form[field], nameChanged, original ? same(form[field], original[field]) : true),
  );
  const description =
    form.descriptionRu === undefined
      ? []
      : (['descriptionEn', 'descriptionKy', 'descriptionZh'] as const).filter((field) =>
          needsUpdate(form[field], descriptionChanged, original ? same(form[field], original[field]) : true, hasDescription),
        );
  if (name.length === 0 && description.length === 0) return form;

  const translation = await requestTranslation(form.nameRu, form.descriptionRu ?? '');
  const next: T = { ...form };
  for (const field of name) next[field] = translation[field];
  for (const field of description) next[field] = translation[field];
  return next;
}

/**
 * Автоперевод при сохранении. Если перевести не удалось (нет ключа, лимит, сбой Gemini),
 * блюдо всё равно сохраняется с тем, что заполнено, а админ видит предупреждение.
 * Без английского названия сохранить нельзя — его нужно вписать вручную.
 */
async function translateForSave<T extends TextFields>(form: T, original?: TextFields | null): Promise<{ form: T; warning: string }> {
  try {
    return { form: await withTranslations(form, original), warning: '' };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Автоперевод не сработал.';
    if (!form.nameEn.trim()) throw new Error(`${reason} Впишите название на английском вручную или попробуйте позже.`);
    return { form, warning: `Сохранено без автоперевода: ${reason}` };
  }
}

/** Переводит подписи размеров («0,5 порции» → English, кыргызча, 中文). Уже переведённые и неизменённые не трогаем. */
async function translateSizes(sizes: { id?: string; label: string; priceKgs: number; translated?: SizeL10n | null }[]) {
  const result: { id?: string; label: SizeL10n; priceKgs: number }[] = [];
  for (const size of sizes) {
    let label: SizeL10n = { ru: size.label, ky: '', en: '', zh: '' };
    if (size.translated && size.translated.ru === size.label && size.translated.en) {
      label = size.translated;
    } else {
      try {
        const translation = await requestTranslation(size.label);
        label = { ru: size.label, ky: translation.nameKy, en: translation.nameEn, zh: translation.nameZh };
      } catch {
        /* без перевода на сайте покажется русская подпись */
      }
    }
    result.push({ id: size.id, label, priceKgs: size.priceKgs });
  }
  return result;
}

const blankCategory: CategoryForm = { imageUrl: '', nameRu: '', nameKy: '', nameEn: '', nameZh: '', active: true, sortOrder: 0 };
const blankProduct = (categoryId = ''): ProductForm => ({
  sizes: [],
  position: '',
  categoryId,
  nameRu: '',
  nameKy: '',
  nameEn: '',
  nameZh: '',
  descriptionRu: '',
  descriptionKy: '',
  descriptionEn: '',
  descriptionZh: '',
  priceKgs: 0,
  imageUrl: '',
  available: true,
  active: true,
  vegetarian: false,
  spicy: false,
  popular: false,
  sortOrder: 0,
});

export default function AdminPage() {
  const { t } = useI18n();
  const [checkingSession, setCheckingSession] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [catalog, setCatalog] = useState<Catalog>({ categories: [], products: [] });
  const [categoryForm, setCategoryForm] = useState<CategoryForm>(blankCategory);
  const [productForm, setProductForm] = useState<ProductForm>(blankProduct());
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dishSearch, setDishSearch] = useState('');
  const productFormRef = useRef<HTMLElement>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageUploadError, setImageUploadError] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const imageInput = useRef<HTMLInputElement>(null);
  const categoryImageInput = useRef<HTMLInputElement>(null);
  const [categoryImageUploading, setCategoryImageUploading] = useState(false);
  const [categoryImageError, setCategoryImageError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab: 'menu' | 'bookings' | 'waiters' = rawTab === 'bookings' || rawTab === 'waiters' ? rawTab : 'menu';
  const setTab = (next: 'menu' | 'bookings' | 'waiters') => setSearchParams(next === 'menu' ? {} : { tab: next }, { replace: true });

  useEffect(() => {
    if (!imagePreview.startsWith('blob:')) return;
    return () => URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const loadCatalog = useCallback(async () => {
    const data = await apiRequest<Catalog>('/admin/catalog');
    setCatalog(data);
    setProductForm((current) => ({
      ...current,
      categoryId: current.categoryId || data.categories[0]?.id || '',
    }));
  }, []);

  useEffect(() => {
    apiRequest<{ username: string }>('/admin/session')
      .then((session) => {
        setUsername(session.username);
        setAuthenticated(true);
      })
      .catch((sessionError: unknown) => {
        setAuthenticated(false);
        if (
          sessionError instanceof Error &&
          !sessionError.message.startsWith('Требуется вход') &&
          !sessionError.message.startsWith('Сессия истекла')
        ) {
          setError(sessionError.message);
        }
      })
      .finally(() => setCheckingSession(false));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    loadCatalog().catch((loadError: unknown) => {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить каталог.');
    });
  }, [authenticated, loadCatalog]);

  const runAction = async (action: () => Promise<void>, successMessage: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(successMessage);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Не удалось выполнить действие.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runAction(async () => {
      const session = await apiRequest<{ username: string }>('/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setUsername(session.username);
      setPassword('');
      setAuthenticated(true);
    }, 'Вход выполнен.');
  };

  const handleLogout = async () => {
    await runAction(async () => {
      await apiRequest<void>('/admin/logout', { method: 'POST' });
      setAuthenticated(false);
      setCatalog({ categories: [], products: [] });
    }, 'Вы вышли из панели.');
  };

  const handleCategorySubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runAction(async () => {
      const original = catalog.categories.find((category) => category.id === editingCategoryId);
      const { form, warning } = await translateForSave(categoryForm, original);
      if (form !== categoryForm) setCategoryForm(form);
      await apiRequest(`/admin/categories${editingCategoryId ? `/${editingCategoryId}` : ''}`, {
        method: editingCategoryId ? 'PUT' : 'POST',
        body: JSON.stringify({ ...form, imageUrl: form.imageUrl?.trim() ? form.imageUrl : null }),
      });
      await loadCatalog();
      await useMenuStore.getState().refresh();
      setCategoryForm(blankCategory);
      setEditingCategoryId(null);
      if (warning) setError(warning);
    }, editingCategoryId ? 'Категория обновлена.' : 'Категория добавлена.');
  };

  const handleProductSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runAction(async () => {
      const original = catalog.products.find((product) => product.id === editingProductId);
      const sizes = productForm.sizes.map((size) => ({ ...size, label: size.label.trim(), priceKgs: Number(size.price) }));
      if (sizes.some((size) => !size.label || !(size.priceKgs >= 1))) {
        throw new Error('У каждого размера нужны название (например «0,5 порции») и цена.');
      }
      if (sizes.length === 0 && !(productForm.priceKgs >= 1)) throw new Error('Укажите цену блюда или добавьте размеры.');
      const { form, warning } = await translateForSave(productForm, original);
      if (form !== productForm) setProductForm(form);
      const translatedSizes = await translateSizes(sizes);
      const { sizes: _sizes, position, ...fields } = form;
      await apiRequest(`/admin/products${editingProductId ? `/${editingProductId}` : ''}`, {
        method: editingProductId ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...fields,
          priceKgs: translatedSizes.length > 0 ? undefined : form.priceKgs,
          sizes: translatedSizes,
          position: position.trim() ? Number(position) : null,
          imageUrl: form.imageUrl.trim() || null,
        }),
      });
      await loadCatalog();
      await useMenuStore.getState().refresh();
      setProductForm(blankProduct(catalog.categories[0]?.id ?? ''));
      setEditingProductId(null);
      setImagePreview('');
      if (warning) setError(warning);
    }, editingProductId ? 'Блюдо обновлено.' : 'Блюдо добавлено.');
  };

  const handleImageSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImageUploadError('');
    if (file.size > 20 * 1024 * 1024) {
      setImageUploadError(t('admin.imageInputTooLarge'));
      return;
    }

    setImagePreview(URL.createObjectURL(file));
    setImageUploading(true);
    try {
      const compressed = await compressImage(file);
      const result = await uploadBinary<{ url: string }>('/admin/images', compressed);
      setProductForm((current) => ({ ...current, imageUrl: result.url }));
      setImagePreview(result.url);
    } catch (uploadError) {
      if (uploadError instanceof Error && uploadError.message === 'image-decode') {
        setImageUploadError(t('admin.imageDecodeError'));
      } else if (uploadError instanceof Error && uploadError.message === 'image-too-large') {
        setImageUploadError(t('admin.imageTooLarge'));
      } else {
        setImageUploadError(t('admin.imageUploadError'));
      }
    } finally {
      setImageUploading(false);
    }
  };

  const handleCategoryImageSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setCategoryImageError('');
    if (file.size > 20 * 1024 * 1024) {
      setCategoryImageError(t('admin.imageInputTooLarge'));
      return;
    }
    setCategoryImageUploading(true);
    try {
      const compressed = await compressImage(file);
      const result = await uploadBinary<{ url: string }>('/admin/images', compressed);
      setCategoryForm((current) => ({ ...current, imageUrl: result.url }));
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : '';
      setCategoryImageError(
        message === 'image-decode' ? t('admin.imageDecodeError') : message === 'image-too-large' ? t('admin.imageTooLarge') : t('admin.imageUploadError'),
      );
    } finally {
      setCategoryImageUploading(false);
    }
  };

  const editCategory = (category: AdminCategory) => {
    setCategoryForm({
      imageUrl: category.imageUrl ?? '',
      nameRu: category.nameRu,
      nameKy: category.nameKy ?? '',
      nameEn: category.nameEn,
      nameZh: category.nameZh ?? '',
      active: category.active,
      sortOrder: category.sortOrder,
    });
    setEditingCategoryId(category.id);
  };

  const dishes = useMemo<Dish[]>(() => {
    const byKey = new Map<string, AdminProduct[]>();
    for (const product of catalog.products) {
      const key = product.groupId ?? product.id;
      const rows = byKey.get(key);
      if (rows) rows.push(product);
      else byKey.set(key, [product]);
    }
    const counters = new Map<string, number>();
    return [...byKey.values()].map((rows) => {
      const sorted = [...rows].sort((x, y) => x.priceKgs - y.priceKgs);
      const position = (counters.get(rows[0].categoryId) ?? 0) + 1;
      counters.set(rows[0].categoryId, position);
      return { ...rows[0], priceKgs: sorted[0].priceKgs, rows: sorted, position };
    });
  }, [catalog.products]);

  const searchNeedle = dishSearch.trim().toLowerCase().replace(/ё/g, 'е');
  const visibleProducts = searchNeedle
    ? dishes.filter((product) =>
        [product.nameRu, product.nameEn, product.nameKy, product.nameZh, product.category.nameRu]
          .filter(Boolean)
          .some((value) => value!.toLowerCase().replace(/ё/g, 'е').includes(searchNeedle)),
      )
    : dishes;

  const editProduct = (product: Dish) => {
    const grouped = Boolean(product.groupId);
    setProductForm({
      sizes: grouped
        ? product.rows.map((row) => ({ id: row.id, label: row.size?.ru ?? '', price: String(row.priceKgs), translated: row.size ?? null }))
        : [],
      position: String(product.position),
      categoryId: product.categoryId,
      nameRu: product.nameRu,
      nameKy: product.nameKy ?? '',
      nameEn: product.nameEn,
      nameZh: product.nameZh ?? '',
      descriptionRu: product.descriptionRu,
      descriptionKy: product.descriptionKy ?? '',
      descriptionEn: product.descriptionEn,
      descriptionZh: product.descriptionZh ?? '',
      priceKgs: product.priceKgs,
      imageUrl: product.imageUrl ?? '',
      available: product.available,
      active: product.active,
      vegetarian: product.vegetarian ?? false,
      spicy: product.spicy ?? false,
      popular: product.popular ?? false,
      sortOrder: product.sortOrder,
    });
    setImagePreview(product.imageUrl ?? '');
    setImageUploadError('');
    setEditingProductId(product.id);
    productFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const updateProduct = async (product: Dish, changes: Partial<ProductForm>, successMessage: string) => {
    await runAction(async () => {
      await apiRequest(`/admin/products/${product.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          categoryId: product.categoryId,
          nameRu: product.nameRu,
          nameKy: product.nameKy ?? '',
          nameEn: product.nameEn,
          nameZh: product.nameZh ?? '',
          descriptionRu: product.descriptionRu,
          descriptionKy: product.descriptionKy ?? '',
          descriptionEn: product.descriptionEn,
          descriptionZh: product.descriptionZh ?? '',
          ...(product.groupId
            ? { sizes: product.rows.map((row) => ({ id: row.id, label: row.size, priceKgs: row.priceKgs })) }
            : { priceKgs: product.priceKgs }),
          imageUrl: product.imageUrl,
          available: product.available,
          active: product.active,
          vegetarian: product.vegetarian ?? false,
          spicy: product.spicy ?? false,
          popular: product.popular ?? false,
          ...changes,
        }),
      });
      await loadCatalog();
      await useMenuStore.getState().refresh();
    }, successMessage);
  };

  const removeProduct = async (product: Dish) => {
    if (!window.confirm(`Удалить блюдо «${product.nameRu}»?`)) return;
    await runAction(async () => {
      await apiRequest<void>(`/admin/products/${product.id}`, { method: 'DELETE' });
      await loadCatalog();
      await useMenuStore.getState().refresh();
    }, 'Блюдо удалено.');
  };

  const removeCategory = async (category: AdminCategory) => {
    if (!window.confirm(`Удалить категорию «${category.nameRu}»?`)) return;
    await runAction(async () => {
      await apiRequest<void>(`/admin/categories/${category.id}`, { method: 'DELETE' });
      await loadCatalog();
      await useMenuStore.getState().refresh();
    }, 'Категория удалена.');
  };

  if (checkingSession) {
    return <p className="px-5 py-16 text-center text-mute">Проверяем доступ…</p>;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold uppercase tracking-widest text-brand">{RESTAURANT.name}</p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl">Панель администратора</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/" className="btn-secondary">В меню</Link>
          {authenticated && (
            <button type="button" disabled={busy} onClick={handleLogout} className="btn-secondary">
              <LogOut size={18} />
              Выйти
            </button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="mb-4 rounded-2xl bg-brand/10 px-4 py-3 font-semibold text-brand">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-2xl bg-green-500/10 px-4 py-3 font-semibold text-green-700">{notice}</p>}

      {!authenticated ? (
        <form onSubmit={handleLogin} className="mx-auto max-w-md rounded-3xl border border-line bg-surface p-5 sm:p-7">
          <h2 className="font-display text-xl">Вход</h2>
          <label className="mt-5 block text-sm font-bold">
            Логин
            <input
              required
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="mt-2 h-12 w-full rounded-xl border border-line bg-bg px-3 outline-none focus:border-brand"
            />
          </label>
          <label className="mt-4 block text-sm font-bold">
            Пароль
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-2 h-12 w-full rounded-xl border border-line bg-bg px-3 outline-none focus:border-brand"
            />
          </label>
          <button type="submit" disabled={busy} className="btn-primary mt-6 w-full">
            {busy ? 'Входим…' : 'Войти'}
          </button>
        </form>
      ) : (
        <div className="space-y-6">
          <div role="tablist" className="flex gap-1.5 rounded-2xl border border-line bg-surface p-1.5">
            {([['menu', 'Меню'], ['bookings', 'Брони'], ['waiters', 'Официанты']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`min-w-0 flex-1 rounded-xl px-2 py-2.5 text-sm font-bold transition ${tab === id ? 'bg-brand text-white shadow' : 'text-mute hover:text-ink'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'bookings' && <AdminBookings />}
          {tab === 'waiters' && <AdminWaiters />}
          <div className={`space-y-8 ${tab === 'menu' ? '' : 'hidden'}`}>
          <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="font-display text-xl">Категории</h2>
              <span className="text-sm text-mute">Вошли как {username}</span>
            </div>
            <form onSubmit={handleCategorySubmit} className="grid gap-3 sm:grid-cols-2">
              <input
                required
                aria-label="Название категории на русском"
                placeholder="Название на русском"
                value={categoryForm.nameRu}
                onChange={(event) => setCategoryForm({ ...categoryForm, nameRu: event.target.value })}
                className="admin-input"
              />
              <label className="flex min-h-12 items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={categoryForm.active}
                  onChange={(event) => setCategoryForm({ ...categoryForm, active: event.target.checked })}
                />
                Показывать категорию в меню
              </label>
              <div className="admin-label sm:col-span-2">
                Фото раздела (для карусели на главной)
                <div className="flex flex-wrap items-center gap-3">
                  {categoryForm.imageUrl && (
                    <img src={categoryForm.imageUrl} alt="Фото раздела" className="h-40 max-w-full rounded-2xl border border-line object-cover" />
                  )}
                  <input ref={categoryImageInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => void handleCategoryImageSelect(event)} />
                  <button type="button" disabled={categoryImageUploading} onClick={() => categoryImageInput.current?.click()} className="btn-secondary min-h-12">
                    <ImagePlus size={18} />
                    {categoryImageUploading ? 'Загрузка…' : 'Загрузить фото'}
                  </button>
                  {categoryForm.imageUrl && (
                    <button type="button" onClick={() => setCategoryForm({ ...categoryForm, imageUrl: '' })} className="btn-secondary min-h-12">
                      <X size={18} />
                      Убрать фото
                    </button>
                  )}
                </div>
                {categoryImageError && <span role="alert" className="text-sm font-semibold text-brand">{categoryImageError}</span>}
                <span className="text-xs font-medium text-mute">Не забудьте нажать «Сохранить категорию».</span>
              </div>
              <label className="admin-label">
                Порядок
                <input
                  type="number"
                  min="0"
                  value={categoryForm.sortOrder}
                  onChange={(event) => setCategoryForm({ ...categoryForm, sortOrder: Number(event.target.value) })}
                  className="admin-input"
                />
              </label>
              <div className="flex gap-2">
                <button type="submit" disabled={busy || categoryImageUploading} className="btn-primary flex-1">
                  {editingCategoryId ? <Save size={18} /> : <Plus size={18} />}
                  {editingCategoryId ? 'Сохранить категорию' : 'Добавить категорию'}
                </button>
                {editingCategoryId && (
                  <button type="button" onClick={() => { setEditingCategoryId(null); setCategoryForm(blankCategory); }} className="btn-secondary" aria-label="Отменить редактирование">
                    <X size={18} />
                  </button>
                )}
              </div>
            </form>
            <ul className="mt-5 divide-y divide-line">
              {catalog.categories.map((category) => (
                <li key={category.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-bold">{category.nameRu} <span className="font-medium text-mute">/ {category.nameEn}</span></p>
                    <p className="text-xs text-mute">{category.active ? 'Опубликована' : 'Скрыта'}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => editCategory(category)} className="btn-secondary min-h-10">Изменить</button>
                    <button type="button" disabled={busy} onClick={() => void removeCategory(category)} className="icon-btn !h-10 !w-10 text-brand" aria-label={`Удалить ${category.nameRu}`}>
                      <Trash2 size={17} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section ref={productFormRef} className="scroll-mt-4 rounded-3xl border border-line bg-surface p-4 sm:p-6">
            <h2 className="mb-5 font-display text-xl">{editingProductId ? 'Редактировать блюдо' : 'Добавить блюдо'}</h2>
            {catalog.categories.length === 0 ? (
              <p className="rounded-xl bg-brand/10 p-4 text-sm font-semibold text-brand">Сначала добавьте категорию.</p>
            ) : (
              <form onSubmit={handleProductSubmit} className="grid gap-3 sm:grid-cols-2">
                <label className="admin-label">
                  Название на русском
                  <input required value={productForm.nameRu} onChange={(event) => setProductForm({ ...productForm, nameRu: event.target.value })} className="admin-input" />
                </label>
                <label className="admin-label">
                  Описание на русском
                  <textarea rows={3} value={productForm.descriptionRu} onChange={(event) => setProductForm({ ...productForm, descriptionRu: event.target.value })} className="admin-input" />
                </label>
                <p className="text-xs text-mute sm:col-span-2">
                  Пишите только по-русски: кыргызский, английский и китайский переводы появятся автоматически при сохранении
                  и обновятся, если вы измените русский текст.
                </p>
                {productForm.sizes.length === 0 && (
                <label className="admin-label">
                  Цена (сом)
                  <input
                    required
                    type="number"
                    min="1"
                    step="1"
                    value={productForm.priceKgs || ''}
                    onChange={(event) => setProductForm({ ...productForm, priceKgs: Number(event.target.value) })}
                    className="admin-input"
                  />
                </label>
                )}
                <label className="admin-label">
                  Категория
                  <select required value={productForm.categoryId} onChange={(event) => setProductForm({ ...productForm, categoryId: event.target.value })} className="admin-input">
                    {catalog.categories.map((category) => <option key={category.id} value={category.id}>{category.nameRu}</option>)}
                  </select>
                </label>
                <div className="space-y-3 sm:col-span-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      ref={imageInput}
                      type="file"
                      accept="image/*"
                      onChange={(event) => void handleImageSelect(event)}
                      className="sr-only"
                      aria-label={t('admin.uploadImage')}
                    />
                    <button
                      type="button"
                      onClick={() => imageInput.current?.click()}
                      disabled={imageUploading}
                      className="btn-secondary min-h-12"
                    >
                      <ImagePlus size={19} />
                      {imageUploading ? t('admin.imageUploading') : t('admin.uploadImage')}
                    </button>
                    {imageUploading && <span role="status" className="text-sm text-mute">{t('admin.imageUploading')}</span>}
                  </div>
                  {imageUploadError && <p role="alert" className="text-sm font-semibold text-brand">{imageUploadError}</p>}
                  {(imagePreview || productForm.imageUrl) && (
                    <ProductImage
                      src={imagePreview || productForm.imageUrl}
                      alt={t('admin.imagePreview')}
                      className="h-40 w-full rounded-2xl sm:max-w-xs"
                    />
                  )}
                  <label className="admin-label">
                    Ссылка на фото
                    <input
                      type="text"
                      placeholder="https://… или /menu/photo.jpg"
                      value={productForm.imageUrl}
                      onChange={(event) => {
                        setProductForm({ ...productForm, imageUrl: event.target.value });
                        setImagePreview('');
                      }}
                      className="admin-input"
                    />
                  </label>
                </div>
                <label className="admin-label sm:col-span-2">
                  Номер в категории (1 — первое; пусто — в конец)
                  <input
                    type="number"
                    min="1"
                    placeholder="в конец"
                    value={productForm.position}
                    onChange={(event) => setProductForm({ ...productForm, position: event.target.value })}
                    className="admin-input sm:max-w-xs"
                  />
                  <span className="text-xs font-normal text-mute">
                    Меняйте номер — блюда меняются местами (со всеми размерами). Новое встаёт на этот номер, остальные сдвигаются.
                  </span>
                </label>
                <fieldset className="grid gap-3 rounded-2xl border border-line bg-surface p-3 sm:col-span-2">
                  <legend className="px-1 text-sm font-extrabold">Размеры и цены (необязательно)</legend>
                  <p className="text-xs text-mute">
                    Если у блюда несколько размеров (30 / 40 см, 0,5 / 1 л), добавьте их здесь: на сайте будет одна карточка с выбором размера.
                    Название блюда пишите без размера, он добавится сам. Общая цена тогда не нужна.
                  </p>
                  {productForm.sizes.map((size, index) => (
                    <div key={index} className="flex flex-wrap items-center gap-2">
                      <input
                        aria-label={`Размер ${index + 1}`}
                        placeholder="Например: 0,5 порции"
                        value={size.label}
                        onChange={(event) => setProductForm({ ...productForm, sizes: productForm.sizes.map((item, i) => (i === index ? { ...item, label: event.target.value } : item)) })}
                        className="admin-input min-w-0 flex-1 basis-40"
                      />
                      <input
                        type="number"
                        min="1"
                        step="1"
                        aria-label={`Цена размера ${index + 1}, сом`}
                        placeholder="Цена, сом"
                        value={size.price}
                        onChange={(event) => setProductForm({ ...productForm, sizes: productForm.sizes.map((item, i) => (i === index ? { ...item, price: event.target.value } : item)) })}
                        className="admin-input w-32"
                      />
                      <button
                        type="button"
                        onClick={() => setProductForm({ ...productForm, sizes: productForm.sizes.filter((_, i) => i !== index) })}
                        className="icon-btn !h-10 !w-10 text-brand"
                        aria-label={`Убрать размер ${index + 1}`}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setProductForm({
                        ...productForm,
                        sizes: [...productForm.sizes, { label: '', price: productForm.sizes.length === 0 && productForm.priceKgs ? String(productForm.priceKgs) : '' }],
                      })
                    }
                    className="btn-secondary min-h-11 justify-self-start"
                  >
                    <Plus size={18} />
                    Добавить размер
                  </button>
                </fieldset>
                <fieldset className="grid gap-1 rounded-2xl border border-line bg-surface p-3 sm:col-span-2">
                  <legend className="px-1 text-sm font-extrabold">Значки на карточке блюда</legend>
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={productForm.vegetarian} onChange={(event) => setProductForm({ ...productForm, vegetarian: event.target.checked })} />
                    <span aria-hidden="true">🌿</span> Вегетарианское (зелёный листик)
                  </label>
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={productForm.spicy} onChange={(event) => setProductForm({ ...productForm, spicy: event.target.checked })} />
                    <span aria-hidden="true">🌶️</span> Острое (красный перчик)
                  </label>
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={productForm.popular} onChange={(event) => setProductForm({ ...productForm, popular: event.target.checked })} />
                    <span aria-hidden="true">🔥</span> Хит продаж (огонь)
                  </label>
                </fieldset>
                <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={productForm.available} onChange={(event) => setProductForm({ ...productForm, available: event.target.checked })} />
                  Блюдо доступно для заказа
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={productForm.active} onChange={(event) => setProductForm({ ...productForm, active: event.target.checked })} />
                  Показывать блюдо в меню
                </label>
                <div className="flex gap-2 sm:col-span-2">
                  <button type="submit" disabled={busy || imageUploading} className="btn-primary flex-1">
                    {editingProductId ? <Save size={18} /> : <Plus size={18} />}
                    {editingProductId ? 'Сохранить блюдо' : 'Добавить блюдо'}
                  </button>
                  {editingProductId && (
                    <button type="button" onClick={() => { setEditingProductId(null); setProductForm(blankProduct(catalog.categories[0]?.id ?? '')); setImagePreview(''); setImageUploadError(''); }} className="btn-secondary" aria-label="Отменить редактирование">
                      <X size={18} />
                    </button>
                  )}
                </div>
              </form>
            )}

            <div className="relative mt-6">
              <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
              <input
                type="search"
                value={dishSearch}
                onChange={(event) => setDishSearch(event.target.value)}
                placeholder="Найти блюдо по названию…"
                aria-label="Найти блюдо"
                className="admin-input !pl-11"
              />
            </div>
            {dishSearch.trim() && (
              <p className="mt-2 text-xs text-mute">Найдено: {visibleProducts.length} из {dishes.length}</p>
            )}
            <div className="mt-3 space-y-3">
              {visibleProducts.length === 0 && dishes.length > 0 && (
                <p className="rounded-xl bg-bg p-4 text-sm text-mute">Ничего не найдено.</p>
              )}
              {visibleProducts.map((product) => (
                <article key={product.id} className="rounded-2xl border border-line bg-bg p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="flex flex-wrap items-center gap-2 font-extrabold">
                        <span><span className="text-brand">№{product.position}</span> {product.nameRu} <span className="font-medium text-mute">/ {product.nameEn}</span></span>
                        <DishBadges vegetarian={product.vegetarian} spicy={product.spicy} popular={product.popular} />
                      </h3>
                      <p className="mt-1 text-sm text-mute">
                        {product.category.nameRu} · {product.groupId ? `${product.rows.map((row) => `${row.size?.ru ?? ''} — ${row.priceKgs.toLocaleString('ru-RU')} с`).join(' · ')}` : `${product.priceKgs.toLocaleString('ru-RU')} с`}
                      </p>
                      <p className="mt-1 text-xs font-bold text-brand">
                        {!product.active ? 'Скрыто' : product.available ? 'Доступно' : 'Временно нет в наличии'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busy} onClick={() => void updateProduct(product, { available: !product.available }, product.available ? 'Блюдо отмечено как временно недоступное.' : 'Блюдо снова доступно.')} className="btn-secondary min-h-10">
                        {product.available ? 'Нет в наличии' : 'Снова доступно'}
                      </button>
                      <button type="button" disabled={busy} onClick={() => void updateProduct(product, { popular: !product.popular }, product.popular ? 'Значок «Хит продаж» снят.' : 'Блюдо отмечено как хит продаж.')} className="btn-secondary min-h-10">
                        {product.popular ? '🔥 Снять хит' : '🔥 Хит'}
                      </button>
                      <button type="button" onClick={() => editProduct(product)} className="btn-secondary min-h-10">Изменить</button>
                      <button type="button" disabled={busy} onClick={() => void updateProduct(product, { active: !product.active }, product.active ? 'Блюдо скрыто из меню.' : 'Блюдо опубликовано.')} className="btn-secondary min-h-10">
                        {product.active ? 'Скрыть' : 'Показать'}
                      </button>
                      <button type="button" disabled={busy} onClick={() => void removeProduct(product)} className="icon-btn !h-10 !w-10 text-brand" aria-label={`Удалить ${product.nameRu}`}>
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
          </div>
        </div>
      )}
    </div>
  );
}
