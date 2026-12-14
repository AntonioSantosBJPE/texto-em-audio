import { useCallback, useEffect, useState } from 'react';
import type { StudySentence, StudyVariant } from '@/domain/study';
import { getPlayer } from '@/shared/audio/player';
import { usePlayerState } from '@/shared/audio/use-player';

// O "carregando" só aparece depois disto: áudio que chega logo não pisca na tela.
export const BUSY_AFTER_MS = 300;

// Por que "Ouvir" fica desligado, ou `null` quando dá para ouvir. O motor só toca trecho com fim depois do início.
export function listenBlockReason(variant: StudyVariant, sentence: StudySentence): string | null {
  if (variant.audioFileId === null) return 'Ainda não há áudio para ouvir.';
  const marked = sentence.startMs !== null && sentence.endMs !== null && sentence.endMs > sentence.startMs;
  return marked ? null : 'Esta frase ainda não foi marcada no áudio.';
}

function useAfter(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const timer = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  return late;
}

// Para o trecho que esta tela pôs a tocar (a pausa do motor também vale com a URL do áudio ainda pendente: o pedido
// deixa de valer e a resposta atrasada não toca).
function stopClip(): void {
  const player = getPlayer();
  if (player?.getSnapshot().clip) player.pause();
}

// A tela não tem mini-player: o som que tocava ao entrar ficaria sem botão de pausa. Pausa ao entrar (o motor guarda o
// ponto, e o mini-player volta ao sair) e, ao sair, o trecho que ela mesma pôs a tocar para.
export function useScreenAudio(): void {
  useEffect(() => {
    const player = getPlayer();
    const { status } = player?.getSnapshot() ?? { status: 'empty' };
    if (status === 'playing' || status === 'loading') player?.pause();
    return stopClip;
  }, []);
}

// "Ouvir" toca do início da frase e para no fim; apertar de novo recomeça (o motor trata o trecho repetido). Trocar de
// frase chama `stop`. O último pedido vale: o motor ignora a resposta atrasada de um pedido anterior.
export function useSentenceAudio(variant: StudyVariant, sentence: StudySentence) {
  const player = usePlayerState();
  // Qual frase pediu o som: só ela mostra "carregando", falha ou áudio apagado.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const reason = listenBlockReason(variant, sentence);
  const { startMs, endMs } = sentence;
  const mine = pickedId === sentence.id && player.variantId === variant.id;
  const active = mine && player.clip;
  const slow = useAfter(active && player.status === 'loading', BUSY_AFTER_MS);

  // O trecho é desta frase: quando a frase exibida muda de fato (a URL pode andar antes da tela, e a tela troca sozinha de
  // variante) ou a tela sai, o som para, venha a troca de onde vier.
  // biome-ignore lint/correctness/useExhaustiveDependencies: o efeito só deve rodar quando a frase ou a variante mudam
  useEffect(() => stopClip, [sentence.id, variant.id]);

  const listen = useCallback(() => {
    if (reason !== null || startMs === null || endMs === null) return;
    setPickedId(sentence.id);
    getPlayer()?.playClip(variant.id, startMs, endMs);
  }, [reason, sentence.id, variant.id, startMs, endMs]);

  const stop = useCallback(() => {
    stopClip();
    setPickedId(null);
  }, []);

  const retry = useCallback(() => {
    getPlayer()?.retry();
    // O aviso (e o botão que tinha o foco) some; o foco vai para "Ouvir".
    document.querySelector<HTMLElement>('[data-listen]')?.focus();
  }, []);

  return {
    reason,
    listen,
    stop,
    retry,
    // Quando o som anda, a barra acompanha; antes disso fica vazia.
    playing: active && player.status === 'playing',
    busy: active && slow,
    failed: active && player.status === 'failed',
    // O motor solta o trecho quando o áudio não existe mais: o aviso vem do status, não do trecho.
    missing: mine && player.status === 'missing',
  };
}
