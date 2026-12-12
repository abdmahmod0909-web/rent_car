/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: { colors: { brand: Object.fromEntries([50, 100, 500, 600, 700, 900].map((n) => [n, `rgb(var(--b-${n}) / <alpha-value>)`])) } } },
  plugins: [],
};
