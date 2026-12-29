import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { parseSync } from 'oxc-parser';

// Teto do JavaScript da primeira visita a cada rota (spec 1.11c, C-01 a C-03): o fecho dos imports estáticos dos `preloads`
// da rota e das rotas acima dela, em gzip -9, KB de 1000 bytes. Também limita a quantidade de arquivos e proíbe ciclo.

export const CEILINGS_KB: Record<string, number> = {
  '/login': 220,
  '/_authed/': 300,
  '/_authed/ajustes': 300,
  '/_authed/cards/': 300,
  '/_authed/cards/dificeis': 300,
  '/_authed/conquistas': 300,
  '/_authed/cards/estudo-livre': 300,
  '/_authed/cards/revisar': 300,
  '/_authed/ouvir': 300,
  '/_authed/palavras/': 300,
  '/_authed/palavras/$term': 300,
  '/_authed/progresso': 300,
  '/_authed/textos/': 300,
  '/_authed/textos/arquivados': 300,
  '/_authed/textos/$textId/': 300,
  '/_authed/textos/$textId/desvendar': 300,
  '/_authed/textos/$textId/dominar': 300,
  '/_authed/textos/$textId/praticar': 300,
  '/_authed/textos/$textId/vocabulario': 300,
};
export const MAX_FILES = 30;
// O agendamento da revisão (`ts-fsrs`) não pode ir para a primeira visita de nenhuma tela fora de `/cards` (spec 2.1b).
export const ONLY_IN: Marker = { text: 'FSRS-6', routePrefix: '/_authed/cards/' };

export type Marker = { text: string; routePrefix: string };
export type Route = { preloads?: readonly string[]; children?: readonly string[] | undefined };
export type Chunk = { code: string; imports: readonly string[] };
export type Row = { route: string; kb: number; files: number; ceilingKb: number | undefined };
export type Input = {
  routes: Record<string, Route>;
  chunks: ReadonlyMap<string, Chunk>;
  ceilingsKb: Record<string, number>;
  maxFiles: number;
  onlyIn?: Marker;
};

// Só o que o navegador baixa junto: `import` e `export … from`. O `import()` é o código tardio, que não conta.
export function staticImports(name: string, code: string): string[] {
  const { module } = parseSync(name, code);
  const specifiers = [
    ...module.staticImports.map((item) => item.moduleRequest.value),
    ...module.staticExports.flatMap((item) => item.entries.map((entry) => entry.moduleRequest?.value)),
  ];
  const found = specifiers.filter((value): value is string => value?.startsWith('.') === true);
  return [...new Set(found.map((value) => posix.join(posix.dirname(name), value)))];
}

function chunkOf(chunks: Input['chunks'], name: string): Chunk {
  const chunk = chunks.get(name);
  if (chunk === undefined) throw new Error(`Pedaço fora do build: ${name}`);
  return chunk;
}

export function closure(chunks: Input['chunks'], entries: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const pending = [...entries];
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    if (seen.has(name)) continue;
    seen.add(name);
    pending.push(...chunkOf(chunks, name).imports);
  }
  return seen;
}

export function gzipBytes(chunks: Input['chunks'], names: Iterable<string>): number {
  let total = 0;
  for (const name of names) total += gzipSync(chunkOf(chunks, name).code, { level: 9 }).length;
  return total;
}

function findCycle(chunks: Input['chunks']): string[] | undefined {
  const done = new Set<string>();
  const path: string[] = [];
  const visit = (name: string): string[] | undefined => {
    const at = path.indexOf(name);
    if (at !== -1) return [...path.slice(at), name];
    if (done.has(name)) return undefined;
    path.push(name);
    for (const next of chunkOf(chunks, name).imports) {
      const cycle = visit(next);
      if (cycle !== undefined) return cycle;
    }
    path.pop();
    done.add(name);
    return undefined;
  };
  for (const name of chunks.keys()) {
    const cycle = visit(name);
    if (cycle !== undefined) return cycle;
  }
  return undefined;
}

