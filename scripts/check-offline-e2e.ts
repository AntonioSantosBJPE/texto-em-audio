import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'oxc-parser';

// Regra de .claude/rules/testing.md: toda tela com estado de falha de leitura tem um e2e com a rede toda fora
// (`context.setOffline(true)`), além da rota abortada. Com a rede fora de verdade o Query pausava a consulta e a tela
// ficava no esqueleto para sempre (lições 1.2 e 1.11); a rota abortada não pega isso.

type SourceFile = { path: string; source: string };

const isFailureSpec = (path: string) => /(^|\/)[^/]+-falha\.e2e\.ts$/.test(path);

export function checkOfflineE2e(files: SourceFile[]): string[] {
  const errors: string[] = [];
  for (const file of files) {
    if (!isFailureSpec(file.path)) continue;
    // Chamada de verdade, com o argumento `true`; menção em comentário não vale.
    // Comentários saem pelo parser: um regex confundiria `'**/_serverFn/**'` com abertura de comentário de bloco.
    const { comments } = parseSync(file.path, file.source);
    let code = file.source;
    for (const comment of [...comments].reverse()) code = code.slice(0, comment.start) + code.slice(comment.end);
    // `goOfflineOnTextRead` (e2e/support/offline.ts) é a chamada a `setOffline(true)` compartilhada pelos e2e de falha.
    if (/\.setOffline\(\s*true\s*\)|\bgoOfflineOnTextRead\(/.test(code)) continue;
    errors.push(
      `${file.path}: falta um teste com a rede toda fora (\`context.setOffline(true)\`). Rota abortada não pega a consulta pausada sem rede; veja e2e/hoje-falha.e2e.ts.`,
    );
  }
  return errors;
}

function sourceFiles(root: string): SourceFile[] {
  return readdirSync(root, { encoding: 'utf8' })
    .filter(isFailureSpec)
    .map((entry) => {
      const path = join(root, entry).split('\\').join('/');
      return { path, source: readFileSync(path, 'utf8') };
    });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  // Com um caminho, confere esse arquivo (a prova contra versões antigas); sem, confere todos os de `e2e/`.
  const files =
    args.length > 0 ? args.map((path) => ({ path, source: readFileSync(path, 'utf8') })) : sourceFiles('e2e');
  const errors = checkOfflineE2e(files);
  if (errors.length > 0) {
    process.stderr.write(`${errors.join('\n')}\n`);
    process.exitCode = 1;
  }
}
