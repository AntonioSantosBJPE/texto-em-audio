import { z } from 'zod';
import { DEVICE_QUEUE_FLUSH_INTERVAL_MS, DeviceQueue, type DeviceQueueDeps, type SendResult } from './device-queue';

// Fila de sessões de estudo no aparelho (spec 1.9, D8): a mesma mecânica da fila de escutas, com um item por ID de sessão.
// A sessão aberta recebe uma batida a cada 30 s com o total até ali; a fila guarda só o maior (`merge`), e o servidor também.

export type QueuedStudySession = {
  id: string;
  textId: string;
  variantId: string;
  mode: 'unravel' | 'practice' | 'master' | 'playlist';
  startedAt: string;
  endedAt: string;
  activeSeconds: number;
};

export type SendStudySession = (item: QueuedStudySession, userId: string) => Promise<SendResult>;

export const STUDY_QUEUE_KEY_PREFIX = 'tea.study-queue.v1.';
export const STUDY_QUEUE_FLUSH_INTERVAL_MS = DEVICE_QUEUE_FLUSH_INTERVAL_MS;

export type StudySessionQueueDeps = Omit<
  DeviceQueueDeps<QueuedStudySession>,
  'keyPrefix' | 'itemSchema' | 'merge' | 'ageOf'
>;

const itemSchema = z.strictObject({
  // v7 como o servidor exige: item com outro ID seria recusado para sempre e travaria a fila.
  id: z.uuid({ version: 'v7' }),
  textId: z.uuid(),
  variantId: z.uuid(),
  mode: z.enum(['unravel', 'practice', 'master', 'playlist']),
  startedAt: z.iso.datetime({ offset: true }),
  endedAt: z.iso.datetime({ offset: true }),
  activeSeconds: z.number().int().min(0),
});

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
