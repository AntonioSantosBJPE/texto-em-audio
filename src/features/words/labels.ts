import type { WordStatus } from '@/domain/words/count';
import type { WordOrder } from './search';

export const STATUS_LABELS: Record<WordStatus, string> = {
  new: 'nova',
  learning: 'aprendendo',
  known: 'conhecida',
  ignored: 'ignorada',
};

export const ORDER_LABELS: Record<WordOrder, string> = {
  frequency: 'Frequência',
  recent: 'Recentes',
  alphabetical: 'A–Z',
};

export const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

// "20 textos · 214 frases"
export const reach = (word: { texts: number; sentences: number }) =>
  `${count(word.texts, 'texto', 'textos')} · ${count(word.sentences, 'frase', 'frases')}`;
