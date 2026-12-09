// Envios que saíram junto com a tela (ao desmontar). O loader espera por eles antes de ler os ajustes, para quem
// volta logo depois ver o valor que acabou de salvar e não o do cache anterior ao envio.
const leaving = new Set<Promise<void>>();

export function trackLeavingSave(save: Promise<void>): void {
  leaving.add(save);
  void save.finally(() => leaving.delete(save));
}

export async function waitForLeavingSaves(): Promise<void> {
  await Promise.all([...leaving]);
}
