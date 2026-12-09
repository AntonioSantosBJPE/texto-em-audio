import { type ChildProcess, spawn } from 'node:child_process';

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

async function testArgs(): Promise<{ label: string; args: string[] }> {
  const base = await findBase();
  if (base === undefined) {
    // Checkout raso de CI: sem base não há como saber o que mudou.
    return { label: 'testes (suíte inteira: sem base main/origin/main)', args: FULL_ARGS };
  }
  const changed = [
    ...lines(await git(['diff', '--name-only', base])),
    ...lines(await git(['ls-files', '--others', '--exclude-standard'])),
  ];
  const full = changed.some(
    (file) => FULL_SUITE_TRIGGERS.includes(file) || FULL_SUITE_PREFIXES.some((prefix) => file.startsWith(prefix)),
  );
  // --passWithNoTests: o projeto db vazio e mudanças sem teste afetado não podem reprovar o gate.
  return full
    ? { label: 'testes (suíte inteira)', args: FULL_ARGS }
    : { label: 'testes (afetados)', args: ['exec', 'vitest', 'run', '--changed', base, '--passWithNoTests'] };
}

// Sem orçamento no gate:all, mas um build travado não pode prender o fechamento para sempre.
const SAFETY_CEILING_MS = 600_000;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

async function main(): Promise<number> {
  const all = process.argv.includes('--all');
  const rawBudget = process.env.GATE_BUDGET_MS;
  const budget = all ? SAFETY_CEILING_MS : rawBudget === undefined ? 60_000 : Number(rawBudget);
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
    ? run('testes', 'pnpm', ['exec', 'vitest', 'run'])
    : testArgs().then(
        ({ label, args }) => run(label, 'pnpm', args),
        (error: unknown) => ({ name: 'testes', ok: false, ms: 0, output: String(error) }),
      );
  const results = await Promise.all([
    run('biome', 'pnpm', ['run', 'lint']),
    run('typecheck', 'pnpm', ['run', 'typecheck']),
    tests,
    ...(all ? [run('build', 'pnpm', ['run', 'build'])] : []),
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
