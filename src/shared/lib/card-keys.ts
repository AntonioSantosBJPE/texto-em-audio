// O baralho do dia é lido pela tela Cards e pela sessão, e invalidado por quem muda os cards (o Desvendar).
export const cardEntityKeys = {
  deck: ['cards', 'deck'] as const,
  stats: ['cards', 'stats'] as const,
  // Os cards do estudo livre dos textos marcados.
  free: (numbers: readonly number[]) => ['cards', 'free', ...numbers] as const,
};
