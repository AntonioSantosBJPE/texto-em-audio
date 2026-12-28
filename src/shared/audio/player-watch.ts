import { WATCH_MIN_MS, WATCH_STALLED_MS } from './player-types';

export type WatchTarget = { endMs: number; positionMs: number; rate: number };

export interface WatchHost {
  // Onde parar e onde o áudio está; `null` quando não há o que vigiar (nada a parar, não está tocando, falhou).
  target(): WatchTarget | null;
  reached(): void;
}

type Timers = { setTimeout: (callback: () => void, ms: number) => unknown; clearTimeout: (handle: unknown) => void };

// Vigia a parada do trecho ou do limite. O laço de quadros chama `check`; com a página escondida não há quadros, e o
// temporizador armado por `arm` faz o mesmo.
export class PlaybackWatch {
  private handle: unknown = null;
  private readonly timers: Timers;
  private readonly host: WatchHost;

  constructor(timers: Timers, host: WatchHost) {
    this.timers = timers;
    this.host = host;
  }

  clear(): void {
    if (this.handle === null) return;
    this.timers.clearTimeout(this.handle);
    this.handle = null;
  }

  // O temporizador olha a posição de verdade quando dispara, porque o áudio pode estar carregando (anda menos que o
  // relógio) e porque a velocidade muda o tempo que falta. `stalled`: o áudio não andou desde a última espera (travado
  // carregando); espera mais para não girar à toa.
  arm(stalled = false): void {
    this.clear();
    const target = this.host.target();
    if (target === null) return;
    const remaining = (target.endMs - target.positionMs) / target.rate;
    this.handle = this.timers.setTimeout(
      () => {
        this.handle = null;
        if (this.check()) return;
        const now = this.host.target();
        this.arm(now !== null && now.positionMs <= target.positionMs);
      },
      Math.max(stalled ? WATCH_STALLED_MS : WATCH_MIN_MS, remaining),
    );
  }

  // Chegou ao fim do trecho ou ao limite? Chamado a cada quadro e pelo temporizador.
  check(): boolean {
    const target = this.host.target();
    if (target === null || target.positionMs < target.endMs) return false;
    this.host.reached();
    return true;
  }
}
