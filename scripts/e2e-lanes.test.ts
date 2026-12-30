import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { DEFAULT_E2E_PORT, parseLane } from '../e2e/support/env';
import { lanePassed, parseNames, planLanes } from './e2e-lanes';

const files = ['0-seed', 'a', 'b', 'c', 'd', 'e', 'f'];
const durations = { '0-seed': 1, a: 60, b: 50, c: 40, d: 30, e: 20, f: 10 };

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
    const ports = [DEFAULT_E2E_PORT, ...planLanes(files, durations).map((lane) => lane.port)];
    expect(ports).toHaveLength(5);
    for (const port of ports) expect(port).toBeLessThan(32_768);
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
    for (const args of [[], ['nao-existe']]) {
      const result = cli(args);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('uso: pnpm e2e:lanes');
      expect(result.stdout).toBe('');
    }
  });
});
