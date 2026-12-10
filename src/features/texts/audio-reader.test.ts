import { describe, expect, it, vi } from 'vitest';
import { waveformPeaks } from '@/domain/audio';
import { AudioAborted, computePeaks } from './audio-reader';

const ramp = (length: number) => Float32Array.from({ length }, (_, index) => ((index * 7) % 101) / 100);

describe('C-15: onda calculada por partes', () => {
  it('dá a mesma onda que a conta inteira e devolve o controle à tela entre as fatias', async () => {
    const channels = [ramp(100_000), ramp(100_000).reverse()];
    const pause = vi.fn(() => Promise.resolve());
    expect(await computePeaks(channels, { pause })).toEqual(waveformPeaks(channels));
    // 1.000 pontos em fatias de 20: nenhuma fatia segura a tela mais que 1/50 do trabalho.
    expect(pause).toHaveBeenCalledTimes(50);
  });

  it('para quando o envio é cancelado no meio', async () => {
    const controller = new AbortController();
    const pause = vi.fn(() => {
      controller.abort();
      return Promise.resolve();
    });
    await expect(computePeaks([ramp(5000)], { signal: controller.signal, pause })).rejects.toBeInstanceOf(AudioAborted);
    expect(pause).toHaveBeenCalledTimes(1);
  });
});
