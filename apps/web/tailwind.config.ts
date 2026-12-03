import type { Config } from 'tailwindcss';

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './features/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#1E1B4B', 2: '#2E2A6B' },
        brand: { 50: '#EEF0FF', 100: '#E0E3FF', 200: '#C7CBFE', 500: '#4F46E5', 600: '#3730A3', 700: '#2E2890' },
        violet: { 50: '#F5F0FF', 500: '#7C3AED', 600: '#6D28D9' },
        amber: { 50: '#FFF8EB', 100: '#FEEDC7', 400: '#FBBF24', 500: '#F59E0B', 700: '#B45309' },
        canvas: '#F6F7FB',
        line: { DEFAULT: '#E4E6EF', strong: '#CDD0DD' },
        muted: '#5B6178',
        ok: { 50: '#ECFDF5', 600: '#047857' },
        bad: { 50: '#FEF2F2', 600: '#B91C1C' },
        info: { 50: '#EFF6FF', 600: '#1D4ED8' },
      },
      fontFamily: { sans: ['"Plus Jakarta Sans Variable"', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
      fontSize: { '2xs': ['0.6875rem', '1rem'] },
      borderRadius: { xl: '0.875rem' },
      boxShadow: { pop: '0 12px 32px -12px rgba(30,27,75,0.28)' },
    },
  },
  plugins: [],
} satisfies Config;
