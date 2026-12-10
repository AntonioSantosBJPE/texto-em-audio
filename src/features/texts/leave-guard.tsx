import { useBlocker } from '@tanstack/react-router';
import { type MutableRefObject, useRef } from 'react';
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

type Props = {
  // Há mudanças não salvas. É uma ref para o aviso ler o valor de agora sem redesenhar a tela a cada tecla.
  dirty: MutableRefObject<boolean>;
  // Ir para a edição deste mesmo texto é o primeiro Salvar, não é sair.
  textId: string;
};

// Sair do cadastro com mudanças: navegar pelo app abre "Sair sem salvar?"; fechar ou recarregar usa o aviso do
// navegador. Sem mudanças, nada é perguntado.
export function LeaveGuard({ dirty, textId }: Props) {
  const blocker = useBlocker({
    shouldBlockFn: ({ next }) => {
      if (!dirty.current) return false;
      const params = next.params as { textId?: string };
      return !(next.routeId === '/_authed/textos/$textId/editar' && params.textId === textId);
    },
    enableBeforeUnload: () => dirty.current,
    withResolver: true,
  });
  const keepEditing = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open={blocker.status === 'blocked'} onOpenChange={(open) => !open && blocker.reset?.()}>
      <AlertDialogContent initialFocus={keepEditing}>
        <AlertDialogTitle>Sair sem salvar?</AlertDialogTitle>
        <AlertDialogDescription>As mudanças deste texto serão perdidas.</AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogAction variant="outline" className={TOUCH} onClick={() => blocker.proceed?.()}>
            Sair sem salvar
          </AlertDialogAction>
          <AlertDialogCancel ref={keepEditing} variant="default" className={TOUCH}>
            Continuar editando
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
