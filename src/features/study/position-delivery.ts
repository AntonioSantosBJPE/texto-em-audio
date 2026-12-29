import { configurePositionQueue, getPositionQueue } from '@/shared/listen/position-queue';
import { openDeviceQueue } from '@/shared/listen/queue-singleton';
import { recordUnravelPosition } from './study.server';

// O envio da última frase vista no Desvendar (spec 4.2, D6), com `keepalive`: sair logo depois de avançar não o perde.
// Fica fora da primeira tela (teto do pacote): a casca importa sob demanda, e o Desvendar, que grava, importa direto.
configurePositionQueue(({ id, ...position }, userId) =>
  recordUnravelPosition({
    data: { ...position, variantId: id, userId },
    fetch: (input, init) => fetch(input, { ...init, keepalive: true }),
  }),
);

export const startPositionDelivery = (userId: string): (() => void) => openDeviceQueue(getPositionQueue(), userId);
