import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { filePattern, groupLoad, listE2eFiles, parseDurations, splitGroups } from './e2e-groups';

const durations = (await import('./e2e-durations.json', { with: { type: 'json' } })).default as Record<string, number>;
const files = listE2eFiles();

describe('splitGroups', () => {
  it.each([1, 2, 3, 4, 5])('com %i grupos, cada arquivo entra uma vez só', (total) => {
    const groups = splitGroups(files, durations, total);
    expect(groups).toHaveLength(total);
    expect(groups.flat().sort()).toEqual([...files].sort());
  });

  it('nenhum grupo fica vazio com 4 grupos', () => {
    for (const group of splitGroups(files, durations, 4)) expect(group.length).toBeGreaterThan(0);
  });

  it('a diferença entre o grupo mais pesado e o mais leve cabe no maior arquivo', () => {
    const biggest = Math.max(...files.map((file) => durations[file] ?? 0));
    for (const total of [2, 3, 4, 5]) {
      const loads = splitGroups(files, durations, total).map((group) => groupLoad(group, files, durations));
      expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(biggest);
    }
  });

  it('é determinístico, qualquer que seja a ordem da lista', () => {
    expect(splitGroups([...files].reverse(), durations, 4)).toEqual(splitGroups(files, durations, 4));
  });

  it('arquivo novo, sem duração, entra num grupo com a duração média', () => {
    const withNew = [...files, 'arquivo-novo'];
    const groups = splitGroups(withNew, durations, 4);
    expect(groups.flat().sort()).toEqual([...withNew].sort());
    const known = files.map((file) => durations[file] ?? 0);
    const mean = known.reduce((sum, value) => sum + value, 0) / known.length;
    const group = groups.find((candidate) => candidate.includes('arquivo-novo')) ?? [];
    const withoutNew = group.filter((file) => file !== 'arquivo-novo');
    expect(groupLoad(group, withNew, durations)).toBeCloseTo(groupLoad(withoutNew, withNew, durations) + mean, 5);
  });

  it('duração de arquivo que não existe mais é ignorada', () => {
    const stale = { ...durations, 'arquivo-apagado': 9999 };
    const groups = splitGroups(files, stale, 4);
    expect(groups.flat()).not.toContain('arquivo-apagado');
    expect(groups.map((group) => group.length)).toEqual(splitGroups(files, durations, 4).map((group) => group.length));
  });

  it('o JSON de durações cobre os arquivos que existem hoje', () => {
    expect(files.filter((file) => durations[file] === undefined)).toEqual([]);
  });
});

describe('filePattern', () => {
  const paths = (names: string[]) => names.map((name) => `/repo/e2e/${name}.e2e.ts`);
  const matching = (name: string, names: string[]) =>
    paths(names).filter((path) => new RegExp(filePattern(name), 'i').test(path));

  it('casa exatamente um arquivo, mesmo com nomes que são prefixo de outros', () => {
    const names = [
      'player',
      'player-lifecycle',
      'audio',
      'audio-m4a',
      'audio-upload',
      'lista',
      'lista-busca',
      'marcacao',
      'marcacao-foco',
    ];
    for (const name of names) expect(matching(name, names)).toEqual(paths([name]));
  });

  it('casa exatamente um dos arquivos reais', () => {
    for (const name of files) expect(matching(name, files)).toEqual(paths([name]));
  });

  it('o ponto do nome não casa qualquer caractere', () => {
    expect(matching('a.b', ['a.b', 'axb'])).toEqual(paths(['a.b']));
  });

  it('o diretório existe', () => {
    expect(existsSync('e2e')).toBe(true);
  });
});

describe('parseDurations', () => {
  it('soma os testes aprovados por arquivo, em segundos, e ignora o resto', () => {
    const log = [
      'e2e\tRun\t2026Z   ✓    1 [chromium] › e2e/marcacao.e2e.ts:10:5 › a (1.5s)',
      'e2e\tRun\t2026Z   ✓    2 [chromium] › e2e/marcacao.e2e.ts:20:5 › b (500ms)',
      'e2e\tRun\t2026Z   ✓    3 [chromium] › e2e/player-lifecycle.e2e.ts:66:5 › c (1.2m)',
      'e2e\tRun\t2026Z   ✘    4 [chromium] › e2e/player.e2e.ts:5:5 › d (3.0s)',
      'e2e\tRun\t2026Z   1 skipped',
    ].join('\n');
    expect(parseDurations(log)).toEqual({ marcacao: 2, 'player-lifecycle': 72 });
  });

  it('junta vários logs, um por grupo', () => {
    const one = '  ✓  1 [chromium] › e2e/a.e2e.ts:1:1 › x (2.0s)';
    const two = '  ✓  1 [chromium] › e2e/a.e2e.ts:9:1 › y (3.0s)\n  ✓  2 [chromium] › e2e/b.e2e.ts:1:1 › z (1.0s)';
    expect(parseDurations(one, two)).toEqual({ a: 5, b: 1 });
  });
});

describe('linha de comando', () => {
  const cli = (args: string[], env: Record<string, string> = {}) =>
    spawnSync('node', ['scripts/e2e-groups.ts', ...args], { encoding: 'utf8', env: { ...process.env, ...env } });

  it('os quatro grupos juntos têm um padrão por arquivo', () => {
    const lines = [1, 2, 3, 4].flatMap((group) =>
      cli([String(group), '4'])
        .stdout.trim()
        .split('\n'),
    );
    expect(lines.sort()).toEqual(files.map(filePattern).sort());
  });

  it('grupo fora do intervalo falha, sem imprimir nada que rode a suíte inteira', () => {
    const result = cli(['5', '4']);
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
  });

  it('com semente, embaralha e deixa o 0-seed de fora', () => {
    const seeded = cli(['1', '4'], { E2E_SHUFFLE_SEED: '7' }).stdout.trim().split('\n');
    expect(seeded).toContain('--shuffle=7');
    expect(seeded).not.toContain(filePattern('0-seed'));
    expect(cli(['1', '4']).stdout).toContain(filePattern('0-seed'));
  });
});
