import { spawn } from 'node:child_process';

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

function run(name: string, command: string, args: string[]): Promise<Result> {
  const start = performance.now();
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    const finish = (ok: boolean) => resolve({ name, ok, ms: performance.now() - start, output });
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

async function testArgs(): Promise<{ label: string; args: string[] }> {
  const base = (await git(['merge-base', 'HEAD', 'main'])).trim();
  const changed = [
    ...lines(await git(['diff', '--name-only', base])),
    ...lines(await git(['ls-files', '--others', '--exclude-standard'])),
  ];
  const full = changed.some(
    (file) => FULL_SUITE_TRIGGERS.includes(file) || FULL_SUITE_PREFIXES.some((prefix) => file.startsWith(prefix)),
  );
  // --passWithNoTests: o projeto db vazio e mudanças sem teste afetado não podem reprovar o gate.
  return full
    ? { label: 'testes (suíte inteira)', args: ['exec', 'vitest', 'run', '--passWithNoTests'] }
    : { label: 'testes (afetados)', args: ['exec', 'vitest', 'run', '--changed', base, '--passWithNoTests'] };
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

async function main(): Promise<number> {
  const all = process.argv.includes('--all');
  const budget = all ? Number.POSITIVE_INFINITY : Number(process.env.GATE_BUDGET_MS ?? 60_000);
  const start = performance.now();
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
  const total = performance.now() - start;

  for (const result of results) {
    if (!result.ok) out(`\n--- ${result.name} (falhou) ---\n${result.output.trimEnd()}`);
  }
  out('');
  for (const result of results)
    out(`${result.ok ? 'ok    ' : 'FALHOU'} ${result.name.padEnd(24)} ${seconds(result.ms)}`);
  out(`total ${seconds(total)}${all ? '' : ` (orçamento ${seconds(budget)})`}`);

  if (results.some((result) => !result.ok)) return 1;
  if (total > budget) {
    out(
      `gate lento: ${seconds(total)} acima do orçamento de ${seconds(budget)}. Teste lento é defeito; corrija a causa.`,
    );
    return 1;
  }
  return 0;
}

process.exitCode = await main();
