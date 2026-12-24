/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        brand: {
          blue: '#2563EB',
          pink: '#DB2777',
          green: '#16A34A',
          red: '#DC2626',
          orange: '#EA580C',
          slate: '#64748B',
        },
      },
    },
  },
  plugins: [],
};
