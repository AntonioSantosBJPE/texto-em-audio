import { useRef, useState } from 'react';
import type { TextSummary } from '@/domain/texts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';
import { cardActionsId } from './text-card';

export type DeleteTarget = Pick<TextSummary, 'id' | 'title' | 'archived'>;

// Confirmação de apagar. Durante o envio o diálogo não fecha e o botão não envia de novo; se falhar, o erro aparece
// aqui e o diálogo continua aberto. O foco depois de apagar é da tela (o cartão sumiu); ao cancelar, volta ao "⋯".
export function DeleteTextDialog({
  target,
  onClose,
  onConfirm,
}: {
  target: DeleteTarget | null;
  onClose: () => void;
  onConfirm: (id: string) => Promise<boolean>;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const removed = useRef(false);
  // O título fica no diálogo enquanto ele some.
  const shown = useRef<DeleteTarget | null>(target);
  if (target !== null) shown.current = target;
  const current = shown.current;

  async function confirm() {
    if (current === null || sending.current) return;
    sending.current = true;
    removed.current = false;
    setPending(true);
    setFailed(false);
    const ok = await onConfirm(current.id);
    sending.current = false;
    setPending(false);
    if (ok) {
      removed.current = true;
      onClose();
    } else {
      setFailed(true);
    }
  }

  return (
    <AlertDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (open || sending.current) return;
        removed.current = false;
        setFailed(false);
        onClose();
      }}
    >
      <AlertDialogContent
        initialFocus={cancel}
        finalFocus={() => {
          if (removed.current || current === null) return false;
          return document.getElementById(cardActionsId(current.id)) ?? true;
        }}
      >
        <AlertDialogTitle>Apagar “{current?.title}”?</AlertDialogTitle>
        <AlertDialogDescription>
          O texto, as frases, as notas e o áudio somem de vez.
          {current?.archived === true ? '' : ' Para só tirar da lista, arquive.'}
        </AlertDialogDescription>
        {failed && (
          <p role="alert" className="text-[13.5px] text-destructive">
            Não foi possível apagar. Confira a conexão e tente de novo.
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} disabled={pending} className="max-desk:min-h-11">
            Cancelar
          </AlertDialogCancel>
          <AlertDialogAction
            variant="ghost"
            focusableWhenDisabled
            disabled={pending}
            onClick={() => void confirm()}
            className="bg-destructive text-card hover:bg-destructive/90 max-desk:min-h-11"
          >
            Apagar texto
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
