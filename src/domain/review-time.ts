// Sem `ts-fsrs`: a fila da revisão usa o mesmo piso do agendamento sem levar a biblioteca.

// Relógio do aparelho atrasado: a resposta não pode ser anterior ao card nem à última resposta (a biblioteca recusa).
export function effectiveReviewTime(
  reviewedAt: string,
  card: { createdAt: string; lastReviewAt: string | null },
): string {
  const floors = [reviewedAt, card.createdAt, card.lastReviewAt ?? card.createdAt];
  return new Date(Math.max(...floors.map((value) => Date.parse(value)))).toISOString();
}
