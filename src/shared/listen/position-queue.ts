import { z } from 'zod';
import { newerPosition, type SavedPosition } from '@/domain/study';
import { DeviceQueue, type DeviceQueueDeps, type SendResult } from './device-queue';
import { type BrowserQueueDeps, createQueueSingleton } from './queue-singleton';

// Fila da última frase vista no Desvendar (spec 4.2, D6): um item por variante (o `id` é o dela), e a escrita mais nova
// deste aparelho substitui a que espera. `sentenceId` vazio é o fim do texto.
export type QueuedPosition = { id: string; textId: string; sentenceId: string | null; seenAt: string };

export type SendPosition = (item: QueuedPosition, userId: string) => Promise<SendResult>;

export const POSITION_QUEUE_KEY_PREFIX = 'tea.position-queue.v1.';

export type PositionQueueDeps = Omit<DeviceQueueDeps<QueuedPosition>, 'keyPrefix' | 'itemSchema' | 'merge' | 'ageOf'>;

const itemSchema = z.strictObject({
  id: z.uuid(),
  textId: z.uuid(),
  sentenceId: z.union([z.uuid(), z.literal(null)]),
  seenAt: z.iso.datetime({ offset: true }),
});

export class PositionQueue extends DeviceQueue<QueuedPosition> {
  #account: string | null = null;
  // O que esta aba pôs na fila, mesmo depois de entregue: uma leitura que saiu antes da entrega ainda traz o antigo.
  readonly #last = new Map<string, QueuedPosition>();
  readonly #accountSubscribers = new Set<() => void>();

  constructor(deps: PositionQueueDeps) {
    super({
      ...deps,
      keyPrefix: POSITION_QUEUE_KEY_PREFIX,
      itemSchema,
      // A última escrita no aparelho é a última vista, mesmo se o relógio dele voltar.
      merge: (_, incoming) => incoming,
      ageOf: (item) => Date.parse(item.seenAt),
    });
  }

  override signIn(userId: string): void {
    this.#account = userId;
    super.signIn(userId);
    for (const callback of this.#accountSubscribers) callback();
  }

  override signOut(): void {
    this.#account = null;
    super.signOut();
    for (const callback of this.#accountSubscribers) callback();
  }

  override put(item: QueuedPosition): boolean {
    if (!super.put(item)) return false;
    this.#last.set(`${this.#account}:${item.id}`, item);
    return true;
  }

  // A tela abre antes de a casca dizer a conta (os efeitos dela rodam depois): quem grava espera por isto.
  signedIn = (): boolean => this.#account !== null;

  subscribeAccount = (callback: () => void): (() => void) => {
    this.#accountSubscribers.add(callback);
    return () => {
      this.#accountSubscribers.delete(callback);
    };
  };

  // A posição mais nova que este aparelho conhece para a variante.
  latest(variantId: string): SavedPosition | null {
    if (this.#account === null) return null;
    const queued = this.items().find((item) => item.id === variantId) ?? null;
    return newerPosition(this.#last.get(`${this.#account}:${variantId}`) ?? null, queued);
  }
}

export const {
  configure: configurePositionQueue,
  get: getPositionQueue,
  reset: resetPositionQueue,
} = createQueueSingleton((deps: BrowserQueueDeps<SendPosition>) => new PositionQueue(deps));
