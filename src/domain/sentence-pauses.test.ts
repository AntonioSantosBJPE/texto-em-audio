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
  it('acha o trecho 20 dB abaixo da fala, e não o que fica acima disso', () => {
    const loudness = frames([1, 100], [0.09, 20], [1, 100], [0.12, 20], [1, 100]);

    expect(findPauses(loudness)).toEqual([{ from: 100, to: 120 }]);
  });

  it('ignora pausa menor que 120 ms', () => {
    expect(findPauses(frames([1, 50], [0, 11], [1, 50], [0, 12], [1, 50]))).toEqual([{ from: 111, to: 123 }]);
  });

  it('junta pausas separadas por menos de 80 ms, e não por 80 ms', () => {
    expect(findPauses(frames([1, 50], [0, 12], [1, 7], [0, 12], [1, 50]))).toEqual([{ from: 50, to: 81 }]);
    expect(findPauses(frames([1, 50], [0, 12], [1, 8], [0, 12], [1, 50]))).toHaveLength(2);
  });

  it('mede o nível da fala pelo próprio áudio, mesmo com ruído no fundo', () => {
    expect(findPauses(frames([0.2, 100], [0.01, 20], [0.2, 100]))).toEqual([{ from: 100, to: 120 }]);
  });

  it('volume constante não tem pausa; silêncio total é uma pausa só; vazio não tem nada', () => {
    expect(findPauses(frames([0.3, 500]))).toEqual([]);
    expect(findPauses(frames([0, 500]))).toEqual([{ from: 0, to: 500 }]);
    expect(findPauses(new Float32Array(0))).toEqual([]);
  });
});
