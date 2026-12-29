import { useEffect, useSyncExternalStore } from 'react';
import { resumeSentenceIndex, type StudyVariant } from '@/domain/study';
import { getPositionQueue } from '@/shared/listen/position-queue';
// Configura a fila antes de a tela perguntar por ela.
import './position-delivery';

const noop = () => () => undefined;
const notReady = () => false;

// Falso no servidor, na hidratação e até a fila saber a conta: só então a tela grava e escreve na URL, para o valor lido
// no servidor não passar por cima do que este aparelho ainda não enviou.
export function usePositionReady(): boolean {
  const queue = getPositionQueue();
  return useSyncExternalStore(queue?.subscribeAccount ?? noop, () => queue?.signedIn() ?? true, notReady);
}

// A frase em que a variante abre sem `frase` na URL: a mais nova entre a do servidor e a deste aparelho.
export function resumeIndex(variant: StudyVariant, ready: boolean): number {
  return resumeSentenceIndex(
    variant.sentences.map((sentence) => sentence.id),
    variant.savedPosition,
    ready ? (getPositionQueue()?.latest(variant.id) ?? null) : null,
  );
}

// Grava a frase mostrada (ou o fim, com `sentenceId` vazio), inclusive ao abrir a tela.
export function useRecordPosition({
  textId,
  variantId,
  sentenceId,
  ready,
}: {
  textId: string;
  variantId: string;
  sentenceId: string | null;
  ready: boolean;
}): void {
  useEffect(() => {
    if (!ready) return;
    getPositionQueue()?.put({ id: variantId, textId, sentenceId, seenAt: new Date().toISOString() });
  }, [ready, textId, variantId, sentenceId]);
}
