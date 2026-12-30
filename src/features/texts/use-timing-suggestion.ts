import { useStore } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { TextAudio } from '@/domain/audio';
import { getPlayer } from '@/shared/audio/player';
import { useStableCallback } from '@/shared/lib/use-stable-callback';
import { isUploading } from './audio-step';
import { applySuggestion, sameTimingBase, type VariantState } from './editor-model';
import { textKeys } from './queries';
import { SUGGEST_ID } from './suggest-button';
import { AudioNotDownloaded, runSuggestion } from './suggest-run';
import { countSuggestion, readyMessage } from './suggestion-counts';
import type { AudioUploads } from './use-audio-uploads';
import type { useTextEditor } from './use-text-editor';

type Editor = ReturnType<typeof useTextEditor>;

// O aviso do último cálculo de uma variante. `audioFileId`: vale só enquanto a tela mostra aquele áudio (`null`, sempre).
export type SuggestionNotice = { audioFileId: string | null } & (
  | { kind: 'too-few-pauses' | 'not-downloaded' | 'unreadable' | 'discarded' }
  // `doubts`: veio alguma frase a conferir. `announcement`: o que foi dito ao terminar (os totais de depois não se
  // anunciam). `focus`: o foco estava em "Sugerir tempos".
  | { kind: 'ready'; doubts: boolean; announcement: string; focus: boolean }
);

type Run = { controller: AbortController; variantId: string };

// A marcação sugerida, um cálculo por variante. Mora acima dos passos: trocar de passo ou de variante não interrompe.
// Resposta de um cálculo cancelado é descartada pela identidade do controlador.
export function useTimingSuggestion(editor: Editor, uploads: AudioUploads['state']) {
  const queryClient = useQueryClient();
  const runs = useRef(new Map<string, Run>());
  const [progress, setProgress] = useState<Record<string, number | undefined>>({});
  const [notices, setNotices] = useState<Record<string, SuggestionNotice | undefined>>({});
  // O cálculo termina num render mais novo que o do clique.
  const latest = useRef({ editor, uploads });
  latest.current = { editor, uploads };

  const variantOf = (key: string): VariantState | undefined =>
    latest.current.editor.form.state.values.variants.find((variant) => variant.key === key);

  const notify = (key: string, notice: SuggestionNotice | undefined) =>
    setNotices((previous) => ({ ...previous, [key]: notice }));

  const finish = (key: string) => {
    runs.current.delete(key);
    setProgress((previous) => ({ ...previous, [key]: undefined }));
  };

  const cancel = useStableCallback((key: string) => {
    const run = runs.current.get(key);
    if (run === undefined) return;
    run.controller.abort();
    finish(key);
  });

  const cancelAll = useStableCallback(() => {
    for (const key of [...runs.current.keys()]) cancel(key);
  });

  const start = useStableCallback(async (key: string, audio: TextAudio) => {
    const before = variantOf(key);
    // Registrado antes do primeiro `await`: o clique duplo não calcula duas vezes.
    if (before?.id === undefined || runs.current.has(key)) return;
    const variantId = before.id;
    const controller = new AbortController();
    runs.current.set(key, { controller, variantId });
    const owns = () => runs.current.get(key)?.controller === controller;
    notify(key, undefined);
    setProgress((previous) => ({ ...previous, [key]: 0 }));

    // Confere e grava no mesmo instante, lendo o formulário.
    const stillApplies = () => {
      const now = variantOf(key);
      const shown = queryClient
        .getQueryData<TextAudio[]>(textKeys.audios(latest.current.editor.textId))
        ?.find((item) => item.variantId === variantId);
      return (
        now !== undefined &&
        shown?.id === audio.id &&
        now.audioFileId === before.audioFileId &&
        !isUploading(latest.current.uploads[variantId]) &&
        sameTimingBase(before.sentences, now.sentences)
      );
    };
    const discard = () => notify(key, { kind: 'discarded', audioFileId: null });

    try {
      const result = await runSuggestion({
        audio,
        fetchAudio: () => getPlayer()?.freshAudio(variantId) ?? Promise.resolve(null),
        sentences: before.sentences.map((item) => ({
          text: item.original,
          startMs: item.startMs,
          endMs: item.endMs,
        })),
        signal: controller.signal,
        onProgress: (percent) => {
          if (owns()) setProgress((previous) => ({ ...previous, [key]: percent }));
        },
      });
      if (!owns()) return;
      if (result.status === 'audio-changed') {
        discard();
        void queryClient.invalidateQueries({ queryKey: textKeys.audios(latest.current.editor.textId) });
      } else if (!stillApplies()) {
        discard();
      } else if (result.status === 'too-few-pauses') {
        notify(key, { kind: 'too-few-pauses', audioFileId: audio.id });
      } else {
        const focus = document.activeElement?.id === SUGGEST_ID;
        latest.current.editor.updateVariant(key, (current) => ({
          ...current,
          sentences: applySuggestion(current.sentences, result.timings),
        }));
        const counts = countSuggestion(variantOf(key)?.sentences ?? []);
        notify(key, {
          kind: 'ready',
          audioFileId: audio.id,
          doubts: counts.check > 0,
          announcement: readyMessage(counts).join(' '),
          focus,
        });
      }
    } catch (error) {
      if (!owns()) return;
      const kind = error instanceof AudioNotDownloaded ? 'not-downloaded' : 'unreadable';
      notify(key, { kind, audioFileId: audio.id });
    } finally {
      if (owns()) finish(key);
    }
  });

  // Começar um envio na variante cancela: os tempos seriam do áudio que está saindo.
  useEffect(() => {
    for (const [key, run] of [...runs.current]) if (isUploading(uploads[run.variantId])) cancel(key);
  }, [uploads, cancel]);

  // Variante apagada.
  const keys = useStore(editor.form.store, (state) => state.values.variants.map((variant) => variant.key).join(' '));
  useEffect(() => {
    const present = new Set(keys.split(' '));
    for (const key of [...runs.current.keys()]) if (!present.has(key)) cancel(key);
  }, [keys, cancel]);

  // Sair da tela.
  useEffect(() => cancelAll, [cancelAll]);

  const dismiss = useStableCallback((key: string) => notify(key, undefined));

  // O foco pedido no fim do cálculo vale uma vez.
  const consumeFocus = useStableCallback((key: string) =>
    setNotices((previous) => {
      const notice = previous[key];
      return notice?.kind === 'ready' ? { ...previous, [key]: { ...notice, focus: false } } : previous;
    }),
  );

  return { progress, notices, start, cancelAll, dismiss, consumeFocus };
}

export type TimingSuggestion = ReturnType<typeof useTimingSuggestion>;
