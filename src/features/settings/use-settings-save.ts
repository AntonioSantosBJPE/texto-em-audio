import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Settings } from '@/domain/settings';
import { registerSaver } from './pending-saves';
import { settingsQueryOptions } from './queries';
import { SaveQueue } from './save-queue';
import { updateSettings } from './settings.server';
import { useSaveNotice } from './use-save-notice';

export type SettingsPatch = Partial<Settings>;

// Liga a fila de salvamento ao Query e à tela. Os valores otimistas ficam só aqui (`unsaved`), nunca no cache:
// um refetch não os sobrescreve (a tela mostra `unsaved` por cima do servidor) e, se o envio falhar depois de
// sair da tela, a próxima visita lê o valor do servidor.
export function useSettingsSave() {
  const queryClient = useQueryClient();
  const [queue] = useState(
    () =>
      new SaveQueue<SettingsPatch, Settings>({
        send: async (patch) => {
          const result = await updateSettings({ data: patch });
          // A fila trata rejeição como falha ("Não foi possível salvar" + "Tentar de novo").
          if (result.status === 'languages-conflict') throw new Error('Texto e tradução não podem ter o mesmo idioma');
          return result.settings;
        },
        onSaved: (settings) => {
          const { queryKey } = settingsQueryOptions();
          queryClient.setQueryData(queryKey, settings);
          // Quem abriu antes de a gravação entrar (rede lenta) leu o valor anterior: relê.
          void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== queryKey[0] });
        },
      }),
  );
  const state = useSyncExternalStore(queue.subscribe, queue.getState, queue.getState);
  const notice = useSaveNotice();
  const { show, hide } = notice;
  const hasUnsaved = state.unsaved !== undefined;

  // "Salvo" só quando tudo foi confirmado e nada mais está pendente.
  useEffect(() => {
    if (state.savedCount === 0 || hasUnsaved || state.status !== 'idle') hide();
    else show();
  }, [state.savedCount, state.status, hasUnsaved, show, hide]);

  useEffect(() => {
    const flush = () => void queue.flush();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    const leave = registerSaver(queue);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      leave();
    };
  }, [queue]);

  return {
    unsaved: state.unsaved,
    status: state.status,
    savedVisible: notice.visible,
    showSaved: show,
    change: (patch: SettingsPatch) => queue.push(patch),
    flush: () => queue.flush(),
    retry: () => queue.flush(),
  };
}
