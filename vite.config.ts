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
    build: {
      // Fonte pequena virava data: URI e o CSP (default-src 'self') a barra; sempre arquivo próprio.
      assetsInlineLimit: (file: string) => (file.endsWith('.woff2') ? false : undefined),
    },
    plugins: [
      tanstackStart({
        router: { routeFileIgnorePattern: '\\.test\\.' },
        // A arquitetura (§1) põe as server functions em *.server.ts, que o Start nega no cliente por padrão.
        // O compilador troca o handler por uma chamada RPC e descarta o que só ele usava; o build confere isso.
        importProtection: { client: { excludeFiles: ['**/*.server.ts'] } },
      }),
      viteReact(),
      tailwindcss(),
    ],
  };
});
