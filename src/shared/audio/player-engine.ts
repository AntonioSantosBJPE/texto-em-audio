import { canGoNext } from '@/domain/playlist';
import { clampRate, PlaybackMode, type PriorAudio } from './player-mode';
import type { PlaylistInit } from './player-playlist';
import {
  type AudioElementLike,
  EMPTY_PLAYER_STATE,
  type NowPlaying,
  PLAYED_MAX_STEP_MS,
  type PlayableAudio,
  type PlayedEvent,
  type PlayerDeps,
  type PlayerState,
  type PlayerStatus,
  PREVIOUS_RESTARTS_AFTER_MS,
  SAVE_EVERY_MS,
  SKIP_MS,
  type TrackEndedEvent,
  URL_MIN_VALIDITY_MS,
} from './player-types';
import { PlaybackWatch } from './player-watch';

type Listener = () => void;

const toNowPlaying = ({ url: _url, expiresAt: _expiresAt, ...rest }: PlayableAudio): NowPlaying => rest;

// O único tocador do app (arquitetura §3 e §4): um elemento de áudio e a máquina de estados em volta dele. Fora da árvore
// do React; as telas leem por `subscribe`/`getSnapshot`. Criado só no navegador (ver `player.ts`).
export class PlayerEngine {
  private readonly element: AudioElementLike;
  private readonly deps: PlayerDeps;
  private readonly handlers: [string, Listener][];
  private readonly listeners = new Set<Listener>();
  private readonly positionListeners = new Set<Listener>();
  private readonly timelineListeners = new Set<Listener>();
  private readonly playedListeners = new Set<(event: PlayedEvent) => void>();
  private readonly trackEndedListeners = new Set<(event: TrackEndedEvent) => void>();
  // Onde o último `timeupdate` viu o áudio tocando; `null` parado, pulando ou sem fonte.
  private playedFromMs: number | null = null;
  private readonly cache = new Map<string, PlayableAudio>();
  private readonly inflight = new Map<string, Promise<PlayableAudio | null>>();
  // Sobe quando o áudio de uma variante muda ou some: resposta que já estava a caminho deixa de valer para o cache.
  private readonly versions = new Map<string, number>();
  private readonly unsubscribeVisibility: () => void;

  private state: PlayerState = EMPTY_PLAYER_STATE;
  private status: PlayerStatus = 'empty';
  private queue: readonly string[] = [];
  private index = -1;
  private item: PlayableAudio | null = null;
  private now: NowPlaying | null = null;
  private ended = false;
  // A pessoa quer ouvir: o que vale depois de uma espera (carregar, renovar a URL).
  private wantsPlay = false;
  // Cada pedido novo (tocar, trocar, fechar, trocar de usuário) invalida as respostas dos anteriores.
  private generation = 0;
  // Cada atribuição de `src` é uma tentativa: erro de uma tentativa velha não derruba a nova.
  private attempt = 0;
  // Muda ao trocar de usuário: o cache de URLs e as consultas em voo são do usuário anterior.
  private epoch = 0;
  private failedAttempt = -1;
  private renewedOnce = false;
  private metadataReady = false;
  private pendingSeekMs: number | null = null;
  private resumeAtMs = 0;
  private userId: string | null = null;
  private rafHandle: unknown = null;
  private saveHandle: unknown = null;
  private readonly mode = new PlaybackMode();
  private readonly watch: PlaybackWatch;
  // `endClip` pausa o elemento e o `pause` que isso dispara não é de fora.
  private endingClip = false;

  constructor(deps: PlayerDeps) {
    this.deps = deps;
    this.element = deps.element;
    this.element.preload = 'metadata';
    this.watch = new PlaybackWatch(deps.timers, {
      target: () => {
        const end = this.mode.watchEnd();
        if (end === null || !this.wantsPlay || this.item === null || this.status === 'failed') return null;
        return { endMs: end, positionMs: this.getPositionMs(), rate: this.mode.rate() };
      },
      reached: () => this.onWatchReached(),
    });
    this.handlers = [
      [
        'playing',
        () => {
          this.playedFromMs = this.elementMs();
          this.onPlaying();
        },
      ],
      ['waiting', () => this.onWaiting()],
      [
        'pause',
        () => {
          this.recordPlayed();
          this.playedFromMs = null;
          this.onPause();
        },
      ],
      [
        'ended',
        () => {
          // O navegador enfileira o evento: um pulo feito antes de ele chegar já tirou o áudio do fim.
          if (!this.element.ended) return;
          // O último pedaço entra na conta antes de a tela saber que acabou.
          this.recordPlayed(this.item?.durationMs);
          this.playedFromMs = null;
          this.onEnded();
        },
      ],
      ['timeupdate', () => this.recordPlayed()],
      ['seeking', () => (this.playedFromMs = this.playedFromMs === null ? null : this.elementMs())],
      ['error', () => this.onError()],
      ['loadedmetadata', () => this.onLoadedMetadata()],
    ];
    for (const [type, handler] of this.handlers) this.element.addEventListener(type, handler);
    this.unsubscribeVisibility = deps.visibility.subscribe(() => {
      // Marcando, esconder a página (ou bloquear a tela) pausa: o dedo não está mais ali para marcar.
      if (this.mode.session?.pauseWhenHidden && !deps.visibility.isVisible() && this.wantsPlay) this.pause();
      this.syncLoop();
    });
  }

