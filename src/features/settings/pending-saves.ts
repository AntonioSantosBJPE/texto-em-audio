// As filas de salvamento de Ajustes que ainda podem ter algo a enviar: a da tela aberta (com o que só está esperando o
// debounce) e a que saiu junto com ela. A troca de tela as faz enviar e espera, para ninguém ler do servidor o valor anterior.
type Saver = { flush: () => Promise<void> };

const savers = new Set<Saver>();

// Envio preso na rede não prende a navegação: a tela abre com o que o servidor tem e se corrige quando ele entrar.
export const SAVE_WAIT_MS = 3_000;

// Devolve a saída da tela: a fila envia o que falta e só então deixa de ser esperada.
export function registerSaver(saver: Saver): () => void {
  // Um registro por chamada: sair e registrar de novo a mesma fila não apaga o registro novo.
  const entry: Saver = { flush: () => saver.flush() };
  savers.add(entry);
  return () => void entry.flush().finally(() => savers.delete(entry));
}

export async function waitForPendingSaves(): Promise<void> {
  if (savers.size === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all([...savers].map((saver) => saver.flush())),
    new Promise((resolve) => {
      timer = setTimeout(resolve, SAVE_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
}
