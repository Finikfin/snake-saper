import { defineConfig } from 'vitest/config';

// /api проксируется на сервер рейтинга (npm run server), чтобы игра и API шли через один адрес.
const api = { '/api': { target: 'http://localhost:8787', changeOrigin: true } };

export default defineConfig({
  base: './',
  server: { proxy: api },
  preview: { proxy: api },
  test: { include: ['tests/**/*.test.ts'] },
});
