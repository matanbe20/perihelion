import { defineConfig } from 'vitest/config';
export default defineConfig({
  base: './',
  server: { port: 5205, strictPort: true },
  preview: { port: 5206, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
