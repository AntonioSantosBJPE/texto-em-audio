import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

// Divide os arquivos de e2e em grupos de duração parecida (um por máquina do CI). O `--shard` do Playwright
// divide pelo número de testes em ordem alfabética e deixaria quase toda a marcação no mesmo grupo.
// Durações em segundos por arquivo (caminho relativo a `e2e/`, sem `.e2e.ts`: `marcacao` ou `pasta/marcacao`), medidas no CI e guardadas em `e2e-durations.json`.

export type Durations = Record<string, number>;

const E2E_DIR = 'e2e';
const DURATIONS_FILE = 'scripts/e2e-durations.json';
const SUFFIX = '.e2e.ts';
const SEED_FILE = '0-seed';

export function listE2eFiles(dir = E2E_DIR): string[] {
  // Recursivo, como o `testMatch` do Playwright (`**/*.e2e.ts`): arquivo em subpasta também entra num grupo.
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((entry) => entry.split('\\').join('/'))
    .filter((entry) => entry.endsWith(SUFFIX) && !entry.split('/').includes('node_modules'))
    .map((entry) => entry.slice(0, -SUFFIX.length))
    .sort();
}

function secondsOf(files: string[], durations: Durations): (file: string) => number {
  const known = files.flatMap((file) => durations[file] ?? []);
  const mean = known.length === 0 ? 1 : known.reduce((sum, value) => sum + value, 0) / known.length;
  return (file) => durations[file] ?? mean;
}

// Guloso: o maior primeiro, sempre no grupo mais leve. Desempate por nome e por índice, para o resultado ser o mesmo
// em toda máquina. Arquivo sem duração entra com a média dos medidos; duração de arquivo que não existe mais é ignorada.
export function splitGroups(files: string[], durations: Durations, total: number): string[][] {
  const seconds = secondsOf(files, durations);
  const groups = Array.from({ length: total }, () => ({ files: [] as string[], load: 0 }));
  const ordered = [...files].sort((a, b) => seconds(b) - seconds(a) || a.localeCompare(b));
  for (const file of ordered) {
    let lightest = groups[0];
    for (const group of groups) if (lightest === undefined || group.load < lightest.load) lightest = group;
    if (lightest === undefined) break;
    lightest.files.push(file);
    lightest.load += seconds(file);
  }
  return groups.map((group) => group.files.sort());
}

export function missingDurations(files: string[], durations: Durations): string[] {
  return files.filter((file) => durations[file] === undefined);
}

export function groupLoad(group: string[], files: string[], durations: Durations): number {
  const seconds = secondsOf(files, durations);
  return group.reduce((sum, file) => sum + seconds(file), 0);
}

// O Playwright trata o argumento como expressão regular sobre o caminho: `player` casaria `player-lifecycle`.
// Escapa o nome e ancora no fim, para casar exatamente um arquivo.
export function filePattern(name: string): string {
  return `e2e/${name.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}\\.e2e\\.ts$`;
}

// Soma, por arquivo, os testes aprovados de um log de `playwright test` (reporter list) do CI.
export function parseDurations(...logs: string[]): Durations {
  const totals: Durations = {};
  const line = /✓\s+\d+ \[chromium\] › e2e\/([\w/-]+)\.e2e\.ts:\d+.*\(([\d.]+)(ms|s|m)\)\s*$/;
  const unit = { ms: 0.001, s: 1, m: 60 } as const;
  for (const log of logs) {
    for (const text of log.split('\n')) {
      const match = line.exec(text);
      if (match === null) continue;
      const [, file = '', value = '0', suffix = 's'] = match;
      totals[file] = (totals[file] ?? 0) + Number(value) * unit[suffix as keyof typeof unit];
    }
  }
  return Object.fromEntries(
    Object.entries(totals)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, value]) => [file, Math.round(value * 10) / 10]),
  );
}

function readDurations(): Durations {
  return JSON.parse(readFileSync(DURATIONS_FILE, 'utf8')) as Durations;
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const USAGE = `uso:
  node scripts/e2e-groups.ts <grupo 1..N> <N>   argumentos do playwright do grupo, um por linha
  node scripts/e2e-groups.ts resumo <N>         arquivos e segundos estimados por grupo
  node scripts/e2e-groups.ts regravar <log...>  regrava ${DURATIONS_FILE} a partir de logs do CI`;

if (import.meta.main) {
  const [first, second, ...rest] = process.argv.slice(2);
  if (first === 'regravar') {
    const logs = [second, ...rest].filter((path): path is string => path !== undefined);
    if (logs.length === 0) fail(USAGE);
    const durations = parseDurations(...logs.map((path) => readFileSync(path, 'utf8')));
    if (Object.keys(durations).length === 0) fail('nenhuma linha de teste aprovado nos logs');
    writeFileSync(DURATIONS_FILE, `${JSON.stringify(durations, null, 2)}\n`);
    process.stdout.write(`${Object.keys(durations).length} arquivos gravados em ${DURATIONS_FILE}\n`);
  } else if (first === 'resumo') {
    const total = Number(second);
    if (!Number.isInteger(total) || total < 1) fail(USAGE);
    const files = listE2eFiles();
    const durations = readDurations();
    splitGroups(files, durations, total).forEach((group, index) => {
      const seconds = groupLoad(group, files, durations).toFixed(0);
      process.stdout.write(`grupo ${index + 1}: ${seconds} s, ${group.length} arquivos (${group.join(' ')})\n`);
    });
  } else {
    const index = Number(first);
    const total = Number(second);
    if (!Number.isInteger(index) || !Number.isInteger(total) || index < 1 || index > total) fail(USAGE);
    const files = listE2eFiles();
    const durations = readDurations();
    const missing = missingDurations(files, durations);
    // Só avisa: o arquivo novo entra com a duração média, e o JSON se regrava com `regravar`.
    if (missing.length > 0) process.stderr.write(`aviso: sem duração em ${DURATIONS_FILE}: ${missing.join(', ')}\n`);
    const group = splitGroups(files, durations, total)[index - 1] ?? [];
    // Sem arquivo o Playwright rodaria a suíte inteira: um grupo vazio tem que falhar.
    if (group.length === 0) fail(`o grupo ${index} de ${total} ficou sem arquivos`);
    // Ordem diferente da alfabética (C-05): o Playwright sempre roda os arquivos em ordem alfabética (não há como
    // invertê-la) e só embaralha com semente. Variável de ambiente em vez de linha no workflow: nada permanente para
    // desfazer. O `0-seed` fica de fora do embaralhado: ele confere o seed antes de qualquer reset e, por desenho,
    // precisa ser o primeiro; as execuções normais continuam rodando-o.
    const seed = process.env.E2E_SHUFFLE_SEED;
    const shuffled = seed !== undefined && seed !== '';
    const lines = group.filter((file) => !(shuffled && file === SEED_FILE)).map(filePattern);
    if (shuffled) lines.push(`--shuffle=${seed}`);
    process.stdout.write(`${lines.join('\n')}\n`);
  }
}
