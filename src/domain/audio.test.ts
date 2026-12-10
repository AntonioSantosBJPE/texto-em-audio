import { describe, expect, it } from 'vitest';
import {
  AUDIO_DURATION_MAX_MS,
  AUDIO_FILE_NAME_MAX,
  AUDIO_MAX_BYTES,
  AUDIO_PEAKS_COUNT,
  bucketMaxima,
  checkAudioFile,
  extensionForMime,
  isValidDurationMs,
  isValidPeaks,
  limitFileName,
  normalizePeaks,
  waveformPeaks,
} from './audio';

describe('C-01: arquivo de áudio aceito', () => {
  it('aceita .mp3 e .m4a, em qualquer caixa, com o tipo vindo da extensão', () => {
    expect(checkAudioFile({ name: 'aula.mp3', size: 1000 })).toEqual({
      ok: true,
      extension: 'mp3',
      mimeType: 'audio/mpeg',
    });
    expect(checkAudioFile({ name: 'AULA.M4A', size: 1000 })).toEqual({
      ok: true,
      extension: 'm4a',
      mimeType: 'audio/mp4',
    });
    expect(checkAudioFile({ name: 'a.b.c.Mp3', size: 1 })).toMatchObject({ ok: true, extension: 'mp3' });
  });

  it('recusa outras extensões, sem extensão e extensão só no meio do nome', () => {
    for (const name of ['aula.wav', 'aula.ogg', 'aula', 'aula.mp3.txt', 'mp3', '', 'aula.mp3 ']) {
      expect(checkAudioFile({ name, size: 1000 }), name).toEqual({ ok: false, reason: 'format' });
    }
  });

  it('o limite de 50 MB é exato: 50 × 1024 × 1024 passa e um byte acima não', () => {
    expect(AUDIO_MAX_BYTES).toBe(52_428_800);
    expect(checkAudioFile({ name: 'a.mp3', size: AUDIO_MAX_BYTES }).ok).toBe(true);
    expect(checkAudioFile({ name: 'a.mp3', size: AUDIO_MAX_BYTES + 1 })).toEqual({ ok: false, reason: 'size' });
  });

  it('arquivo vazio é recusado', () => {
    expect(checkAudioFile({ name: 'a.mp3', size: 0 })).toEqual({ ok: false, reason: 'empty' });
    expect(checkAudioFile({ name: 'a.mp3', size: 1 }).ok).toBe(true);
  });

  it('nome de até 255 caracteres passa; com 256 não', () => {
    const name = (length: number) => `${'a'.repeat(length - 4)}.mp3`;
    expect(checkAudioFile({ name: name(AUDIO_FILE_NAME_MAX), size: 10 }).ok).toBe(true);
    expect(checkAudioFile({ name: name(AUDIO_FILE_NAME_MAX + 1), size: 10 })).toEqual({ ok: false, reason: 'name' });
  });

  it('extensão errada vence tamanho e nome longo (o primeiro motivo é o formato)', () => {
    expect(checkAudioFile({ name: `${'a'.repeat(300)}.wav`, size: AUDIO_MAX_BYTES + 1 })).toEqual({
      ok: false,
      reason: 'format',
    });
  });

  it('o tipo volta para a extensão, e tipo desconhecido não tem extensão', () => {
    expect(extensionForMime('audio/mpeg')).toBe('mp3');
    expect(extensionForMime('audio/mp4')).toBe('m4a');
    expect(extensionForMime('audio/x-m4a')).toBeNull();
  });
});