export function measureBundle({ routes, chunks, ceilingsKb, maxFiles, onlyIn }: Input): {
  rows: Row[];
  failures: string[];
} {
  const parents = new Map<string, string>();
  for (const [id, route] of Object.entries(routes)) for (const child of route.children ?? []) parents.set(child, id);

  const rows: Row[] = [];
  const failures: string[] = [];
  for (const [id, route] of Object.entries(routes)) {
    // Rota com filhas é casca: ela entra na conta de cada filha.
    if ((route.children?.length ?? 0) > 0) continue;
    const preloads: string[] = [];
    // A raiz não se declara mãe das filhas que o roteador pendura nela por padrão.
    for (let at: string | undefined = id; at !== undefined; at = parents.get(at)) {
      preloads.push(...(routes[at]?.preloads ?? []));
    }
    preloads.push(...(routes.__root__?.preloads ?? []));
    const files = closure(chunks, preloads);
    if (onlyIn && !id.startsWith(onlyIn.routePrefix)) {
      const leaked = [...files].some((name) => chunkOf(chunks, name).code.includes(onlyIn.text));
      if (leaked) failures.push(`${id}: leva "${onlyIn.text}", que só as telas de ${onlyIn.routePrefix} podem levar`);
    }
    rows.push({ route: id, kb: gzipBytes(chunks, files) / 1000, files: files.size, ceilingKb: ceilingsKb[id] });
  }

  for (const route of Object.keys(ceilingsKb)) {
    if (!rows.some((row) => row.route === route)) failures.push(`${route}: rota com teto não está no build`);
  }
  for (const { route, kb, files, ceilingKb } of rows) {
    if (ceilingKb === undefined) continue;
    if (kb > ceilingKb) failures.push(`${route}: ${kb.toFixed(1)} KB, acima do teto de ${ceilingKb} KB`);
    if (files > maxFiles) failures.push(`${route}: ${files} arquivos, mais de ${maxFiles}`);
  }
  const cycle = findCycle(chunks);
  if (cycle !== undefined) failures.push(`ciclo de imports entre pedaços: ${cycle.join(' -> ')}`);
  return { rows, failures };
}

function readChunks(clientDir: string): Map<string, Chunk> {
  const chunks = new Map<string, Chunk>();
  for (const file of readdirSync(join(clientDir, 'assets'))) {
    if (!file.endsWith('.js')) continue;
    const name = `/assets/${file}`;
    const code = readFileSync(join(clientDir, name), 'utf8');
    chunks.set(name, { code, imports: staticImports(name, code) });
  }
  return chunks;
}

async function readRoutes(serverDir: string): Promise<Record<string, Route>> {
  const dir = join(serverDir, 'assets');
  const file = readdirSync(dir).find((name) => name.startsWith('_tanstack-start-manifest'));
  if (file === undefined) throw new Error(`Manifesto do Start não achado em ${dir}; rode o build.`);
  const module = (await import(pathToFileURL(join(process.cwd(), dir, file)).href)) as {
    tsrStartManifest: () => { routes: Record<string, Route> };
  };
  return module.tsrStartManifest().routes;
}

// O editor chega depois: fora do teto, mas à vista para não engordar sem ninguém notar.
function lateEditorLine(chunks: Input['chunks'], routes: Record<string, Route>): string | undefined {
  const entry = [...chunks.keys()].find((name) => name.startsWith('/assets/text-editor-page-'));
  if (entry === undefined) return undefined;
  const first = closure(chunks, [
    ...(routes.__root__?.preloads ?? []),
    ...(routes['/_authed']?.preloads ?? []),
    ...(routes['/_authed/textos']?.preloads ?? []),
  ]);
  const late = [...closure(chunks, [entry])].filter((name) => !first.has(name));
  return `editor tardio: ${(gzipBytes(chunks, late) / 1000).toFixed(1)} KB em ${late.length} arquivos`;
}

if (import.meta.main) {
  const chunks = readChunks('dist/client');
  const routes = await readRoutes('dist/server');
  const { rows, failures } = measureBundle({
    routes,
    chunks,
    ceilingsKb: CEILINGS_KB,
    maxFiles: MAX_FILES,
    onlyIn: ONLY_IN,
  });
  for (const row of rows) {
    const ceiling = row.ceilingKb === undefined ? '-' : String(row.ceilingKb);
    process.stdout.write(
      `${row.route.padEnd(36)} ${row.kb.toFixed(1).padStart(6)} KB  teto ${ceiling.padStart(3)}  ${row.files} arquivos\n`,
    );
  }
  const late = lateEditorLine(chunks, routes);
  if (late !== undefined) process.stdout.write(`${late}\n`);
  if (failures.length > 0) {
    process.stderr.write(`Pacote do navegador fora do limite:\n${failures.map((line) => `  ${line}`).join('\n')}\n`);
    process.exitCode = 1;
  }
}
