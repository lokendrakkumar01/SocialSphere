/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f3f4f6',
          100: '#e6e8ed',
          200: '#cdd2dc',
          300: '#b6bdca',
          400: '#a0aabb',
          500: '#8d99ae',
          600: '#69758a',
          700: '#566176',
          800: '#465064',
          900: '#30394b',
          950: '#1d2433',
        },
        dark: {
          bg: '#0b0f19',
          card: '#111827',
          border: '#1f2937',
          hover: '#1e293b',
          muted: '#9ca3af',
        },
      },
    },
  },
  plugins: [],
};
