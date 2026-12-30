import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { constants, setPriority } from 'node:os';
import { E2E_ORIGIN } from '../e2e/support/env';
import { E2E_STORAGE } from '../e2e/support/storage';
import {
  type Durations,
  laneArgs,
  listE2eFiles,
  missingDurations,
  planMachines,
  readDurations,
  splitGroups,
} from './e2e-groups';
import { provisionStorage } from './storage-lib';

// Roda arquivos de e2e em filas ao mesmo tempo. Cada fila tem banco, bucket, chave, porta e pasta de resultados próprios
// (e2e/support/env.ts); o build é um só, antes. Na máquina local, os arquivos pedidos em até 4 filas, com a saída no fim
// e só das que falharam; no CI, `--grupo` roda as filas de uma máquina (scripts/e2e-groups.ts), com a saída ao vivo.

const MAX_LANES = 4;
const FIRST_PORT = 25181;
const INTERRUPT_TIMEOUT_MS = 10_000;
const KILL_TIMEOUT_MS = 2000;
const RUN_ID_VARIABLE = 'E2E_RUN_ID';

export const USAGE = `uso: pnpm e2e:lanes <nome> [<nome>...]
  nome: arquivo de e2e/ sem \`.e2e.ts\` (ex.: pnpm e2e:lanes cadastro login shell)
  a suíte inteira roda no CI
     pnpm e2e:lanes --grupo <n>/<total>   as filas de uma máquina do CI`;

export function parseNames(args: string[], files: string[]): string[] {
  if (args.length === 0) throw new Error(USAGE);
  const unknown = args.filter((name) => !files.includes(name));
  if (unknown.length > 0) throw new Error(`e2e inexistente: ${unknown.join(', ')}\n${USAGE}`);
  return [...new Set(args)];
}

export type Lane = { lane: number; port: number; output: string; files: string[] };

function toLanes(lists: string[][]): Lane[] {
  return lists.map((files, index) => ({
    lane: index + 1,
    port: FIRST_PORT + index,
    output: `test-results/fila-${index + 1}`,
    files,
  }));
}

export function planLanes(names: string[], durations: Durations): Lane[] {
  return toLanes(splitGroups(names, durations, Math.min(MAX_LANES, names.length)).filter((files) => files.length > 0));
}

export function parseGroup(args: string[]): { index: number; total: number } {
  const match = /^(\d+)\/(\d+)$/.exec(args[0] ?? '');
  const index = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (args.length !== 1 || !(index >= 1 && index <= total)) throw new Error(USAGE);
  return { index, total };
}

export function planGroup(args: string[], files: string[], durations: Durations): Lane[] {
  const { index, total } = parseGroup(args);
  return toLanes(planMachines(files, durations, total)[index - 1] ?? []);
}

// Entrega só linhas inteiras, com o prefixo da fila: as filas escrevem ao mesmo tempo, e o `regravar` lê linha a linha.
export function linePrefixer(prefix: string, write: (text: string) => void) {
  let pending = '';
  return {
    push(chunk: string) {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) write(`${prefix}${line}\n`);
    },
    end() {
      if (pending !== '') write(`${prefix}${pending}\n`);
      pending = '';
    },
  };
}

// Saída zero sem nenhum teste aprovado (tudo pulado, filtro vazio) não vale como fila verde.
export function lanePassed(code: number | null, output: string): boolean {
  return code === 0 && /^\s*[1-9]\d* passed\b/m.test(output);
}

const out = (text: string) => process.stdout.write(`${text}\n`);
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Result = { code: number | null; ms: number; output: string };

const running = new Set<ChildProcess>();
const runId = randomUUID();
let interrupted = false;

// Grupo próprio: o Ctrl+C do terminal chega só neste script, que derruba os filhos em ordem.
function run(command: string, args: string[], env: NodeJS.ProcessEnv, livePrefix?: string): Promise<Result> {
  const start = performance.now();
  if (interrupted) return Promise.resolve({ code: null, ms: 0, output: 'não iniciada: interrompido' });
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      env: { ...env, [RUN_ID_VARIABLE]: runId },
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    running.add(child);
    let output = '';
    const prefixers = [child.stdout, child.stderr].map((stream) => {
      const prefixer =
        livePrefix === undefined ? undefined : linePrefixer(livePrefix, (text) => process.stdout.write(text));
      // Decodifica na origem: um caractere (o ✓ do relatório) pode vir partido entre dois pedaços.
      stream.setEncoding('utf8').on('data', (chunk: string) => {
        output += chunk;
        prefixer?.push(chunk);
      });
      return prefixer;
    });
    const finish = (code: number | null) => {
      for (const prefixer of prefixers) prefixer?.end();
      running.delete(child);
      resolve({ code, ms: performance.now() - start, output });
    };
    child.on('error', (error) => {
      output += String(error);
      finish(null);
    });
    child.on('close', finish);
  });
}

// O preview sobe num grupo à parte (e2e/support/app.ts) e sobreviveria ao Playwright morto no meio. Todo descendente
// herda a marca desta rodada no ambiente, e é por ela que se acha o que sobrou (Linux, via /proc).
function leftovers(): number[] {
  const marker = `${RUN_ID_VARIABLE}=${runId}`;
  let entries: string[];
  try {
    entries = readdirSync('/proc');
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    if (!/^\d+$/.test(entry)) return [];
    try {
      return readFileSync(`/proc/${entry}/environ`, 'utf8').split('\0').includes(marker) ? [Number(entry)] : [];
    } catch {
      return [];
    }
  });
}

