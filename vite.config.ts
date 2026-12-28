import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    lib: {
      entry: resolve(import.meta.dirname, 'src/index.ts'),
      formats: ['es'],
      fileName: () => 'plugin.js',
    },
    rollupOptions: {
      // Scalpel provides this at runtime via importmap.
      external: ['@scalpelpoe/plugin-sdk'],
    },
    minify: 'oxc',
    sourcemap: true,
  },
})
