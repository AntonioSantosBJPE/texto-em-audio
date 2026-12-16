import type { PlayableAudio } from '@/domain/audio';
import type { PlaylistInfo } from './player-playlist';
import type { PlayerStore } from './player-store';

export type { PlayableAudio };

// `failed`: não tocou e dá para tentar de novo. `missing`: o áudio (ou todos os da fila) não existe mais; só `close()` ou
// tocar outra coisa saem daí.
export type PlayerStatus = 'empty' | 'loading' | 'playing' | 'paused' | 'failed' | 'missing';

// O que a tela precisa saber de quem toca. Nunca leva a URL assinada.
export type NowPlaying = Omit<PlayableAudio, 'url' | 'expiresAt'>;

// Troca de referência só quando algo muda; a posição não está aqui (ver `getPositionMs`).
export type PlayerState = {
  status: PlayerStatus;
  // Qual variante está na vez, mesmo antes de a consulta responder ou depois de falhar sem título.
  variantId: string | null;
  current: NowPlaying | null;
  queue: readonly string[];
  index: number;
  // Tocou até o fim da fila: continua carregado, pausado.
  ended: boolean;
  // Sessão de marcação ligada (a tela esconde o mini-player) e "ouvir trecho" tocando.
  session: boolean;
  clip: boolean;
  // Velocidade aplicada ao elemento: 1 fora da sessão de marcação.
  rate: number;
  // A fila é uma playlist (tela Ouvir) e quantos áudios dela sumiram e foram pulados (só sobe; zera ao tocar uma fila).
  playlist: PlaylistInfo | null;
  skipped: number;
};

export const EMPTY_PLAYER_STATE: PlayerState = {
  status: 'empty',
  variantId: null,
  current: null,
  queue: [],
  index: -1,
  ended: false,
  session: false,
  clip: false,
  rate: 1,
  playlist: null,
  skipped: 0,
};

// Busca as URLs assinadas das variantes pedidas; as que não existem mais não voltam. Vem de fora: o motor não conhece o
// servidor nem as telas.
export type FetchPlayable = (variantIds: string[]) => Promise<PlayableAudio[]>;

// O pedaço do HTMLAudioElement de que o motor depende (os testes põem um falso fiel ao navegador).
export interface AudioElementLike {
  src: string;
  currentTime: number;
  playbackRate: number;
  // Trocar `src` devolve `playbackRate` a este valor.
  defaultPlaybackRate: number;
  preservesPitch: boolean;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly error: { code: number } | null;
  preload: string;
  play(): Promise<void> | undefined;
  pause(): void;
  load(): void;
  removeAttribute(name: string): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

export type PlayerDeps = {
  element: AudioElementLike;
  fetchPlayable: FetchPlayable;
  store: PlayerStore;
  now: () => number;
  raf: (callback: () => void) => unknown;
  cancelRaf: (handle: unknown) => void;
  timers: {
    setInterval: (callback: () => void, ms: number) => unknown;
    clearInterval: (handle: unknown) => void;
    // Parada de trecho com a página escondida (sem quadros).
    setTimeout: (callback: () => void, ms: number) => unknown;
    clearTimeout: (handle: unknown) => void;
  };
  // Página visível ou não: o laço de quadros só roda visível.
  visibility: { isVisible: () => boolean; subscribe: (callback: () => void) => () => void };
};

// Um trecho do áudio que de fato tocou, medido pelo elemento (não pelo laço de quadros, que para com a aba escondida).
export type PlayedEvent = {
  variantId: string;
  textId: string;
  span: { startMs: number; endMs: number };
  durationMs: number;
};

// O áudio da playlist terminou por si (não foi pulado nem trocado): é o "chegou ao fim" da regra dos 80%.
export type TrackEndedEvent = { variantId: string; textId: string; durationMs: number };

// Maior avanço entre dois `timeupdate` que ainda vale como "tocou": mais que isto é salto (pulo, carga), não som.
export const PLAYED_MAX_STEP_MS = 2500;

export const SKIP_MS = 5000;
// "Anterior" com mais que isto tocado volta ao começo em vez de ir ao áudio anterior.
export const PREVIOUS_RESTARTS_AFTER_MS = 3000;
export const SAVE_EVERY_MS = 5000;
// URL com menos que isto de validade já não é reaproveitada.
export const URL_MIN_VALIDITY_MS = 5 * 60 * 1000;
// Menor espera do temporizador de parada, para não girar sem parar quando falta quase nada e o áudio não anda.
export const WATCH_MIN_MS = 5;
// Mesma espera quando o áudio não andou desde a última (travado): confere de tempos em tempos, sem girar.
export const WATCH_STALLED_MS = 50;
export const MARK_MIN_RATE = 0.5;
export const MARK_MAX_RATE = 2;
