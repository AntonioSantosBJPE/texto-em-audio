import { useMemo, useState } from 'react';
import { ADJUST_STEP_MS, adjustEnd, adjustStart, isMarked, type Timed } from '@/domain/marking';
import { usePlayer } from '@/shared/audio/use-player';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { confirmTiming, type VariantState } from './editor-model';
import type { FineActions } from './marking-list';
import type { useTextEditor } from './use-text-editor';

// O ajuste fino das frases marcadas de uma variante: abrir uma frase, mover início e fim de 0,1 s e ouvir o trecho.
export function useFineActions(editor: ReturnType<typeof useTextEditor>, variant: VariantState, durationMs: number) {
  const player = usePlayer();
  const [openKey, setOpenKey] = useState<string | null>(null);
  // Só a marca "Conferir" muda: não suja o documento.
  const checked = (key: string, heard: Timed & { original: string }) =>
    editor.updateVariant(
      variant.key,
      (current) => ({ ...current, sentences: confirmTiming(current.sentences, key, heard) }),
      { silent: true },
    );
  const toggle = useStableCallback((key: string) => setOpenKey((current) => (current === key ? null : key)));
  const adjust = useStableCallback((key: string, side: 'start' | 'end', direction: -1 | 1) => {
    const index = variant.sentences.findIndex((item) => item.key === key);
    const delta = direction * ADJUST_STEP_MS;
    const result =
      side === 'end'
        ? adjustEnd(variant.sentences, index, delta, durationMs)
        : adjustStart(variant.sentences, index, delta);
    const item = result.sentences[index];
    if (item === undefined) return;
    if (result.changed) editor.updateVariant(variant.key, (current) => ({ ...current, sentences: result.sentences }));
    checked(key, item);
  });
  const listen = useStableCallback((key: string) => {
    const item = variant.sentences.find((sentence) => sentence.key === key);
    if (item === undefined || !isMarked(item) || variant.id === undefined) return;
    player?.playClip(variant.id, item.startMs, item.endMs, { onReached: () => checked(key, item) });
  });
  const actions: FineActions = useMemo(() => ({ toggle, adjust, listen }), [toggle, adjust, listen]);
  return { openKey, open: setOpenKey, actions };
}
