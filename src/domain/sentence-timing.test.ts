import { describe, expect, it } from 'vitest';
import { findTimingProblem, MIN_SENTENCE_MS, type Timed } from './marking';
import { type SentenceInput, spokenWeight, suggestTimings, TUNING } from './sentence-timing';

const still = () => Promise.resolve();

// Sinal sintético, em ms: número positivo é fala e negativo é silêncio.
const signal = (...runs: number[]) =>
  Float32Array.from(runs.flatMap((ms) => Array<number>(Math.abs(ms) / 10).fill(ms > 0 ? 1 : 0)));

const sentence = (letters: number, startMs: number | null = null, endMs: number | null = null): SentenceInput => ({
  text: 'a'.repeat(letters),
  startMs,
  endMs,
});

async function suggest(
  loudness: Float32Array,
  sentences: readonly SentenceInput[],
  durationMs = loudness.length * 10,
  tuning = TUNING,
) {
  const result = await suggestTimings({ loudness, durationMs, sentences, yieldControl: still, tuning });
  if (result.status !== 'ok') return result;
  const merged: Timed[] = sentences.map((item) => ({ startMs: item.startMs, endMs: item.endMs }));
  for (const { index, startMs, endMs } of result.timings) {
    expect(merged[index]).toEqual({ startMs: null, endMs: null });
    merged[index] = { startMs, endMs };
    expect(endMs - startMs).toBeGreaterThanOrEqual(MIN_SENTENCE_MS);
  }
  expect(findTimingProblem(merged, durationMs)).toBeNull();
  return result;
}

const timingsOf = async (...args: Parameters<typeof suggest>) => {
  const result = await suggest(...args);
  if (result.status !== 'ok') throw new Error(result.status);
  return result.timings;
};

const spans = async (...args: Parameters<typeof suggest>) =>
  (await timingsOf(...args)).map(({ index, startMs, endMs }) => [index, startMs, endMs]);

const doubts = async (...args: Parameters<typeof suggest>) => (await timingsOf(...args)).map((item) => item.doubtful);

