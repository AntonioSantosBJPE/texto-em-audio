// O número do diário da fila de palavras, fora dela: os loaders o anotam, e sem isto toda rota baixaria a fila com os
// esquemas. Antes de a fila carregar nada foi entregue, e o número é 0.
let read = (): number => 0;

export const journalMark = (): number => read();

export function bindJournal(source: () => number): void {
  read = source;
}
