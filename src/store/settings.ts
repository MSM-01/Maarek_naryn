import { create } from 'zustand';

export type Theme = 'light' | 'dark';
export type Lang = 'ru' | 'ky' | 'en' | 'zh';

const THEME_KEY = 'qrmenu-theme';
const LANG_KEY = 'qrmenu-lang';

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* localStorage может быть недоступен (приватный режим) */
  }
}

export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#171b17' : '#355D45');
}

function applyLang(lang: Lang) {
  document.documentElement.lang = lang;
}

interface SettingsState {
  theme: Theme;
  lang: Lang;
  toggleTheme: () => void;
  setLang: (lang: Lang) => void;
}

const savedTheme = read<Theme | ''>(THEME_KEY, ['light', 'dark', ''], '');
const initialTheme: Theme = savedTheme || 'light';
const initialLang = read<Lang>(LANG_KEY, ['ru', 'ky', 'en', 'zh'], 'ru');
applyTheme(initialTheme);
applyLang(initialLang);

/** Гость сам выбирал тему кнопкой в шапке — тогда тема из «Вид» её не перебивает. */
let themeExplicit = savedTheme !== '';

/** Тема по умолчанию от администратора (например, «Тёмная»), пока гость не выбрал свою. */
export function setDefaultTheme(mode: Theme) {
  if (themeExplicit || useSettings.getState().theme === mode) return;
  applyTheme(mode);
  useSettings.setState({ theme: mode });
}

export const useSettings = create<SettingsState>((set, get) => ({
  theme: initialTheme,
  lang: initialLang,
  toggleTheme: () => {
    const next: Theme = get().theme === 'light' ? 'dark' : 'light';
    themeExplicit = true;
    write(THEME_KEY, next);
    applyTheme(next);
    set({ theme: next });
  },
  setLang: (lang) => {
    write(LANG_KEY, lang);
    applyLang(lang);
    set({ lang });
  },
}));
