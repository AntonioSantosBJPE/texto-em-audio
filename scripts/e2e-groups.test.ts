import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filePattern, groupLoad, listE2eFiles, missingDurations, parseDurations, splitGroups } from './e2e-groups';

const durations = (await import('./e2e-durations.json', { with: { type: 'json' } })).default as Record<string, number>;
const files = listE2eFiles();

// Lógica com dados fixos; sobre os arquivos reais só propriedades que valem para qualquer lista (nada aqui exige editar
// o JSON ao acrescentar, apagar ou renomear um e2e).
const FIXED: Record<string, number> = { a: 50, b: 40, c: 30, d: 20, e: 10, f: 5, g: 5 };
const FIXED_FILES = Object.keys(FIXED);

describe('splitGroups', () => {
  it.each([1, 2, 3, 4, 5])('com %i grupos, cada arquivo entra uma vez só', (total) => {
    const groups = splitGroups(FIXED_FILES, FIXED, total);
    expect(groups).toHaveLength(total);
    expect(groups.flat().sort()).toEqual([...FIXED_FILES].sort());
  });

  it.each([1, 2, 3, 4, 5, 6])('com %i grupos e os arquivos reais, cada um entra uma vez só', (total) => {
    expect(splitGroups(files, durations, total).flat().sort()).toEqual([...files].sort());
  });

  it('nenhum grupo fica vazio com 6 grupos', () => {
    for (const group of splitGroups(FIXED_FILES, FIXED, 6)) expect(group.length).toBeGreaterThan(0);
    for (const group of splitGroups(files, durations, Math.min(6, files.length)))
      expect(group.length).toBeGreaterThan(0);
  });

  it('a diferença entre o grupo mais pesado e o mais leve cabe no maior arquivo', () => {
    for (const total of [2, 3, 4, 5]) {
      const loads = splitGroups(FIXED_FILES, FIXED, total).map((group) => groupLoad(group, FIXED_FILES, FIXED));
      expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(50);
    }
  });

  it('o guloso põe o maior primeiro no grupo mais leve', () => {
    expect(splitGroups(FIXED_FILES, FIXED, 2)).toEqual([
      ['a', 'd', 'e'],
      ['b', 'c', 'f', 'g'],
    ]);
  });

  it('é determinístico, qualquer que seja a ordem da lista', () => {
    expect(splitGroups([...FIXED_FILES].reverse(), FIXED, 4)).toEqual(splitGroups(FIXED_FILES, FIXED, 4));
    expect(splitGroups([...files].reverse(), durations, 4)).toEqual(splitGroups(files, durations, 4));
  });

  it('arquivo novo, sem duração, entra num grupo com a duração média', () => {
    const withNew = [...FIXED_FILES, 'novo'];
    const groups = splitGroups(withNew, FIXED, 4);
    expect(groups.flat().sort()).toEqual([...withNew].sort());
    const mean = 160 / 7;
    const group = groups.find((candidate) => candidate.includes('novo')) ?? [];
    const withoutNew = group.filter((file) => file !== 'novo');
    expect(groupLoad(group, withNew, FIXED)).toBeCloseTo(groupLoad(withoutNew, withNew, FIXED) + mean, 5);
  });

  it('arquivo real sem duração no JSON ainda entra uma vez só', () => {
    const withNew = [...files, 'arquivo-novo-sem-duracao'];
    expect(splitGroups(withNew, durations, 4).flat().sort()).toEqual([...withNew].sort());
  });

  it('duração de arquivo que não existe mais é ignorada', () => {
    const stale = { ...FIXED, apagado: 9999 };
    expect(splitGroups(FIXED_FILES, stale, 4)).toEqual(splitGroups(FIXED_FILES, FIXED, 4));
    expect(splitGroups(files, { ...durations, apagado: 9999 }, 4).flat()).not.toContain('apagado');
  });

  it('missingDurations lista só os arquivos sem duração', () => {
    expect(missingDurations(['a', 'novo'], { a: 1, apagado: 2 })).toEqual(['novo']);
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

  // O total de grupos do CI (a matriz de .github/workflows/ci.yml).
  const GROUPS = [1, 2, 3, 4, 5, 6];

  it('os seis grupos juntos têm um padrão por arquivo', () => {
    const lines = GROUPS.flatMap((group) =>
      cli([String(group), '6'])
        .stdout.trim()
        .split('\n'),
    );
    expect(lines.sort()).toEqual(files.map(filePattern).sort());
  });

  it('grupo fora do intervalo falha, sem imprimir nada que rode a suíte inteira', () => {
    const result = cli(['7', '6']);
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe('');
  });

  it('com semente, embaralha e deixa o 0-seed de fora', () => {
    const plain = GROUPS.map((group) =>
      cli([String(group), '6'])
        .stdout.trim()
        .split('\n'),
    );
    const seeded = GROUPS.map((group) =>
      cli([String(group), '6'], { E2E_SHUFFLE_SEED: '7' })
        .stdout.trim()
        .split('\n'),
    );
    for (const lines of seeded) expect(lines).toContain('--shuffle=7');
    expect(seeded.flat()).not.toContain(filePattern('0-seed'));
    // Fora o 0-seed (e a semente), nada muda de grupo.
    expect(seeded.map((lines) => lines.filter((line) => !line.startsWith('--')).sort())).toEqual(
      plain.map((lines) => lines.filter((line) => line !== filePattern('0-seed')).sort()),
    );
  });
});

describe('listE2eFiles', () => {
  it('entra em subpasta e distingue dois arquivos de mesmo nome em pastas diferentes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'e2e-groups-'));
    try {
      mkdirSync(join(dir, 'a'));
      mkdirSync(join(dir, 'b', 'fundo'), { recursive: true });
      for (const path of ['topo.e2e.ts', 'a/mesmo.e2e.ts', 'b/mesmo.e2e.ts', 'b/fundo/x.e2e.ts', 'a/apoio.ts']) {
        writeFileSync(join(dir, path), '');
      }
      const found = listE2eFiles(dir);
      expect(found).toEqual(['a/mesmo', 'b/fundo/x', 'b/mesmo', 'topo']);
      expect(splitGroups(found, {}, 3).flat().sort()).toEqual(found);
      const paths = found.map((name) => `/repo/e2e/${name}.e2e.ts`);
      for (const name of found) {
        expect(paths.filter((path) => new RegExp(filePattern(name), 'i').test(path))).toEqual([
          `/repo/e2e/${name}.e2e.ts`,
        ]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('o log do CI de arquivo em subpasta vira chave pelo caminho', () => {
    expect(parseDurations('  ✓  1 [chromium] › e2e/pasta/x.e2e.ts:3:1 › t (2.0s)')).toEqual({ 'pasta/x': 2 });
  });
});
