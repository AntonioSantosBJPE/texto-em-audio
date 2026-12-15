import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { isDocFile, onlyDocs } from './docs-only';

describe('isDocFile', () => {
  it.each(['README.md', 'backlog.md', 'src/features/practice/NOTES.md', 'specs/1.7/spec.md', 'specs/LESSONS.md'])(
    '%s é documentação',
    (path) => expect(isDocFile(path)).toBe(true),
  );
  it.each(['design/telas/praticar.html', 'captures/praticar.png', '.claude/rules/testing.md', '.claude/agents/x.json'])(
    '%s é documentação (pasta inteira)',
    (path) => expect(isDocFile(path)).toBe(true),
  );
  it.each([
    '.github/workflows/ci.yml',
    'src/routes/index.tsx',
    'scripts/docs-only.ts',
    'package.json',
    'e2e/marcacao.e2e.ts',
    'docs.md.ts',
    'myspecs/a.txt',
    'src/specs/a.ts',
    '.claudex/a.ts',
  ])('%s exige e2e', (path) => expect(isDocFile(path)).toBe(false));
});

describe('onlyDocs', () => {
  it('só documentação', () => expect(onlyDocs(['backlog.md', 'specs/1.7/tasks.md'])).toBe(true));
  it('um arquivo de código no meio basta para exigir e2e', () =>
    expect(onlyDocs(['backlog.md', 'src/a.ts', 'specs/x.md'])).toBe(false));
  it('lista vazia não pula', () => expect(onlyDocs([])).toBe(false));
});

describe('linha de comando', () => {
  const run = (input: string) => spawnSync('node', ['scripts/docs-only.ts'], { input, encoding: 'utf8' }).stdout.trim();
  it('lê a lista separada por NUL (git diff -z)', () => {
    expect(run('backlog.md\0specs/a b.md\0')).toBe('docs');
    expect(run('backlog.md\0src/a.ts\0')).toBe('code');
  });
  it('entrada vazia responde code', () => expect(run('')).toBe('code'));
});
