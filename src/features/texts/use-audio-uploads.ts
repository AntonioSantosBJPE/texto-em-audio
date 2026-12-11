import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { checkAudioFile, limitFileName, type TextAudio } from '@/domain/audio';
import { getPlayer } from '@/shared/audio/player';
import { formatWholeMb } from '@/shared/lib/format-size';
import { confirmAudioUpload, startAudioUpload } from './audio.server';
import { type AudioReading, readAudio } from './audio-reader';
import { putFile, TransferAborted } from './audio-transfer';
import { textKeys } from './queries';

export const UPLOAD_FAILED = 'Não foi possível enviar o áudio.';
export const VARIANT_GONE = 'Esta variante não existe mais. Recarregue a página.';
const UNREADABLE = 'Não foi possível ler este áudio. O arquivo pode estar corrompido.';
const NOT_AUDIO = 'Este arquivo não é MP3 nem M4A.';

// O que a tela mostra do envio de uma variante.
export type UploadView = { fileName: string; sizeBytes: number } & (
  | { phase: 'reading' }
  | { phase: 'sending'; percent: number }
  | { phase: 'confirming' }
  // `retry`: há o que repetir (sem ele, só escolher outro arquivo).
  | { phase: 'failed'; message: string; retry: boolean }
);

export type VariantUpload = {
  upload?: UploadView;
  // Arquivo recusado antes de enviar: o texto fica na área de soltar e nada começou.
  rejection?: string;
};

type Run = {
  file: File;
  fileName: string;
  controller: AbortController;
  view: UploadView;
  reading?: AudioReading;
  // Já foi para o storage e só falta confirmar: "Tentar de novo" repete só a confirmação.
  uploadedId?: string;
};

