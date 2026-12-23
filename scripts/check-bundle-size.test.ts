import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type Chunk, type Input, measureBundle, staticImports } from './check-bundle-size';

const chunk = (code: string, ...imports: string[]): Chunk => ({ code, imports });
// Texto que não comprime: cada 1000 bytes aleatórios em base64 ficam em torno de 1 KB depois do gzip.
const heavy = (kb: number) => randomBytes(kb * 1000).toString('base64');

const routes: Input['routes'] = {
  __root__: { preloads: ['/assets/index.js'], children: ['/_authed'] },
  '/_authed': { preloads: ['/assets/shell.js'], children: ['/_authed/textos/'] },
  '/_authed/textos/': { preloads: ['/assets/list.js'] },
};
const base = new Map<string, Chunk>([
  ['/assets/index.js', chunk('a')],
  ['/assets/shell.js', chunk('b')],
  ['/assets/list.js', chunk('c', '/assets/dep.js')],
  ['/assets/dep.js', chunk('d')],
]);
const measure = (changes: Partial<Input> = {}) =>
  measureBundle({ routes, chunks: base, ceilingsKb: { '/_authed/textos/': 50 }, maxFiles: 30, ...changes });
const withChunk = (name: string, value: Chunk) => new Map([...base, [name, value]]);

describe('teto do JavaScript por rota', () => {
  it('passa, somando as cascas, a raiz e o que a rota importa', () => {
    const { rows, failures } = measure();
    expect(failures).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ route: '/_authed/textos/', files: 4, ceilingKb: 50 });
  });

  it('reprova acima do teto, contando o peso de um pedaço importado', () => {
    const { rows, failures } = measure({ chunks: withChunk('/assets/dep.js', chunk(heavy(80))) });
    expect(rows[0]?.kb).toBeGreaterThan(50);
    expect(failures).toEqual([expect.stringMatching(/^\/_authed\/textos\/: .* KB, acima do teto de 50 KB$/)]);
  });

  it('reprova com mais arquivos que o limite, e passa no limite', () => {
    const names = Array.from({ length: 27 }, (_, i) => `/assets/p${i}.js`);
    const chunks = new Map([...base, ...names.map((name): [string, Chunk] => [name, chunk('x')])]);
    chunks.set('/assets/dep.js', chunk('d', ...names.slice(1)));
    expect(measure({ chunks }).failures).toEqual([]);
    chunks.set('/assets/dep.js', chunk('d', ...names));
    expect(measure({ chunks }).failures).toEqual(['/_authed/textos/: 31 arquivos, mais de 30']);
  });

  it('reprova ciclo estático entre pedaços, mesmo fora das rotas com teto', () => {
    const chunks = new Map([...base, ['/assets/x.js', chunk('x', '/assets/y.js')]]);
    chunks.set('/assets/y.js', chunk('y', '/assets/x.js'));
    expect(measure({ chunks }).failures).toEqual([
      'ciclo de imports entre pedaços: /assets/x.js -> /assets/y.js -> /assets/x.js',
    ]);
  });

  it('reprova o marcador no fecho de uma tela que não pode levá-lo, e aceita nas que podem', () => {
    const chunks = withChunk('/assets/dep.js', chunk('"FSRS-6"'));
    const onlyIn = { text: 'FSRS-6', routePrefix: '/_authed/cards/' };
    expect(measure({ chunks, onlyIn }).failures).toEqual([
      expect.stringMatching(/^\/_authed\/textos\/: leva "FSRS-6"/),
    ]);
    expect(measure({ chunks, onlyIn: { ...onlyIn, routePrefix: '/_authed/textos/' } }).failures).toEqual([]);
  });

  it('reprova rota com teto que sumiu do build', () => {
    expect(measure({ ceilingsKb: { '/outra': 10 } }).failures).toEqual(['/outra: rota com teto não está no build']);
  });
});

describe('imports estáticos de um pedaço', () => {
  it('conta import e reexport, e deixa o import() de fora', () => {
    const code = [
      'import{a}from"./a.js";import"./b.js";',
      'export*from"./c.js";export{d}from"./d.js";',
      'const e=()=>import("./e.js");export{a,e};',
    ].join('');
    expect(staticImports('/assets/x.js', code).sort()).toEqual([
      '/assets/a.js',
      '/assets/b.js',
      '/assets/c.js',
      '/assets/d.js',
    ]);
  });
});
