import colors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Neutral (zinc) replaces slate everywhere, for a calmer, more premium surface palette.
      colors: { slate: colors.zinc, brand: Object.fromEntries([50, 100, 500, 600, 700, 900].map((n) => [n, `rgb(var(--b-${n}) / <alpha-value>)`])) },
      fontFamily: { sans: ['"Inter Variable"', '"IBM Plex Sans Arabic"', 'system-ui', 'sans-serif'] },
      // Tighter radius scale (design tokens): sm 6 · md 8 · lg 10 · xl 12 · 2xl 16 · 3xl 20
      borderRadius: { lg: '0.625rem', xl: '0.75rem', '2xl': '1rem', '3xl': '1.25rem' },
      boxShadow: { card: '0 1px 2px rgb(0 0 0 / .04), 0 1px 1px rgb(0 0 0 / .03)', pop: '0 10px 30px -10px rgb(0 0 0 / .25)' },
      keyframes: { fade: { from: { opacity: 0 }, to: { opacity: 1 } } },
      transitionDuration: { fast: '120ms', base: '200ms' },
    },
  },
  plugins: [],
};
