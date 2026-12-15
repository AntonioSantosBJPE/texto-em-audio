import { readFileSync } from 'node:fs';

// Documentação = qualquer `*.md` e tudo em specs/, design/, captures/ e .claude/. O resto (inclusive o `ci.yml`) é código e exige e2e.
const DOC_DIRS = ['specs/', 'design/', 'captures/', '.claude/'];

export function isDocFile(path: string): boolean {
  return path.endsWith('.md') || DOC_DIRS.some((dir) => path.startsWith(dir));
}

// Lista vazia não é "só documentação": sem arquivo para provar, o e2e roda.
export function onlyDocs(paths: string[]): boolean {
  return paths.length > 0 && paths.every(isDocFile);
}

// Entrada: a saída de `git diff --name-only -z` (separada por NUL; quebra de linha também serve). Saída: `docs` ou `code`.
if (import.meta.main) {
  const paths = readFileSync(0, 'utf8')
    .split(/[\0\n]/)
    .filter((path) => path !== '');
  process.stdout.write(`${onlyDocs(paths) ? 'docs' : 'code'}\n`);
}
