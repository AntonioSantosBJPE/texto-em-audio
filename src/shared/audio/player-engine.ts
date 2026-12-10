import {
  type AudioElementLike,
  EMPTY_PLAYER_STATE,
  type NowPlaying,
  type PlayableAudio,
  type PlayerDeps,
  type PlayerState,
  type PlayerStatus,
  SKIP_MS,
  URL_MIN_VALIDITY_MS,
} from './player-types';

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
  private readonly cache = new Map<string, PlayableAudio>();
  private readonly inflight = new Map<string, Promise<PlayableAudio | null>>();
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

  constructor(deps: PlayerDeps) {
    this.deps = deps;
    this.element = deps.element;
    this.element.preload = 'metadata';
    this.handlers = [
      ['playing', () => this.onPlaying()],
      ['waiting', () => this.onWaiting()],
      ['pause', () => this.onPause()],
      ['ended', () => this.onEnded()],
      ['error', () => this.onError()],
      ['loadedmetadata', () => this.onLoadedMetadata()],
    ];
    for (const [type, handler] of this.handlers) this.element.addEventListener(type, handler);
    this.unsubscribeVisibility = deps.visibility.subscribe(() => this.syncLoop());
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

  // Comandos ---------------------------------------------------------------------------------------------------------

  // Busca a URL antes do toque: com ela em mãos, `play` chama `element.play()` sem esperar nada (o Safari recusa tocar
  // depois de uma espera). Erro aqui é ignorado; o toque tenta de novo.
  prepare(variantId: string): void {
    if (this.validCached(variantId)) return;
    this.getItem(variantId, false).catch(() => undefined);
  }

  // Toca a fila a partir de `startIndex`.
  play(variantIds: readonly string[], startIndex = 0): void {
    const id = variantIds[startIndex];
    if (id === undefined) return;
    if (this.item?.variantId === id && this.status !== 'failed') {
      this.queue = [...variantIds];
      this.index = startIndex;
      this.commit();
      this.resume();
      return;
    }
    this.queue = [...variantIds];
    this.index = startIndex;
    this.loadAt(startIndex, true, 0, false, () => this.closeInternal());
  }

  resume(): void {
    if (this.status === 'empty' || this.status === 'playing') return;
    if (this.status === 'failed') {
      this.retry();
      return;
    }
    if (this.status === 'loading' && this.wantsPlay) return;
    if (this.item === null) {
      this.loadAt(this.index, true, this.resumeAtMs, false, () => this.closeInternal());
      return;
    }
    this.wantsPlay = true;
    if (this.ended) {
      this.ended = false;
      this.writePosition(0);
    }
    this.setStatus('loading');
    this.invokePlay();
    this.notifyTimeline();
  }

  pause(): void {
    if (this.status === 'empty') return;
    this.wantsPlay = false;
    if (this.item === null) {
      // Ainda esperando a URL: o pedido deixa de valer.
      this.generation++;
      this.setStatus('paused');
      return;
    }
    this.element.pause();
    this.setStatus('paused');
    this.notifyTimeline();
  }

  toggle(): void {
    if (this.status === 'playing' || (this.status === 'loading' && this.wantsPlay)) this.pause();
    else this.resume();
  }

  seekTo(ms: number): void {
    if (this.item === null || this.status === 'failed') return;
    const target = Math.min(Math.max(ms, 0), this.item.durationMs);
    if (this.ended && target < this.item.durationMs) this.ended = false;
    this.writePosition(target);
    this.commit();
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

  // "Tentar de novo": busca uma URL nova e volta ao mesmo ponto. Uma falha depois dele é definitiva.
  retry(): void {
    if (this.status !== 'failed') return;
    this.loadAt(this.index, true, this.resumeAtMs, true, () => this.closeInternal());
    this.renewedOnce = true;
  }

  // O "x": para e fecha.
  close(): void {
    this.closeInternal();
  }

  // Sessão -----------------------------------------------------------------------------------------------------------

  // Entrar com outra conta para o áudio. O cache e as consultas em voo eram da conta anterior.
  signIn(userId: string): void {
    if (this.userId !== null && this.userId !== userId) this.signOut();
    this.userId = userId;
  }

  // Sair da conta: para, fecha e esquece as URLs.
  signOut(): void {
    this.closeInternal();
    this.forgetUrls();
    this.userId = null;
  }

  // Sessão vencida: para e fecha, mas o usuário continua sendo o mesmo.
  sessionExpired(): void {
    this.closeInternal();
    this.forgetUrls();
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
    const epoch = this.epoch;
    const shared = fresh ? undefined : this.inflight.get(id);
    if (shared) return shared;
    const request = this.deps.fetchPlayable([id]).then((items) => {
      const found = items.find((entry) => entry.variantId === id) ?? null;
      // Resposta de outro usuário (ou de antes de sair da conta) não entra no cache.
      if (found && epoch === this.epoch) this.cache.set(id, found);
      return found;
    });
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

  private forgetUrls(): void {
    this.epoch++;
    this.cache.clear();
    this.inflight.clear();
  }

  // Carregamento -----------------------------------------------------------------------------------------------------

  // Põe `queue[index]` no elemento. Com a URL em mãos é síncrono (o gesto do toque ainda vale); senão espera a consulta,
  // e só o último pedido vale.
  private loadAt(index: number, autoplay: boolean, startMs: number, fresh: boolean, onNone: () => void): void {
    const generation = ++this.generation;
    this.wantsPlay = autoplay;
    this.ended = false;
    this.renewedOnce = false;
    const id = this.queue[index];
    if (id === undefined) {
      onNone();
      return;
    }
    const cached = fresh ? null : this.validCached(id);
    if (cached) {
      this.index = index;
      this.attach(cached, startMs, autoplay);
      return;
    }
    this.index = index;
    this.item = null;
    this.now = null;
    this.resumeAtMs = startMs;
    this.setStatus('loading');
    this.element.pause();
    this.getItem(id, fresh).then(
      (item) => {
        if (generation !== this.generation) return;
        if (item) this.attach(item, startMs, autoplay);
        else onNone();
      },
      () => {
        if (generation !== this.generation) return;
        this.fail(startMs);
      },
    );
  }

  private attach(item: PlayableAudio, startMs: number, autoplay: boolean): void {
    this.attempt++;
    this.item = item;
    this.now = toNowPlaying(item);
    this.cache.set(item.variantId, item);
    this.metadataReady = false;
    this.pendingSeekMs = startMs > 0 ? startMs : null;
    this.resumeAtMs = 0;
    this.ended = false;
    this.wantsPlay = autoplay;
    this.element.src = item.url;
    if (autoplay) {
      this.setStatus('loading');
      this.invokePlay();
    } else {
      this.setStatus('paused');
    }
    this.notifyPosition();
    this.notifyTimeline();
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
    if (attempt !== this.attempt || this.failedAttempt === attempt || this.status === 'empty') return;
    this.failedAttempt = attempt;
    const position = this.getPositionMs();
    const id = this.queue[this.index];
    if (this.renewedOnce || this.item === null || id === undefined) {
      this.fail(position);
      return;
    }
    // URL vencida ou recusada: uma renovação, do mesmo ponto.
    this.renewedOnce = true;
    const resume = this.wantsPlay;
    const generation = this.generation;
    this.setStatus(resume ? 'loading' : 'paused');
    this.getItem(id, true).then(
      (item) => {
        if (generation !== this.generation || attempt !== this.attempt) return;
        if (item) this.attach(item, position, resume);
        else this.fail(position);
      },
      () => {
        if (generation !== this.generation || attempt !== this.attempt) return;
        this.fail(position);
      },
    );
  }

  private fail(positionMs: number): void {
    this.resumeAtMs = positionMs;
    this.wantsPlay = false;
    this.setStatus('failed');
    this.element.pause();
    this.notifyPosition();
    this.notifyTimeline();
  }

  // Elemento ---------------------------------------------------------------------------------------------------------

  private onPlaying(): void {
    if (this.status === 'empty' || this.item === null) return;
    this.renewedOnce = false;
    this.ended = false;
    this.setStatus('playing');
    this.notifyTimeline();
  }

  private onWaiting(): void {
    if (this.status === 'playing') this.setStatus('loading');
  }

  // Pausa vinda de fora (fone, ligação, sistema). Ao acabar, o navegador também dispara `pause`, antes do `ended`.
  private onPause(): void {
    if (this.status !== 'playing' || this.element.ended) return;
    this.wantsPlay = false;
    this.setStatus('paused');
    this.notifyTimeline();
  }

  private onEnded(): void {
    if (this.status === 'empty' || this.item === null) return;
    this.wantsPlay = false;
    this.ended = true;
    this.setStatus('paused');
    this.notifyPosition();
    this.notifyTimeline();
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
    if (this.metadataReady) {
      this.element.currentTime = ms / 1000;
      this.pendingSeekMs = null;
    } else {
      this.pendingSeekMs = ms;
    }
  }

  private closeInternal(): void {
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
    // O estado vai a "vazio" antes de soltar o elemento: o erro de "sem fonte" que o navegador dispara é ignorado.
    this.setStatus('empty');
    this.element.pause();
    this.element.removeAttribute('src');
    this.element.load();
    this.notifyPosition();
    this.notifyTimeline();
  }

  // Estado -----------------------------------------------------------------------------------------------------------

  private setStatus(status: PlayerStatus): void {
    this.status = status;
    this.commit();
  }

  private commit(): void {
    const next: PlayerState = {
      status: this.status,
      variantId: this.queue[this.index] ?? null,
      current: this.now,
      queue: this.queue,
      index: this.index,
      ended: this.ended,
    };
    const previous = this.state;
    if (
      previous.status === next.status &&
      previous.variantId === next.variantId &&
      previous.current === next.current &&
      previous.queue === next.queue &&
      previous.index === next.index &&
      previous.ended === next.ended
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
        this.notifyPosition();
        this.rafHandle = this.deps.raf(tick);
      };
      this.rafHandle = this.deps.raf(tick);
    } else if (!shouldRun && this.rafHandle !== null) {
      this.deps.cancelRaf(this.rafHandle);
      this.rafHandle = null;
    }
  }

  private notifyPosition(): void {
    for (const listener of [...this.positionListeners]) listener();
  }

  private notifyTimeline(): void {
    for (const listener of [...this.timelineListeners]) listener();
  }
}
