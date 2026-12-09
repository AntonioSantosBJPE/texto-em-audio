import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) };

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: 'unit', environment: 'node', include: ['src/**/*.test.ts'], exclude: ['src/**/*.db.test.ts'] },
      },
      {
        resolve: { alias },
        test: { name: 'dom', environment: 'happy-dom', include: ['src/**/*.dom.test.tsx'] },
      },
      {
        resolve: { alias },
        test: { name: 'db', environment: 'node', include: ['src/**/*.db.test.ts'] },
      },
    ],
  },
});
