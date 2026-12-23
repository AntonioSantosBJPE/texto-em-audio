import { useRef } from 'react';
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

// "Salvar e tirar cards?": o servidor não gravou porque as frases que saíram do texto têm card.
export function CardsDialog({
  count,
  onDismiss,
  onConfirm,
}: {
  // Quantas frases com card estão saindo; `null` mantém o diálogo fechado.
  count: number | null;
  onDismiss: () => void;
  onConfirm: () => void;
}) {
  // Enquanto fecha, o diálogo continua com o número que mostrava.
  const shown = useRef(0);
  if (count !== null) shown.current = count;
  return (
    <AlertDialog
      open={count !== null}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
    >
      <AlertDialogContent
        finalFocus={() => {
          const save = document.getElementById('text-save');
          return save !== null && save.closest('[hidden]') === null ? save : true;
        }}
      >
        <AlertDialogTitle>Salvar e tirar cards?</AlertDialogTitle>
        <AlertDialogDescription>
          {shown.current === 1
            ? '1 frase que saiu deste texto está nos cards. Ao salvar, os cards dela saem também; o histórico fica.'
            : `${shown.current} frases que saíram deste texto estão nos cards. Ao salvar, os cards delas saem também; o histórico fica.`}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel variant="ghost" className={TOUCH}>
            Voltar ao texto
          </AlertDialogCancel>
          <AlertDialogAction className={TOUCH} onClick={onConfirm}>
            Salvar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
