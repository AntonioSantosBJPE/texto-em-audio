import { z } from 'zod';
import type { TextSessionMode } from '@/domain/study-clock';
import { DeviceQueue, type DeviceQueueDeps, type SendResult } from './device-queue';

// Fila de sessões de estudo no aparelho (spec 1.9, D8): a mesma mecânica da fila de escutas, com um item por ID de sessão.
// A sessão aberta recebe uma batida a cada 30 s com o total até ali; a fila guarda só o maior (`merge`), e o servidor também.

export type QueuedStudySession = { id: string; startedAt: string; endedAt: string; activeSeconds: number } & (
  | { mode: TextSessionMode; textId: string; variantId: string }
  // A revisão de cards mistura textos: sessão sem texto (spec 2.1b, D10).
  | { mode: 'cards'; textId: null; variantId: null }
);

export type SendStudySession = (item: QueuedStudySession, userId: string) => Promise<SendResult>;

export const STUDY_QUEUE_KEY_PREFIX = 'tea.study-queue.v1.';

export type StudySessionQueueDeps = Omit<
  DeviceQueueDeps<QueuedStudySession>,
  'keyPrefix' | 'itemSchema' | 'merge' | 'ageOf'
>;

const common = {
  // v7 como o servidor exige: item com outro ID seria recusado para sempre e travaria a fila.
  id: z.uuid({ version: 'v7' }),
  startedAt: z.iso.datetime({ offset: true }),
  endedAt: z.iso.datetime({ offset: true }),
  activeSeconds: z.number().int().min(0),
};

// `union` e `literal(null)` no lugar de `discriminatedUnion` e `null()`: o resto do app já os usa, e os outros dois
// pesariam no pacote de toda tela (teto de /_authed/).
const itemSchema = z.union([
  z.strictObject({
    ...common,
    mode: z.enum(['unravel', 'practice', 'master', 'playlist']),
    textId: z.uuid(),
    variantId: z.uuid(),
  }),
  z.strictObject({ ...common, mode: z.literal('cards'), textId: z.literal(null), variantId: z.literal(null) }),
]);

// A batida seguinte traz o total até ali: fica o maior, e o resto (início, modo, variante) é o que já estava.
export function mergeStudySessions(existing: QueuedStudySession, incoming: QueuedStudySession): QueuedStudySession {
  return {
    ...existing,
    activeSeconds: Math.max(existing.activeSeconds, incoming.activeSeconds),
    endedAt: Date.parse(incoming.endedAt) > Date.parse(existing.endedAt) ? incoming.endedAt : existing.endedAt,
  };
}

export class StudySessionQueue extends DeviceQueue<QueuedStudySession> {
  constructor(deps: StudySessionQueueDeps) {
    super({
      ...deps,
      keyPrefix: STUDY_QUEUE_KEY_PREFIX,
      itemSchema,
      merge: mergeStudySessions,
      ageOf: (item) => Date.parse(item.endedAt),
    });
  }
}
