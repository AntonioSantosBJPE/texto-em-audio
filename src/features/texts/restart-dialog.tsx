import { cn } from '@/shared/lib/utils';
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

// "Recomeçar a marcação?": só se pergunta quando há marcação a apagar.
export function RestartDialog({
  open,
  count,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  count: number;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogTitle>Recomeçar a marcação?</AlertDialogTitle>
        <AlertDialogDescription>
          {count === 1
            ? 'A marcação de 1 frase desta variante será apagada.'
            : `As marcações de ${count} frases desta variante serão apagadas.`}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel className={TOUCH}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className={cn(TOUCH, 'bg-destructive text-card hover:bg-destructive/90')}
            onClick={onConfirm}
          >
            Recomeçar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
