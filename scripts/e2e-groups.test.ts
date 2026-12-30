import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  filePattern,
  groupLoad,
  laneArgs,
  listE2eFiles,
  missingDurations,
  parseDurations,
  planMachines,
  SOLO_FILES,
  splitGroups,
} from './e2e-groups';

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

// O total de máquinas do CI é o tamanho da matriz do workflow.
const MACHINES =
  /^\s*grupo: \[([\d, ]+)\]/m.exec(readFileSync('.github/workflows/ci.yml', 'utf8'))?.[1]?.split(',').length ?? 0;

describe('planMachines', () => {
  const plan = () => planMachines(files, durations, MACHINES);

  it('com os arquivos reais e as máquinas do CI, cada um roda exatamente uma vez, sem fila vazia', () => {
    expect(MACHINES).toBeGreaterThan(1);
    const machines = plan();
    expect(machines).toHaveLength(MACHINES);
    for (const lane of machines.flat()) expect(lane.length).toBeGreaterThan(0);
    expect(machines.flat(2).sort()).toEqual([...files].sort());
  });

  it('todo nome da fila de medição existe em e2e/', () => {
    expect(SOLO_FILES.filter((name) => !files.includes(name))).toEqual([]);
  });

  it('a última máquina tem uma fila só, com os testes de medição, e as outras duas', () => {
    const machines = plan();
    expect(machines.at(-1)).toEqual([
      ['desvendar-200', 'leitura-cores', 'marcacao-200', 'marcacao-desktop', 'praticar-200'],
    ]);
    for (const lanes of machines.slice(0, -1)) expect(lanes).toHaveLength(2);
  });

  it('equilibra todas as filas das máquinas compartilhadas, não só as máquinas', () => {
    const loads = planMachines([...FIXED_FILES, 'medicao'], FIXED, 3, ['medicao'])
      .slice(0, -1)
      .flat()
      .map((lane) => groupLoad(lane, FIXED_FILES, FIXED));
    expect(loads.sort((a, b) => a - b)).toEqual([35, 35, 40, 50]);
  });

  it('é determinístico, qualquer que seja a ordem da lista', () => {
    expect(planMachines([...files].reverse(), durations, MACHINES)).toEqual(plan());
  });

  it('fila vazia, nome de medição inexistente ou uma máquina só falham', () => {
    expect(() => planMachines([...FIXED_FILES, 'medicao'], FIXED, 5, ['medicao'])).toThrow(/fila sem arquivos/);
    expect(() => planMachines(FIXED_FILES, FIXED, 2, ['sumiu'])).toThrow(/sem arquivo em e2e\/: sumiu/);
    expect(() => planMachines(FIXED_FILES, FIXED, 1, ['a'])).toThrow(/duas máquinas/);
  });
});

describe('laneArgs', () => {
  it('sem semente, um padrão por arquivo', () => {
    for (const seed of [undefined, '']) {
      expect(laneArgs(['0-seed', 'a'], seed)).toEqual([filePattern('0-seed'), filePattern('a')]);
    }
  });

  it('com semente, embaralha e deixa o 0-seed de fora', () => {
    expect(laneArgs(['0-seed', 'a'], '7')).toEqual([filePattern('a'), '--shuffle=7']);
  });

  it('sem nenhum arquivo para rodar falha, em vez de rodar a suíte inteira', () => {
    expect(() => laneArgs([])).toThrow(/fila sem arquivos/);
    expect(() => laneArgs(['0-seed'], '7')).toThrow(/fila sem arquivos/);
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
