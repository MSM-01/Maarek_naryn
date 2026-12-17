// Темы оформления и шрифты. Тему и шрифт выбирает администратор во вкладке «Вид».

export interface ThemeDef {
  id: string;
  label: string;
  group: 'general' | 'cuisine';
  /** Тёмная тема: включается сама, пока гость не выбрал светлую/тёмную кнопкой в шапке. */
  dark: boolean;
  bg: string;
  surface: string;
  ink: string;
  mute: string;
  line: string;
  brand: string;
  brandDark: string;
  copper: string;
  copperDark: string;
}

const t = (
  id: string, label: string, group: ThemeDef['group'], dark: boolean,
  bg: string, surface: string, ink: string, mute: string, line: string,
  brand: string, brandDark: string, copper: string, copperDark: string,
): ThemeDef => ({ id, label, group, dark, bg, surface, ink, mute, line, brand, brandDark, copper, copperDark });

export const THEMES: ThemeDef[] = [
  // Общие
  t('light', 'Светлая', 'general', false, '#F5F0E0', '#FBF8EE', '#22241F', '#706858', '#D6BE9C', '#355D45', '#274A36', '#B97E42', '#9C6630'),
  t('dark', 'Тёмная', 'general', true, '#171B17', '#212721', '#F3EEDE', '#AAA390', '#4E4432', '#3F7A58', '#2F6045', '#B97E42', '#9C6630'),
  t('bright', 'Яркая', 'general', false, '#FFF7ED', '#FFFFFF', '#1F2937', '#6B7280', '#FED7AA', '#F97316', '#EA580C', '#DB2777', '#BE185D'),
  t('strict', 'Строгая', 'general', false, '#F4F4F5', '#FFFFFF', '#18181B', '#71717A', '#D4D4D8', '#27272A', '#09090B', '#71717A', '#52525B'),
  t('sea', 'Морская', 'general', false, '#ECFEFF', '#F8FEFF', '#0F2A33', '#4B6B75', '#A5D8E0', '#0E7490', '#155E75', '#F59E0B', '#D97706'),
  t('forest', 'Лесная', 'general', false, '#F1F5EC', '#F9FBF5', '#1C2A1C', '#5E6B58', '#C5D3B5', '#2F6B3A', '#235030', '#8A6D3B', '#6F5629'),
  t('soft', 'Нежная', 'general', false, '#FDF2F4', '#FFF9FA', '#3B2630', '#8A6B76', '#F2CBD5', '#D6728A', '#BD5C74', '#C79A6B', '#AA7F52'),
  t('coffee', 'Кофейня', 'general', false, '#F3EAE0', '#FAF4EC', '#2E2118', '#7A6657', '#D9C4AD', '#6F4E37', '#553A28', '#C08A52', '#A06F3C'),
  t('neon', 'Неон', 'general', true, '#0B0B14', '#15152A', '#F4F4FF', '#9A9AC4', '#2B2B52', '#8B5CF6', '#7C3AED', '#22D3EE', '#06B6D4'),
  // По кухне
  t('hotpot', 'Хот-пот', 'cuisine', false, '#FFF1EE', '#FFF8F6', '#2B1512', '#7C524B', '#F4C3BA', '#C62828', '#A31F1F', '#E8A33D', '#C98522'),
  t('sushi', 'Суши-бар', 'cuisine', false, '#F3F6F8', '#FFFFFF', '#14212B', '#5D6F7C', '#CFDAE2', '#1F3A5F', '#14283F', '#E4572E', '#C4431F'),
  t('kazan', 'Казан', 'cuisine', false, '#F6EEDC', '#FCF7EA', '#2A2016', '#7B6A4F', '#DCC59A', '#7A4B1E', '#5E3A17', '#C9942C', '#A87A1F'),
  t('chaikhana', 'Чайхана', 'cuisine', false, '#EEF5F2', '#F8FCFA', '#17302B', '#4F6E66', '#B9D6CC', '#1B7F73', '#14665C', '#D4A017', '#B3860F'),
  t('pizza', 'Пицца', 'cuisine', false, '#FFF6E8', '#FFFBF3', '#2A1B10', '#7A6248', '#F0D3A4', '#B3261E', '#8F1D17', '#3F8F3A', '#2F7230'),
  t('burger', 'Бургер', 'cuisine', false, '#FFF3D6', '#FFF9E8', '#2B1A0E', '#7A5F3B', '#F1D28B', '#D9480F', '#B83B0B', '#6B3F1D', '#52301A'),
  t('grill', 'Гриль', 'cuisine', true, '#1A1412', '#261C19', '#F5EBDD', '#B5A08A', '#4A362D', '#D1481F', '#B33A18', '#E9A23B', '#C98826'),
  t('matcha', 'Матча', 'cuisine', false, '#F1F5E6', '#F9FCF0', '#22301A', '#63734E', '#CBDDA8', '#5B8C2A', '#477022', '#B98A3E', '#9A7230'),
];

export const themeById = (id: string): ThemeDef => THEMES.find((x) => x.id === id) ?? THEMES[0];

export interface FontDef {
  id: string;
  label: string;
  family: string;
  /** Параметр family= для Google Fonts. */
  google: string;
}

export const FONTS: FontDef[] = [
  { id: 'manrope', label: 'Manrope', family: 'Manrope', google: 'Manrope:wght@400;500;600;700;800' },
  { id: 'inter', label: 'Inter', family: 'Inter', google: 'Inter:wght@400;500;600;700;800' },
  { id: 'montserrat', label: 'Montserrat', family: 'Montserrat', google: 'Montserrat:wght@400;500;600;700;800' },
  { id: 'nunito', label: 'Nunito', family: 'Nunito', google: 'Nunito:wght@400;500;600;700;800' },
  { id: 'comfortaa', label: 'Comfortaa', family: 'Comfortaa', google: 'Comfortaa:wght@400;500;600;700' },
  { id: 'playfair', label: 'Playfair Display', family: '"Playfair Display"', google: 'Playfair+Display:wght@400;500;600;700;800' },
  { id: 'lora', label: 'Lora', family: 'Lora', google: 'Lora:wght@400;500;600;700' },
  { id: 'roboto-slab', label: 'Roboto Slab', family: '"Roboto Slab"', google: 'Roboto+Slab:wght@400;500;600;700;800' },
  { id: 'unbounded', label: 'Unbounded', family: 'Unbounded', google: 'Unbounded:wght@400;500;600;700' },
];

export const fontById = (id: string): FontDef => FONTS.find((x) => x.id === id) ?? FONTS[0];

export const CARD_STYLES = [
  { id: 'list', label: 'Список' },
  { id: 'grid', label: 'Сетка' },
  { id: 'large', label: 'Крупные фото' },
  { id: 'compact', label: 'Компактный' },
  { id: 'nophoto', label: 'Меню без фото' },
] as const;
export type CardStyle = (typeof CARD_STYLES)[number]['id'];

export const HOME_VIEWS = [
  { id: 'cards', label: 'Карточки разделов' },
  { id: 'book', label: 'Книжка' },
  { id: 'list', label: 'Список' },
] as const;
export type HomeView = (typeof HOME_VIEWS)[number]['id'];

/** hex → «r g b» для CSS-переменных. */
export function rgbTriple(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

export function darken(hex: string, amount = 0.15): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (v: number) => Math.max(0, Math.round(v * (1 - amount)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Контраст двух цветов (1–21). Для кнопок с белым текстом нужно не меньше 3, для обычного текста — 4,5. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
