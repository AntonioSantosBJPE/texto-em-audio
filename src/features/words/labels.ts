import type { WordStatus } from '@/domain/words/count';
import { plural } from '@/shared/lib/labels';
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

// "20 textos · 214 frases"
export const reach = (word: { texts: number; sentences: number }) =>
  `${plural(word.texts, 'texto', 'textos')} · ${plural(word.sentences, 'frase', 'frases')}`;
