import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSync } from 'oxc-parser';

// Regra de .claude/rules/frontend.md: a CSP é `style-src 'self'`, então a prop `style` no JSX vira atributo no HTML do
// servidor e o navegador o barra. Estilo dinâmico passa por `useCssVar` (src/shared/lib/use-css-var.ts), que aplica pelo CSSOM.

type Node = { type: string; start: number; [key: string]: unknown };
type SourceFile = { path: string; source: string };

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

function walk(node: Node, visit: (node: Node) => void) {
  visit(node);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent') continue;
    if (Array.isArray(value)) for (const item of value) if (isNode(item)) walk(item, visit);
    if (isNode(value)) walk(value, visit);
  }
}

function lineOf(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) if (source[i] === '\n') line++;
  return line;
}

export function checkInlineStyle(files: SourceFile[]): string[] {
  const errors: string[] = [];
  for (const file of files) {
    // Barato antes de parsear: sem a palavra, não há o que achar.
    if (!file.source.includes('style')) continue;
    const parsed = parseSync(file.path, file.source);
    for (const error of parsed.errors) {
      const offset = (error.labels[0]?.start as number | undefined) ?? 0;
      errors.push(`${file.path}:${lineOf(file.source, offset)} erro de sintaxe: ${error.message}`);
    }
    walk(parsed.program as unknown as Node, (node) => {
      if (node.type !== 'JSXAttribute') return;
      const name = node.name as Node;
      if (name.type !== 'JSXIdentifier' || name.name !== 'style') return;
      errors.push(
        `${file.path}:${lineOf(file.source, node.start)} prop \`style\` no JSX: a CSP (style-src 'self') barra o atributo vindo do HTML do servidor. Use \`useCssVar\` (src/shared/lib/use-css-var.ts) ou classes.`,
      );
    });
  }
  return errors;
}

function sourceFiles(root: string): SourceFile[] {
  const files: SourceFile[] = [];
  for (const entry of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!entry.endsWith('.tsx') || /\.test\.|routeTree\.gen\./.test(entry)) continue;
    const path = join(root, entry).split('\\').join('/');
    files.push({ path, source: readFileSync(path, 'utf8') });
  }
  return files;
}

if (import.meta.main) {
  const errors = checkInlineStyle(sourceFiles('src'));
  if (errors.length > 0) {
    process.stderr.write(`${errors.join('\n')}\n`);
    process.exitCode = 1;
  }
}
