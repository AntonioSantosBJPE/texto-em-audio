// O baralho do dia é lido pela tela Cards e pela sessão, e invalidado por quem muda os cards (o Desvendar).
export const cardEntityKeys = {
  deck: ['cards', 'deck'] as const,
  stats: ['cards', 'stats'] as const,
  // Os cards do estudo livre dos textos marcados.
  free: (numbers: readonly number[]) => ['cards', 'free', ...numbers] as const,
  // As frases difíceis: a lista, a quantidade e o baralho do treino de um filtro.
  hard: ['cards', 'hard'] as const,
  hardCount: ['cards', 'hard-count'] as const,
  hardTraining: (tag: string, numbers: readonly number[]) => ['cards', 'hard-training', tag, ...numbers] as const,
};
