import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { DEFAULT_E2E_PORT, parseLane } from '../e2e/support/env';
import { parseDurations, SOLO_FILES } from './e2e-groups';
import { lanePassed, linePrefixer, parseGroup, parseNames, planGroup, planLanes } from './e2e-lanes';

const files = ['0-seed', 'a', 'b', 'c', 'd', 'e', 'f'];
const durations = { '0-seed': 1, a: 60, b: 50, c: 40, d: 30, e: 20, f: 10 };
const ciFiles = [...files, ...SOLO_FILES];

describe('parseNames', () => {
  it('sem argumento é erro com o uso', () => {
    expect(() => parseNames([], files)).toThrow(/uso: pnpm e2e:lanes/);
  });

  it('nome inexistente é erro, mesmo ao lado de nomes válidos', () => {
    expect(() => parseNames(['a', 'nao-existe'], files)).toThrow(/inexistente: nao-existe/);
  });

  it('nome repetido entra uma vez', () => {
    expect(parseNames(['b', 'a', 'b'], files)).toEqual(['b', 'a']);
  });
});

describe('planLanes', () => {
  it('no máximo quatro filas, cada arquivo uma vez, com porta e saída próprias', () => {
    const lanes = planLanes(files, durations);
    expect(lanes.map((lane) => lane.lane)).toEqual([1, 2, 3, 4]);
    expect(lanes.map((lane) => lane.port)).toEqual([25181, 25182, 25183, 25184]);
    expect(new Set(lanes.map((lane) => lane.output)).size).toBe(4);
    expect(lanes.flatMap((lane) => lane.files).sort()).toEqual([...files].sort());
  });

  it('menos arquivos que filas dá uma fila por arquivo', () => {
    expect(planLanes(['a', 'b'], durations).map((lane) => lane.files)).toEqual([['a'], ['b']]);
  });

  it('o 0-seed é o primeiro da sua fila', () => {
    const lane = planLanes(files, durations).find((candidate) => candidate.files.includes('0-seed'));
    expect(lane?.files[0]).toBe('0-seed');
  });
});

describe('portas', () => {
  it('a padrão e as das filas ficam abaixo da faixa efêmera do Linux (32768)', () => {
    const ci = planGroup(['1/2'], ciFiles, durations);
    const ports = [DEFAULT_E2E_PORT, ...[...planLanes(files, durations), ...ci].map((lane) => lane.port)];
    expect(ports).toHaveLength(7);
    for (const port of ports) expect(port).toBeLessThan(32_768);
  });
});

describe('grupo do CI', () => {
  it('duas filas, cada uma com número, porta e saída próprios', () => {
    const lanes = planGroup(['2/3'], ciFiles, durations);
    expect(lanes.map(({ lane, port, output }) => [lane, port, output])).toEqual([
      [1, 25181, 'test-results/fila-1'],
      [2, 25182, 'test-results/fila-2'],
    ]);
  });

  it('a última máquina tem uma fila só', () => {
    expect(planGroup(['3/3'], ciFiles, durations).map((lane) => lane.lane)).toEqual([1]);
  });

  it('só aceita <n>/<total> com n dentro do total', () => {
    expect(parseGroup(['6/6'])).toEqual({ index: 6, total: 6 });
    for (const args of [[], ['0/6'], ['7/6'], ['1'], ['a/6'], ['1/6', 'login']]) {
      expect(() => parseGroup(args)).toThrow(/uso: pnpm e2e:lanes/);
    }
  });
});

describe('saída ao vivo', () => {
  it('só entrega linhas inteiras com o prefixo, e o resto no fim', () => {
    const written: string[] = [];
    const prefixer = linePrefixer('[fila 2] ', (text) => written.push(text));
    prefixer.push('um\ndo');
    expect(written).toEqual(['[fila 2] um\n']);
    prefixer.push('is\ntrês');
    prefixer.end();
    expect(written).toEqual(['[fila 2] um\n', '[fila 2] dois\n', '[fila 2] três\n']);
  });

  it('o `regravar` lê o log prefixado, com duas filas intercaladas', () => {
    let log = '';
    const one = linePrefixer('[fila 1] ', (text) => {
      log += text;
    });
    const two = linePrefixer('[fila 2] ', (text) => {
      log += text;
    });
    one.push('  ✓  1 [chromium] › e2e/a.e2e.ts:1:1 › x (2.0');
    two.push('  ✓  1 [chromium] › e2e/b.e2e.ts:1:1 › y (500ms)\n');
    one.push('s)\n');
    expect(parseDurations(log)).toEqual({ a: 2, b: 0.5 });
  });
});

describe('lanePassed', () => {
  it('só com saída zero e algum teste aprovado', () => {
    expect(lanePassed(0, '  12 passed (3.0s)')).toBe(true);
    expect(lanePassed(1, '  1 failed\n  11 passed (3.0s)')).toBe(false);
    expect(lanePassed(0, '  2 skipped')).toBe(false);
    expect(lanePassed(null, '  12 passed (3.0s)')).toBe(false);
  });
});

describe('parseLane', () => {
  it('sem E2E_LANE os nomes não mudam', () => {
    expect(parseLane(undefined)).toBe('');
  });

  it('só aceita um dígito de 1 a 4', () => {
    expect(parseLane('3')).toBe('3');
    for (const value of ['', '0', '5', '12', '1; drop database app_test']) {
      expect(() => parseLane(value)).toThrow(/E2E_LANE inválido/);
    }
  });
});

describe('linha de comando', () => {
  const cli = (args: string[]) =>
    spawnSync('node', ['--import', './scripts/register-resolver.mjs', 'scripts/e2e-lanes.ts', ...args], {
      encoding: 'utf8',
    });

  it('sem argumento ou com nome inexistente sai diferente de zero antes de qualquer build', () => {
    for (const args of [[], ['nao-existe'], ['--grupo'], ['--grupo', '7/6']]) {
      const result = cli(args);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('uso: pnpm e2e:lanes');
      expect(result.stdout).toBe('');
    }
  });
});