// Um envio por variante (a chave é o ID da variante no servidor). O estado vive acima dos passos: trocar de passo ou de
// variante não interrompe nada. Resposta de um envio cancelado ou trocado é descartada pela identidade do `run`.
export function useAudioUploads(textId: string, onReplaced?: (variantId: string, audioFileId: string) => void) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<Record<string, VariantUpload>>({});
  const runs = useRef(new Map<string, Run>());

  const show = useCallback((variantId: string, run: Run, view: UploadView) => {
    if (runs.current.get(variantId) !== run) return;
    run.view = view;
    setState((previous) => ({ ...previous, [variantId]: { upload: view } }));
  }, []);

  const clear = useCallback((variantId: string) => {
    runs.current.delete(variantId);
    setState((previous) => {
      if (previous[variantId] === undefined) return previous;
      const { [variantId]: _removed, ...rest } = previous;
      return rest;
    });
  }, []);

  const ready = useCallback(
    (variantId: string, audio: TextAudio) => {
      onReplaced?.(variantId, audio.id);
      // A troca está confirmada no servidor: o áudio antigo some e, se tocava, para. Falha antes daqui não chega.
      getPlayer()?.forget([variantId]);
      queryClient.setQueryData<TextAudio[]>(textKeys.audios(textId), (current) => [
        ...(current ?? []).filter((item) => item.variantId !== variantId),
        audio,
      ]);
      // A consulta de áudios já recebe a resposta da confirmação; a lista deixa de dizer "falta áudio".
      void queryClient.invalidateQueries({ queryKey: textKeys.list() });
      void queryClient.invalidateQueries({ queryKey: textKeys.searches() });
    },
    [queryClient, textId, onReplaced],
  );

  const execute = useCallback(
    async (variantId: string, run: Run) => {
      const current = () => runs.current.get(variantId) === run;
      const base = { fileName: run.fileName, sizeBytes: run.file.size };
      const fail = (message: string, retry = true) =>
        show(variantId, run, { ...base, phase: 'failed', message, retry });
      try {
        if (run.reading === undefined) {
          show(variantId, run, { ...base, phase: 'reading' });
          try {
            run.reading = await readAudio(run.file, run.controller.signal);
          } catch {
            if (!current()) return;
            clear(variantId);
            setState((previous) => ({ ...previous, [variantId]: { rejection: UNREADABLE } }));
            return;
          }
          if (!current()) return;
        }
        const { durationMs, peaks } = run.reading;
        if (run.uploadedId === undefined) {
          show(variantId, run, { ...base, phase: 'sending', percent: 0 });
          const started = await startAudioUpload({
            data: { variantId, fileName: run.fileName, sizeBytes: run.file.size },
          });
          if (!current()) return;
          if (started.status === 'not-found') return fail(VARIANT_GONE, false);
          if (started.status === 'rejected') return fail(UPLOAD_FAILED);
          await putFile({
            url: started.upload.url,
            headers: started.upload.headers,
            file: run.file,
            signal: run.controller.signal,
            onProgress: (percent) => show(variantId, run, { ...base, phase: 'sending', percent }),
          });
          if (!current()) return;
          run.uploadedId = started.audioFileId;
        }
        show(variantId, run, { ...base, phase: 'confirming' });
        const result = await confirmAudioUpload({
          data: { audioFileId: run.uploadedId, variantId, durationMs, peaks },
        });
        if (!current()) return;
        if (result.status === 'ready') {
          ready(variantId, { ...result.audio, variantId });
          clear(variantId);
          return;
        }
        if (result.status === 'not-found') return fail(VARIANT_GONE, false);
        // O arquivo não bateu (ou sumiu): o registro foi apagado, então "Tentar de novo" envia tudo de novo.
        delete run.uploadedId;
        fail(UPLOAD_FAILED);
      } catch (error) {
        if (!current() || error instanceof TransferAborted) return;
        fail(UPLOAD_FAILED);
      }
    },
    [clear, ready, show],
  );

  const start = useCallback(
    (variantId: string, file: File) => {
      const active = runs.current.get(variantId);
      if (active !== undefined && active.view.phase !== 'failed') return;
      const fileName = limitFileName(file.name);
      const check = checkAudioFile({ name: fileName, size: file.size });
      if (!check.ok) {
        clear(variantId);
        const message =
          check.reason === 'format'
            ? NOT_AUDIO
            : check.reason === 'size'
              ? `O arquivo tem ${formatWholeMb(file.size)}. O limite é 50 MB.`
              : UNREADABLE;
        setState((previous) => ({ ...previous, [variantId]: { rejection: message } }));
        return;
      }
      const run: Run = {
        file,
        fileName,
        controller: new AbortController(),
        view: { fileName, sizeBytes: file.size, phase: 'reading' },
      };
      runs.current.set(variantId, run);
      void execute(variantId, run);
    },
    [clear, execute],
  );

  // "Tentar de novo": o mesmo arquivo, sem pedir de novo; só a confirmação, se foi só ela que falhou.
  const retry = useCallback(
    (variantId: string) => {
      const run = runs.current.get(variantId);
      if (run === undefined || run.view.phase !== 'failed' || !run.view.retry) return;
      run.controller = new AbortController();
      void execute(variantId, run);
    },
    [execute],
  );

  // A confirmação já saiu e não se desfaz: só o que ainda não chegou ao servidor pode ser cancelado.
  const cancel = useCallback(
    (variantId: string) => {
      const run = runs.current.get(variantId);
      if (run === undefined) {
        clear(variantId);
        return;
      }
      if (run.view.phase === 'confirming') return;
      run.controller.abort();
      clear(variantId);
    },
    [clear],
  );

  const cancelAll = useCallback(() => {
    for (const variantId of [...runs.current.keys()]) cancel(variantId);
  }, [cancel]);

  const busy = Object.values(state).some((entry) => entry.upload !== undefined && entry.upload.phase !== 'failed');
  const activeIds = useCallback(() => [...runs.current.keys()], []);

  // Sair da tela interrompe o que ainda dá para interromper.
  useEffect(() => cancelAll, [cancelAll]);

  return { state, busy, start, retry, cancel, cancelAll, activeIds };
}

export type AudioUploads = ReturnType<typeof useAudioUploads>;

// O que a proteção ao sair precisa saber: há envio em andamento e como interrompê-lo.
export type UploadGuard = { busy: boolean; cancelAll: () => void };
