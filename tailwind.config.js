/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // ЦВЕТ РЕСТОРАНА: brand — кнопки, баннер, активная категория, корзина.
        // DEFAULT — основной оттенок, dark — на 10–15% темнее (нажатие, градиент).
        // Подберите под логотип ресторана и продублируйте dark в index.html и src/store/settings.ts (theme-color).
        brand: { DEFAULT: '#355D45', dark: '#274A36' },
        copper: { DEFAULT: '#B97E42', dark: '#9C6630' },
        bg: 'rgb(var(--bg) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        mute: 'rgb(var(--mute) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Manrope', 'system-ui', 'sans-serif'],
        display: ['Montserrat', 'Manrope', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