function signal(pid: number, name: NodeJS.Signals) {
  try {
    process.kill(pid, name);
  } catch {
    // já terminou
  }
}

async function waitUntil(done: () => boolean, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (!done() && Date.now() < deadline) {
    // biome-ignore lint/performance/noAwaitInLoops: polling sequencial
    await sleep(100);
  }
}

async function sweep() {
  for (const pid of leftovers()) signal(pid, 'SIGTERM');
  await waitUntil(() => leftovers().length === 0, KILL_TIMEOUT_MS);
  for (const pid of leftovers()) signal(pid, 'SIGKILL');
}

let stopping: Promise<void> | undefined;

// SIGINT primeiro: o Playwright roda o teardown, que para o preview. O que não sair a tempo é derrubado pela varredura.
function stop(): Promise<void> {
  interrupted = true;
  stopping ??= (async () => {
    for (const child of running) if (child.pid !== undefined) signal(-child.pid, 'SIGINT');
    await waitUntil(() => running.size === 0, INTERRUPT_TIMEOUT_MS);
    await sweep();
  })();
  return stopping;
}

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, 'localhost', () => server.close(() => resolve(true)));
  });
}

type Options = { live: boolean; seed?: string | undefined };

async function runLanes(lanes: Lane[], { live, seed }: Options): Promise<number> {
  // Antes do build: fila sem arquivo falha sem gastar nada.
  const jobs = lanes.map((lane) => ({ ...lane, args: laneArgs(lane.files, seed) }));
  // Porta ocupada é outra rodada (ou um preview sobrando), que usaria os mesmos bancos.
  for (const { port } of lanes) {
    // biome-ignore lint/performance/noAwaitInLoops: conferência em sequência
    if (!(await portFree(port))) throw new Error(`porta ${port} ocupada: outra rodada do e2e:lanes está no ar?`);
  }
  // Uma vez, antes das filas: num Garage recém-criado, as quatro aplicariam o layout ao mesmo tempo.
  try {
    await provisionStorage({ ...E2E_STORAGE, origin: E2E_ORIGIN }, () => undefined);
  } catch (cause) {
    throw new Error('Garage fora do ar: rode `pnpm db:up`.', { cause });
  }

  const env: NodeJS.ProcessEnv = { ...process.env, FORCE_COLOR: '0' };
  delete env.NODE_ENV;

  const build = await run('pnpm', ['run', 'build'], env);
  if (build.code !== 0) {
    out(build.output.trimEnd());
    out(`FALHOU build ${seconds(build.ms)}`);
    return 1;
  }
  out(`ok     build ${seconds(build.ms)}`);

  const results = await Promise.all(
    jobs.map(async (lane) => {
      const args = ['exec', 'playwright', 'test', ...lane.args, `--output=${lane.output}`];
      const laneEnv = { ...env, E2E_LANE: String(lane.lane), E2E_PORT: String(lane.port) };
      if (live) out(`fila ${lane.lane}: ${lane.files.join(' ')}`);
      const result = await run('pnpm', args, laneEnv, live ? `[fila ${lane.lane}] ` : undefined);
      return { ...lane, ...result, passed: lanePassed(result.code, result.output) };
    }),
  );
  if (interrupted) return 1;

  // Ao vivo, a saída já está toda no log.
  for (const result of live ? [] : results) {
    if (!result.passed) out(`\n--- fila ${result.lane} (falhou) ---\n${result.output.trimEnd()}`);
  }
  out('');
  for (const result of results) {
    const count = /^\s*(\d+) passed\b/m.exec(result.output)?.[1] ?? '0';
    out(
      `${result.passed ? 'ok    ' : 'FALHOU'} fila ${result.lane} ${seconds(result.ms)}, ${count} aprovados (${result.files.join(' ')})`,
    );
  }
  return results.every((result) => result.passed) ? 0 : 1;
}

async function main(args: string[]): Promise<number> {
  const durations = readDurations();
  const files = listE2eFiles();
  const group = args[0] === '--grupo';
  const lanes = group ? planGroup(args.slice(1), files, durations) : planLanes(parseNames(args, files), durations);
  const missing = missingDurations(files, durations);
  // Só avisa: o arquivo novo entra com a duração média, e o JSON se regrava com `regravar`.
  if (group && missing.length > 0) process.stderr.write(`aviso: sem duração medida: ${missing.join(', ')}\n`);
  const options = { live: group, seed: group ? process.env.E2E_SHUFFLE_SEED : undefined };
  // Os filhos herdam a prioridade (também o preview e o Chromium), sem janela entre o spawn e o ajuste.
  setPriority(constants.priority.PRIORITY_LOW);
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(name, () => {
      process.exitCode = 130;
      // Segundo sinal: sem esperar o teardown.
      if (interrupted) for (const pid of leftovers()) signal(pid, 'SIGKILL');
      else void stop();
    });
  }
  const start = performance.now();
  try {
    const code = await runLanes(lanes, options);
    out(`total ${seconds(performance.now() - start)}`);
    return code;
  } finally {
    if (interrupted) await stop();
    else await sweep();
  }
}

if (import.meta.main) {
  try {
    const code = await main(process.argv.slice(2));
    process.exitCode = interrupted ? 130 : code;
  } catch (error) {
    await stop();
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
