import { create } from 'zustand';
import { apiRequest } from '../lib/api';
import { darken, fontById, rgbTriple, themeById, type CardStyle, type HomeView } from '../lib/themes';
import { useSettings, setDefaultTheme } from './settings';

/** Внешний вид сайта (вкладка «Вид» в админке). */
export interface Appearance {
  theme: string;
  primary: string | null;
  accent: string | null;
  font: string;
  cardStyle: CardStyle;
  homeView: HomeView;
  logoUrl: string;
  coverUrl: string;
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'light',
  primary: null,
  accent: null,
  font: 'manrope',
  cardStyle: 'grid',
  homeView: 'list',
  logoUrl: '',
  coverUrl: '',
};

const CACHE_KEY = 'qrmenu-appearance';
const VARS = ['--bg', '--surface', '--ink', '--mute', '--line', '--brand', '--brand-dark', '--copper', '--copper-dark'] as const;

function readCache(): Appearance {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) return { ...DEFAULT_APPEARANCE, ...(JSON.parse(raw) as Partial<Appearance>) };
  } catch {
    /* ignore */
  }
  return DEFAULT_APPEARANCE;
}

function loadFont(googleQuery: string) {
  const id = `font-${googleQuery.split(':')[0]}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${googleQuery}&display=swap`;
  document.head.appendChild(link);
}

/** Применяет тему, цвета и шрифт к странице (CSS-переменные на <html>). */
export function applyAppearance(a: Appearance) {
  const root = document.documentElement;
  const theme = themeById(a.theme);
  setDefaultTheme(theme.dark ? 'dark' : 'light');
  const mode = useSettings.getState().theme;
  // Палитру темы берём целиком, если режим (светлый/тёмный) совпадает с темой; иначе — стандартные нейтральные цвета.
  const matches = (mode === 'dark') === theme.dark;
  const set = (name: (typeof VARS)[number], hex: string | null) => {
    if (hex) root.style.setProperty(name, rgbTriple(hex));
    else root.style.removeProperty(name);
  };
  set('--bg', matches ? theme.bg : null);
  set('--surface', matches ? theme.surface : null);
  set('--ink', matches ? theme.ink : null);
  set('--mute', matches ? theme.mute : null);
  set('--line', matches ? theme.line : null);
  const customised = a.theme !== 'light' || a.primary || a.accent;
  const brand = a.primary ?? (customised ? theme.brand : null);
  const brandDark = a.primary ? darken(a.primary) : customised ? theme.brandDark : null;
  const copper = a.accent ?? (customised ? theme.copper : null);
  const copperDark = a.accent ? darken(a.accent) : customised ? theme.copperDark : null;
  set('--brand', brand);
  set('--brand-dark', brandDark);
  set('--copper', copper);
  set('--copper-dark', copperDark);

  const font = fontById(a.font);
  if (font.id === 'manrope') {
    root.style.removeProperty('--font-sans');
    root.style.removeProperty('--font-display');
  } else {
    loadFont(font.google);
    root.style.setProperty('--font-sans', `${font.family}, system-ui, sans-serif`);
    root.style.setProperty('--font-display', `${font.family}, system-ui, sans-serif`);
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#171b17' : (brand ?? '#355D45'));
}

interface AppearanceState {
  appearance: Appearance;
  loaded: boolean;
  load: () => Promise<void>;
  /** Показать вид без сохранения (живой предпросмотр в админке). */
  preview: (a: Appearance) => void;
}

const initial = readCache();

export const useAppearance = create<AppearanceState>((set) => ({
  appearance: initial,
  loaded: false,
  load: async () => {
    try {
      const data = await apiRequest<Appearance>('/appearance');
      const next = { ...DEFAULT_APPEARANCE, ...data };
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      set({ appearance: next, loaded: true });
      applyAppearance(next);
    } catch {
      set({ loaded: true });
    }
  },
  preview: (a) => {
    set({ appearance: a });
    applyAppearance(a);
  },
}));

applyAppearance(initial);
// Гость переключил светлую/тёмную тему — пересчитываем палитру.
useSettings.subscribe((state, prev) => {
  if (state.theme !== prev.theme) applyAppearance(useAppearance.getState().appearance);
});

export function cacheAppearance(a: Appearance) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(a));
  } catch {
    /* ignore */
  }
}
