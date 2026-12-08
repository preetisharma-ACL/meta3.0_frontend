/** @type {import('tailwindcss').Config} */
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
                brand: { crimson: '#990010', orange: '#e8571c', navy: '#0f1424', navy2: '#161c33', ink: '#141826', mute: '#5d6478', line: '#e3e5ee' },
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