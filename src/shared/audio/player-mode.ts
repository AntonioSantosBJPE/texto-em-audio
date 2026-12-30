import { type PlaylistInit, PlaylistMode } from './player-playlist';
import { MARK_MAX_RATE, MARK_MIN_RATE } from './player-types';

// "Ouvir trecho": de `startMs` a `endMs`. `returnMs` é o ponto para onde voltar, pausado, quando o áudio é o mesmo que já
// estava carregado; `null` quando o trecho substituiu o áudio.
export type Clip = {
  variantId: string;
  startMs: number;
  endMs: number;
  returnMs: number | null;
  // O áudio estava terminado (guardado em 0): volta a esse estado, não ao fim.
  returnEnded: boolean;
  // Chamado só quando o áudio chega ao fim do trecho sem a pessoa pular.
  onReached: (() => void) | null;
};

// Sessão de marcação: a velocidade vale só dentro dela. `limitMs` é onde o áudio para sozinho (o fim do buraco).
export type MarkSession = {
  rate: number;
  limitMs: number | null;
  onReached: ((positionMs: number) => void) | null;
  // A marcação pausa ao esconder a página (o dedo não está mais ali); o Praticar segue tocando com a tela bloqueada.
  pauseWhenHidden: boolean;
  // Só o Praticar: o que estava carregado ao entrar (para devolver ao mini-player se a sessão não tocou nada) e se tocou.
  prior: PriorAudio | null;
  touched: boolean;
};

// `playlist`: a playlist que tocava, devolvida junto da fila (o Praticar desliga a playlist enquanto dura).
export type PriorAudio = { queue: string[]; index: number; positionMs: number; playlist: PlaylistInit | null };

export const clampRate = (rate: number) => Math.min(MARK_MAX_RATE, Math.max(MARK_MIN_RATE, rate));

// Em que modo o motor toca: normal, ouvindo um trecho ou numa sessão de marcação. É o único lugar que responde se o ponto
// pode ser gravado no aparelho, qual a velocidade e onde o áudio deve parar.
export class PlaybackMode {
  clip: Clip | null = null;
  session: MarkSession | null = null;
  // Um trecho substituiu o áudio: o ponto do aparelho segue o de antes até a pessoa tocar, pular ou trocar de verdade.
  holdSave = false;
  readonly playlist = new PlaylistMode();

  // Marcando, ouvindo um trecho ou logo depois de um trecho que trocou o áudio, o ponto do aparelho não muda.
  canSave(): boolean {
    return this.session === null && this.clip === null && !this.holdSave;
  }

  // Fora da sessão de marcação e da playlist a velocidade é sempre 1.
  rate(): number {
    return this.session?.rate ?? this.playlist.rate() ?? 1;
  }

  // Onde o áudio deve parar: o fim do trecho, ou o limite da sessão.
  watchEnd(): number | null {
    return this.clip?.endMs ?? this.session?.limitMs ?? null;
  }
}
