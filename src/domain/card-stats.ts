// Os números da tela Cards (spec 2.1c, D13 a D15, D19 e D22): calculados dos eventos, nunca guardados.
export type CardStats = {
  status: 'ok';
  total: number;
  mature: number;
  // Acerto em 30 dias, de 0 a 100; vazio sem resposta que conte.
  retention: number | null;
  // Cards já agendados de amanhã até daqui a 6 dias. A barra de hoje sai do baralho, com o que este aparelho respondeu.
  nextDays: number[];
};

// O acerto de 0 a 100 sobre as primeiras respostas; vazio sem nenhuma.
export function retentionPercent(correct: number, total: number): number | null {
  return total === 0 ? null : Math.round((correct / total) * 100);
}
