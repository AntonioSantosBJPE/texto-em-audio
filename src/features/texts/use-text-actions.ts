import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import type { TextSummary } from '@/domain/texts';
import { getPlayer } from '@/shared/audio/player';
import type { Notice } from '@/shared/components/notice-region';
import { textEntityKeys } from '@/shared/lib/text-keys';
import { wordKeys } from '@/shared/lib/word-keys';
import { textKeys } from './queries';
import { archiveText, deleteText, unarchiveText } from './texts.server';

export type DeleteOutcome = 'deleted' | 'has_history' | 'failed';

type Show = (notice: Omit<Notice, 'key'>) => void;
type Kind = 'archive' | 'unarchive';

const FAIL_MESSAGE: Record<Kind, string> = {
  archive: 'Não foi possível arquivar',
  unarchive: 'Não foi possível desarquivar',
};
const OK_MESSAGE: Record<Kind, string> = { archive: 'Texto arquivado', unarchive: 'Texto desarquivado' };

// Arquivar, desarquivar e apagar. O cartão só muda depois da resposta do servidor; com a resposta, o cache da lista
// já reflete o resultado e só depois a lista é pedida de novo: se esse pedido falhar, o cartão não fica na tela como
// se nada tivesse acontecido.
export function useTextActions({ show, onLeave }: { show: Show; onLeave: (id: string) => void }) {
  const queryClient = useQueryClient();
  const busy = useRef(new Set<string>());
  const showRef = useRef(show);
  showRef.current = show;
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: textKeys.list() });
    void queryClient.invalidateQueries({ queryKey: textKeys.searches() });
  }, [queryClient]);

  const dropFromSearches = useCallback(
    (id: string) =>
      queryClient.setQueriesData<string[]>({ queryKey: textKeys.searches() }, (ids) =>
        ids?.filter((current) => current !== id),
      ),
    [queryClient],
  );

  const forget = useCallback(
    (id: string) => {
      getPlayer()?.forgetText(id);
      onLeaveRef.current(id);
      queryClient.setQueryData<TextSummary[]>(textKeys.list(), (list) => list?.filter((text) => text.id !== id));
      dropFromSearches(id);
      refresh();
    },
    [dropFromSearches, queryClient, refresh],
  );

  const toggle = useCallback(
    async (kind: Kind, id: string) => {
      const key = `${kind}:${id}`;
      if (busy.current.has(key)) return;
      busy.current.add(key);
      try {
        const result = await (kind === 'archive' ? archiveText : unarchiveText)({ data: { id } });
        if (result.status === 'ok') {
          onLeaveRef.current(id);
          queryClient.setQueryData<TextSummary[]>(textKeys.list(), (list) =>
            list?.map((text) => (text.id === id ? { ...text, archived: kind === 'archive' } : text)),
          );
          if (kind === 'archive') dropFromSearches(id);
          refresh();
          showRef.current({ kind: 'ok', message: OK_MESSAGE[kind] });
        } else {
          forget(id);
          showRef.current({ kind: 'info', message: 'Este texto já foi apagado.' });
        }
      } catch {
        showRef.current({
          kind: 'bad',
          message: FAIL_MESSAGE[kind],
          retry: () => void toggle(kind, id),
        });
      } finally {
        busy.current.delete(key);
      }
    },
    [dropFromSearches, forget, queryClient, refresh],
  );

  const archive = useCallback((text: Pick<TextSummary, 'id'>) => void toggle('archive', text.id), [toggle]);
  const unarchive = useCallback((text: Pick<TextSummary, 'id'>) => void toggle('unarchive', text.id), [toggle]);

  // Falha e recusa aparecem no próprio diálogo, que continua aberto. Com escuta (gravada em outra aba depois que a lista
  // carregou), o cartão passa a mostrar a escuta e a desligar o "Apagar" sem esperar a lista de novo.
  const remove = useCallback(
    async (id: string): Promise<DeleteOutcome> => {
      const key = `delete:${id}`;
      if (busy.current.has(key)) return 'failed';
      busy.current.add(key);
      try {
        const result = await deleteText({ data: { id } });
        if (result.status === 'has_history') {
          queryClient.setQueryData<TextSummary[]>(textKeys.list(), (list) =>
            list?.map((text) => (text.id === id ? { ...text, hasHistory: true } : text)),
          );
          refresh();
          return 'has_history';
        }
        forget(id);
        queryClient.removeQueries({ queryKey: textEntityKeys.text(id) });
        // As palavras e as contas mudaram em todas as telas.
        queryClient.removeQueries({ queryKey: wordKeys.all });
        showRef.current({ kind: 'ok', message: 'Texto apagado' });
        return 'deleted';
      } catch {
        return 'failed';
      } finally {
        busy.current.delete(key);
      }
    },
    [forget, queryClient, refresh],
  );

  return { archive, unarchive, remove };
}