describe('suggestTimings', () => {
  it('divide no fim de cada pausa, um pouco antes da fala, e cobre o áudio inteiro', async () => {
    const audio = signal(1200, -600, 1800, -600, 1500, -600, 2000);

    const timings = await timingsOf(audio, [sentence(12), sentence(18), sentence(15), sentence(20)]);

    expect(timings).toEqual([
      { index: 0, startMs: 0, endMs: 1720, doubtful: false },
      { index: 1, startMs: 1720, endMs: 4120, doubtful: false },
      { index: 2, startMs: 4120, endMs: 6220, doubtful: false },
      { index: 3, startMs: 6220, endMs: 8300, doubtful: false },
    ]);
  });

  it('prefere o tamanho esperado à pausa mais longa no lugar errado', async () => {
    // A pausa de 900 ms é no meio da segunda frase.
    const audio = signal(2000, -300, 1000, -900, 1000, -300, 2000);

    expect(await spans(audio, [sentence(20), sentence(20), sentence(20)])).toEqual([
      [0, 0, 2220],
      [1, 2220, 5420],
      [2, 5420, 7500],
    ]);
  });

  it('o tamanho das frases decide entre pausas iguais', async () => {
    const audio = signal(1000, -400, 1000, -400, 1000);

    expect((await spans(audio, [sentence(10), sentence(20)]))[0]).toEqual([0, 0, 1320]);
    expect((await spans(audio, [sentence(20), sentence(10)]))[0]).toEqual([0, 0, 2720]);
  });

  it('marca para conferir a pausa curta', async () => {
    const audio = signal(2000, -240, 2000, -600, 2000);

    expect(await doubts(audio, [sentence(20), sentence(20), sentence(20)])).toEqual([true, false, false]);
  });

  it('marca para conferir quando outra divisa daria quase o mesmo', async () => {
    const audio = signal(1500, -500, 1000, -500, 1500);

    expect(await doubts(audio, [sentence(10), sentence(10)])).toEqual([true, false]);
  });

  it('marca para conferir a duração muito diferente da esperada', async () => {
    const audio = signal(2300, -1400, 1200);
    // Sem a dúvida por margem, para que só o tamanho decida.
    const tuning = { ...TUNING, doubtMargin: 0 };

    expect(await doubts(audio, [sentence(10), sentence(30)], audio.length * 10, tuning)).toEqual([true, false]);
  });

  it('marca para conferir a divisa sem pausa', async () => {
    const audio = signal(2000, -600, 2000, -600, 4000);

    const timings = await timingsOf(audio, [sentence(20), sentence(20), sentence(20), sentence(20)]);

    expect(timings.map((item) => item.doubtful)).toEqual([false, false, true, false]);
    expect(timings[2]?.endMs).toBeGreaterThan(5200);
    expect(timings[2]?.endMs).toBeLessThan(9200);
  });

  it.each([
    ['volume constante', signal(6000)],
    ['silêncio total', signal(-6000)],
    ['só o silêncio das pontas', signal(-1000, 4000, -1000)],
  ])('recusa com %s', async (_, audio) => {
    expect(await suggest(audio, [sentence(10), sentence(10), sentence(10)])).toEqual({ status: 'too-few-pauses' });
  });

  it('aceita com metade das divisas em pausa e recusa com menos', async () => {
    const audio = signal(2000, -600, 4000);

    expect((await suggest(audio, [sentence(20), sentence(20), sentence(20)])).status).toBe('ok');
    expect((await suggest(audio, [sentence(15), sentence(15), sentence(15), sentence(15)])).status).toBe(
      'too-few-pauses',
    );
  });

  it('recusa em vez de devolver lista vazia: áudio vazio, sem frases, nada faltando ou buraco curto demais', async () => {
    const refused = { status: 'too-few-pauses' };

    expect(await suggest(new Float32Array(0), [sentence(10)], 0)).toEqual(refused);
    expect(await suggest(signal(1000), [])).toEqual(refused);
    expect(await suggest(signal(1000), [sentence(10, 0, 1000)])).toEqual(refused);
    expect(await suggest(signal(390), [sentence(10), sentence(10)])).toEqual(refused);
  });

  it('cabe exatamente o mínimo por frase', async () => {
    expect(await spans(signal(150, -130, 120), [sentence(5), sentence(5)])).toEqual([
      [0, 0, 200],
      [1, 200, 400],
    ]);
  });

  it('divide em partes iguais, para conferir, o buraco sem lugar para as divisas', async () => {
    // O primeiro buraco tem pausa; o segundo, de 600 ms para 3 frases, não tem onde dividir pela fala.
    const audio = signal(1000, -500, 1000, -500, 1000, -500, 600);
    const marked = sentence(5, 4400, 4500);

    const timings = await timingsOf(
      audio,
      [sentence(10), sentence(10), sentence(10), marked, sentence(1), sentence(30), sentence(1)],
      5100,
    );

    expect(timings.slice(3)).toEqual([
      { index: 4, startMs: 4500, endMs: 4700, doubtful: true },
      { index: 5, startMs: 4700, endMs: 4900, doubtful: true },
      { index: 6, startMs: 4900, endMs: 5100, doubtful: false },
    ]);
  });

  it('recusa o áudio de pouco contraste em que quase tudo fica em dúvida, e só ele', async () => {
    // Pausas curtas (dúvida em todas as divisas) sobre um fundo 20 dB ou 60 dB abaixo da fala.
    const over = (floor: number) => signal(2000, -200, 2000, -200, 2000).map((value) => value || floor);
    const sentences = [sentence(20), sentence(20), sentence(20)];

    expect(await suggest(over(0.1), sentences)).toEqual({ status: 'too-few-pauses' });
    expect((await suggest(over(0.001), sentences)).status).toBe('ok');
    // Com pouco contraste e pausas claras, preenche.
    const clear = signal(2000, -600, 2000, -600, 2000).map((value) => value || 0.1);
    expect((await suggest(clear, sentences)).status).toBe('ok');
  });

  it('a pausa curta vale menos que a longa', async () => {
    const audio = signal(2000, -150, 300, -500, 2000);
    // O tamanho das frases pede a pausa de 150 ms: só com o desconto a de 500 ms passa na frente.
    const sentences = [sentence(20), sentence(37)];
    const flat = { ...TUNING, shortPausePenalty: 0 };

    expect((await spans(audio, sentences))[0]).toEqual([0, 0, 2870]);
    expect((await spans(audio, sentences, audio.length * 10, flat))[0]).toEqual([0, 0, 2070]);
  });

  it('1 frase toma o buraco inteiro, sem precisar de pausa', async () => {
    expect(await timingsOf(signal(3000), [sentence(10)])).toEqual([
      { index: 0, startMs: 0, endMs: 3000, doubtful: false },
    ]);
  });

  it('preenche cada buraco no seu trecho, sem tocar no que já tem tempo', async () => {
    const audio = signal(1000, -500, 1000, -500, 2000, -500, 1000, -500, 1000);
    const sentences = [sentence(10), sentence(10), sentence(20, 2920, 5000), sentence(10), sentence(10)];
    const copy = structuredClone(sentences);

    expect(await spans(audio, sentences)).toEqual([
      [0, 0, 1420],
      [1, 1420, 2920],
      [3, 5000, 6920],
      [4, 6920, 8000],
    ]);
    expect(sentences).toEqual(copy);
  });

  it('preenche só os buracos em que as frases cabem', async () => {
    const audio = signal(1000, -500, 1000, -500, 1000);
    const sentences = [sentence(10), sentence(10, 100, 2500), sentence(10)];

    expect(await spans(audio, sentences)).toEqual([[2, 2500, 4000]]);
  });

  it('serve volume mais curto ou mais longo que a duração', async () => {
    const audio = signal(1000, -500, 1000);
    const two = [sentence(10), sentence(10)];

    expect(await spans(audio, two, 4000)).toEqual([
      [0, 0, 1420],
      [1, 1420, 4000],
    ]);
    expect(await spans(signal(1000, -500, 1000, -500, 3000), two, 2500)).toEqual([
      [0, 0, 1420],
      [1, 1420, 2500],
    ]);
  });

  it('serve frases sem letras', async () => {
    const audio = signal(1000, -500, 1000, -500, 1000);
    const sentences = ['—', '...', '?!'].map((text) => ({ text, startMs: null, endMs: null }));

    expect(await spans(audio, sentences)).toEqual([
      [0, 0, 1420],
      [1, 1420, 2920],
      [2, 2920, 4000],
    ]);
  });

  it('para na primeira devolução de controle que rejeita, também no meio da conta', async () => {
    // Frases bastantes para a conta passar de uma fatia.
    const audio = signal(...Array.from({ length: 300 }, () => [1000, -400]).flat());
    const sentences = Array.from({ length: 300 }, () => sentence(10));
    const run = (failAt: number) => {
      let calls = 0;
      const done = suggestTimings({
        loudness: audio,
        durationMs: audio.length * 10,
        sentences,
        yieldControl: async () => {
          calls += 1;
          if (calls === failAt) throw new Error('cancelado');
        },
      });
      return { done, calls: () => calls };
    };

    const whole = run(0);
    await whole.done;
    expect(whole.calls()).toBeGreaterThan(3);

    for (const failAt of [1, 2, whole.calls()]) {
      const cancelled = run(failAt);
      // biome-ignore lint/performance/noAwaitInLoops: um cancelamento de cada vez
      await expect(cancelled.done).rejects.toThrow('cancelado');
      expect(cancelled.calls()).toBe(failAt);
    }
  });
});

describe('spokenWeight', () => {
  it('conta letras, número por extenso e ideograma em dobro, nunca menos de 1', () => {
    expect(spokenWeight('Não, é.')).toBe(5);
    expect(spokenWeight('Sim. Não!')).toBe(7);
    expect(spokenWeight('1984')).toBe(16);
    expect(spokenWeight('中文')).toBe(4);
    expect(spokenWeight('...')).toBe(1);
  });
});
