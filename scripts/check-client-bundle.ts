import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { envNames } from '../src/server/env-schema';

// O cliente só pode ter o que o navegador usa: o schema do env (e a mensagem de erro dele) é código de servidor.
// BETTER_AUTH_SECRET fica fora da lista de nomes: o cliente do better-auth traz esse nome no helper de env dele
// (só o nome, sem valor); o schema nosso é pego pela mensagem e pelos outros nomes.
const LIBRARY_NAMES = new Set(['BETTER_AUTH_SECRET']);
const needles = [...envNames.filter((name) => !LIBRARY_NAMES.has(name)), 'Variáveis de ambiente inválidas'];

const root = 'dist/client';
const files = (readdirSync(root, { recursive: true }) as string[]).filter((file) => /\.(js|css|html)$/.test(file));
const leaks = files.flatMap((file) => {
  const text = readFileSync(join(root, file), 'utf8');
  return needles.filter((needle) => text.includes(needle)).map((needle) => `${file}: ${needle}`);
});

if (leaks.length > 0) {
  process.stderr.write(`Código de servidor no bundle do navegador:\n${leaks.map((leak) => `  ${leak}`).join('\n')}\n`);
  process.exitCode = 1;
}
