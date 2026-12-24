import type { WordStatus } from '@/domain/words/count';

const STATUSES: readonly string[] = ['new', 'learning', 'known', 'ignored'] satisfies readonly WordStatus[];

// A restrição do banco já garante; aqui o tipo passa a saber.
export function toStatus(value: string): WordStatus {
  if (!STATUSES.includes(value)) throw new Error('Status desconhecido em word');
  return value as WordStatus;
}
