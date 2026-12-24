import { openDeviceQueue } from '../listen/queue-singleton';
import { configureWordQueue, getWordQueue, type SendWordOp } from './word-queue';

// Liga o envio das escolhas de palavra. Idempotente: a tela de palavras e a casca chamam, e a segunda chamada da mesma
// conta não abre outra fila. O desligamento solta a fila de vez.
export function createWordDelivery(send: SendWordOp) {
  let active: { userId: string; stop: () => void } | null = null;
  return (userId: string): (() => void) => {
    configureWordQueue(send);
    if (active?.userId === userId) return active.stop;
    active?.stop();
    const close = openDeviceQueue(getWordQueue(), userId);
    const stop = () => {
      if (active?.stop !== stop) return;
      active = null;
      close();
    };
    active = { userId, stop };
    return stop;
  };
}
