/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      colors: {
        pcb: {
          bg: 'var(--pcb-bg)',
          surface: 'var(--pcb-surface)',
          muted: 'var(--pcb-surface-muted)',
          hover: 'var(--pcb-surface-hover)',
          border: 'var(--pcb-border)',
          control: 'var(--pcb-control-border)',
          text: 'var(--pcb-text)',
          secondary: 'var(--pcb-text-secondary)',
          subtle: 'var(--pcb-text-muted)',
          focus: 'var(--pcb-focus)',
        },
      },
    },
  },
  plugins: [],
};
