// O que a tela Ouvir pede ao tocar a fila (design 1.10, 3.3). `origin` é a chave do critério que montou a fila; `baseOrder`
// é a ordem sem embaralhar, para desligar o embaralhar no meio da reprodução; `rate` é a velocidade padrão de Ajustes.
export type PlaylistInit = {
  origin: string;
  repeat: boolean;
  shuffled: boolean;
  baseOrder: string[];
  rate: number;
};

// O pedaço que a tela lê em `PlayerState.playlist`.
export type PlaylistInfo = { origin: string; repeat: boolean; shuffled: boolean };

// Fila tocada como playlist: o motor continua com um player só, isto só diz "esta fila é uma playlist" e o que muda nela
// (repetir no fim, velocidade, aviso de áudio sumido). Fora do modo (`init` nulo) o motor se comporta como sempre.
export class PlaylistMode {
  init: PlaylistInit | null = null;
  // Áudios tirados da fila porque não existem mais; só sobe, zera em `play`.
  skipped = 0;

  get active(): boolean {
    return this.init !== null;
  }

  get repeat(): boolean {
    return this.init?.repeat ?? false;
  }

  rate(): number | null {
    return this.init?.rate ?? null;
  }

  countSkipped(count: number): void {
    if (this.init !== null && count > 0) this.skipped += count;
  }
}
