import { defineConfig } from 'vitest/config';

export default defineConfig({
  // GitHub Pages sirve la web en https://victoriacabirta.github.io/web-familia/
  base: '/web-familia/',
  test: {
    environment: 'node',
  },
});
