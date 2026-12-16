/** @type {import('tailwindcss').Config} */
import { BRAND, STATUS } from './src/styles/brand.js';

export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    darkMode: 'class',
    theme: {
        extend: {
            colors: {
                // META 3.0 design (Dec 2026): page background and dark surfaces follow the
                // navy menu mockup. Only gray-50 / 900 / 950 change; the rest of gray stays.
                gray: { 50: '#f3f4f8', 700: '#232a42', 800: '#121729', 900: '#0a0d18', 950: '#070910' },
                // AAJneeti palette, from src/styles/brand.js (the one place it is written).
                // bg-brand-crimson, text-brand-ink, border-brand-line, text-status-amber ...
                brand: BRAND,
                status: STATUS,
                primary: {
                    50: '#f0fdf4',
                    100: '#dcfce7',
                    200: '#bbf7d0',
                    300: '#86efac',
                    400: '#4ade80',
                    500: '#22c55e',
                    600: '#16a34a',
                    700: '#15803d',
                    800: '#166534',
                    900: '#14532d',
                },
                sidebar: {
                    light: '#ffffff',
                    dark: '#1a1a1a',
                },
                card: {
                    light: '#ffffff',
                    dark: '#262626',
                }
            },
            fontFamily: {
                sans: ['Inter var', 'Inter', 'system-ui', 'sans-serif'],
            },
        },
    },
    plugins: [
        require('tailwind-scrollbar'),
    ],
}
