import { plural } from '@/shared/lib/labels';
import type { WordOrder } from './search';

export const ORDER_LABELS: Record<WordOrder, string> = {
  frequency: 'Frequência',
  recent: 'Recentes',
  alphabetical: 'A–Z',
};

// "20 textos · 214 frases"
export const reach = (word: { texts: number; sentences: number }) =>
  `${plural(word.texts, 'texto', 'textos')} · ${plural(word.sentences, 'frase', 'frases')}`;
