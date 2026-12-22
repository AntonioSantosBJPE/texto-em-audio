import { useBlocker } from '@tanstack/react-router';
import { type MutableRefObject, useRef } from 'react';
import { reportLeaveRefused } from '@/shared/lib/leave-refused';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { TOUCH } from './form-parts';
import type { UploadGuard } from './use-audio-uploads';

type Props = {
  // Há mudanças não salvas. É uma ref para o aviso ler o valor de agora sem redesenhar a tela a cada tecla.
  dirty: MutableRefObject<boolean>;
  // Há envio de áudio em andamento (e como cancelá-lo). Também uma ref, pelo mesmo motivo.
  uploads: MutableRefObject<UploadGuard>;
  // Ir para a edição deste mesmo texto é o primeiro Salvar, não é sair.
  textId: string;
};

// Sair do cadastro com mudanças: navegar pelo app abre "Sair sem salvar?"; fechar ou recarregar usa o aviso do
// navegador. Com envio de áudio em andamento a pergunta é "Cancelar o envio?", e sair o cancela. Com os dois (envio e
// mudanças), é uma pergunta só, que diz as duas coisas. Sem nada disso, nada é perguntado.
export function LeaveGuard({ dirty, uploads, textId }: Props) {
  // Já escolheu sair e a tela de destino ainda carrega: a ida ao login que vier no caminho (sessão vencida) não pergunta de
  // novo. Voltar para este editor desfaz a escolha.
  const leaving = useRef(false);
  const blocker = useBlocker({
    shouldBlockFn: ({ next }) => {
      if (!dirty.current && !uploads.current.busy) return false;
      const params = next.params as { textId?: string };
      if (next.routeId === '/_authed/textos/$textId/editar' && params.textId === textId) {
        leaving.current = false;
        return false;
      }
      return !(leaving.current && next.routeId === '/login');
    },
    enableBeforeUnload: () => dirty.current || uploads.current.busy,
    withResolver: true,
  });
  const keepEditing = useRef<HTMLButtonElement>(null);
  const sending = uploads.current.busy;
  const unsaved = dirty.current;
  return (
    <AlertDialog
      open={blocker.status === 'blocked'}
      onOpenChange={(open) => {
        if (open) return;
        blocker.reset?.();
        reportLeaveRefused();
      }}
    >
      <AlertDialogContent initialFocus={keepEditing}>
        <AlertDialogTitle>{sending ? 'Cancelar o envio?' : 'Sair sem salvar?'}</AlertDialogTitle>
        <AlertDialogDescription>
          {sending
            ? unsaved
              ? 'O áudio ainda está sendo enviado e há mudanças não salvas. Se sair agora, o envio é cancelado e as mudanças deste texto são perdidas.'
              : 'O áudio ainda está sendo enviado. Se sair agora, o envio é cancelado.'
            : 'As mudanças deste texto serão perdidas.'}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogAction
            variant="outline"
            className={TOUCH}
            onClick={() => {
              leaving.current = true;
              uploads.current.cancelAll();
              blocker.proceed?.();
            }}
          >
            {sending ? 'Cancelar e sair' : 'Sair sem salvar'}
          </AlertDialogAction>
          <AlertDialogCancel ref={keepEditing} variant="default" className={TOUCH}>
            {sending ? 'Continuar enviando' : 'Continuar editando'}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
