import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'frontend',
  base: './',
  plugins: [react()],
  server: {
    // Game logic, models and fonts live alongside the frontend directory.
    fs: {allow: [import.meta.dirname]},
  },
  build: {
    target: 'es2020',
    outDir: '../dist',
    emptyOutDir: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {output: {inlineDynamicImports: true}},
  },
})
