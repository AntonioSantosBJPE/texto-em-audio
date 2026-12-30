import { describe, expect, it } from 'vitest';
import { findPauses, measureLoudness } from './sentence-pauses';

const still = () => Promise.resolve();

// Volume a cada 10 ms: pares [valor, quadros].
const frames = (...runs: [number, number][]) =>
  Float32Array.from(runs.flatMap(([value, count]) => Array<number>(count).fill(value)));

describe('measureLoudness', () => {
  it('dá o RMS dos canais misturados a cada 10 ms, com o resto no último quadro', async () => {
    const left = Float32Array.from({ length: 200 }, (_, i) => (i < 80 ? 0.5 : 0));
    const right = Float32Array.from({ length: 200 }, (_, i) => (i < 80 ? 0.1 : i < 160 ? 0 : 0.4));

    const loudness = await measureLoudness([left, right], 8000, still);

    expect(loudness).toHaveLength(3);
    expect(loudness[0]).toBeCloseTo(0.3);
    expect(loudness[1]).toBe(0);
    expect(loudness[2]).toBeCloseTo(0.2);
  });

  it('áudio vazio não tem quadros', async () => {
    expect(await measureLoudness([new Float32Array(0)], 8000, still)).toHaveLength(0);
  });

  it('devolve o controle a cada minuto de áudio e para quando ele rejeita', async () => {
    const audio = [new Float32Array(8000 * 150)];
    let calls = 0;
    await measureLoudness(audio, 8000, async () => {
      calls += 1;
    });
    expect(calls).toBe(2);

    await expect(measureLoudness(audio, 8000, () => Promise.reject(new Error('cancelado')))).rejects.toThrow(
      'cancelado',
    );
  });
});

describe('findPauses', () => {
  it('com silêncio limpo, acha o trecho 25 dB abaixo da fala, e não o que fica acima disso', () => {
    const loudness = frames([1, 100], [0.001, 30], [1, 100], [0.05, 20], [1, 100], [0.07, 20], [1, 100]);

    expect(findPauses(loudness).pauses).toEqual([
      { from: 100, to: 130 },
      { from: 230, to: 250 },
    ]);
  });

  it('com pouco contraste, a pausa é o que fica perto do fundo', () => {
    // Fundo 20 dB abaixo da fala: vale o que está 9 dB abaixo, e não o trecho fraco a 6 dB.
    const loudness = frames([1, 100], [0.1, 20], [1, 100], [0.5, 20], [1, 100]);
    const found = findPauses(loudness);

    expect(found.pauses).toEqual([{ from: 100, to: 120 }]);
    expect(found.contrastDb).toBeCloseTo(20, 1);
  });

  it('ignora pausa menor que 120 ms', () => {
    expect(findPauses(frames([1, 50], [0, 11], [1, 50], [0, 12], [1, 50])).pauses).toEqual([{ from: 111, to: 123 }]);
  });

  it('junta pausas separadas por menos de 50 ms, e não por 50 ms', () => {
    expect(findPauses(frames([1, 50], [0, 12], [1, 4], [0, 12], [1, 50])).pauses).toEqual([{ from: 50, to: 78 }]);
    expect(findPauses(frames([1, 50], [0, 12], [1, 5], [0, 12], [1, 50])).pauses).toHaveLength(2);
  });

  it('mede o nível da fala pelo próprio áudio, mesmo com ruído no fundo', () => {
    expect(findPauses(frames([0.2, 100], [0.01, 20], [0.2, 100])).pauses).toEqual([{ from: 100, to: 120 }]);
  });

  it('volume constante não tem pausa; silêncio total é uma pausa só; vazio não tem nada', () => {
    expect(findPauses(frames([0.3, 500])).pauses).toEqual([]);
    expect(findPauses(frames([0, 500])).pauses).toEqual([{ from: 0, to: 500 }]);
    expect(findPauses(new Float32Array(0)).pauses).toEqual([]);
  });
});
