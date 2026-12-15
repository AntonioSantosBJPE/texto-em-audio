import { useEffect, useRef, useState } from 'react';
import { closeAtLimit, currentGap, markNext, missingCount, restart, undoMark } from '@/domain/marking';
import { usePlayer, usePlayerState } from '@/shared/audio/use-player';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import type { SentenceItem, VariantState } from './editor-model';
import type { useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;

export const MARK_MAIN_ID = 'mark-main';
export const MARK_START_RATE = 0.75;

// Devolve o foco ao botão principal quando o que o tinha se desliga (o navegador joga o foco no body).
export const focusMain = () => requestAnimationFrame(() => document.getElementById(MARK_MAIN_ID)?.focus());

// A sessão de marcação de uma variante: liga o motor, lê o instante do toque, grava as marcas no formulário (que é o
// documento: só o Salvar grava) e guarda a pilha do Desfazer, que vale só enquanto a tela está aberta.
export function useMarkingSession({
  editor,
  variantKey,
  variantId,
  durationMs,
  offsetMs,
  onSave,
}: {
  editor: Editor;
  variantKey: string;
  variantId: string;
  durationMs: number;
  offsetMs: number;
  // O Salvar de "Salvar marcações": devolve se gravou.
  onSave: () => Promise<boolean>;
}) {
  const player = usePlayer();
  const state = usePlayerState();
  const undoStack = useRef<number[]>([]);
  // A pessoa pediu para tocar (o motor ainda pode estar carregando).
  const [wantsPlay, setWantsPlay] = useState(false);
  const [over, setOver] = useState(false);
  const seeded = useRef(false);

  const sentences = (): SentenceItem[] =>
    editor.form.state.values.variants.find((variant) => variant.key === variantKey)?.sentences ?? [];
  const write = (next: SentenceItem[]) =>
    editor.updateVariant(variantKey, (variant: VariantState) => ({ ...variant, sentences: next }));

  useEffect(() => {
    player?.openSession(variantId, { rate: MARK_START_RATE, pauseWhenHidden: true, restorePrior: false });
    return () => player?.closeSession();
  }, [player, variantId]);

  // Abre na primeira frase sem tempo: assim que o áudio carrega, o relógio vai para o início dela.
  const seekToGap = useStableCallback(() => {
    const gap = currentGap(sentences(), durationMs);
    if (gap !== null) player?.seekTo(gap.fromMs);
  });
  const ready = state.session && state.status === 'paused' && state.current !== null;
  useEffect(() => {
    if (!ready || seeded.current) return;
    seeded.current = true;
    seekToGap();
  }, [ready, seekToGap]);

  // Pausa de fora (fone, tela bloqueada, aba escondida) ou falha: o pedido de tocar acaba.
  useEffect(() => {
    if (state.status === 'paused' || state.status === 'failed' || state.status === 'missing') setWantsPlay(false);
  }, [state.status]);

  const running = wantsPlay && !state.clip && (state.status === 'playing' || state.status === 'loading');
  const failed = state.status === 'failed' || state.status === 'missing';

  // Toca do início do buraco (ou de `fromMs`), parando onde ele acaba. O motor avisa quando chega.
  function startAt(list: readonly SentenceItem[], fromMs?: number) {
    const gap = currentGap(list, durationMs);
    if (gap === null) return;
    setOver(false);
    setWantsPlay(true);
    // "Ouvir trecho" ainda tocando: ele acaba aqui e a sessão volta ao que estava.
    if (player?.getSnapshot().clip === true) player.pause();
    player?.playFrom(fromMs ?? gap.fromMs, {
      ...(gap.toMs < durationMs ? { limitMs: gap.toMs } : {}),
      onReached: reached,
    });
  }

  const reached = useStableCallback(() => {
    setWantsPlay(false);
    const result = closeAtLimit(sentences(), undoStack.current, durationMs);
    if (result.changed) {
      undoStack.current = result.undo;
      write(result.sentences);
      return;
    }
    if (missingCount(sentences()) >= 2) setOver(true);
  });

  const play = useStableCallback(() => startAt(sentences()));

  // O instante é lido aqui, no toque, e nunca depois de algum render.
  const mark = useStableCallback(() => {
    if (player === null) return;
    const result = markNext(sentences(), undoStack.current, {
      positionMs: player.getPositionMs(),
      offsetMs,
      rate: player.getRate(),
      durationMs,
    });
    if (!result.changed) return;
    undoStack.current = result.undo;
    write(result.sentences);
    if (result.closed) {
      player.pause();
      setWantsPlay(false);
    }
  });

  const full = () => missingCount(sentences()) === 0 && sentences().length > 0;

  const main = useStableCallback(() => {
    if (full()) {
      void onSave();
      return;
    }
    if (failed || !running) play();
    else mark();
  });

  const pause = useStableCallback(() => {
    player?.pause();
    setWantsPlay(false);
  });

  const undo = useStableCallback(() => {
    const result = undoMark(sentences(), undoStack.current, durationMs);
    if (result === null) return;
    undoStack.current = result.undo;
    setOver(false);
    write(result.sentences);
    // Volta ao início daquela frase, tocando se já tocava.
    if (running) startAt(result.sentences, result.seekMs);
    else player?.seekTo(result.seekMs);
  });

  const restartAll = useStableCallback(() => {
    undoStack.current = [];
    setOver(false);
    setWantsPlay(false);
    player?.pause();
    write(restart(sentences()));
    player?.seekTo(0);
  });

  const setRate = useStableCallback((rate: number) => player?.setSessionRate(rate));

  return { state, running, failed, over, main, pause, undo, restartAll, setRate };
}
