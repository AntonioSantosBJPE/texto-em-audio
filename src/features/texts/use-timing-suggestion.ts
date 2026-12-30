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

// O aviso do último cálculo de uma variante. O que há para desfazer e conferir não mora aqui: sai das frases.
// `audioFileId`: vale só enquanto a tela mostra aquele áudio (`null`, sempre).
export type SuggestionNotice = {
  audioFileId: string | null;
  // Um por resultado. `heard`: já foi anunciado, e voltar à tela não repete.
  id: number;
  heard: boolean;
} & (
  | { kind: 'too-few-pauses' | 'not-downloaded' | 'unreadable' | 'discarded' }
  // `announcement`: o que foi dito ao terminar (os totais de depois não se anunciam). `focus`: o foco estava no
  // "Sugerir tempos" desta variante.
  | { kind: 'ready'; announcement: string; focus: boolean }
);

type Run = { controller: AbortController };

// Omite em cada variante da união, não no que elas têm em comum.
type Outcome = SuggestionNotice extends infer Notice
  ? Notice extends SuggestionNotice
    ? Omit<Notice, 'id' | 'heard'>
    : never
  : never;

// A marcação sugerida, um cálculo por variante, pelo id dela: a chave local muda em "Carregar a versão salva". Mora acima dos passos: trocar de passo ou de variante não interrompe.
// Resposta de um cálculo cancelado é descartada pela identidade do controlador.
export function useTimingSuggestion(editor: Editor, uploads: AudioUploads['state']) {
  const queryClient = useQueryClient();
  const runs = useRef(new Map<string, Run>());
  const [progress, setProgress] = useState<Record<string, number | undefined>>({});
  const [notices, setNotices] = useState<Record<string, SuggestionNotice | undefined>>({});
  // O cálculo termina num render mais novo que o do clique.
  const latest = useRef({ editor, uploads });
  latest.current = { editor, uploads };

  const variantOf = (id: string): VariantState | undefined =>
    latest.current.editor.form.state.values.variants.find((variant) => variant.id === id);

  const results = useRef(0);
  const notify = (id: string, outcome: Outcome | undefined) => {
    results.current += 1;
    const notice = outcome === undefined ? undefined : { ...outcome, id: results.current, heard: false };
    setNotices((previous) => ({ ...previous, [id]: notice }));
  };

  const finish = (id: string) => {
    runs.current.delete(id);
    setProgress((previous) => ({ ...previous, [id]: undefined }));
  };

  const cancel = useStableCallback((id: string) => {
    const run = runs.current.get(id);
    if (run === undefined) return;
    run.controller.abort();
    finish(id);
  });

  const cancelAll = useStableCallback(() => {
    for (const id of [...runs.current.keys()]) cancel(id);
  });

  const start = useStableCallback(async (id: string, audio: TextAudio) => {
    const before = variantOf(id);
    // Registrado antes do primeiro `await`: o clique duplo não calcula duas vezes.
    if (before === undefined || runs.current.has(id)) return;
    const controller = new AbortController();
    runs.current.set(id, { controller });
    const owns = () => runs.current.get(id)?.controller === controller;
    notify(id, undefined);
    setProgress((previous) => ({ ...previous, [id]: 0 }));

    // Confere e grava no mesmo instante, lendo o formulário.
    const stillApplies = () => {
      const now = variantOf(id);
      const shown = queryClient
        .getQueryData<TextAudio[]>(textKeys.audios(latest.current.editor.textId))
        ?.find((item) => item.variantId === id);
      return (
        now !== undefined &&
        shown?.id === audio.id &&
        // O Salvar traz o áudio trocado em outra aba antes de a releitura dos áudios voltar.
        now.audioFileId === before.audioFileId &&
        !isUploading(latest.current.uploads[id]) &&
        sameTimingBase(before.sentences, now.sentences)
      );
    };
    const discard = () => notify(id, { kind: 'discarded', audioFileId: null });

    try {
      const result = await runSuggestion({
        audio,
        fetchAudio: () => getPlayer()?.freshAudio(id) ?? Promise.resolve(null),
        sentences: before.sentences.map((item) => ({
          text: item.original,
          startMs: item.startMs,
          endMs: item.endMs,
        })),
        signal: controller.signal,
        onProgress: (percent) => {
          if (owns()) setProgress((previous) => ({ ...previous, [id]: percent }));
        },
      });
      if (!owns()) return;
      if (result.status === 'audio-changed') {
        discard();
        void queryClient.invalidateQueries({ queryKey: textKeys.audios(latest.current.editor.textId) });
      } else if (!stillApplies()) {
        discard();
      } else if (result.status === 'too-few-pauses') {
        notify(id, { kind: 'too-few-pauses', audioFileId: audio.id });
      } else {
        const target = variantOf(id) as VariantState;
        // O id do botão é o mesmo nas outras variantes: só vale se é a desta que está na tela.
        const focus = document.activeElement?.id === SUGGEST_ID && latest.current.editor.currentKey === target.key;
        latest.current.editor.updateVariant(target.key, (current) => ({
          ...current,
          sentences: applySuggestion(current.sentences, result.timings),
        }));
        const counts = countSuggestion(variantOf(id)?.sentences ?? []);
        notify(id, {
          kind: 'ready',
          audioFileId: audio.id,
          announcement: readyMessage(counts).join(' '),
          focus,
        });
      }
    } catch (error) {
      if (!owns()) return;
      const kind = error instanceof AudioNotDownloaded ? 'not-downloaded' : 'unreadable';
      notify(id, { kind, audioFileId: audio.id });
    } finally {
      if (owns()) finish(id);
    }
  });

  // Começar um envio na variante cancela: os tempos seriam do áudio que está saindo.
  useEffect(() => {
    for (const id of [...runs.current.keys()]) if (isUploading(uploads[id])) cancel(id);
  }, [uploads, cancel]);

  // Variante apagada. Carregar a versão salva mantém o id: o cálculo segue, e o descarte é avisado no fim.
  const ids = useStore(editor.form.store, (state) => state.values.variants.map((variant) => variant.id).join(' '));
  useEffect(() => {
    const present = new Set(ids.split(' '));
    for (const id of [...runs.current.keys()]) if (!present.has(id)) cancel(id);
  }, [ids, cancel]);

  // Texto do servidor no lugar do da tela: os avisos eram do que saiu. O de descarte de um cálculo em curso vem depois.
  const { loads } = editor.meta;
  useEffect(() => {
    if (loads > 0) setNotices({});
  }, [loads]);

  // Sair da tela.
  useEffect(() => cancelAll, [cancelAll]);

  const dismiss = useStableCallback((id: string) => notify(id, undefined));

  const markHeard = useStableCallback((id: string) =>
    setNotices((previous) => {
      const notice = previous[id];
      return notice === undefined || notice.heard ? previous : { ...previous, [id]: { ...notice, heard: true } };
    }),
  );

  // O foco pedido no fim do cálculo vale uma vez.
  const consumeFocus = useStableCallback((id: string) =>
    setNotices((previous) => {
      const notice = previous[id];
      return notice?.kind === 'ready' ? { ...previous, [id]: { ...notice, focus: false } } : previous;
    }),
  );

  return { progress, notices, start, cancelAll, dismiss, consumeFocus, markHeard };
}

export type TimingSuggestion = ReturnType<typeof useTimingSuggestion>;
