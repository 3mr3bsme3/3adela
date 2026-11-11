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
        cyber: {
          dark: '#080811',
          card: '#121124',
          border: 'rgba(139, 92, 246, 0.25)',
          purple: '#8B5CF6',
          cyan: '#00F5FF',
          pink: '#EC4899',
          amber: '#F59E0B'
        }
      },
      fontFamily: {
        sans: ['Inter', 'Cairo', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Cairo', 'monospace'],
        gaming: ['Inter', 'Cairo', 'sans-serif'],
        arabic: ['Cairo', 'sans-serif']
      }
    },
  },
  plugins: [],
}

