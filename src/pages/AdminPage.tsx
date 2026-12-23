import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Languages, LogOut, Plus, RotateCcw, Save, Search, Trash2, X } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AdminPush from '../components/AdminPush';
import { disablePush } from '../lib/push';
import AdminBookings from '../components/AdminBookings';
import AdminWaiters from '../components/AdminWaiters';
import AdminVariants, { type VariantForm } from '../components/AdminVariants';
import AdminAppearance from '../components/AdminAppearance';
import AdminReports from '../components/AdminReports';
import AdminPopular from '../components/AdminPopular';
import ProductImage from '../components/ProductImage';
import DishBadges from '../components/DishBadges';
import { apiRequest, uploadBinary } from '../lib/api';
import { compressImage } from '../lib/image';
import { useI18n } from '../i18n/useI18n';
import { useMenuStore } from '../store/menu';
import StockControl, { stockLabel } from '../components/StockControl';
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

interface AdminProduct {
  id: string;
  externalId?: string | null;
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
  stock?: number | null;
  active: boolean;
  vegetarian: boolean;
  spicy: boolean;
  popular: boolean;
  variants?: VariantForm[] | null;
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

interface ProductForm {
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
  variants: VariantForm[];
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

function productBody(item: AdminProduct, sortOrder: number) {
  return {
    categoryId: item.categoryId,
    nameRu: item.nameRu,
    nameKy: item.nameKy ?? '',
    nameEn: item.nameEn,
    nameZh: item.nameZh ?? '',
    descriptionRu: item.descriptionRu,
    descriptionKy: item.descriptionKy ?? '',
    descriptionEn: item.descriptionEn,
    descriptionZh: item.descriptionZh ?? '',
    priceKgs: item.priceKgs,
    imageUrl: item.imageUrl,
    available: item.available,
    active: item.active,
    vegetarian: item.vegetarian ?? false,
    spicy: item.spicy ?? false,
    popular: item.popular ?? false,
    variants: item.variants ?? [],
    sortOrder,
  };
}

const blankCategory: CategoryForm = { imageUrl: '', nameRu: '', nameKy: '', nameEn: '', nameZh: '', active: true, sortOrder: 0 };
const blankProduct = (categoryId = ''): ProductForm => ({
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
  variants: [],
  sortOrder: 0,
});

export default function AdminPage() {
  const { t } = useI18n();
  const [checkingSession, setCheckingSession] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [username, setUsername] = useState('');
  const [demo, setDemo] = useState(false);
  const [password, setPassword] = useState('');
  const [catalog, setCatalog] = useState<Catalog>({ categories: [], products: [] });
  const [categoryForm, setCategoryForm] = useState<CategoryForm>(blankCategory);
  const [productForm, setProductForm] = useState<ProductForm>(blankProduct());
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [positionInput, setPositionInput] = useState('');
  const [catPosition, setCatPosition] = useState('');
  const [dishSearch, setDishSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [translating, setTranslating] = useState(false);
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
  const navigate = useNavigate();
  const rawTab = searchParams.get('tab');
  type Tab = 'menu' | 'bookings' | 'waiters' | 'reports' | 'view';
  const tab: Tab = rawTab === 'bookings' || rawTab === 'waiters' || rawTab === 'reports' || rawTab === 'view' ? rawTab : 'menu';
  const setTab = (next: Tab) => setSearchParams(next === 'menu' ? {} : { tab: next }, { replace: true });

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
    apiRequest<{ username: string; demo?: boolean }>('/admin/session')
      .then((session) => {
        setUsername(session.username);
        setDemo(Boolean(session.demo));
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

  // Счётчик новых заявок на бронь: на вкладке «Брони» и в заголовке окна. Обновляется раз в 30 секунд.
  const [newBookings, setNewBookings] = useState(0);
  useEffect(() => {
    if (!authenticated) return;
    let stopped = false;
    const poll = () => {
      if (document.visibilityState !== 'visible') return;
      apiRequest<{ newCount: number }>('/admin/reservations/summary')
        .then((r) => !stopped && setNewBookings(r.newCount))
        .catch(() => undefined);
    };
    poll();
    const timer = window.setInterval(poll, 30_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [authenticated]);

  useEffect(() => {
    const base = `${RESTAURANT.name} — меню`;
    document.title = authenticated && newBookings > 0 ? `(${newBookings}) Новые брони — ${RESTAURANT.name}` : base;
    return () => {
      document.title = base;
    };
  }, [authenticated, newBookings]);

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
      const body = JSON.stringify({ username: username.trim(), password });
      let session: { username: string };
      try {
        session = await apiRequest<{ username: string }>('/admin/login', { method: 'POST', body });
      } catch (adminError) {
        if (!(adminError instanceof Error) || adminError.message !== 'Неверный логин или пароль.') throw adminError;
        // Не администратор — пробуем войти как официант.
        await apiRequest('/waiter/login', { method: 'POST', body });
        navigate('/staff', { replace: true });
        return;
      }
      setUsername(session.username);
      apiRequest<{ demo: boolean }>('/admin/demo').then((d) => setDemo(d.demo)).catch(() => undefined);
      setPassword('');
      setAuthenticated(true);
    }, 'Вход выполнен.');
  };

  const handleLogout = async () => {
    await runAction(async () => {
      // Сначала отписываем этот телефон от пуша о бронях (пока сессия ещё действует).
      await disablePush();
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
      const saved = await apiRequest<{ id: string }>(`/admin/categories${editingCategoryId ? `/${editingCategoryId}` : ''}`, {
        method: editingCategoryId ? 'PUT' : 'POST',
        body: JSON.stringify({ ...form, imageUrl: form.imageUrl?.trim() ? form.imageUrl : null }),
      });
      await placeCategory(saved.id, catPosition);
      setCatPosition('');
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
      const { form: translated, warning } = await translateForSave(productForm, original);
      // Названия размеров на других языках: берём перевод для пустых полей (если перевод недоступен — остаётся русский).
      const variants = await Promise.all(
        translated.variants.map(async (v) => {
          if (v.nameKy && v.nameEn && v.nameZh) return v;
          try {
            const tr = await requestTranslation(v.nameRu);
            return { ...v, nameKy: v.nameKy || tr.nameKy, nameEn: v.nameEn || tr.nameEn, nameZh: v.nameZh || tr.nameZh || '' };
          } catch {
            return { ...v, nameKy: v.nameKy || v.nameRu, nameEn: v.nameEn || v.nameRu, nameZh: v.nameZh || v.nameRu };
          }
        }),
      );
      const form = { ...translated, variants, priceKgs: variants.length ? Math.min(...variants.map((v) => v.priceKgs)) : translated.priceKgs };
      if (form !== productForm) setProductForm(form);
      const saved = await apiRequest<{ id: string }>(`/admin/products${editingProductId ? `/${editingProductId}` : ''}`, {
        method: editingProductId ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...form,
          imageUrl: form.imageUrl.trim() || null,
        }),
      });
      await placeInCategory(saved.id, form.categoryId, positionInput);
      setPositionInput('');
      await loadCatalog();
      await useMenuStore.getState().refresh();
      setProductForm(blankProduct(catalog.categories[0]?.id ?? ''));
      setEditingProductId(null);
      setImagePreview('');
      if (warning) setError(warning);
    }, editingProductId ? 'Блюдо обновлено.' : 'Блюдо добавлено.');
  };

  // Кнопка «Перевести с русского»: заполняет кыргызский и английский заново, чтобы проверить до сохранения.
  const runTranslation = async (action: () => Promise<void>) => {
    setTranslating(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice('Перевод готов. Проверьте его и сохраните.');
    } catch (translateError) {
      setError(translateError instanceof Error ? translateError.message : 'Не удалось перевести.');
    } finally {
      setTranslating(false);
    }
  };

  const translateCategory = () => {
    if (!categoryForm.nameRu.trim()) return setError('Сначала напишите название на русском.');
    return runTranslation(async () => {
      const translation = await requestTranslation(categoryForm.nameRu);
      setCategoryForm((current) => ({ ...current, nameEn: translation.nameEn, nameKy: translation.nameKy, nameZh: translation.nameZh }));
    });
  };

  const translateProduct = () => {
    if (!productForm.nameRu.trim()) return setError('Сначала напишите название блюда на русском.');
    return runTranslation(async () => {
      const translation = await requestTranslation(productForm.nameRu, productForm.descriptionRu);
      setProductForm((current) => ({
        ...current,
        nameEn: translation.nameEn,
        nameKy: translation.nameKy,
        nameZh: translation.nameZh,
        descriptionEn: translation.descriptionEn,
        descriptionKy: translation.descriptionKy,
        descriptionZh: translation.descriptionZh,
      }));
    });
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
    setCatPosition(String(catalog.categories.findIndex((c) => c.id === category.id) + 1));
  };

  const editProduct = (product: AdminProduct) => {
    setProductForm({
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
      variants: product.variants ?? [],
      sortOrder: product.sortOrder,
    });
    setImagePreview(product.imageUrl ?? '');
    setImageUploadError('');
    setEditingProductId(product.id);
    setPositionInput(String(catalog.products.filter((p) => p.categoryId === product.categoryId).findIndex((p) => p.id === product.id) + 1));
  };

  const updateProduct = async (product: AdminProduct, changes: Partial<ProductForm>, successMessage: string) => {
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
          priceKgs: product.priceKgs,
          imageUrl: product.imageUrl,
          available: product.available,
          active: product.active,
          vegetarian: product.vegetarian ?? false,
          spicy: product.spicy ?? false,
          popular: product.popular ?? false,
          variants: product.variants ?? [],
          sortOrder: product.sortOrder,
          ...changes,
        }),
      });
      await loadCatalog();
      await useMenuStore.getState().refresh();
    }, successMessage);
  };

  const removeProduct = async (product: AdminProduct) => {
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

  /** Ставит раздел на нужный номер в списке (пусто — в конец), остальные сдвигаются. */
  const placeCategory = async (categoryId: string, position: string) => {
    const fresh = await apiRequest<Catalog>('/admin/catalog');
    const me = fresh.categories.find((c) => c.id === categoryId);
    if (!me) return;
    const others = fresh.categories.filter((c) => c.id !== categoryId);
    const at = position.trim() ? Math.min(Math.max(Number(position) - 1, 0), others.length) : others.length;
    const order = [...others.slice(0, at), me, ...others.slice(at)];
    for (const [index, item] of order.entries()) {
      if (item.sortOrder === index + 1) continue;
      await apiRequest(`/admin/categories/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          nameRu: item.nameRu,
          nameKy: item.nameKy ?? '',
          nameEn: item.nameEn,
          nameZh: item.nameZh ?? '',
          imageUrl: item.imageUrl || null,
          active: item.active,
          sortOrder: index + 1,
        }),
      });
    }
  };

  /** Ставит блюдо на нужный номер в категории (пусто — в конец), остальные сдвигаются. */
  const placeInCategory = async (productId: string, categoryId: string, position: string) => {
    const fresh = await apiRequest<Catalog>('/admin/catalog');
    const group = fresh.products.filter((p) => p.categoryId === categoryId);
    const me = group.find((p) => p.id === productId);
    if (!me) return;
    const others = group.filter((p) => p.id !== productId);
    const at = position.trim() ? Math.min(Math.max(Number(position) - 1, 0), others.length) : others.length;
    const order = [...others.slice(0, at), me, ...others.slice(at)];
    for (const [index, item] of order.entries()) {
      if (item.sortOrder === index + 1) continue;
      await apiRequest(`/admin/products/${item.id}`, { method: 'PUT', body: JSON.stringify(productBody(item, index + 1)) });
    }
  };

  /** Меняет блюдо или категорию местами с соседом (▲ / ▼). Нумерация в списке — с 1. */
  const moveCategory = async (index: number, delta: -1 | 1) => {
    const list = catalog.categories;
    const other = index + delta;
    if (other < 0 || other >= list.length) return;
    const order = list.map((c) => c.id);
    [order[index], order[other]] = [order[other], order[index]];
    await runAction(async () => {
      for (const [position, id] of order.entries()) {
        const category = list.find((c) => c.id === id)!;
        if (category.sortOrder === position + 1) continue;
        await apiRequest(`/admin/categories/${id}`, {
          method: 'PUT',
          body: JSON.stringify({
            nameRu: category.nameRu,
            nameKy: category.nameKy ?? '',
            nameEn: category.nameEn,
            nameZh: category.nameZh ?? '',
            imageUrl: category.imageUrl || null,
            active: category.active,
            sortOrder: position + 1,
          }),
        });
      }
      await loadCatalog();
      await useMenuStore.getState().refresh();
    }, 'Порядок разделов изменён.');
  };

  const moveProduct = async (product: AdminProduct, delta: -1 | 1) => {
    const group = catalog.products.filter((p) => p.categoryId === product.categoryId);
    const index = group.findIndex((p) => p.id === product.id);
    const other = index + delta;
    if (other < 0 || other >= group.length) return;
    const order = [...group];
    [order[index], order[other]] = [order[other], order[index]];
    await runAction(async () => {
      for (const [position, item] of order.entries()) {
        if (item.sortOrder === position + 1) continue;
        await apiRequest(`/admin/products/${item.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            categoryId: item.categoryId,
            nameRu: item.nameRu,
            nameKy: item.nameKy ?? '',
            nameEn: item.nameEn,
            nameZh: item.nameZh ?? '',
            descriptionRu: item.descriptionRu,
            descriptionKy: item.descriptionKy ?? '',
            descriptionEn: item.descriptionEn,
            descriptionZh: item.descriptionZh ?? '',
            priceKgs: item.priceKgs,
            imageUrl: item.imageUrl,
            available: item.available,
            active: item.active,
            vegetarian: item.vegetarian ?? false,
            spicy: item.spicy ?? false,
            popular: item.popular ?? false,
            variants: item.variants ?? [],
            sortOrder: position + 1,
          }),
        });
      }
      await loadCatalog();
      await useMenuStore.getState().refresh();
    }, 'Порядок блюд изменён.');
  };

  const resetDemo = async () => {
    if (!window.confirm('Сбросить демо? Заказы, брони и журнал будут удалены, блюда, добавленные вручную, тоже.')) return;
    await runAction(async () => {
      await apiRequest('/admin/demo-reset', { method: 'POST' });
      await loadCatalog();
      await useMenuStore.getState().refresh();
    }, 'Демо сброшено.');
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
          <AdminPush />
          <div role="tablist" className="flex gap-1.5 rounded-2xl border border-line bg-surface p-1.5">
            {([['menu', 'Меню'], ['bookings', 'Брони'], ['waiters', 'Официанты'], ['reports', 'Отчёты'], ['view', 'Вид']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`min-w-0 flex-1 rounded-xl px-2 py-2.5 text-sm font-bold transition ${tab === id ? 'bg-brand text-white shadow' : 'text-mute hover:text-ink'}`}
              >
                {label}
                {id === 'bookings' && newBookings > 0 && (
                  <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-extrabold text-white">{newBookings}</span>
                )}
              </button>
            ))}
          </div>
          {tab === 'bookings' && <AdminBookings />}
          {tab === 'waiters' && <AdminWaiters />}
          {tab === 'reports' && <AdminReports />}
          {tab === 'view' && <AdminAppearance />}
          <div className={`space-y-8 ${tab === 'menu' ? '' : 'hidden'}`}>
          <AdminPopular products={catalog.products} />
          <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="font-display text-xl">Категории</h2>
              <span className="text-sm text-mute">Вошли как {username}</span>
            </div>
            <form onSubmit={handleCategorySubmit} className="grid gap-3 sm:grid-cols-2">
              <label className="admin-label sm:col-span-2">
                Название на русском
                <input required value={categoryForm.nameRu} onChange={(event) => setCategoryForm({ ...categoryForm, nameRu: event.target.value })} className="admin-input" />
              </label>
              <p className="text-xs text-mute sm:col-span-2">
                Пишите только по-русски: кыргызский, английский и китайский переводы появятся автоматически при сохранении.
              </p>
              <details className="rounded-2xl border border-line bg-bg p-3 sm:col-span-2">
                <summary className="cursor-pointer text-sm font-bold">Переводы (необязательно, заполняются сами)</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <label className="admin-label">
                    На кыргызском
                    <input value={categoryForm.nameKy} onChange={(event) => setCategoryForm({ ...categoryForm, nameKy: event.target.value })} className="admin-input" />
                  </label>
                  <label className="admin-label">
                    На английском
                    <input value={categoryForm.nameEn} onChange={(event) => setCategoryForm({ ...categoryForm, nameEn: event.target.value })} className="admin-input" />
                  </label>
                  <label className="admin-label">
                    На китайском
                    <input value={categoryForm.nameZh ?? ''} onChange={(event) => setCategoryForm({ ...categoryForm, nameZh: event.target.value })} className="admin-input" />
                  </label>
                  <button type="button" disabled={busy || translating} onClick={() => void translateCategory()} className="btn-secondary min-h-12 sm:col-span-3">
                    <Languages size={18} />
                    {translating ? 'Переводим…' : 'Перевести с русского'}
                  </button>
                </div>
              </details>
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
              <div className="admin-label sm:col-span-2">
                <label htmlFor="cat-position">Номер в списке (1 — первая; пусто — в конец)</label>
                <input id="cat-position" type="number" min="1" placeholder="в конец" value={catPosition} onChange={(event) => setCatPosition(event.target.value)} className="admin-input sm:max-w-xs" />
                <span className="text-xs font-medium text-mute">Меняйте номер — разделы меняются местами. Новый встанет на этот номер, остальные сдвигаются.</span>
              </div>
              <label className="flex min-h-12 items-center gap-2 text-sm font-semibold sm:col-span-2">
                <input type="checkbox" checked={categoryForm.active} onChange={(event) => setCategoryForm({ ...categoryForm, active: event.target.checked })} />
                Показывать категорию в меню
              </label>
              <div className="flex gap-2">
                <button type="submit" disabled={busy || translating || categoryImageUploading} className="btn-primary flex-1">
                  {editingCategoryId ? <Save size={18} /> : <Plus size={18} />}
                  {editingCategoryId ? 'Сохранить категорию' : 'Добавить категорию'}
                </button>
                {editingCategoryId && (
                  <button type="button" onClick={() => { setEditingCategoryId(null); setCategoryForm(blankCategory); setCatPosition(''); }} className="btn-secondary" aria-label="Отменить редактирование">
                    <X size={18} />
                  </button>
                )}
              </div>
            </form>
            <ul className="mt-5 divide-y divide-line">
              {catalog.categories.map((category, index) => (
                <li key={category.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-bold"><span className="mr-2">№{index + 1}</span>{category.nameRu} <span className="font-medium text-mute">/ {category.nameEn}</span></p>
                    <p className="text-xs text-mute">{category.active ? 'Опубликована' : 'Скрыта'}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" disabled={busy || index === 0} onClick={() => void moveCategory(index, -1)} className="icon-btn !h-10 !w-10 disabled:opacity-30" aria-label={`Поднять ${category.nameRu}`}>
                      <ArrowUp size={17} />
                    </button>
                    <button type="button" disabled={busy || index === catalog.categories.length - 1} onClick={() => void moveCategory(index, 1)} className="icon-btn !h-10 !w-10 disabled:opacity-30" aria-label={`Опустить ${category.nameRu}`}>
                      <ArrowDown size={17} />
                    </button>
                    <button type="button" onClick={() => editCategory(category)} className="btn-secondary min-h-10">Изменить</button>
                    <button type="button" disabled={busy} onClick={() => void removeCategory(category)} className="icon-btn !h-10 !w-10 text-brand" aria-label={`Удалить ${category.nameRu}`}>
                      <Trash2 size={17} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-3xl border border-line bg-surface p-4 sm:p-6">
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
                  Пишите только по-русски: кыргызский, английский и китайский переводы появятся автоматически при сохранении и обновятся, если вы измените русский текст.
                </p>
                <details className="rounded-2xl border border-line bg-bg p-3 sm:col-span-2">
                  <summary className="cursor-pointer text-sm font-bold">Переводы (необязательно, заполняются сами)</summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="admin-label">
                      Название на кыргызском
                      <input value={productForm.nameKy} onChange={(event) => setProductForm({ ...productForm, nameKy: event.target.value })} className="admin-input" />
                    </label>
                    <label className="admin-label">
                      Описание на кыргызском
                      <textarea rows={2} value={productForm.descriptionKy} onChange={(event) => setProductForm({ ...productForm, descriptionKy: event.target.value })} className="admin-input" />
                    </label>
                    <label className="admin-label">
                      Название на английском
                      <input value={productForm.nameEn} onChange={(event) => setProductForm({ ...productForm, nameEn: event.target.value })} className="admin-input" />
                    </label>
                    <label className="admin-label">
                      Описание на английском
                      <textarea rows={2} value={productForm.descriptionEn} onChange={(event) => setProductForm({ ...productForm, descriptionEn: event.target.value })} className="admin-input" />
                    </label>
                    <label className="admin-label">
                      Название на китайском
                      <input value={productForm.nameZh ?? ''} onChange={(event) => setProductForm({ ...productForm, nameZh: event.target.value })} className="admin-input" />
                    </label>
                    <label className="admin-label">
                      Описание на китайском
                      <textarea rows={2} value={productForm.descriptionZh ?? ''} onChange={(event) => setProductForm({ ...productForm, descriptionZh: event.target.value })} className="admin-input" />
                    </label>
                    <button type="button" disabled={busy || translating} onClick={() => void translateProduct()} className="btn-secondary min-h-12 sm:col-span-2">
                      <Languages size={18} />
                      {translating ? 'Переводим…' : 'Перевести с русского'}
                    </button>
                  </div>
                </details>
                <label className="admin-label">
                  Цена (сом)
                  <input
                    required={productForm.variants.length === 0}
                    disabled={productForm.variants.length > 0}
                    type="number"
                    min="1"
                    step="1"
                    value={productForm.variants.length > 0 ? '' : productForm.priceKgs || ''}
                    onChange={(event) => setProductForm({ ...productForm, priceKgs: Number(event.target.value) })}
                    className="admin-input"
                  />
                </label>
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
                <div className="admin-label sm:col-span-2">
                  <label htmlFor="dish-position">Номер в категории (1 — первое; пусто — в конец)</label>
                  <input
                    id="dish-position"
                    type="number"
                    min="1"
                    placeholder="в конец"
                    value={positionInput}
                    onChange={(event) => setPositionInput(event.target.value)}
                    className="admin-input sm:max-w-xs"
                  />
                  <span className="text-xs font-medium text-mute">Меняйте номер — блюда меняются местами (со всеми размерами). Новое встанет на этот номер, остальные сдвигаются.</span>
                </div>
                <AdminVariants value={productForm.variants} basePrice={productForm.priceKgs} onChange={(variants) => setProductForm({ ...productForm, variants })} />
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
                  <button type="submit" disabled={busy || imageUploading || translating} className="btn-primary flex-1">
                    {editingProductId ? <Save size={18} /> : <Plus size={18} />}
                    {editingProductId ? 'Сохранить блюдо' : 'Добавить блюдо'}
                  </button>
                  {editingProductId && (
                    <button type="button" onClick={() => { setEditingProductId(null); setProductForm(blankProduct(catalog.categories[0]?.id ?? '')); setImagePreview(''); setImageUploadError(''); setPositionInput(''); }} className="btn-secondary" aria-label="Отменить редактирование">
                      <X size={18} />
                    </button>
                  )}
                </div>
              </form>
            )}

            <label className="relative mt-6 block">
              <span className="sr-only">Найти блюдо по названию</span>
              <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
              <input type="search" value={dishSearch} onChange={(e) => setDishSearch(e.target.value)} placeholder="Найти блюдо по названию…" className="admin-input pl-11" />
            </label>
            <div className="mt-4 space-y-3">
              {catalog.products.filter((p) => !dishSearch.trim() || `${p.nameRu} ${p.nameEn}`.toLowerCase().includes(dishSearch.trim().toLowerCase())).map((product) => {
                const group = catalog.products.filter((p) => p.categoryId === product.categoryId);
                const position = group.findIndex((p) => p.id === product.id);
                return (
                <article key={product.id} className="rounded-2xl border border-line bg-bg p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="flex flex-wrap items-center gap-2 font-extrabold">
                        <span><span className="mr-2">№{position + 1}</span>{product.nameRu} <span className="font-medium text-mute">/ {product.nameEn}</span></span>
                        <DishBadges vegetarian={product.vegetarian} spicy={product.spicy} popular={product.popular} />
                      </h3>
                      <p className="mt-1 text-sm text-mute">
                        {product.category.nameRu} ·{' '}
                        {product.variants?.length
                          ? product.variants.map((v) => `${v.nameRu} ${v.priceKgs.toLocaleString('ru-RU')} с`).join(' · ')
                          : `${product.priceKgs.toLocaleString('ru-RU')} с`}
                      </p>
                      <p className="mt-1 text-xs font-bold text-brand">
                        {!product.active ? 'Скрыто' : stockLabel({ available: product.available, stock: product.stock ?? null })}
                      </p>
                      <div className="mt-2">
                        <StockControl
                          productId={product.id}
                          scope="admin"
                          available={product.available}
                          stock={product.stock ?? null}
                          onChange={() => void loadCatalog()}
                          onError={(message) => setError(message)}
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busy || position === 0} onClick={() => void moveProduct(product, -1)} className="icon-btn !h-10 !w-10 disabled:opacity-30" aria-label={`Поднять ${product.nameRu}`}>
                        <ArrowUp size={17} />
                      </button>
                      <button type="button" disabled={busy || position === group.length - 1} onClick={() => void moveProduct(product, 1)} className="icon-btn !h-10 !w-10 disabled:opacity-30" aria-label={`Опустить ${product.nameRu}`}>
                        <ArrowDown size={17} />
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
                );
              })}
            </div>
          </section>
          {demo && (
            <section className="rounded-3xl border border-dashed border-copper bg-surface p-4 sm:p-6">
              <h2 className="font-display text-xl">Демо-режим</h2>
              <p className="mt-2 text-sm text-mute">Сайт работает как демонстрация. Кнопка вернёт меню и данные к исходному виду (то же делает команда <code>npm run demo:reset</code> на сервере).</p>
              <button type="button" disabled={busy} onClick={() => void resetDemo()} className="btn-secondary mt-4">
                <RotateCcw size={18} />
                Сбросить демо-меню
              </button>
            </section>
          )}
          </div>
        </div>
      )}
    </div>
  );
}
