import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { connect } from 'node:net';

type Result = { name: string; ok: boolean; ms: number; output: string };

const FULL_SUITE_TRIGGERS = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'biome.json',
  'vite.config.ts',
  'vitest.config.ts',
];
const FULL_SUITE_PREFIXES = ['src/server/db/'];

const out = (text: string) => process.stdout.write(`${text}\n`);

const running = new Set<ChildProcess>();

// Grupo próprio (detached) para o kill alcançar os filhos do pnpm, não só o pnpm.
let aborted = false;

function killRunning() {
  aborted = true;
  for (const child of running) {
    try {
      if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL');
    } catch {
      // já terminou
    }
  }
}

function run(name: string, command: string, args: string[]): Promise<Result> {
  const start = performance.now();
  if (aborted) return Promise.resolve({ name, ok: false, ms: 0, output: 'não iniciada: orçamento esgotado' });
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    running.add(child);
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    const finish = (ok: boolean) => {
      running.delete(child);
      resolve({ name, ok, ms: performance.now() - start, output });
    };
    child.on('error', (error) => {
      output += String(error);
      finish(false);
    });
    child.on('close', (code) => finish(code === 0));
  });
}

function git(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => (code === 0 ? resolve(stdout) : reject(new Error(`git ${args.join(' ')}: ${stderr}`))));
  });
}

const lines = (text: string) => text.split('\n').filter((line) => line !== '');

async function findBase(): Promise<string | undefined> {
  const mergeBase = (ref: string) => git(['merge-base', 'HEAD', ref]).then((text) => text.trim());
  return mergeBase('main')
    .catch(() => mergeBase('origin/main'))
    .catch(() => undefined);
}

const FULL_ARGS = ['exec', 'vitest', 'run', '--passWithNoTests'];

type TestPlan = { label: string; args: string[]; needsDb: boolean };

const DEFAULT_TEST_DB_PORT = 55441;

function testDbEndpoint(): { host: string; port: number } {
  if (existsSync('.env') && process.env.TEST_DATABASE_URL === undefined) process.loadEnvFile('.env');
  const raw = process.env.TEST_DATABASE_URL;
  try {
    const url = new URL(raw ?? '');
    return { host: url.hostname, port: url.port === '' ? 5432 : Number(url.port) };
  } catch {
    return { host: '127.0.0.1', port: DEFAULT_TEST_DB_PORT };
  }
}

function canConnect({ host, port }: { host: string; port: number }): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 1500 });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false));
    socket.on('error', () => resolve(false));
  });
}

async function withDbCheck(plan: TestPlan): Promise<Result> {
  if (plan.needsDb && !(await canConnect(testDbEndpoint()))) {
    return { name: plan.label, ok: false, ms: 0, output: 'Banco de teste fora do ar: rode `pnpm db:up`' };
  }
  return run(plan.label, 'pnpm', plan.args);
}

async function testArgs(): Promise<TestPlan> {
  const base = await findBase();
  if (base === undefined) {
    // Checkout raso de CI: sem base não há como saber o que mudou.
    return { label: 'testes (suíte inteira: sem base main/origin/main)', args: FULL_ARGS, needsDb: true };
  }
  const changed = [
    ...lines(await git(['diff', '--name-only', base])),
    ...lines(await git(['ls-files', '--others', '--exclude-standard'])),
  ];
  const full = changed.some(
    (file) => FULL_SUITE_TRIGGERS.includes(file) || FULL_SUITE_PREFIXES.some((prefix) => file.startsWith(prefix)),
  );
  // --passWithNoTests: o projeto db vazio e mudanças sem teste afetado não podem reprovar o gate.
  const needsDb = full || changed.some((file) => file.endsWith('.db.test.ts'));
  return full
    ? { label: 'testes (suíte inteira)', args: FULL_ARGS, needsDb }
    : { label: 'testes (afetados)', args: ['exec', 'vitest', 'run', '--changed', base, '--passWithNoTests'], needsDb };
}

// O build só vale se o bundle do navegador não carregar o schema do env e couber no teto por rota (spec 1.11c, C-02).
const BUILD_CHECKS = [
  ['--import', './scripts/register-resolver.mjs', 'scripts/check-client-bundle.ts'],
  ['scripts/check-bundle-size.ts'],
];

async function buildAndCheck(): Promise<Result> {
  const result = await run('build', 'pnpm', ['run', 'build']);
  let { ms } = result;
  if (!result.ok) return result;
  for (const args of BUILD_CHECKS) {
    // biome-ignore lint/performance/noAwaitInLoops: uma conferência por vez, e a primeira que falhar encerra
    const check = await run('build', 'node', args);
    ms += check.ms;
    if (!check.ok) return { ...check, ms };
  }
  return { ...result, ms };
}

// Sem orçamento no gate:all, mas um build travado não pode prender o fechamento para sempre.
const SAFETY_CEILING_MS = 600_000;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

async function main(): Promise<number> {
  const all = process.argv.includes('--all');
  const rawBudget = process.env.GATE_BUDGET_MS;
  const budget = all ? SAFETY_CEILING_MS : rawBudget === undefined ? 120_000 : Number(rawBudget);
  if (!Number.isFinite(budget) || budget <= 0 || (rawBudget !== undefined && rawBudget.trim() === '')) {
    out(`GATE_BUDGET_MS inválido (${JSON.stringify(rawBudget)}): informe um número de milissegundos maior que zero.`);
    return 1;
  }
  const start = performance.now();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    killRunning();
  }, budget);
  const tests = all
    ? withDbCheck({ label: 'testes', args: ['exec', 'vitest', 'run'], needsDb: true })
    : testArgs().then(withDbCheck, (error: unknown) => ({ name: 'testes', ok: false, ms: 0, output: String(error) }));
  const results = await Promise.all([
    run('biome', 'pnpm', ['run', 'lint']),
    run('typecheck', 'pnpm', ['run', 'typecheck']),
    tests,
    ...(all ? [buildAndCheck()] : []),
  ]);
  clearTimeout(timer);
  const total = performance.now() - start;

  for (const result of results) {
    if (!result.ok) out(`\n--- ${result.name} (falhou) ---\n${result.output.trimEnd()}`);
  }
  out('');
  for (const result of results)
    out(`${result.ok ? 'ok    ' : 'FALHOU'} ${result.name.padEnd(24)} ${seconds(result.ms)}`);
  out(`total ${seconds(total)} (${all ? 'teto' : 'orçamento'} ${seconds(budget)})`);

  if (!timedOut && results.some((result) => !result.ok)) return 1;
  if (timedOut || total > budget) {
    out(
      `gate lento: ${seconds(total)} acima do orçamento de ${seconds(budget)}. Teste lento é defeito; corrija a causa.`,
    );
    return 1;
  }
  return 0;
}

process.exitCode = await main();
