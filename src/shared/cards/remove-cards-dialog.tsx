import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog';

// Tirar card que já tem resposta pede confirmação (spec 2.1a, D3).
export function RemoveCardsDialog({
  open,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => (next ? undefined : onCancel())}>
      <AlertDialogContent>
        <AlertDialogTitle>Tirar dos cards?</AlertDialogTitle>
        <AlertDialogDescription>
          Você já revisou esta frase. Se tirar, as próximas datas de revisão se perdem; o histórico fica.
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel variant="ghost" className="max-desk:min-h-11">
            Cancelar
          </AlertDialogCancel>
          <AlertDialogAction
            variant="outline"
            className="border-destructive/45 text-destructive hover:text-destructive max-desk:min-h-11"
            onClick={onConfirm}
          >
            Tirar dos cards
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
