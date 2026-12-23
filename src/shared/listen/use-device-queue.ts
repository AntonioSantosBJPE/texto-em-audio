import { useEffect } from 'react';

type AccountQueue = { signIn: (userId: string) => void; signOut: () => void; start: () => () => void };

// Liga uma fila do aparelho à conta que está no app: ao abrir e a cada 30 s ela reenvia o que ficou para trás (spec 1.7,
// D6); sair ou trocar de conta solta a fila.
export function useDeviceQueue(queue: AccountQueue | null, userId: string): void {
  useEffect(() => {
    queue?.signIn(userId);
    const stop = queue?.start();
    return () => {
      stop?.();
      queue?.signOut();
    };
  }, [queue, userId]);
}
