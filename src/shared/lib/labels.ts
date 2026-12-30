// Rótulos de texto que mais de uma tela mostra: número, quantidades e duração.

export const numberLabel = (number: number) => String(number).padStart(3, '0');

// "8 min" ou "45 s": o protótipo mostra segundos abaixo de um minuto e meio.
export function totalLabel(durationMs: number): string {
  const seconds = durationMs / 1000;
  return seconds < 90 ? `${Math.round(seconds)} s` : `${Math.round(seconds / 60)} min`;
}

// "1 frase", "2 frases".
export const pluralWord = (count: number, one: string, many: string) => (count === 1 ? one : many);
export const plural = (count: number, one: string, many: string) => `${count} ${pluralWord(count, one, many)}`;

export const textsLabel = (count: number) => (count === 1 ? '1 texto' : `${count} textos`);

export function sentencesLabel(count: number): string {
  if (count === 0) return 'sem frases';
  return count === 1 ? '1 frase' : `${count} frases`;
}

export function listensLabel(count: number): string {
  return count === 1 ? '1 escuta' : `${count} escutas`;
}

// O vocabulário do texto no cartão (spec 4.8, D2) e como o leitor de tela o diz.
export function vocabularyLabel(percent: number, fresh: number): string {
  const known = `${percent}% conhecidas`;
  return fresh === 0 ? known : `${known} · ${plural(fresh, 'nova', 'novas')}`;
}

export function vocabularySpoken(percent: number, fresh: number): string {
  const known = `${percent}% das palavras conhecidas`;
  return fresh === 0 ? known : `${known}, ${plural(fresh, 'nova', 'novas')}`;
}
