import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  test: {
    environment: 'jsdom',
    clearMocks: true,
    restoreMocks: true,
  },
});
