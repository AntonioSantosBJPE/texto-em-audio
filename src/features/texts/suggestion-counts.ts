import { markedCount } from '@/domain/marking';
import type { SentenceItem } from './editor-model';

export type SuggestionCounts = {
  filled: number;
  check: number;
  // Alguma frase que pedia conferência já foi conferida.
  confirmed: boolean;
  // Há frases marcadas que a sugestão não preencheu.
  others: boolean;
};

export function countSuggestion(sentences: readonly SentenceItem[]): SuggestionCounts {
  const filled = sentences.filter((item) => item.timing !== undefined).length;
  return {
    filled,
    check: sentences.filter((item) => item.timing === 'check').length,
    confirmed: sentences.some((item) => item.timing === 'confirmed'),
    others: markedCount(sentences) > filled,
  };
}

// As duas frases do aviso de sugestão pronta: a do título e a da conferência (vazia se não há).
export function readyMessage({ filled, check, others }: SuggestionCounts): [string, string] {
  const title = `Sugestão pronta: ${filled} ${filled === 1 ? 'frase ganhou' : 'frases ganharam'} tempo.`;
  const kept = others ? 'As outras marcações não mudaram.' : '';
  if (check === 0) return [title, kept];
  const asks = `${check} ${check === 1 ? 'pede' : 'pedem'} conferência`;
  return [title, others ? `${asks}. ${kept}` : `${asks}: ouça o trecho ou ajuste o tempo.`];
}

// As mesmas duas frases quando o último cálculo não é o que preencheu.
export function suggestedMessage({ filled, check }: SuggestionCounts): [string, string] {
  const title = `${filled} ${filled === 1 ? 'frase tem' : 'frases têm'} tempo sugerido.`;
  if (check === 0) return [title, ''];
  return [title, `${check} ${check === 1 ? 'pede' : 'pedem'} conferência: ouça o trecho ou ajuste o tempo.`];
}