describe('C-01: pontos da onda', () => {
  const ramp = (length: number) => Float32Array.from({ length }, (_, index) => (index + 1) / length);

  it('sempre 1.000 inteiros de 0 a 100, com o maior valor do arquivo em 100', () => {
    const peaks = waveformPeaks([ramp(48_000)]);
    expect(peaks).toHaveLength(AUDIO_PEAKS_COUNT);
    expect(peaks.every((peak) => Number.isInteger(peak) && peak >= 0 && peak <= 100)).toBe(true);
    expect(Math.max(...peaks)).toBe(100);
    expect(peaks[AUDIO_PEAKS_COUNT - 1]).toBe(100);
    expect(isValidPeaks(peaks)).toBe(true);
  });

  it('é relativa ao maior valor: um arquivo baixo e um alto dão a mesma onda', () => {
    const loud = Float64Array.from(ramp(10_000));
    const quiet = loud.map((value) => value * 0.25);
    expect(waveformPeaks([quiet])).toEqual(waveformPeaks([loud]));
  });

  it('cada ponto é o maior valor absoluto da fatia dele, negativos contam', () => {
    const samples = new Float32Array(2000);
    samples[0] = -0.5; // fatia 0 (amostras 0 e 1)
    samples[1999] = 1; // fatia 999
    const peaks = waveformPeaks([samples]);
    expect(peaks[0]).toBe(50);
    expect(peaks[999]).toBe(100);
    expect(peaks[500]).toBe(0);
  });

  it('silêncio dá 1.000 zeros, sem dividir por zero', () => {
    const peaks = waveformPeaks([new Float32Array(5000)]);
    expect(peaks).toEqual(new Array(AUDIO_PEAKS_COUNT).fill(0));
  });

  it('com vários canais, vale o maior entre eles em cada fatia', () => {
    const left = new Float32Array(2000);
    const right = new Float32Array(2000);
    left[0] = 0.25;
    right[1] = -1;
    right[1000] = 0.5;
    left[1000] = 0.25;
    const peaks = waveformPeaks([left, right]);
    expect(peaks[0]).toBe(100);
    expect(peaks[500]).toBe(50);
  });

  it('arquivo mais curto que 1.000 amostras ainda dá 1.000 pontos, sem lacunas de zero', () => {
    const peaks = waveformPeaks([Float32Array.from([0.2, 1, 0.5])]);
    expect(peaks).toHaveLength(AUDIO_PEAKS_COUNT);
    expect(peaks.slice(0, 333).every((peak) => peak === 20)).toBe(true);
    expect(peaks.slice(334, 666).every((peak) => peak === 100)).toBe(true);
    expect(peaks.at(-1)).toBe(50);
    expect(waveformPeaks([Float32Array.from([0.7])])).toEqual(new Array(AUDIO_PEAKS_COUNT).fill(100));
  });

  it('sem amostras ou sem canais dá zeros; NaN conta como silêncio', () => {
    const zeros = new Array(AUDIO_PEAKS_COUNT).fill(0);
    expect(waveformPeaks([])).toEqual(zeros);
    expect(waveformPeaks([new Float32Array(0)])).toEqual(zeros);
    expect(waveformPeaks([Float32Array.from([Number.NaN, 0.5])])[999]).toBe(100);
  });

  it('isValidPeaks recusa tamanho errado, fração, negativo e acima de 100', () => {
    const ok = new Array(AUDIO_PEAKS_COUNT).fill(0);
    expect(isValidPeaks(ok)).toBe(true);
    expect(isValidPeaks(ok.slice(1))).toBe(false);
    expect(isValidPeaks([...ok.slice(1), 1.5])).toBe(false);
    expect(isValidPeaks([...ok.slice(1), -1])).toBe(false);
    expect(isValidPeaks([...ok.slice(1), 101])).toBe(false);
  });
});

describe('C-01: duração', () => {
  it('inteiro entre 1 ms e o teto', () => {
    expect(isValidDurationMs(1)).toBe(true);
    expect(isValidDurationMs(AUDIO_DURATION_MAX_MS)).toBe(true);
    for (const bad of [0, -5, 1.5, AUDIO_DURATION_MAX_MS + 1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(isValidDurationMs(bad), String(bad)).toBe(false);
    }
  });
});

describe('onda calculada por partes (a tela não trava)', () => {
  const noise = (length: number, seed: number) => {
    let state = seed;
    return Float32Array.from({ length }, () => {
      state = (state * 9301 + 49297) % 233280;
      return state / 233280 - 0.5;
    });
  };

  it.each([
    [48_000, 1],
    [999, 2],
    [1000, 1],
    [1234, 2],
  ])('juntar fatias de pontos dá o mesmo resultado que a conta inteira (%i amostras, %i canais)', (length, count) => {
    const channels = Array.from({ length: count }, (_, index) => noise(length, 7 + index));
    const total = channels.reduce((longest, channel) => Math.max(longest, channel.length), 0);
    const parts = [
      ...bucketMaxima(channels, 0, 333, total),
      ...bucketMaxima(channels, 333, 700, total),
      ...bucketMaxima(channels, 700, AUDIO_PEAKS_COUNT, total),
    ];
    expect(normalizePeaks(parts)).toEqual(waveformPeaks(channels));
  });
});

describe('C-01: nome longo encurtado pela tela', () => {
  it('mantém o nome curto como está', () => {
    expect(limitFileName('aula.mp3')).toBe('aula.mp3');
    expect(limitFileName(`${'a'.repeat(251)}.mp3`)).toHaveLength(AUDIO_FILE_NAME_MAX);
  });

  it('encurta o nome acima do limite mantendo a extensão, e o resultado passa na checagem', () => {
    const short = limitFileName(`${'a'.repeat(400)}.m4a`);
    expect(short).toHaveLength(AUDIO_FILE_NAME_MAX);
    expect(short.endsWith('.m4a')).toBe(true);
    expect(checkAudioFile({ name: short, size: 10 }).ok).toBe(true);
  });
});
