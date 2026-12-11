import {
  type AudioElementLike,
  EMPTY_PLAYER_STATE,
  type NowPlaying,
  type PlayableAudio,
  type PlayerDeps,
  type PlayerState,
  type PlayerStatus,
  PREVIOUS_RESTARTS_AFTER_MS,
  SAVE_EVERY_MS,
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
    this.loadAt(startIndex, 1, true, 0, false, () => this.settleMissing(id, null));
  }

  resume(): void {
    if (this.status === 'empty' || this.status === 'playing' || this.status === 'missing') return;
    if (this.status === 'failed') {
      this.retry();
      return;
    }
    if (this.status === 'loading' && this.wantsPlay) return;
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
    this.notifyTimeline();
  }

  pause(): void {
    if (this.status === 'empty' || this.status === 'missing') return;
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
    if (this.ended && target < this.item.durationMs) this.ended = false;
    this.writePosition(target);
    this.commit();
    this.persist();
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

  // Próximo da fila; os que não existem mais são pulados. Sem próximo, não faz nada.
  next(): void {
    const previous = this.item;
    if (previous === null || this.index + 1 >= this.queue.length) return;
    this.loadAt(this.index + 1, 1, true, 0, false, () => this.settleAtEnd(previous, this.now, false));
  }

  // Depois de 3 s tocados, volta ao começo; antes, vai ao áudio anterior (e no primeiro, ao começo).
  previous(): void {
    const previous = this.item;
    if (previous === null) return;
    if (this.getPositionMs() >= PREVIOUS_RESTARTS_AFTER_MS || this.index === 0) {
      this.seekTo(0);
      return;
    }
    const now = this.now;
    this.loadAt(this.index - 1, -1, true, 0, false, () => {
      // Todos os anteriores sumiram: o atual passa a ser o primeiro.
      this.item = previous;
      this.now = now;
      this.index = 0;
      this.setStatus('paused');
      this.seekTo(0);
      this.resume();
    });
  }

  // "Tentar de novo": busca uma URL nova e volta ao mesmo ponto. Uma falha depois dele é definitiva.
  retry(): void {
    if (this.status !== 'failed') return;
    const id = this.queue[this.index] ?? '';
    const known = this.now;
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
    this.loadAt(saved.index, 1, false, saved.positionMs, false, () => {
      this.closeInternal();
      this.deps.store.clear();
    });
  }

  private persist(): void {
    if (this.userId === null || this.status === 'empty' || this.status === 'missing' || this.index < 0) return;
    this.deps.store.save({
      userId: this.userId,
      variantIds: [...this.queue],
      index: this.index,
      positionMs: this.ended ? 0 : this.getPositionMs(),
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
              this.queue = this.queue.filter((id, at) => at !== position && !(inRest(at) && gone(id)));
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
    this.generation++;
    this.attempt++;
    this.queue = [variantId];
    this.index = 0;
    this.item = null;
    this.now = known;
    this.ended = false;
    this.wantsPlay = false;
    this.pendingSeekMs = null;
    this.resumeAtMs = 0;
    this.metadataReady = false;
    this.setStatus('missing');
    this.releaseElement();
    this.deps.store.clear();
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
    const resume = this.wantsPlay;
    const generation = this.generation;
    this.setStatus(resume ? 'loading' : 'paused');
    this.getItem(id, true).then(
      (item) => {
        if (generation !== this.generation || attempt !== this.attempt) return;
        if (item) {
          this.attach(item, position, resume);
          return;
        }
        // O áudio foi apagado: segue para o próximo da fila; sem próximo, não existe mais.
        const known = this.now;
        this.queue = this.queue.filter((_, at) => at !== this.index);
        this.loadAt(this.index, 1, resume, 0, false, () => this.settleMissing(id, known));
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
    this.persist();
    this.notifyTimeline();
  }

  private onEnded(): void {
    const finished = this.item;
    if (this.status === 'empty' || finished === null) return;
    const now = this.now;
    // Segue para o próximo que exista; no fim da fila, para.
    if (this.index + 1 < this.queue.length) {
      this.loadAt(this.index + 1, 1, true, 0, false, () => this.settleAtEnd(finished, now, true));
    } else {
      this.settleAtEnd(finished, now, true);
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
    // O estado vai a "vazio" antes de soltar o elemento: qualquer evento tardio dele (erro, pausa) é ignorado.
    this.setStatus('empty');
    this.releaseElement();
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