  // Leitura (useSyncExternalStore) ---------------------------------------------------------------------------------

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): PlayerState => this.state;

  // A posição não está no estado: muda a cada quadro e não deve redesenhar quem só lê o estado.
  subscribePosition = (listener: Listener): (() => void) => {
    this.positionListeners.add(listener);
    return () => this.positionListeners.delete(listener);
  };

  // Só mudanças discretas da linha do tempo (tocar, pausar, pular, trocar): para a Media Session.
  subscribeTimeline = (listener: Listener): (() => void) => {
    this.timelineListeners.add(listener);
    return () => this.timelineListeners.delete(listener);
  };

  getPositionMs = (): number => {
    if (this.item === null || this.status === 'failed') return this.resumeAtMs;
    return this.pendingSeekMs ?? Math.round(this.element.currentTime * 1000);
  };

  getRate = (): number => this.currentRate();

  // O que tocou, trecho a trecho, para quem conta escutas. Vem dos eventos do elemento: continua com a aba escondida.
  subscribePlayed = (listener: (event: PlayedEvent) => void): (() => void) => {
    this.playedListeners.add(listener);
    return () => this.playedListeners.delete(listener);
  };

  // O áudio da playlist acabou por si, antes de a fila andar. Pular, trocar e fechar não avisam.
  subscribeTrackEnded = (listener: (event: TrackEndedEvent) => void): (() => void) => {
    this.trackEndedListeners.add(listener);
    return () => this.trackEndedListeners.delete(listener);
  };

  private elementMs(): number {
    return Math.round(this.element.currentTime * 1000);
  }

  // Soma o que tocou desde a última leitura. Avanço fora de 0..2,5 s é salto (pulo, carga) e só muda o ponto de partida.
  private recordPlayed(untilMs?: number): void {
    const from = this.playedFromMs;
    const item = this.item;
    if (from === null || item === null) return;
    const to = untilMs ?? this.elementMs();
    this.playedFromMs = to;
    const step = to - from;
    if (step <= 0 || step > PLAYED_MAX_STEP_MS) return;
    for (const listener of [...this.playedListeners]) {
      listener({
        variantId: item.variantId,
        textId: item.textId,
        span: { startMs: from, endMs: to },
        durationMs: item.durationMs,
      });
    }
  }

  // Comandos ---------------------------------------------------------------------------------------------------------

  // Busca a URL antes do toque: com ela em mãos, `play` chama `element.play()` sem esperar nada (o Safari recusa tocar
  // depois de uma espera). Erro aqui é ignorado; o toque tenta de novo.
  prepare(variantId: string): void {
    if (this.validCached(variantId)) return;
    this.getItem(variantId, false).catch(() => undefined);
  }

  // URL nova a cada pedido (a marcação sugerida baixa o arquivo); `null` se o áudio não existe mais.
  freshAudio(variantId: string): Promise<PlayableAudio | null> {
    return this.getItem(variantId, true);
  }

  // Toca a fila a partir de `startIndex`. Com `playlist` a fila é uma playlist (repete no fim, velocidade própria); sem ela,
  // qualquer playlist anterior deixa de valer.
  play(variantIds: readonly string[], startIndex = 0, options: { playlist?: PlaylistInit } = {}): void {
    const id = variantIds[startIndex];
    if (id === undefined) return;
    this.cancelClip();
    this.endSession();
    this.mode.holdSave = false;
    this.mode.playlist.init = options.playlist
      ? { ...options.playlist, baseOrder: [...options.playlist.baseOrder] }
      : null;
    this.mode.playlist.skipped = 0;
    if (this.item?.variantId === id && this.status !== 'failed') {
      this.queue = [...variantIds];
      this.index = startIndex;
      this.applyRate();
      this.commit();
      this.resume();
      return;
    }
    this.queue = [...variantIds];
    this.index = startIndex;
    this.loadAt(startIndex, 1, true, 0, false, () => this.settleMissing(id, null));
  }

  // Repetir ligado ou desligado com a playlist tocando. Nada recarrega.
  setRepeat(on: boolean): void {
    const init = this.mode.playlist.init;
    if (init === null || init.repeat === on) return;
    this.mode.playlist.init = { ...init, repeat: on };
    this.commit();
    this.persist();
  }

  // Troca a ordem ou o conjunto da fila da playlist sem tocar de novo: `next` precisa conter o áudio da vez, senão é ignorada.
  // Com o áudio ainda carregando, a carga recomeça no lugar certo da fila nova.
  setQueue(next: readonly string[], options: { shuffled?: boolean; origin?: string } = {}): void {
    const init = this.mode.playlist.init;
    const current = this.queue[this.index];
    if (init === null || current === undefined || this.status === 'empty' || this.status === 'missing') return;
    const at = next.indexOf(current);
    if (at < 0) return;
    if (options.shuffled !== undefined)
      this.mode.playlist.init = { ...init, shuffled: options.shuffled, origin: options.origin ?? init.origin };
    this.queue = [...next];
    this.index = at;
    if (this.item === null && this.status === 'loading') {
      this.loadAt(at, 1, this.wantsPlay, this.resumeAtMs, false, () => this.settleMissing(current, this.now));
      return;
    }
    this.commit();
    this.persist();
    const upcoming = this.queue[at + 1];
    if (upcoming !== undefined) this.prepare(upcoming);
  }

  resume(): void {
    if (this.status === 'empty' || this.status === 'missing') return;
    // Entre o áudio acabar e o `ended` chegar, o motor ainda diz "tocando" com o elemento parado: um pulo precisa do `play()`.
    if (this.status === 'playing' && !this.element.paused) return;
    if (this.status === 'failed') {
      this.retry();
      return;
    }
    if (this.status === 'loading' && this.wantsPlay) return;
    this.mode.holdSave = false;
    if (this.item === null) {
      const id = this.queue[this.index] ?? '';
      const known = this.now;
      this.loadAt(this.index, 1, true, this.resumeAtMs, false, () => this.settleMissing(id, known));
      return;
    }
    this.wantsPlay = true;
    if (this.ended) {
      this.ended = false;
      this.writePosition(0);
    }
    this.setStatus('loading');
    this.invokePlay();
    this.watch.arm();
    this.notifyTimeline();
  }

  pause(): void {
    if (this.status === 'empty' || this.status === 'missing') return;
    if (this.mode.clip !== null) {
      this.endClip();
      return;
    }
    this.watch.clear();
    this.wantsPlay = false;
    if (this.item === null) {
      // Ainda esperando a URL: o pedido deixa de valer.
      this.generation++;
      this.setStatus('paused');
      return;
    }
    this.element.pause();
    this.setStatus('paused');
    this.persist();
    this.notifyTimeline();
  }

  toggle(): void {
    if (this.status === 'playing' || (this.status === 'loading' && this.wantsPlay)) this.pause();
    else this.resume();
  }

  seekTo(ms: number): void {
    if (this.item === null || this.status === 'failed') return;
    const target = Math.min(Math.max(ms, 0), this.item.durationMs);
    this.cancelClip();
    this.mode.holdSave = false;
    if (this.ended && target < this.item.durationMs) this.ended = false;
    this.writePosition(target);
    this.commit();
    this.persist();
    this.watch.arm();
    this.notifyPosition();
    this.notifyTimeline();
  }

  skipBy(deltaMs: number): void {
    this.seekTo(this.getPositionMs() + deltaMs);
  }

  skipForward(): void {
    this.skipBy(SKIP_MS);
  }

  skipBack(): void {
    this.skipBy(-SKIP_MS);
  }

  // Próximo da fila; os que não existem mais são pulados. Sem próximo, não faz nada. Vale também sem a URL (carregando
  // ou falha).
  next(): void {
    if (this.status === 'empty' || this.status === 'missing') return;
    if (!canGoNext({ index: this.index, queue: this.queue, playlist: this.playlistInfo() })) return;
    const previous = this.item;
    const id = this.queue[this.index] ?? '';
    const known = this.now;
    const autoplay = this.wantsPlay;
    const startMs = this.getPositionMs();
    this.cancelClip();
    // Na última com "repetir", a próxima é a primeira.
    const target = this.index + 1 < this.queue.length ? this.index + 1 : 0;
    this.loadAt(target, 1, true, 0, false, () => {
      if (previous !== null) this.settleAtEnd(previous, this.now, false);
      else this.reloadById(id, known, autoplay, startMs);
    });
  }

  // Depois de 3 s tocados, volta ao começo; antes, vai ao áudio anterior (e no primeiro, ao começo).
  previous(): void {
    if (this.status === 'empty' || this.status === 'missing') return;
    const previous = this.item;
    const id = this.queue[this.index] ?? '';
    const now = this.now;
    if (this.getPositionMs() >= PREVIOUS_RESTARTS_AFTER_MS || this.index === 0) {
      // Sem fonte que toque, voltar ao começo é buscar de novo: `seekTo` não age e a carga pendente guarda o ponto antigo.
      if (previous === null || this.status === 'failed') {
        const autoplay = this.wantsPlay || this.status === 'failed';
        this.cancelClip();
        this.loadAt(this.index, 1, autoplay, 0, true, () => this.settleMissing(id, now));
        return;
      }
      this.seekTo(0);
      return;
    }
    this.cancelClip();
    this.loadAt(this.index - 1, -1, true, 0, false, () => {
      // Todos os anteriores sumiram: o atual passa a ser o primeiro.
      if (previous === null) {
        this.reloadById(id, now, true, 0);
        return;
      }
      this.item = previous;
      this.now = now;
      this.index = 0;
      this.setStatus('paused');
      this.seekTo(0);
      this.resume();
    });
  }

  // Volta ao áudio que estava sem URL, na posição que sobrou dele na fila.
  private reloadById(id: string, known: NowPlaying | null, autoplay: boolean, startMs: number): void {
    const at = this.queue.indexOf(id);
    if (at < 0) {
      this.settleMissing(id, known);
      return;
    }
    this.loadAt(at, 1, autoplay, startMs, false, () => this.settleMissing(id, known));
  }

  // "Tentar de novo": busca uma URL nova e volta ao mesmo ponto. Uma falha depois dele é definitiva.
  retry(): void {
    if (this.status !== 'failed') return;
    const id = this.queue[this.index] ?? '';
    const known = this.now;
    // Trecho que falhou recomeça no início do trecho, não onde a rede caiu.
    if (this.mode.clip !== null) this.resumeAtMs = this.mode.clip.startMs;
    this.loadAt(this.index, 1, true, this.resumeAtMs, true, () => this.settleMissing(id, known));
    this.renewedOnce = true;
  }

  // O "x": para e fecha.
  close(): void {
    this.closeInternal();
    this.deps.store.clear();
  }

  // O aparelho guarda a fila e o ponto ao pausar, pular, trocar e a cada 5 s; isto grava na hora (ao sair da página).
  flush(): void {
    this.persist();
  }

  // O áudio dessas variantes mudou ou foi apagado (trocar o áudio, apagar a variante, apagar o texto): esquece o que há em
  // cache e o que já estava a caminho. Se a que toca é uma delas, para e fecha.
  forget(variantIds: readonly string[]): void {
    for (const id of variantIds) this.invalidate(id);
    const current = this.queue[this.index];
    if (this.status !== 'empty' && current !== undefined && variantIds.includes(current)) this.close();
  }

  // O texto foi apagado: o servidor leva todas as variantes e os áudios dele. Quem sabe de que texto é cada URL guardada é
  // o próprio cache; a fila só tem IDs de variante, então só o que está tocando (ou carregado) pode ser reconhecido.
  // Carregando ou falho antes de saber o título, o texto do atual é desconhecido: pergunta ao servidor, e some ou é de
  // outro texto.
  forgetText(textId: string): void {
    for (const [id, cached] of [...this.cache]) if (cached.textId === textId) this.invalidate(id);
    if (this.status === 'empty') return;
    if (this.now?.textId === textId) {
      this.close();
      return;
    }
    const id = this.queue[this.index];
    if (this.now !== null || id === undefined || (this.status !== 'loading' && this.status !== 'failed')) return;
    this.getItem(id, true).then(
      (item) => {
        if (this.status === 'empty' || this.queue[this.index] !== id) return;
        if (item === null || item.textId === textId) this.close();
      },
      () => undefined,
    );
  }

  // Título ou nome da variante mudaram: esquece o cache e, se a que toca é uma delas, busca de novo só para atualizar o
  // que a tela mostra, sem mexer na reprodução. Falha da busca é ignorada.
  refresh(variantIds: readonly string[]): void {
    for (const id of variantIds) this.invalidate(id);
    const id = this.queue[this.index];
    const playing = this.item;
    if (id === undefined || playing === null || !variantIds.includes(id)) return;
    this.getItem(id, true).then(
      (fresh) => {
        const current = this.item;
        if (fresh === null || current === null || current.variantId !== id) return;
        if (current.title === fresh.title && current.variantLabel === fresh.variantLabel) return;
        this.item = { ...current, title: fresh.title, variantLabel: fresh.variantLabel };
        this.now = toNowPlaying(this.item);
        this.commit();
      },
      () => undefined,
    );
  }

  private invalidate(id: string): void {
    this.cache.delete(id);
    this.inflight.delete(id);
    this.versions.set(id, (this.versions.get(id) ?? 0) + 1);
  }

  // Sessão -----------------------------------------------------------------------------------------------------------

  // Diz quem está na sessão. Outra conta que não a anterior para o áudio e apaga o guardado; com o player vazio, volta
  // pausado ao ponto que o aparelho guardou para este usuário.
  signIn(userId: string): void {
    if (this.userId !== null && this.userId !== userId) this.signOut();
    this.userId = userId;
    if (this.status === 'empty') this.restore(userId);
  }

  // Sair da conta: para, fecha, apaga o guardado e esquece as URLs.
  signOut(): void {
    this.closeInternal();
    this.deps.store.clear();
    this.forgetUrls();
    this.userId = null;
  }

  // Sessão vencida: para e fecha, mas o guardado fica para o mesmo usuário voltar ao ponto.
  sessionExpired(): void {
    this.persist();
    this.closeInternal();
    this.forgetUrls();
  }

  private restore(userId: string): void {
    const saved = this.deps.store.load(userId);
    if (saved === null) return;
    this.queue = saved.variantIds;
    this.index = saved.index;
    this.mode.playlist.init = saved.playlist ?? null;
    this.loadAt(saved.index, 1, false, saved.positionMs, false, () => {
      this.closeInternal();
      this.deps.store.clear();
    });
  }

  // Marcando ou ouvindo um trecho, nada é gravado: o ponto do aparelho continua o de antes.
  private persist(): void {
    if (!this.mode.canSave()) return;
    if (this.userId === null || this.status === 'empty' || this.status === 'missing' || this.index < 0) return;
    this.deps.store.save({
      userId: this.userId,
      variantIds: [...this.queue],
      index: this.index,
      positionMs: this.ended ? 0 : this.getPositionMs(),
      ...(this.mode.playlist.init ? { playlist: this.mode.playlist.init } : {}),
    });
  }

  // Remove os ouvintes do elemento (testes e hot reload).
  dispose(): void {
    this.closeInternal();
    for (const [type, handler] of this.handlers) this.element.removeEventListener(type, handler);
    this.unsubscribeVisibility();
  }

  // URLs -------------------------------------------------------------------------------------------------------------

  private validCached(id: string): PlayableAudio | null {
    const cached = this.cache.get(id);
    if (!cached) return null;
    return Date.parse(cached.expiresAt) - this.deps.now() > URL_MIN_VALIDITY_MS ? cached : null;
  }

  private getItem(id: string, fresh: boolean): Promise<PlayableAudio | null> {
    if (!fresh) {
      const cached = this.validCached(id);
      if (cached) return Promise.resolve(cached);
    }
    const shared = fresh ? undefined : this.inflight.get(id);
    if (shared) return shared;
    const request = this.fetchAndCache([id]).then((found) => found.get(id) ?? null);
    if (!fresh) {
      this.inflight.set(id, request);
      // Só tira a própria entrada: uma consulta mais nova do mesmo áudio (outro usuário) pode já ter ocupado o lugar.
      const forget = () => {
        if (this.inflight.get(id) === request) this.inflight.delete(id);
      };
      request.then(forget, forget);
    }
    return request;
  }

  // Uma consulta; só entra no cache o que ainda vale: nem de outro usuário (ou de antes de sair da conta), nem de um áudio
  // que mudou ou foi apagado enquanto a resposta vinha.
  private fetchAndCache(ids: string[]): Promise<Map<string, PlayableAudio>> {
    const epoch = this.epoch;
    const versions = new Map(ids.map((id) => [id, this.versions.get(id) ?? 0]));
    return this.deps.fetchPlayable(ids).then((items) => {
      const found = new Map<string, PlayableAudio>();
      for (const item of items) {
        if (!versions.has(item.variantId)) continue;
        found.set(item.variantId, item);
        if (epoch === this.epoch && versions.get(item.variantId) === (this.versions.get(item.variantId) ?? 0)) {
          this.cache.set(item.variantId, item);
        }
      }
      return found;
    });
  }

  private forgetUrls(): void {
    this.epoch++;
    this.cache.clear();
    this.inflight.clear();
  }

  // Carregamento -----------------------------------------------------------------------------------------------------

  // Põe `queue[index]` no elemento. Com a URL em mãos é síncrono (o gesto do toque ainda vale); senão espera a consulta,
  // e só o último pedido vale. Um áudio que não existe mais sai da fila e a busca segue em `step` (1 adiante, -1 atrás);
  // sem nenhum que sirva, `onNone`.
  private loadAt(
    index: number,
    step: 1 | -1,
    autoplay: boolean,
    startMs: number,
    fresh: boolean,
    onNone: () => void,
  ): void {
    const generation = ++this.generation;
    this.mode.holdSave = false;
    this.wantsPlay = autoplay;
    this.ended = false;
    this.renewedOnce = false;
    // O ponto guardado é do primeiro áudio; se ele sumiu, o próximo começa do início.
    let start = startMs;
    const tryAt = (position: number, useFresh: boolean) => {
      const id = this.queue[position];
      if (id === undefined) {
        onNone();
        return;
      }
      const cached = useFresh ? null : this.validCached(id);
      if (cached) {
        this.index = position;
        this.attach(cached, start, autoplay);
        return;
      }
      this.index = position;
      this.item = null;
      this.now = null;
      this.resumeAtMs = start;
      this.setStatus('loading');
      this.element.pause();
      this.getItem(id, useFresh).then(
        (item) => {
          if (generation !== this.generation) return;
          if (item) {
            this.attach(item, start, autoplay);
            return;
          }
          // Este não existe mais. Em vez de perguntar um a um, consulta o resto da fila numa vez só e tira os que sumiram.
          start = 0;
          const rest = step === 1 ? this.queue.slice(position + 1) : this.queue.slice(0, position);
          const toAsk = [...new Set(rest.filter((other) => this.validCached(other) === null))];
          const asked =
            toAsk.length === 0 ? Promise.resolve(new Map<string, PlayableAudio>()) : this.fetchAndCache(toAsk);
          asked.then(
            (present) => {
              if (generation !== this.generation) return;
              const inRest = (at: number) => (step === 1 ? at > position : at < position);
              const gone = (id: string) => this.validCached(id) === null && !present.has(id);
              const keptBefore = this.queue.filter((id, at) => at < position && !(inRest(at) && gone(id))).length;
              const before = this.queue.length;
              this.queue = this.queue.filter((id, at) => at !== position && !(inRest(at) && gone(id)));
              this.mode.playlist.countSkipped(before - this.queue.length);
              tryAt(step === 1 ? position : keptBefore - 1, false);
            },
            () => {
              if (generation !== this.generation) return;
              this.fail(start);
            },
          );
        },
        () => {
          if (generation !== this.generation) return;
          this.fail(start);
        },
      );
    };
    tryAt(index, fresh);
  }

  // Acabou a fila (ou o que sobrou dela): fica no último áudio, pausado.
  private settleAtEnd(item: PlayableAudio, now: NowPlaying | null, ended: boolean): void {
    this.item = item;
    this.now = now;
    this.index = this.queue.length - 1;
    this.ended = ended;
    this.wantsPlay = false;
    this.setStatus('paused');
    this.persist();
    this.notifyPosition();
    this.notifyTimeline();
  }

  // O áudio (ou todos os da fila) não existe mais: guarda o título que já se conhecia, solta o elemento e some do aparelho.
  private settleMissing(variantId: string, known: NowPlaying | null): void {
    // Com trecho ou sessão (ou o ponto de outro áudio preservado), o guardado não é deste áudio: não se apaga.
    const keepSaved = !this.mode.canSave();
    this.generation++;
    this.attempt++;
    this.mode.clip = null;
    this.watch.clear();
    this.queue = [variantId];
    this.index = 0;
    this.mode.playlist.init = null;
    this.item = null;
    this.now = known;
    this.ended = false;
    this.wantsPlay = false;
    this.pendingSeekMs = null;
    this.resumeAtMs = 0;
    this.metadataReady = false;
    this.setStatus('missing');
    this.releaseElement();
    // `load()` devolve a velocidade ao padrão do elemento; o estado e o elemento não podem divergir.
    this.applyRate();
    if (!keepSaved) this.deps.store.clear();
    this.notifyPosition();
    this.notifyTimeline();
  }

  private releaseElement(): void {
    this.element.pause();
    this.element.removeAttribute('src');
    this.element.load();
  }

  private attach(item: PlayableAudio, startMs: number, autoplay: boolean): void {
    this.attempt++;
    this.item = item;
    this.now = toNowPlaying(item);
    this.cache.set(item.variantId, item);
    this.metadataReady = false;
    this.playedFromMs = null;
    this.pendingSeekMs = startMs > 0 ? startMs : null;
    this.resumeAtMs = 0;
    this.ended = false;
    this.wantsPlay = autoplay;
    this.element.src = item.url;
    this.applyRate();
    if (autoplay) {
      this.setStatus('loading');
      this.invokePlay();
      this.watch.arm();
    } else {
      this.setStatus('paused');
    }
    this.persist();
    this.notifyPosition();
    this.notifyTimeline();
    // A URL da próxima já em mãos, para a passagem não esperar a rede.
    const nextId = this.queue[this.index + 1];
    if (nextId !== undefined) this.prepare(nextId);
  }

  private invokePlay(): void {
    const attempt = this.attempt;
    try {
      this.element.play()?.then(undefined, (error: unknown) => this.onPlayRejected(error, attempt));
    } catch (error) {
      this.onPlayRejected(error, attempt);
    }
  }

  private onPlayRejected(error: unknown, attempt: number): void {
    if (attempt !== this.attempt || this.status === 'empty') return;
    const name = (error as { name?: string } | null)?.name;
    // Pausar ou trocar a fonte interrompe o `play()` pendente: não é falha.
    if (name === 'AbortError') return;
    // O navegador recusou tocar (gesto, política de autoplay): fica pausado, sem mensagem de erro.
    if (name === 'NotAllowedError') {
      this.wantsPlay = false;
      this.setStatus('paused');
      return;
    }
    this.handleFailure(attempt);
  }

  // Falha e renovação ------------------------------------------------------------------------------------------------

  private handleFailure(attempt: number): void {
    if (
      attempt !== this.attempt ||
      this.failedAttempt === attempt ||
      this.status === 'empty' ||
      this.status === 'missing'
    ) {
      return;
    }
    this.failedAttempt = attempt;
    const position = this.getPositionMs();
    const id = this.queue[this.index];
    if (this.renewedOnce || this.item === null || id === undefined) {
      this.fail(position);
      return;
    }
    // URL vencida ou recusada: uma renovação, do mesmo ponto.
    this.renewedOnce = true;
    const generation = this.generation;
    // Na espera a fonte não serve mais: o que a pessoa buscar fica guardado, e a resposta vale pelo estado da hora dela.
    this.pendingSeekMs = position;
    this.metadataReady = false;
    this.playedFromMs = null;
    this.setStatus(this.wantsPlay ? 'loading' : 'paused');
    this.getItem(id, true).then(
      (item) => {
        if (generation !== this.generation || attempt !== this.attempt) return;
        if (item) {
          this.attach(item, this.pendingSeekMs ?? position, this.wantsPlay);
          return;
        }
        // O áudio foi apagado: segue para o próximo da fila; sem próximo, não existe mais.
        const known = this.now;
        this.queue = this.queue.filter((_, at) => at !== this.index);
        this.mode.playlist.countSkipped(1);
        this.loadAt(this.index, 1, this.wantsPlay, 0, false, () => this.settleMissing(id, known));
      },
      () => {
        if (generation !== this.generation || attempt !== this.attempt) return;
        this.fail(this.pendingSeekMs ?? position);
      },
    );
  }

  private fail(positionMs: number): void {
    this.resumeAtMs = positionMs;
    this.wantsPlay = false;
    this.watch.clear();
    this.setStatus('failed');
    this.element.pause();
    this.persist();
    this.notifyPosition();
    this.notifyTimeline();
  }

  // Elemento ---------------------------------------------------------------------------------------------------------

  private onPlaying(): void {
    if (this.status === 'empty' || this.item === null) return;
    this.renewedOnce = false;
    this.ended = false;
    this.setStatus('playing');
    this.watch.arm();
    this.notifyTimeline();
  }

  private onWaiting(): void {
    if (this.status === 'playing') this.setStatus('loading');
  }

  // Pausa vinda de fora (fone, ligação, sistema). Ao acabar, o navegador também dispara `pause`, antes do `ended`.
  private onPause(): void {
    // O `pause` chega depois no navegador: com o elemento já tocando de novo, era do próprio motor.
    if (this.endingClip || !this.element.paused || this.item === null || this.element.ended) return;
    if (this.status !== 'playing' && !(this.status === 'loading' && this.wantsPlay)) return;
    if (this.mode.clip !== null) {
      this.endClip();
      return;
    }
    this.watch.clear();
    this.wantsPlay = false;
    this.setStatus('paused');
    this.persist();
    this.notifyTimeline();
  }

  private onEnded(): void {
    const finished = this.item;
    if (this.status === 'empty' || finished === null) return;
    // O trecho que vai até o fim do áudio termina aqui, antes de a fila andar.
    if (this.mode.clip !== null) {
      this.completeClip();
      return;
    }
    this.watch.clear();
    const now = this.now;
    if (this.mode.playlist.active && this.mode.session === null) {
      const event = { variantId: finished.variantId, textId: finished.textId, durationMs: finished.durationMs };
      for (const listener of [...this.trackEndedListeners]) listener(event);
    }
    // Segue para o próximo que exista; no fim da fila, volta à primeira se a playlist repete, senão para.
    if (this.index + 1 < this.queue.length) {
      this.loadAt(this.index + 1, 1, true, 0, false, () => this.settleAtEnd(finished, now, true));
    } else if (this.mode.playlist.repeat) {
      this.loadAt(0, 1, true, 0, false, () => this.settleAtEnd(finished, now, true));
    } else {
      this.settleAtEnd(finished, now, true);
      this.reachSessionLimit(finished.durationMs);
    }
  }

  private onError(): void {
    this.handleFailure(this.attempt);
  }

  private onLoadedMetadata(): void {
    this.metadataReady = true;
    if (this.pendingSeekMs !== null) {
      this.element.currentTime = this.pendingSeekMs / 1000;
      this.pendingSeekMs = null;
    }
    this.notifyPosition();
  }

  private writePosition(ms: number): void {
    // Pular não é tocar: o próximo trecho parte do ponto novo.
    if (this.playedFromMs !== null) this.playedFromMs = ms;
    if (this.metadataReady) {
      this.element.currentTime = ms / 1000;
      this.pendingSeekMs = null;
    } else {
      this.pendingSeekMs = ms;
    }
  }

  private closeInternal(): void {
    this.mode.clip = null;
    this.mode.session = null;
    this.mode.playlist.init = null;
    this.watch.clear();
    this.generation++;
    this.attempt++;
    this.queue = [];
    this.index = -1;
    this.item = null;
    this.now = null;
    this.ended = false;
    this.wantsPlay = false;
    this.renewedOnce = false;
    this.pendingSeekMs = null;
    this.resumeAtMs = 0;
    this.metadataReady = false;
    this.playedFromMs = null;
    // O estado vai a "vazio" antes de soltar o elemento: qualquer evento tardio dele (erro, pausa) é ignorado.
    this.setStatus('empty');
    this.releaseElement();
    this.applyRate();
    this.notifyPosition();
    this.notifyTimeline();
  }

  // Trecho e sessão de marcação ---------------------------------------------------------------------------------------

  // "Ouvir trecho": toca de `startMs` a `endMs` e para. Se o áudio já estava carregado, volta pausado ao ponto de antes;
  // senão ele substitui o que tocava, como `play`. Um trecho novo durante outro mantém o ponto de volta original. Dentro da
  // sessão toca na velocidade dela; fora, a 1×. Só o áudio da sessão vale dentro dela.
  playClip(variantId: string, startMs: number, endMs: number, options: { onReached?: () => void } = {}): void {
    if (!(endMs > startMs) || startMs < 0) return;
    if (this.mode.session !== null && this.queue[this.index] !== variantId) return;
    const same = this.item?.variantId === variantId && this.status !== 'failed' && this.status !== 'missing';
    const prior = this.mode.clip;
    const inherit = same && prior?.variantId === variantId ? prior : null;
    const returnMs = !same ? null : inherit !== null ? inherit.returnMs : this.getPositionMs();
    const returnEnded = inherit !== null ? inherit.returnEnded : same && this.ended;
    this.watch.clear();
    // O trecho é registrado antes de carregar: a carga não pode gravar o ponto do aparelho.
    this.mode.clip = { variantId, startMs, endMs, returnMs, returnEnded, onReached: options.onReached ?? null };
    if (!same) {
      this.queue = [variantId];
      this.index = 0;
      this.mode.playlist.init = null;
      this.loadAt(0, 1, true, startMs, false, () => this.settleMissing(variantId, null));
      return;
    }
    this.ended = false;
    this.writePosition(startMs);
    this.wantsPlay = true;
    if (this.status === 'playing') {
      this.commit();
    } else {
      this.setStatus('loading');
      this.invokePlay();
    }
    this.watch.arm();
    this.notifyPosition();
    this.notifyTimeline();
  }

  // Liga uma sessão: carrega a variante sozinha na fila, pausada no começo, na velocidade pedida. Daqui em diante nada é
  // gravado no aparelho até `closeSession`. As opções são obrigatórias: quem abre diz o que quer.
  // `pauseWhenHidden`: esconder a página pausa o que toca (a marcação); sem ele o áudio segue (o Praticar).
  // `restorePrior`: guarda o áudio de antes e o devolve ao mini-player ao fechar sem ter tocado (o Praticar).
  openSession(variantId: string, options: { rate: number; pauseWhenHidden: boolean; restorePrior: boolean }): void {
    const { rate, pauseWhenHidden, restorePrior } = options;
    if (!Number.isFinite(rate)) return;
    this.cancelClip();
    this.watch.clear();
    const loaded = this.status !== 'empty' && this.status !== 'missing' && this.index >= 0;
    const prior =
      restorePrior && loaded
        ? {
            queue: [...this.queue],
            index: this.index,
            positionMs: this.ended ? 0 : this.getPositionMs(),
            playlist: this.mode.playlist.init,
          }
        : null;
    // A sessão toca uma variante só: a playlist fica guardada em `prior` e desliga enquanto ela dura.
    this.mode.playlist.init = null;
    this.mode.session = {
      rate: clampRate(rate),
      limitMs: null,
      onReached: null,
      pauseWhenHidden,
      prior,
      touched: false,
    };
    this.wantsPlay = false;
    this.queue = [variantId];
    this.index = 0;
    if (this.item?.variantId === variantId && this.status !== 'failed') {
      this.element.pause();
      this.ended = false;
      this.writePosition(0);
      this.applyRate();
      this.setStatus('paused');
      this.commit();
      this.notifyPosition();
      this.notifyTimeline();
      return;
    }
    this.loadAt(0, 1, false, 0, false, () => this.settleMissing(variantId, null));
    this.commit();
  }

  // Desliga: pausa, volta a 1×, fica no começo e só então grava o novo estado.
  closeSession(): void {
    const session = this.mode.session;
    if (session === null) return;
    this.cancelClip();
    this.watch.clear();
    this.mode.holdSave = false;
    this.mode.session = null;
    this.wantsPlay = false;
    this.resumeAtMs = 0;
    const prior = session.prior;
    if (prior !== null && !session.touched) {
      this.restorePrior(prior);
      return;
    }
    // O Praticar tocou por cima de outro áudio: como o trecho do Desvendar, o ponto guardado segue o de antes.
    if (prior !== null && prior.queue[prior.index] !== this.queue[this.index]) this.mode.holdSave = true;
    if (this.item !== null && this.status !== 'failed') {
      this.element.pause();
      this.ended = false;
      this.writePosition(0);
      this.applyRate();
      this.setStatus('paused');
    } else if (this.status === 'loading' || this.status === 'playing') {
      this.generation++;
      this.setStatus('paused');
    } else {
      this.commit();
    }
    this.applyRate();
    this.persist();
    this.notifyPosition();
    this.notifyTimeline();
  }

  // Entrou e saiu sem tocar: o áudio de antes volta ao mini-player, pausado no mesmo ponto (o guardado nunca mudou).
  private restorePrior(prior: PriorAudio): void {
    const id = prior.queue[prior.index] ?? '';
    this.queue = [...prior.queue];
    this.index = prior.index;
    this.mode.playlist.init = prior.playlist;
    if (this.item?.variantId === id && this.status !== 'failed') {
      this.element.pause();
      this.ended = false;
      this.writePosition(prior.positionMs);
      this.applyRate();
      this.setStatus('paused');
    } else {
      this.loadAt(prior.index, 1, false, prior.positionMs, false, () => this.settleMissing(id, null));
    }
    this.applyRate();
    this.notifyPosition();
    this.notifyTimeline();
  }

  // Na sessão: toca a partir de `startMs`. Com `limitMs` o áudio para sozinho ali e `onReached` recebe a posição lida na
  // hora; sem limite, `onReached` avisa quando o áudio acaba. O limite vale até ser alcançado ou trocado por outro
  // `playFrom`, inclusive se pausar e continuar.
  playFrom(startMs: number, options: { limitMs?: number; onReached?: (positionMs: number) => void } = {}): void {
    const session = this.mode.session;
    const id = this.queue[this.index];
    if (session === null || id === undefined || this.status === 'empty') return;
    session.limitMs = options.limitMs ?? null;
    session.onReached = options.onReached ?? null;
    session.touched = true;
    const target = Math.max(0, startMs);
    this.watch.clear();
    if (this.item === null && this.status !== 'failed' && this.status !== 'missing') {
      // A carga anterior ainda não respondeu: a nova a substitui, e vale o ponto mais recente.
      this.loadAt(this.index, 1, true, target, false, () => this.settleMissing(id, this.now));
      return;
    }
    if (this.item === null || this.status === 'failed' || this.status === 'missing') {
      this.resumeAtMs = target;
      this.ended = false;
      this.resume();
      return;
    }
    this.ended = false;
    this.writePosition(Math.min(target, this.item.durationMs));
    this.resume();
    this.watch.arm();
    this.notifyPosition();
    this.notifyTimeline();
  }

  // Troca só o limite da sessão (o laço do Praticar liga, desliga e muda de frase) sem mexer na posição.
  setLimit(limitMs: number | null, onReached: ((positionMs: number) => void) | null = null): void {
    const session = this.mode.session;
    if (session === null) return;
    session.limitMs = limitMs;
    session.onReached = onReached;
    this.watch.arm();
  }

  // Velocidade da sessão: vale já para o que toca e para cada áudio carregado depois.
  setSessionRate(rate: number): void {
    if (this.mode.session === null || !Number.isFinite(rate)) return;
    this.mode.session.rate = clampRate(rate);
    this.applyRate();
    this.commit();
    this.watch.arm();
    this.notifyTimeline();
  }

  private currentRate(): number {
    return this.mode.rate();
  }

  private applyRate(): void {
    const rate = this.currentRate();
    // `defaultPlaybackRate` porque trocar `src` devolve a velocidade a ele.
    this.element.defaultPlaybackRate = rate;
    this.element.playbackRate = rate;
    this.element.preservesPitch = true;
  }

  // A sessão acaba sem pausar nem voltar (tocar outra coisa): só a velocidade volta a 1×.
  private endSession(): void {
    if (this.mode.session === null) return;
    this.mode.session = null;
    this.applyRate();
  }

  private cancelClip(): void {
    this.mode.clip = null;
    this.watch.clear();
  }

  // O áudio chegou ao fim do trecho ou ao limite da sessão (a vigilância confere a posição).
  private onWatchReached(): void {
    if (this.mode.clip !== null) {
      this.completeClip();
      return;
    }
    const position = this.getPositionMs();
    this.watch.clear();
    this.wantsPlay = false;
    this.setStatus('paused');
    this.element.pause();
    this.notifyPosition();
    this.notifyTimeline();
    this.reachSessionLimit(position);
  }

  // Avisa a tela uma vez só; o limite some junto com o aviso.
  private reachSessionLimit(positionMs: number): void {
    const session = this.mode.session;
    if (session === null) return;
    const callback = session.onReached;
    session.limitMs = null;
    session.onReached = null;
    callback?.(positionMs);
  }

  // O trecho tocou até o fim: avisa quem o pediu.
  private completeClip(): void {
    const reached = this.mode.clip?.onReached;
    this.endClip();
    reached?.();
  }

  // O trecho acabou (fim, pausa, fim do áudio): pausa e, se o áudio era o mesmo, volta ao ponto de antes. Não grava nada.
  private endClip(): void {
    const clip = this.mode.clip;
    if (clip === null) return;
    this.watch.clear();
    this.wantsPlay = false;
    if (this.item === null) {
      this.generation++;
    } else {
      this.endingClip = true;
      this.element.pause();
      this.endingClip = false;
      if (clip.returnMs !== null) {
        this.writePosition(clip.returnMs);
        this.ended = clip.returnEnded;
      } else {
        this.mode.holdSave = true;
      }
    }
    this.mode.clip = null;
    this.setStatus('paused');
    this.notifyPosition();
    this.notifyTimeline();
  }

  // Estado -----------------------------------------------------------------------------------------------------------

  private setStatus(status: PlayerStatus): void {
    this.status = status;
    this.commit();
  }

  private playlistInfo(): PlayerState['playlist'] {
    const init = this.mode.playlist.init;
    if (init === null) return null;
    const shown = this.state.playlist;
    if (shown && shown.origin === init.origin && shown.repeat === init.repeat && shown.shuffled === init.shuffled) {
      return shown;
    }
    return { origin: init.origin, repeat: init.repeat, shuffled: init.shuffled };
  }

  private commit(): void {
    const next: PlayerState = {
      status: this.status,
      variantId: this.queue[this.index] ?? null,
      current: this.now,
      queue: this.queue,
      index: this.index,
      ended: this.ended,
      session: this.mode.session !== null,
      clip: this.mode.clip !== null,
      rate: this.currentRate(),
      playlist: this.playlistInfo(),
      skipped: this.mode.playlist.skipped,
    };
    const previous = this.state;
    if (
      previous.status === next.status &&
      previous.variantId === next.variantId &&
      previous.current === next.current &&
      previous.queue === next.queue &&
      previous.index === next.index &&
      previous.ended === next.ended &&
      previous.session === next.session &&
      previous.clip === next.clip &&
      previous.rate === next.rate &&
      previous.playlist === next.playlist &&
      previous.skipped === next.skipped
    ) {
      return;
    }
    this.state = next;
    this.syncLoop();
    for (const listener of [...this.listeners]) listener();
  }

  // O laço de quadros só roda tocando e com a página visível.
  private syncLoop(): void {
    const shouldRun = this.status === 'playing' && this.deps.visibility.isVisible();
    if (shouldRun && this.rafHandle === null) {
      const tick = () => {
        this.rafHandle = null;
        this.notifyPosition();
        // Parar o trecho pode mudar o estado e desligar o laço; só segue se ainda é para rodar.
        this.watch.check();
        if (this.status === 'playing' && this.deps.visibility.isVisible() && this.rafHandle === null) {
          this.rafHandle = this.deps.raf(tick);
        }
      };
      this.rafHandle = this.deps.raf(tick);
    } else if (!shouldRun && this.rafHandle !== null) {
      this.deps.cancelRaf(this.rafHandle);
      this.rafHandle = null;
    }
    // Gravar o ponto não depende de a página estar visível: o áudio segue tocando com a tela apagada.
    if (this.status === 'playing' && this.saveHandle === null) {
      this.saveHandle = this.deps.timers.setInterval(() => this.persist(), SAVE_EVERY_MS);
    } else if (this.status !== 'playing' && this.saveHandle !== null) {
      this.deps.timers.clearInterval(this.saveHandle);
      this.saveHandle = null;
    }
  }

  private notifyPosition(): void {
    for (const listener of [...this.positionListeners]) listener();
  }

  private notifyTimeline(): void {
    for (const listener of [...this.timelineListeners]) listener();
  }
}
