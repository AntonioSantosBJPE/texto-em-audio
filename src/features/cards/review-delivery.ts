import { openDeviceQueue } from '@/shared/listen/queue-singleton';
import { getFreeReviewQueue } from '@/shared/review/free-review-queue';
import { getReviewQueue } from '@/shared/review/review-queue';
import { configureFreeReviewSend, configureReviewSend } from '@/shared/review/review-send';
import { startWordDelivery } from '@/shared/words/word-delivery';
import { recordFreeReview, recordReview, undoReview } from './cards.server';

function configure() {
  configureReviewSend(
    (answer) => recordReview({ data: answer }),
    (answer) => undoReview({ data: answer }),
  );
  configureFreeReviewSend(
    (answer) => recordFreeReview({ data: answer }),
    (answer) => undoReview({ data: answer }),
  );
}

// O envio das respostas dos cards (spec 2.1b, D8), da revisão e do estudo livre, cada fila por si. Fica fora da primeira
// tela: a casca do app importa sob demanda. Quem for responder espera este módulo antes, ou a fila não tem conta.
export function startReviewDelivery(userId: string): () => void {
  configure();
  const stopReview = openDeviceQueue(getReviewQueue(), userId);
  const stopFree = openDeviceQueue(getFreeReviewQueue(), userId);
  // As escolhas de palavra presas no aparelho vão junto (spec 2.2): nada novo na casca.
  const stopWords = startWordDelivery(userId);
  return () => {
    stopReview();
    stopFree();
    stopWords();
  };
}

// Para as telas de cards, que não podem esperar a casca: as filas já com a conta, sem ligar o reenvio periódico.
export function prepareReviewDelivery(userId: string): void {
  configure();
  getReviewQueue()?.signIn(userId);
  getFreeReviewQueue()?.signIn(userId);
}
