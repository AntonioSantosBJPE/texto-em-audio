export const numberLabel = (number: number) => String(number).padStart(3, '0');

// "8 min" ou "45 s": o protótipo mostra segundos abaixo de um minuto e meio.
export function totalLabel(durationMs: number): string {
  const seconds = durationMs / 1000;
  return seconds < 90 ? `${Math.round(seconds)} s` : `${Math.round(seconds / 60)} min`;
}

export const textsLabel = (count: number) => (count === 1 ? '1 texto' : `${count} textos`);
