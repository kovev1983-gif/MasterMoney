import { defineConfig } from 'vitest/config';

// Тесты расчётного ядра: без базы, без сети, без запуска сервера.
export default defineConfig({
  test: {
    include: ['tests/**/*.unit.test.ts'],
    environment: 'node',
  },
});
