// Scripts de terminal rodam com `node` (type stripping), que não resolve o alias `@/` nem imports sem extensão.
// Este hook cobre os dois, só para os scripts; o código de src/ continua igual para o Vite.
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = new URL('../src/', import.meta.url);
const HAS_EXTENSION = /\.[cm]?[jt]sx?$|\.json$/;

export function resolve(specifier, context, nextResolve) {
  let target;
  if (specifier.startsWith('@/')) target = new URL(specifier.slice(2), SRC);
  else if (
    specifier.startsWith('.') &&
    context.parentURL?.startsWith('file:') &&
    !context.parentURL.includes('/node_modules/')
  ) {
    target = new URL(specifier, context.parentURL);
  }
  if (target === undefined) return nextResolve(specifier, context);
  if (HAS_EXTENSION.test(target.pathname)) return nextResolve(target.href, context);
  const base = fileURLToPath(target);
  const found = [`${base}.ts`, `${base}/index.ts`].find((file) => existsSync(file) && statSync(file).isFile());
  return nextResolve(found ? pathToFileURL(found).href : specifier, context);
}
