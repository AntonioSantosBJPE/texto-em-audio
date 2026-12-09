import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(async ({ command }) => {
  // Só no dev: valida o ambiente já na subida (build e gate:all não precisam do .env).
  if (command === 'serve') {
    if (existsSync('.env')) process.loadEnvFile('.env');
    await import('./src/server/env');
  }
  return {
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    plugins: [tanstackStart({ router: { routeFileIgnorePattern: '\\.test\\.' } }), viteReact(), tailwindcss()],
  };
});
