// As filas de salvamento de Ajustes que ainda podem ter algo a enviar: a da tela aberta (com o que só está esperando o
// debounce) e a que saiu junto com ela. A troca de tela as faz enviar e espera, para ninguém ler do servidor o valor anterior.
// `revision` sobe a cada mudança: é o que distingue uma gravação nova da que já se esperou.
type Saver = { flush: () => Promise<void>; revision: () => number };
type Entry = { saver: Saver; waiting?: { revision: number; done: Promise<void> } | undefined };

const savers = new Set<Entry>();

// Envio preso na rede não prende a navegação: a tela abre com o que o servidor tem e se corrige quando ele entrar.
export const SAVE_WAIT_MS = 3_000;

// Devolve a saída da tela: a fila envia o que falta e só então deixa de ser esperada.
export function registerSaver(saver: Saver): () => void {
  // Um registro por chamada: sair e registrar de novo a mesma fila não apaga o registro novo.
  const entry: Entry = { saver };
  savers.add(entry);
  return () => void saver.flush().finally(() => savers.delete(entry));
}

// Cada mudança é esperada no máximo uma vez até o limite: quem chega depois, sem nada novo, recebe a mesma espera já
// vencida. O envio que termina (entrando ou falhando) a descarta, e a troca seguinte volta a enviar o que sobrou.
function waitFor(entry: Entry): Promise<void> {
  const revision = entry.saver.revision();
  if (entry.waiting?.revision === revision) return entry.waiting.done;
  const sent = entry.saver.flush();
  const done = new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, SAVE_WAIT_MS);
    void sent.finally(() => {
      clearTimeout(timer);
      if (entry.waiting?.done === done) entry.waiting = undefined;
      resolve();
    });
  });
  entry.waiting = { revision, done };
  return done;
}

export async function waitForPendingSaves(): Promise<void> {
  if (savers.size === 0) return;
  await Promise.all([...savers].map(waitFor));
}
